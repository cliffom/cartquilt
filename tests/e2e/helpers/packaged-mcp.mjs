import assert from "node:assert/strict";
import { withMCP } from "./mcp.mjs";

export async function checkPackagedMCP(binary, cwd) {
  await withMCP(binary, cwd, ["-mcp"], async (_call, listTools) => {
    const { tools } = await listTools();
    const names = new Set(tools.map(({ name }) => name));
    for (const name of [
      "open_project",
      "create_scene_batch",
      "import_blockout_grid",
      "arrange_world",
      "diagnostics",
    ])
      assert.ok(names.has(name), `Packaged Cartquilt MCP is missing ${name}`);
  });
}
