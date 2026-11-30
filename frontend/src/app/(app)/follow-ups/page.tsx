'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '@/context/AuthContext';
import { useFollowUps } from '@/hooks/useFollowUps';
import {
  fadeInUp,
  staggerContainer,
  listItemVariants,
  transitions,
} from '@/lib/motion';
import { CalendarClockIcon } from '@/components/ui/icons';

export default function FollowUpsPage() {
  const { worker } = useAuth();
  const [filterStatus, setFilterStatus] = useState<'all' | 'pending' | 'completed'>('all');
  const { data: followUps = [], isLoading } = useFollowUps(filterStatus);

  const villageName = worker?.village?.name || 'Thungathurthy';

  return (
    <div className="p-5 sm:p-8 max-w-3xl mx-auto w-full space-y-6">
      {/* Header */}
      <motion.div
        variants={fadeInUp}
        initial="hidden"
        animate="visible"
        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-3 border-b border-canvas-border"
      >
        <div>
          <h1 className="text-xl font-medium text-earth-primary tracking-tight">Follow-ups</h1>
          <p className="text-sm text-earth-muted mt-0.5">{villageName}</p>
        </div>

        {/* Filter tabs with LayoutId */}
        <div className="flex items-center gap-1 p-1 bg-canvas-ground border border-canvas-border rounded-md self-start sm:self-auto">
          {(['all', 'pending', 'completed'] as const).map((tab) => {
            const isSelected = filterStatus === tab;
            return (
              <button
                key={tab}
                onClick={() => setFilterStatus(tab)}
                className={`relative h-7 px-3 text-sm rounded transition-colors duration-120 ${
                  isSelected ? 'text-earth-primary font-medium' : 'text-earth-muted hover:text-earth-primary'
                }`}
              >
                {isSelected && (
                  <motion.div
                    layoutId="followUpFilterIndicator"
                    className="absolute inset-0 bg-canvas-card rounded shadow-xs border border-canvas-border/40"
                    transition={transitions.springSnappy}
                  />
                )}
                <span className="relative z-10">
                  {tab === 'all' ? 'All' : tab === 'pending' ? 'Pending' : 'Completed'}
                </span>
              </button>
            );
          })}
        </div>
      </motion.div>

      {/* Content with AnimatePresence */}
      <AnimatePresence mode="wait">
        {isLoading ? (
          <motion.div
            key="loading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="py-16 text-center text-sm text-earth-muted space-y-2"
          >
            <div className="w-5 h-5 border-2 border-forest-800 border-t-transparent rounded-full animate-spin mx-auto" />
            <p>Loading follow-ups…</p>
          </motion.div>
        ) : followUps.length === 0 ? (
          <motion.div
            key="empty"
            variants={fadeInUp}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="py-20 bg-canvas-card border border-canvas-border rounded-xl text-center space-y-3"
          >
            <div className="w-12 h-12 mx-auto rounded-full bg-canvas-raised flex items-center justify-center">
              <CalendarClockIcon size={20} className="text-earth-muted" />
            </div>
            <p className="text-sm font-medium text-earth-secondary">No follow-ups yet</p>
            <p className="text-sm text-earth-muted max-w-xs mx-auto">
              Follow-up reminders created during visits will appear here
            </p>
          </motion.div>
        ) : (
          <motion.div
            key={filterStatus}
            variants={staggerContainer(0.04, 0.02)}
            initial="hidden"
            animate="visible"
            className="space-y-2"
          >
            {followUps.map((fu) => (
              <motion.div
                key={fu.id}
                variants={listItemVariants}
                whileHover={{ y: -1 }}
                transition={transitions.springSnappy}
                className="p-4 bg-canvas-card border border-canvas-border rounded-lg flex items-center justify-between gap-4 hover:border-forest-600 hover:shadow-xs transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        fu.status === 'completed' ? 'bg-positive' : 'bg-warning'
                      }`}
                    />
                    <span className="text-sm font-medium text-earth-primary truncate">{fu.title}</span>
                    <span className="font-mono text-xs text-earth-muted shrink-0">
                      {fu.household?.householdCode || 'HH'}
                    </span>
                  </div>
                  {fu.description && <p className="text-sm text-earth-muted mt-1 truncate">{fu.description}</p>}
                </div>
                {fu.dueDate && (
                  <span className="text-xs text-earth-muted shrink-0 tabular-nums">
                    Due {new Date(fu.dueDate).toLocaleDateString()}
                  </span>
                )}
              </motion.div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
