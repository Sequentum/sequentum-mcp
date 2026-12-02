import { beforeAll, describe, expect, inject, it } from "vitest";
import { ERAS, fakeCc, jsonRpcBody, proxyLog, rawMcpPost, token } from "./helpers.js";

beforeAll(async () => {
  await fakeCc.reset();
  await proxyLog.reset();
});

const listAgents = { jsonrpc: "2.0" as const, id: 1, method: "tools/call", params: { name: "list_agents", arguments: {} } };

/** The Control Center's wording when an agent's user must now use MFA (invented copy, same shape). */
const MFA_DESCRIPTION =
  "Multi-factor authentication is now required for the user this agent acts for. Register again and have them approve it.";

/** Token types whose Control Center refusal becomes an HTTP 401: user (connector) and auth.md agent tokens. */
const REFUSABLE = ["authorization_code", "agent"] as const;

describe.each(ERAS)("upstream revocation on %s", (era) => {
  // The 2025 era answers with text/event-stream, so these also exercise the server's hold on
  // the stream (response-hold.ts) and the proxy passing that stream through.
  describe.each(REFUSABLE)("%s token", (tokenType) => {
    it("turns a Control Center 401 on a read tool into an HTTP 401 challenge", async () => {
      const revoked = token({ tokenType });
      await fakeCc.revoke(revoked);

      const res = await rawMcpPost(listAgents, { era, token: revoked });

      expect(res.status).toBe(401);
      const challenge = res.headers.get("www-authenticate") ?? "";
      expect(challenge).toContain(`resource_metadata="${inject("audience")}/.well-known/oauth-protected-resource"`);
      expect(challenge).not.toContain("error_description=");
      const calls = await fakeCc.calls();
      expect(calls.some((call) => call.token === revoked)).toBe(true);
    });

    it("relays the Control Center's error_description in the header and the body", async () => {
      const revoked = token({ tokenType });
      await fakeCc.revoke(revoked, MFA_DESCRIPTION);

      const res = await rawMcpPost(listAgents, { era, token: revoked });

      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toContain(`error_description="${MFA_DESCRIPTION}"`);
      const body = (await res.json()) as { error?: { data?: { error_description?: string } } };
      expect(body.error?.data?.error_description).toBe(MFA_DESCRIPTION);
    });
  });

  it("keeps the tool result for a refused client_credentials token", async () => {
    const revoked = token({ tokenType: "client_credentials" });
    await fakeCc.revoke(revoked);

    const res = await rawMcpPost(listAgents, { era, token: revoked });

    expect(res.status).toBe(200);
    const { result } = await jsonRpcBody(res);
    expect(result?.isError).toBe(true);
    const text = (result?.content as Array<{ type: string; text?: string }>)?.find((b) => b.type === "text")?.text;
    expect(text?.startsWith("Authentication Failed:")).toBe(true);
  });

  it("answers 200 to the same call with a token that is not revoked", async () => {
    const res = await rawMcpPost(listAgents, { era, token: token() });
    expect(res.status).toBe(200);
  });
});
