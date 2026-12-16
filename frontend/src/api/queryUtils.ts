export function buildQueryParams(
  filters?: object,
): Record<string, string | number | boolean> {
  if (!filters) return {};
  const query: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== null && value !== "") {
      query[key] = value as string | number | boolean;
    }
  }
  return query;
}
