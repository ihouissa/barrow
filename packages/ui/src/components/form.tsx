import * as CheckboxPrimitive from '@radix-ui/react-checkbox';
import * as LabelPrimitive from '@radix-ui/react-label';
import * as RadioGroupPrimitive from '@radix-ui/react-radio-group';
import * as SelectPrimitive from '@radix-ui/react-select';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import * as ToggleGroupPrimitive from '@radix-ui/react-toggle-group';
import { cva, type VariantProps } from 'class-variance-authority';
import { Check, ChevronDown, ChevronUp, Circle, CircleAlert } from 'lucide-react';
import * as React from 'react';
import { cn } from '../lib/cn';

/* ---------- Label ---------- */
export const Label = React.forwardRef<
  React.ComponentRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root> & { required?: boolean }
>(function Label({ className, required, children, ...props }, ref) {
  return (
    <LabelPrimitive.Root ref={ref} className={cn('text-md font-medium text-fg', className)} {...props}>
      {children}
      {required ? (
        <span aria-hidden className="ml-1 text-danger-tint-fg">
          *
        </span>
      ) : null}
    </LabelPrimitive.Root>
  );
});

/* ---------- Input / Textarea ---------- */
const fieldControl =
  'w-full rounded-md border border-border-strong bg-surface-card text-md text-fg max-lg:text-lg placeholder:text-fg-muted transition-colors duration-fast ease-standard disabled:cursor-not-allowed disabled:bg-surface-inset disabled:opacity-60 aria-[invalid=true]:border-danger aria-[invalid=true]:border-2';

const inputVariants = cva(fieldControl, {
  variants: { size: { md: 'h-control-md px-2.5', lg: 'h-control-lg px-3' } },
  defaultVariants: { size: 'md' },
});

export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'>, VariantProps<typeof inputVariants> {}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input({ className, size, type = 'text', ...props }, ref) {
  return <input dir="auto" ref={ref} type={type} className={cn(inputVariants({ size }), className)} {...props} />;
});

/**
 * A day that always has a value. While somebody types a date the browser reports it as empty in between.
 * Putting the old value back at that moment mixes up the keys, so the field keeps what is typed until it loses focus.
 */
export function DayInput({ value, onValueChange, onBlur, ...props }: Omit<InputProps, 'type' | 'value' | 'onChange'> & { value: string; onValueChange: (day: string) => void }) {
  const [typed, setTyped] = React.useState<string | null>(null);
  return <Input {...props} type="date" value={typed ?? value} onChange={(e) => { setTyped(e.target.value); if (e.target.value) onValueChange(e.target.value); }} onBlur={(e) => { setTyped(null); onBlur?.(e); }} />;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, rows = 4, ...props },
  ref,
) {
  return <textarea ref={ref} dir="auto" rows={rows} className={cn(fieldControl, 'min-h-control-lg resize-y px-3 py-2', className)} {...props} />;
});

/* ---------- Field: label + control + hint + error ---------- */
export interface FieldProps {
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  required?: boolean;
  className?: string;
  /** One form control. Field injects id, aria-describedby, aria-invalid and aria-required. */
  children: React.ReactElement<Record<string, unknown>>;
}

/** Field state for controls that cannot receive props through cloneElement (the Radix Select root renders no element). */
const FieldContext = React.createContext<{ id: string; describedBy?: string; invalid: boolean; required: boolean } | null>(null);

export function Field({ label, hint, error, required, className, children }: FieldProps) {
  const autoId = React.useId();
  const id = (children.props.id as string | undefined) ?? autoId;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [children.props['aria-describedby'], hintId, errorId].filter(Boolean).join(' ') || undefined;
  return (
    <FieldContext.Provider value={{ id, describedBy, invalid: Boolean(error), required: Boolean(required) }}>
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Label htmlFor={id} required={required}>
        {label}
      </Label>
      {React.cloneElement(children, {
        id,
        'aria-describedby': describedBy,
        'aria-invalid': error ? true : undefined,
        'aria-required': required || undefined,
      })}
      {hint ? (
        <p id={hintId} className="text-sm text-fg-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="flex items-start gap-1.5 text-sm font-medium text-danger-tint-fg">
          <CircleAlert aria-hidden className="mt-0.5 size-icon-sm shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
    </FieldContext.Provider>
  );
}

/* ---------- Select ---------- */
export const Select = SelectPrimitive.Root;
export const SelectGroup = SelectPrimitive.Group;
export const SelectValue = SelectPrimitive.Value;

export const SelectTrigger = React.forwardRef<
  React.ComponentRef<typeof SelectPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Trigger> & { size?: 'md' | 'lg' }
>(function SelectTrigger({ className, children, size = 'md', ...props }, ref) {
  const field = React.useContext(FieldContext);
  return (
    <SelectPrimitive.Trigger
      ref={ref}
      className={cn(
        fieldControl,
        'flex items-center justify-between gap-2 text-left data-[placeholder]:text-fg-muted',
        size === 'lg' ? 'h-control-lg px-3' : 'h-control-md px-2.5',
        className,
      )}
      {...props}
      id={props.id ?? field?.id}
      aria-invalid={props['aria-invalid'] ?? (field?.invalid ? true : undefined)}
      aria-required={props['aria-required'] ?? (field?.required || undefined)}
      aria-describedby={props['aria-describedby'] ?? field?.describedBy}
    >
      <span className="truncate">{children}</span>
      <SelectPrimitive.Icon asChild>
        <ChevronDown aria-hidden className="size-icon-md shrink-0 text-fg-muted" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
});

export const SelectContent = React.forwardRef<
  React.ComponentRef<typeof SelectPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Content>
>(function SelectContent({ className, children, position = 'popper', ...props }, ref) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        ref={ref}
        position={position}
        sideOffset={4}
        className={cn(
          'barrow-pop relative z-dropdown max-h-80 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-md border border-border bg-surface-overlay text-fg shadow-md',
          className,
        )}
        {...props}
      >
        <SelectPrimitive.ScrollUpButton className="flex h-control-sm items-center justify-center text-fg-muted">
          <ChevronUp aria-hidden className="size-icon-sm" />
        </SelectPrimitive.ScrollUpButton>
        <SelectPrimitive.Viewport className="p-1">{children}</SelectPrimitive.Viewport>
        <SelectPrimitive.ScrollDownButton className="flex h-control-sm items-center justify-center text-fg-muted">
          <ChevronDown aria-hidden className="size-icon-sm" />
        </SelectPrimitive.ScrollDownButton>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
});

export const SelectLabel = React.forwardRef<
  React.ComponentRef<typeof SelectPrimitive.Label>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Label>
>(function SelectLabel({ className, ...props }, ref) {
  return <SelectPrimitive.Label ref={ref} className={cn('px-2 py-1.5 text-xs font-semibold text-fg-muted', className)} {...props} />;
});

export const SelectItem = React.forwardRef<
  React.ComponentRef<typeof SelectPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Item>
>(function SelectItem({ className, children, ...props }, ref) {
  return (
    <SelectPrimitive.Item
      ref={ref}
      className={cn(
        'relative flex min-h-control-md cursor-default select-none items-center rounded-sm py-2 pr-8 pl-2 text-md outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-surface-inset',
        className,
      )}
      {...props}
    >
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator className="absolute right-2 inline-flex">
        <Check aria-hidden className="size-icon-sm" />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  );
});

/* ---------- Checkbox / RadioGroup / Switch (optional inline label) ---------- */
function ControlLabel({ id, label, hint, className }: { id: string; label?: React.ReactNode; hint?: React.ReactNode; className?: string }) {
  if (!label) return null;
  return (
    <span className={cn('flex flex-col', className)}>
      <Label htmlFor={id} className="cursor-pointer">
        {label}
      </Label>
      {hint ? <span className="text-sm text-fg-muted">{hint}</span> : null}
    </span>
  );
}

export interface CheckboxProps extends React.ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root> {
  label?: React.ReactNode;
  hint?: React.ReactNode;
}
export const Checkbox = React.forwardRef<React.ComponentRef<typeof CheckboxPrimitive.Root>, CheckboxProps>(function Checkbox(
  { className, label, hint, id, ...props },
  ref,
) {
  const autoId = React.useId();
  const cid = id ?? autoId;
  const box = (
    <CheckboxPrimitive.Root
      ref={ref}
      id={cid}
      className={cn(
        'peer flex size-check shrink-0 items-center justify-center rounded-sm border-[1.5px] border-border-strong bg-surface-card text-brand-foreground transition-colors duration-fast ease-standard disabled:opacity-50 data-[state=checked]:border-brand data-[state=checked]:bg-brand data-[state=indeterminate]:border-brand data-[state=indeterminate]:bg-brand',
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator>
        <Check aria-hidden className="size-icon-sm" strokeWidth={2.5} />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
  if (!label) return box;
  return (
    <div className="flex min-h-control-md items-start gap-2.5 py-1.5">
      {box}
      <ControlLabel id={cid} label={label} hint={hint} />
    </div>
  );
});

export const RadioGroup = React.forwardRef<
  React.ComponentRef<typeof RadioGroupPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Root>
>(function RadioGroup({ className, ...props }, ref) {
  return <RadioGroupPrimitive.Root ref={ref} className={cn('flex flex-col gap-1', className)} {...props} />;
});

export interface RadioGroupItemProps extends React.ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Item> {
  label?: React.ReactNode;
  hint?: React.ReactNode;
}
export const RadioGroupItem = React.forwardRef<React.ComponentRef<typeof RadioGroupPrimitive.Item>, RadioGroupItemProps>(function RadioGroupItem(
  { className, label, hint, id, ...props },
  ref,
) {
  const autoId = React.useId();
  const rid = id ?? autoId;
  const radio = (
    <RadioGroupPrimitive.Item
      ref={ref}
      id={rid}
      className={cn(
        'flex size-check shrink-0 items-center justify-center rounded-pill border-[1.5px] border-border-strong bg-surface-card transition-colors duration-fast ease-standard disabled:opacity-50 data-[state=checked]:border-brand data-[state=checked]:bg-brand',
        className,
      )}
      {...props}
    >
      <RadioGroupPrimitive.Indicator>
        <Circle aria-hidden className="size-2 fill-brand-foreground text-brand-foreground" />
      </RadioGroupPrimitive.Indicator>
    </RadioGroupPrimitive.Item>
  );
  if (!label) return radio;
  return (
    <div className="flex min-h-control-md items-start gap-2.5 py-1.5">
      {radio}
      <ControlLabel id={rid} label={label} hint={hint} />
    </div>
  );
});

export interface SwitchProps extends React.ComponentPropsWithoutRef<typeof SwitchPrimitive.Root> {
  label?: React.ReactNode;
  hint?: React.ReactNode;
}
export const Switch = React.forwardRef<React.ComponentRef<typeof SwitchPrimitive.Root>, SwitchProps>(function Switch(
  { className, label, hint, id, ...props },
  ref,
) {
  const autoId = React.useId();
  const sid = id ?? autoId;
  const control = (
    <SwitchPrimitive.Root
      ref={ref}
      id={sid}
      className={cn(
        'inline-flex h-5 w-9 shrink-0 items-center rounded-pill border-2 border-transparent bg-border-strong transition-colors duration-fast ease-standard disabled:opacity-50 data-[state=checked]:bg-brand',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="pointer-events-none block size-4 translate-x-0 rounded-pill bg-surface-card shadow-sm transition-transform duration-fast ease-standard data-[state=checked]:translate-x-4 data-[state=checked]:bg-brand-foreground" />
    </SwitchPrimitive.Root>
  );
  if (!label) return control;
  return (
    <div className="flex min-h-control-md items-center justify-between gap-4 py-1.5">
      <ControlLabel id={sid} label={label} hint={hint} />
      {control}
    </div>
  );
});

/* ---------- ToggleGroup (segmented control and big tap tiles) ---------- */
export const toggleItemVariants = cva(
  'inline-flex items-center justify-center gap-2 font-medium transition duration-fast ease-standard active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 data-[state=on]:border-brand data-[state=on]:bg-brand data-[state=on]:text-brand-foreground',
  {
    variants: {
      variant: {
        segment: 'h-control-md rounded-md border border-border-control bg-surface-card px-3 text-md text-fg hover:bg-surface-inset data-[state=on]:hover:bg-brand-hover',
        /** One view of a list out of a few. Sits in a track (`ToggleGroup track`). */
        view: 'h-control-sm flex-1 rounded-md px-2.5 text-md text-fg-secondary hover:text-fg data-[state=on]:bg-surface-card data-[state=on]:text-brand-tint-fg data-[state=on]:ring-1 data-[state=on]:ring-border-strong',
        tile: 'min-w-tap flex-col rounded-md border border-border-control bg-surface-card p-2.5 text-center text-md text-fg hover:bg-surface-inset data-[state=on]:hover:bg-brand-hover',
      },
    },
    defaultVariants: { variant: 'segment' },
  },
);

type ToggleGroupProps = React.ComponentPropsWithoutRef<typeof ToggleGroupPrimitive.Root> & { /** One quiet bar with the views side by side. */ track?: boolean };
export const ToggleGroup = React.forwardRef<React.ComponentRef<typeof ToggleGroupPrimitive.Root>, ToggleGroupProps>(function ToggleGroup(
  { className, track, ...props },
  ref,
) {
  return <ToggleGroupPrimitive.Root ref={ref} className={cn('flex', track ? 'gap-0.5 rounded-lg bg-surface-inset p-0.75' : 'flex-wrap gap-2', className)} {...props} />;
});

export const ToggleGroupItem = React.forwardRef<
  React.ComponentRef<typeof ToggleGroupPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof ToggleGroupPrimitive.Item> & VariantProps<typeof toggleItemVariants>
>(function ToggleGroupItem({ className, variant, ...props }, ref) {
  return <ToggleGroupPrimitive.Item ref={ref} className={cn(toggleItemVariants({ variant }), className)} {...props} />;
});
