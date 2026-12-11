
import { useCallback, useEffect, useRef, useState } from 'react'
import { ChartCard } from '../../shared/components/ChartCard'
import { EmptyState } from '../../shared/components/EmptyState'
import { Loader } from '../../shared/components/Loader'
import { PageHeader } from '../../shared/components/PageHeader'
import { StatCard } from '../../shared/components/StatCard'
import type { TimeRange } from '../../shared/components/TimeRangeToggle'
import { usePolling } from '../../shared/hooks/usePolling'
import { sumConsumptionSeries } from '../../shared/services/consumptionAnalytics'
import type {
  ConsumptionPeriod,
  CustomerConsumptionPoint,
  Meter,
} from '../../shared/types'
import { ConsumptionAreaChart } from '../components/ConsumptionAreaChart'
import {
  getCustomerConsumption,
  getCustomerMeterData,
} from '../services/meterDataService'
import type { MeterDataResponse } from '../services/meterDataService'
import './MeterDataPage.css'
import { LocalizedText } from '../../i18n/LocalizedText'

const periodMap: Record<TimeRange, ConsumptionPeriod> = {
  day: 'day',
  week: 'week',
  month: 'month',
  year: 'year',
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value.slice(0, 10)}T00:00:00Z`))
}

function formatNumber(value: number) {
  return value.toLocaleString('en-IN', {
    maximumFractionDigits: 2,
  })
}

function formatTime(value: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(value))
}

function areSeriesEqual(
  left: readonly CustomerConsumptionPoint[],
  right: readonly CustomerConsumptionPoint[],
): boolean {
  return (
    left.length === right.length &&
    left.every(
      (point, index) =>
        point.id === right[index].id &&
        point.label === right[index].label &&
        point.unitsKwh === right[index].unitsKwh,
    )
  )
}

function meterStatusLabel(status: Meter['status']) {
  if (status === 'active') return 'Active'
  if (status === 'inactive') return 'Inactive'
  return 'Under maintenance'
}

function meterStatusClass(status: Meter['status']) {
  if (status === 'active') return 'meter-status--active'
  if (status === 'inactive') return 'meter-status--inactive'
  return 'meter-status--maintenance'
}

export default function MeterDataPage() {
  const [data, setData] = useState<MeterDataResponse | null>(null)
  const [selectedMeterId, setSelectedMeterId] = useState('')
  const [period, setPeriod] = useState<TimeRange>('month')
  const [consumption, setConsumption] =
    useState<CustomerConsumptionPoint[]>([])
  const [loading, setLoading] = useState(true)
  const [chartLoading, setChartLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [chartError, setChartError] = useState<string | null>(null)
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null)
  const periodRef = useRef<TimeRange>('month')

  const selectedMeter =
    data?.meters.find((meter) => meter.id === selectedMeterId) ??
    data?.meters[0] ??
    null

  const loadChart = useCallback(
    (userId: string, selectedPeriod: TimeRange) =>
      getCustomerConsumption(userId, periodMap[selectedPeriod]),
    [],
  )

  const loadMeters = useCallback(() => getCustomerMeterData(), [])

  useEffect(() => {
    let active = true

    void loadMeters()
      .then((result) => {
        if (active) {
          setData(result)
          setLastSyncedAt(new Date().toISOString())
          setSelectedMeterId((current) =>
            result.meters.some((meter) => meter.id === current)
              ? current
              : result.meters[0]?.id ?? '',
          )
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load meter information.',
          )
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [loadMeters])

  useEffect(() => {
    if (!data) return

    let active = true

    void loadChart(data.customer.id, period)
      .then((result) => {
        if (active) {
          setConsumption((current) =>
            areSeriesEqual(current, result) ? current : result,
          )
          setLastSyncedAt(new Date().toISOString())
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setChartError(
            err instanceof Error
              ? err.message
              : 'Unable to load consumption history.',
          )
          setConsumption([])
        }
      })
      .finally(() => {
        if (active) setChartLoading(false)
      })

    return () => {
      active = false
    }
  }, [data, period, loadChart])

  const customerId = data?.customer.id ?? ''

  const pollMeterData = useCallback(async () => {
    if (!customerId) return
    const [meterResult, chartResult] = await Promise.all([
      loadMeters(),
      loadChart(customerId, periodRef.current),
    ])

    setData(meterResult)
    setSelectedMeterId((current) =>
      meterResult.meters.some((meter) => meter.id === current)
        ? current
        : meterResult.meters[0]?.id ?? '',
    )
    setConsumption((current) =>
      areSeriesEqual(current, chartResult) ? current : chartResult,
    )
    setLastSyncedAt(new Date().toISOString())
  }, [customerId, loadChart, loadMeters])

  usePolling(pollMeterData, 10_000, {
    enabled: Boolean(data) && !loading,
  })

  if (loading) {
    return (
      <div className="meter-loading">
        <Loader label="Loading meter information..." size="large" />
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="meter-page">
        <PageHeader
          title="Meter Data"
          subtitle="View your electricity meter information and readings."
        />

        <div className="meter-error" role="alert">
          <h2><LocalizedText text={"Unable to load meter data"} /></h2>
          <p>{error ?? 'Meter information is unavailable.'}</p>
          <button
            className="ui-button ui-button--primary"
            type="button"
            onClick={() => {
              setLoading(true)
              setError(null)
              void loadMeters()
                .then((result) => {
                  setData(result)
                  setSelectedMeterId((current) =>
                    result.meters.some((meter) => meter.id === current)
                      ? current
                      : result.meters[0]?.id ?? '',
                  )
                })
                .catch((err: unknown) => {
                  setError(
                    err instanceof Error
                      ? err.message
                      : 'Unable to load meter information.',
                  )
                })
                .finally(() => setLoading(false))
            }}
          >
            <LocalizedText text={"Try again"} /></button>
        </div>
      </div>
    )
  }

  const activeMeters = data.meters.filter(
    (meter) => meter.status === 'active',
  ).length

  const maintenanceMeters = data.meters.filter(
    (meter) => meter.status === 'underMaintenance',
  ).length
  const consumptionTotal = sumConsumptionSeries(consumption)

  return (
    <div className="meter-page">
      <PageHeader
        title="Meter Data"
        subtitle="View your registered electricity meters and consumption history."
      />

      <section className="meter-summary">
        <StatCard
          label="Total Meters"
          value={data.meters.length}
          hint="Meters registered to your account"
        />

        <StatCard
          label="Active Meters"
          value={activeMeters}
          hint="Currently active"
        />

        <StatCard
          label="Under Maintenance"
          value={maintenanceMeters}
          hint="Requires maintenance"
        />

        <StatCard
          label="Zone"
          value={data.zone?.name ?? 'Not assigned'}
          hint="Your service zone"
        />
      </section>

      <section className="meter-main-card">
        <div className="meter-section-heading">
          <div>
            <h2><LocalizedText text={"Your Registered Meters"} /></h2>
            <p><LocalizedText text={"Meter information linked to your customer account"} /></p>
          </div>

          <span className="meter-count">
            {data.meters.length} <LocalizedText text={"meter(s)"} />{lastSyncedAt ? ` · Last synced ${formatTime(lastSyncedAt)}` : ''}
          </span>
        </div>

        {data.meters.length > 0 ? (
          <>
            {data.meters.length > 1 && (
              <div className="meter-selector">
                <label htmlFor="meter-select"><LocalizedText text={"Select meter"} /></label>
                <select
                  id="meter-select"
                  value={selectedMeter?.id ?? ''}
                  onChange={(event) =>
                    setSelectedMeterId(event.target.value)
                  }
                >
                  {data.meters.map((meter) => (
                    <option key={meter.id} value={meter.id}>
                      {meter.serialNumber} ({meter.id})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {selectedMeter && (
              <div className="meter-detail-grid">
                <div className="meter-detail-item">
                  <span><LocalizedText text={"Meter ID"} /></span>
                  <strong>{selectedMeter.id}</strong>
                </div>

                <div className="meter-detail-item">
                  <span><LocalizedText text={"Serial Number"} /></span>
                  <strong>{selectedMeter.serialNumber}</strong>
                </div>

                <div className="meter-detail-item">
                  <span><LocalizedText text={"Installation Date"} /></span>
                  <strong>{formatDate(selectedMeter.installedAt)}</strong>
                </div>

                <div className="meter-detail-item">
                  <span><LocalizedText text={"Meter Status"} /></span>
                  <strong>
                    <span
                      className={`meter-status ${meterStatusClass(selectedMeter.status)}`}
                    >
                      {meterStatusLabel(selectedMeter.status)}
                    </span>
                  </strong>
                </div>

                <div className="meter-detail-item">
                  <span><LocalizedText text={"Latest Recorded Meter Reading"} /></span>
                  <strong>
                    {formatNumber(selectedMeter.latestReadingKwh)} kWh
                  </strong>
                </div>

                <div className="meter-detail-item">
                  <span><LocalizedText text={"Customer"} /></span>
                  <strong>{data.customer.name}</strong>
                </div>
              </div>
            )}
          </>
        ) : (
          <EmptyState
            title="No meters registered"
            description="There are currently no electricity meters linked to your account."
          />
        )}
      </section>

      <ChartCard
        title="Consumption History"
        subtitle={
          period === 'day'
            ? `Hourly allocation from daily reading · Total: ${formatNumber(consumptionTotal)} kWh`
            : `Your customer-account consumption · Total: ${formatNumber(consumptionTotal)} kWh`
        }
        timeRange={period}
        onTimeRangeChange={(nextPeriod) => {
          if (nextPeriod !== period) {
            periodRef.current = nextPeriod
            setChartLoading(true)
            setChartError(null)
            setPeriod(nextPeriod)
          }
        }}
      >
        {chartLoading ? (
          <div className="meter-chart-message">
            <Loader label="Loading consumption history..." />
          </div>
        ) : chartError ? (
          <div className="meter-chart-message" role="alert">
            <p>{chartError}</p>
          </div>
        ) : consumption.length === 0 ? (
          <EmptyState
            title="No consumption data"
            description="No readings are available for the selected period."
          />
        ) : (
          <ConsumptionAreaChart className="meter-chart" data={consumption} />
        )}
      </ChartCard>

      <section className="meter-main-card meter-history-card">
        <div className="meter-section-heading">
          <div>
            <h2><LocalizedText text={"Reading History"} /></h2>
            <p><LocalizedText text={"Recorded consumption for the selected period"} /></p>
          </div>
        </div>

        {consumption.length > 0 ? (
          <div className="meter-history-table-wrapper">
            <table className="meter-history-table">
              <thead>
                <tr>
                  <th><LocalizedText text={"Period"} /></th>
                  <th><LocalizedText text={"Start Date"} /></th>
                  <th><LocalizedText text={"Consumption"} /></th>
                </tr>
              </thead>

              <tbody>
                {[...consumption].reverse().map((point) => (
                  <tr key={point.id}>
                    <td>{point.label}</td>
                    <td>{formatDate(point.periodStart)}</td>
                    <td className="meter-reading-value">
                      {formatNumber(point.unitsKwh)} kWh
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title="No reading history"
            description="Reading history will appear here when data is available."
          />
        )}
      </section>

      <div className="meter-readonly-note">
        <span>ⓘ</span>
        <p>
          <LocalizedText text={"Meter information and readings are displayed in read-only mode. Meter configuration cannot be changed in Phase 1."} /></p>
      </div>
    </div>
  )
}