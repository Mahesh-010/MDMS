import type { Bill, TariffConfig } from "../types/phase3";

export const tariff: TariffConfig = {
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

export interface BillCalculation {
  energyCharge: number;
  fixedCharge: number;
  tax: number;
  total: number;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

export function calculateBill(
  units: number,
  config: TariffConfig = tariff,
): BillCalculation {
  const safeUnits = Math.max(0, Number.isFinite(units) ? units : 0);

  const slab1Units = Math.min(safeUnits, config.slab1Limit);
  const slab2Units = Math.min(
    Math.max(0, safeUnits - config.slab1Limit),
    config.slab2Limit,
  );
  const slab3Units = Math.max(
    0,
    safeUnits - config.slab1Limit - config.slab2Limit,
  );

  const energyCharge = round2(
    slab1Units * config.slab1Rate +
      slab2Units * config.slab2Rate +
      slab3Units * config.slab3Rate,
  );
  const fixedCharge = round2(config.fixedCharge);
  const subtotal = energyCharge + fixedCharge;
  const tax = round2(subtotal * config.taxRate);
  const total = round2(subtotal + tax);

  return {
    energyCharge,
    fixedCharge,
    tax,
    total,
  };
}

export function applyLateFee<T extends Pick<Bill, "lateFee" | "total">>(
  bill: T,
  config: TariffConfig = tariff,
): T {
  const lateFee = round2(config.lateFee);
  return {
    ...bill,
    lateFee,
    total: round2(bill.total + lateFee),
  };
}
