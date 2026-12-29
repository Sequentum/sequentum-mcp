/**
 * Signing key and token minting for the e2e suite.
 *
 * The fake Control Center publishes the public half as its JWKS, so the server under test
 * validates these tokens exactly as it validates real ones: RS256, a `kid` it finds in the
 * JWKS, an audience that matches MCP_CANONICAL_ORIGIN, and the claims it reads for scopes.
 */
import { createPrivateKey, generateKeyPairSync, randomUUID, sign, type JsonWebKey } from "node:crypto";
import { API_SCOPES, OFFLINE_ACCESS_SCOPE } from "../../src/utils/oauth-metadata.js";

export interface SigningKey {
  kid: string;
  privateKeyPem: string;
  publicJwk: JsonWebKey;
}

/** Every scope a user token can carry, so the default token can call every tool. */
export const ALL_SCOPES: readonly string[] = [...API_SCOPES, OFFLINE_ACCESS_SCOPE];

export function createSigningKey(): SigningKey {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  return {
    kid: `e2e-${randomUUID()}`,
    privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }) as string,
    publicJwk: publicKey.export({ format: "jwk" }),
  };
}

export interface MintOptions {
  aud: string;
  scopes?: readonly string[];
  tokenType?: string;
  clientId?: string;
  expiresInSec?: number;
}

const base64url = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString("base64url");

export function mintToken(key: SigningKey, opts: MintOptions): string {
  const header = { alg: "RS256", typ: "JWT", kid: key.kid };
  const tokenType = opts.tokenType ?? "authorization_code";
  const payload = {
    aud: opts.aud,
    exp: Math.floor(Date.now() / 1000) + (opts.expiresInSec ?? 3600),
    scope: (opts.scopes ?? ALL_SCOPES).join(" "),
    token_type: tokenType,
    // A server key belongs to a client, not a user.
    ...(tokenType === "client_credentials" ? {} : { userId: "1" }),
    clientId: opts.clientId ?? "e2e-client",
    // Unique per token, so revoking one token in a test never revokes another.
    jti: randomUUID(),
  };
  const signingInput = `${base64url(header)}.${base64url(payload)}`;
  const signature = sign("RSA-SHA256", Buffer.from(signingInput), createPrivateKey(key.privateKeyPem));
  return `${signingInput}.${signature.toString("base64url")}`;
}
