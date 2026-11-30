import { Request, Response, NextFunction } from 'express';
import * as jose from 'jose';
import { prisma } from '../config/db';
import { env } from '../config/env';
import { AuthenticatedWorker } from '../types/express';
import { verifySupabaseToken, KeyResolverFunction } from './jwtVerifier';

/**
 * Optional key resolver override for testing environments.
 */
let testKeyResolver: KeyResolverFunction | null = null;

export function setTestKeyResolver(resolver: KeyResolverFunction | null): void {
  testKeyResolver = resolver;
}

/**
 * Authentication and authorization middleware for VoiceSakhi.
 * 
 * Cryptographically verifies Supabase Auth Bearer tokens via asymmetric ECDSA (ES256).
 * Validates issuer, audience, algorithm, expiration, and subject claims.
 * Resolves the authenticated user ID (sub) to the worker record (workers.auth_user_id).
 * Strictly guarantees that req.worker is populated for all subsequent handlers.
 * 
 * Also preserves controlled test-only token bypass strictly in NODE_ENV === 'test'.
 */
export const authenticateWorker = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      status: 'error',
      message: 'Missing or invalid Authorization header. Expected "Bearer <token>".',
    });
    return;
  }

  const token = authHeader.substring(7).trim();

  if (!token) {
    res.status(401).json({
      status: 'error',
      message: 'Empty authorization token provided.',
    });
    return;
  }

  // 1. Controlled Test-Only Authentication (strictly disallowed in non-test environments)
  if (process.env.NODE_ENV === 'test' && token.startsWith('test-worker:')) {
    const workerId = token.split(':')[1];
    if (!workerId) {
      res.status(401).json({
        status: 'error',
        message: 'Invalid test authentication token.',
      });
      return;
    }

    try {
      const worker = await prisma.worker.findUnique({
        where: { id: workerId },
        include: { village: true },
      });

      if (!worker) {
        res.status(401).json({
          status: 'error',
          message: 'Worker specified in test token does not exist.',
        });
        return;
      }

      req.worker = worker as AuthenticatedWorker;
      req.authUser = { id: worker.authUserId || 'test-auth-user-id' };
      return next();
    } catch (err) {
      return next(err);
    }
  }

  // If a test token is used outside test environment, explicitly reject with 401
  if (token.startsWith('test-worker:')) {
    res.status(401).json({
      status: 'error',
      message: 'Test authentication tokens are strictly forbidden in this environment.',
    });
    return;
  }

  // 2. Cryptographic Supabase Auth Token Verification (ES256 via JWKS)
  if (!env.SUPABASE_URL) {
    res.status(503).json({
      status: 'error',
      message: 'Supabase authentication service is not configured (missing SUPABASE_URL).',
    });
    return;
  }

  const totalAuthStart = performance.now();
  let verifiedUserId: string;
  let verifiedEmail: string | undefined;
  let verifiedRole: string | undefined;

  try {
    const jwtStart = performance.now();
    const result = await verifySupabaseToken(token, {
      ...(testKeyResolver ? { keyResolver: testKeyResolver } : {}),
    });
    const jwtDuration = performance.now() - jwtStart;
    req.authVerificationMs = jwtDuration;

    verifiedUserId = result.userId;
    verifiedEmail = result.email;
    verifiedRole = result.role;
  } catch (err: any) {
    if (err instanceof jose.errors.JWTExpired) {
      res.status(401).json({
        status: 'error',
        message: 'Authentication token has expired.',
      });
      return;
    }

    if (
      err instanceof jose.errors.JWSSignatureVerificationFailed ||
      err instanceof jose.errors.JWTClaimValidationFailed ||
      err instanceof jose.errors.JOSEError
    ) {
      res.status(401).json({
        status: 'error',
        message: `Invalid authentication token: ${err.message}`,
      });
      return;
    }

    res.status(401).json({
      status: 'error',
      message: 'Invalid, expired, or revoked Supabase authentication token.',
    });
    return;
  }

  // 3. Resolve cryptographic subject (auth_user_id) to active worker profile via single-roundtrip JOIN
  try {
    const dbStart = performance.now();
    const rows = await prisma.$queryRaw<Array<{
      id: string;
      authUserId: string | null;
      villageId: string;
      fullName: string;
      phone: string | null;
      preferredLanguage: string;
      createdAt: Date;
      updatedAt: Date;
      village_id: string;
      village_phcId: string;
      village_name: string;
      village_createdAt: Date;
      village_updatedAt: Date;
    }>>`
      SELECT 
        w.id, w.auth_user_id as "authUserId", w.village_id as "villageId", 
        w.full_name as "fullName", w.phone, w.preferred_language as "preferredLanguage", 
        w.created_at as "createdAt", w.updated_at as "updatedAt",
        v.id as "village_id", v.phc_id as "village_phcId", v.name as "village_name", 
        v.created_at as "village_createdAt", v.updated_at as "village_updatedAt"
      FROM workers w
      JOIN villages v ON w.village_id = v.id
      WHERE w.auth_user_id = ${verifiedUserId}::uuid
      LIMIT 1;
    `;

    const row = rows[0];
    const worker = row
      ? {
          id: row.id,
          authUserId: row.authUserId,
          villageId: row.villageId,
          fullName: row.fullName,
          phone: row.phone,
          preferredLanguage: row.preferredLanguage,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
          village: {
            id: row.village_id,
            phcId: row.village_phcId,
            name: row.village_name,
            createdAt: row.village_createdAt,
            updatedAt: row.village_updatedAt,
          },
        }
      : null;

    const dbDuration = performance.now() - dbStart;
    req.dbLookupMs = dbDuration;

    const totalAuthDuration = performance.now() - totalAuthStart;

    if (env.NODE_ENV === 'development') {
      console.log(
        `[AUTH PERF] JWT verification: ${(req.authVerificationMs ?? 0).toFixed(2)}ms | DB lookup: ${dbDuration.toFixed(2)}ms | Total auth: ${totalAuthDuration.toFixed(2)}ms`
      );
    }

    if (!worker) {
      res.status(403).json({
        status: 'error',
        message: 'Authenticated user is not linked to any active ASHA worker profile.',
      });
      return;
    }

    req.worker = worker as AuthenticatedWorker;
    req.authUser = {
      id: verifiedUserId,
      email: verifiedEmail,
      role: verifiedRole,
    };
    return next();
  } catch (err) {
    console.error('Worker resolution database error:', err);
    res.status(500).json({
      status: 'error',
      message: 'Internal error resolving worker identity.',
    });
  }
};
