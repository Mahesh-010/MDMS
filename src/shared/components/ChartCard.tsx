import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { translateCopy } from '../../i18n/translateCopy'
import { TimeRangeToggle, type TimeRange } from './TimeRangeToggle'
import './SharedUi.css'

export interface ChartCardProps {
  title: string
  children: ReactNode
  timeRange: TimeRange
  onTimeRangeChange: (range: TimeRange) => void
  subtitle?: string
  actions?: ReactNode
}

export function ChartCard({
  title,
  children,
  timeRange,
  onTimeRangeChange,
  subtitle,
  actions,
}: ChartCardProps) {
  useTranslation()
  return (
    <section className="chart-card" aria-label={translateCopy(title)}>
      <header className="chart-card-header">
        <div>
          <h2>{translateCopy(title)}</h2>
          {subtitle && <p>{translateCopy(subtitle)}</p>}
        </div>
        <div className="chart-card-controls">
          <TimeRangeToggle value={timeRange} onChange={onTimeRangeChange} />
          {actions}
        </div>
      </header>
      <div className="chart-card-content">{children}</div>
    </section>
  )
}
