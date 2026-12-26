import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { LoaderCircle } from 'lucide-react';
import * as React from 'react';
import { cn } from '../lib/cn';

export function Spinner({ className, label }: { className?: string; label?: string }) {
  return (
    <span role={label ? 'status' : undefined} className="inline-flex">
      <LoaderCircle aria-hidden className={cn('barrow-spin size-icon-md', className)} />
      {label ? <span className="sr-only">{label}</span> : null}
    </span>
  );
}

export const buttonVariants = cva(
  'inline-flex shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition duration-fast ease-standard active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 aria-busy:cursor-progress',
  {
    variants: {
      variant: {
        primary: 'bg-button-primary-bg text-button-primary-fg hover:bg-button-primary-bg-hover active:bg-button-primary-bg-active',
        secondary: 'border border-border-control bg-button-secondary-bg text-button-secondary-fg hover:bg-button-secondary-bg-hover',
        /** The main action of one item in a list, so a list never shows a stack of solid buttons. */
        tint: 'border border-border-strong bg-button-secondary-bg text-button-secondary-fg hover:bg-button-secondary-bg-hover',
        ghost: 'bg-transparent text-fg hover:bg-surface-inset',
        danger: 'bg-button-danger-bg text-button-danger-fg hover:bg-button-danger-bg-hover',
      },
      size: {
        sm: 'h-control-sm px-2.5 text-sm',
        md: 'h-control-md px-3 text-md',
        lg: 'h-control-lg px-4 text-md',
        tap: 'h-tap px-4 text-md',
      },
      block: { true: 'w-full', false: '' },
    },
    defaultVariants: { variant: 'primary', size: 'md', block: false },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** Shows a spinner, sets aria-busy and blocks activation. The label stays so the width does not jump. */
  loading?: boolean;
  /** Visually hidden text announced while loading. */
  loadingLabel?: string;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant, size, block, asChild = false, loading = false, loadingLabel = 'Loading', disabled, children, onClick, type, ...props },
  ref,
) {
  const Comp = asChild ? Slot : 'button';
  const blocked = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (loading) e.preventDefault();
    else onClick?.(e);
  };
  return (
    <Comp
      ref={ref}
      type={asChild ? undefined : (type ?? 'button')}
      className={cn(buttonVariants({ variant, size, block }), className)}
      disabled={asChild ? undefined : disabled}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      onClick={blocked}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {loading ? <Spinner className="size-icon-sm" /> : null}
          {children}
          {loading ? <span className="sr-only">{loadingLabel}</span> : null}
        </>
      )}
    </Comp>
  );
});

const iconButtonVariants = cva('', {
  variants: {
    size: { sm: 'size-control-sm', md: 'size-control-md', lg: 'size-control-lg', tap: 'size-tap' },
  },
  defaultVariants: { size: 'md' },
});

export interface IconButtonProps extends Omit<ButtonProps, 'size' | 'children' | 'block'>, VariantProps<typeof iconButtonVariants> {
  /** Required: icon-only buttons need an accessible name. */
  label: string;
  children: React.ReactNode;
}

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, size, className, variant = 'ghost', children, ...props },
  ref,
) {
  return (
    <Button ref={ref} variant={variant} aria-label={label} title={label} className={cn('px-0', iconButtonVariants({ size }), className)} {...props}>
      {children}
    </Button>
  );
});
