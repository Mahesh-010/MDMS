export const DEFAULT_TIMEZONE = "Asia/Kolkata";
const INVALID_DATE = "—";

function parseDate(value: string | Date | null | undefined, dateOnly = false): Date | null {
  if (value == null || value === "") return null;
  const parsed = value instanceof Date
    ? new Date(value.getTime())
    : new Date(dateOnly && /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export interface DateFormatOptions {
  timezone?: string;
  locale?: string;
}

export function formatDate(
  value: string | Date | null | undefined,
  options: DateFormatOptions = {},
): string {
  const date = parseDate(value, true);
  if (!date) return INVALID_DATE;
  return new Intl.DateTimeFormat(options.locale ?? "en-IN", {
    dateStyle: "medium",
    timeZone: options.timezone ?? DEFAULT_TIMEZONE,
  }).format(date);
}

export function formatDateTime(
  value: string | Date | null | undefined,
  options: DateFormatOptions = {},
): string {
  const date = parseDate(value);
  if (!date) return INVALID_DATE;
  return new Intl.DateTimeFormat(options.locale ?? "en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: options.timezone ?? DEFAULT_TIMEZONE,
  }).format(date);
}

export function formatTime(
  value: string | Date | null | undefined,
  options: DateFormatOptions = {},
): string {
  const date = parseDate(value);
  if (!date) return INVALID_DATE;
  return new Intl.DateTimeFormat(options.locale ?? "en-IN", {
    timeStyle: "short",
    timeZone: options.timezone ?? DEFAULT_TIMEZONE,
  }).format(date);
}
