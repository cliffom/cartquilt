export function filterBySearch<T>(
  items: readonly T[],
  query: string,
  fields: (item: T) => readonly (string | undefined)[],
) {
  const term = query.trim().toLocaleLowerCase();
  return items.filter((item) =>
    fields(item).some((value) => value?.toLocaleLowerCase().includes(term)),
  );
}
