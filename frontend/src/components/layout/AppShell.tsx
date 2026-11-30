'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '@/context/AuthContext';
import {
  transitions,
  drawerBackdropVariants,
  drawerContentVariants,
} from '@/lib/motion';
import {
  HomeIcon,
  UsersIcon,
  FileTextIcon,
  CalendarClockIcon,
  LogOutIcon,
  MapPinIcon,
  MenuIcon,
  XIcon,
} from '@/components/ui/icons';

/* Signature: Waveform Mark */
function WaveformMark({ className = '' }: { className?: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <rect x="2" y="7" width="2.5" height="6" rx="1.25" fill="currentColor" opacity="0.5" />
      <rect x="6.5" y="4" width="2.5" height="12" rx="1.25" fill="currentColor" />
      <rect x="11" y="6" width="2.5" height="8" rx="1.25" fill="currentColor" opacity="0.7" />
      <rect x="15.5" y="8" width="2.5" height="4" rx="1.25" fill="currentColor" opacity="0.4" />
    </svg>
  );
}

const NAV_ITEMS = [
  { name: 'Home', href: '/dashboard', icon: HomeIcon },
  { name: 'Households', href: '/households', icon: UsersIcon },
  { name: 'Visits', href: '/visits', icon: FileTextIcon },
  { name: 'Follow-ups', href: '/follow-ups', icon: CalendarClockIcon },
];

interface AppShellProps {
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const pathname = usePathname();
  const { worker, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  const villageName = worker?.village?.name || 'Thungathurthy';
  const workerName = worker?.fullName || 'K. Lakshmi Devi';

  return (
    <div className="min-h-screen bg-canvas-ground flex flex-col md:flex-row">
      {/* ─── Mobile Top Bar ─── */}
      <header className="md:hidden flex items-center justify-between px-4 h-14 bg-canvas-card border-b border-canvas-border sticky top-0 z-30">
        <Link href="/dashboard" className="flex items-center gap-2 text-forest-800">
          <WaveformMark className="w-4 h-4" />
          <span className="text-sm font-medium text-earth-primary tracking-tight">
            VoiceSakhi
          </span>
        </Link>

        <motion.button
          whileTap={{ scale: 0.92 }}
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="p-2 -mr-1 text-earth-secondary hover:text-earth-primary rounded-md transition-colors duration-120"
          aria-label="Toggle navigation"
        >
          {mobileMenuOpen ? <XIcon size={20} /> : <MenuIcon size={20} />}
        </motion.button>
      </header>

      {/* ─── Mobile Drawer with AnimatePresence ─── */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <>
            <motion.div
              variants={drawerBackdropVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="md:hidden fixed inset-0 z-40 bg-earth-primary/20 backdrop-blur-xs"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <motion.div
              variants={drawerContentVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="md:hidden fixed inset-x-0 top-14 z-50 bg-canvas-card border-b border-canvas-border shadow-md p-4 space-y-4"
            >
              {/* Worker info */}
              <div className="flex items-center gap-3 pb-3 border-b border-canvas-border">
                <div className="w-8 h-8 rounded-full bg-forest-50 flex items-center justify-center text-forest-800 text-xs font-medium shrink-0">
                  {workerName.charAt(0)}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-earth-primary truncate">{workerName}</p>
                  <div className="flex items-center gap-1 text-xs text-earth-muted">
                    <MapPinIcon size={11} className="text-forest-700 shrink-0" />
                    <span className="truncate">{villageName}</span>
                  </div>
                </div>
              </div>

              {/* Nav items */}
              <nav className="space-y-1">
                {NAV_ITEMS.map((item) => {
                  const isActive = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href));
                  const IconComponent = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex items-center gap-3 px-3 h-11 rounded-md text-sm font-medium transition-colors duration-120 ${
                        isActive
                          ? 'bg-canvas-raised text-forest-800'
                          : 'text-earth-secondary hover:text-earth-primary hover:bg-canvas-raised/50'
                      }`}
                    >
                      <IconComponent size={18} className={isActive ? 'text-forest-800' : 'text-earth-muted'} />
                      <span>{item.name}</span>
                    </Link>
                  );
                })}
              </nav>

              {/* Sign out */}
              <div className="pt-3 border-t border-canvas-border">
                <motion.button
                  whileTap={{ scale: 0.98 }}
                  onClick={() => {
                    setMobileMenuOpen(false);
                    logout();
                  }}
                  className="w-full flex items-center gap-3 px-3 h-11 text-sm text-negative hover:bg-[#fef2f2] rounded-md transition-colors duration-120"
                >
                  <LogOutIcon size={18} />
                  <span>Sign out</span>
                </motion.button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* ─── Desktop Sidebar (240px, quiet chrome) ─── */}
      <aside className="hidden md:flex flex-col w-60 bg-canvas-card border-r border-canvas-border shrink-0 min-h-screen">
        {/* Brand + village */}
        <div className="p-5 pb-4">
          <Link href="/dashboard" className="flex items-center gap-2 text-forest-800 group">
            <WaveformMark className="transition-transform group-hover:scale-105" />
            <span className="text-base font-medium text-earth-primary tracking-tight">
              VoiceSakhi
            </span>
          </Link>
          <div className="mt-3 flex items-center gap-1.5 text-xs text-earth-muted">
            <MapPinIcon size={12} className="text-forest-700 shrink-0" />
            <span className="truncate">{villageName}</span>
          </div>
        </div>

        {/* Navigation with LayoutId Indicator */}
        <nav className="flex-1 px-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const isActive = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href));
            const IconComponent = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="relative flex items-center gap-3 px-3 h-9 rounded-md text-sm transition-colors duration-120 group"
              >
                {isActive && (
                  <motion.div
                    layoutId="desktopActiveNavIndicator"
                    className="absolute inset-0 bg-canvas-raised rounded-md border border-canvas-border/50"
                    transition={transitions.springSnappy}
                  />
                )}
                <span className="relative z-10 flex items-center gap-3">
                  <IconComponent
                    size={16}
                    className={isActive ? 'text-forest-800' : 'text-earth-muted group-hover:text-earth-primary transition-colors'}
                  />
                  <span
                    className={
                      isActive
                        ? 'text-forest-800 font-medium'
                        : 'text-earth-secondary group-hover:text-earth-primary transition-colors'
                    }
                  >
                    {item.name}
                  </span>
                </span>
              </Link>
            );
          })}
        </nav>

        {/* Footer — worker identity + sign out */}
        <div className="p-3 border-t border-canvas-border flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-full bg-forest-50 flex items-center justify-center text-forest-800 text-xs font-medium shrink-0">
              {workerName.charAt(0)}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-earth-primary truncate">{workerName}</p>
              <p className="text-xs text-earth-muted truncate">ASHA Worker</p>
            </div>
          </div>
          <motion.button
            whileTap={{ scale: 0.92 }}
            onClick={() => logout()}
            title="Sign out"
            className="p-1.5 text-earth-muted hover:text-negative hover:bg-[#fef2f2] rounded transition-colors duration-120"
            aria-label="Sign out"
          >
            <LogOutIcon size={16} />
          </motion.button>
        </div>
      </aside>

      {/* ─── Main Content with Entrance Animation ─── */}
      <motion.main
        key={pathname}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: transitions.durationFast, ease: transitions.easeDecelerate }}
        className="flex-1 min-w-0 flex flex-col"
      >
        {children}
      </motion.main>
    </div>
  );
};
