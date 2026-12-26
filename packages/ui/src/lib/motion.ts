import type { Transition, Variants } from 'motion/react';
import { motionTokens } from '../tokens.generated';

/** Motion transitions built from the generated motion tokens. Never hand-type a duration. */
export const transition = {
  fast: { duration: motionTokens.duration.fast, ease: motionTokens.ease.standard } satisfies Transition,
  normal: { duration: motionTokens.duration.normal, ease: motionTokens.ease.standard } satisfies Transition,
  slow: { duration: motionTokens.duration.slow, ease: motionTokens.ease.emphasised } satisfies Transition,
};

export const fade: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: transition.normal },
  exit: { opacity: 0, transition: transition.fast },
};

export const scaleIn: Variants = {
  hidden: { opacity: 0, scale: 0.96 },
  visible: { opacity: 1, scale: 1, transition: transition.normal },
  exit: { opacity: 0, scale: 0.96, transition: transition.fast },
};

export type SheetSide = 'right' | 'left' | 'bottom' | 'top';
const offscreen: Record<SheetSide, { x?: string; y?: string }> = {
  right: { x: '100%' },
  left: { x: '-100%' },
  bottom: { y: '100%' },
  top: { y: '-100%' },
};
export const slideIn = (side: SheetSide): Variants => ({
  hidden: { ...offscreen[side] },
  visible: { x: 0, y: 0, transition: transition.slow },
  exit: { ...offscreen[side], transition: transition.normal },
});
