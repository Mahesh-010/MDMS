import API from "../../../services/http";

interface JsonServerPage<T> {
  pages: number;
  items: number;
  data: T[];
}

export interface ApiTableQuery {
  page: number;
  pageSize: number;
  search: string;
  sort: string;
  order: "asc" | "desc";
  filters?: Record<string, string>;
  searchFields?: string[];
}

export interface ApiTableResult<T> {
  records: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export async function getApiTablePage<T>(
  endpoint: string,
  query: ApiTableQuery,
): Promise<ApiTableResult<T>> {
  const where: Record<string, unknown> = {};
  for (const [field, value] of Object.entries(query.filters ?? {})) {
    if (value && value !== "all") where[field] = { eq: value };
  }
  if (query.search.trim() && query.searchFields?.length) {
    where.or = query.searchFields.map((field) => ({ [field]: { contains: query.search.trim() } }));
  }
  const response = await API.get<JsonServerPage<T>>(endpoint, {
    params: {
      ...(Object.keys(where).length ? { _where: JSON.stringify(where) } : {}),
      _sort: query.order === "desc" ? `-${query.sort}` : query.sort,
      _page: query.page,
      _per_page: query.pageSize,
    },
  });
  const result = response.data;
  return {
    records: result.data,
    page: query.page,
    pageSize: query.pageSize,
    totalItems: result.items,
    totalPages: Math.max(1, result.pages),
  };
}
