export function filterBySearch<T>(
  items: readonly T[],
  query: string,
  fields: (item: T) => readonly (string | undefined)[],
  mode: "phrase" | "words" = "phrase",
) {
  const term = query.trim().toLocaleLowerCase();
  const terms = mode === "words" ? term.split(/\s+/) : [term];
  return items.filter((item) => {
    const values = fields(item).map((value) => value?.toLocaleLowerCase());
    return terms.every((word) => values.some((value) => value?.includes(word)));
  });
}
