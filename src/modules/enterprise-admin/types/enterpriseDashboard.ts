import type {
  Bill,
  ConsumptionPointRecord,
  Meter,
  User,
  Zone,
} from "../../../shared/types";

export interface EnterpriseDashboardData {
  zones: Zone[];
  users: User[];
  meters: Meter[];
  bills: Bill[];
  openAlerts: number;
  criticalAlerts: number;
  criticalAlertsByZone: Record<string, number>;
  meterCountsByZone: Record<string, number>;
  totalMeters: number;
  inactiveMeters: number;
  maintenanceMeters: number;
  consumption: ConsumptionPointRecord[];
  latestEnterpriseConsumption: number;
}

export interface EnterpriseDashboardSummary {
  totalZones: number;
  activeZones: number;
  totalCustomers: number;
  activeCustomers: number;
  totalMeters: number;
  activeMeters: number;
  inactiveMeters: number;
  maintenanceMeters: number;
  totalConsumption: number;
  pendingBills: number;
  overdueBills: number;
  pendingBillAmount: number;
  overdueBillAmount: number;
  outstandingBillAmount: number;
  openAlerts: number;
  criticalAlerts: number;
}

export interface ZonePerformance {
  zoneId: string;
  zoneName: string;
  customers: number;
  activeCustomers: number;
  meters: number;
  activeMeters: number;
  consumption: number;
}
