export type UserRole = 'enterprise' | 'zoneAdmin' | 'customer'

export type RecordStatus = 'active' | 'inactive'

export interface Zone {
  id: string
  name: string
  code: string
  status: RecordStatus
  latitude: number
  longitude: number
}

export interface IndianAddress {
  street: string
  city: string
  state: string
  postalCode: string
  country: 'India'
}

export interface User {
  id: string
  name: string
  email: string
  phone?: string
  passwordHash?: string
  notificationPreferences?: NotificationPreferences
  role: UserRole
  zoneId: string | null
  status: RecordStatus
  createdAt?: string
  deactivatedAt?: string | null
  address: IndianAddress
}

export interface NotificationPreferences {
  email: boolean
  sms: boolean
}

export type MeterStatus = 'active' | 'inactive' | 'underMaintenance'

export interface Meter {
  id: string
  serialNumber: string
  ownerId: string
  zoneId: string
  tariffCategory?: string
  address?: string
  status: MeterStatus
  installedAt: string
  latestReadingKwh: number
}

export interface MeterReading {
  id: string
  meterId: string
  ownerId: string
  zoneId: string
  readingKwh: number
  consumptionKwh: number
  recordedAt: string
}

export type BillStatus = 'paid' | 'pending' | 'overdue'

export interface Bill {
  id: string
  ownerId: string
  meterId: string
  zoneId: string
  periodStart: string
  periodEnd: string
  issuedAt: string
  dueAt: string
  paidAt?: string
  amount: number
  currency: string
  unitsConsumedKwh: number
  status: BillStatus
}

export type PaymentMethod = 'upi' | 'card' | 'netBanking'

export interface Payment {
  id: string
  billId: string
  userId: string
  amount: number
  method: PaymentMethod
  status: 'succeeded'
  transactionId: string
  createdAt: string
}

export interface BillDay {
  id: string
  billId: string
  date: string
  unitsConsumedKwh: number
  hourlyReadings?: HourlyReading[]
}

export interface HourlyReading {
  id: string
  hour: string
  unitsConsumedKwh: number
}

export type ConsumptionPeriod = 'day' | 'week' | 'month' | 'year'

interface ConsumptionPoint {
  id: string
  period: ConsumptionPeriod
  periodStart: string
  label: string
  unitsKwh: number
}

export interface CustomerConsumptionPoint extends ConsumptionPoint {
  scopeType: 'customer'
  userId: string
  zoneId: string
}

export interface ZoneConsumptionPoint extends ConsumptionPoint {
  scopeType: 'zone'
  userId: null
  zoneId: string
}

export interface EnterpriseConsumptionPoint extends ConsumptionPoint {
  scopeType: 'enterprise'
  userId: null
  zoneId: null
}

export type ConsumptionPointRecord =
  | CustomerConsumptionPoint
  | ZoneConsumptionPoint
  | EnterpriseConsumptionPoint

export type AlertSeverity = 'info' | 'warning' | 'critical'
export type AlertStatus = 'open' | 'acknowledged' | 'resolved'

export interface Alert {
  id: string
  userId: string | null
  zoneId: string
  meterId: string | null
  rule?: 'high-daily-consumption' | 'consumption-spike' | 'inactive-meter'
  title: string
  message: string
  severity: AlertSeverity
  status: AlertStatus
  createdAt: string
  note?: string
  updatedBy?: string
  updatedAt?: string
}

export interface Notification {
  id: string
  userId: string
  billId?: string
  title: string
  message: string
  createdAt: string
  readAt: string | null
}

export interface AuditLog {
  id: string
  userId: string
  zoneId: string | null
  action: string
  entityType: string
  entityId: string
  details: string
  createdAt: string
}

export interface MailPreview {
  id: string
  userId: string
  to: string
  subject: string
  body: string
  status: 'queued'
  createdAt: string
}

export type SettingValue = string | number | boolean
export type SettingScope = 'enterprise' | 'zone' | 'user'

export interface Setting {
  id: string
  key: string
  value: SettingValue
  scope: SettingScope
  userId: string | null
  zoneId: string | null
}

export interface MdmsDatabase {
  zones: Zone[]
  users: User[]
  meters: Meter[]
  meterReadings: MeterReading[]
  bills: Bill[]
  payments: Payment[]
  billDays: BillDay[]
  consumption: ConsumptionPointRecord[]
  alerts: Alert[]
  notifications: Notification[]
  mails: MailPreview[]
  auditLogs: AuditLog[]
  settings: Setting[]
}
