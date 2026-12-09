
export type AppRole = 'end-user' | 'zone' | 'enterprise'
export type ThemeMode = 'light' | 'dark'

export interface MenuItem {
  labelKey: string
  to: string
}

export const menuConfig: Record<AppRole, MenuItem[]> = {
  'end-user': [
    { labelKey: 'nav.dashboard', to: '/user/dashboard' },
    { labelKey: 'nav.billsAndPayments', to: '/user/bills' },
    { labelKey: 'nav.meterData', to: '/user/meter-data' },
    { labelKey: 'nav.alerts', to: '/user/alerts' },
    { labelKey: 'nav.settings', to: '/user/settings' },
  ],

  zone: [
    { labelKey: 'nav.dashboard', to: '/zone/dashboard' },
    { labelKey: 'nav.meterManagement', to: '/zone/meters' },
    { labelKey: 'nav.userManagement', to: '/zone/users' },
    { labelKey: 'nav.reportsAndAnalytics', to: '/zone/reports' },
    { labelKey: 'nav.alerts', to: '/zone/alerts' },
    { labelKey: 'nav.settings', to: '/zone/settings' },
  ],

  enterprise: [
    { labelKey: 'nav.dashboard', to: '/enterprise/dashboard' },
    { labelKey: 'nav.zoneManagement', to: '/enterprise/zones' },
    { labelKey: 'nav.meterManagement', to: '/enterprise/meters' },
    { labelKey: 'nav.userAndRoleManagement', to: '/enterprise/users' },
    { labelKey: 'nav.reportsAndAnalytics', to: '/enterprise/reports' },
    { labelKey: 'nav.alerts', to: '/enterprise/alerts' },
    { labelKey: 'nav.auditLogs', to: '/enterprise/audit-logs' },
    { labelKey: 'nav.settings', to: '/enterprise/settings' },
  ],
}

export const roleLabels: Record<AppRole, string> = {
  'end-user': 'End-user',
  zone: 'Zone administration',
  enterprise: 'Enterprise administration',
}
