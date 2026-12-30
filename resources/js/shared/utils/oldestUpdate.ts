export function oldestUpdate(queries: { dataUpdatedAt: number }[]): number {
  const times = queries.map((query) => query.dataUpdatedAt).filter((time) => time > 0);
  return times.length > 0 ? Math.min(...times) : 0;
}
