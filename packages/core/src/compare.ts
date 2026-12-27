/** Plain code-unit comparison. Never `localeCompare`: it depends on the runtime locale. */
export function compareCodeUnits(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function byId<T extends { id: string }>(a: T, b: T): number {
  return compareCodeUnits(a.id, b.id);
}
