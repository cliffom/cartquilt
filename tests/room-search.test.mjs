import assert from "node:assert/strict";
import test from "node:test";
import { searchRooms } from "../.local/test-js/workbench/room-search.js";
import { filterBySearch } from "../.local/test-js/workbench/ui/list-search.js";

test("room words match separately without changing ordinary phrase search", () => {
  const rooms = [
    { id: "first", name: "Pump House 2" },
    { id: "second", name: "Pump House 22" },
    { id: "east", name: "Pump House 32" },
    { id: "west", name: "Pump House 32" },
  ];
  assert.deepEqual(
    searchRooms(rooms, "  PuMp  32 ").map((item) => item.label),
    ["Pump House 32 · east", "Pump House 32 · west"],
  );
  assert.deepEqual(
    searchRooms(rooms, "32 west").map((item) => item.label),
    ["Pump House 32 · west"],
  );
  assert.deepEqual(
    filterBySearch(rooms, "pump 32", (room) => [room.name]),
    [],
  );
});
