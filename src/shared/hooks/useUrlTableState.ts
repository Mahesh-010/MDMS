import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

export type UrlTableValue = string | number | null | undefined;

export function useUrlTableState(defaultSort: string) {
  const [searchParams, setSearchParams] = useSearchParams();
  const pageValue = Number(searchParams.get("page"));
  const pageSizeValue = Number(searchParams.get("pageSize"));
  const page = Number.isInteger(pageValue) && pageValue > 0 ? pageValue : 1;
  const pageSize = [10, 25, 50].includes(pageSizeValue) ? pageSizeValue : 10;
  const order: "asc" | "desc" = searchParams.get("order") === "asc" ? "asc" : "desc";

  const get = useCallback(
    (key: string, fallback = "") => searchParams.get(key) ?? fallback,
    [searchParams],
  );

  const update = useCallback(
    (values: Record<string, UrlTableValue>, resetPage = true) => {
      setSearchParams((current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(values)) {
          if (value === null || value === undefined || value === "") next.delete(key);
          else next.set(key, String(value));
        }
        if (resetPage && !("page" in values)) next.delete("page");
        return next;
      });
    },
    [setSearchParams],
  );

  return {
    page,
    pageSize,
    search: get("q"),
    sort: get("sort", defaultSort),
    order,
    get,
    update,
  };
}
