import { resolve } from "node:path";
import { checkPackagedMCP } from "./e2e/helpers/packaged-mcp.mjs";

const [, , binary, cwd] = process.argv;
await checkPackagedMCP(resolve(binary), resolve(cwd));
console.log("Packaged CLI exposes the milestone 9 MCP tools.");
