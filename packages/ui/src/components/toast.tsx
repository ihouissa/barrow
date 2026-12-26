import * as ToastPrimitive from '@radix-ui/react-toast';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react';
import * as React from 'react';
import { cn } from '../lib/cn';
import { transition } from '../lib/motion';
import { IconButton } from './button';
import { TooltipProvider } from './overlay';

export type ToastTone = 'neutral' | 'success' | 'info' | 'warning' | 'danger';

export interface ToastOptions {
  title: React.ReactNode;
  description?: React.ReactNode;
  tone?: ToastTone;
  /** ms before auto-dismiss. Default 5000, danger 8000. Use Infinity to keep it until dismissed. */
  duration?: number;
  action?: { label: string; onClick: () => void };
}
interface ToastItem extends ToastOptions {
  id: string;
}
interface ToastApi {
  toast: (options: ToastOptions) => string;
  dismiss: (id: string) => void;
}

const ToastContext = React.createContext<ToastApi | null>(null);

/** Imperative toasts from anywhere under <UiProvider>. */
export function useToast(): ToastApi {
  const ctx = React.useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <UiProvider> (or <ToastProvider>)');
  return ctx;
}

const toneStyle: Record<ToastTone, { icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }> | null; colour: string }> = {
  neutral: { icon: null, colour: '' },
  success: { icon: CircleCheck, colour: 'text-success-tint-fg' },
  info: { icon: Info, colour: 'text-info-tint-fg' },
  warning: { icon: TriangleAlert, colour: 'text-warning-tint-fg' },
  danger: { icon: CircleAlert, colour: 'text-danger-tint-fg' },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([]);
  const dismiss = React.useCallback((id: string) => setItems((list) => list.filter((t) => t.id !== id)), []);
  const toast = React.useCallback((options: ToastOptions) => {
    const id = Math.random().toString(36).slice(2);
    setItems((list) => [...list, { id, ...options }]);
    return id;
  }, []);
  const api = React.useMemo(() => ({ toast, dismiss }), [toast, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      <ToastPrimitive.Provider swipeDirection="right" label="Notifications">
        {children}
        <AnimatePresence>
          {items.map((t) => {
            const tone = t.tone ?? 'neutral';
            const Icon = toneStyle[tone].icon;
            return (
              <ToastPrimitive.Root
                key={t.id}
                asChild
                type={tone === 'danger' ? 'foreground' : 'background'}
                duration={t.duration ?? (tone === 'danger' ? 8000 : 5000)}
                onOpenChange={(open) => {
                  if (!open) dismiss(t.id);
                }}
              >
                <motion.li
                  layout
                  initial={{ opacity: 0, y: '-40%' }}
                  animate={{ opacity: 1, y: 0, transition: transition.normal }}
                  exit={{ opacity: 0, y: '-40%', transition: transition.fast }}
                  className="pointer-events-auto flex items-start gap-2.5 rounded-lg border border-border bg-surface-overlay p-3 text-fg shadow-lg"
                >
                  {Icon ? <Icon aria-hidden className={cn('mt-0.5 size-icon-md shrink-0', toneStyle[tone].colour)} /> : null}
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <ToastPrimitive.Title className="text-md font-semibold">{t.title}</ToastPrimitive.Title>
                    {t.description ? <ToastPrimitive.Description className="text-sm text-fg-secondary">{t.description}</ToastPrimitive.Description> : null}
                    {t.action ? (
                      <ToastPrimitive.Action altText={t.action.label} asChild>
                        <button type="button" onClick={t.action.onClick} className="mt-1 self-start text-md font-semibold underline underline-offset-2">
                          {t.action.label}
                        </button>
                      </ToastPrimitive.Action>
                    ) : null}
                  </div>
                  <ToastPrimitive.Close asChild>
                    <IconButton label="Dismiss notification" size="sm" className="-mt-1 -mr-2 shrink-0">
                      <X aria-hidden className="size-icon-md" />
                    </IconButton>
                  </ToastPrimitive.Close>
                </motion.li>
              </ToastPrimitive.Root>
            );
          })}
        </AnimatePresence>
        <ToastPrimitive.Viewport className="pointer-events-none fixed top-0 right-0 z-toast m-0 flex w-full max-w-sm list-none flex-col gap-2 p-4 outline-none sm:top-auto sm:bottom-0" />
      </ToastPrimitive.Provider>
    </ToastContext.Provider>
  );
}

/**
 * One provider for the whole kit: Motion (respects prefers-reduced-motion), Radix tooltip delay and toasts.
 * Wrap the app root once.
 */
export function UiProvider({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider delayDuration={300}>
        <ToastProvider>{children}</ToastProvider>
      </TooltipProvider>
    </MotionConfig>
  );
}
