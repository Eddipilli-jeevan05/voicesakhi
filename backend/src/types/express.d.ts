import { Worker, Village } from '@prisma/client';

export type AuthenticatedWorker = Worker & {
  village: Village;
};

declare global {
  namespace Express {
    interface Request {
      worker?: AuthenticatedWorker;
      authUser?: {
        id: string;
        email?: string;
        role?: string;
        [key: string]: unknown;
      };
      authVerificationMs?: number;
      dbLookupMs?: number;
    }
  }
}
