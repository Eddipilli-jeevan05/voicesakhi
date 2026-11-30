import { QueryClient, isServer } from '@tanstack/react-query';

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Data considered fresh for 60 seconds (prevents refetches during quick tab switching / drill-downs)
        staleTime: 60 * 1000,
        // Inactive cache retained in memory for 5 minutes
        gcTime: 5 * 60 * 1000,
        // Avoid aggressive background refetches on window focus for fieldwork stability
        refetchOnWindowFocus: false,
        retry: (failureCount, error: any) => {
          if (error?.statusCode === 401 || error?.statusCode === 403 || error?.statusCode === 404) {
            return false;
          }
          return failureCount < 2;
        },
      },
      mutations: {
        retry: false,
      },
    },
  });
}

let browserQueryClient: QueryClient | undefined = undefined;

/**
 * Returns the query client singleton on the browser, or creates a new client per request on the server.
 * Standard Next.js 15 App Router pattern.
 */
export function getQueryClient(): QueryClient {
  if (isServer) {
    return makeQueryClient();
  }
  if (!browserQueryClient) {
    browserQueryClient = makeQueryClient();
  }
  return browserQueryClient;
}
