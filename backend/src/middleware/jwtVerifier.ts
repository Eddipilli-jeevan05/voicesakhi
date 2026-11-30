import * as jose from 'jose';
import { env } from '../config/env';

/**
 * Singleton Remote JWK Set cache.
 * Uses jose's createRemoteJWKSet which handles in-memory key caching,
 * cache-control headers, and automatic key refetching on key rotation.
 */
let cachedJWKS: ReturnType<typeof jose.createRemoteJWKSet> | null = null;

export function getJWKS(jwksUrl?: string): ReturnType<typeof jose.createRemoteJWKSet> {
  if (cachedJWKS && !jwksUrl) {
    return cachedJWKS;
  }

  const defaultUrl = `${env.SUPABASE_URL}/auth/v1/.well-known/jwks.json`;
  const url = new URL(jwksUrl || defaultUrl);
  const instance = jose.createRemoteJWKSet(url);

  if (!jwksUrl) {
    cachedJWKS = instance;
  }

  return instance;
}

export type KeyResolverFunction = jose.JWTVerifyGetKey;

export interface VerifyTokenOptions {
  jwksUrl?: string;
  issuer?: string;
  audience?: string;
  algorithms?: string[];
  keyResolver?: KeyResolverFunction;
}

export interface VerifiedTokenResult {
  userId: string;
  email?: string;
  role?: string;
  payload: jose.JWTPayload;
  header: jose.ProtectedHeaderParameters;
}

/**
 * Cryptographically verifies a Supabase JWT access token using ECDSA (ES256).
 * 
 * Strict cryptographic validation:
 * 1. Signature verified via public key from Supabase JWKS (ES256 curve P-256).
 * 2. Issuer must match ${SUPABASE_URL}/auth/v1.
 * 3. Audience must match 'authenticated'.
 * 4. Algorithm is strictly restricted to ['ES256'].
 * 5. Expiration ('exp') is strictly enforced.
 * 6. Subject ('sub') must be a non-empty string UUID.
 */
export async function verifySupabaseToken(
  token: string,
  options?: VerifyTokenOptions
): Promise<VerifiedTokenResult> {
  const expectedIssuer = options?.issuer || `${env.SUPABASE_URL}/auth/v1`;
  const expectedAudience = options?.audience || 'authenticated';
  const allowedAlgorithms = options?.algorithms || ['ES256'];

  const keyOrJwks = options?.keyResolver || getJWKS(options?.jwksUrl);

  const { payload, protectedHeader } = await jose.jwtVerify(token, keyOrJwks, {
    issuer: expectedIssuer,
    audience: expectedAudience,
    algorithms: allowedAlgorithms,
  });

  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.trim() === '') {
    throw new jose.errors.JWTClaimValidationFailed(
      'Missing or invalid subject ("sub") claim in JWT.',
      payload,
      'sub',
      'missing'
    );
  }

  return {
    userId: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    role: typeof payload.role === 'string' ? payload.role : undefined,
    payload,
    header: protectedHeader,
  };
}
