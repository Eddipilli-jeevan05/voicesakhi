'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '@/context/AuthContext';
import { fadeInUp, bannerVariants, transitions } from '@/lib/motion';
import { EyeIcon, EyeOffIcon, AlertCircleIcon } from '@/components/ui/icons';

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

export default function LoginPage() {
  const router = useRouter();
  const { login, isLoading, error: authError } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (!email.trim() || !password) {
      setLocalError('Please enter your email and password.');
      return;
    }

    try {
      setIsSubmitting(true);
      await login(email.trim(), password);
      router.push('/dashboard');
    } catch (err: any) {
      setLocalError(err.message || 'Login failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const displayError = localError || authError;

  return (
    <main className="min-h-screen bg-canvas-ground flex flex-col justify-center py-12 px-6">
      <motion.div
        variants={fadeInUp}
        initial="hidden"
        animate="visible"
        className="mx-auto w-full max-w-sm space-y-8"
      >
        {/* Brand */}
        <div className="text-center space-y-3">
          <Link href="/" className="inline-flex items-center gap-2 text-forest-800">
            <WaveformMark />
            <span className="text-lg font-medium tracking-tight text-earth-primary">
              VoiceSakhi
            </span>
          </Link>
          <h1 className="text-2xl font-medium tracking-tight text-earth-primary">
            Welcome to VoiceSakhi
          </h1>
        </div>

        {/* Form */}
        <div className="bg-canvas-card p-6 border border-canvas-border rounded-xl shadow-xs space-y-5">
          <form className="space-y-4" onSubmit={handleSubmit} noValidate>
            <AnimatePresence>
              {displayError && (
                <motion.div
                  variants={bannerVariants}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  role="alert"
                  className="p-3 rounded-md bg-[#fef2f2] border border-[#fecaca] text-sm text-negative leading-snug flex items-start gap-2"
                >
                  <AlertCircleIcon size={16} className="text-negative shrink-0 mt-0.5" />
                  <span>{displayError}</span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Email */}
            <div className="space-y-1.5">
              <label htmlFor="email" className="block text-sm font-medium text-earth-primary">
                Email
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                disabled={isSubmitting || isLoading}
                className="w-full h-10 px-3 text-sm bg-canvas-ground border border-canvas-border rounded-md text-[#252923] placeholder:text-[#8A8A80] focus:border-forest-700 focus:ring-1 focus:ring-forest-700 caret-forest-800 transition-colors duration-120 disabled:opacity-50"
              />
            </div>

            {/* Password */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="password" className="block text-sm font-medium text-earth-primary">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-xs text-earth-muted hover:text-earth-primary transition-colors duration-120 flex items-center gap-1"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOffIcon size={14} /> : <EyeIcon size={14} />}
                  <span>{showPassword ? 'Hide' : 'Show'}</span>
                </button>
              </div>
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                disabled={isSubmitting || isLoading}
                className="w-full h-10 px-3 text-sm bg-canvas-ground border border-canvas-border rounded-md text-[#252923] placeholder:text-[#8A8A80] focus:border-forest-700 focus:ring-1 focus:ring-forest-700 caret-forest-800 transition-colors duration-120 disabled:opacity-50"
              />
            </div>

            {/* Sign in */}
            <motion.button
              whileTap={{ scale: 0.98 }}
              type="submit"
              disabled={isSubmitting || isLoading}
              className="w-full h-11 px-4 bg-forest-800 hover:bg-forest-900 text-white text-sm font-medium rounded-md shadow-xs transition-colors duration-120 flex items-center justify-center disabled:opacity-50 disabled:pointer-events-none"
            >
              {isSubmitting || isLoading ? 'Signing in…' : 'Sign in'}
            </motion.button>
          </form>

          {/* Demo account */}
          <div className="pt-4 border-t border-canvas-border text-center">
            <p className="text-xs text-earth-muted">
              Demo account: K. Lakshmi Devi · Thungathurthy
            </p>
          </div>
        </div>
      </motion.div>
    </main>
  );
}
