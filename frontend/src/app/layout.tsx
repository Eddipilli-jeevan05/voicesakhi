import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AppProviders } from '@/components/providers/AppProviders';

export const metadata: Metadata = {
  title: 'VoiceSakhi — Fieldwork Assistant for ASHA Workers',
  description: 'Voice-first fieldwork documentation and follow-up assistant for ASHA workers in Telugu and English.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="te-IN" className="h-full">
      <body className="h-full antialiased text-earth-primary bg-canvas-ground selection:bg-forest-100 selection:text-forest-900">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
