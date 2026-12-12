import assert from "node:assert/strict";
import test from "node:test";
import { searchRooms } from "../.local/test-js/workbench/room-search.js";

test("an authored name cannot impersonate another room's generated label", () => {
  const rooms = [
    { id: "a", name: "Pump House" },
    { id: "b", name: "Pump House" },
    { id: "c", name: "Pump House · b" },
    { id: "d", name: "Pump House · b · c" },
  ];
  const labels = searchRooms(rooms, "").map((room) => room.label);
  assert.equal(new Set(labels).size, rooms.length);
  assert.deepEqual(
    searchRooms(rooms, "b").map((room) => room.label),
    ["Pump House · b", "Pump House · b · c", "Pump House · b · c · d"],
  );
});

test("rendered whitespace cannot hide the distinction between rooms", () => {
  const rooms = [
    { id: "a", name: "Pump House" },
    { id: "b", name: "Pump  House" },
    { id: "c", name: "Pump House  · b" },
  ];
  const results = searchRooms(rooms, "");
  assert.deepEqual(
    results.map(({ name }) => name),
    rooms.map(({ name }) => name),
  );
  assert.deepEqual(
    results.map(({ label }) => label.replace(/\s+/g, " ")),
    ["Pump House · a", "Pump House · b", "Pump House · b · c"],
  );
  assert.deepEqual(
    searchRooms(rooms, "b").map(({ label }) => label.replace(/\s+/g, " ")),
    ["Pump House · b", "Pump House · b · c"],
  );
});
