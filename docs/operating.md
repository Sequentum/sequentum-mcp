# Operating the server

For readers of this source and for the team that runs `mcp.sequentum.com`. There is no supported self-hosted deployment, and no container image is published. To use the server, see [docs.sequentum.com/mcp](https://docs.sequentum.com/mcp/overview).

- [HTTP mode configuration](#http-mode-configuration)
- [Rate limiting across replicas](#rate-limiting-across-replicas)
- [TRUST_PROXY and rate-limit evasion](#trust_proxy-and-rate-limit-evasion)
- [CORS origin allowlist](#cors-origin-allowlist)
- [MCP Tasks](#mcp-tasks)
- [Scope checks](#scope-checks)
- [Reading the auth logs](#reading-the-auth-logs)

## HTTP mode configuration

The hosted server at `mcp.sequentum.com` runs the Streamable HTTP transport, the only
transport as of 3.0.1, behind its own deployment configuration. The following
environment variables tune caching, rate limiting, and proxy trust for that transport.

**HTTP mode is stateless as of 2.0.0.** There is no `Mcp-Session-Id` header and no
per-client session state on the server: every request is handled independently by a
fresh MCP server instance. `GET /mcp` no longer opens an SSE stream — it now returns
`405 Method Not Allowed` (or `401` first if the request is unauthenticated). `DELETE
/mcp` is a no-op that always answers `200`, since there is no session left to tear
down. `MAX_SESSIONS` is no longer read.

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | HTTP server port. |
| `SEQUENTUM_API_URL` | `https://dashboard.sequentum.com` | Base URL of the Sequentum API this server proxies to. |
| `SEQUENTUM_OAUTH_ISSUER` | Value of `SEQUENTUM_API_URL` | This deployment's OAuth issuer identifier, advertised in `/.well-known/oauth-protected-resource`. Must be an absolute `https` URL with no query, fragment or userinfo, and must match the authorization server's `issuer` exactly. Set it only when the API base URL and the public OAuth issuer differ; a malformed value refuses to start. |
| `MCP_CANONICAL_ORIGIN` | derived from the request `Host` header | This server's resource identifier: the `resource` in `/.well-known/oauth-protected-resource`, the `realm` and `resource_metadata` of the 401 `WWW-Authenticate` challenge and the `resource_metadata` of the 403 one, the endpoint shown on the landing page, and the origin the `aud` claim of incoming OAuth tokens is checked against. Set it to the public origin clients connect to, e.g. `https://mcp.sequentum.com`; MCP clients reject the metadata when its `resource` differs from the URL they used (RFC 9728 Section 3.3), and when it is set, a spoofed `Host` or `X-Forwarded-Proto` no longer changes any of these. Only the origin is used — the value is normalised through `new URL(...).origin`, so a trailing slash or a path is harmless, and an `aud` naming any path on this origin is accepted. Unset, or set to anything but an `http(s)` URL `new URL` can parse (a scheme-less `localhost:3000` included), the server warns once at startup and falls back to the caller-supplied `Host`. When it is set, a token whose `aud` names a different origin, or that has no `aud`, is rejected with the 401 challenge and is not forwarded to the API; unset or unparseable, such a token is logged and passed through. |
| `HOST` | `0.0.0.0` | HTTP server bind address. |
| `LIST_CACHE_TTL_MS` | `3600000` (1 hour) | Freshness hint (`ttlMs`) attached to cacheable list-shaped results (`tools/list`, `prompts/list`, `resources/list`, `resources/templates/list`, `server/discover`). Must be a non-negative integer string; a malformed value fails fast at startup instead of being silently truncated. |
| `MCP_RATE_LIMIT_WINDOW_MS` | `60000` (1 minute) | Rate-limit window applied to the `/mcp` endpoint. |
| `MCP_RATE_LIMIT_MAX` | `100` | Maximum `/mcp` requests per window, per process, per IP. See "Rate limiting across replicas" below before scaling horizontally. |
| `TRUST_PROXY` | `1` | Passed to Express's `trust proxy` setting. Accepts `true`, `false`, a hop count (e.g. `1`), or a comma-separated CIDR/IP allowlist. The default trusts exactly one reverse proxy; see "TRUST_PROXY and rate-limit evasion" below before changing it, and never set it to `true` in production. |
| `MCP_TASKS_ENABLED` | `false` | Set to `true` (the exact string) to let `start_agent_build` return the build as an MCP Task to 2026-07-28 clients that declare `io.modelcontextprotocol/tasks`, and to answer `tasks/get` and `tasks/cancel`. Enable it only against a Control Center that serves `/api/v1/agent-builder/tasks`. While it is on, a legacy `initialize` also lists the extension, but a legacy `tools/call` never creates a task. |
| `REQUIRE_AUTH` | `true` | Set to `false` to bypass the OAuth Bearer-token requirement on `/mcp`. For local testing only: the connection succeeds, but tools still fail without a valid backend token. |

## Rate limiting across replicas

The rate limiter is per-process and keyed on `req.ip`; it holds no state shared across
replicas. With the stateless transport there is no session affinity, so a given
client's requests are not pinned to one replica — in a horizontally scaled deployment
of N replicas behind a load balancer, the effective cluster-wide ceiling becomes `N ×
MCP_RATE_LIMIT_MAX` per window, not `MCP_RATE_LIMIT_MAX`. To hold a specific global
rate, divide `MCP_RATE_LIMIT_MAX` by your replica count.

## TRUST_PROXY and rate-limit evasion

The rate limiter keys on `req.ip`, which Express derives from `X-Forwarded-For`
according to `TRUST_PROXY`. Reverse proxies, including load balancers and tunnels such
as cloudflared and ngrok, **append** the address they saw to that header rather than
overwrite it, so its leftmost entries are whatever the client sent and only the
entries added by your own proxies are trustworthy.

The default, `TRUST_PROXY=1`, trusts exactly one reverse proxy: Express takes `req.ip`
from the rightmost entry, the one that proxy wrote. If more proxies sit in front of
the server, set `TRUST_PROXY` to the exact number of hops, or to a comma-separated
CIDR/IP allowlist of your trusted proxies. Run directly with no proxy, the default
trusts a header the client wrote; set `TRUST_PROXY=false` there if the rate limit
matters.

`TRUST_PROXY=true` trusts every hop, so Express resolves `req.ip` from the
client-supplied leftmost entry, and a client that simply rotates that header value can
evade rate limiting entirely. It remains accepted, but only as an explicit opt-in.

**Severity:** this is an abuse/DoS-protection bypass, not an authentication or data
exposure issue — no account data is exposed, and no tool call succeeds that would
otherwise be rejected. It only lets a client avoid being rate-limited.

## CORS origin allowlist

When the MCP server is accessed from a browser (e.g. the Claude web app or the ChatGPT connector), it checks the `Origin` header against an allowlist.  By default the following origins are permitted:

- `https://claude.ai`, `https://claude.com`, and all subdomains (e.g. `team.claude.ai`)
- `https://chatgpt.com`, `https://platform.openai.com`, and all subdomains under `chatgpt.com` (e.g. `connector.chatgpt.com`)
- `https://glama.ai` and all subdomains (for Glama's browser-based MCP inspector)
- `https://dashboard.sequentum.com`
- `https://mcp.sequentum.com`
- `http://localhost:<port>`, `http://127.0.0.1:<port>`, and `http://[::1]:<port>` when `DEBUG=1`

To add your own origins (e.g. an internal dashboard), set the `ALLOWED_ORIGINS` environment variable to a comma-separated list of exact origins:

```
ALLOWED_ORIGINS="https://my-dashboard.example.com,https://other.example.com"
```

These origins are **appended** to the defaults — Claude, ChatGPT, and Sequentum access is preserved.  Wildcards and regular expressions are not supported via the env var; if you need a subdomain wildcard, add a `RegExp` entry directly in `src/server/cors.ts`.

> **Note:** `Origin` matching is case-sensitive and does not include a path or query string.  Native MCP clients (Cursor, Claude Desktop, Claude Code) send no `Origin` header and are not affected by this allowlist.

## MCP Tasks

`start_agent_build` can return the build as an MCP Task (extension `io.modelcontextprotocol/tasks`, protocol 2026-07-28). A client that declares the extension on a `tools/call` of `start_agent_build` gets a task at once (status `working`, poll interval 5 seconds) instead of waiting for the build. It polls `tasks/get`, which returns the same status card the blocking call returns once the build finishes, and `tasks/cancel` stops the build. A client that drops the `tools/call` while the build starts does not stop it. The finished result stays retrievable for 1 hour after the build finished.

- **Other clients are unchanged.** Clients that do not declare the extension and legacy (2025-era) clients keep the blocking call, which returns within about 45 seconds, and calls with `waitForCompletion: false` still return the `sessionId` at once.
- **Undeclared 2026-07-28 requests are refused.** A 2026-07-28 `tasks/get` or `tasks/cancel` that does not declare the extension gets `-32021` (missing required client capability).
- **Nothing is stored on the server.** The task ID is the Agent Builder session ID, and the Control Center checks ownership on every call.
- **Not offered:** `tasks/list`, `tasks/update` and task notifications.
- **Off by default.** Set `MCP_TASKS_ENABLED=true` (the exact string `true`) to turn it on, and only against a Control Center that serves `/api/v1/agent-builder/tasks`. While it is on, a legacy `initialize` also lists the extension and legacy `tasks/get` and `tasks/cancel` requests are answered, but a legacy `tools/call` never creates a task.
- **Check a deployment's setting** with `GET /health`, which reports `"tasks": true` or `false`. The startup log line also says `tasks=enabled` or `tasks=disabled`.

## Scope checks

The server checks each tool's and resource's scopes before dispatch for user tokens and for
tokens issued to an agent registered through the Control Center. Client-credentials tokens are
exempt, as they are on the Control Center itself.

## Reading the auth logs

The server logs one line per rejected
token:

    [MCP] auth=rejected reason=expired kid="STXjwgTe" age=417s client="claude-desktop"

`reason` is one of `expired`, `bad-signature`, `malformed`, `bad-alg`,
`unknown-kid`, `wrong-audience` or `upstream-revoked`. `unknown-kid` means the latest fetch of the signing keys succeeded
and none of them matches the token's key id: the token was not signed with Control
Center's current key. After a signing-key change it also hits tokens signed with
the previous key until they expire, and, for up to a minute, genuine new-key
tokens until the next key fetch picks up the new key. `wrong-audience` means the
token is correctly signed but was issued for another resource: its audience names
a different origin from `MCP_CANONICAL_ORIGIN`, or it has none. A refresh cannot
repair it, so the user must sign in again through the `MCP_CANONICAL_ORIGIN`
address: a connector added through any other address of this server gets the
same rejected token back. Disconnect the server and connect it again, removing
and re-adding it if the client keeps reusing its stored tokens.
An agent that renews its token with the JWT-bearer grant and sends the Control
Center's own address as `resource` gets a token for the Control Center, which
this server rejects. It must leave `resource` out, or send this server's origin
where the Control Center is configured to accept it.

A token that passed these checks but that the Control Center then refused as
revoked is logged as `auth=rejected reason=upstream-revoked` when the server
answers with a 401. This is the line to expect after an MFA change on the
user's account. It carries `token="agent"` or `token="authorization_code"`,
which tells agents apart from connectors. `described=yes` means the Control
Center gave a reason, such as the organisation now requiring MFA. A refusal
that arrives after the response has started, for example while a build reports
progress, is returned as a tool error and logs no such line.

Lines reading `auth=unverifiable` are **not** rejections — the request was passed
through and the API decided it. Two reasons appear there:

- `jwks-unreachable` — the signing keys could not be fetched, the fetched
  document held no usable RS256 key, or the latest fetch failed and the token's
  key is not among those cached.
- `wrong-audience` — the token was minted for a different origin, and
  `MCP_CANONICAL_ORIGIN` is unset or does not parse. The audience was then
  compared with the caller's own `Host`, so a mismatch is logged and passed
  through rather than rejected. With the variable set, the same token is
  rejected and logged as `auth=rejected reason=wrong-audience`.

A sustained run of `jwks-unreachable` means validation has degraded to
pass-through and needs attention.
