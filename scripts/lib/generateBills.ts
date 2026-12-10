import axios from "axios";
import { applyLateFee, calculateBill, tariff } from "../../src/shared/billing/tariff";
import type { Bill } from "../../src/shared/types/phase3";
import { logAudit } from "./audit";

const API_BASE_URL = process.env.API_BASE_URL ?? "http://localhost:3001";

interface MeterRecord {
  id: string;
  ownerId: string;
  zoneId: string;
  status: string;
}

interface ReadingRecord {
  id: string;
  meterId: string;
  consumptionKwh: number;
  recordedAt: string;
}

function getNextMonthDueDate(month: string, dueDay: number): string {
  const [year, m] = month.split("-").map(Number);
  const due = new Date(Date.UTC(year, m, dueDay));
  return due.toISOString().slice(0, 10);
}

export async function generateBills(month: string): Promise<{
  month: string;
  created: number;
  skipped: number;
}> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw new Error(`Invalid month "${month}". Expected YYYY-MM.`);
  }

  const [metersRes, readingsRes, billsRes] = await Promise.all([
    axios.get<MeterRecord[]>(`${API_BASE_URL}/meters`),
    axios.get<ReadingRecord[]>(`${API_BASE_URL}/meterReadings`),
    axios.get<Bill[]>(`${API_BASE_URL}/bills`),
  ]);

  const activeMeters = metersRes.data.filter(
    (m) => m.status.toUpperCase() === "ACTIVE",
  );
  const existingBills = billsRes.data;

  let created = 0;
  let skipped = 0;

  for (const meter of activeMeters) {
    const alreadyExists = existingBills.some(
      (b) => b.meterId === meter.id && b.month === month,
    );
    if (alreadyExists) {
      skipped += 1;
      continue;
    }

    const units = Number(
      readingsRes.data
        .filter(
          (r) =>
            r.meterId === meter.id &&
            typeof r.recordedAt === "string" &&
            r.recordedAt.startsWith(month),
        )
        .reduce((sum, r) => sum + (Number(r.consumptionKwh) || 0), 0)
        .toFixed(2),
    );

    const calc = calculateBill(units, tariff);
    const now = new Date().toISOString();
    const dueDate = getNextMonthDueDate(month, tariff.dueDay);

    const newBill: Bill = {
      id: `bill-${crypto.randomUUID()}`,
      userId: meter.ownerId,
      meterId: meter.id,
      zoneId: meter.zoneId,
      month,
      units,
      energyCharge: calc.energyCharge,
      fixedCharge: calc.fixedCharge,
      tax: calc.tax,
      lateFee: 0,
      total: calc.total,
      generatedAt: now,
      dueDate,
      status: "Pending",
    };

    await axios.post(`${API_BASE_URL}/bills`, newBill);

    await axios.post(`${API_BASE_URL}/notifications`, {
      id: `notif-${crypto.randomUUID()}`,
      userId: meter.ownerId,
      channel: "in-app",
      content: `Your electricity bill for ${month} (${calc.total.toFixed(2)}) has been generated. Due date: ${dueDate}.`,
      read: false,
      sent: true,
      createdAt: now,
    });

    await logAudit("system", "bill_generated", "Bill", newBill.id, "success");
    created += 1;
  }

  console.log(`[generateBills] month=${month} created=${created} skipped=${skipped}`);
  return { month, created, skipped };
}

export async function overdueCheck(today: string = new Date().toISOString().slice(0, 10)): Promise<{
  today: string;
  updated: number;
}> {
  const billsRes = await axios.get<Bill[]>(`${API_BASE_URL}/bills`);
  const overdueBills = billsRes.data.filter(
    (b) => b.status === "Pending" && b.dueDate < today,
  );

  let updated = 0;
  for (const bill of overdueBills) {
    const withFee = applyLateFee(bill, tariff);
    await axios.patch(`${API_BASE_URL}/bills/${encodeURIComponent(bill.id)}`, {
      status: "Overdue",
      lateFee: withFee.lateFee,
      total: withFee.total,
    });
    await logAudit("system", "bill_overdue", "Bill", bill.id, "success");
    updated += 1;
  }

  console.log(`[overdueCheck] today=${today} updated=${updated}`);
  return { today, updated };
}
