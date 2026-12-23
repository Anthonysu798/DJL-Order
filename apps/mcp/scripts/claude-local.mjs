/* global process, console, URL */
// Local testing only: lets the Claude desktop app use the MCP server on this machine. Claude's own connectors need a
// public address; servers in its config file talk over stdin/stdout, so this passes messages between the two unchanged.
// Docs (read 2026-12-22): modelcontextprotocol.io/docs/develop/connect-local-servers ·
//   claude.com/docs/connectors/building/mcp-apps/getting-started.md
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";

const url = new URL(process.env.MAPLE_MCP_URL ?? "http://localhost:4100/mcp");
if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("claude-local only connects to this machine");

const claude = new StdioServerTransport();
// The name puts these orders on the CLAUDE channel, as the real connector's would be.
const maple = new StreamableHTTPClientTransport(url, { requestInit: { headers: { "User-Agent": "claude-desktop-local" } } });

let initializeId;
claude.onmessage = (message) => {
  if (message.method === "initialize") initializeId = message.id;
  maple.send(message).catch((error) => {
    console.error("DJL Order MCP:", error instanceof Error ? error.message : "failed");
    if (message.id === undefined || message.method === undefined) return;
    void claude.send({ jsonrpc: "2.0", id: message.id, error: { code: -32000, message: "DJL Order isn't running on this computer. Start the MCP server, then try again." } });
  });
};
maple.onmessage = (message) => {
  if (initializeId !== undefined && message.id === initializeId && message.result) maple.setProtocolVersion?.(message.result.protocolVersion);
  void claude.send(message);
};
claude.onclose = () => { void maple.close().finally(() => process.exit(0)); };
process.stdin.on("end", () => claude.onclose());
await maple.start();
await claude.start();
