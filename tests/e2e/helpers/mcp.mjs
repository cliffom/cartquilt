import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
export async function withMCP(binary, cwd, args, use) {
  const child = spawn(binary, args, {
    cwd,
    stdio: ["pipe", "pipe", "inherit"],
  });
  const closed = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", resolve);
  });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let id = 0;
  const send = (message) =>
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
  const request = async (method, params) => {
    send({ id: ++id, method, params });
    for (;;) {
      const line = await lines.next();
      if (line.done) throw Error("MCP server closed before replying to " + method);
      const reply = JSON.parse(line.value);
      if (reply.id !== id) continue;
      if (reply.error) throw Error(reply.error.message);
      return reply.result;
    }
  };
  try {
    await request("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "browser-test", version: "1" },
    });
    send({ method: "notifications/initialized" });
    async function call(name, args, { raw = false, allowError = false } = {}) {
      const result = await request("tools/call", { name, arguments: args });
      if (result.isError && !allowError) throw Error(result.content[0].text);
      return raw ? result : result.structuredContent;
    }
    await use(call, () => request("tools/list", {}));
  } finally {
    child.stdin.end();
    await closed;
  }
}
