import type { Tariff } from "../config/tariff";

export interface BillCalculation {
  energyCharge: number;
  energyBySlab: EnergySlabCharge[];
  fixedCharge: number;
  tax: number;
  lateFee: number;
  total: number;
}

export interface EnergySlabCharge {
  fromUnits: number;
  toUnits: number | null;
  units: number;
  rate: number;
  charge: number;
}

export interface CalculateBillOptions {
  overdue?: boolean;
}

export interface DailyEnergyCostInput {
  id: string;
  date: string;
  unitsConsumedKwh: number;
}

export interface DailyEnergyCost extends DailyEnergyCostInput {
  energyCost: number;
}

function roundTotal(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

function roundCurrency(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export function calculateBill(
  units: number,
  tariff: Tariff,
  options: CalculateBillOptions = {},
): BillCalculation {
  if (!Number.isFinite(units) || units < 0) {
    throw new RangeError("Units must be a finite, non-negative number.");
  }

  let remainingUnits = units;
  let previousSlabLimit = 0;
  let energyCharge = 0;
  const energyBySlab: EnergySlabCharge[] = [];

  for (const slab of tariff.slabs) {
    const slabUnits =
      slab.upToUnits === null
        ? remainingUnits
        : Math.min(remainingUnits, slab.upToUnits - previousSlabLimit);

    const charge = slabUnits * slab.rate;
    energyCharge += charge;
    energyBySlab.push({
      fromUnits: previousSlabLimit,
      toUnits: slab.upToUnits,
      units: slabUnits,
      rate: slab.rate,
      charge,
    });
    remainingUnits -= slabUnits;

    if (slab.upToUnits !== null) {
      previousSlabLimit = slab.upToUnits;
    }
    if (remainingUnits === 0) break;
  }

  if (remainingUnits > 0) {
    throw new Error("Tariff slabs do not cover the supplied unit total.");
  }

  const fixedCharge = tariff.fixedCharge;
  const tax = (energyCharge + fixedCharge) * tariff.taxRate;
  const lateFee = options.overdue ? tariff.lateFee : 0;
  const total = roundTotal(energyCharge + fixedCharge + tax + lateFee);

  return { energyCharge, energyBySlab, fixedCharge, tax, lateFee, total };
}

export function getRoundedEnergySlabCharges(
  calculation: BillCalculation,
): EnergySlabCharge[] {
  const charges = calculation.energyBySlab.map((slab) => ({
    ...slab,
    charge: roundCurrency(slab.charge),
  }));
  const lastChargedSlabIndex = charges.findLastIndex((slab) => slab.units > 0);

  if (lastChargedSlabIndex >= 0) {
    const allocatedBeforeLast = charges
      .slice(0, lastChargedSlabIndex)
      .reduce((sum, slab) => sum + slab.charge, 0);
    charges[lastChargedSlabIndex].charge = roundCurrency(
      roundCurrency(calculation.energyCharge) - allocatedBeforeLast,
    );
  }

  return charges;
}

export function calculateDailyEnergyCosts(
  readings: readonly DailyEnergyCostInput[],
  totalUnits: number,
  tariff: Tariff,
): DailyEnergyCost[] {
  if (readings.length === 0) return [];

  const orderedReadings = [...readings].sort(
    (left, right) =>
      left.date.localeCompare(right.date) || left.id.localeCompare(right.id),
  );
  const billEnergyCharge = roundCurrency(
    calculateBill(totalUnits, tariff).energyCharge,
  );
  const dailyCosts: DailyEnergyCost[] = [];
  let cumulativeUnits = 0;
  let allocatedEnergy = 0;

  orderedReadings.forEach((reading, index) => {
    cumulativeUnits += reading.unitsConsumedKwh;

    if (index === orderedReadings.length - 1) {
      const energyCost = roundCurrency(billEnergyCharge - allocatedEnergy);
      dailyCosts.push({ ...reading, energyCost });
      return;
    }

    const cumulativeEnergy = calculateBill(cumulativeUnits, tariff).energyCharge;
    const energyCost = roundCurrency(cumulativeEnergy - allocatedEnergy);
    allocatedEnergy = roundCurrency(allocatedEnergy + energyCost);
    dailyCosts.push({ ...reading, energyCost });
  });

  return dailyCosts;
}
