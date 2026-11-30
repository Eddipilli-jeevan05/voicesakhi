import type { Variants } from 'motion/react';
import { transitions } from './tokens';

/**
 * Clean fade in
 */
export const fadeIn: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { duration: transitions.durationNormal, ease: transitions.easeDecelerate },
  },
  exit: {
    opacity: 0,
    transition: { duration: transitions.durationFast, ease: 'easeIn' },
  },
};

/**
 * Subtle upward drift and fade (page header, primary card)
 */
export const fadeInUp: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: transitions.durationNormal, ease: transitions.easeDecelerate },
  },
  exit: {
    opacity: 0,
    y: -8,
    transition: { duration: transitions.durationFast, ease: 'easeIn' },
  },
};

/**
 * Downward fade (drop menus, notification banners)
 */
export const fadeInDown: Variants = {
  hidden: { opacity: 0, y: -8 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: transitions.durationNormal, ease: transitions.easeDecelerate },
  },
  exit: {
    opacity: 0,
    y: -6,
    transition: { duration: transitions.durationFast, ease: 'easeIn' },
  },
};

/**
 * Stagger container for lists, cards, tables
 */
export const staggerContainer = (
  staggerChildren = 0.04,
  delayChildren = 0.02
): Variants => ({
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren,
      delayChildren,
    },
  },
});

/**
 * List item entry and exit (e.g. household cards, beneficiaries, follow-up rows)
 */
export const listItemVariants: Variants = {
  hidden: { opacity: 0, y: 8, scale: 0.99 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: transitions.durationNormal, ease: transitions.easeDecelerate },
  },
  exit: {
    opacity: 0,
    scale: 0.98,
    transition: { duration: transitions.durationFast, ease: 'easeIn' },
  },
};

/**
 * Modal dialog backdrop
 */
export const modalBackdropVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { duration: transitions.durationNormal, ease: transitions.easeDecelerate },
  },
  exit: {
    opacity: 0,
    transition: { duration: transitions.durationFast, ease: 'easeIn' },
  },
};

/**
 * Modal dialog container (subtle scale and translation)
 */
export const modalContentVariants: Variants = {
  hidden: { opacity: 0, scale: 0.97, y: 12 },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: transitions.springSnappy,
  },
  exit: {
    opacity: 0,
    scale: 0.98,
    y: 8,
    transition: { duration: transitions.durationFast, ease: 'easeIn' },
  },
};

/**
 * Mobile drawer backdrop
 */
export const drawerBackdropVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { duration: transitions.durationFast },
  },
  exit: {
    opacity: 0,
    transition: { duration: transitions.durationFast },
  },
};

/**
 * Mobile drawer content (slide from left)
 */
export const drawerContentVariants: Variants = {
  hidden: { x: '-100%' },
  visible: {
    x: 0,
    transition: transitions.springSmooth,
  },
  exit: {
    x: '-100%',
    transition: { duration: transitions.durationNormal, ease: transitions.easeInOutCubic },
  },
};

/**
 * Notification / Alert banner entrance and dismissal
 */
export const bannerVariants: Variants = {
  hidden: { opacity: 0, y: -6, height: 0, marginBottom: 0 },
  visible: {
    opacity: 1,
    y: 0,
    height: 'auto',
    marginBottom: 16,
    transition: { duration: transitions.durationNormal, ease: transitions.easeDecelerate },
  },
  exit: {
    opacity: 0,
    y: -4,
    height: 0,
    marginBottom: 0,
    transition: { duration: transitions.durationFast, ease: 'easeIn' },
  },
};

/**
 * Subtle interactive card hover & tap
 */
export const interactiveCardVariants: Variants = {
  initial: { y: 0, boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)' },
  hover: {
    y: -2,
    boxShadow: '0 4px 12px -2px rgba(15, 76, 55, 0.08), 0 2px 4px -1px rgba(0, 0, 0, 0.04)',
    transition: { duration: 0.16, ease: transitions.easeDecelerate },
  },
  tap: {
    y: 0,
    scale: 0.99,
    boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
    transition: { duration: 0.08 },
  },
};
