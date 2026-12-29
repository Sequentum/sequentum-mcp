# Troubleshooting Guide

This guide covers common issues and their solutions when using the Sequentum MCP server. The supported setup is the remote server at `https://mcp.sequentum.com/mcp` using OAuth authentication. The local `npx` setup (stdio with `SEQUENTUM_API_KEY`) was removed in 3.0.1; see [Local stdio mode (removed)](../README.md#local-stdio-mode-removed).

## Table of Contents

- [Remote Connection Issues (OAuth)](#remote-connection-issues-oauth)
- [Authentication Errors](#authentication-errors)
- [API Errors](#api-errors)
- [Agent Execution Issues](#agent-execution-issues)
- [MCP Client Issues](#mcp-client-issues)
- [Getting Help](#getting-help)

---

## Remote Connection Issues (OAuth)

These issues apply when connecting to the hosted Sequentum MCP server at `https://mcp.sequentum.com/mcp`.

### OAuth login not opening

**Cause:** Your MCP client may not support OAuth authentication or Streamable HTTP transport.

**Solutions:**

1. **Ensure your client supports OAuth** -- Cursor 1.0+, Claude Desktop, Claude Code, and VS Code with Copilot all support OAuth natively
2. **Restart the MCP client** after adding the server configuration
3. **Check for browser pop-up blockers** that may prevent the OAuth window from opening
4. **Try a different browser** as your default if the OAuth page fails to load

---

### OAuth authentication failed or token expired

Access tokens last one hour. Your client does not refresh on a timer -- the
server prompts the renewal by returning a 401 on your next request once the
token expires, and your client redeems its refresh token right then, so you
should not notice anything beyond a brief pause.

A 401 that persists across retries therefore means something other than expiry:

- the connector was revoked from your Sequentum account,
- your user or organisation access changed,
- your token was issued for a different address of this server, for example
  one you connected through before the server started checking it, or
- a multi-factor authentication (MFA) change on your account, which ends existing
  sign-ins:
  - you set up MFA, or an administrator reset your MFA,
  - you turned MFA off in your account settings,
  - your organisation started requiring MFA, or
  - a remembered device was removed or revoked.

When the Sequentum sign-in behind a connection is revoked (for example after a
security change on your account), the server answers the next request that
reaches your Sequentum account with a 401 and a sign-in challenge, and a
compliant client asks you to sign in again. A request still answered as an
error, such as one that had already started reporting progress, needs no action:
the next one prompts you. You only need to reconnect by hand if your client does
not prompt you.

After an MFA change, complete the MFA prompt when you sign in again. If your
organisation now requires MFA, your client may show "Multi-factor authentication
is now required for this account. Sign in again to reconnect."

Reconnect from **Settings → Connectors** to resolve any of the causes above. If the 401
persists after reconnecting, check that the connector's URL is
`https://mcp.sequentum.com/mcp`: a token issued through any other address is
rejected, so re-add the connector with that URL. If the URL is already right,
your client is reusing its stored tokens: remove the connector and add it again.

**Diagnosing a report as an operator.** The server logs one line per rejected
token, up to a limit for each IP address:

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

These lines are capped for each IP address: `MCP_RATE_LIMIT_MAX` lines (default
100) per `MCP_RATE_LIMIT_WINDOW_MS` (default one minute), except `upstream-revoked`,
which is never capped. After the last one the server logs
`[MCP] auth=suppressed reason=log-cap first=<outcome>:<reason>`, naming only the
first line it left out, and then nothing more for that address until the next
window. Users of a hosted client share its addresses, so while a cap is in effect
a missing `auth=rejected` line does not mean the token was accepted.

---

### Connection refused to mcp.sequentum.com

**Error:**
```
Error: ECONNREFUSED or ETIMEDOUT connecting to mcp.sequentum.com
```

**Cause:** Unable to reach the hosted Sequentum MCP server.

**Solutions:**

1. **Check your internet connection**
2. **Verify the MCP server URL** is correct: `https://mcp.sequentum.com/mcp`
3. **Test the health endpoint** -- visit `https://mcp.sequentum.com/health` in your browser. A healthy server returns JSON with `"status": "ok"`. If this fails, the server may be temporarily unavailable.
4. **Check firewall/proxy settings** that might be blocking outbound HTTPS connections

---

## Authentication Errors

### API Error 401: Unauthorized

**Error:**
```
Error: API Error 401: Unauthorized
```

The causes and fixes are the same as for [OAuth authentication failed or token expired](#oauth-authentication-failed-or-token-expired) above.

An auth.md agent registered with Sequentum gets the same HTTP 401 when the Control Center refuses its token, unless the request already changed something (or the response had already started), in which case it gets a tool error and sees the 401 on its next call. The causes: the organisation now requires MFA and the agent was not approved from an MFA-verified session; the user's security changed (MFA turned on, password changed, signed out everywhere); or the registration was revoked. The agent should follow auth.md: retry the token exchange once, and register again if that fails. For the MFA case, the 401 carries "Multi-factor authentication is now required for the user this agent acts for. Register again and have them approve it."

---

### API Error 403: Forbidden

**Error:**
```
Error: API Error 403: Forbidden
```

**Cause:** Your account doesn't have permission to perform the requested action.

**Solutions:**

1. **Check your account permissions** in the Sequentum Control Center
2. **Verify you have access** to the specific agent, space, or resource
3. **Contact your organization admin** to request additional permissions

---

## API Errors

### API Error 404: Not Found

**Error:**
```
Error: API Error 404: Not Found
```

**Cause:** The requested resource (agent, run, file, etc.) doesn't exist or you don't have access.

**Solutions:**

1. **Verify the ID is correct** -- use `list_agents` to find valid agent IDs
2. **Check if the resource was deleted**
3. **Verify you have access** to the resource in the Control Center

---

### API Error 429: Too Many Requests

**Error:** usually one of

```
Rate Limited: The Sequentum API rate limit has been reached. Try again in 30 seconds.
```

```json
{"jsonrpc":"2.0","error":{"code":-32010,"message":"Too many requests. Please slow down."},"id":null}
```

The second is the body of an HTTP `429` from the MCP server; clients show it in their own words.
The Sequentum API limit can also show up as:

- `Failed to read resource sequentum://...: Rate limit exceeded. Please try again later.` when
  reading an MCP resource;
- a build status card saying "Could not read the build status during this check", from
  `start_agent_build` or `get_agent_build_status`. The build keeps running: check it again with
  `get_agent_build_status` and its `sessionId` rather than starting it again;
- with MCP Tasks, `tasks/get` answering "Build status is temporarily unavailable; keep polling.",
  and `tasks/cancel` failing with "Could not cancel the build";
- a tool timeout, on clients that end tool calls after about a minute (see the retries below).

**Cause:** One of two rate limits was hit, each 100 requests per 60-second window:

- **Sequentum API** (`Rate Limited`): counted per credential. Through MCP, the credential is your
  client's OAuth access token, so each connected client has its own budget, separate from REST
  API calls made with an API key, even on the same account. Sessions, conversations or workers
  that share one connection share its budget.
- **MCP server** (`-32010`): counted for each user and client together. Your sessions on one
  client, such as Claude.ai or ChatGPT, share a budget; other users of that client have their own.
  While the server cannot fetch the keys that verify tokens, it counts by IP address instead, so
  everyone behind one address shares a budget.
  Every MCP request whose token is accepted counts, not only tool calls. It answers with HTTP
  `429` and a `Retry-After` header.

Each tool call, `sequentum://` resource read and `tasks/cancel` is one API request, except:

- `get_agent_build_status` and `start_agent_build` add a screenshot read when they return new
  sample rows or a finished build.
- `get_agent_build_status` with `waitSeconds` checks the build while it waits: up to about 15
  requests.
- `start_agent_build`, when it waits for the build (the default), makes 1 request to start it
  plus up to about 13 status checks. With `waitForCompletion` set to `false` it makes only the 1
  request. When your client uses MCP Tasks and the server offers them, it does not wait either,
  and each `tasks/get` poll is one request. The server asks clients to poll every 5 seconds:
  about 12 requests a minute for each running build, more if the client polls faster.
- Reads, updates and deletes, resource reads included, are retried up to 3 times when the API
  answers `429`, `502`, `503` or `504`, or times out, and each retry is another request: up to 4
  per call. After a `429`, each retry first waits as long as the API asks, up to 30 seconds, and
  each attempt times out after 30 seconds, so a call can take up to about two minutes to fail.
  Renames, and tools that start, stop, kill, create, enable, disable, restore, move or run
  something, send their request once.
- Reading a `skill://` resource makes no API request.

**Solutions:**

1. **Wait and try again**: wait the seconds the `Rate Limited` message or the MCP server's
   `Retry-After` gives, or a minute when neither gives one, except for the concurrent-session
   limit below. An update or delete that ended in `Rate Limited` or timed out on your client may
   already have been applied, or may still apply late (see the retries above), so wait a few
   minutes after you sent it, then check before changing or repeating it. A start of a run or
   build that timed out on your client may also have gone through, so check before starting it
   again
2. **Reduce request frequency** if running automated scripts
3. **Give each worker its own connection** (its own OAuth sign-in) to get separate API budgets;
   workers signed in as the same user on the same client still share the MCP server limit.
   Signing in, token refreshes and client registrations are rate-limited too, so set connections
   up ahead of time and start workers a few at a time rather than all at once
4. **Use larger pages**: raise `recordsPerPage` (`list_agents` takes up to 100, default 50) so a
   list takes fewer requests

One `Rate Limited` error is not about requests, and waiting a minute does not clear it: when
`start_agent_build` says "Please wait a moment before retrying." and gives no time, your
organization has reached its limit on concurrent sessions, which counts every Agent Builder and
Agent Editor session in the organization, not only yours. Adding connections does not help
either. Wait for a session to finish, stop a build you no longer need with `stop_agent_build`,
or ask your administrator to raise the limit.

---

### API Error 500: Internal Server Error

**Error:**
```
Error: API Error 500: Internal Server Error
```

**Cause:** An error occurred on the Sequentum server.

**Solutions:**

1. **Wait and retry** -- the issue may be temporary
2. **Check Sequentum status** for any ongoing incidents
3. **Try a simpler request** to isolate the issue
4. **Contact Sequentum support** if the issue persists

---

## Agent Execution Issues

### Agent fails to start

**Error:**
```
Error: Failed to start agent
```

**Possible Causes:**

1. **No available execution slots** -- too many agents running
2. **Agent is disabled** or archived
3. **Invalid input parameters**

**Solutions:**

1. **Check running agents** with `get_runs_summary` to see current activity
2. **Verify agent status** with `get_agent`
3. **Validate input parameters** match what the agent expects

---

### Run stuck in "Starting" or "Queuing"

**Cause:** Agent is waiting for resources or execution slot.

**Solutions:**

1. **Wait** -- high-traffic periods may cause delays
2. **Check credits balance** with `get_credits_balance`
3. **Stop other running agents** if you've hit your concurrency limit

---

### Agent completes but no files generated

**Cause:** Agent didn't extract any data, or export is misconfigured.

**Solutions:**

1. **Check run details** with `get_run_status` for `recordsExtracted` count
2. **Review agent configuration** in the Control Center
3. **Check for errors** with `get_run_diagnostics`

---

### Synchronous run times out

**Error:**
```
Error: Timeout waiting for agent to complete
```

**Cause:** Agent took longer than the specified timeout (default: 60 seconds).

**Solutions:**

1. **Increase the timeout** value (up to 3600 seconds max)
2. **Use async mode** instead and poll with `get_run_status`
3. **Optimize the agent** to run faster

Example with increased timeout:
```
Run agent 123 synchronously with a 5 minute timeout
```

---

## MCP Client Issues

### Tools not appearing in MCP client

**Cause:** Server failed to connect or configuration is incorrect.

**Solutions:**

1. **Verify the server URL** is `https://mcp.sequentum.com/mcp`
2. **Check that OAuth authentication completed** -- you should have been prompted to log in
3. **Restart the MCP client** after adding or changing the server configuration
4. **Check the MCP client logs** for error messages

---

### "Tool not found" error

**Error:**
```
Tool tool_name not found
```

**Cause:** You're trying to call a tool that doesn't exist.

**Solution:** Check the [Tool Reference](./tool-reference.md) for the correct tool names.

---

## Getting Help

If you're still experiencing issues:

1. **Test the health endpoint** -- visit `https://mcp.sequentum.com/health` to verify the remote server is up
2. **Check the logs** -- check your MCP client's logs for the failing request
3. **Review the documentation:**
   - [Tool Reference](./tool-reference.md)
   - [Sequentum API Documentation](https://dashboard.sequentum.com/api-docs/index.html)
4. **Contact Sequentum Support:**
   - [Sequentum Dashboard](https://dashboard.sequentum.com) -- use the Help button
   - Email: support@sequentum.com

### Reporting Bugs

When reporting issues, please include:

1. **Error message** (full text)
2. **Server URL** you connected to (normally `https://mcp.sequentum.com/mcp`)
3. **MCP client** you're using (Cursor, Claude Desktop, VS Code, etc.)
4. **Operating system** and version
5. **Steps to reproduce** the issue
