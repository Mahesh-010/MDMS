import assert from 'node:assert/strict'
import test from 'node:test'
import { createMonthlyBillGenerator } from './monthly-bill-generator.js'

function fixture() {
  const db = {
    meters: [{ id: 'm1', ownerId: 'c1', zoneId: 'z1' }],
    users: [{ id: 'c1', role: 'customer', status: 'active' }],
    meterReadings: [
      { id: 'r1', meterId: 'm1', ownerId: 'c1', consumptionKwh: 10, recordedAt: '2026-11-02T09:00:00.000Z' },
      { id: 'r2', meterId: 'm1', ownerId: 'c1', consumptionKwh: 15.5, recordedAt: '2026-11-02T12:00:00.000Z' },
      { id: 'r3', meterId: 'm1', ownerId: 'c1', consumptionKwh: 20, recordedAt: '2026-11-20T12:00:00.000Z' },
      { id: 'outside', meterId: 'm1', ownerId: 'c1', consumptionKwh: 100, recordedAt: '2026-12-01T00:00:00.000Z' },
    ],
    bills: [], billDays: [], auditLogs: [], settings: [{ key: 'billing.currency', scope: 'enterprise', value: 'INR' }],
  }
  const fetchImpl = async (input, options = {}) => {
    const url = new URL(input)
    const [, collection, recordId] = url.pathname.split('/')
    const method = options.method ?? 'GET'
    if (method === 'GET') {
      if (recordId) {
        const item = db[collection].find((row) => row.id === recordId)
        return new Response(JSON.stringify(item), { status: item ? 200 : 404 })
      }
      const items = db[collection]
      const page = Number(url.searchParams.get('_page') ?? 1)
      const perPage = Number(url.searchParams.get('_per_page') ?? 100)
      return new Response(JSON.stringify({ data: items.slice((page - 1) * perPage, page * perPage), pages: Math.max(1, Math.ceil(items.length / perPage)) }), { status: 200 })
    }
    const body = JSON.parse(options.body)
    if (method === 'POST') { db[collection].push(body); return new Response(JSON.stringify(body), { status: 201 }) }
    if (method === 'PATCH') { const item = db[collection].find((row) => row.id === recordId); Object.assign(item, body); return new Response(JSON.stringify(item), { status: 200 }) }
    return new Response(null, { status: 204 })
  }
  return { db, fetchImpl }
}

test('generates one tariff-calculated bill with daily details and avoids duplicate bills', async () => {
  const { db, fetchImpl } = fixture()
  const generate = createMonthlyBillGenerator({ fetchImpl, now: () => new Date('2026-12-09T12:00:00.000Z') })
  const first = await generate('2026-11')
  assert.deepEqual(first, { created: 1, skipped: 0, overdueUpdated: 0 })
  assert.equal(db.bills[0].unitsConsumedKwh, 45.5)
  assert.equal(db.bills[0].currency, 'INR')
  assert.equal(db.bills[0].status, 'pending')
  assert.equal(db.billDays.length, 2)
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(db.auditLogs[0].entityId, db.bills[0].id)
  assert.equal(db.auditLogs[0].userId, 'system')
  assert.equal(db.billDays.find((day) => day.date === '2026-11-02').unitsConsumedKwh, 25.5)
  assert.deepEqual(await generate('2026-11'), { created: 0, skipped: 1, overdueUpdated: 0 })
  assert.equal(db.bills.length, 1)
})

test('marks past due pending bills overdue during processing', async () => {
  const { db, fetchImpl } = fixture()
  db.bills.push({ id: 'old', status: 'pending', dueAt: '2026-12-01' })
  const generate = createMonthlyBillGenerator({ fetchImpl, now: () => new Date('2026-12-09T12:00:00.000Z') })
  const result = await generate('2026-11')
  assert.equal(result.overdueUpdated, 1)
  assert.equal(db.bills.find((bill) => bill.id === 'old').status, 'overdue')
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.ok(db.auditLogs.some((log) => log.action === 'bill_marked_overdue' && log.entityId === 'old'))
})
