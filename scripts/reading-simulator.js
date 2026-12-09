import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { processMeterAlerts } from './alert-engine.js'
import { createMonthlyBillGenerator } from './monthly-bill-generator.js'

const DEFAULT_API_URL = 'http://localhost:3001'
const DEFAULT_MIN_INTERVAL_MS = 10_000
const DEFAULT_MAX_INTERVAL_MS = 30_000
const PAGE_SIZE = 100

class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

function round(value, digits = 4) {
  return Number(value.toFixed(digits))
}

function randomBetween(min, max, random) {
  return min + random() * (max - min)
}

export function generateConsumptionKwh(
  intervalMs,
  random = Math.random,
  recordedAt = new Date(),
) {
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
    throw new Error('The reading interval must be a positive number.')
  }

  const isPeakTime = recordedAt.getHours() >= 18 && recordedAt.getHours() < 23
  const idleChance = recordedAt.getHours() < 6 ? 0.3 : 0.08
  const event = random()
  let watts

  if (event < 0.002) {
    watts = randomBetween(15_000, 30_000, random)
  } else if (event < 0.002 + (isPeakTime ? 0.12 : 0.05)) {
    watts = randomBetween(4_000, 12_000, random)
  } else if (event < 0.002 + (isPeakTime ? 0.12 : 0.05) + idleChance) {
    watts = randomBetween(50, 300, random)
  } else {
    watts = randomBetween(250, 5_000, random)
  }

  const consumption = round((watts * intervalMs) / 3_600_000_000)
  return Math.max(0.0001, consumption)
}

export function createMeterReading(meter, consumptionKwh, recordedAt = new Date()) {
  if (!Number.isFinite(consumptionKwh) || consumptionKwh <= 0) {
    throw new Error('Consumption must be a positive finite number.')
  }

  return {
    id: `meter-reading-${randomUUID()}`,
    meterId: meter.id,
    ownerId: meter.ownerId,
    zoneId: meter.zoneId,
    readingKwh: round(meter.latestReadingKwh + consumptionKwh),
    consumptionKwh: round(consumptionKwh),
    recordedAt: recordedAt.toISOString(),
  }
}

export function getRandomIntervalMs(
  minIntervalMs = DEFAULT_MIN_INTERVAL_MS,
  maxIntervalMs = DEFAULT_MAX_INTERVAL_MS,
  random = Math.random,
) {
  if (
    !Number.isSafeInteger(minIntervalMs) ||
    !Number.isSafeInteger(maxIntervalMs) ||
    minIntervalMs <= 0 ||
    maxIntervalMs < minIntervalMs
  ) {
    throw new Error('Simulator interval bounds must be positive and ordered.')
  }

  const randomValue = Math.min(Math.max(random(), 0), 1 - Number.EPSILON)
  return Math.min(
    maxIntervalMs,
    minIntervalMs +
      Math.floor(randomValue * (maxIntervalMs - minIntervalMs + 1)),
  )
}

function asPositiveInteger(value, fallback, name) {
  if (value === undefined) return fallback
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive whole number of milliseconds.`)
  }
  return parsed
}

export function createReadingSimulator({
  apiUrl = DEFAULT_API_URL,
  minIntervalMs = DEFAULT_MIN_INTERVAL_MS,
  maxIntervalMs = DEFAULT_MAX_INTERVAL_MS,
  random = Math.random,
  fetchImpl = globalThis.fetch,
  logger = console,
  now = () => new Date(),
} = {}) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('A Fetch API implementation is required.')
  }
  if (
    !Number.isSafeInteger(minIntervalMs) ||
    !Number.isSafeInteger(maxIntervalMs) ||
    minIntervalMs <= 0 ||
    maxIntervalMs < minIntervalMs
  ) {
    throw new Error('Simulator interval bounds must be positive and ordered.')
  }

  const normalizedApiUrl = apiUrl.replace(/\/+$/, '')
  const latestReadings = new Map()
  const processBills = createMonthlyBillGenerator({ apiUrl: normalizedApiUrl, fetchImpl, now })
  let initialized = false
  let lastBillingDate = null
  let running = false
  let timer = null
  let resolveDelay = null

  async function request(path, { method = 'GET', body } = {}) {
    let response
    try {
      response = await fetchImpl(`${normalizedApiUrl}${path}`, {
        method,
        headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      })
    } catch (error) {
      throw new Error(`Request to ${path} failed: ${error.message}`, { cause: error })
    }

    if (!response.ok) {
      throw new ApiError(
        `${method} ${path} failed with HTTP ${response.status}.`,
        response.status,
      )
    }
    if (response.status === 204) return null

    try {
      return await response.json()
    } catch (error) {
      throw new Error(`Response from ${path} was not valid JSON.`, { cause: error })
    }
  }

  async function getAllRecords(collection) {
    const records = []
    let page = 1
    let totalPages = 1

    do {
      const params = new URLSearchParams({
        _page: String(page),
        _per_page: String(PAGE_SIZE),
      })
      const result = await request(`/${collection}?${params}`)
      if (!result || !Array.isArray(result.data) || !Number.isInteger(result.pages)) {
        throw new Error(`Unexpected paginated response from /${collection}.`)
      }

      records.push(...result.data)
      totalPages = result.pages
      page += 1
    } while (page <= totalPages)

    return records
  }

  async function initialize() {
    const [meters, readings] = await Promise.all([
      getAllRecords('meters'),
      getAllRecords('meterReadings'),
    ])

    for (const meter of meters) {
      latestReadings.set(meter.id, meter.latestReadingKwh)
    }
    for (const reading of readings) {
      const current = latestReadings.get(reading.meterId) ?? 0
      latestReadings.set(
        reading.meterId,
        Math.max(current, reading.readingKwh),
      )
    }
    initialized = true
  }

  async function saveReading(meter, reading) {
    try {
      const savedReading = await request('/meterReadings', {
        method: 'POST',
        body: reading,
      })
      if (
        savedReading.meterId !== reading.meterId ||
        savedReading.readingKwh !== reading.readingKwh
      ) {
        throw new Error(`The API did not save reading ${reading.id} as requested.`)
      }
    } catch (postError) {
      try {
        const params = new URLSearchParams({
          meterId: reading.meterId,
          recordedAt: reading.recordedAt,
          _page: '1',
          _per_page: '10',
        })
        const existing = await request(`/meterReadings?${params}`)
        const wasSaved = existing.data?.some(
          (item) =>
            item.readingKwh === reading.readingKwh &&
            item.consumptionKwh === reading.consumptionKwh,
        )
        if (!wasSaved) throw postError
      } catch (lookupError) {
        throw new Error(
          `Could not confirm whether reading ${reading.id} was saved.`,
          { cause: lookupError },
        )
      }
    }

    latestReadings.set(meter.id, reading.readingKwh)
    const updatedMeter = await request(`/meters/${encodeURIComponent(meter.id)}`, {
      method: 'PATCH',
      body: { latestReadingKwh: reading.readingKwh },
    })
    if (updatedMeter.latestReadingKwh !== reading.readingKwh) {
      throw new Error(`The latest reading for meter ${meter.id} was not updated.`)
    }
  }

  async function runOnce({ intervalMs = getRandomIntervalMs(minIntervalMs, maxIntervalMs, random) } = {}) {
    if (!initialized) await initialize()

    const [meters, users, zones] = await Promise.all([
      getAllRecords('meters'),
      getAllRecords('users'),
      getAllRecords('zones'),
    ])
    const usersById = new Map(users.map((user) => [user.id, user]))
    const zonesById = new Map(zones.map((zone) => [zone.id, zone]))
    const recordedAt = now()
    let generated = 0
    let skipped = 0
    const failures = []

    for (const meter of meters) {
      if (meter.status !== 'active') {
        skipped += 1
        continue
      }

      const owner = usersById.get(meter.ownerId)
      const zone = zonesById.get(meter.zoneId)
      if (
        !owner ||
        owner.role !== 'customer' ||
        owner.status !== 'active' ||
        !zone ||
        zone.status !== 'active' ||
        owner.zoneId !== meter.zoneId
      ) {
        skipped += 1
        continue
      }

      try {
        const previousReading = Math.max(
          Number(meter.latestReadingKwh) || 0,
          latestReadings.get(meter.id) ?? 0,
        )
        const consumptionKwh = generateConsumptionKwh(
          intervalMs,
          random,
          recordedAt,
        )
        const reading = {
          id: `meter-reading-${randomUUID()}`,
          meterId: meter.id,
          ownerId: meter.ownerId,
          zoneId: meter.zoneId,
          readingKwh: round(previousReading + consumptionKwh),
          consumptionKwh,
          recordedAt: recordedAt.toISOString(),
        }

        await saveReading(meter, reading)
        generated += 1
      } catch (error) {
        failures.push({ meterId: meter.id, error })
        logger.error(
          `[simulator] ${meter.serialNumber ?? meter.id}: ${error.message}`,
        )
      }
    }

    let alertsCreated = 0
    try {
      alertsCreated = (await processMeterAlerts({
        apiUrl: normalizedApiUrl,
        fetchImpl,
        now,
        inactiveAfterMs: asPositiveInteger(
          process.env.ALERT_INACTIVE_AFTER_MS,
          24 * 60 * 60 * 1000,
          'ALERT_INACTIVE_AFTER_MS',
        ),
      })).length
    } catch (error) {
      failures.push({ meterId: null, error })
      logger.error(`[alert-engine] Evaluation failed: ${error.message}`)
    }

    const billingDate = recordedAt.toISOString().slice(0, 10)
    let billsCreated = 0
    if (billingDate !== lastBillingDate) {
      try {
        const billing = await processBills()
        billsCreated = billing.created
        lastBillingDate = billingDate
        logger.info(`[billing] ${billing.created} bill(s) created; ${billing.overdueUpdated} bill(s) marked overdue.`)
      } catch (error) {
        failures.push({ meterId: null, error })
        logger.error(`[billing] Processing failed: ${error.message}`)
      }
    }

    return { generated, skipped, alertsCreated, billsCreated, failures }
  }

  function delayUntilNextCycle(intervalMs) {
    return new Promise((resolve) => {
      resolveDelay = resolve
      timer = setTimeout(() => {
        timer = null
        resolveDelay = null
        resolve()
      }, intervalMs)
    })
  }

  async function runLoop() {
    while (running) {
      const intervalMs = getRandomIntervalMs(minIntervalMs, maxIntervalMs, random)
      await delayUntilNextCycle(intervalMs)
      if (!running) break

      try {
        const result = await runOnce({ intervalMs })
        logger.info(
          `[simulator] ${result.generated} reading(s) saved; ${result.alertsCreated} alert(s) and ${result.billsCreated} bill(s) created; ${result.skipped} inactive or invalid meter(s) skipped.`,
        )
      } catch (error) {
        logger.error(`[simulator] Cycle failed; it will retry: ${error.message}`)
      }

    }
  }

  function start() {
    if (running) return
    running = true
    void runLoop()
  }

  function stop() {
    running = false
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
      resolveDelay?.()
      resolveDelay = null
    }
  }

  return { runOnce, start, stop }
}

function main() {
  const minIntervalMs = asPositiveInteger(
    process.env.SIMULATOR_MIN_INTERVAL_MS,
    DEFAULT_MIN_INTERVAL_MS,
    'SIMULATOR_MIN_INTERVAL_MS',
  )
  const maxIntervalMs = asPositiveInteger(
    process.env.SIMULATOR_MAX_INTERVAL_MS,
    DEFAULT_MAX_INTERVAL_MS,
    'SIMULATOR_MAX_INTERVAL_MS',
  )
  if (maxIntervalMs < minIntervalMs) {
    throw new Error('SIMULATOR_MAX_INTERVAL_MS must be >= SIMULATOR_MIN_INTERVAL_MS.')
  }

  const simulator = createReadingSimulator({
    apiUrl: process.env.SIMULATOR_API_URL ?? DEFAULT_API_URL,
    minIntervalMs,
    maxIntervalMs,
  })

  process.once('SIGINT', () => {
    console.info('\n[simulator] Stopping.')
    simulator.stop()
  })
  process.once('SIGTERM', () => {
    console.info('\n[simulator] Stopping.')
    simulator.stop()
  })

  console.info(
    `[simulator] Running against ${process.env.SIMULATOR_API_URL ?? DEFAULT_API_URL}; ` +
      `reading interval ${minIntervalMs / 1000}-${maxIntervalMs / 1000}s. Press Ctrl+C to stop.`,
  )
  simulator.start()
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main()
  } catch (error) {
    console.error(`[simulator] ${error.message}`)
    process.exitCode = 1
  }
}
