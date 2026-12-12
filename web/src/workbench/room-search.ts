import { filterBySearch } from "./ui/list-search.js";

// Keep short lists direct. Longer lists can exceed the title menu at minimum size.
export const shortRoomList = 8;

export function searchRooms(rooms: readonly { id: string; name: string }[], query: string) {
  // Disambiguate against the whole project, even if filters hide a namesake.
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const { name } of rooms) {
    if (seen.has(name)) duplicates.add(name);
    seen.add(name);
  }
  // An authored name can itself look like a disambiguated label. In this
  // rare case suffix every label. IDs are unique and cannot contain “ · ”.
  const suffixAll = rooms.some(
    ({ name, id }) => duplicates.has(name) && seen.has(`${name} · ${id}`),
  );
  return filterBySearch(rooms, query, ({ name, id }) => [name, id], "words").map(
    ({ id, name }) => ({
      id,
      name,
      label: suffixAll || duplicates.has(name) ? `${name} · ${id}` : name,
    }),
  );
}
