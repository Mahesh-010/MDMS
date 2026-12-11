import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChartCard } from '../../shared/components/ChartCard'
import { EmptyState } from '../../shared/components/EmptyState'
import { Loader } from '../../shared/components/Loader'
import { PageHeader } from '../../shared/components/PageHeader'
import { StatCard } from '../../shared/components/StatCard'
import { formatCurrency } from '../../shared/utils/formatCurrency'
import { formatDate, formatDateTime, formatTime } from '../../shared/utils/formatDate'
import type { TimeRange } from '../../shared/components/TimeRangeToggle'
import { usePolling } from '../../shared/hooks/usePolling'
import {
  sumConsumptionSeries,
} from '../../shared/services/consumptionAnalytics'
import { ConsumptionAreaChart } from '../components/ConsumptionAreaChart'
import {
  getConsumptionSeries,
  getDashboardProfile,
  getDashboardSummary,
  getDashboardZone,
  getPrimaryMeter,
} from '../services/dashboardService'
import type { DashboardChartPoint, DashboardData } from '../types/dashboard'
import './DashboardPage.css'
import { LocalizedText } from '../../i18n/LocalizedText'

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'An unexpected error occurred.'
}

function formatConsumption(value: number): string {
  return `${value.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} kWh`
}

function areSeriesEqual(
  left: readonly DashboardChartPoint[],
  right: readonly DashboardChartPoint[],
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

export default function DashboardPage() {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null)
  const [dashboardLoading, setDashboardLoading] = useState(true)
  const [dashboardError, setDashboardError] = useState<string | null>(null)
  const [chartPeriod, setChartPeriod] = useState<TimeRange>('month')
  const [chartPoints, setChartPoints] = useState<DashboardChartPoint[]>([])
  const [chartLoading, setChartLoading] = useState(true)
  const [chartError, setChartError] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const chartRequest = useRef(0)
  const chartPeriodRef = useRef<TimeRange>('month')

  const loadChart = useCallback(async (userId: string, period: TimeRange) => {
    const requestId = ++chartRequest.current
    setChartLoading(true)
    setChartError(null)

    try {
      const points = await getConsumptionSeries({
        userId,
        period,
      })
      if (requestId === chartRequest.current) setChartPoints(points)
    } catch (error) {
      if (requestId === chartRequest.current) {
        setChartError(`Could not load consumption data: ${getErrorMessage(error)}`)
      }
    } finally {
      if (requestId === chartRequest.current) setChartLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true

    async function loadDashboard() {
      setDashboardError(null)
      try {
        const profile = await getDashboardProfile()
        const [zone, meter, summary] = await Promise.all([
          getDashboardZone(profile.zoneId),
          getPrimaryMeter(profile.id),
          getDashboardSummary(profile.id),
        ])

        if (!active) return

        setDashboard({
          profile,
          zone,
          meter,
          summary,
          lastSyncedAt: new Date().toISOString(),
        })
        setDashboardLoading(false)
        void loadChart(profile.id, chartPeriodRef.current)
      } catch (error) {
        if (active) {
          setDashboardError(`Could not load your dashboard: ${getErrorMessage(error)}`)
          setDashboardLoading(false)
        }
      }
    }

    void loadDashboard()
    return () => {
      active = false
      chartRequest.current += 1
    }
  }, [loadChart, refreshKey])

  const pollDashboard = useCallback(async () => {
    const profile = await getDashboardProfile()
    const [zone, meter, summary, points] = await Promise.all([
      getDashboardZone(profile.zoneId),
      getPrimaryMeter(profile.id),
      getDashboardSummary(profile.id),
      getConsumptionSeries({
        userId: profile.id,
        period: chartPeriodRef.current,
      }),
    ])

    setDashboard({
      profile,
      zone,
      meter,
      summary,
      lastSyncedAt: new Date().toISOString(),
    })
    setChartPoints((current) =>
      areSeriesEqual(current, points) ? current : points,
    )
  }, [])

  usePolling(pollDashboard, 10_000, {
    enabled: Boolean(dashboard) && !dashboardLoading,
  })

  function handleRangeChange(period: TimeRange) {
    chartPeriodRef.current = period
    setChartPeriod(period)
    if (dashboard) void loadChart(dashboard.profile.id, period)
  }

  function handleRetry() {
    setDashboardLoading(true)
    setChartLoading(true)
    setRefreshKey((key) => key + 1)
  }

  if (dashboardLoading) {
    return (
      <div className="end-user-dashboard-loading">
        <Loader label="Loading your dashboard…" size="large" />
      </div>
    )
  }

  if (dashboardError || !dashboard) {
    return (
      <div className="end-user-dashboard">
        <PageHeader title="Dashboard" subtitle="Your electricity usage at a glance." />
        <div className="dashboard-error" role="alert">
          <p>{dashboardError ?? 'Dashboard data is not available.'}</p>
          <button className="ui-button ui-button--primary" onClick={handleRetry} type="button">
            <LocalizedText text={"Try again"} /></button>
        </div>
      </div>
    )
  }

  const { profile, zone, meter, summary } = dashboard
  const bill = summary.currentMonthBill
  const lastPayment = summary.lastPayment
  const chartTotal = sumConsumptionSeries(chartPoints)

  return (
    <div className="end-user-dashboard">
      <PageHeader
        title="Dashboard"
        subtitle="Your electricity usage at a glance."
      />

      <section className="dashboard-welcome" aria-label="Welcome">
        <div className="dashboard-welcome-copy">
          <span className="dashboard-eyebrow"><LocalizedText text={"CUSTOMER OVERVIEW"} /></span>
          <h2><LocalizedText text={"Welcome back,"} />{' '}{profile.name}</h2>
          <p>
            {formatDate(new Date())}
          </p>
        </div>
        <div className="dashboard-welcome-meta">
          <span>
            <strong><LocalizedText text={"Zone"} /></strong>
            {zone?.name ?? 'Not assigned'}
          </span>
          <span>
            <strong><LocalizedText text={"Meter"} /></strong>
            {meter?.serialNumber ?? 'No meter assigned'}
          </span>
          <span>
            <strong><LocalizedText text={"Last synced"} /></strong>
            {formatTime(dashboard.lastSyncedAt)}
          </span>
        </div>
      </section>

      <section className="dashboard-stats" aria-label="Account summary">
        <StatCard
          label="Current consumption"
          value={
            summary.currentConsumptionKwh === null
              ? '—'
              : `${summary.currentConsumptionKwh.toLocaleString('en-IN')} kWh`
          }
          hint="Latest daily meter reading"
        />
        <StatCard
          label="This month's bill"
          value={bill ? formatCurrency(bill.amount, { currency: bill.currency }) : 'Not issued'}
          hint={bill ? `Due ${formatDate(bill.dueAt)}` : 'No bill has been issued this month.'}
        />
        <StatCard
          label="Outstanding balance"
          value={formatCurrency(summary.outstandingBalance)}
          hint={`${summary.outstandingBillCount} unpaid bill${summary.outstandingBillCount === 1 ? '' : 's'}`}
        />
        <StatCard
          label="Last payment"
          value={lastPayment ? formatCurrency(lastPayment.amount, { currency: lastPayment.currency }) : 'No payments'}
          hint={
            lastPayment?.paidAt
              ? `Paid ${formatDateTime(lastPayment.paidAt)}`
              : 'Payment date is not recorded.'
          }
        />
      </section>

      <ChartCard
        title="Consumption"
        subtitle={
          chartPeriod === 'day'
            ? `Hourly allocation from daily reading · Total: ${formatConsumption(chartTotal)}`
            : `Energy used over time · Total: ${formatConsumption(chartTotal)}`
        }
        timeRange={chartPeriod}
        onTimeRangeChange={handleRangeChange}
      >
        {chartLoading ? (
          <div className="dashboard-chart-message">
            <Loader label="Loading consumption…" />
          </div>
        ) : chartError ? (
          <div className="dashboard-chart-message" role="alert">
            <p>{chartError}</p>
          </div>
        ) : chartPoints.length === 0 ? (
          <EmptyState
            title="No consumption data"
            description="There are no readings available for this time range."
          />
        ) : (
          <ConsumptionAreaChart className="dashboard-chart" data={chartPoints} />
        )}
      </ChartCard>

      <section className="dashboard-quick-actions" aria-labelledby="quick-actions-title">
        <div className="dashboard-section-heading">
          <div>
            <h2 id="quick-actions-title"><LocalizedText text={"Quick actions"} /></h2>
            <p><LocalizedText text={"Common tasks for your account"} /></p>
          </div>
        </div>
        <div className="dashboard-actions-grid">
          <Link className="dashboard-action" to="/user/bills">
            <span className="dashboard-action-icon" aria-hidden="true">📄</span>
            <span><strong><LocalizedText text={"View bills"} /></strong><small><LocalizedText text={"Check your latest bill and due date"} /></small></span>
            <span className="dashboard-action-arrow" aria-hidden="true">→</span>
          </Link>
          <Link className="dashboard-action" to="/user/bills?view=history">
            <span className="dashboard-action-icon" aria-hidden="true">▤</span>
            <span><strong><LocalizedText text={"Bill history"} /></strong><small><LocalizedText text={"Browse previous bills and payments"} /></small></span>
            <span className="dashboard-action-arrow" aria-hidden="true">→</span>
          </Link>
          <Link className="dashboard-action" to="/user/meter-data">
            <span className="dashboard-action-icon" aria-hidden="true">⌁</span>
            <span><strong><LocalizedText text={"Meter data"} /></strong><small><LocalizedText text={"Review your consumption readings"} /></small></span>
            <span className="dashboard-action-arrow" aria-hidden="true">→</span>
          </Link>
          <Link className="dashboard-action" to="/user/settings">
            <span className="dashboard-action-icon" aria-hidden="true">⚙</span>
            <span><strong><LocalizedText text={"Notification settings"} /></strong><small><LocalizedText text={"Manage your notification preferences"} /></small></span>
            <span className="dashboard-action-arrow" aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
    </div>
  )
}
