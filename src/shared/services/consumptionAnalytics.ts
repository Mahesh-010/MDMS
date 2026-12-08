import API from "../../services/http";
import type {
  ConsumptionPeriod,
  CustomerConsumptionPoint,
} from "../types";

export const MAX_CHART_POINTS = 24;

interface JsonServerPage<T> {
  pages: number;
  data: T[];
}

type AnalyticsPeriod = ConsumptionPeriod;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface ZoneMeterDailyReading {
  id: string;
  zoneId: string;
  meterId: string;
  periodStart: string;
  unitsKwh: number;
}

export interface ZoneMeterConsumptionPoint {
  meterId: string;
  periodStart: string;
  label: string;
  unitsKwh: number;
}

function parseUtcDate(date: string): Date {
  const parsed = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid consumption date: ${date}`);
  }
  return parsed;
}

function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function createPoint(
  userId: string,
  zoneId: string,
  period: AnalyticsPeriod,
  periodStart: string,
  label: string,
  unitsKwh: number,
  index: number,
): CustomerConsumptionPoint {
  return {
    id: `analytics-${userId}-${period}-${periodStart}-${index}`,
    scopeType: "customer",
    userId,
    zoneId,
    period,
    periodStart,
    label,
    unitsKwh: Number(unitsKwh.toFixed(2)),
  };
}

function allocateDailyTotal(total: number, slices: number): number[] {
  const totalHundredths = Math.round(total * 100);
  const base = Math.floor(totalHundredths / slices);
  const remainder = totalHundredths - base * slices;

  return Array.from(
    { length: slices },
    (_, index) => (base + (index < remainder ? 1 : 0)) / 100,
  );
}

function aggregateByDate(
  readings: readonly CustomerConsumptionPoint[],
): Map<string, number> {
  const totals = new Map<string, number>();

  for (const reading of readings) {
    const date = dateKey(parseUtcDate(reading.periodStart));
    if (!Number.isFinite(reading.unitsKwh) || reading.unitsKwh < 0) {
      throw new Error(`Invalid consumption value for ${date}.`);
    }
    totals.set(date, (totals.get(date) ?? 0) + reading.unitsKwh);
  }

  return totals;
}

function buildHourlySeries(
  userId: string,
  zoneId: string,
  dailyTotals: Map<string, number>,
  endDate: Date,
): CustomerConsumptionPoint[] {
  const date = dateKey(endDate);
  const total = dailyTotals.get(date);
  if (total === undefined) return [];

  return allocateDailyTotal(total, 24).map((unitsKwh, hour) =>
    createPoint(
      userId,
      zoneId,
      "day",
      date,
      `${String(hour).padStart(2, "0")}:00`,
      unitsKwh,
      hour,
    ),
  );
}

function buildWeeklySeries(
  userId: string,
  zoneId: string,
  dailyTotals: Map<string, number>,
  endDate: Date,
): CustomerConsumptionPoint[] {
  const firstDay = new Date(endDate.getTime() - 6 * DAY_MS);

  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(firstDay.getTime() + index * DAY_MS);
    const key = dateKey(date);
    const label = new Intl.DateTimeFormat("en-IN", {
      weekday: "short",
      day: "numeric",
      timeZone: "UTC",
    }).format(date);

    return createPoint(
      userId,
      zoneId,
      "week",
      key,
      label,
      dailyTotals.get(key) ?? 0,
      index,
    );
  });
}

function buildMonthlySeries(
  userId: string,
  zoneId: string,
  dailyTotals: Map<string, number>,
  endDate: Date,
): CustomerConsumptionPoint[] {
  const year = endDate.getUTCFullYear();
  const month = endDate.getUTCMonth();
  const monthStart = new Date(Date.UTC(year, month, 1));
  const monthEnd = endDate.getUTCDate();
  const totals = Array.from({ length: 5 }, () => 0);

  for (let day = 1; day <= monthEnd; day += 1) {
    const date = dateKey(new Date(Date.UTC(year, month, day)));
    const weekOfMonth = Math.floor((day - 1) / 7);
    totals[weekOfMonth] += dailyTotals.get(date) ?? 0;
  }

  return totals.map((unitsKwh, index) =>
    createPoint(
      userId,
      zoneId,
      "month",
      dateKey(monthStart),
      `Week ${index + 1}`,
      unitsKwh,
      index,
    ),
  );
}

function buildYearlySeries(
  userId: string,
  zoneId: string,
  dailyTotals: Map<string, number>,
  endDate: Date,
): CustomerConsumptionPoint[] {
  const year = endDate.getUTCFullYear();
  const totals = Array.from({ length: 12 }, () => 0);

  for (const [date, unitsKwh] of dailyTotals) {
    const parsedDate = parseUtcDate(date);
    if (parsedDate.getUTCFullYear() === year) {
      totals[parsedDate.getUTCMonth()] += unitsKwh;
    }
  }

  return totals.map((unitsKwh, index) => {
    const monthStart = new Date(Date.UTC(year, index, 1));
    const label = new Intl.DateTimeFormat("en-IN", {
      month: "short",
      timeZone: "UTC",
    }).format(monthStart);

    return createPoint(
      userId,
      zoneId,
      "year",
      dateKey(monthStart),
      label,
      unitsKwh,
      index,
    );
  });
}

export function calculateConsumptionSeries(
  readings: readonly CustomerConsumptionPoint[],
  userId: string,
  period: AnalyticsPeriod,
): CustomerConsumptionPoint[] {
  if (readings.some((reading) => reading.userId !== userId)) {
    throw new Error("Consumption readings include another customer's data.");
  }

  const dailyReadings = readings.filter((reading) => reading.period === "day");
  if (dailyReadings.length === 0) return [];

  const zoneId = dailyReadings[0].zoneId;
  if (dailyReadings.some((reading) => reading.zoneId !== zoneId)) {
    throw new Error("Customer consumption readings span multiple zones.");
  }

  const dailyTotals = aggregateByDate(dailyReadings);
  const latestDate = [...dailyTotals.keys()].sort().at(-1);
  if (!latestDate) return [];
  const endDate = parseUtcDate(latestDate);

  switch (period) {
    case "day":
      return buildHourlySeries(userId, zoneId, dailyTotals, endDate);
    case "week":
      return buildWeeklySeries(userId, zoneId, dailyTotals, endDate);
    case "month":
      return buildMonthlySeries(userId, zoneId, dailyTotals, endDate);
    case "year":
      return buildYearlySeries(userId, zoneId, dailyTotals, endDate);
  }
}

export function sumConsumptionSeries(
  series: readonly Pick<CustomerConsumptionPoint, "unitsKwh">[],
): number {
  return Number(
    series.reduce((total, point) => total + point.unitsKwh, 0).toFixed(2),
  );
}

export function aggregateChartPoints<
  T extends { label: string; unitsKwh: number },
>(points: readonly T[], maxPoints = MAX_CHART_POINTS): T[] {
  if (maxPoints < 1 || points.length <= maxPoints) {
    return [...points];
  }

  const bucketSize = Math.ceil(points.length / maxPoints);
  const aggregated: T[] = [];

  for (let index = 0; index < points.length; index += bucketSize) {
    const slice = points.slice(index, index + bucketSize);
    const first = slice[0];
    const last = slice[slice.length - 1];
    const unitsKwh = Number(
      slice.reduce((sum, point) => sum + point.unitsKwh, 0).toFixed(2),
    );
    aggregated.push({
      ...first,
      label: slice.length > 1 ? `${first.label}–${last.label}` : first.label,
      unitsKwh,
    });
  }

  return aggregated;
}

export function getConsumptionWindowBounds(
  latestPeriodStart: string,
  period: AnalyticsPeriod,
): { start: string; end: string } {
  const endDate = parseUtcDate(latestPeriodStart);
  const end = dateKey(endDate);

  switch (period) {
    case "day":
      return { start: end, end };
    case "week":
      return { start: dateKey(new Date(endDate.getTime() - 6 * DAY_MS)), end };
    case "month":
      return {
        start: dateKey(
          new Date(Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth(), 1)),
        ),
        end,
      };
    case "year":
      return {
        start: `${endDate.getUTCFullYear()}-01-01`,
        end,
      };
  }
}

export async function fetchWindowedCustomerConsumption(
  userId: string,
  period: AnalyticsPeriod,
  maxPoints = MAX_CHART_POINTS,
): Promise<CustomerConsumptionPoint[]> {
  const latestResponse = await API.get<JsonServerPage<CustomerConsumptionPoint>>(
    "/consumption",
    {
      params: {
        scopeType: "customer",
        userId,
        period: "day",
        _sort: "-periodStart",
        _page: 1,
        _per_page: 1,
      },
    },
  );
  const latest = latestResponse.data.data[0];
  if (!latest) return [];

  const { start, end } = getConsumptionWindowBounds(latest.periodStart, period);
  const firstPage = await API.get<JsonServerPage<CustomerConsumptionPoint>>(
    "/consumption",
    {
      params: {
        scopeType: "customer",
        userId,
        period: "day",
        "periodStart:gte": start,
        "periodStart:lte": end,
        _sort: "periodStart",
        _page: 1,
        _per_page: 400,
      },
    },
  );
  const remainingPages = await Promise.all(
    Array.from({ length: Math.max(0, firstPage.data.pages - 1) }, (_, index) =>
      API.get<JsonServerPage<CustomerConsumptionPoint>>("/consumption", {
        params: {
          scopeType: "customer",
          userId,
          period: "day",
          "periodStart:gte": start,
          "periodStart:lte": end,
          _sort: "periodStart",
          _page: index + 2,
          _per_page: 400,
        },
      }),
    ),
  );
  const dailyReadings = [
    ...firstPage.data.data,
    ...remainingPages.flatMap((page) => page.data.data),
  ];

  return aggregateChartPoints(
    calculateConsumptionSeries(dailyReadings, userId, period),
    maxPoints,
  );
}

export function calculateZoneMeterConsumptionSeries(
  readings: readonly ZoneMeterDailyReading[],
  zoneId: string,
  startDate: string,
  endDate: string,
  meterIds: readonly string[],
): ZoneMeterConsumptionPoint[] {
  const start = parseUtcDate(startDate);
  const end = parseUtcDate(endDate);
  if (start > end) {
    throw new Error("Report start date must be on or before the end date.");
  }

  const selectedMeters = new Set(meterIds);
  const totals = new Map<string, number>();

  for (const reading of readings) {
    if (reading.zoneId !== zoneId) {
      throw new Error("Report readings include data outside the selected zone.");
    }
    if (!selectedMeters.has(reading.meterId)) continue;

    const date = dateKey(parseUtcDate(reading.periodStart));
    if (date < startDate || date > endDate) continue;
    if (!Number.isFinite(reading.unitsKwh) || reading.unitsKwh < 0) {
      throw new Error(`Invalid consumption value for ${date}.`);
    }

    const key = `${reading.meterId}\u0000${date}`;
    totals.set(key, (totals.get(key) ?? 0) + reading.unitsKwh);
  }

  const points: ZoneMeterConsumptionPoint[] = [];
  for (
    let date = start;
    date <= end;
    date = new Date(date.getTime() + DAY_MS)
  ) {
    const periodStart = dateKey(date);
    for (const meterId of meterIds) {
      points.push({
        meterId,
        periodStart,
        label: periodStart,
        unitsKwh: Number(
          (totals.get(`${meterId}\u0000${periodStart}`) ?? 0).toFixed(2),
        ),
      });
    }
  }

  return points;
}
