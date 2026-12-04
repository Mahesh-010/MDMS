export type ConsumptionAnalyticsPeriod = "day" | "week" | "month" | "year";

/** A dated consumption value. Add `hour` only when the value is hourly. */
export interface ConsumptionAnalyticsInput {
  date: string;
  unitsKwh: number;
  hour?: number | string;
  /** Optional series identifier, such as a zone ID. */
  groupId?: string;
}

export interface ConsumptionAnalyticsOptions {
  period: ConsumptionAnalyticsPeriod;
  /** ISO date that selects the day, week, month, or year to calculate. */
  anchorDate: string;
}

export interface ConsumptionAnalyticsPoint {
  key: string;
  label: string;
  unitsKwh: number;
  groupUnitsKwh: Record<string, number>;
}

const HOUR_COUNT = 24;
const WEEKDAY_COUNT = 7;
const MONTH_WEEK_COUNT = 5;
const YEAR_MONTH_COUNT = 12;
const DAY_MS = 24 * 60 * 60 * 1000;

function parseDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? date
    : null;
}

function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function parseHour(value: number | string | undefined): number | null {
  if (typeof value === "number") {
    return Number.isInteger(value) && value >= 0 && value < HOUR_COUNT ? value : null;
  }
  if (typeof value !== "string") return null;
  const match = /^(\d{1,2})(?::\d{2})?$/.exec(value);
  if (!match) return null;
  const hour = Number(match[1]);
  return hour >= 0 && hour < HOUR_COUNT ? hour : null;
}

function addValue(
  point: ConsumptionAnalyticsPoint,
  input: ConsumptionAnalyticsInput,
): void {
  const value = Number(input.unitsKwh);
  if (!Number.isFinite(value) || value < 0) return;
  point.unitsKwh += value;
  if (input.groupId) {
    point.groupUnitsKwh[input.groupId] = (point.groupUnitsKwh[input.groupId] ?? 0) + value;
  }
}

function createPoint(key: string, label: string): ConsumptionAnalyticsPoint {
  return { key, label, unitsKwh: 0, groupUnitsKwh: Object.create(null) as Record<string, number> };
}

/**
 * Produces a fixed-width series: 24 hourly points, 7 daily points,
 * 5 weeks within a month, or 12 months within a year. Missing readings are zero.
 */
export function calculateConsumptionAnalytics(
  readings: readonly ConsumptionAnalyticsInput[],
  options: ConsumptionAnalyticsOptions,
): ConsumptionAnalyticsPoint[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(options.anchorDate)) {
    throw new RangeError("anchorDate must be a valid ISO date (YYYY-MM-DD).");
  }
  const anchorDate = parseDate(options.anchorDate);
  if (!anchorDate) throw new RangeError("anchorDate must be a valid ISO date (YYYY-MM-DD).");

  const points: ConsumptionAnalyticsPoint[] = [];
  const anchorKey = dateKey(anchorDate);

  if (options.period === "day") {
    for (let hour = 0; hour < HOUR_COUNT; hour += 1) {
      points.push(createPoint(`${anchorKey}T${String(hour).padStart(2, "0")}`, `${String(hour).padStart(2, "0")}:00`));
    }
    for (const reading of readings) {
      const date = parseDate(reading.date);
      const hour = parseHour(reading.hour);
      if (!date || dateKey(date) !== anchorKey || hour === null) continue;
      addValue(points[hour], reading);
    }
    return points;
  }

  if (options.period === "week") {
    const monday = new Date(anchorDate);
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
    const start = monday.getTime();
    for (let index = 0; index < WEEKDAY_COUNT; index += 1) {
      const date = new Date(start + index * DAY_MS);
      points.push(createPoint(dateKey(date), new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" }).format(date)));
    }
    for (const reading of readings) {
      const date = parseDate(reading.date);
      if (!date) continue;
      const index = Math.floor((date.getTime() - start) / DAY_MS);
      if (index >= 0 && index < WEEKDAY_COUNT) addValue(points[index], reading);
    }
    return points;
  }

  if (options.period === "month") {
    for (let week = 1; week <= MONTH_WEEK_COUNT; week += 1) {
      points.push(createPoint(`${anchorKey.slice(0, 7)}-week-${week}`, `Week ${week}`));
    }
    for (const reading of readings) {
      const date = parseDate(reading.date);
      if (!date || date.getUTCFullYear() !== anchorDate.getUTCFullYear() || date.getUTCMonth() !== anchorDate.getUTCMonth()) continue;
      const index = Math.ceil(date.getUTCDate() / 7) - 1;
      addValue(points[index], reading);
    }
    return points;
  }

  for (let month = 0; month < YEAR_MONTH_COUNT; month += 1) {
    const date = new Date(Date.UTC(anchorDate.getUTCFullYear(), month, 1));
    points.push(createPoint(dateKey(date).slice(0, 7), new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(date)));
  }
  for (const reading of readings) {
    const date = parseDate(reading.date);
    if (!date || date.getUTCFullYear() !== anchorDate.getUTCFullYear()) continue;
    addValue(points[date.getUTCMonth()], reading);
  }
  return points;
}
