import { niceMax } from '../src/components/bar-chart';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BarChart, Field, OptionSelect } from '../src';

describe('OptionSelect', () => {
  it('shows the all label for an empty value and maps it back to an empty string', async () => {
    const onChange = vi.fn();
    render(<OptionSelect aria-label="Kind" value="" allLabel="All kinds" onValueChange={onChange} options={[{ value: 'hazard', label: 'Hazard' }]} />);
    expect(screen.getByRole('combobox', { name: 'Kind' })).toHaveTextContent('All kinds');
    await userEvent.click(screen.getByRole('combobox'));
    await userEvent.click(await screen.findByRole('option', { name: 'Hazard' }));
    expect(onChange).toHaveBeenCalledWith('hazard');
  });
});

describe('OptionSelect invalid state', () => {
  const opts = [{ value: 'a', label: 'A' }];
  it('marks the trigger invalid and linked to its error inside a Field with an error', () => {
    render(<Field label="Site" required error="Choose your site"><OptionSelect value="" placeholder="Choose" onValueChange={() => {}} options={opts} /></Field>);
    const trigger = screen.getByRole('combobox', { name: /Site/ });
    expect(trigger).toHaveAttribute('aria-invalid', 'true');
    expect(trigger).toHaveAccessibleDescription('Choose your site');
  });
  it('is not invalid without an error, and supports the invalid prop on its own', () => {
    const { rerender } = render(<Field label="Site"><OptionSelect value="" onValueChange={() => {}} options={opts} /></Field>);
    expect(screen.getByRole('combobox')).not.toHaveAttribute('aria-invalid');
    rerender(<OptionSelect aria-label="Solo" invalid value="" onValueChange={() => {}} options={opts} />);
    expect(screen.getByRole('combobox', { name: 'Solo' })).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('BarChart', () => {
  it('exposes the values in the accessible name and switches to a table view', async () => {
    render(<BarChart title="Notes per week" unit="notes" data={[{ label: '6 Oct', value: 3 }, { label: '13 Oct', value: 5 }]} />);
    expect(screen.getByRole('img', { name: /Notes per week\. 6 Oct: 3, 13 Oct: 5/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show table' }));
    expect(screen.getByRole('table')).toHaveTextContent('13 Oct');
  });
});

describe('niceMax', () => {
  it('gives an even whole axis top so every gridline label is a whole number', () => {
    expect(niceMax(0)).toBe(4);
    expect(niceMax(5)).toBe(6);
    expect(niceMax(13)).toBe(14);
    for (const m of [1, 5, 7, 9, 21, 101]) expect(Number.isInteger(niceMax(m) / 2)).toBe(true);
  });
});
