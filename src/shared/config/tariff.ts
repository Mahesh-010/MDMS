export interface TariffSlab {
  upToUnits: number | null;
  rate: number;
}

export interface Tariff {
  slabs: readonly TariffSlab[];
  fixedCharge: number;
  taxRate: number;
  lateFee: number;
}

export const tariff: Tariff = {
  slabs: [
    { upToUnits: 100, rate: 3.5 },
    { upToUnits: 200, rate: 4.8 },
    { upToUnits: null, rate: 6 },
  ],
  fixedCharge: 50,
  taxRate: 0.05,
  lateFee: 25,
};
