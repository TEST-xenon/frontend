import assert from "node:assert/strict";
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

test("static pages pass through; API stays disabled by default", async () => {
  assert.equal(await (await proxyRequest(context("/mcp-connect/"))).text(), "static page");
  const disabled = await proxyRequest(context("/mcp"));
  assert.equal(disabled.status, 503);
});

test("MCP requests forward authorization, body and query without buffering responses", async () => {
  const ctx = context("/mcp?x=1", enabled, { Authorization: "Bearer local-test", Origin: site }, "POST");
  ctx.request = new Request(ctx.request.url, { method: "POST", headers: ctx.request.headers, body: "payload" });
  const response = await proxyRequest(ctx, async (url, init) => {
    assert.equal(url.toString(), "https://test-tunnel.example/mcp?x=1");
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
  const wrongHost = context("/mcp", enabled);
  wrongHost.request = new Request("https://encrypp.com/mcp");
  assert.equal((await proxyRequest(wrongHost)).status, 404);
  assert.equal((await proxyRequest(context("/mcp", enabled, { Origin: "https://other.example" }))).status, 403);
});

test("upstream and Cloudflare Access secrets fail closed", async () => {
  assert.equal((await proxyRequest(context("/mcp", { ...enabled, MCP_TEST_UPSTREAM_ORIGIN: site }))).status, 503);
  assert.equal((await proxyRequest(context("/mcp", { ...enabled, MCP_TEST_ACCESS_CLIENT_SECRET: "" }))).status, 503);
});

test("OAuth paths, response redirects and Access credentials use test origin", async () => {
  const env = { ...enabled, MCP_TEST_ACCESS_CLIENT_ID: "private-id", MCP_TEST_ACCESS_CLIENT_SECRET: "private-secret" };
  const response = await proxyRequest(context("/oauth/consent", env), async (url, init) => {
    assert.equal(url.pathname, "/oauth/consent");
    assert.equal(init.headers.get("cf-access-client-id"), "private-id");
    return new Response(null, { status: 302, headers: { Location: "https://test-tunnel.example/auth/callback?x=1" } });
  });
  assert.equal(response.headers.get("location"), site + "/auth/callback?x=1");
});
