'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '@/context/AuthContext';
import { useVisits, useCreateVisit, VisitRecord } from '@/hooks/useVisits';
import { useHouseholds, useHouseholdBeneficiaries } from '@/hooks/useHouseholds';
import {
  fadeInUp,
  staggerContainer,
  listItemVariants,
  modalBackdropVariants,
  modalContentVariants,
  bannerVariants,
  transitions,
} from '@/lib/motion';
import {
  FileTextIcon,
  PlusIcon,
  UsersIcon,
  MapPinIcon,
  CalendarClockIcon,
  CheckCircleIcon,
  AlertCircleIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  XIcon,
  BuildingIcon,
  ShieldIcon,
} from '@/components/ui/icons';

interface BeneficiarySummary {
  id: string;
  fullName: string;
  dateOfBirth?: string | null;
  gender?: string | null;
}

interface HouseholdOption {
  id: string;
  householdCode: string | null;
  address: string | null;
}

function formatVisitDateTime(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return dateStr;
  }
}

function getLocalCurrentDateTime(): string {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 16);
}

const LANGUAGE_OPTIONS = [
  { code: 'te', label: 'Telugu (తెలుగు)' },
  { code: 'en', label: 'English' },
  { code: 'te-en', label: 'Telugu-English (మిశ్రమం)' },
] as const;

export default function VisitsPage() {
  const { session, worker } = useAuth();
  const { data: visits = [], isLoading: loading, error: listErrorObj, refetch: loadVisits } = useVisits();
  const listError = listErrorObj ? (listErrorObj as any).message || 'Failed to load visits ledger.' : null;
  const createVisitMutation = useCreateVisit();
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  // Visit Documentation Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [step, setStep] = useState<'draft' | 'review'>('draft');

  // Household Options via TanStack Query
  const { data: householdsData = [], isLoading: loadingHouseholds } = useHouseholds();
  const householdOptions: HouseholdOption[] = householdsData.map((h) => ({
    id: h.id,
    householdCode: h.householdCode,
    address: h.address,
  }));

  // Form Fields
  const [selectedHouseholdId, setSelectedHouseholdId] = useState<string>('');
  const [selectedBeneficiaryIds, setSelectedBeneficiaryIds] = useState<string[]>([]);
  const [visitDate, setVisitDate] = useState<string>(getLocalCurrentDateTime());
  const [language, setLanguage] = useState<'te' | 'en' | 'te-en'>('te');
  const [summary, setSummary] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Beneficiary Options for Selected Household via TanStack Query
  const { data: rawBeneficiaries = [], isLoading: loadingBeneficiaries } = useHouseholdBeneficiaries(
    selectedHouseholdId || null
  );
  const beneficiaryOptions: BeneficiarySummary[] = rawBeneficiaries.map((b) => ({
    id: b.id,
    fullName: b.fullName,
    dateOfBirth: b.dateOfBirth,
    gender: b.gender,
  }));

  const villageName = worker?.village?.name || 'Thungathurthy';

  const handleOpenCreateModal = () => {
    setFormError(null);
    setStep('draft');
    setSelectedHouseholdId('');
    setSelectedBeneficiaryIds([]);
    setVisitDate(getLocalCurrentDateTime());
    setLanguage('te');
    setSummary('');
    setNotes('');
    setIsModalOpen(true);
  };

  const handleHouseholdChange = (hhId: string) => {
    setSelectedHouseholdId(hhId);
    setSelectedBeneficiaryIds([]);
  };

  const toggleBeneficiary = (bId: string) => {
    setSelectedBeneficiaryIds((prev) =>
      prev.includes(bId) ? prev.filter((id) => id !== bId) : [...prev, bId]
    );
  };

  // Step 1 -> Step 2: Validate draft before review
  const handleProceedToReview = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!selectedHouseholdId) {
      setFormError('Please select a household for this visit.');
      return;
    }

    const trimmedSummary = summary.trim();
    if (!trimmedSummary || trimmedSummary.length < 3) {
      setFormError('Visit summary must be at least 3 characters long.');
      return;
    }

    if (trimmedSummary.length > 5000) {
      setFormError('Visit summary must not exceed 5000 characters.');
      return;
    }

    if (notes.trim().length > 10000) {
      setFormError('Notes must not exceed 10000 characters.');
      return;
    }

    const parsedDate = new Date(visitDate);
    if (isNaN(parsedDate.getTime())) {
      setFormError('Please specify a valid visit date and time.');
      return;
    }

    setStep('review');
  };

  // Step 2: Explicit Confirmation and Persistence
  const handleConfirmAndSaveVisit = async () => {
    if (isSubmitting) return; // Prevent duplicate clicks
    setFormError(null);

    if (!session?.accessToken) {
      setFormError('Authentication required. Please sign in again.');
      return;
    }

    try {
      setIsSubmitting(true);

      const payload = {
        householdId: selectedHouseholdId,
        visitDate: new Date(visitDate).toISOString(),
        language,
        summary: summary.trim(),
        notes: notes.trim() || null,
        beneficiaryIds: selectedBeneficiaryIds,
      };

      const createdVisit = await createVisitMutation.mutateAsync(payload);

      const hhCode = createdVisit.household?.householdCode || 'dwelling';
      setSuccessBanner(`Visit for ${hhCode} confirmed and recorded in registry.`);

      setIsModalOpen(false);
      setStep('draft');

      setTimeout(() => {
        setSuccessBanner(null);
      }, 6000);
    } catch (err: any) {
      setFormError(err.message || 'Failed to save visit record. Your draft is preserved.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Helper details for review display
  const selectedHousehold = householdOptions.find((h) => h.id === selectedHouseholdId);
  const selectedBeneficiaries = beneficiaryOptions.filter((b) =>
    selectedBeneficiaryIds.includes(b.id)
  );

  return (
    <div className="p-5 sm:p-8 max-w-3xl mx-auto w-full space-y-6">
      {/* ─── Header & Actions ─── */}
      <motion.div
        variants={fadeInUp}
        initial="hidden"
        animate="visible"
        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-3 border-b border-canvas-border"
      >
        <div>
          <h1 className="text-xl font-medium text-[#252923] tracking-tight">Visits Ledger</h1>
          <div className="flex items-center gap-1.5 text-xs text-earth-muted mt-0.5">
            <MapPinIcon size={12} className="text-forest-700" />
            <span>{villageName} Fieldwork Records</span>
          </div>
        </div>

        <motion.button
          whileTap={{ scale: 0.96 }}
          type="button"
          onClick={handleOpenCreateModal}
          className="inline-flex items-center gap-1.5 h-9 px-3.5 bg-forest-800 text-white text-sm font-medium rounded-md hover:bg-forest-900 active:scale-[0.98] transition-colors duration-120 shrink-0 shadow-xs"
        >
          <PlusIcon size={16} />
          <span>Record visit</span>
        </motion.button>
      </motion.div>

      {/* ─── Success Notification Banner ─── */}
      <AnimatePresence>
        {successBanner && (
          <motion.div
            variants={bannerVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="p-3.5 rounded-md bg-forest-50 border border-forest-200 text-xs text-forest-900 flex items-center justify-between shadow-xs"
          >
            <div className="flex items-center gap-2">
              <CheckCircleIcon size={16} className="text-forest-700 shrink-0" />
              <span>{successBanner}</span>
            </div>
            <button
              onClick={() => setSuccessBanner(null)}
              className="p-1 text-forest-700 hover:text-forest-900 rounded"
              aria-label="Dismiss notification"
            >
              <XIcon size={14} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── Error Notification Banner ─── */}
      <AnimatePresence>
        {listError && (
          <motion.div
            variants={bannerVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            role="alert"
            className="p-3.5 rounded-md bg-[#fef2f2] border border-[#fecaca] text-xs text-negative flex items-center justify-between shadow-xs"
          >
            <div className="flex items-center gap-2">
              <AlertCircleIcon size={16} className="text-negative shrink-0" />
              <span>{listError}</span>
            </div>
            <button
              onClick={() => loadVisits()}
              className="px-2.5 py-1 bg-white border border-[#fecaca] text-negative text-xs font-medium rounded hover:bg-red-50 transition-colors"
            >
              Retry
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── Visits Ledger Content Area ─── */}
      <AnimatePresence mode="wait">
        {loading ? (
          <motion.div
            key="loading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="py-16 text-center text-sm text-earth-muted space-y-2"
          >
            <div className="w-5 h-5 border-2 border-forest-800 border-t-transparent rounded-full animate-spin mx-auto" />
            <p>Loading visits ledger…</p>
          </motion.div>
        ) : visits.length === 0 ? (
          <motion.div
            key="empty"
            variants={fadeInUp}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="py-20 bg-canvas-card border border-canvas-border rounded-xl text-center space-y-3 p-6"
          >
            <div className="w-12 h-12 mx-auto rounded-full bg-canvas-raised flex items-center justify-center">
              <FileTextIcon size={20} className="text-earth-muted" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-earth-secondary">No visits recorded yet</p>
              <p className="text-xs text-earth-muted max-w-sm mx-auto">
                Field visits conducted in {villageName} will be documented here with household associations and confirmed summaries.
              </p>
            </div>
            <div className="pt-2">
              <motion.button
                whileTap={{ scale: 0.98 }}
                type="button"
                onClick={handleOpenCreateModal}
                className="inline-flex items-center gap-1.5 h-9 px-4 bg-forest-800 text-white text-sm font-medium rounded-md hover:bg-forest-900 transition-colors shadow-xs"
              >
                <PlusIcon size={16} />
                <span>Record first visit</span>
              </motion.button>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="list"
            variants={staggerContainer(0.04, 0.02)}
            initial="hidden"
            animate="visible"
            className="space-y-3"
          >
            {visits.map((v) => {
              const langLabel =
                v.language === 'te'
                  ? 'Telugu'
                  : v.language === 'en'
                    ? 'English'
                    : 'Telugu-English';

              return (
                <motion.div
                  key={v.id}
                  variants={listItemVariants}
                  whileHover={{ y: -1 }}
                  transition={transitions.springSnappy}
                  className="p-5 bg-canvas-card border border-canvas-border rounded-xl space-y-3 hover:border-forest-600 hover:shadow-xs transition-colors"
                >
                  {/* Header: Household Code & Date */}
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 pb-2 border-b border-canvas-border">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-forest-800">
                        {v.household?.householdCode || 'Household Dwelling'}
                      </span>
                      <span className="text-[11px] px-2 py-0.5 rounded bg-forest-100 text-forest-900 font-medium">
                        Confirmed
                      </span>
                      <span className="text-[11px] px-2 py-0.5 rounded bg-canvas-raised text-earth-secondary font-medium">
                        {langLabel}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-earth-muted">
                      <CalendarClockIcon size={13} className="text-forest-700" />
                      <span>{formatVisitDateTime(v.visitDate)}</span>
                    </div>
                  </div>

                  {/* Location Landmark */}
                  {v.household?.address && (
                    <div className="flex items-center gap-1.5 text-xs text-earth-muted">
                      <MapPinIcon size={13} className="text-forest-700 shrink-0" />
                      <span className="truncate">{v.household.address}</span>
                    </div>
                  )}

                  {/* Confirmed Summary */}
                  <div className="space-y-1">
                    <p className="text-sm text-[#252923] leading-relaxed whitespace-pre-wrap">
                      {v.summary}
                    </p>
                    {v.notes && (
                      <div className="mt-2 p-2.5 rounded bg-canvas-raised border border-canvas-border text-xs text-earth-secondary">
                        <span className="font-medium text-[#252923]">Notes: </span>
                        <span>{v.notes}</span>
                      </div>
                    )}
                  </div>

                  {/* Beneficiaries Attended */}
                  {v.beneficiaries && v.beneficiaries.length > 0 && (
                    <div className="pt-2 border-t border-canvas-border flex items-center gap-2 flex-wrap">
                      <div className="flex items-center gap-1 text-xs text-earth-muted mr-1">
                        <UsersIcon size={13} className="text-forest-700" />
                        <span>Beneficiaries:</span>
                      </div>
                      {v.beneficiaries.map((b) => (
                        <span
                          key={b.id}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs bg-forest-50 border border-forest-200 text-forest-900 font-medium"
                        >
                          {b.fullName}
                          {b.gender && <span className="text-earth-muted">({b.gender})</span>}
                        </span>
                      ))}
                    </div>
                  )}
                </motion.div>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── Manual Visit Documentation Modal (Draft & Review) with AnimatePresence ─── */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              variants={modalBackdropVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="fixed inset-0 bg-earth-primary/20 backdrop-blur-xs"
              onClick={() => !isSubmitting && setIsModalOpen(false)}
              aria-hidden="true"
            />

            <motion.div
              variants={modalContentVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              role="dialog"
              aria-modal="true"
              aria-labelledby="visit-modal-headline"
              className="relative z-10 w-full max-w-lg rounded-xl bg-canvas-card border border-canvas-border p-6 shadow-md space-y-5 max-h-[90vh] overflow-y-auto"
            >
              {/* Header */}
              <div className="flex items-center justify-between pb-3 border-b border-canvas-border">
                <div>
                  <h2 id="visit-modal-headline" className="text-lg font-medium text-[#252923] tracking-tight">
                    {step === 'draft' ? 'Document Field Visit' : 'Review & Confirm Visit'}
                  </h2>
                  <div className="flex items-center gap-1.5 text-xs text-earth-muted mt-0.5">
                    <MapPinIcon size={12} className="text-forest-700" />
                    <span>
                      {villageName} &bull; {step === 'draft' ? 'Step 1 of 2 (Draft)' : 'Step 2 of 2 (Confirmation)'}
                    </span>
                  </div>
                </div>
                <motion.button
                  whileTap={{ scale: 0.92 }}
                  type="button"
                  onClick={() => !isSubmitting && setIsModalOpen(false)}
                  disabled={isSubmitting}
                  className="p-1.5 text-earth-muted hover:text-earth-primary rounded-md hover:bg-canvas-raised transition-colors disabled:opacity-50"
                  aria-label="Close dialog"
                >
                  <XIcon size={18} />
                </motion.button>
              </div>

              {/* Error Banner */}
              <AnimatePresence>
                {formError && (
                  <motion.div
                    variants={bannerVariants}
                    initial="hidden"
                    animate="visible"
                    exit="exit"
                    role="alert"
                    className="p-3 rounded-md bg-[#fef2f2] border border-[#fecaca] text-sm text-negative leading-snug flex items-start gap-2"
                  >
                    <AlertCircleIcon size={16} className="text-negative shrink-0 mt-0.5" />
                    <span>{formError}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* ══════════════════════════════════════════════════════ */}
              {/* STAGES TRANSITION (Draft <-> Review) */}
              {/* ══════════════════════════════════════════════════════ */}
              <AnimatePresence mode="wait">
                {step === 'draft' ? (
                  <motion.form
                    key="step-draft"
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: transitions.durationFast }}
                    onSubmit={handleProceedToReview}
                    className="space-y-4"
                    noValidate
                  >
                    {/* Household Selection */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label htmlFor="visit-hh-select" className="block text-sm font-medium text-[#252923]">
                          Household <span className="text-negative">*</span>
                        </label>
                        <span className="text-xs text-earth-muted">
                          {loadingHouseholds ? 'Loading dwellings…' : `${householdOptions.length} available`}
                        </span>
                      </div>
                      <select
                        id="visit-hh-select"
                        value={selectedHouseholdId}
                        onChange={(e) => handleHouseholdChange(e.target.value)}
                        required
                        disabled={loadingHouseholds || isSubmitting}
                        className="w-full h-10 px-3 text-sm bg-canvas-ground border border-canvas-border rounded-md text-[#252923] focus:border-forest-700 focus:ring-1 focus:ring-forest-700 transition-colors duration-120 disabled:opacity-50"
                      >
                        <option value="">-- Select Household --</option>
                        {householdOptions.map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.householdCode ? `${h.householdCode} - ` : ''}
                            {h.address || 'Address pending'}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Beneficiaries Multi-Select */}
                    {selectedHouseholdId && (
                      <div className="space-y-2 p-3 rounded-md bg-canvas-ground border border-canvas-border">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-[#252923] uppercase tracking-wider">
                            Attending Beneficiaries
                          </span>
                          <span className="text-xs text-earth-muted">
                            {loadingBeneficiaries
                              ? 'Loading members…'
                              : `${selectedBeneficiaryIds.length} of ${beneficiaryOptions.length} selected`}
                          </span>
                        </div>

                        {loadingBeneficiaries ? (
                          <div className="py-4 text-center text-xs text-earth-muted">Loading household members…</div>
                        ) : beneficiaryOptions.length === 0 ? (
                          <p className="text-xs text-earth-muted py-1">
                            No beneficiaries registered in this household yet. (General household visit will be recorded).
                          </p>
                        ) : (
                          <div className="space-y-1.5 max-h-36 overflow-y-auto pt-1">
                            {beneficiaryOptions.map((b) => {
                              const isSelected = selectedBeneficiaryIds.includes(b.id);
                              return (
                                <label
                                  key={b.id}
                                  className={`flex items-center justify-between p-2 rounded-md border text-xs cursor-pointer transition-colors ${
                                    isSelected
                                      ? 'bg-forest-100/70 border-forest-700 text-forest-900 font-medium'
                                      : 'bg-canvas-card border-canvas-border text-[#252923] hover:bg-canvas-raised'
                                  }`}
                                >
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="checkbox"
                                      checked={isSelected}
                                      onChange={() => toggleBeneficiary(b.id)}
                                      className="rounded border-canvas-border text-forest-800 focus:ring-forest-700"
                                    />
                                    <span>{b.fullName}</span>
                                  </div>
                                  <span className="text-earth-muted">
                                    {b.gender || 'Member'}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Visit Date & Time */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label htmlFor="visit-date" className="block text-sm font-medium text-[#252923]">
                          Visit Date & Time <span className="text-negative">*</span>
                        </label>
                        <input
                          id="visit-date"
                          type="datetime-local"
                          required
                          value={visitDate}
                          onChange={(e) => setVisitDate(e.target.value)}
                          disabled={isSubmitting}
                          className="w-full h-10 px-3 text-sm bg-canvas-ground border border-canvas-border rounded-md text-[#252923] focus:border-forest-700 focus:ring-1 focus:ring-forest-700 caret-forest-800 transition-colors duration-120 disabled:opacity-50"
                        />
                      </div>

                      {/* Language */}
                      <div className="space-y-1.5">
                        <label htmlFor="visit-language" className="block text-sm font-medium text-[#252923]">
                          Language <span className="text-negative">*</span>
                        </label>
                        <select
                          id="visit-language"
                          value={language}
                          onChange={(e) => setLanguage(e.target.value as 'te' | 'en' | 'te-en')}
                          disabled={isSubmitting}
                          className="w-full h-10 px-3 text-sm bg-canvas-ground border border-canvas-border rounded-md text-[#252923] focus:border-forest-700 focus:ring-1 focus:ring-forest-700 transition-colors duration-120 disabled:opacity-50"
                        >
                          {LANGUAGE_OPTIONS.map((opt) => (
                            <option key={opt.code} value={opt.code}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Summary (Required) */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label htmlFor="visit-summary" className="block text-sm font-medium text-[#252923]">
                          Visit Summary <span className="text-negative">*</span>
                        </label>
                        <span className="text-xs text-earth-muted">Min 3 chars</span>
                      </div>
                      <textarea
                        id="visit-summary"
                        rows={3}
                        maxLength={5000}
                        required
                        value={summary}
                        onChange={(e) => setSummary(e.target.value)}
                        placeholder="e.g. Conducted routine ANC checkup, distributed IFA tablets, verified BP."
                        disabled={isSubmitting}
                        className="w-full p-3 text-sm bg-canvas-ground border border-canvas-border rounded-md text-[#252923] placeholder:text-[#8A8A80] focus:border-forest-700 focus:ring-1 focus:ring-forest-700 caret-forest-800 transition-colors duration-120 resize-none disabled:opacity-50"
                      />
                    </div>

                    {/* Additional Notes (Optional) */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label htmlFor="visit-notes" className="block text-sm font-medium text-[#252923]">
                          Additional Notes
                        </label>
                        <span className="text-xs text-earth-muted">Optional</span>
                      </div>
                      <textarea
                        id="visit-notes"
                        rows={2}
                        maxLength={10000}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="e.g. BP was 120/80. Advised next PHC visit next Tuesday."
                        disabled={isSubmitting}
                        className="w-full p-3 text-sm bg-canvas-ground border border-canvas-border rounded-md text-[#252923] placeholder:text-[#8A8A80] focus:border-forest-700 focus:ring-1 focus:ring-forest-700 caret-forest-800 transition-colors duration-120 resize-none disabled:opacity-50"
                      />
                    </div>

                    {/* Stage 1 Actions */}
                    <div className="pt-2 flex items-center justify-end gap-3">
                      <button
                        type="button"
                        onClick={() => setIsModalOpen(false)}
                        disabled={isSubmitting}
                        className="h-9 px-4 text-sm font-medium text-earth-secondary hover:text-earth-primary rounded-md hover:bg-canvas-raised transition-colors duration-120 disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <motion.button
                        whileTap={{ scale: 0.98 }}
                        type="submit"
                        className="inline-flex items-center gap-1.5 h-9 px-4 bg-forest-800 text-white text-sm font-medium rounded-md hover:bg-forest-900 active:scale-[0.98] transition-colors duration-120 shadow-xs"
                      >
                        <span>Review visit details</span>
                        <ArrowRightIcon size={14} />
                      </motion.button>
                    </div>
                  </motion.form>
                ) : (
                  <motion.div
                    key="step-review"
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 10 }}
                    transition={{ duration: transitions.durationFast }}
                    className="space-y-4"
                  >
                    {/* Confirmation Mandatory Note */}
                    <div className="p-3 rounded-md bg-forest-50 border border-forest-200 text-xs text-forest-900 flex items-start gap-2 leading-relaxed">
                      <ShieldIcon size={16} className="text-forest-700 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold">Explicit Confirmation Required:</span> Please verify all entered details. Confirmed visits are permanently persisted to the village health records.
                      </div>
                    </div>

                    {/* Review Structured Card */}
                    <div className="p-4 rounded-lg bg-canvas-ground border border-canvas-border space-y-3 text-xs">
                      {/* Household */}
                      <div className="flex items-start justify-between pb-2 border-b border-canvas-border">
                        <div className="space-y-0.5">
                          <span className="text-[11px] uppercase tracking-wider text-earth-muted font-medium">Household</span>
                          <p className="font-mono text-sm font-semibold text-forest-800">
                            {selectedHousehold?.householdCode || 'Dwelling'}
                          </p>
                          <p className="text-earth-secondary text-xs">{selectedHousehold?.address || 'Address pending'}</p>
                        </div>
                        <div className="text-right space-y-0.5">
                          <span className="text-[11px] uppercase tracking-wider text-earth-muted font-medium">Date & Language</span>
                          <p className="text-[#252923] font-medium">{formatVisitDateTime(visitDate)}</p>
                          <span className="inline-block px-1.5 py-0.5 rounded bg-forest-100 text-forest-900 font-semibold text-[11px]">
                            {LANGUAGE_OPTIONS.find((l) => l.code === language)?.label}
                          </span>
                        </div>
                      </div>

                      {/* Beneficiaries */}
                      <div className="space-y-1">
                        <span className="text-[11px] uppercase tracking-wider text-earth-muted font-medium">Attending Beneficiaries</span>
                        {selectedBeneficiaries.length === 0 ? (
                          <p className="text-earth-muted italic">General dwelling visit — no individual beneficiaries selected.</p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {selectedBeneficiaries.map((b) => (
                              <span
                                key={b.id}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-forest-100 border border-forest-200 text-forest-900 font-medium text-xs"
                              >
                                <UsersIcon size={11} className="text-forest-700" />
                                <span>{b.fullName}</span>
                                {b.gender && <span className="text-earth-muted">({b.gender})</span>}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Summary */}
                      <div className="space-y-1 pt-1">
                        <span className="text-[11px] uppercase tracking-wider text-earth-muted font-medium">Confirmed Summary</span>
                        <div className="p-3 rounded bg-canvas-card border border-canvas-border text-[#252923] text-sm leading-relaxed whitespace-pre-wrap font-sans">
                          {summary.trim()}
                        </div>
                      </div>

                      {/* Notes */}
                      {notes.trim() && (
                        <div className="space-y-1 pt-1">
                          <span className="text-[11px] uppercase tracking-wider text-earth-muted font-medium">Notes</span>
                          <p className="p-2 rounded bg-canvas-card border border-canvas-border text-earth-secondary text-xs">
                            {notes.trim()}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Stage 2 Actions */}
                    <div className="pt-2 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setFormError(null);
                          setStep('draft');
                        }}
                        disabled={isSubmitting}
                        className="inline-flex items-center gap-1.5 h-9 px-3 text-sm font-medium text-earth-secondary hover:text-earth-primary rounded-md hover:bg-canvas-raised transition-colors duration-120 disabled:opacity-50"
                      >
                        <ArrowLeftIcon size={14} />
                        <span>Back to edit draft</span>
                      </button>

                      <motion.button
                        whileTap={{ scale: 0.98 }}
                        type="button"
                        onClick={handleConfirmAndSaveVisit}
                        disabled={isSubmitting}
                        className="inline-flex items-center gap-2 h-9 px-4 bg-forest-800 text-white text-sm font-medium rounded-md hover:bg-forest-900 active:scale-[0.98] transition-colors duration-120 shadow-xs disabled:opacity-50 disabled:pointer-events-none"
                      >
                        {isSubmitting ? (
                          <>
                            <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                            <span>Persisting visit atomically…</span>
                          </>
                        ) : (
                          <>
                            <CheckCircleIcon size={15} />
                            <span>Confirm & save visit</span>
                          </>
                        )}
                      </motion.button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
