import API from '../../services/http'
import type { Alert, Notification, User } from '../../shared/types'
import { getDemoUser } from '../../shared/services/userProfileService'
import {
  getNotificationsForUser,
  type NotificationFilter,
} from '../../shared/services/notificationService'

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
  notifications: Notification[]
}

export async function getCustomerAlerts(
  userId: string,
): Promise<CustomerAlertsData> {
  const customer = await getDemoUser('customer')
  if (customer.id !== userId) {
    throw new Error('Alerts are only available to the signed-in customer.')
  }

  if (!customer.zoneId) {
    throw new Error('Your account is not assigned to a zone.')
  }

  const [alertResponse, notificationResult] = await Promise.all([
    API.get<JsonServerPage<Alert>>('/alerts', {
      params: {
        zoneId: customer.zoneId,
        _sort: '-createdAt',
        _page: 1,
        _per_page: 100,
      },
    }),

    getNotificationsForUser(customer.id, 'all'),
  ])

  const customerAlerts = alertResponse.data.data.filter(
    (alert) =>
      alert.userId === customer.id || alert.userId === null,
  )

  return {
    customer,
    alerts: customerAlerts,
    notifications: notificationResult.notifications,
  }
}

export async function getCustomerNotifications(
  userId: string,
  filter: NotificationFilter,
): Promise<Notification[]> {
  const result = await getNotificationsForUser(userId, filter)
  return result.notifications
}
