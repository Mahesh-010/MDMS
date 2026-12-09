import { randomUUID } from 'node:crypto'

const DEFAULT_INACTIVE_AFTER_MS = 24 * 60 * 60 * 1000
const DEFAULT_SPIKE_MULTIPLIER = 3

function id(prefix) {
  return `${prefix}-${randomUUID()}`
}

function utcDay(timestamp) {
  return new Date(timestamp).toISOString().slice(0, 10)
}

/** Evaluate stored readings and create deduplicated alerts and notifications. */
export async function processMeterAlerts({
  apiUrl = 'http://localhost:3001',
  fetchImpl = globalThis.fetch,
  now = () => new Date(),
  inactiveAfterMs = DEFAULT_INACTIVE_AFTER_MS,
  spikeMultiplier = DEFAULT_SPIKE_MULTIPLIER,
}) {
  const base = apiUrl.replace(/\/+$/, '')
  async function request(path, method = 'GET', body) {
    const response = await fetchImpl(`${base}${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (!response.ok) throw new Error(`${method} ${path} failed with HTTP ${response.status}.`)
    return response.status === 204 ? null : response.json()
  }
  async function all(collection) {
    const page = await request(`/${collection}?_page=1&_per_page=10000`)
    return page.data
  }

  const [meters, readings, zones, users, settings, alerts] = await Promise.all(
    ['meters', 'meterReadings', 'zones', 'users', 'settings', 'alerts'].map(all),
  )
  const created = []
  const timestamp = now().toISOString()
  const zoneSettings = new Map(settings
    .filter((setting) => setting.key === 'alert.dailyUsageThresholdKwh' && setting.scope === 'zone')
    .map((setting) => [setting.zoneId, Number(setting.value)]))
  async function createAlert(meter, rule, severity, title, message) {
    const duplicate = alerts.some((alert) =>
      alert.meterId === meter.id && alert.rule === rule && ['open', 'acknowledged'].includes(alert.status),
    )
    if (duplicate) return
    const alert = {
      id: id('alert'), userId: meter.ownerId, zoneId: meter.zoneId, meterId: meter.id,
      rule, title, message, severity, status: 'open', createdAt: timestamp,
    }
    const saved = await request('/alerts', 'POST', alert)
    alerts.push(saved)
    created.push(saved)
    void request('/auditLogs', 'POST', {
      id: id('audit'), userId: 'system', zoneId: meter.zoneId,
      action: 'alert_generated', entityType: 'Alert', entityId: saved.id,
      details: `Automatic alert rule ${rule} created a ${severity} alert for meter ${meter.id}.`,
      createdAt: timestamp,
    }).catch(() => {})
    const recipients = users.filter((user) => user.status === 'active' &&
      (user.id === meter.ownerId || (user.role === 'zoneAdmin' && user.zoneId === meter.zoneId && severity !== 'critical')))
    for (const recipient of recipients) {
      await request('/notifications', 'POST', {
        id: id('notification'), userId: recipient.id, title, message,
        createdAt: timestamp, readAt: null,
      })
    }
  }

  for (const meter of meters.filter((item) => item.status === 'active')) {
    const meterReadings = readings.filter((reading) => reading.meterId === meter.id)
      .sort((left, right) => left.recordedAt.localeCompare(right.recordedAt))
    const recent = meterReadings.at(-1)
    if (recent) {
      const todayUsage = meterReadings.filter((reading) => utcDay(reading.recordedAt) === utcDay(timestamp))
        .reduce((sum, reading) => sum + Number(reading.consumptionKwh || 0), 0)
      const threshold = zoneSettings.get(meter.zoneId)
      if (Number.isFinite(threshold) && threshold > 0 && todayUsage > threshold) {
        await createAlert(meter, 'high-daily-consumption', 'warning', 'High daily consumption',
          `Daily usage reached ${todayUsage.toFixed(2)} kWh, above the zone threshold of ${threshold} kWh.`)
      }
      if (meterReadings.length >= 2) {
        const previous = meterReadings.slice(0, -1).slice(-5)
        const average = previous.reduce((sum, reading) => sum + Number(reading.consumptionKwh || 0), 0) / previous.length
        if (average > 0 && Number(recent.consumptionKwh) >= average * spikeMultiplier) {
          await createAlert(meter, 'consumption-spike', 'critical', 'Unusual consumption spike',
            `Recent consumption of ${Number(recent.consumptionKwh).toFixed(2)} kWh is at least ${spikeMultiplier} times the recent average.`)
        }
      }
    }
    const latestTime = recent ? Date.parse(recent.recordedAt) : Date.parse(meter.installedAt)
    if (Number.isFinite(latestTime) && Date.parse(timestamp) - latestTime >= inactiveAfterMs) {
      await createAlert(meter, 'inactive-meter', 'warning', 'Meter readings stopped',
        `No reading has been received for at least ${Math.round(inactiveAfterMs / 3_600_000)} hours.`)
    }
  }
  return created
}

export { DEFAULT_INACTIVE_AFTER_MS }
