import { describe, expect, it } from "vitest";
import { tariff } from "../config/tariff";
import {
  calculateBill,
  calculateDailyEnergyCosts,
  getRoundedEnergySlabCharges,
} from "./billing";

describe("calculateBill", () => {
  it.each([
    [0, false, 52.5],
    [100, false, 420],
    [101, false, 425.04],
    [200, false, 924],
    [201, false, 930.3],
    [256, false, 1276.8],
    [256, true, 1301.8],
  ])(
    "calculates the bill for %s units (overdue: %s)",
    (units, overdue, expectedTotal) => {
      expect(
        calculateBill(units, tariff, { overdue }).total,
      ).toBe(expectedTotal);
    },
  );

  it("rejects negative or non-finite unit totals", () => {
    expect(() => calculateBill(-1, tariff)).toThrow(RangeError);
    expect(() => calculateBill(Number.NaN, tariff)).toThrow(RangeError);
    expect(() => calculateBill(Number.POSITIVE_INFINITY, tariff)).toThrow(
      RangeError,
    );
  });

  it("reports each slab's energy charge", () => {
    const calculation = calculateBill(256, tariff);

    expect(getRoundedEnergySlabCharges(calculation).map((slab) => slab.charge))
      .toEqual([350, 480, 336]);
  });

  it("allocates daily energy costs by cumulative slab cost and reconciles the last day", () => {
    const calculation = calculateBill(101, tariff);
    const days = calculateDailyEnergyCosts(
      [
        { id: "day-2", date: "2026-01-02", unitsConsumedKwh: 50.5 },
        { id: "day-1", date: "2026-01-01", unitsConsumedKwh: 50.5 },
      ],
      101,
      tariff,
    );

    expect(days.map((day) => day.energyCost)).toEqual([176.75, 178.05]);
    expect(days.reduce((total, day) => total + day.energyCost, 0)).toBe(
      Math.round(calculation.energyCharge * 100) / 100,
    );
  });

  it("returns no daily costs when a bill has no daily readings", () => {
    expect(calculateDailyEnergyCosts([], 100, tariff)).toEqual([]);
  });
});
