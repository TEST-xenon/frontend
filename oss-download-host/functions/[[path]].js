// Test Pages project only. The MCP engine and database remain in Docker.
const TEST_ORIGIN = "https://encrypp-test.pages.dev";
const EXACT_PATHS = new Set([
  "/api/mcp",
  "/account",
  "/research",
  "/auth-ui",
  "/oauth/consent",
  "/oauth/config",
  "/auth/callback",
  "/.well-known/oauth-protected-resource",
  "/.well-known/oauth-protected-resource/api/mcp",
  "/.well-known/oauth-protected-resource/mcp",
]);
const PREFIXES = ["/auth-ui/", "/desktop/", "/github/", "/account/", "/research/", "/webhooks/github"];

function isApiPath(path) {
  return EXACT_PATHS.has(path) || PREFIXES.some((prefix) => path.startsWith(prefix));
}

function error(status, code) {
  return Response.json({ error: code }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function proxyRequest(context, fetcher = fetch) {
  const { request, env } = context;
  const publicUrl = new URL(request.url);
  if (!isApiPath(publicUrl.pathname)) return context.next();
  if (publicUrl.origin !== TEST_ORIGIN) return error(404, "not_found");
  if (env.MCP_TEST_PROXY_ENABLED !== "true") return error(503, "test_mcp_disabled");

  let upstream;
  try {
    upstream = new URL(env.MCP_TEST_UPSTREAM_ORIGIN);
    if (upstream.protocol !== "https:" || upstream.username || upstream.password ||
        upstream.pathname !== "/" || upstream.search || upstream.hash ||
        upstream.origin === TEST_ORIGIN || upstream.hostname.endsWith(".pages.dev")) {
      return error(503, "test_mcp_upstream_invalid");
    }
  } catch {
    return error(503, "test_mcp_upstream_invalid");
  }

  const browserOrigin = request.headers.get("origin");
  if (browserOrigin && browserOrigin !== TEST_ORIGIN) return error(403, "invalid_origin");

  const accessId = env.MCP_TEST_ACCESS_CLIENT_ID;
  const accessSecret = env.MCP_TEST_ACCESS_CLIENT_SECRET;
  if (!accessId || !accessSecret) return error(503, "test_mcp_access_incomplete");

  const target = new URL(publicUrl.pathname + publicUrl.search, upstream);
  const headers = new Headers(request.headers);
  for (const name of ["host", "cookie", "forwarded", "x-forwarded-host", "x-forwarded-proto",
    "cf-access-client-id", "cf-access-client-secret"]) headers.delete(name);
  if (browserOrigin) headers.set("origin", upstream.origin);
  headers.set("CF-Access-Client-Id", accessId);
  headers.set("CF-Access-Client-Secret", accessSecret);

  let response;
  try {
    response = await fetcher(target, {
      method: request.method,
      headers,
      body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
      redirect: "manual",
    });
  } catch {
    return error(502, "test_mcp_upstream_unavailable");
  }

  const responseHeaders = new Headers(response.headers);
  for (const name of ["connection", "transfer-encoding", "content-length"]) responseHeaders.delete(name);
  const location = responseHeaders.get("location");
  if (location) {
    try {
      const redirect = new URL(location, upstream);
      if (redirect.origin === upstream.origin) {
        redirect.protocol = publicUrl.protocol;
        redirect.host = publicUrl.host;
        responseHeaders.set("location", redirect.toString());
      }
    } catch { /* Preserve malformed upstream redirects for diagnosis. */ }
  }
  responseHeaders.set("Cache-Control", "no-store");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers: responseHeaders });
}

export const onRequest = proxyRequest;
