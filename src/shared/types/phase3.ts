export interface TariffConfig {
  slab1Limit: number;
  slab1Rate: number;
  slab2Limit: number;
  slab2Rate: number;
  slab3Rate: number;
  fixedCharge: number;
  taxRate: number;
  dueDay: number;
  lateFee: number;
}

export const PHASE3_TARIFF: TariffConfig = {
  slab1Limit: 100,
  slab1Rate: 3.5,
  slab2Limit: 100,
  slab2Rate: 4.8,
  slab3Rate: 6.0,
  fixedCharge: 50,
  taxRate: 0.05,
  dueDay: 12,
  lateFee: 25,
};

export type BillStatus = "Pending" | "Paid" | "Overdue";

export interface Bill {
  id: string;
  userId: string;
  meterId: string;
  zoneId: string;
  month: string; // YYYY-MM
  units: number;
  energyCharge: number;
  fixedCharge: number;
  tax: number;
  lateFee: number;
  total: number;
  generatedAt: string;
  dueDate: string;
  status: BillStatus;
}

export type PaymentMethod = "UPI" | "CARD" | "NETBANKING";
export type PaymentStatus = "SUCCESS" | "FAILED";

export interface Payment {
  id: string;
  billId: string;
  userId: string;
  amount: number;
  method: PaymentMethod;
  status: PaymentStatus;
  transactionId: string;
  time: string;
  idempotencyKey: string;
}

export type AlertRule = "HIGH" | "LOW" | "FREQUENCY" | "INACTIVE";
export type AlertStatus = "Open" | "Acknowledged" | "Resolved";

export interface Alert {
  id: string;
  meterId: string;
  zoneId: string;
  rule: AlertRule;
  severity: string;
  status: AlertStatus;
  note?: string;
  changedBy?: string;
  changedAt?: string;
  createdAt: string;
}

export interface Notification {
  id?: string;
  userId: string;
  channel: string;
  content: string;
  read: boolean;
  sent: boolean;
  createdAt: string;
}

export interface Message {
  id?: string;
  userId: string;
  channel: string;
  content: string;
  read: boolean;
  sent: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  userId: string;
  action: string;
  resource: string;
  resourceId: string;
  status: string;
  timestamp: string;
}
