import { randomUUID } from 'node:crypto'

const tariff = { slabs: [{ upToUnits: 100, rate: 3.5 }, { upToUnits: 200, rate: 4.8 }, { upToUnits: null, rate: 6 }], fixedCharge: 50, taxRate: 0.05 }
const round = (value) => Number(value.toFixed(2))

function calculateTotal(units) {
  let remaining = units
  let previous = 0
  let energy = 0
  for (const slab of tariff.slabs) {
    const slabUnits = slab.upToUnits === null ? remaining : Math.min(remaining, slab.upToUnits - previous)
    energy += slabUnits * slab.rate
    remaining -= slabUnits
    if (slab.upToUnits !== null) previous = slab.upToUnits
    if (remaining <= 0) break
  }
  return round(energy + tariff.fixedCharge + (energy + tariff.fixedCharge) * tariff.taxRate)
}

export function previousMonth(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7)
}

export function createMonthlyBillGenerator({ apiUrl = 'http://localhost:3001', fetchImpl = globalThis.fetch, now = () => new Date() } = {}) {
  const base = apiUrl.replace(/\/+$/, '')
  async function request(path, method = 'GET', body) {
    const response = await fetchImpl(`${base}${path}`, { method, headers: body === undefined ? undefined : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
    if (!response.ok) throw new Error(`${method} ${path} failed with HTTP ${response.status}.`)
    return response.status === 204 ? null : response.json()
  }
  async function all(collection) {
    const rows = []
    let page = 1
    let pages = 1
    do {
      const result = await request(`/${collection}?_page=${page}&_per_page=100`)
      rows.push(...result.data)
      pages = result.pages
      page += 1
    } while (page <= pages)
    return rows
  }
  return async function processMonthlyBills(month = previousMonth(now())) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Billing month must use YYYY-MM format.')
    const [year, monthNumber] = month.split('-').map(Number)
    const start = `${month}-01`
    const end = new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10)
    if (end >= now().toISOString().slice(0, 10)) throw new Error('Bills can only be generated for a completed month.')
    const [meters, readings, users, bills, settings, billDays] = await Promise.all(['meters', 'meterReadings', 'users', 'bills', 'settings', 'billDays'].map(all))
    const meterById = new Map(meters.map((meter) => [meter.id, meter]))
    const activeCustomers = new Set(users.filter((user) => user.role === 'customer' && user.status === 'active').map((user) => user.id))
    const groups = new Map()
    for (const reading of readings) {
      if (!reading.recordedAt?.startsWith(month)) continue
      const meter = meterById.get(reading.meterId)
      if (!meter || meter.ownerId !== reading.ownerId || !activeCustomers.has(reading.ownerId) || !Number.isFinite(Number(reading.consumptionKwh)) || Number(reading.consumptionKwh) < 0) continue
      const daily = groups.get(meter.id) ?? new Map()
      const date = reading.recordedAt.slice(0, 10)
      daily.set(date, (daily.get(date) ?? 0) + Number(reading.consumptionKwh))
      groups.set(meter.id, daily)
    }
    const currency = String(settings.find((setting) => setting.key === 'billing.currency' && setting.scope === 'enterprise')?.value ?? 'INR')
    let created = 0
    let skipped = 0
    for (const [meterId, daily] of groups) {
      const meter = meterById.get(meterId)
      if (bills.some((bill) => bill.meterId === meterId && bill.periodStart === start && bill.periodEnd === end)) { skipped += 1; continue }
      const units = round([...daily.values()].reduce((sum, value) => sum + value, 0))
      const dueAt = new Date(Date.UTC(year, monthNumber, 0) + 21 * 86400000).toISOString().slice(0, 10)
      const today = now().toISOString().slice(0, 10)
      const bill = await request('/bills', 'POST', {
        id: `bill-${randomUUID()}`, ownerId: meter.ownerId, meterId, zoneId: meter.zoneId,
        periodStart: start, periodEnd: end, issuedAt: now().toISOString().slice(0, 10), dueAt,
        amount: calculateTotal(units), currency, unitsConsumedKwh: units, status: dueAt < today ? 'overdue' : 'pending',
      })
      bills.push(bill)
      void request('/auditLogs', 'POST', {
        id: `audit-${randomUUID()}`, userId: 'system', zoneId: meter.zoneId,
        action: 'monthly_bill_generated', entityType: 'Bill', entityId: bill.id,
        details: `Automatically generated bill for meter ${meterId}, period ${start} to ${end}.`,
        createdAt: now().toISOString(),
      }).catch(() => {})
      for (const [date, rawUnits] of [...daily].sort(([left], [right]) => left.localeCompare(right))) {
        const day = await request('/billDays', 'POST', { id: `bill-day-${randomUUID()}`, billId: bill.id, date, unitsConsumedKwh: round(rawUnits) })
        billDays.push(day)
      }
      created += 1
    }
    const today = now().toISOString().slice(0, 10)
    const pending = bills.filter((bill) => bill.status === 'pending' && bill.dueAt < today)
    for (const bill of pending) {
      await request(`/bills/${encodeURIComponent(bill.id)}`, 'PATCH', { status: 'overdue' })
      void request('/auditLogs', 'POST', {
        id: `audit-${randomUUID()}`, userId: 'system', zoneId: bill.zoneId ?? null,
        action: 'bill_marked_overdue', entityType: 'Bill', entityId: bill.id,
        details: `Bill ${bill.id} was marked overdue after its due date passed.`,
        createdAt: now().toISOString(),
      }).catch(() => {})
    }
    return { created, skipped, overdueUpdated: pending.length }
  }
}
