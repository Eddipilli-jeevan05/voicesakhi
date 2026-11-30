import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/services/apiClient';
import { queryKeys } from '@/lib/queryKeys';

export interface BeneficiarySummary {
  id: string;
  fullName: string;
  dateOfBirth?: string | null;
  gender?: string | null;
}

export interface VisitRecord {
  id: string;
  workerId: string;
  householdId: string;
  household: {
    id: string;
    householdCode: string | null;
    address: string | null;
  };
  visitDate: string;
  language: 'te' | 'en' | 'te-en';
  summary: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  beneficiaries: BeneficiarySummary[];
}

export interface CreateVisitPayload {
  householdId: string;
  visitDate: string;
  language: 'te' | 'en' | 'te-en';
  summary: string;
  notes?: string | null;
  beneficiaryIds?: string[];
}

export function useVisits(limit?: number) {
  const { session } = useAuth();
  const token = session?.accessToken;

  return useQuery({
    queryKey: queryKeys.visits.list(limit),
    queryFn: async ({ signal }): Promise<VisitRecord[]> => {
      if (!token) return [];
      const query = limit ? `?limit=${limit}` : '';
      const res = await apiRequest<{ status: string; data: { visits: VisitRecord[] } }>(
        `/visits${query}`,
        { method: 'GET', signal },
        token
      );
      return res.data?.visits || [];
    },
    enabled: Boolean(token),
  });
}

export function useCreateVisit() {
  const { session } = useAuth();
  const token = session?.accessToken;
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: CreateVisitPayload): Promise<VisitRecord> => {
      if (!token) throw new Error('Authentication required.');
      const res = await apiRequest<{ status: string; data: VisitRecord }>(
        '/visits',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
        token
      );
      return res.data;
    },
    onSuccess: (newVisit) => {
      // Targeted invalidation: update visit lists, household detail, and dashboard stats
      queryClient.invalidateQueries({ queryKey: queryKeys.visits.lists() });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.stats() });
      if (newVisit.householdId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.households.detail(newVisit.householdId) });
      }
    },
  });
}
