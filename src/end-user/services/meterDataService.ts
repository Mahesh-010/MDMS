import API from '../../services/http'
import type {
  ConsumptionPeriod,
  CustomerConsumptionPoint,
  Meter,
  Zone,
} from '../../shared/types'
import { calculateConsumptionSeries } from '../../shared/services/consumptionAnalytics'
import {
  getDemoUser,
  type UserProfile,
} from '../../shared/services/userProfileService'

interface JsonServerPage<T> {
  first: number
  prev: number | null
  next: number | null
  last: number
  pages: number
  items: number
  data: T[]
}

export interface MeterDataResponse {
  customer: UserProfile
  zone: Zone | null
  meters: Meter[]
}

export async function getCustomerMeterData(): Promise<MeterDataResponse> {
  const customer = await getDemoUser('customer')

  const [meterResponse, zoneResponse] = await Promise.all([
    API.get<JsonServerPage<Meter>>('/meters', {
      params: {
        ownerId: customer.id,
        _sort: 'serialNumber',
        _page: 1,
        _per_page: 100,
      },
    }),
    customer.zoneId
      ? API.get<Zone>(`/zones/${encodeURIComponent(customer.zoneId)}`)
      : Promise.resolve(null),
  ])

  return {
    customer,
    zone: zoneResponse?.data ?? null,
    meters: meterResponse.data.data,
  }
}

export async function getCustomerConsumption(
  userId: string,
  period: ConsumptionPeriod,
): Promise<CustomerConsumptionPoint[]> {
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
