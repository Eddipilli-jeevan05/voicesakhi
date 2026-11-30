'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '@/context/AuthContext';
import {
  useHouseholds,
  useHouseholdDetail,
  useCreateHousehold,
  useUpdateHousehold,
  useCreateBeneficiary,
  HouseholdRecord,
  BeneficiaryRecord,
} from '@/hooks/useHouseholds';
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
  UsersIcon,
  SearchIcon,
  PlusIcon,
  MapPinIcon,
  XIcon,
  AlertCircleIcon,
  CheckCircleIcon,
  ArrowLeftIcon,
  EditIcon,
  BuildingIcon,
  CalendarClockIcon,
  FileTextIcon,
} from '@/components/ui/icons';

function formatAge(dateStr?: string | null): string | null {
  if (!dateStr) return null;
  const birth = new Date(dateStr);
  if (isNaN(birth.getTime())) return null;
  const now = new Date();
  let years = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) {
    years--;
  }
  if (years < 1) {
    let months = (now.getFullYear() - birth.getFullYear()) * 12 + (now.getMonth() - birth.getMonth());
    if (now.getDate() < birth.getDate()) months--;
    return `${Math.max(0, months)} mo`;
  }
  return `${years} yrs`;
}

function formatDate(dateStr?: string | null): string {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '—';
  }
}

export default function HouseholdsPage() {
  const { session, worker, isLoading: authLoading } = useAuth();
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  // Selected Household View State
  const [selectedHouseholdId, setSelectedHouseholdId] = useState<string | null>(null);

  // TanStack Query Hooks
  const {
    data: households = [],
    isLoading: loadingHouseholds,
    isFetching: fetchingHouseholds,
    error: listErrorObj,
    refetch: refetchHouseholds,
  } = useHouseholds(debouncedSearch);

  const {
    data: householdDetail,
    isLoading: loadingDetailQuery,
    error: detailErrorObj,
  } = useHouseholdDetail(selectedHouseholdId);

  const createHouseholdMutation = useCreateHousehold();
  const updateHouseholdMutation = useUpdateHousehold(selectedHouseholdId || '');
  const createBeneficiaryMutation = useCreateBeneficiary(selectedHouseholdId || '');

  // Derived / active household record
  const selectedHousehold = useMemo(() => {
    if (!selectedHouseholdId) return null;
    return householdDetail || households.find((h) => h.id === selectedHouseholdId) || null;
  }, [selectedHouseholdId, householdDetail, households]);

  const loading = loadingHouseholds || fetchingHouseholds;
  const loadingDetail = loadingDetailQuery && !selectedHousehold;
  const [dismissedDetailError, setDismissedDetailError] = useState(false);
  const detailError = dismissedDetailError
    ? null
    : detailErrorObj
      ? (detailErrorObj as Error).message || 'Failed to load household details.'
      : null;
  const listError = listErrorObj
    ? (listErrorObj as Error).message || 'Failed to load households.'
    : null;

  // Household Creation Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [householdCode, setHouseholdCode] = useState('');
  const [address, setAddress] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Household Edit Modal State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editHouseholdCode, setEditHouseholdCode] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editFormError, setEditFormError] = useState<string | null>(null);
  const [isSubmittingEdit, setIsSubmittingEdit] = useState(false);
  const [editSuccessMessage, setEditSuccessMessage] = useState<string | null>(null);

  // Beneficiary Registration Modal State
  const [isBeneficiaryModalOpen, setIsBeneficiaryModalOpen] = useState(false);
  const [beneficiaryFullName, setBeneficiaryFullName] = useState('');
  const [beneficiaryGender, setBeneficiaryGender] = useState<'Female' | 'Male' | 'Other' | ''>('Female');
  const [beneficiaryDateOfBirth, setBeneficiaryDateOfBirth] = useState('');
  const [beneficiaryFormError, setBeneficiaryFormError] = useState<string | null>(null);
  const [isSubmittingBeneficiary, setIsSubmittingBeneficiary] = useState(false);
  const [beneficiarySuccessMessage, setBeneficiarySuccessMessage] = useState<string | null>(null);

  const villageName = worker?.village?.name || 'Thungathurthy';

  // Read URL query parameter on initial mount to support persistent refresh
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const urlId = params.get('id');
      if (urlId) {
        setSelectedHouseholdId(urlId);
      }
    }
  }, []);

  // Sync selected household to URL without triggering a full page reload
  const handleSelectHousehold = (hhId: string | null) => {
    setSelectedHouseholdId(hhId);
    setDismissedDetailError(false);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (hhId) {
        url.searchParams.set('id', hhId);
      } else {
        url.searchParams.delete('id');
      }
      window.history.pushState({}, '', url.toString());
    }
  };

  // Debounce search query by 250ms for responsive typing without request spam
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  // Fast reset action for search input and query
  const handleClearSearch = () => {
    setSearch('');
    setDebouncedSearch('');
  };

  // Handle Household Creation
  const handleCreateHousehold = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedCode = householdCode.trim();
    const trimmedAddress = address.trim();

    if (!trimmedCode && !trimmedAddress) {
      setFormError('Please provide at least a household code or an address.');
      return;
    }

    if (trimmedCode.length > 50) {
      setFormError('Household code must not exceed 50 characters.');
      return;
    }

    if (trimmedAddress.length > 1000) {
      setFormError('Address must not exceed 1000 characters.');
      return;
    }

    if (!session?.accessToken) {
      setFormError('Authentication required. Please sign in again.');
      return;
    }

    try {
      setIsSubmitting(true);
      const createdHousehold = await createHouseholdMutation.mutateAsync({
        householdCode: trimmedCode || undefined,
        address: trimmedAddress || undefined,
      });

      setSuccessMessage(
        `Household ${createdHousehold.householdCode || 'record'} added successfully to ${villageName}.`
      );

      setHouseholdCode('');
      setAddress('');
      setIsModalOpen(false);

      setTimeout(() => {
        setSuccessMessage(null);
      }, 5000);
    } catch (err: any) {
      setFormError(err.message || 'Failed to create household. Please verify the information.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Beneficiary Registration Submission
  const handleRegisterBeneficiary = async (e: React.FormEvent) => {
    e.preventDefault();
    setBeneficiaryFormError(null);

    const trimmedName = beneficiaryFullName.trim();

    if (!trimmedName) {
      setBeneficiaryFormError('Beneficiary full name is required.');
      return;
    }

    if (trimmedName.length > 255) {
      setBeneficiaryFormError('Full name must not exceed 255 characters.');
      return;
    }

    if (beneficiaryDateOfBirth) {
      const birthDate = new Date(beneficiaryDateOfBirth);
      if (isNaN(birthDate.getTime())) {
        setBeneficiaryFormError('Please enter a valid date of birth.');
        return;
      }
      if (birthDate > new Date()) {
        setBeneficiaryFormError('Date of birth cannot be in the future.');
        return;
      }
    }

    if (!selectedHouseholdId || !session?.accessToken) {
      setBeneficiaryFormError('Authentication required or no household selected.');
      return;
    }

    try {
      setIsSubmittingBeneficiary(true);

      const newBeneficiary = await createBeneficiaryMutation.mutateAsync({
        fullName: trimmedName,
        gender: beneficiaryGender || undefined,
        dateOfBirth: beneficiaryDateOfBirth || undefined,
      });

      setBeneficiarySuccessMessage(`${newBeneficiary.fullName} registered successfully.`);

      // Reset form and close modal
      setBeneficiaryFullName('');
      setBeneficiaryGender('Female');
      setBeneficiaryDateOfBirth('');
      setIsBeneficiaryModalOpen(false);

      setTimeout(() => {
        setBeneficiarySuccessMessage(null);
      }, 5000);
    } catch (err: any) {
      setBeneficiaryFormError(err.message || 'Failed to register beneficiary. Please verify details.');
    } finally {
      setIsSubmittingBeneficiary(false);
    }
  };

  // Open Edit Household Modal pre-populated with current values
  const handleOpenEditModal = () => {
    if (!selectedHousehold) return;
    setEditHouseholdCode(selectedHousehold.householdCode || '');
    setEditAddress(selectedHousehold.address || '');
    setEditFormError(null);
    setIsEditModalOpen(true);
  };

  // Handle Household Edit Submission
  const handleUpdateHousehold = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditFormError(null);

    const trimmedCode = editHouseholdCode.trim();
    const trimmedAddress = editAddress.trim();

    if (!trimmedCode && !trimmedAddress) {
      setEditFormError('Please provide at least a household code or an address.');
      return;
    }

    if (trimmedCode.length > 50) {
      setEditFormError('Household code must not exceed 50 characters.');
      return;
    }

    if (trimmedAddress.length > 1000) {
      setEditFormError('Address must not exceed 1000 characters.');
      return;
    }

    if (!selectedHouseholdId || !session?.accessToken) {
      setEditFormError('Authentication required or no household selected.');
      return;
    }

    // Check if anything actually changed
    const currentCode = (selectedHousehold?.householdCode || '').trim();
    const currentAddr = (selectedHousehold?.address || '').trim();
    if (trimmedCode === currentCode && trimmedAddress === currentAddr) {
      setIsEditModalOpen(false);
      return;
    }

    try {
      setIsSubmittingEdit(true);

      await updateHouseholdMutation.mutateAsync({
        householdCode: trimmedCode || undefined,
        address: trimmedAddress || undefined,
      });

      setEditSuccessMessage('Household details updated successfully.');
      setIsEditModalOpen(false);

      setTimeout(() => {
        setEditSuccessMessage(null);
      }, 5000);
    } catch (err: any) {
      setEditFormError(err.message || 'Failed to update household details.');
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW: Household Details & Beneficiaries List
  // ═══════════════════════════════════════════════════════════════════════════
  if (selectedHouseholdId) {
    return (
      <div className="p-5 sm:p-8 max-w-3xl mx-auto w-full space-y-6">
        {/* Navigation Breadcrumb / Back Action */}
        <motion.div
          variants={fadeInUp}
          initial="hidden"
          animate="visible"
          className="flex items-center justify-between pb-3 border-b border-canvas-border"
        >
          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={() => handleSelectHousehold(null)}
            className="inline-flex items-center gap-2 text-sm font-medium text-forest-800 hover:text-forest-900 transition-colors"
          >
            <ArrowLeftIcon size={16} />
            <span>Back to Households</span>
          </motion.button>
          <div className="flex items-center gap-1.5 text-xs text-earth-muted">
            <MapPinIcon size={12} className="text-forest-700" />
            <span>{villageName}</span>
          </div>
        </motion.div>

        {/* Success Banner */}
        <AnimatePresence>
          {(beneficiarySuccessMessage || editSuccessMessage) && (
            <motion.div
              variants={bannerVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="p-3.5 rounded-md bg-forest-50 border border-forest-200 text-xs text-forest-900 flex items-center justify-between shadow-xs"
            >
              <div className="flex items-center gap-2">
                <CheckCircleIcon size={16} className="text-forest-700 shrink-0" />
                <span>{beneficiarySuccessMessage || editSuccessMessage}</span>
              </div>
              <button
                onClick={() => {
                  setBeneficiarySuccessMessage(null);
                  setEditSuccessMessage(null);
                }}
                className="p-1 text-forest-700 hover:text-forest-900 rounded"
                aria-label="Dismiss banner"
              >
                <XIcon size={14} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Detail Error Banner when household is loaded */}
        <AnimatePresence>
          {detailError && selectedHousehold && (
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
                <span>{detailError}</span>
              </div>
              <button
                onClick={() => setDismissedDetailError(true)}
                className="p-1 text-negative hover:opacity-80 rounded"
                aria-label="Dismiss error"
              >
                <XIcon size={14} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Loading Detail State */}
        {loadingDetail && !selectedHousehold ? (
          <div className="py-20 text-center text-sm text-earth-muted space-y-2">
            <div className="w-5 h-5 border-2 border-forest-800 border-t-transparent rounded-full animate-spin mx-auto" />
            <p>Loading household records…</p>
          </div>
        ) : detailError && !selectedHousehold ? (
          <div className="p-6 bg-canvas-card border border-canvas-border rounded-xl text-center space-y-3">
            <AlertCircleIcon size={24} className="text-negative mx-auto" />
            <p className="text-sm font-medium text-negative">{detailError}</p>
            <button
              type="button"
              onClick={() => handleSelectHousehold(null)}
              className="inline-flex items-center gap-1.5 h-8 px-3 bg-canvas-raised text-earth-secondary text-xs font-medium rounded-md hover:bg-canvas-border transition-colors"
            >
              Return to households
            </button>
          </div>
        ) : selectedHousehold ? (
          <div className="space-y-6">
            {/* Household Summary Card */}
            <motion.div
              variants={fadeInUp}
              initial="hidden"
              animate="visible"
              className="p-5 bg-canvas-card border border-canvas-border rounded-xl space-y-4"
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-canvas-border">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-base font-semibold text-forest-800">
                      {selectedHousehold.householdCode || 'Household Record'}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded bg-forest-100 text-forest-900 font-medium">
                      Active
                    </span>
                  </div>
                  <p className="text-xs text-earth-muted">
                    Registered on {formatDate(selectedHousehold.createdAt)}
                  </p>
                </div>

                {/* Top-Right Edit Household Action */}
                <motion.button
                  whileTap={{ scale: 0.95 }}
                  type="button"
                  onClick={handleOpenEditModal}
                  className="inline-flex items-center gap-1.5 h-8 px-3 bg-canvas-ground hover:bg-canvas-raised border border-canvas-border text-[#252923] text-xs font-medium rounded-md transition-colors shadow-xs active:scale-[0.98] shrink-0"
                  aria-label="Edit household details"
                >
                  <EditIcon size={13} className="text-forest-700" />
                  <span>Edit Household</span>
                </motion.button>
              </div>

              {/* Members and Visits Count */}
              <div className="flex items-center gap-4 text-xs text-earth-secondary">
                <div className="flex items-center gap-1.5">
                  <UsersIcon size={14} className="text-forest-700" />
                  <span>{selectedHousehold.beneficiaries?.length || 0} Members</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CalendarClockIcon size={14} className="text-forest-700" />
                  <span>{selectedHousehold._count?.visits || 0} Visits</span>
                </div>
              </div>

              {/* Address / Location Landmark */}
              <div className="flex items-start gap-2.5">
                <MapPinIcon size={16} className="text-forest-700 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <span className="text-xs font-medium text-earth-muted uppercase tracking-wider">
                    Location & Landmark
                  </span>
                  <p className="text-sm text-[#252923]">
                    {selectedHousehold.address || 'No landmark specified for this dwelling'}
                  </p>
                </div>
              </div>
            </motion.div>

            {/* ─── Beneficiaries Section ─── */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-medium text-[#252923]">Beneficiary Members</h2>
                  <p className="text-xs text-earth-muted">
                    Family members registered under this household
                  </p>
                </div>

                <motion.button
                  whileTap={{ scale: 0.96 }}
                  type="button"
                  onClick={() => {
                    setBeneficiaryFormError(null);
                    setIsBeneficiaryModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 h-8 px-3 bg-forest-800 text-white text-xs font-medium rounded-md hover:bg-forest-900 active:scale-[0.98] transition-colors"
                >
                  <PlusIcon size={14} />
                  <span>Add Beneficiary</span>
                </motion.button>
              </div>

              {/* Beneficiaries Content */}
              {!selectedHousehold.beneficiaries || selectedHousehold.beneficiaries.length === 0 ? (
                <motion.div
                  variants={fadeInUp}
                  initial="hidden"
                  animate="visible"
                  className="py-12 bg-canvas-card border border-canvas-border rounded-xl text-center space-y-3"
                >
                  <div className="w-10 h-10 mx-auto rounded-full bg-canvas-raised flex items-center justify-center">
                    <UsersIcon size={18} className="text-earth-muted" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-earth-secondary">
                      No beneficiaries registered in this household yet
                    </p>
                    <p className="text-xs text-earth-muted max-w-sm mx-auto">
                      Add family members to document visits, checkups, and schedule maternal or immunization follow-ups.
                    </p>
                  </div>
                  <motion.button
                    whileTap={{ scale: 0.96 }}
                    type="button"
                    onClick={() => {
                      setBeneficiaryFormError(null);
                      setIsBeneficiaryModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 h-8 px-3.5 bg-forest-800 text-white text-xs font-medium rounded-md hover:bg-forest-900 transition-colors"
                  >
                    <PlusIcon size={14} />
                    <span>Register first beneficiary</span>
                  </motion.button>
                </motion.div>
              ) : (
                <motion.div
                  variants={staggerContainer(0.04, 0.02)}
                  initial="hidden"
                  animate="visible"
                  className="divide-y divide-canvas-border bg-canvas-card border border-canvas-border rounded-xl overflow-hidden"
                >
                  {selectedHousehold.beneficiaries.map((b) => {
                    const age = formatAge(b.dateOfBirth);
                    return (
                      <motion.div
                        key={b.id}
                        variants={listItemVariants}
                        whileHover={{ x: 2 }}
                        transition={transitions.springSnappy}
                        className="p-4 flex items-center justify-between gap-4 hover:bg-canvas-raised/50 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {/* Avatar Circle with Initial */}
                          <div className="w-9 h-9 rounded-full bg-forest-100 border border-forest-200 text-forest-800 flex items-center justify-center text-xs font-semibold shrink-0">
                            {b.fullName.charAt(0).toUpperCase()}
                          </div>

                          <div className="min-w-0 space-y-0.5">
                            <p className="text-sm font-medium text-[#252923] truncate">
                              {b.fullName}
                            </p>
                            <div className="flex items-center gap-2 text-xs text-earth-muted flex-wrap">
                              {b.gender && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] bg-canvas-raised text-earth-secondary font-medium">
                                  {b.gender}
                                </span>
                              )}
                              {b.dateOfBirth && (
                                <span>
                                  DOB: {formatDate(b.dateOfBirth)}
                                  {age && <span className="text-forest-800 font-medium ml-1">({age})</span>}
                                </span>
                              )}
                              {!b.dateOfBirth && !b.gender && <span>Details pending</span>}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="text-[11px] text-earth-muted block">
                            {b.createdAt ? `Added ${formatDate(b.createdAt)}` : 'Registered member'}
                          </span>
                        </div>
                      </motion.div>
                    );
                  })}
                </motion.div>
              )}
            </div>
          </div>
        ) : null}

        {/* ─── Add Beneficiary Modal Dialog with AnimatePresence ─── */}
        <AnimatePresence>
          {isBeneficiaryModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <motion.div
                variants={modalBackdropVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
                className="fixed inset-0 bg-earth-primary/20 backdrop-blur-xs"
                onClick={() => !isSubmittingBeneficiary && setIsBeneficiaryModalOpen(false)}
                aria-hidden="true"
              />

              <motion.div
                variants={modalContentVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
                role="dialog"
                aria-modal="true"
                aria-labelledby="beneficiary-modal-title"
                className="relative z-10 w-full max-w-md rounded-xl bg-canvas-card border border-canvas-border p-6 shadow-md space-y-5"
              >
                {/* Header */}
                <div className="flex items-center justify-between pb-3 border-b border-canvas-border">
                  <div>
                    <h2 id="beneficiary-modal-title" className="text-lg font-medium text-[#252923] tracking-tight">
                      Add Beneficiary
                    </h2>
                    <div className="flex items-center gap-1.5 text-xs text-earth-muted mt-0.5">
                      <BuildingIcon size={12} className="text-forest-700" />
                      <span>
                        Household: {selectedHousehold?.householdCode || 'Selected Dwelling'}
                      </span>
                    </div>
                  </div>
                  <motion.button
                    whileTap={{ scale: 0.92 }}
                    type="button"
                    onClick={() => !isSubmittingBeneficiary && setIsBeneficiaryModalOpen(false)}
                    disabled={isSubmittingBeneficiary}
                    className="p-1.5 text-earth-muted hover:text-earth-primary rounded-md hover:bg-canvas-raised transition-colors disabled:opacity-50"
                    aria-label="Close dialog"
                  >
                    <XIcon size={18} />
                  </motion.button>
                </div>

                {/* Form */}
                <form onSubmit={handleRegisterBeneficiary} className="space-y-4" noValidate>
                  {/* Error Banner */}
                  <AnimatePresence>
                    {beneficiaryFormError && (
                      <motion.div
                        variants={bannerVariants}
                        initial="hidden"
                        animate="visible"
                        exit="exit"
                        role="alert"
                        className="p-3 rounded-md bg-[#fef2f2] border border-[#fecaca] text-sm text-negative leading-snug flex items-start gap-2"
                      >
                        <AlertCircleIcon size={16} className="text-negative shrink-0 mt-0.5" />
                        <span>{beneficiaryFormError}</span>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Full Name Field (Required) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor="modal-beneficiary-name" className="block text-sm font-medium text-[#252923]">
                        Full Name <span className="text-negative">*</span>
                      </label>
                      <span className="text-xs text-earth-muted">Required</span>
                    </div>
                    <input
                      id="modal-beneficiary-name"
                      type="text"
                      required
                      maxLength={255}
                      value={beneficiaryFullName}
                      onChange={(e) => setBeneficiaryFullName(e.target.value)}
                      placeholder="e.g. M. Anasuya or Lakshmi"
                      disabled={isSubmittingBeneficiary}
                      className="w-full h-10 px-3 text-sm bg-canvas-ground border border-canvas-border rounded-md text-[#252923] placeholder:text-[#8A8A80] focus:border-forest-700 focus:ring-1 focus:ring-forest-700 caret-forest-800 transition-colors duration-120 disabled:opacity-50"
                    />
                  </div>

                  {/* Gender Field (Optional) */}
                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium text-[#252923]">
                      Gender <span className="text-xs font-normal text-earth-muted">(Optional)</span>
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {(['Female', 'Male', 'Other'] as const).map((genderOption) => {
                        const isChecked = beneficiaryGender === genderOption;
                        return (
                          <motion.button
                            key={genderOption}
                            type="button"
                            whileTap={{ scale: 0.96 }}
                            onClick={() => setBeneficiaryGender(isChecked ? '' : genderOption)}
                            disabled={isSubmittingBeneficiary}
                            className={`relative h-9 text-xs font-medium rounded-md border transition-colors duration-120 overflow-hidden ${
                              isChecked
                                ? 'border-forest-700 text-forest-900 font-semibold shadow-xs'
                                : 'border-canvas-border bg-canvas-ground text-earth-secondary hover:bg-canvas-raised'
                            } disabled:opacity-50`}
                          >
                            {isChecked && (
                              <motion.div
                                layoutId="beneficiaryGenderIndicator"
                                className="absolute inset-0 bg-forest-100"
                                transition={transitions.springSnappy}
                              />
                            )}
                            <span className="relative z-10">{genderOption}</span>
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Date of Birth Field (Optional) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor="modal-beneficiary-dob" className="block text-sm font-medium text-[#252923]">
                        Date of Birth
                      </label>
                      <span className="text-xs text-earth-muted">Optional</span>
                    </div>
                    <input
                      id="modal-beneficiary-dob"
                      type="date"
                      max={new Date().toISOString().split('T')[0]}
                      value={beneficiaryDateOfBirth}
                      onChange={(e) => setBeneficiaryDateOfBirth(e.target.value)}
                      disabled={isSubmittingBeneficiary}
                      className="w-full h-10 px-3 text-sm bg-canvas-ground border border-canvas-border rounded-md text-[#252923] placeholder:text-[#8A8A80] focus:border-forest-700 focus:ring-1 focus:ring-forest-700 caret-forest-800 transition-colors duration-120 disabled:opacity-50"
                    />
                    <p className="text-[11px] text-earth-muted">
                      Used for age verification, ANC/PNC scheduling, and immunization records.
                    </p>
                  </div>

                  {/* Actions */}
                  <div className="pt-2 flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => setIsBeneficiaryModalOpen(false)}
                      disabled={isSubmittingBeneficiary}
                      className="h-9 px-4 text-sm font-medium text-earth-secondary hover:text-earth-primary rounded-md hover:bg-canvas-raised transition-colors duration-120 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <motion.button
                      whileTap={{ scale: 0.98 }}
                      type="submit"
                      disabled={isSubmittingBeneficiary}
                      className="inline-flex items-center gap-2 h-9 px-4 bg-forest-800 text-white text-sm font-medium rounded-md hover:bg-forest-900 active:scale-[0.98] transition-colors duration-120 disabled:opacity-50 disabled:pointer-events-none"
                    >
                      {isSubmittingBeneficiary ? (
                        <>
                          <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          <span>Saving beneficiary…</span>
                        </>
                      ) : (
                        <span>Save beneficiary</span>
                      )}
                    </motion.button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* ─── Edit Household Modal Dialog with AnimatePresence ─── */}
        <AnimatePresence>
          {isEditModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <motion.div
                variants={modalBackdropVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
                className="fixed inset-0 bg-earth-primary/20 backdrop-blur-xs"
                onClick={() => !isSubmittingEdit && setIsEditModalOpen(false)}
                aria-hidden="true"
              />

              <motion.div
                variants={modalContentVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
                role="dialog"
                aria-modal="true"
                aria-labelledby="edit-hh-headline"
                className="relative z-10 w-full max-w-md rounded-xl bg-canvas-card border border-canvas-border p-6 shadow-md space-y-5"
              >
                {/* Header */}
                <div className="flex items-center justify-between pb-3 border-b border-canvas-border">
                  <div>
                    <h2 id="edit-hh-headline" className="text-lg font-medium text-[#252923] tracking-tight">
                      Edit Household
                    </h2>
                    <div className="flex items-center gap-1.5 text-xs text-earth-muted mt-0.5">
                      <MapPinIcon size={12} className="text-forest-700" />
                      <span>{villageName} Village Registry</span>
                    </div>
                  </div>
                  <motion.button
                    whileTap={{ scale: 0.92 }}
                    type="button"
                    onClick={() => !isSubmittingEdit && setIsEditModalOpen(false)}
                    disabled={isSubmittingEdit}
                    className="p-1.5 text-earth-muted hover:text-earth-primary rounded-md hover:bg-canvas-raised transition-colors disabled:opacity-50"
                    aria-label="Close dialog"
                  >
                    <XIcon size={18} />
                  </motion.button>
                </div>

                {/* Form */}
                <form onSubmit={handleUpdateHousehold} className="space-y-4" noValidate>
                  {/* Form Error Banner */}
                  <AnimatePresence>
                    {editFormError && (
                      <motion.div
                        variants={bannerVariants}
                        initial="hidden"
                        animate="visible"
                        exit="exit"
                        role="alert"
                        className="p-3 rounded-md bg-[#fef2f2] border border-[#fecaca] text-sm text-negative leading-snug flex items-start gap-2"
                      >
                        <AlertCircleIcon size={16} className="text-negative shrink-0 mt-0.5" />
                        <span>{editFormError}</span>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Household Code Field */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor="modal-edit-hh-code" className="block text-sm font-medium text-[#252923]">
                        Household Code / Number
                      </label>
                      <span className="text-xs text-earth-muted">Max 50 chars</span>
                    </div>
                    <input
                      id="modal-edit-hh-code"
                      type="text"
                      maxLength={50}
                      value={editHouseholdCode}
                      onChange={(e) => setEditHouseholdCode(e.target.value)}
                      placeholder="e.g. HH-043 or Ward 4/12"
                      disabled={isSubmittingEdit}
                      className="w-full h-10 px-3 text-sm bg-canvas-ground border border-canvas-border rounded-md text-[#252923] placeholder:text-[#8A8A80] focus:border-forest-700 focus:ring-1 focus:ring-forest-700 caret-forest-800 transition-colors duration-120 disabled:opacity-50 disabled:bg-canvas-raised"
                    />
                  </div>

                  {/* Address / Location Details Field */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor="modal-edit-hh-address" className="block text-sm font-medium text-[#252923]">
                        Address / Dwelling Landmarks
                      </label>
                      <span className="text-xs text-earth-muted">Max 1000 chars</span>
                    </div>
                    <textarea
                      id="modal-edit-hh-address"
                      rows={3}
                      maxLength={1000}
                      value={editAddress}
                      onChange={(e) => setEditAddress(e.target.value)}
                      placeholder="e.g. House No. 2-15, Near Gram Panchayat Office, North Lane"
                      disabled={isSubmittingEdit}
                      className="w-full p-3 text-sm bg-canvas-ground border border-canvas-border rounded-md text-[#252923] placeholder:text-[#8A8A80] focus:border-forest-700 focus:ring-1 focus:ring-forest-700 caret-forest-800 transition-colors duration-120 resize-none disabled:opacity-50 disabled:bg-canvas-raised"
                    />
                  </div>

                  {/* Data Preservation Note */}
                  <div className="p-3 rounded-md bg-canvas-raised border border-canvas-border text-xs text-earth-muted leading-relaxed">
                    <span className="font-medium text-earth-secondary">Data Preservation:</span> Village assignment and linked beneficiaries remain completely preserved.
                  </div>

                  {/* Action Buttons */}
                  <div className="pt-2 flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => setIsEditModalOpen(false)}
                      disabled={isSubmittingEdit}
                      className="h-9 px-4 text-sm font-medium text-earth-secondary hover:text-earth-primary rounded-md hover:bg-canvas-raised transition-colors duration-120 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <motion.button
                      whileTap={{ scale: 0.98 }}
                      type="submit"
                      disabled={isSubmittingEdit}
                      className="inline-flex items-center gap-2 h-9 px-4 bg-forest-800 text-white text-sm font-medium rounded-md hover:bg-forest-900 active:scale-[0.98] transition-colors duration-120 disabled:opacity-50 disabled:pointer-events-none"
                    >
                      {isSubmittingEdit ? (
                        <>
                          <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          <span>Saving changes…</span>
                        </>
                      ) : (
                        <span>Save changes</span>
                      )}
                    </motion.button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW: Households List Overview
  // ═══════════════════════════════════════════════════════════════════════════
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
          <h1 className="text-xl font-medium text-[#252923] tracking-tight">Households</h1>
          <div className="flex items-center gap-1.5 text-xs text-earth-muted mt-0.5">
            <MapPinIcon size={12} className="text-forest-700" />
            <span>{villageName} Village Registry</span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Search Box */}
          <div className="relative flex-1 sm:w-64">
            <SearchIcon size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-earth-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code or address…"
              aria-label="Search households by code or address"
              className="w-full h-9 pl-9 pr-8 text-sm bg-canvas-ground border border-canvas-border rounded-md text-[#252923] placeholder:text-[#8A8A80] focus:border-forest-700 focus:ring-1 focus:ring-forest-700 caret-forest-800 transition-colors duration-120"
            />
            {loading && search ? (
              <div className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 border-2 border-forest-700 border-t-transparent rounded-full animate-spin" />
            ) : (
              <AnimatePresence>
                {search ? (
                  <motion.button
                    key="clear-search-btn"
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.8 }}
                    transition={{ duration: 0.15 }}
                    whileTap={{ scale: 0.9 }}
                    type="button"
                    onClick={handleClearSearch}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-earth-muted hover:text-earth-primary rounded"
                    aria-label="Clear search query"
                  >
                    <XIcon size={14} />
                  </motion.button>
                ) : null}
              </AnimatePresence>
            )}
          </div>

          {/* Add Household Trigger */}
          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={() => {
              setFormError(null);
              setIsModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 h-9 px-3 bg-forest-800 text-white text-sm font-medium rounded-md hover:bg-forest-900 active:scale-[0.98] transition-colors duration-120 shrink-0 shadow-xs"
          >
            <PlusIcon size={16} />
            <span className="hidden sm:inline">Add household</span>
          </motion.button>
        </div>
      </motion.div>

      {/* ─── Success Notification Banner ─── */}
      <AnimatePresence>
        {successMessage && (
          <motion.div
            variants={bannerVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="p-3.5 rounded-md bg-forest-50 border border-forest-200 text-xs text-forest-900 flex items-center justify-between shadow-xs"
          >
            <div className="flex items-center gap-2">
              <CheckCircleIcon size={16} className="text-forest-700 shrink-0" />
              <span>{successMessage}</span>
            </div>
            <button
              onClick={() => setSuccessMessage(null)}
              className="p-1 text-forest-700 hover:text-forest-900 rounded"
              aria-label="Dismiss banner"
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
              onClick={() => refetchHouseholds()}
              className="px-2.5 py-1 bg-white border border-[#fecaca] text-negative text-xs font-medium rounded hover:bg-red-50 transition-colors"
            >
              Retry
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── Content Area ─── */}
      <AnimatePresence mode="wait">
        {loading && households.length === 0 ? (
          <motion.div
            key="loading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="py-16 text-center text-sm text-earth-muted space-y-2"
          >
            <div className="w-5 h-5 border-2 border-forest-800 border-t-transparent rounded-full animate-spin mx-auto" />
            <p>{debouncedSearch ? 'Searching registry…' : 'Loading households…'}</p>
          </motion.div>
        ) : households.length === 0 ? (
          debouncedSearch.trim() ? (
            /* Search Empty State */
            <motion.div
              key="search-empty"
              variants={fadeInUp}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="py-16 bg-canvas-card border border-canvas-border rounded-xl text-center space-y-3 p-6"
            >
              <div className="w-12 h-12 mx-auto rounded-full bg-canvas-raised flex items-center justify-center">
                <SearchIcon size={20} className="text-earth-muted" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-earth-secondary">No matching households found</p>
                <p className="text-xs text-earth-muted max-w-sm mx-auto">
                  No households in {villageName} matched &ldquo;{debouncedSearch.trim()}&rdquo;. Check the household code or address spelling.
                </p>
              </div>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 bg-canvas-ground hover:bg-canvas-raised border border-canvas-border text-[#252923] text-xs font-medium rounded-md transition-colors shadow-xs"
                >
                  <XIcon size={13} className="text-forest-700" />
                  <span>Clear search</span>
                </button>
              </div>
            </motion.div>
          ) : (
            /* Global Registry Empty State */
            <motion.div
              key="global-empty"
              variants={fadeInUp}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="py-20 bg-canvas-card border border-canvas-border rounded-xl text-center space-y-3"
            >
              <div className="w-12 h-12 mx-auto rounded-full bg-canvas-raised flex items-center justify-center">
                <UsersIcon size={20} className="text-earth-muted" />
              </div>
              <p className="text-sm font-medium text-earth-secondary">No households yet</p>
              <p className="text-sm text-earth-muted max-w-xs mx-auto">
                Households are created during voice visits or added manually
              </p>
              <div className="pt-2">
                <motion.button
                  whileTap={{ scale: 0.98 }}
                  type="button"
                  onClick={() => {
                    setFormError(null);
                    setIsModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 h-9 px-4 bg-forest-800 text-white text-sm font-medium rounded-md hover:bg-forest-900 transition-colors"
                >
                  <PlusIcon size={16} />
                  <span>Register first household</span>
                </motion.button>
              </div>
            </motion.div>
          )
        ) : (
          <div key="grid-wrapper" className="space-y-3">
            {debouncedSearch.trim() && (
              <div className="flex items-center justify-between text-xs text-earth-muted px-1">
                <span>
                  Found {households.length} {households.length === 1 ? 'household' : 'households'} matching &ldquo;{debouncedSearch.trim()}&rdquo;
                </span>
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="text-forest-800 hover:underline font-medium"
                >
                  Clear filter
                </button>
              </div>
            )}
            <motion.div
              variants={staggerContainer(0.04, 0.02)}
              initial="hidden"
              animate="visible"
              className="grid grid-cols-1 sm:grid-cols-2 gap-3"
            >
              {households.map((hh) => (
                <motion.div
                  key={hh.id}
                  layout="position"
                  variants={listItemVariants}
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.99 }}
                  transition={transitions.springSmooth}
                  onClick={() => handleSelectHousehold(hh.id)}
                  className="p-4 bg-canvas-card border border-canvas-border rounded-lg space-y-2 hover:border-forest-600 hover:shadow-xs transition-all cursor-pointer group"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-sm font-medium text-forest-800 group-hover:underline">
                      {hh.householdCode || 'Household'}
                    </span>
                    <span className="text-xs text-earth-muted tabular-nums">
                      {hh._count?.beneficiaries || 0} members
                    </span>
                  </div>

                  <div>
                    <p className="text-sm text-earth-secondary truncate">
                      {hh.address || 'Address pending'}
                    </p>
                  </div>

                  {hh.beneficiaries && hh.beneficiaries.length > 0 ? (
                    <div className="pt-2 border-t border-canvas-border flex flex-wrap gap-1.5">
                      {hh.beneficiaries.slice(0, 3).map((b) => (
                        <span
                          key={b.id}
                          className="text-xs px-2 py-0.5 rounded bg-canvas-raised text-earth-secondary truncate max-w-[140px]"
                        >
                          {b.fullName}
                        </span>
                      ))}
                      {hh.beneficiaries.length > 3 && (
                        <span className="text-xs px-1.5 py-0.5 text-earth-muted">
                          +{hh.beneficiaries.length - 3} more
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="pt-2 border-t border-canvas-border">
                      <span className="text-xs text-earth-muted">No members registered yet</span>
                    </div>
                  )}
                </motion.div>
              ))}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ─── Add Household Modal Dialog with AnimatePresence ─── */}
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
              aria-labelledby="modal-headline"
              className="relative z-10 w-full max-w-md rounded-xl bg-canvas-card border border-canvas-border p-6 shadow-md space-y-5"
            >
              {/* Header */}
              <div className="flex items-center justify-between pb-3 border-b border-canvas-border">
                <div>
                  <h2 id="modal-headline" className="text-lg font-medium text-[#252923] tracking-tight">
                    Add New Household
                  </h2>
                  <div className="flex items-center gap-1.5 text-xs text-earth-muted mt-0.5">
                    <MapPinIcon size={12} className="text-forest-700" />
                    <span>Assigned to {villageName}</span>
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

              {/* Form */}
              <form onSubmit={handleCreateHousehold} className="space-y-4" noValidate>
                {/* Form Error Banner */}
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

                {/* Household Code Field */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="modal-hh-code" className="block text-sm font-medium text-[#252923]">
                      Household Code / Number
                    </label>
                    <span className="text-xs text-earth-muted">Optional (e.g. HH-043)</span>
                  </div>
                  <input
                    id="modal-hh-code"
                    type="text"
                    maxLength={50}
                    value={householdCode}
                    onChange={(e) => setHouseholdCode(e.target.value)}
                    placeholder="e.g. HH-043 or Ward 4/12"
                    disabled={isSubmitting}
                    className="w-full h-10 px-3 text-sm bg-canvas-ground border border-canvas-border rounded-md text-[#252923] placeholder:text-[#8A8A80] focus:border-forest-700 focus:ring-1 focus:ring-forest-700 caret-forest-800 transition-colors duration-120 disabled:opacity-50 disabled:bg-canvas-raised"
                  />
                </div>

                {/* Address / Location Details Field */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="modal-hh-address" className="block text-sm font-medium text-[#252923]">
                      Address / Dwelling Landmarks
                    </label>
                    <span className="text-xs text-earth-muted">Street or house details</span>
                  </div>
                  <textarea
                    id="modal-hh-address"
                    rows={3}
                    maxLength={1000}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="e.g. House No. 2-15, Near Gram Panchayat Office, North Lane"
                    disabled={isSubmitting}
                    className="w-full p-3 text-sm bg-canvas-ground border border-canvas-border rounded-md text-[#252923] placeholder:text-[#8A8A80] focus:border-forest-700 focus:ring-1 focus:ring-forest-700 caret-forest-800 transition-colors duration-120 resize-none disabled:opacity-50 disabled:bg-canvas-raised"
                  />
                </div>

                {/* Info note */}
                <div className="p-3 rounded-md bg-canvas-raised border border-canvas-border text-xs text-earth-muted leading-relaxed">
                  <span className="font-medium text-earth-secondary">Data Integrity:</span> This household will be permanently bound to your assigned village. Beneficiary members can be linked after creation.
                </div>

                {/* Action Buttons */}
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
                    disabled={isSubmitting}
                    className="inline-flex items-center gap-2 h-9 px-4 bg-forest-800 text-white text-sm font-medium rounded-md hover:bg-forest-900 active:scale-[0.98] transition-colors duration-120 disabled:opacity-50 disabled:pointer-events-none"
                  >
                    {isSubmitting ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Saving household…</span>
                      </>
                    ) : (
                      <span>Save household</span>
                    )}
                  </motion.button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
