/**
 * Centralized, type-safe query key factory for VoiceSakhi TanStack Query state.
 * Ensures consistent cache scoping, targeted invalidation, and deduplication.
 */
export const queryKeys = {
  worker: {
    all: ['worker'] as const,
    me: () => ['worker', 'me'] as const,
  },
  households: {
    all: ['households'] as const,
    lists: () => ['households', 'list'] as const,
    list: (search?: string) => ['households', 'list', search?.trim() || ''] as const,
    details: () => ['households', 'detail'] as const,
    detail: (id: string) => ['households', 'detail', id] as const,
    beneficiaries: (householdId: string) => ['households', 'beneficiaries', householdId] as const,
  },
  visits: {
    all: ['visits'] as const,
    lists: () => ['visits', 'list'] as const,
    list: (limit?: number) => ['visits', 'list', limit ? String(limit) : 'all'] as const,
    detail: (id: string) => ['visits', 'detail', id] as const,
  },
  followUps: {
    all: ['follow-ups'] as const,
    lists: () => ['follow-ups', 'list'] as const,
    list: (status?: string) => ['follow-ups', 'list', status || 'all'] as const,
  },
  dashboard: {
    all: ['dashboard'] as const,
    stats: () => ['dashboard', 'stats'] as const,
  },
};
