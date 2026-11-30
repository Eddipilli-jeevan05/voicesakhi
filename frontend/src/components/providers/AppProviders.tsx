'use client';

import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { getQueryClient } from '@/lib/queryClient';
import { AuthProvider } from '@/context/AuthContext';
import { MotionProvider } from '@/lib/motion';

export const AppProviders: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const queryClient = getQueryClient();

  return (
    <QueryClientProvider client={queryClient}>
      <MotionProvider>
        <AuthProvider>{children}</AuthProvider>
      </MotionProvider>
    </QueryClientProvider>
  );
};
