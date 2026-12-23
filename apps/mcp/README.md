# apps/mcp

MCP server for ChatGPT, Claude and other agents (TS SDK v2 on Hono, stateless Streamable HTTP). Thin edge: validate with a contract, call one core use case, return.

```
src/tools/<tool_name>.ts   one per tool, declared with defineTool (strict Zod in/out, annotations, access rule)
src/tools/index.ts         TOOLS list (empty until W1.4)
src/auth/                  optional bearer: no token → anonymous; bad token → 401 + WWW-Authenticate
src/http/app.ts            /mcp, /.well-known/oauth-protected-resource/mcp, /healthz, /readyz
src/instructions.ts        fixed agent guidelines (specs/06 §9)
src/server.ts              new McpServer per request
src/container.ts           composition root
```

```bash
pnpm --filter @maple/app-mcp dev        # http://localhost:4100/mcp
pnpm --filter @maple/app-mcp test       # in-process client tests (2025 + 2026 protocol eras)
pnpm --filter @maple/app-mcp test:mcp   # MCP Inspector CLI: tools/list against the real server
```
