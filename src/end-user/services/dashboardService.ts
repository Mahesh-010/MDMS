import API from '../../services/http'
import type {
  Bill,
  CustomerConsumptionPoint,
  Meter,
  Zone,
} from '../../shared/types'
import { calculateConsumptionSeries } from '../../shared/services/consumptionAnalytics'
import { getDemoUser } from '../../shared/services/userProfileService'
import { tariff } from '../../shared/config/tariff'
import { calculateBill } from '../../shared/utils/billing'
import type {
  DashboardChartPoint,
  DashboardChartQuery,
  DashboardProfile,
  DashboardSummary,
} from '../types/dashboard'

interface JsonServerPage<T> {
  first: number
  prev: number | null
  next: number | null
  last: number
  pages: number
  items: number
  data: T[]
}

function firstRecord<T>(page: JsonServerPage<T>): T | null {
  return page.data[0] ?? null
}

export async function getDashboardProfile(): Promise<DashboardProfile> {
  const customer = await getDemoUser('customer')

  return {
    id: customer.id,
    name: customer.name,
    zoneId: customer.zoneId,
  }
}

export async function getDashboardZone(
  zoneId: string | null,
): Promise<Pick<Zone, 'id' | 'name'> | null> {
  if (!zoneId) return null

  const response = await API.get<Zone>(`/zones/${encodeURIComponent(zoneId)}`)
  return { id: response.data.id, name: response.data.name }
}

export async function getPrimaryMeter(
  ownerId: string,
): Promise<Pick<Meter, 'id' | 'serialNumber'> | null> {
  const response = await API.get<JsonServerPage<Meter>>('/meters', {
    params: {
      ownerId,
      _sort: 'serialNumber',
      _page: 1,
      _per_page: 1,
    },
  })
  const meter = firstRecord(response.data)

  return meter ? { id: meter.id, serialNumber: meter.serialNumber } : null
}

export async function getDashboardSummary(
  userId: string,
  now: Date = new Date(),
): Promise<DashboardSummary> {
  const currentMonthStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
  )
  const currentMonthEnd = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0),
  )

  const [currentBills, outstandingResponse, paidBills, latestConsumption] =
    await Promise.all([
      API.get<JsonServerPage<Bill>>('/bills', {
        params: {
          ownerId: userId,
          'issuedAt:gte': currentMonthStart.toISOString().slice(0, 10),
          'issuedAt:lte': currentMonthEnd.toISOString().slice(0, 10),
          _sort: '-issuedAt',
          _page: 1,
          _per_page: 1,
        },
      }),
      API.get<JsonServerPage<Bill>>('/bills', {
        params: {
          ownerId: userId,
          'status:in': 'pending,overdue',
          _page: 1,
          _per_page: 100,
        },
      }),
      API.get<JsonServerPage<Bill>>('/bills', {
        params: {
          ownerId: userId,
          status: 'paid',
          _sort: '-paidAt',
          _page: 1,
          _per_page: 1,
        },
      }),
      API.get<JsonServerPage<CustomerConsumptionPoint>>('/consumption', {
        params: {
          scopeType: 'customer',
          userId,
          period: 'day',
          _sort: '-periodStart',
          _page: 1,
          _per_page: 1,
        },
      }),
    ])

  const outstandingPage = outstandingResponse.data
  const additionalOutstandingPages = await Promise.all(
    Array.from(
      { length: Math.max(0, outstandingPage.pages - 1) },
      (_, index) =>
        API.get<JsonServerPage<Bill>>('/bills', {
          params: {
            ownerId: userId,
            'status:in': 'pending,overdue',
            _page: index + 2,
            _per_page: 100,
          },
        }),
    ),
  )
  const outstandingBills = [
    ...outstandingPage.data,
    ...additionalOutstandingPages.flatMap((page) => page.data.data),
  ]
  const latestDailyPoint = firstRecord(latestConsumption.data)

  return {
    currentConsumptionKwh: latestDailyPoint?.unitsKwh ?? null,
    currentMonthBill: firstRecord(currentBills.data),
    outstandingBalance: outstandingBills.reduce(
      (total, bill) =>
        total +
        calculateBill(bill.unitsConsumedKwh, tariff, {
          overdue: bill.status === 'overdue',
        }).total,
      0,
    ),
    outstandingBillCount: outstandingPage.items,
    lastPayment: firstRecord(paidBills.data),
  }
}

export async function getConsumptionSeries({
  userId,
  period,
}: DashboardChartQuery): Promise<DashboardChartPoint[]> {
  const firstPage = await API.get<JsonServerPage<CustomerConsumptionPoint>>(
    '/consumption',
    {
      params: {
        scopeType: 'customer',
        userId,
        period: 'day',
        _sort: 'periodStart',
        _page: 1,
        _per_page: 1000,
      },
    },
  )

  const remainingPages = await Promise.all(
    Array.from(
      { length: Math.max(0, firstPage.data.pages - 1) },
      (_, index) =>
        API.get<JsonServerPage<CustomerConsumptionPoint>>('/consumption', {
          params: {
            scopeType: 'customer',
            userId,
            period: 'day',
            _sort: 'periodStart',
            _page: index + 2,
            _per_page: 1000,
          },
        }),
    ),
  )
  const dailyReadings = [
    ...firstPage.data.data,
    ...remainingPages.flatMap((page) => page.data.data),
  ]

  return calculateConsumptionSeries(dailyReadings, userId, period)
}
