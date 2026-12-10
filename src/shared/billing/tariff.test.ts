import { describe, expect, it } from "vitest";
import { applyLateFee, calculateBill, tariff } from "./tariff";

describe("Phase 3 calculateBill & applyLateFee", () => {
  it("calculates 256 units accurately", () => {
    const res = calculateBill(256, tariff);
    expect(res.energyCharge).toBe(1166.0);
    expect(res.fixedCharge).toBe(50.0);
    expect(res.tax).toBe(60.8);
    expect(res.total).toBe(1276.8);

    const withLateFee = applyLateFee({ lateFee: 0, total: res.total }, tariff);
    expect(withLateFee.lateFee).toBe(25.0);
    expect(withLateFee.total).toBe(1301.8);
  });

  it("handles boundary units: 0, 100, 101, 200, 201", () => {
    expect(calculateBill(0, tariff)).toEqual({
      energyCharge: 0,
      fixedCharge: 50,
      tax: 2.5,
      total: 52.5,
    });

    expect(calculateBill(100, tariff)).toEqual({
      energyCharge: 350,
      fixedCharge: 50,
      tax: 20,
      total: 420,
    });

    expect(calculateBill(101, tariff)).toEqual({
      energyCharge: 354.8,
      fixedCharge: 50,
      tax: 20.24,
      total: 425.04,
    });

    expect(calculateBill(200, tariff)).toEqual({
      energyCharge: 830,
      fixedCharge: 50,
      tax: 44,
      total: 924,
    });

    expect(calculateBill(201, tariff)).toEqual({
      energyCharge: 836,
      fixedCharge: 50,
      tax: 44.3,
      total: 930.3,
    });
  });
});
