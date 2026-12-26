import * as React from 'react';
import { cn } from '../lib/cn';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './form';

export interface SelectOption {
  value: string;
  label: React.ReactNode;
}

/** Radix Select forbids an empty item value, so the "no filter" choice travels as this sentinel internally. */
const ALL = '__barrow_all__';

export interface OptionSelectProps {
  /** Empty string means "nothing chosen" (shows `allLabel` or `placeholder`). */
  value: string;
  onValueChange: (value: string) => void;
  options: readonly SelectOption[];
  /** Adds a first choice that maps to the empty string, for filters ("All kinds"). */
  allLabel?: string;
  placeholder?: string;
  'aria-label'?: string;
  id?: string;
  disabled?: boolean;
  /** Red border for a field with an error. Inside a `Field` with an error this is automatic. */
  invalid?: boolean;
  size?: 'md' | 'lg';
  className?: string;
}

/** A Select built from an options array. Use it for filters and simple pickers; use the Select parts directly for grouped menus. */
export function OptionSelect({ value, onValueChange, options, allLabel, placeholder, className, size, invalid, ...rest }: OptionSelectProps) {
  return (
    <Select value={value === '' && allLabel ? ALL : value} onValueChange={(v) => onValueChange(v === ALL ? '' : v)} disabled={rest.disabled}>
      <SelectTrigger id={rest.id} aria-label={rest['aria-label']} aria-invalid={invalid ? true : undefined} size={size} className={cn('min-w-0', className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {allLabel ? <SelectItem value={ALL}>{allLabel}</SelectItem> : null}
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
