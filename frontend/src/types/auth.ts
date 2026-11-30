export interface User {
  id: string;
  email?: string;
}

export interface Session {
  accessToken: string;
  refreshToken?: string;
  user: User;
  expiresAt?: number;
}

export interface VillageInfo {
  id: string;
  name: string;
  phc: {
    id: string;
    name: string;
    code: string | null;
  };
}

export interface WorkerProfile {
  id: string;
  authUserId: string | null;
  fullName: string;
  phone: string | null;
  preferredLanguage: string;
  createdAt: string;
  village: VillageInfo;
}

export interface AuthState {
  session: Session | null;
  user: User | null;
  worker: WorkerProfile | null;
  isLoading: boolean;
  error: string | null;
}
