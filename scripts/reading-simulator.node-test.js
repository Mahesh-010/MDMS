import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createMeterReading,
  createReadingSimulator,
  generateConsumptionKwh,
  getRandomIntervalMs,
} from './reading-simulator.js'

function response(data, status = 200) {
  return new Response(data === null ? null : JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function createApiFixture({
  failPostForMeterId,
  commitThenFailForMeterId,
  includeSecondActiveMeter = false,
} = {}) {
  let failingMeterId = failPostForMeterId
  let commitAndFailMeterId = commitThenFailForMeterId
  const data = {
    meters: [
      { id: 'm-active', serialNumber: 'M-1', ownerId: 'u-active', zoneId: 'z-active', status: 'active', latestReadingKwh: 100 },
      { id: 'm-inactive', serialNumber: 'M-2', ownerId: 'u-active', zoneId: 'z-active', status: 'inactive', latestReadingKwh: 200 },
      { id: 'm-maintenance', serialNumber: 'M-3', ownerId: 'u-active', zoneId: 'z-active', status: 'underMaintenance', latestReadingKwh: 300 },
      { id: 'm-inactive-owner', serialNumber: 'M-4', ownerId: 'u-inactive', zoneId: 'z-active', status: 'active', latestReadingKwh: 400 },
      { id: 'm-inactive-zone', serialNumber: 'M-5', ownerId: 'u-active-other-zone', zoneId: 'z-inactive', status: 'active', latestReadingKwh: 500 },
    ],
    users: [
      { id: 'u-active', role: 'customer', status: 'active', zoneId: 'z-active' },
      { id: 'u-inactive', role: 'customer', status: 'inactive', zoneId: 'z-active' },
      { id: 'u-active-other-zone', role: 'customer', status: 'active', zoneId: 'z-inactive' },
    ],
    zones: [
      { id: 'z-active', status: 'active' },
      { id: 'z-inactive', status: 'inactive' },
    ],
    meterReadings: [
      { id: 'old-reading', meterId: 'm-active', readingKwh: 120.5, consumptionKwh: 0.1, recordedAt: '2026-12-08T09:00:00.000Z' },
    ],
    settings: [],
    alerts: [],
    notifications: [],
    bills: [],
    billDays: [],
    payments: [],
    auditLogs: [],
  }
  if (includeSecondActiveMeter) {
    data.meters.push({
      id: 'm-active-2',
      serialNumber: 'M-6',
      ownerId: 'u-active',
      zoneId: 'z-active',
      status: 'active',
      latestReadingKwh: 250,
    })
  }
  const requests = []
  const fetchImpl = async (input, options = {}) => {
    const url = new URL(input)
    const [, collection, recordId] = url.pathname.split('/')
    const method = options.method ?? 'GET'
    requests.push({ collection, recordId, method })

    if (method === 'GET' && recordId) {
      const record = data[collection].find((item) => item.id === recordId)
      return record ? response(record) : response({ message: 'Not found' }, 404)
    }

    if (method === 'GET') {
      const records = data[collection]
      if (!records) return response({ message: 'Not found' }, 404)
      const page = Number(url.searchParams.get('_page') ?? 1)
      const perPage = Number(url.searchParams.get('_per_page') ?? 100)
      return response({
        pages: Math.max(1, Math.ceil(records.length / perPage)),
        data: records.slice((page - 1) * perPage, page * perPage),
      })
    }

    if (method === 'POST' && collection === 'meterReadings') {
      const reading = JSON.parse(options.body)
      if (reading.meterId === failingMeterId) {
        return response({ message: 'Simulated POST failure' }, 503)
      }
      if (data.meterReadings.some((item) => item.id === reading.id)) {
        return response({ message: 'Duplicate ID' }, 409)
      }
      data.meterReadings.push(reading)
      if (reading.meterId === commitAndFailMeterId) {
        commitAndFailMeterId = null
        throw new TypeError('Simulated connection drop after commit')
      }
      return response(reading, 201)
    }

    if (method === 'PATCH') {
      const record = data[collection]?.find((item) => item.id === recordId)
      if (!record) return response({ message: 'Not found' }, 404)
      Object.assign(record, JSON.parse(options.body))
      return response(record)
    }

    return response({ message: 'Unexpected request' }, 500)
  }

  return {
    data,
    fetchImpl,
    requests,
    setFailPostForMeterId(meterId) {
      failingMeterId = meterId
    },
  }
}

test('consumption is positive and bounded by realistic household power levels', () => {
  const normal = generateConsumptionKwh(20_000, () => 0.5, new Date('2026-12-08T12:00:00'))
  const high = generateConsumptionKwh(30_000, () => 0.01, new Date('2026-12-08T12:00:00'))
  const idle = generateConsumptionKwh(20_000, () => 0.08, new Date('2026-12-08T12:00:00'))

  assert.ok(idle > 0)
  assert.ok(normal > idle)
  assert.ok(high > normal)
  assert.ok(high < 1)
  assert.throws(() => generateConsumptionKwh(0), /positive number/)
})

test('simulator interval selection stays within configured bounds', () => {
  assert.equal(getRandomIntervalMs(10_000, 30_000, () => 0), 10_000)
  assert.equal(getRandomIntervalMs(10_000, 30_000, () => 0.5), 20_000)
  assert.equal(getRandomIntervalMs(10_000, 30_000, () => 1), 30_000)
})

test('meter readings carry identity, assignment, timestamp, and monotonic cumulative usage', () => {
  const meter = {
    id: 'meter-1',
    ownerId: 'customer-1',
    zoneId: 'zone-1',
    latestReadingKwh: 12450.5,
  }
  const reading = createMeterReading(meter, 0.32, new Date('2026-12-08T10:00:00.000Z'))

  assert.match(reading.id, /^meter-reading-/)
  assert.equal(reading.meterId, meter.id)
  assert.equal(reading.ownerId, meter.ownerId)
  assert.equal(reading.zoneId, meter.zoneId)
  assert.equal(reading.consumptionKwh, 0.32)
  assert.equal(reading.readingKwh, 12450.82)
  assert.equal(reading.recordedAt, '2026-12-08T10:00:00.000Z')
})

test('simulator records only valid active meters and never decreases cumulative readings', async () => {
  const fixture = createApiFixture()
  const simulator = createReadingSimulator({
    apiUrl: 'http://localhost:3001',
    fetchImpl: fixture.fetchImpl,
    random: () => 0.5,
    now: () => new Date('2026-12-08T10:00:00.000Z'),
    logger: { info() {}, error() {} },
  })

  const firstCycle = await simulator.runOnce()
  assert.equal(firstCycle.generated, 1)
  assert.equal(firstCycle.skipped, 4)
  assert.equal(firstCycle.failures.length, 0)
  assert.equal(fixture.data.meterReadings.length, 2)

  const firstReading = fixture.data.meterReadings.at(-1)
  assert.ok(firstReading.readingKwh > 120.5)
  assert.equal(firstReading.ownerId, 'u-active')
  assert.equal(firstReading.zoneId, 'z-active')
  assert.equal(fixture.data.meters[0].latestReadingKwh, firstReading.readingKwh)
  assert.equal(
    fixture.data.meterReadings.some((reading) => reading.meterId !== 'm-active' && reading.id !== 'old-reading'),
    false,
  )

  const secondCycle = await simulator.runOnce()
  assert.equal(secondCycle.generated, 1)
  const secondReading = fixture.data.meterReadings.at(-1)
  assert.ok(secondReading.readingKwh > firstReading.readingKwh)
  assert.notEqual(secondReading.id, firstReading.id)
  assert.equal(fixture.data.meters[0].latestReadingKwh, secondReading.readingKwh)
})

test('simulator generates readings for multiple active meters', async () => {
  const fixture = createApiFixture({ includeSecondActiveMeter: true })
  const simulator = createReadingSimulator({
    fetchImpl: fixture.fetchImpl,
    random: () => 0.5,
    logger: { info() {}, error() {} },
  })

  const result = await simulator.runOnce({ intervalMs: 20_000 })
  assert.equal(result.generated, 2)
  assert.equal(
    fixture.data.meterReadings.filter((reading) => reading.id !== 'old-reading').length,
    2,
  )
  assert.ok(
    fixture.data.meters
      .filter((meter) => ['m-active', 'm-active-2'].includes(meter.id))
      .every((meter) =>
        fixture.data.meterReadings.some(
          (reading) =>
            reading.meterId === meter.id &&
            reading.readingKwh === meter.latestReadingKwh,
        ),
      ),
  )
})

test('an API failure for one reading is reported without stopping later cycles', async () => {
  const fixture = createApiFixture({ failPostForMeterId: 'm-active' })
  const simulator = createReadingSimulator({
    fetchImpl: fixture.fetchImpl,
    logger: { info() {}, error() {} },
  })

  const result = await simulator.runOnce()
  assert.equal(result.generated, 0)
  assert.equal(result.failures.length, 1)
  assert.equal(fixture.data.meterReadings.length, 1)

  fixture.setFailPostForMeterId(null)
  const nextCycle = await simulator.runOnce()
  assert.equal(nextCycle.generated, 1)
  assert.equal(nextCycle.failures.length, 0)
})

test('simulator stops scheduling cycles when manually stopped', async () => {
  const fixture = createApiFixture()
  const simulator = createReadingSimulator({
    minIntervalMs: 20,
    maxIntervalMs: 20,
    fetchImpl: fixture.fetchImpl,
    random: () => 0.5,
    logger: { info() {}, error() {} },
  })

  simulator.start()
  for (let attempt = 0; attempt < 100 && fixture.data.meterReadings.length < 2; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  simulator.stop()
  const savedCount = fixture.data.meterReadings.length
  await new Promise((resolve) => setTimeout(resolve, 60))

  assert.equal(savedCount, 2)
  assert.equal(fixture.data.meterReadings.length, savedCount)
})

test('a connection drop after commit does not create a duplicate reading', async () => {
  const fixture = createApiFixture({ commitThenFailForMeterId: 'm-active' })
  const simulator = createReadingSimulator({
    fetchImpl: fixture.fetchImpl,
    random: () => 0.5,
    now: () => new Date('2026-12-08T10:00:00.000Z'),
    logger: { info() {}, error() {} },
  })

  const result = await simulator.runOnce({ intervalMs: 20_000 })
  assert.equal(result.generated, 1)
  assert.equal(result.failures.length, 0)
  assert.equal(
    fixture.data.meterReadings.filter((reading) => reading.meterId === 'm-active').length,
    2,
  )
  assert.equal(fixture.data.meters[0].latestReadingKwh, fixture.data.meterReadings.at(-1).readingKwh)
})
