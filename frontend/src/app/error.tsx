'use client';

import { useEffect } from 'react';

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Application error:', error);
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center p-6 bg-canvas-ground">
      <div className="max-w-md w-full rounded-xl border border-canvas-border bg-canvas-card p-8 shadow-xs text-center space-y-4">
        <h2 className="text-lg font-medium text-earth-primary">Something went wrong</h2>
        <p className="text-sm text-earth-secondary">
          An unexpected error occurred while loading this view.
        </p>
        <button
          onClick={() => reset()}
          className="h-9 px-4 bg-forest-800 text-white text-sm font-medium rounded-md hover:bg-forest-900 active:scale-[0.98] transition-colors duration-120"
        >
          Try again
        </button>
      </div>
    </div>
  );
}
