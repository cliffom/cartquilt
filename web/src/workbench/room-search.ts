import { filterBySearch } from "./ui/list-search.js";

// Keep short lists direct. Longer lists can exceed the title menu at minimum size.
export const shortRoomList = 8;

// Native labels collapse whitespace. Compare their visible text without
// changing the stored name or the value returned to callers.
function displayKey(name: string) {
  return name.normalize().trim().replace(/\s+/g, " ");
}

export function searchRooms(rooms: readonly { id: string; name: string }[], query: string) {
  // Disambiguate against the whole project, even if filters hide a namesake.
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const { name } of rooms) {
    const key = displayKey(name);
    if (seen.has(key)) duplicates.add(key);
    seen.add(key);
  }
  // An authored name can itself look like a disambiguated label. In this
  // rare case suffix every label. IDs are unique and cannot contain “ · ”.
  const suffixAll = rooms.some(
    ({ name, id }) => duplicates.has(displayKey(name)) && seen.has(`${displayKey(name)} · ${id}`),
  );
  return filterBySearch(rooms, query, ({ name, id }) => [name, id], "words").map(
    ({ id, name }) => ({
      id,
      name,
      label: suffixAll || duplicates.has(displayKey(name)) ? `${name} · ${id}` : name,
    }),
  );
}
