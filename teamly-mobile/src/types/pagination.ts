export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export function unwrapPaginatedResults<T>(
  payload: PaginatedResponse<T> | T[]
): T[] {
  return Array.isArray(payload) ? payload : payload.results;
}

export function getNextPageNumber(
  nextUrl: string | null,
  currentPage: number
): number | undefined {
  if (!nextUrl) return undefined;
  const match = /[?&]page=(\d+)/.exec(nextUrl);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return currentPage + 1;
}
