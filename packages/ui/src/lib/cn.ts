import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/** Barrow's theme scale, declared so conflicting utilities (rounded-md vs rounded-pill) merge correctly. */
const merge = extendTailwindMerge({
  extend: {
    theme: {
      // Named sizes, so `h-32` replaces `h-control-md` instead of losing to it.
      spacing: ['control-sm', 'control-md', 'control-lg', 'tap', 'topbar', 'tabbar', 'sidebar', 'badge', 'icon-sm', 'icon-md', 'icon-lg', 'check', 'site', 'main', 'answer'],
      radius: ['sm', 'md', 'lg', 'xl', 'pill'],
      shadow: ['sm', 'md', 'lg'],
      text: ['2xs', 'xs', 'sm', 'md', 'lg', 'xl', '2xl', '3xl', 'timer'],
      font: ['sans'],
      ease: ['standard', 'emphasised'],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return merge(clsx(inputs));
}
