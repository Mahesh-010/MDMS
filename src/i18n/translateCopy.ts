import i18n from "./index";

export function translateCopy(
  value: string,
  values?: Record<string, string | number>,
): string {
  return i18n.t(`copy.${value}`, { ...values, defaultValue: value });
}
