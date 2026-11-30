'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '@/context/AuthContext';
import { useDashboardStats } from '@/hooks/useDashboard';
import { VoiceConsole } from '@/components/voice/VoiceConsole';
import {
  fadeInUp,
  staggerContainer,
  listItemVariants,
  transitions,
} from '@/lib/motion';
import {
  MicIcon,
  UsersIcon,
  CalendarClockIcon,
  ArrowRightIcon,
  FileTextIcon,
} from '@/components/ui/icons';

export default function DashboardPage() {
  const { worker } = useAuth();
  const { data, isLoading } = useDashboardStats();

  const householdCount = data?.householdCount ?? 0;
  const followUpCount = data?.followUpCount ?? 0;
  const recentVisits = data?.recentVisits ?? [];

  return (
    <div className="p-5 sm:p-8 max-w-3xl mx-auto w-full space-y-8">
      {/* ─── A. Voice Interaction — the visual centerpiece with Sarvam Saaras v4 STT ─── */}
      <VoiceConsole />

      {/* ─── B. Quick shortcuts with Stagger & Gestures ─── */}
      <motion.section
        variants={staggerContainer(0.08, 0.05)}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-1 sm:grid-cols-2 gap-4"
      >
        <motion.div
          variants={listItemVariants}
          whileHover={{ y: -2 }}
          whileTap={{ scale: 0.98 }}
          transition={transitions.springSnappy}
        >
          <Link
            href="/households"
            className="group flex items-center justify-between p-4 bg-canvas-card border border-canvas-border rounded-lg hover:border-forest-600 hover:shadow-xs transition-colors duration-120 h-full"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-forest-50 flex items-center justify-center text-forest-800 shrink-0 group-hover:scale-105 transition-transform duration-120">
                <UsersIcon size={18} />
              </div>
              <div>
                <span className="text-sm font-medium text-earth-primary group-hover:text-forest-900 transition-colors">
                  Households
                </span>
                <p className="text-xs text-earth-muted mt-0.5 tabular-nums">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={isLoading ? 'loading' : `count-${householdCount}`}
                      initial={{ opacity: 0, y: 1 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -1 }}
                      transition={{ duration: 0.18, ease: 'easeOut' }}
                      className="inline-block"
                    >
                      {isLoading ? '—' : `${householdCount} registered`}
                    </motion.span>
                  </AnimatePresence>
                </p>
              </div>
            </div>
            <ArrowRightIcon
              size={16}
              className="text-earth-muted group-hover:text-forest-800 group-hover:translate-x-0.5 transition-all duration-120"
            />
          </Link>
        </motion.div>

        <motion.div
          variants={listItemVariants}
          whileHover={{ y: -2 }}
          whileTap={{ scale: 0.98 }}
          transition={transitions.springSnappy}
        >
          <Link
            href="/follow-ups"
            className="group flex items-center justify-between p-4 bg-canvas-card border border-canvas-border rounded-lg hover:border-forest-600 hover:shadow-xs transition-colors duration-120 h-full"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-forest-50 flex items-center justify-center text-forest-800 shrink-0 group-hover:scale-105 transition-transform duration-120">
                <CalendarClockIcon size={18} />
              </div>
              <div>
                <span className="text-sm font-medium text-earth-primary group-hover:text-forest-900 transition-colors">
                  Follow-ups
                </span>
                <p className="text-xs text-earth-muted mt-0.5 tabular-nums">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={isLoading ? 'loading' : `count-${followUpCount}`}
                      initial={{ opacity: 0, y: 1 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -1 }}
                      transition={{ duration: 0.18, ease: 'easeOut' }}
                      className="inline-block"
                    >
                      {isLoading ? '—' : `${followUpCount} pending`}
                    </motion.span>
                  </AnimatePresence>
                </p>
              </div>
            </div>
            <ArrowRightIcon
              size={16}
              className="text-earth-muted group-hover:text-forest-800 group-hover:translate-x-0.5 transition-all duration-120"
            />
          </Link>
        </motion.div>
      </motion.section>

      {/* ─── C. Recent activity with List Motion ─── */}
      <motion.section
        variants={fadeInUp}
        initial="hidden"
        animate="visible"
        className="space-y-3"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-medium text-earth-muted">
            Recent activity
          </h2>
          <Link
            href="/visits"
            className="text-xs text-forest-700 hover:text-forest-800 font-medium transition-colors duration-120"
          >
            View all
          </Link>
        </div>

        {isLoading ? (
          <div className="p-8 bg-canvas-card border border-canvas-border rounded-lg text-center text-sm text-earth-muted">
            <div className="w-5 h-5 border-2 border-forest-800 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
            Loading…
          </div>
        ) : recentVisits.length === 0 ? (
          <div className="p-8 bg-canvas-card border border-canvas-border rounded-lg text-center text-sm text-earth-muted">
            No activity yet
          </div>
        ) : (
          <motion.div
            variants={staggerContainer(0.04, 0.02)}
            initial="hidden"
            animate="visible"
            className="space-y-2"
          >
            {recentVisits.map((visit) => (
              <motion.div
                key={visit.id}
                variants={listItemVariants}
                whileHover={{ x: 2 }}
                transition={transitions.springSnappy}
                className="p-3 bg-canvas-card border border-canvas-border rounded-md flex items-center justify-between text-sm hover:border-forest-600 transition-colors cursor-default"
              >
                <div className="flex items-center gap-2 min-w-0 pr-3">
                  <FileTextIcon size={16} className="text-earth-muted shrink-0" />
                  <span className="font-mono text-xs text-earth-muted font-medium shrink-0">
                    {visit.household?.householdCode || 'HH'}
                  </span>
                  <span className="text-earth-primary truncate">{visit.summary}</span>
                </div>
                <span className="text-xs text-earth-muted shrink-0 tabular-nums">
                  {new Date(visit.visitDate).toLocaleDateString()}
                </span>
              </motion.div>
            ))}
          </motion.div>
        )}
      </motion.section>
    </div>
  );
}
