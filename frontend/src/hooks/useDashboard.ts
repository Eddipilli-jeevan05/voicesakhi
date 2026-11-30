import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/services/apiClient';
import { queryKeys } from '@/lib/queryKeys';

export interface DashboardVisitItem {
  id: string;
  visitDate: string;
  summary: string;
  household: {
    householdCode: string | null;
  };
}

export interface DashboardStatsData {
  householdCount: number;
  followUpCount: number;
  recentVisits: DashboardVisitItem[];
}

export function useDashboardStats() {
  const { session } = useAuth();
  const token = session?.accessToken;

  return useQuery({
    queryKey: queryKeys.dashboard.stats(),
    queryFn: async ({ signal }) => {
      if (!token) {
        return { householdCount: 0, followUpCount: 0, recentVisits: [] };
      }

      const [hhRes, fuRes, visitsRes] = await Promise.all([
        apiRequest<{ status: string; data: { pagination: { total: number } } }>(
          '/households?limit=1',
          { method: 'GET', signal },
          token
        ).catch(() => ({ data: { pagination: { total: 0 } } })),
        apiRequest<{ status: string; data: { pagination: { total: number } } }>(
          '/follow-ups?status=pending&limit=1',
          { method: 'GET', signal },
          token
        ).catch(() => ({ data: { pagination: { total: 0 } } })),
        apiRequest<{ status: string; data: { visits: DashboardVisitItem[] } }>(
          '/visits?limit=3',
          { method: 'GET', signal },
          token
        ).catch(() => ({ data: { visits: [] } })),
      ]);

      return {
        householdCount: hhRes.data?.pagination?.total || 0,
        followUpCount: fuRes.data?.pagination?.total || 0,
        recentVisits: visitsRes.data?.visits || [],
      };
    },
    enabled: Boolean(token),
  });
}
