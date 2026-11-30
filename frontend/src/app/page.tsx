import React from 'react';
import Link from 'next/link';
import {
  MicIcon,
  FileTextIcon,
  UsersIcon,
  CalendarClockIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  MapPinIcon,
} from '@/components/ui/icons';

/* ───────── Signature: Waveform Mark ───────── */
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

export default function HomePage() {
  return (
    <div className="min-h-screen bg-canvas-ground flex flex-col">
      {/* ─── Navigation ─── */}
      <header className="border-b border-canvas-border">
        <div className="max-w-6xl mx-auto px-6 h-14 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 text-forest-800">
            <WaveformMark />
            <span className="text-base font-medium tracking-tight text-earth-primary">
              VoiceSakhi
            </span>
          </Link>

          <div className="flex items-center gap-6">
            <Link
              href="/login"
              className="text-sm text-earth-secondary hover:text-earth-primary transition-colors duration-120"
            >
              Sign in
            </Link>
            <Link
              href="/login"
              className="hidden sm:inline-flex items-center gap-2 h-9 px-4 bg-forest-800 text-white text-sm font-medium rounded-md hover:bg-forest-900 active:scale-[0.98] transition-colors duration-120"
            >
              Open VoiceSakhi
            </Link>
          </div>
        </div>
      </header>

      {/* ─── Hero: Asymmetric split ─── */}
      <main className="flex-1 flex flex-col">
        <section className="max-w-6xl mx-auto px-6 w-full py-16 sm:py-20 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-16 items-center">
            {/* Left — Copy */}
            <div className="max-w-lg">
              <h1 className="text-4xl sm:text-5xl font-medium text-earth-primary tracking-tight leading-tight">
                Your fieldwork.
                <br />
                Your language.
                <br />
                <span className="text-forest-800">Your records.</span>
              </h1>

              <p className="mt-5 text-lg text-earth-secondary leading-relaxed max-w-md">
                A voice-first assistant for ASHA workers.
                Document visits, retrieve records and track follow-ups
                by speaking in Telugu or English.
              </p>

              <div className="mt-8 flex items-center gap-4">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 h-11 px-6 bg-forest-800 text-white text-sm font-medium rounded-md hover:bg-forest-900 active:scale-[0.98] shadow-xs transition-colors duration-120"
                >
                  Open VoiceSakhi
                  <ArrowRightIcon size={16} />
                </Link>
              </div>

              {/* Workflow sequence: Speak → Review → Save */}
              <div className="mt-12 flex items-center gap-3 text-sm text-earth-secondary">
                <span className="flex items-center gap-1.5">
                  <MicIcon size={16} className="text-forest-700" />
                  Speak
                </span>
                <span className="text-earth-muted">→</span>
                <span className="flex items-center gap-1.5">
                  <FileTextIcon size={16} className="text-forest-700" />
                  Review
                </span>
                <span className="text-earth-muted">→</span>
                <span className="flex items-center gap-1.5">
                  <CheckCircleIcon size={16} className="text-forest-700" />
                  Save
                </span>
              </div>
            </div>

            {/* Right — Product Preview (coded moment) */}
            <div className="relative">
              <div className="bg-canvas-card border border-canvas-border rounded-xl shadow-sm overflow-hidden">
                {/* Mini top bar */}
                <div className="px-5 py-3 border-b border-canvas-border flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <WaveformMark className="text-forest-800 w-4 h-4" />
                    <span className="text-xs font-medium text-earth-primary">VoiceSakhi</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-earth-muted">
                    <MapPinIcon size={12} className="text-forest-700" />
                    <span>Thungathurthy</span>
                  </div>
                </div>

                {/* Voice interaction preview */}
                <div className="px-6 py-10 flex flex-col items-center text-center">
                  {/* Mic button — the moment */}
                  <div className="w-20 h-20 rounded-full bg-forest-800 flex items-center justify-center shadow-sm mb-5">
                    <MicIcon size={28} className="text-white" strokeWidth={1.5} />
                  </div>

                  <p className="text-lg font-medium text-earth-primary">How can I help?</p>
                  <p className="text-sm text-forest-700 mt-1">
                    తెలుగు లేదా English లో మాట్లాడండి
                  </p>

                  {/* Illustrative extracted fields (not real data) */}
                  <div className="mt-8 w-full max-w-xs space-y-2">
                    <div className="flex items-center justify-between px-3 py-2 bg-canvas-raised rounded text-xs">
                      <span className="text-earth-muted">Household</span>
                      <span className="text-earth-primary font-medium font-mono">HH-042</span>
                    </div>
                    <div className="flex items-center justify-between px-3 py-2 bg-canvas-raised rounded text-xs">
                      <span className="text-earth-muted">Visit type</span>
                      <span className="text-earth-primary font-medium">ANC checkup</span>
                    </div>
                    <div className="flex items-center justify-between px-3 py-2 bg-canvas-raised rounded text-xs">
                      <span className="text-earth-muted">Follow-up</span>
                      <span className="text-earth-primary font-medium">2 weeks</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Subtle shadow element for depth */}
              <div className="absolute -z-10 inset-4 top-6 bg-forest-100/50 rounded-xl blur-xl" aria-hidden="true" />
            </div>
          </div>
        </section>

        {/* ─── Capabilities ─── */}
        <section className="border-t border-canvas-border bg-canvas-card/50">
          <div className="max-w-6xl mx-auto px-6 py-16 sm:py-20">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-10">
              {[
                { icon: MicIcon, label: 'Voice documentation', desc: 'Speak naturally in Telugu, English or both' },
                { icon: FileTextIcon, label: 'Structured extraction', desc: 'Speech becomes verified field records' },
                { icon: UsersIcon, label: 'Record retrieval', desc: 'Ask for any household or visit by voice' },
                { icon: CalendarClockIcon, label: 'Follow-up tracking', desc: 'Never miss a scheduled revisit' },
              ].map(({ icon: Icon, label, desc }) => (
                <div key={label} className="space-y-3">
                  <div className="w-10 h-10 rounded-lg bg-forest-50 flex items-center justify-center text-forest-800">
                    <Icon size={18} />
                  </div>
                  <h3 className="text-sm font-medium text-earth-primary">{label}</h3>
                  <p className="text-sm text-earth-muted leading-relaxed">{desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* ─── Footer ─── */}
      <footer className="border-t border-canvas-border py-6">
        <div className="max-w-6xl mx-auto px-6 flex items-center justify-between text-xs text-earth-muted">
          <div className="flex items-center gap-2">
            <WaveformMark className="text-earth-muted w-4 h-4" />
            <span>VoiceSakhi</span>
          </div>
          <span>Fieldwork assistant for ASHA workers</span>
        </div>
      </footer>
    </div>
  );
}
