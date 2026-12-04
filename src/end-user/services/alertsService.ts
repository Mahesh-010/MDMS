import API from '../../services/http'
import type { Alert, User } from '../../shared/types'
import { getNotifications } from '../../services/notificationService'

interface JsonServerPage<T> {
  first: number
  prev: number | null
  next: number | null
  last: number
  pages: number
  items: number
  data: T[]
}

export interface CustomerAlertsData {
  customer: User
  alerts: Alert[]
  notifications: Awaited<ReturnType<typeof getNotifications>>
}

export async function getCustomerAlerts(userId: string): Promise<CustomerAlertsData> {
  const userResponse = await API.get<User>(`/users/${encodeURIComponent(userId)}`)
  const customer = userResponse.data

  if (customer.role !== 'customer') throw new Error('Alerts are only available to customer accounts.')

  if (!customer.zoneId) {
    throw new Error('Your account is not assigned to a zone.')
  }

  const [alertResponse, notifications] = await Promise.all([
    API.get<JsonServerPage<Alert>>('/alerts', {
      params: {
        zoneId: customer.zoneId,
        _sort: '-createdAt',
        _page: 1,
        _per_page: 100,
      },
    }),

    getNotifications(customer.id),
  ])

  const customerAlerts = alertResponse.data.data.filter(
    (alert) =>
      alert.userId === customer.id || alert.userId === null,
  )

  return {
    customer,
    alerts: customerAlerts,
    notifications,
  }
}
