import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronRight, Circle, X } from 'lucide-react';
import * as React from 'react';
import { cn } from '../lib/cn';
import { fade, scaleIn, slideIn, type SheetSide } from '../lib/motion';
import { buttonVariants, IconButton } from './button';

/** Open state that works controlled or uncontrolled, so exit animations can wait on it. */
function useOpenState(openProp: boolean | undefined, defaultOpen: boolean, onOpenChange?: (open: boolean) => void) {
  const [internal, setInternal] = React.useState(defaultOpen);
  const open = openProp ?? internal;
  const setOpen = React.useCallback(
    (next: boolean) => {
      if (openProp === undefined) setInternal(next);
      onOpenChange?.(next);
    },
    [openProp, onOpenChange],
  );
  return [open, setOpen] as const;
}
const OpenContext = React.createContext(false);
const useIsOpen = () => React.useContext(OpenContext);

const overlayClass = 'fixed inset-0 z-overlay bg-scrim';
/** A question can stand on top of an open dialog, so its shade covers that dialog too. */
const questionOverlayClass = 'fixed inset-0 z-modal bg-scrim';
const panelBase = 'pointer-events-auto relative w-full bg-surface-overlay text-fg shadow-lg outline-none';

/* ---------- Dialog ---------- */
export interface DialogProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
}
/** The `Unsaved` marks inside this dialog that are on now, and the field where the person wrote last. */
interface Writing { marks: Set<string>; field: HTMLElement | null }
const WritingContext = React.createContext<Writing | null>(null);

/**
 * Put this inside a Dialog or Sheet where people write. While `when` is true, every way out (Escape, the X, a click outside, a DialogClose)
 * asks first, so one wrong click does not lose the words. Closing it from code, after a save, does not ask. Outside a dialog it does nothing.
 */
export function Unsaved({ when }: { when: boolean }) {
  const writing = React.useContext(WritingContext);
  const id = React.useId();
  React.useEffect(() => {
    if (!writing || !when) return;
    // A click outside takes the focus away before the dialog hears of it, so remember the field now.
    const remember = () => { const on = document.activeElement; if (on instanceof HTMLElement && on.matches('input, textarea')) writing.field = on; };
    remember();
    document.addEventListener('focusin', remember);
    writing.marks.add(id);
    return () => { document.removeEventListener('focusin', remember); writing.marks.delete(id); };
  }, [writing, when, id]);
  return null;
}

export function Dialog({ open: openProp, defaultOpen = false, onOpenChange, children }: DialogProps) {
  const [open, setOpen] = useOpenState(openProp, defaultOpen, onOpenChange);
  const [writing] = React.useState<Writing>(() => ({ marks: new Set(), field: null }));
  const [asking, setAsking] = React.useState(false);
  // A save that ends while the question is open closes both. The next time, start without the question.
  React.useEffect(() => { if (!open) setAsking(false); }, [open]);
  const change = (next: boolean) => (!next && writing.marks.size ? setAsking(true) : setOpen(next));
  return (
    <OpenContext.Provider value={open}>
      <WritingContext.Provider value={writing}>
        <DialogPrimitive.Root open={open} onOpenChange={change}>
          {children}
        </DialogPrimitive.Root>
      </WritingContext.Provider>
      <AlertDialog open={open && asking} onOpenChange={setAsking}>
        {/* There is no trigger to go back to, so go back to where the person was writing. */}
        <AlertDialogContent onCloseAutoFocus={(e) => { e.preventDefault(); writing.field?.focus(); }}>
          <AlertDialogHeader><AlertDialogTitle>Throw away what you wrote?</AlertDialogTitle><AlertDialogDescription>It is not saved yet.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Keep writing</AlertDialogCancel><AlertDialogAction variant="danger" onClick={() => setOpen(false)}>Throw away</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </OpenContext.Provider>
  );
}
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export function DialogContent({
  className,
  children,
  showClose = true,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & { showClose?: boolean }) {
  const open = useIsOpen();
  return (
    <AnimatePresence>
      {open ? (
        <DialogPrimitive.Portal forceMount>
          <DialogPrimitive.Overlay forceMount asChild>
            <motion.div className={overlayClass} variants={fade} initial="hidden" animate="visible" exit="exit" />
          </DialogPrimitive.Overlay>
          <div className="pointer-events-none fixed inset-0 z-modal grid place-items-center p-4">
            <DialogPrimitive.Content forceMount asChild {...props}>
              <motion.div className={cn(panelBase, 'max-h-full max-w-lg overflow-y-auto rounded-xl p-4', className)} variants={scaleIn} initial="hidden" animate="visible" exit="exit">
                {children}
                {showClose ? (
                  <DialogPrimitive.Close asChild>
                    <IconButton label="Close" size="sm" className="absolute top-2.5 right-2.5">
                      <X aria-hidden className="size-icon-md" />
                    </IconButton>
                  </DialogPrimitive.Close>
                ) : null}
              </motion.div>
            </DialogPrimitive.Content>
          </div>
        </DialogPrimitive.Portal>
      ) : null}
    </AnimatePresence>
  );
}

export const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('mb-4 flex flex-col gap-1.5 pr-8', className)} {...props} />
);
export const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)} {...props} />
);
export const DialogTitle = React.forwardRef<React.ComponentRef<typeof DialogPrimitive.Title>, React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>>(
  function DialogTitle({ className, ...props }, ref) {
    return <DialogPrimitive.Title ref={ref} className={cn('text-xl font-semibold leading-tight', className)} {...props} />;
  },
);
export const DialogDescription = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(function DialogDescription({ className, ...props }, ref) {
  return <DialogPrimitive.Description ref={ref} className={cn('text-sm text-fg-secondary', className)} {...props} />;
});

/* ---------- AlertDialog (confirmations; cannot be dismissed by clicking outside) ---------- */
export function AlertDialog({ open: openProp, defaultOpen = false, onOpenChange, children }: DialogProps) {
  const [open, setOpen] = useOpenState(openProp, defaultOpen, onOpenChange);
  return (
    <OpenContext.Provider value={open}>
      <AlertDialogPrimitive.Root open={open} onOpenChange={setOpen}>
        {children}
      </AlertDialogPrimitive.Root>
    </OpenContext.Provider>
  );
}
export const AlertDialogTrigger = AlertDialogPrimitive.Trigger;

export function AlertDialogContent({ className, children, ...props }: React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Content>) {
  const open = useIsOpen();
  return (
    <AnimatePresence>
      {open ? (
        <AlertDialogPrimitive.Portal forceMount>
          <AlertDialogPrimitive.Overlay forceMount asChild>
            <motion.div className={questionOverlayClass} variants={fade} initial="hidden" animate="visible" exit="exit" />
          </AlertDialogPrimitive.Overlay>
          <div className="pointer-events-none fixed inset-0 z-modal grid place-items-center p-4">
            <AlertDialogPrimitive.Content forceMount asChild {...props}>
              <motion.div className={cn(panelBase, 'max-w-md rounded-xl p-4', className)} variants={scaleIn} initial="hidden" animate="visible" exit="exit">
                {children}
              </motion.div>
            </AlertDialogPrimitive.Content>
          </div>
        </AlertDialogPrimitive.Portal>
      ) : null}
    </AnimatePresence>
  );
}
export const AlertDialogHeader = DialogHeader;
export const AlertDialogFooter = DialogFooter;
export const AlertDialogTitle = React.forwardRef<
  React.ComponentRef<typeof AlertDialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Title>
>(function AlertDialogTitle({ className, ...props }, ref) {
  return <AlertDialogPrimitive.Title ref={ref} className={cn('text-xl font-semibold leading-tight', className)} {...props} />;
});
export const AlertDialogDescription = React.forwardRef<
  React.ComponentRef<typeof AlertDialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Description>
>(function AlertDialogDescription({ className, ...props }, ref) {
  return <AlertDialogPrimitive.Description ref={ref} className={cn('text-sm text-fg-secondary', className)} {...props} />;
});
export const AlertDialogAction = React.forwardRef<
  React.ComponentRef<typeof AlertDialogPrimitive.Action>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Action> & { variant?: 'primary' | 'danger' }
>(function AlertDialogAction({ className, variant = 'primary', ...props }, ref) {
  return <AlertDialogPrimitive.Action ref={ref} className={cn(buttonVariants({ variant }), className)} {...props} />;
});
export const AlertDialogCancel = React.forwardRef<
  React.ComponentRef<typeof AlertDialogPrimitive.Cancel>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Cancel>
>(function AlertDialogCancel({ className, ...props }, ref) {
  return <AlertDialogPrimitive.Cancel ref={ref} className={cn(buttonVariants({ variant: 'secondary' }), className)} {...props} />;
});

/* ---------- Sheet / Drawer (side panels on the console, bottom sheet on mobile) ---------- */
export const Sheet = Dialog;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetClose = DialogPrimitive.Close;
export const SheetHeader = DialogHeader;
export const SheetFooter = DialogFooter;
export const SheetTitle = DialogTitle;
export const SheetDescription = DialogDescription;

const sheetPosition: Record<SheetSide, string> = {
  right: 'inset-y-0 right-0 h-full w-full max-w-md rounded-l-xl',
  left: 'inset-y-0 left-0 h-full w-full max-w-md rounded-r-xl',
  bottom: 'inset-x-0 bottom-0 max-h-[90dvh] rounded-t-xl pb-[env(safe-area-inset-bottom)]',
  top: 'inset-x-0 top-0 max-h-[90dvh] rounded-b-xl',
};

export function SheetContent({
  side = 'right',
  className,
  children,
  showClose = true,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & { side?: SheetSide; showClose?: boolean }) {
  const open = useIsOpen();
  return (
    <AnimatePresence>
      {open ? (
        <DialogPrimitive.Portal forceMount>
          <DialogPrimitive.Overlay forceMount asChild>
            <motion.div className={overlayClass} variants={fade} initial="hidden" animate="visible" exit="exit" />
          </DialogPrimitive.Overlay>
          <DialogPrimitive.Content forceMount asChild {...props}>
            <motion.div
              className={cn('fixed z-modal overflow-y-auto bg-surface-overlay p-4 text-fg shadow-lg outline-none', sheetPosition[side], className)}
              variants={slideIn(side)}
              initial="hidden"
              animate="visible"
              exit="exit"
            >
              {side === 'bottom' ? <div aria-hidden className="mx-auto mb-3 h-1 w-9 rounded-pill bg-border-strong" /> : null}
              {children}
              {showClose ? (
                <DialogPrimitive.Close asChild>
                  <IconButton label="Close" size="sm" className="absolute top-2.5 right-2.5">
                    <X aria-hidden className="size-icon-md" />
                  </IconButton>
                </DialogPrimitive.Close>
              ) : null}
            </motion.div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      ) : null}
    </AnimatePresence>
  );
}

/* ---------- Full screen ---------- */
/**
 * Covers everything, also an open sheet, and takes the focus. Shown while it is mounted.
 * Escape does nothing: whoever uses it gives its own way out, so nothing is lost by accident. Needs a FullScreenTitle.
 */
export function FullScreen({ className, children, ...props }: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>) {
  return (
    <DialogPrimitive.Root open>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content aria-describedby={undefined} onEscapeKeyDown={(e) => e.preventDefault()} className={cn('fixed inset-0 z-modal overflow-y-auto outline-none', className)} {...props}>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
export const FullScreenTitle = DialogPrimitive.Title;

/* ---------- Popover ---------- */
export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverAnchor = PopoverPrimitive.Anchor;
export const PopoverClose = PopoverPrimitive.Close;
export const PopoverContent = React.forwardRef<
  React.ComponentRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(function PopoverContent({ className, align = 'center', sideOffset = 6, ...props }, ref) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        ref={ref}
        align={align}
        sideOffset={sideOffset}
        className={cn('barrow-pop z-dropdown w-72 rounded-lg border border-border bg-surface-overlay p-3.5 text-fg shadow-md outline-none', className)}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
});

/* ---------- Tooltip ---------- */
export const TooltipProvider = TooltipPrimitive.Provider;
export const Tooltip = TooltipPrimitive.Root;
export const TooltipTrigger = TooltipPrimitive.Trigger;
export const TooltipContent = React.forwardRef<
  React.ComponentRef<typeof TooltipPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Content>
>(function TooltipContent({ className, sideOffset = 6, ...props }, ref) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        ref={ref}
        sideOffset={sideOffset}
        className={cn('barrow-pop z-tooltip max-w-xs rounded-md bg-surface-inverse px-2.5 py-1.5 text-xs font-medium text-fg-inverse shadow-md', className)}
        {...props}
      />
    </TooltipPrimitive.Portal>
  );
});

/* ---------- DropdownMenu ---------- */
export const DropdownMenu = DropdownMenuPrimitive.Root;
export const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger;
export const DropdownMenuGroup = DropdownMenuPrimitive.Group;
export const DropdownMenuRadioGroup = DropdownMenuPrimitive.RadioGroup;
export const DropdownMenuSub = DropdownMenuPrimitive.Sub;

const menuContent = 'barrow-pop z-dropdown min-w-48 overflow-hidden rounded-md border border-border bg-surface-overlay p-1 text-fg shadow-md';
const menuItem =
  'relative flex min-h-control-md cursor-default select-none items-center gap-2 rounded-sm px-2 py-1 text-md outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-surface-inset';

export const DropdownMenuContent = React.forwardRef<
  React.ComponentRef<typeof DropdownMenuPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Content>
>(function DropdownMenuContent({ className, sideOffset = 6, ...props }, ref) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content ref={ref} sideOffset={sideOffset} className={cn(menuContent, className)} {...props} />
    </DropdownMenuPrimitive.Portal>
  );
});

export const DropdownMenuItem = React.forwardRef<
  React.ComponentRef<typeof DropdownMenuPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Item> & { destructive?: boolean }
>(function DropdownMenuItem({ className, destructive, ...props }, ref) {
  return <DropdownMenuPrimitive.Item ref={ref} className={cn(menuItem, destructive && 'text-danger-tint-fg', className)} {...props} />;
});

export const DropdownMenuCheckboxItem = React.forwardRef<
  React.ComponentRef<typeof DropdownMenuPrimitive.CheckboxItem>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.CheckboxItem>
>(function DropdownMenuCheckboxItem({ className, children, ...props }, ref) {
  return (
    <DropdownMenuPrimitive.CheckboxItem ref={ref} className={cn(menuItem, 'pl-8', className)} {...props}>
      <span className="absolute left-2 inline-flex size-icon-sm items-center justify-center">
        <DropdownMenuPrimitive.ItemIndicator>
          <Check aria-hidden className="size-icon-sm" />
        </DropdownMenuPrimitive.ItemIndicator>
      </span>
      {children}
    </DropdownMenuPrimitive.CheckboxItem>
  );
});

export const DropdownMenuRadioItem = React.forwardRef<
  React.ComponentRef<typeof DropdownMenuPrimitive.RadioItem>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.RadioItem>
>(function DropdownMenuRadioItem({ className, children, ...props }, ref) {
  return (
    <DropdownMenuPrimitive.RadioItem ref={ref} className={cn(menuItem, 'pl-8', className)} {...props}>
      <span className="absolute left-2 inline-flex size-icon-sm items-center justify-center">
        <DropdownMenuPrimitive.ItemIndicator>
          <Circle aria-hidden className="size-2 fill-current" />
        </DropdownMenuPrimitive.ItemIndicator>
      </span>
      {children}
    </DropdownMenuPrimitive.RadioItem>
  );
});

export const DropdownMenuLabel = React.forwardRef<
  React.ComponentRef<typeof DropdownMenuPrimitive.Label>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Label>
>(function DropdownMenuLabel({ className, ...props }, ref) {
  return <DropdownMenuPrimitive.Label ref={ref} className={cn('px-2 py-1.5 text-xs font-semibold text-fg-muted', className)} {...props} />;
});

export const DropdownMenuSeparator = React.forwardRef<
  React.ComponentRef<typeof DropdownMenuPrimitive.Separator>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Separator>
>(function DropdownMenuSeparator({ className, ...props }, ref) {
  return <DropdownMenuPrimitive.Separator ref={ref} className={cn('-mx-1 my-1 h-px bg-border', className)} {...props} />;
});

export const DropdownMenuSubTrigger = React.forwardRef<
  React.ComponentRef<typeof DropdownMenuPrimitive.SubTrigger>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.SubTrigger>
>(function DropdownMenuSubTrigger({ className, children, ...props }, ref) {
  return (
    <DropdownMenuPrimitive.SubTrigger ref={ref} className={cn(menuItem, 'data-[state=open]:bg-surface-inset', className)} {...props}>
      {children}
      <ChevronRight aria-hidden className="ml-auto size-icon-sm" />
    </DropdownMenuPrimitive.SubTrigger>
  );
});

export const DropdownMenuSubContent = React.forwardRef<
  React.ComponentRef<typeof DropdownMenuPrimitive.SubContent>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.SubContent>
>(function DropdownMenuSubContent({ className, ...props }, ref) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.SubContent ref={ref} className={cn(menuContent, className)} {...props} />
    </DropdownMenuPrimitive.Portal>
  );
});
