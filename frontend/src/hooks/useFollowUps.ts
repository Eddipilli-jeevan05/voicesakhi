import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/services/apiClient';
import { queryKeys } from '@/lib/queryKeys';

export interface FollowUpRecord {
  id: string;
  title: string;
  description: string | null;
  dueDate: string | null;
  status: 'pending' | 'in_progress' | 'completed' | 'cancelled';
  household: {
    householdCode: string | null;
  };
}

export function useFollowUps(filterStatus: 'all' | 'pending' | 'completed' = 'all') {
  const { session } = useAuth();
  const token = session?.accessToken;

  return useQuery({
    queryKey: queryKeys.followUps.list(filterStatus),
    queryFn: async ({ signal }): Promise<FollowUpRecord[]> => {
      if (!token) return [];
      const query = filterStatus !== 'all' ? `?status=${filterStatus}` : '';
      const res = await apiRequest<{ status: string; data: { followUps: FollowUpRecord[] } }>(
        `/follow-ups${query}`,
        { method: 'GET', signal },
        token
      );
      return res.data?.followUps || [];
    },
    enabled: Boolean(token),
  });
}
