# Test-only MCP route on encrypp-test.pages.dev

This Pages project serves static site files from `public/` and a Pages Function
from `functions/[[path]].js`. The function passes website requests through and
proxies only MCP/API paths. It requires the exact hostname
`encrypp-test.pages.dev`, so it cannot activate on `encrypp.com` or
`oss.encrypp.com`. It returns 503 until deliberately enabled. The function
does not run the scanner, API, or database; those stay in Docker.
`public/_routes.json` keeps normal website requests out of the Function quota.

## Owner's Cloudflare setup

1. In **Workers & Pages > encrypp-test > Settings > Builds & deployments**, use
   the `TEST-xenon/frontend` repository with **Root directory**
   `oss-download-host` and **Build output directory** `public`. No build command
   is needed. Confirm that `/mcp-connect/` still loads after deployment.
2. In **Zero Trust > Networks > Tunnels**, create a remotely managed tunnel for
   this test. Create a published application with a dedicated HTTPS hostname,
   such as `mcp-test-origin.encrypp.com`, and service
   `http://api:8080`. The `cloudflared` container and `api`
   share a Docker network only when the test override is used. Do not point
   the tunnel at the release/signing backend.
3. Save the tunnel token in the ignored file
   `backend/mcp-development/secrets/cloudflare_tunnel_token` on the Docker
   machine. Do not paste it into source, chat, Compose environment variables,
   or a command line. Copy `.env.pages-test.example` to `.env.pages-test` and
   set `MCP_TEST_ORIGIN_HOST` to the hostname from step 2. Run the three-file
   Docker Compose command in `backend/mcp-development/README.md`.
4. In **Zero Trust > Access > Applications**, protect the dedicated origin
   hostname with a service-token policy. Put the resulting client ID and
   client secret in the **encrypp-test Pages project** under **Settings >
   Variables and Secrets** as encrypted secrets
   `MCP_TEST_ACCESS_CLIENT_ID` and `MCP_TEST_ACCESS_CLIENT_SECRET`.
   Do not expose the origin directly without this policy.
5. In the same Pages project, set plain variable
   `MCP_TEST_UPSTREAM_ORIGIN=https://mcp-test-origin.encrypp.com` and then
   `MCP_TEST_PROXY_ENABLED=true`. Redeploy the test project if Cloudflare asks
   for a new deployment to apply bindings. Do not set these on any production
   Pages project.

## Smoke checks

Use a disposable test account/key. The local development stack starts in
`invite_key` mode, so it cannot perform real Supabase sign-in.

```powershell
curl.exe -i https://encrypp-test.pages.dev/mcp
curl.exe -i https://encrypp-test.pages.dev/mcp-connect/
```

The first request should return an MCP authentication challenge (401), not
static HTML or 503. The second should still return the website page. Once this
works, an MCP client can connect using the disposable test credential and run a
public-repository scan.

## OAuth boundary

The existing shared Supabase project's **Site URL is `https://encrypp.com`**.
Its OAuth Server sends consent there. Changing that shared Site URL would
affect the production login configuration, so this test setup leaves it alone.
Real Google/GitHub OAuth testing on `encrypp-test.pages.dev` requires a
separate test Supabase project configured with that Site URL and callback
`https://encrypp-test.pages.dev/auth/callback`. The `MCP_TEST_AUTH_MODE` and
test Supabase variables in `.env.pages-test` support that later switch.

The same restriction applies to a real private-GitHub scan: a test GitHub App
installation and its credentials must be configured before that path can run.
