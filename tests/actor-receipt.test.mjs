import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { decode } from "../.local/test-js/model.js";

test("decode only identified actor receipt differences from the editor response", () => {
  const tmp = mkdtempSync(join(tmpdir(), "cartquilt-actor-"));
  try {
    const file = join(tmp, "actor.json");
    execFileSync(
      "go",
      ["test", "-count=1", "-run", "^TestActorReceiptSnapshotResponse$", "./internal/editor"],
      { env: { ...process.env, CARTQUILT_RECEIPT_OUTPUT: file } },
    );
    const raw = JSON.parse(readFileSync(file, "utf8"));
    const saved = decode(raw);
    const [receipt] = saved.actorReceipts;
    assert.equal(receipt.origin, "MCP");
    assert.equal(receipt.revision, saved.revision);
    assert.deepEqual(receipt.effects[0].after, saved.project.scenes[0].actors[0]);
    const [original] = raw.actorReceipts;
    for (const patch of [
      { origin: "Unknown" },
      { operation: "place" },
      { revision: "" },
      { effects: [] },
      { effects: [{ ...original.effects[0], actorId: "another" }] },
      { effects: [{ actorId: "courier" }] },
      { reverts: "missing" },
    ]) {
      assert.throws(() => decode({ ...raw, actorReceipts: [{ ...original, ...patch }] }));
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
