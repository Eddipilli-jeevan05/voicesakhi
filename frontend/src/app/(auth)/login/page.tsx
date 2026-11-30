'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '@/context/AuthContext';
import { fadeInUp, bannerVariants, transitions } from '@/lib/motion';
import { EyeIcon, EyeOffIcon, AlertCircleIcon, CopyIcon, CheckIcon } from '@/components/ui/icons';

const DEMO_EMAIL = 'voicesakhi.demo@chandur.phc.in';
const DEMO_PASSWORD = 'VSakhi!Demo2026#Field';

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
  const [copiedField, setCopiedField] = useState<'email' | 'password' | null>(null);

  const handleCopy = async (text: string, field: 'email' | 'password') => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(text);
      } else {
        const textArea = document.createElement('textarea');
        textArea.value = text;
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
      }
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch (err) {
      console.warn('Failed to copy credentials:', err);
    }
  };

  const handleAutoFill = () => {
    setEmail(DEMO_EMAIL);
    setPassword(DEMO_PASSWORD);
    setLocalError(null);
  };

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
        className="mx-auto w-full max-w-sm space-y-6"
      >
        {/* Brand */}
        <div className="text-center space-y-2">
          <Link href="/" className="inline-flex items-center gap-2 text-forest-800">
            <WaveformMark />
            <span className="text-lg font-medium tracking-tight text-earth-primary">
              VoiceSakhi
            </span>
          </Link>
          <h1 className="text-2xl font-medium tracking-tight text-earth-primary">
            Welcome to VoiceSakhi
          </h1>
          <p className="text-xs text-earth-muted">
            Voice-first documentation assistant for ASHA workers
          </p>
        </div>

        {/* Hackathon Demo Access Card */}
        <div className="bg-[#f0fdf4] border border-[#bbf7d0] rounded-xl p-4 shadow-xs text-earth-primary space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="inline-block w-2 h-2 rounded-full bg-forest-600 animate-pulse" />
              <span className="text-xs font-semibold uppercase tracking-wider text-forest-800">
                Hackathon Demo Access
              </span>
            </div>
            <button
              type="button"
              onClick={handleAutoFill}
              className="text-xs font-medium text-forest-800 hover:text-forest-900 bg-white border border-forest-200 hover:border-forest-300 px-2 py-0.5 rounded shadow-2xs transition-colors flex items-center gap-1 active:scale-95"
              title="Click to fill form with demo credentials"
            >
              <span>Auto-fill</span>
            </button>
          </div>

          <div className="space-y-2 text-xs">
            {/* Email Row */}
            <div className="flex items-center justify-between bg-white/80 p-2 rounded-md border border-forest-100 gap-2">
              <div className="min-w-0 flex-1">
                <span className="text-[10px] uppercase font-semibold text-earth-muted block leading-none mb-0.5">
                  Email
                </span>
                <span className="font-mono text-[11px] text-earth-primary select-all truncate block">
                  {DEMO_EMAIL}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(DEMO_EMAIL, 'email')}
                className="p-1 rounded text-earth-muted hover:text-forest-800 hover:bg-forest-50 transition-colors shrink-0"
                aria-label="Copy demo email"
              >
                {copiedField === 'email' ? (
                  <span className="flex items-center gap-1 text-[11px] text-forest-700 font-medium">
                    <CheckIcon size={13} className="text-forest-600" />
                    Copied
                  </span>
                ) : (
                  <CopyIcon size={14} />
                )}
              </button>
            </div>

            {/* Password Row */}
            <div className="flex items-center justify-between bg-white/80 p-2 rounded-md border border-forest-100 gap-2">
              <div className="min-w-0 flex-1">
                <span className="text-[10px] uppercase font-semibold text-earth-muted block leading-none mb-0.5">
                  Password
                </span>
                <span className="font-mono text-[11px] text-earth-primary select-all truncate block">
                  {DEMO_PASSWORD}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(DEMO_PASSWORD, 'password')}
                className="p-1 rounded text-earth-muted hover:text-forest-800 hover:bg-forest-50 transition-colors shrink-0"
                aria-label="Copy demo password"
              >
                {copiedField === 'password' ? (
                  <span className="flex items-center gap-1 text-[11px] text-forest-700 font-medium">
                    <CheckIcon size={13} className="text-forest-600" />
                    Copied
                  </span>
                ) : (
                  <CopyIcon size={14} />
                )}
              </button>
            </div>
          </div>

          <p className="text-[11px] text-forest-800/80 leading-tight">
            Role: <strong>K. Lakshmi Devi</strong> (ASHA Worker · Thungathurthy PHC)
          </p>
        </div>

        {/* Form Card */}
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

          {/* Context footnote */}
          <div className="pt-4 border-t border-canvas-border text-center">
            <p className="text-xs text-earth-muted">
              VoiceSakhi · Empowering healthcare fieldwork
            </p>
          </div>
        </div>
      </motion.div>
    </main>
  );
}
