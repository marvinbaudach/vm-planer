/** Joins the class names that are set; CSS Module lookups may be undefined. */
export function cx(...names: readonly (string | false | undefined)[]): string {
  return names.filter((name): name is string => Boolean(name)).join(" ");
}
