import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { proxyRequest } from "../functions/[[path]].js";

const site = "https://encrypp-test.pages.dev";
function context(path, env = {}, headers = {}, method = "GET") {
  return {
    request: new Request(site + path, { method, headers }),
    env,
    next: () => new Response("static page"),
  };
}
const enabled = { MCP_TEST_PROXY_ENABLED: "true", MCP_TEST_UPSTREAM_ORIGIN: "https://test-tunnel.example",
  MCP_TEST_ACCESS_CLIENT_ID: "test-id", MCP_TEST_ACCESS_CLIENT_SECRET: "test-secret" };

test("static /mcp and /mcp-connect/ pages pass through; /api/mcp stays disabled by default", async () => {
  assert.equal(await (await proxyRequest(context("/mcp"))).text(), "static page");
  assert.equal(await (await proxyRequest(context("/mcp/"))).text(), "static page");
  assert.equal(await (await proxyRequest(context("/mcp-connect/"))).text(), "static page");
  const disabled = await proxyRequest(context("/api/mcp"));
  assert.equal(disabled.status, 503);
});

test("MCP requests to /api/mcp forward authorization, body and query without buffering responses", async () => {
  const ctx = context("/api/mcp?x=1", enabled, { Authorization: "Bearer local-test", Origin: site }, "POST");
  ctx.request = new Request(ctx.request.url, { method: "POST", headers: ctx.request.headers, body: "payload" });
  const response = await proxyRequest(ctx, async (url, init) => {
    assert.equal(url.toString(), "https://test-tunnel.example/api/mcp?x=1");
    assert.equal(init.headers.get("authorization"), "Bearer local-test");
    assert.equal(init.headers.get("origin"), "https://test-tunnel.example");
    assert.equal(await new Response(init.body).text(), "payload");
    return new Response("mcp-result", { status: 202, headers: { "Content-Type": "text/event-stream" } });
  });
  assert.equal(response.status, 202);
  assert.equal(response.headers.get("content-type"), "text/event-stream");
  assert.equal(await response.text(), "mcp-result");
});

test("only test host and trusted browser origin can reach API", async () => {
  const wrongHost = context("/api/mcp", enabled);
  wrongHost.request = new Request("https://encrypp.com/api/mcp");
  assert.equal((await proxyRequest(wrongHost)).status, 404);
  assert.equal((await proxyRequest(context("/api/mcp", enabled, { Origin: "https://other.example" }))).status, 403);
});

test("upstream and Cloudflare Access secrets fail closed", async () => {
  assert.equal((await proxyRequest(context("/api/mcp", { ...enabled, MCP_TEST_UPSTREAM_ORIGIN: site }))).status, 503);
  assert.equal((await proxyRequest(context("/api/mcp", { ...enabled, MCP_TEST_ACCESS_CLIENT_SECRET: "" }))).status, 503);
});

test("OAuth, callback, well-known, and research review paths proxy with Access credentials", async () => {
  const env = { ...enabled, MCP_TEST_ACCESS_CLIENT_ID: "private-id", MCP_TEST_ACCESS_CLIENT_SECRET: "private-secret" };
  for (const path of ["/oauth/consent", "/auth/callback", "/oauth/config", "/.well-known/oauth-protected-resource/api/mcp", "/research/review/draft-1"]) {
    const response = await proxyRequest(context(path, env), async (url, init) => {
      assert.equal(url.pathname, path);
      assert.equal(init.headers.get("cf-access-client-id"), "private-id");
      assert.equal(init.headers.get("cf-access-client-secret"), "private-secret");
      return new Response(null, { status: 302, headers: { Location: "https://test-tunnel.example/auth/callback?x=1" } });
    });
    assert.equal(response.headers.get("location"), site + "/auth/callback?x=1");
  }
});

test("_routes.json excludes /mcp static page and includes /api/mcp, OAuth, and research routes", () => {
  const routes = JSON.parse(readFileSync(new URL("../public/_routes.json", import.meta.url), "utf8"));
  assert.ok(!routes.include.includes("/mcp"));
  for (const want of [
    "/api/mcp",
    "/oauth/consent",
    "/oauth/config",
    "/auth/callback",
    "/.well-known/oauth-protected-resource/api/mcp",
    "/research",
    "/research/*",
  ]) {
    assert.ok(routes.include.includes(want), `missing route ${want}`);
  }
  const mcpHtml = readFileSync(new URL("../public/mcp/index.html", import.meta.url), "utf8");
  assert.ok(mcpHtml.includes("/api/mcp"));
  assert.ok(mcpHtml.includes("https://mcp.encrypp.com/mcp"));
  assert.ok(mcpHtml.includes("analyzed locally"));
  assert.ok(mcpHtml.includes("Oracle"));
});
