import { searchRooms } from "./room-search.js";

// Resolve against the whole project before excluding the source or unavailable rooms.
export function connectionRoomLabels(rooms: readonly { id: string; name: string }[]) {
  const labels = new Map(searchRooms(rooms, "").map(({ id, label }) => [id, label]));
  return (room?: { id: string; name: string }) => room && (labels.get(room.id) ?? room.name);
}
