import { beforeEach, describe, expect, it, vi } from 'vitest'
import API from '../../services/http'
import {
  aggregateChartPoints,
  fetchWindowedCustomerConsumption,
  getConsumptionWindowBounds,
} from './consumptionAnalytics'

vi.mock('../../services/http', () => ({
  default: {
    get: vi.fn(),
  },
}))

const mockApi = vi.mocked(API)

describe('consumptionAnalytics windowing and aggregation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('computes periodStart bounds for each period window', () => {
    expect(getConsumptionWindowBounds('2026-12-03', 'day')).toEqual({
      start: '2026-12-03',
      end: '2026-12-03',
    })
    expect(getConsumptionWindowBounds('2026-12-03', 'week')).toEqual({
      start: '2026-11-27',
      end: '2026-12-03',
    })
    expect(getConsumptionWindowBounds('2026-12-03', 'month')).toEqual({
      start: '2026-12-01',
      end: '2026-12-03',
    })
    expect(getConsumptionWindowBounds('2026-12-03', 'year')).toEqual({
      start: '2026-01-01',
      end: '2026-12-03',
    })
  })

  it('aggregates points when exceeding maxPoints', () => {
    const points = Array.from({ length: 30 }, (_, index) => ({
      label: `D${index + 1}`,
      unitsKwh: 10,
    }))

    const aggregated = aggregateChartPoints(points, 10)
    expect(aggregated).toHaveLength(10)
    expect(aggregated[0]).toEqual({ label: 'D1–D3', unitsKwh: 30 })
    expect(aggregated.reduce((sum, point) => sum + point.unitsKwh, 0)).toBe(300)
  })

  it('fetches only the windowed readings using json-server range params', async () => {
    mockApi.get
      .mockResolvedValueOnce({
        data: {
          pages: 1,
          data: [
            {
              id: 'c-latest',
              scopeType: 'customer',
              userId: 'customer-002',
              zoneId: 'zone-mangalore',
              period: 'day',
              periodStart: '2026-12-03',
              label: '3 Dec',
              unitsKwh: 12,
            },
          ],
        },
      })
      .mockResolvedValueOnce({
        data: {
          pages: 1,
          data: [
            {
              id: 'c-1',
              scopeType: 'customer',
              userId: 'customer-002',
              zoneId: 'zone-mangalore',
              period: 'day',
              periodStart: '2026-12-02',
              label: '2 Dec',
              unitsKwh: 10,
            },
            {
              id: 'c-2',
              scopeType: 'customer',
              userId: 'customer-002',
              zoneId: 'zone-mangalore',
              period: 'day',
              periodStart: '2026-12-03',
              label: '3 Dec',
              unitsKwh: 12,
            },
          ],
        },
      })

    const series = await fetchWindowedCustomerConsumption('customer-002', 'week')
    expect(mockApi.get).toHaveBeenNthCalledWith(2, '/consumption', {
      params: {
        scopeType: 'customer',
        userId: 'customer-002',
        period: 'day',
        'periodStart:gte': '2026-11-27',
        'periodStart:lte': '2026-12-03',
        _sort: 'periodStart',
        _page: 1,
        _per_page: 400,
      },
    })
    expect(series).toHaveLength(7)
    expect(series.at(-1)?.unitsKwh).toBe(12)
  })
})
