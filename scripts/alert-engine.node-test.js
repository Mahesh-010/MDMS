import assert from 'node:assert/strict'
import test from 'node:test'
import { processMeterAlerts } from './alert-engine.js'

function fixture() {
  const db = {
    meters: [{ id: 'm1', ownerId: 'c1', zoneId: 'z1', status: 'active', installedAt: '2026-12-09T00:00:00.000Z' }],
    meterReadings: [], zones: [{ id: 'z1' }],
    users: [
      { id: 'c1', role: 'customer', zoneId: 'z1', status: 'active' },
      { id: 'a1', role: 'zoneAdmin', zoneId: 'z1', status: 'active' },
    ],
    settings: [{ key: 'alert.dailyUsageThresholdKwh', scope: 'zone', zoneId: 'z1', value: 5 }],
    alerts: [], notifications: [], auditLogs: [],
  }
  const fetchImpl = async (input, options = {}) => {
    const url = new URL(input)
    const [, collection] = url.pathname.split('/')
    const method = options.method ?? 'GET'
    if (method === 'GET') return new Response(JSON.stringify({ data: db[collection], pages: 1 }), { status: 200 })
    const record = JSON.parse(options.body)
    db[collection].push(record)
    return new Response(JSON.stringify(record), { status: 201 })
  }
  return { db, fetchImpl }
}

test('daily threshold and spike rules create critical/warning alerts and notify customer and zone admin', async () => {
  const { db, fetchImpl } = fixture()
  db.meterReadings.push(
    { meterId: 'm1', consumptionKwh: 2, recordedAt: '2026-12-09T09:00:00.000Z' },
    { meterId: 'm1', consumptionKwh: 2, recordedAt: '2026-12-09T10:00:00.000Z' },
    { meterId: 'm1', consumptionKwh: 7, recordedAt: '2026-12-09T11:00:00.000Z' },
  )
  const alerts = await processMeterAlerts({ fetchImpl, now: () => new Date('2026-12-09T12:00:00.000Z') })
  assert.deepEqual(alerts.map((alert) => [alert.rule, alert.severity]).sort(), [
    ['consumption-spike', 'critical'], ['high-daily-consumption', 'warning'],
  ])
  assert.equal(db.notifications.length, 3)
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(db.auditLogs.length, 2)
  assert.deepEqual(await processMeterAlerts({ fetchImpl, now: () => new Date('2026-12-09T12:01:00.000Z') }), [])
})

test('an active meter with no recent readings creates a deduplicated warning', async () => {
  const { db, fetchImpl } = fixture()
  db.meters[0].installedAt = '2026-12-07T00:00:00.000Z'
  const options = { fetchImpl, now: () => new Date('2026-12-09T12:00:00.000Z'), inactiveAfterMs: 24 * 60 * 60 * 1000 }
  const alerts = await processMeterAlerts(options)
  assert.equal(alerts[0].rule, 'inactive-meter')
  assert.equal(alerts[0].severity, 'warning')
  assert.equal((await processMeterAlerts(options)).length, 0)
})
