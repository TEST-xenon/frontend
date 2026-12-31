// Optional local smoke test. Never logs the disposable development API key.
import { readFileSync } from "node:fs";
import { proxyRequest } from "../functions/[[path]].js";

const key = readFileSync("../../backend/mcp-development/secrets/local_api_key", "utf8").trim();
const request = new Request("https://encrypp-test.pages.dev/api/mcp", {
  method: "POST",
  headers: {
    Authorization: "Bearer " + key,
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "MCP-Protocol-Version": "2026-07-28",
    "MCP-Method": "tools/list",
  },
  body: JSON.stringify({
    jsonrpc: "2.0", id: 1, method: "tools/list",
    params: { _meta: {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {},
    } },
  }),
});

const response = await proxyRequest({
  request,
  env: {
    MCP_TEST_PROXY_ENABLED: "true",
    MCP_TEST_UPSTREAM_ORIGIN: "https://test-origin.encrypp.com",
    MCP_TEST_ACCESS_CLIENT_ID: "disposable-id",
    MCP_TEST_ACCESS_CLIENT_SECRET: "disposable-secret",
  },
  next: () => new Response("unexpected static response"),
}, async (url, init) => {
  // The development-only Python proxy expects Content-Length, so buffer this
  // small tools/list request before forwarding it to localhost.
  const body = await new Response(init.body).arrayBuffer();
  return fetch("http://127.0.0.1:8090" + url.pathname + url.search,
    { ...init, body });
});

const result = await response.json();
if (response.status !== 200 || !Array.isArray(result?.result?.tools)) {
  throw new Error(`Pages proxy to Docker MCP failed: HTTP ${response.status}`);
}
console.log(`Pages proxy to Docker MCP tools/list passed: ${result.result.tools.length} tools`);
