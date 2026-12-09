import API from "../../../services/http";
import { tariff } from "../../../shared/config/tariff";
import { calculateBill } from "../../../shared/utils/billing";
import { recordAuditEventBestEffort } from "../../../shared/services/auditLogService";
import type { Bill, BillDay, Meter, MeterReading, Setting, User } from "../../../shared/types";

interface Page<T> { pages: number; data: T[] }
async function getAll<T>(collection: string): Promise<T[]> {
  const first = await API.get<Page<T>>(`/${collection}`, { params: { _page: 1, _per_page: 100 } });
  const rest = await Promise.all(Array.from({ length: Math.max(0, first.data.pages - 1) }, (_, index) =>
    API.get<Page<T>>(`/${collection}`, { params: { _page: index + 2, _per_page: 100 } }),
  ));
  return [...first.data.data, ...rest.flatMap((page) => page.data.data)];
}
const round = (value: number) => Number(value.toFixed(2));
const dateKey = (value: string) => new Date(value).toISOString().slice(0, 10);

export function previousBillingMonth(now = new Date()): string {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return date.toISOString().slice(0, 7);
}

export async function generateMonthlyBills(month: string): Promise<{ created: number; skipped: number; overdueUpdated: number }> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error("Choose a valid billing month.");
  const [meters, readings, users, bills, settings] = await Promise.all([
    getAll<Meter>("meters"), getAll<MeterReading>("meterReadings"), getAll<User>("users"),
    getAll<Bill>("bills"), getAll<Setting>("settings"),
  ]);
  const [year, monthNumber] = month.split("-").map(Number);
  const start = `${month}-01`;
  const end = new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10);
  if (end >= new Date().toISOString().slice(0, 10)) throw new Error("Bills can only be generated for a completed month.");
  const customers = new Map(users.filter((user) => user.role === "customer" && user.status === "active").map((user) => [user.id, user]));
  const meterMap = new Map(meters.map((meter) => [meter.id, meter]));
  const groups = new Map<string, Map<string, number>>();
  for (const reading of readings) {
    if (dateKey(reading.recordedAt).slice(0, 7) !== month) continue;
    const meter = meterMap.get(reading.meterId);
    if (!meter || meter.ownerId !== reading.ownerId || !customers.has(reading.ownerId) || !Number.isFinite(reading.consumptionKwh) || reading.consumptionKwh < 0) continue;
    const days = groups.get(meter.id) ?? new Map<string, number>();
    const day = dateKey(reading.recordedAt);
    days.set(day, (days.get(day) ?? 0) + reading.consumptionKwh);
    groups.set(meter.id, days);
  }
  let created = 0;
  let skipped = 0;
  const currency = String(settings.find((setting) => setting.key === "billing.currency" && setting.scope === "enterprise")?.value ?? "INR");
  for (const [meterId, days] of groups) {
    const meter = meterMap.get(meterId)!;
    if (bills.some((bill) => bill.meterId === meterId && bill.periodStart === start && bill.periodEnd === end)) { skipped += 1; continue; }
    const units = round([...days.values()].reduce((sum, amount) => sum + amount, 0));
    const dueAt = new Date(Date.UTC(year, monthNumber, 0) + 21 * 86_400_000).toISOString().slice(0, 10);
    const bill: Bill = {
      id: `bill-${crypto.randomUUID()}`, ownerId: meter.ownerId, meterId, zoneId: meter.zoneId,
      periodStart: start, periodEnd: end, issuedAt: new Date().toISOString().slice(0, 10), dueAt,
      amount: calculateBill(units, tariff).total, currency, unitsConsumedKwh: units,
      status: dueAt < new Date().toISOString().slice(0, 10) ? "overdue" : "pending",
    };
    const saved = (await API.post<Bill>("/bills", bill)).data;
    bills.push(saved);
    for (const [date, unitsConsumedKwh] of [...days].sort(([a], [b]) => a.localeCompare(b))) {
      const day: BillDay = { id: `bill-day-${crypto.randomUUID()}`, billId: saved.id, date, unitsConsumedKwh: round(unitsConsumedKwh) };
      await API.post<BillDay>("/billDays", day);
    }
    created += 1;
  }
  const today = new Date().toISOString().slice(0, 10);
  let overdueUpdated = 0;
  await Promise.all(bills.filter((bill) => bill.status === "pending" && bill.dueAt < today).map(async (bill) => {
    await API.patch(`/bills/${encodeURIComponent(bill.id)}`, { status: "overdue" });
    recordAuditEventBestEffort({
      userId: "system", zoneId: bill.zoneId, action: "bill_marked_overdue",
      entityType: "Bill", entityId: bill.id,
      details: `Bill ${bill.id} was marked overdue after its due date passed.`,
    });
    overdueUpdated += 1;
  }));
  return { created, skipped, overdueUpdated };
}
