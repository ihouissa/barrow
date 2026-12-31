import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PRIORITIES, PRIORITY_LABELS } from '@barrow/shared';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  ALL_STATUSES, BarrowLogo, Button, Checkbox, ChoiceTile, ChoiceTiles, DayInput, Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger, EmergencyCall, Field, FullScreen, FullScreenTitle, IconButton, Input, NewsCard,
  PriorityBadge, Sheet, SheetContent, SheetTitle, StatusChip, Tabs, TabsContent, TabsList, TabsTrigger, Textarea, UiProvider, Unsaved, cn, useToast,
} from '../src';
import { Eye } from 'lucide-react';

describe('Button', () => {
  it('fires onClick and defaults to type=button', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save</Button>);
    const b = screen.getByRole('button', { name: 'Save' });
    expect(b).toHaveAttribute('type', 'button');
    await userEvent.click(b);
    expect(onClick).toHaveBeenCalledOnce();
  });
  it('loading sets aria-busy and blocks activation', async () => {
    const onClick = vi.fn();
    render(<Button loading onClick={onClick}>Save</Button>);
    const b = screen.getByRole('button');
    expect(b).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(b);
    expect(onClick).not.toHaveBeenCalled();
  });
  it('IconButton exposes its label as the accessible name', () => {
    render(<IconButton label="Remove note"><span /></IconButton>);
    expect(screen.getByRole('button', { name: 'Remove note' })).toBeInTheDocument();
  });
  it('asChild renders the child element', () => {
    render(<Button asChild><a href="/x">Go</a></Button>);
    expect(screen.getByRole('link', { name: 'Go' })).toHaveAttribute('href', '/x');
  });
  it('cn resolves conflicting Barrow utilities', () => {
    expect(cn('rounded-md', 'rounded-pill')).toBe('rounded-pill');
    expect(cn('text-sm', 'text-md')).toBe('text-md');
    expect(cn('h-control-md px-5', 'h-32')).toBe('px-5 h-32');
    expect(cn('size-icon-md', 'size-12')).toBe('size-12');
  });
});

describe('Field', () => {
  it('links label, hint and error to the control', () => {
    render(<Field label="Email" hint="Work email" error="Required" required><Input /></Field>);
    const input = screen.getByLabelText(/Email/);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-required', 'true');
    const described = input.getAttribute('aria-describedby')!.split(' ');
    expect(described).toHaveLength(2);
    expect(screen.getByRole('alert')).toHaveTextContent('Required');
  });
});

describe('Priority and status', () => {
  it.each(PRIORITIES)('priority %s has words and an icon, never colour alone', (p) => {
    const { container } = render(<PriorityBadge priority={p} />);
    expect(container).toHaveTextContent(PRIORITY_LABELS[p]);
    expect(container.querySelector('svg')).not.toBeNull();
  });
  it.each(ALL_STATUSES)('status %s has words and an icon', (s) => {
    const { container } = render(<StatusChip status={s} />);
    expect(container.textContent!.trim().length).toBeGreaterThan(2);
    expect(container.querySelector('svg')).not.toBeNull();
  });
});

describe('EmergencyCall', () => {
  it('dials the number of the company', () => {
    render(<EmergencyCall number="1 1 2" />);
    expect(screen.getByRole('link', { name: 'Call 1 1 2' })).toHaveAttribute('href', 'tel:112');
  });
});

describe('NewsCard', () => {
  const card = { kind: 'Crane lift', icon: Eye, title: 'Lift at 10', body: 'Keep clear', from: 'Dev, now' };
  it('says "New" and "Urgent" in words, and has one action', async () => {
    const onRead = vi.fn();
    render(<NewsCard {...card} urgent onRead={onRead} />);
    expect(screen.getByText('New')).toBeInTheDocument();
    expect(screen.getByText('Urgent')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /I've read this/ }));
    expect(onRead).toHaveBeenCalledOnce();
  });
  it('shows a confirmation once read', () => {
    render(<NewsCard {...card} readLabel="You read this" onRead={() => undefined} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText('New')).toBeNull();
    expect(screen.getByText('You read this')).toBeInTheDocument();
  });
});

describe('BarrowLogo', () => {
  it('has a name, with or without the word', () => {
    render(<><BarrowLogo markOnly /><BarrowLogo /></>);
    expect(screen.getAllByRole('img', { name: 'Barrow' })).toHaveLength(2);
  });
  it('is the same drawing as the brand files', () => {
    const file = (n: string) => [...readFileSync(resolve(__dirname, `../assets/brand/${n}.svg`), 'utf8').matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);
    const { container } = render(<><BarrowLogo markOnly /><BarrowLogo /></>);
    const drawn = [...container.querySelectorAll('svg')].map((s) => [...s.querySelectorAll('path')].map((p) => p.getAttribute('d')));
    expect(drawn).toEqual([file('symbol'), file('wordmark')]);
  });
});

it('fields follow the script of what is typed, so Arabic runs from right to left', () => {
  render(<><Input aria-label="Line" /><Textarea aria-label="Words" /></>);
  for (const n of ['Line', 'Words']) expect(screen.getByRole('textbox', { name: n })).toHaveAttribute('dir', 'auto');
});

describe('Selection controls', () => {
  it('Checkbox toggles with the label', async () => {
    render(<Checkbox label="Notify me" />);
    const cb = screen.getByRole('checkbox', { name: 'Notify me' });
    await userEvent.click(cb);
    expect(cb).toBeChecked();
  });
  it('ChoiceTile group is single-select', async () => {
    function Demo() {
      const [v, setV] = useState('');
      return (
        <ChoiceTiles value={v} onValueChange={setV} aria-label="Category">
          <ChoiceTile value="a" icon={Eye} label="Alpha" />
          <ChoiceTile value="b" icon={Eye} label="Beta" />
        </ChoiceTiles>
      );
    }
    render(<Demo />);
    await userEvent.click(screen.getByRole('radio', { name: 'Alpha' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Beta' }));
    expect(screen.getByRole('radio', { name: 'Beta' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Alpha' })).not.toBeChecked();
  });
  it('Tabs switch panels with the keyboard', async () => {
    render(
      <Tabs defaultValue="a">
        <TabsList><TabsTrigger value="a">A</TabsTrigger><TabsTrigger value="b">B</TabsTrigger></TabsList>
        <TabsContent value="a">Panel A</TabsContent><TabsContent value="b">Panel B</TabsContent>
      </Tabs>,
    );
    await userEvent.click(screen.getByRole('tab', { name: 'A' }));
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'B' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Panel B')).toBeVisible();
  });
});

describe('Overlays', () => {
  it('Dialog opens with an accessible name and closes on Escape', async () => {
    render(
      <UiProvider>
        <Dialog>
          <DialogTrigger asChild><Button>Open</Button></DialogTrigger>
          <DialogContent><DialogTitle>Assign</DialogTitle><DialogDescription>Pick one</DialogDescription></DialogContent>
        </Dialog>
      </UiProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(await screen.findByRole('dialog', { name: 'Assign' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
  describe('a dialog where somebody writes', () => {
    function Write() {
      const [open, setOpen] = useState(false);
      const [text, setText] = useState('');
      return (
        <UiProvider>
          <Button onClick={() => setOpen(true)}>Open</Button>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent><Unsaved when={!!text} /><DialogTitle>New note</DialogTitle><DialogDescription>For the site</DialogDescription><Textarea aria-label="Words" value={text} onChange={(e) => setText(e.target.value)} /><DialogClose asChild><Button>Cancel</Button></DialogClose><Button onClick={() => setOpen(false)}>Save</Button></DialogContent>
          </Dialog>
        </UiProvider>
      );
    }
    const start = async (words: string) => {
      render(<Write />);
      await userEvent.click(screen.getByRole('button', { name: 'Open' }));
      await userEvent.click(await screen.findByLabelText('Words'));
      if (words) await userEvent.keyboard(words);
    };
    const outside = () => userEvent.click(document.querySelector('.bg-scrim')!);
    const gone = () => waitFor(() => expect(screen.queryByLabelText('Words')).toBeNull());
    it.each([
      ['a click outside', outside],
      ['Escape', () => userEvent.keyboard('{Escape}')],
      ['the X', () => userEvent.click(screen.getByRole('button', { name: 'Close' }))],
      ['Cancel', () => userEvent.click(screen.getByRole('button', { name: 'Cancel' }))],
    ])('asks before %s throws the words away', async (_way, leave) => {
      await start('Rail is off');
      await leave();
      await userEvent.click(await screen.findByRole('button', { name: 'Keep writing' }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      expect(screen.getByLabelText('Words')).toHaveValue('Rail is off');
      await leave();
      await userEvent.click(await screen.findByRole('button', { name: 'Throw away' }));
      await gone();
    });
    it.each([['a click outside', outside], ['Escape', () => userEvent.keyboard('{Escape}')]])('after %s, goes back to the place where the person was writing', async (_way, leave) => {
      await start('Rail');
      await leave();
      await userEvent.click(await screen.findByRole('button', { name: 'Keep writing' }));
      await waitFor(() => expect(screen.getByLabelText('Words')).toHaveFocus());
      await userEvent.keyboard(' is off');
      expect(screen.getByLabelText('Words')).toHaveValue('Rail is off');
    });
    it('does not ask when nothing was written', async () => {
      await start('');
      await outside();
      await gone();
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    it('does not ask after a save', async () => {
      await start('Rail is off');
      await userEvent.click(screen.getByRole('button', { name: 'Save' }));
      await gone();
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
  });
  it('useToast shows a toast', async () => {
    function T() {
      const { toast } = useToast();
      return <Button onClick={() => toast({ title: 'Note saved', tone: 'success' })}>Fire</Button>;
    }
    render(<UiProvider><T /></UiProvider>);
    await userEvent.click(screen.getByRole('button', { name: 'Fire' }));
    expect(await screen.findByText('Note saved')).toBeInTheDocument();
  });
});

it('DayInput leaves a half typed date alone, and always gives a day', () => {
  const told = vi.fn();
  function Page() { const [day, setDay] = useState('2026-12-30'); return <Field label="Day"><DayInput value={day} onValueChange={(d) => { told(d); setDay(d); }} /></Field>; }
  render(<Page />);
  const box = screen.getByLabelText('Day');
  fireEvent.change(box, { target: { value: '' } }); // what a browser reports in the middle of typing
  expect(box).toHaveValue('');
  expect(told).not.toHaveBeenCalled();
  fireEvent.change(box, { target: { value: '2027-01-02' } });
  expect(told).toHaveBeenCalledExactlyOnceWith('2027-01-02');
  fireEvent.change(box, { target: { value: '' } });
  fireEvent.blur(box);
  expect(box).toHaveValue('2027-01-02');
});

describe('FullScreen', () => {
  it('opens over a sheet, can be used, and leaves the sheet open', async () => {
    const stop = vi.fn();
    function Page() {
      const [on, setOn] = useState(false);
      return (
        <>
          <Sheet open><SheetContent side="bottom"><SheetTitle>What was done?</SheetTitle><Button onClick={() => setOn(true)}>Speak</Button></SheetContent></Sheet>
          {on ? <FullScreen><FullScreenTitle>Recording</FullScreenTitle><Button onClick={() => { stop(); setOn(false); }}>Stop</Button></FullScreen> : null}
        </>
      );
    }
    render(<Page />);
    await userEvent.click(screen.getByRole('button', { name: 'Speak' }));
    // Hidden from assistive technology or blocked for the pointer: both would make these fail.
    expect(await screen.findByRole('dialog', { name: 'Recording' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: 'Recording' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(stop).toHaveBeenCalledOnce();
    expect(await screen.findByRole('dialog', { name: 'What was done?' })).toBeInTheDocument();
  });
});
