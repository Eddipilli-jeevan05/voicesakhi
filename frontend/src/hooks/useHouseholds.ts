import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/services/apiClient';
import { queryKeys } from '@/lib/queryKeys';

export interface BeneficiaryRecord {
  id: string;
  householdId?: string;
  fullName: string;
  dateOfBirth?: string | null;
  gender?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface HouseholdRecord {
  id: string;
  householdCode: string | null;
  address: string | null;
  createdAt: string;
  beneficiaries: BeneficiaryRecord[];
  _count: {
    beneficiaries: number;
    visits?: number;
    followUps?: number;
  };
}

export interface CreateHouseholdPayload {
  householdCode?: string;
  address?: string;
}

export interface UpdateHouseholdPayload {
  householdCode?: string;
  address?: string;
}

export interface CreateBeneficiaryPayload {
  fullName: string;
  gender?: 'Female' | 'Male' | 'Other' | '';
  dateOfBirth?: string;
}

export function useHouseholds(search?: string) {
  const { session } = useAuth();
  const token = session?.accessToken;
  const cleanSearch = search?.trim() || '';

  return useQuery({
    queryKey: queryKeys.households.list(cleanSearch),
    queryFn: async ({ signal }): Promise<HouseholdRecord[]> => {
      if (!token) return [];
      const query = cleanSearch ? `?search=${encodeURIComponent(cleanSearch)}` : '';
      const res = await apiRequest<{ status: string; data: { households: HouseholdRecord[] } }>(
        `/households${query}`,
        { method: 'GET', signal },
        token
      );
      return res.data?.households || [];
    },
    enabled: Boolean(token),
  });
}

export function useHouseholdDetail(id: string | null) {
  const { session } = useAuth();
  const token = session?.accessToken;

  return useQuery({
    queryKey: queryKeys.households.detail(id || ''),
    queryFn: async ({ signal }): Promise<HouseholdRecord> => {
      if (!token || !id) throw new Error('Missing ID or token');
      const res = await apiRequest<{ status: string; data: HouseholdRecord }>(
        `/households/${id}`,
        { method: 'GET', signal },
        token
      );
      return res.data;
    },
    enabled: Boolean(token && id),
  });
}

export function useHouseholdBeneficiaries(householdId: string | null) {
  const { session } = useAuth();
  const token = session?.accessToken;

  return useQuery({
    queryKey: queryKeys.households.beneficiaries(householdId || ''),
    queryFn: async ({ signal }): Promise<BeneficiaryRecord[]> => {
      if (!token || !householdId) return [];
      const res = await apiRequest<{ status: string; data: BeneficiaryRecord[] }>(
        `/households/${householdId}/beneficiaries`,
        { method: 'GET', signal },
        token
      );
      return res.data || [];
    },
    enabled: Boolean(token && householdId),
  });
}

export function useCreateHousehold() {
  const { session } = useAuth();
  const token = session?.accessToken;
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: CreateHouseholdPayload): Promise<HouseholdRecord> => {
      if (!token) throw new Error('Authentication required.');
      const res = await apiRequest<{ status: string; data: { household: HouseholdRecord } }>(
        '/households',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
        token
      );
      return res.data.household;
    },
    onSuccess: (newHousehold) => {
      // Invalidate household lists and dashboard stats
      queryClient.invalidateQueries({ queryKey: queryKeys.households.lists() });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.stats() });
      if (newHousehold?.id) {
        queryClient.setQueryData(queryKeys.households.detail(newHousehold.id), newHousehold);
      }
    },
  });
}

export function useUpdateHousehold(id: string) {
  const { session } = useAuth();
  const token = session?.accessToken;
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: UpdateHouseholdPayload): Promise<HouseholdRecord> => {
      if (!token) throw new Error('Authentication required.');
      const res = await apiRequest<{ status: string; data: { household: HouseholdRecord } }>(
        `/households/${id}`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        },
        token
      );
      return res.data.household;
    },
    onSuccess: (updated) => {
      // Update the detail cache directly and invalidate lists
      queryClient.setQueryData(queryKeys.households.detail(id), updated);
      queryClient.invalidateQueries({ queryKey: queryKeys.households.lists() });
    },
  });
}

export function useCreateBeneficiary(householdId: string) {
  const { session } = useAuth();
  const token = session?.accessToken;
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: CreateBeneficiaryPayload): Promise<BeneficiaryRecord> => {
      if (!token) throw new Error('Authentication required.');
      const res = await apiRequest<{ status: string; data: { beneficiary: BeneficiaryRecord } }>(
        `/households/${householdId}/beneficiaries`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
        token
      );
      return res.data.beneficiary;
    },
    onSuccess: () => {
      // Invalidate household detail so beneficiaries list updates immediately
      queryClient.invalidateQueries({ queryKey: queryKeys.households.detail(householdId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.households.lists() });
    },
  });
}
