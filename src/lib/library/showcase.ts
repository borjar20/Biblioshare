export const MAX_FAVORITES = 6;
export const defaults = {
  wood: 0,
  back: 0,
  glow: 1,
  petOn: true,
  plant: true,
  fold: false,
  order: [] as string[],
};
export type Decor = typeof defaults;
export function parseDecor(raw: string | null): Decor {
  try {
    const data = JSON.parse(raw || "{}");
    const result = { ...defaults };
    for (const k of ["wood", "back", "glow"] as const) if ([0, 1, 2].includes(data[k])) result[k] = data[k];
    for (const k of ["petOn", "plant", "fold"] as const)
      if (typeof data[k] === "boolean") result[k] = data[k];
    if (Array.isArray(data.order))
      result.order = data.order.filter((x: unknown) => typeof x === "string").slice(0, MAX_FAVORITES);
    return result;
  } catch {
    return defaults;
  }
}
export function ordered<T extends { entryId: string }>(items: T[], order: string[]) {
  const rank = (id: string) => {
    const index = order.indexOf(id);
    return index < 0 ? order.length : index;
  };
  return [...items].sort((a, b) => rank(a.entryId) - rank(b.entryId));
}
export function rowsOf<T>(items: T[], mobile: boolean) {
  const n = mobile ? 3 : 6;
  return Array.from({ length: Math.max(1, Math.ceil(items.length / n)) }, (_, j) =>
    items.slice(j * n, j * n + n),
  );
}
