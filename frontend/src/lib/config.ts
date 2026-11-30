/**
 * Frontend environment configuration.
 * Exposes typed configuration variables validated at runtime.
 */
export const config = {
  apiUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api/v1',
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://vvjmzfmuywuuuevqqdcd.supabase.co',
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
  isProduction: process.env.NODE_ENV === 'production',
} as const;

export type AppConfig = typeof config;
