import { memo, useId } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
export interface ConsumptionChartPoint {
  label: string
  unitsKwh: number
}

export interface ConsumptionAreaChartProps {
  data: readonly ConsumptionChartPoint[]
  className: string
}

function formatTooltipValue(value: number): string {
  return `${value.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} kWh`
}

export const ConsumptionAreaChart = memo(function ConsumptionAreaChart({
  data,
  className,
}: ConsumptionAreaChartProps) {
  const gradientId = useId()

  return (
    <div className={className}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={[...data]}
          margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--color-primary)" stopOpacity={0.28} />
              <stop offset="95%" stopColor="var(--color-primary)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid
            stroke="var(--color-border)"
            strokeDasharray="4 4"
            vertical={false}
          />
          <XAxis
            axisLine={false}
            dataKey="label"
            tickLine={false}
            tick={{ fill: 'var(--color-text-muted)', fontSize: 12 }}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fill: 'var(--color-text-muted)', fontSize: 12 }}
            width={48}
          />
          <Tooltip
            contentStyle={{
              color: 'var(--color-text)',
              background: 'var(--color-surface)',
              borderColor: 'var(--color-border)',
              borderRadius: 8,
            }}
            formatter={(value) => [
              formatTooltipValue(Number(value)),
              'Consumption',
            ]}
          />
          <Area
            type="monotone"
            dataKey="unitsKwh"
            name="Consumption"
            stroke="var(--color-primary)"
            strokeWidth={2.5}
            fill={`url(#${gradientId})`}
            activeDot={{ r: 5 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
})
