import * as React from 'react';
import { cn } from '../lib/cn';

export interface BarDatum {
  label: string;
  value: number;
}

export interface BarChartProps {
  /** Names the chart for assistive tech and the table view, for example "Notes per week". */
  title: string;
  data: readonly BarDatum[];
  /** Unit shown after the value in the tooltip and table, for example "notes". */
  unit?: string;
  formatValue?: (n: number) => string;
  className?: string;
}

const DEFAULT_W = 600;
const H = 168;
const PAD = { top: 12, right: 8, bottom: 28, left: 32 };

/** Axis top: an even whole number, so the middle gridline (half of it) is a whole number too. */
export function niceMax(max: number) {
  if (max <= 4) return 4;
  return Math.ceil(max / 2) * 2;
}

/**
 * Single-series bar chart. Ink, because the data is one measure, 4px rounded data-ends, hairline gridlines,
 * a tooltip on hover or keyboard focus, and a table view for screen readers and for people who prefer numbers.
 */
export function BarChart({ title, data, unit = '', formatValue = (n) => String(n), className }: BarChartProps) {
  const [active, setActive] = React.useState<number | null>(null);
  const [asTable, setAsTable] = React.useState(false);
  // Draw at the real width so axis text stays at its real size on narrow screens instead of shrinking with a scaled viewBox.
  const box = React.useRef<HTMLDivElement>(null);
  const [W, setW] = React.useState(DEFAULT_W);
  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => el.clientWidth > 0 && setW(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [asTable]);
  const top = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const slot = data.length ? innerW / data.length : innerW;
  // Thin out the x labels when the slots get narrow, so they never run into each other.
  const labelEvery = Math.max(1, Math.ceil(64 / slot));
  const barW = Math.min(48, slot * 0.6);
  const y = (v: number) => PAD.top + innerH - (v / top) * innerH;
  const ticks = [0, top / 2, top];
  // The svg is out of flow (absolute) so it never widens its container: the box is measured, then the svg is drawn to that width.
  const activeDatum = active === null ? null : data[active];

  return (
    <figure className={cn('flex flex-col gap-3', className)}>
      <figcaption className="flex items-center justify-between gap-3">
        <span className="text-md font-semibold">{title}</span>
        <button
          type="button"
          onClick={() => setAsTable((v) => !v)}
          aria-pressed={asTable}
          className="shrink-0 whitespace-nowrap rounded-sm px-2 py-1 text-sm font-medium text-link underline underline-offset-2"
        >
          {asTable ? 'Show chart' : 'Show table'}
        </button>
      </figcaption>
      {asTable ? (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-fg-secondary">
              <th scope="col" className="py-2 font-semibold">Week</th>
              <th scope="col" className="py-2 text-right font-semibold">{unit || 'Value'}</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.label} className="border-b border-border last:border-0">
                <td className="py-2">{d.label}</td>
                <td className="py-2 text-right tabular-nums">{formatValue(d.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div ref={box} className="relative w-full" style={{ height: H }}>
          <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}. ${data.map((d) => `${d.label}: ${formatValue(d.value)}`).join(', ')}`} className="absolute top-0 left-0">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className="stroke-border" strokeWidth={1} />
                <text x={PAD.left - 6} y={y(t)} textAnchor="end" dominantBaseline="middle" className="fill-fg-muted text-xs">
                  {formatValue(t)}
                </text>
              </g>
            ))}
            {data.map((d, i) => {
              const x = PAD.left + slot * i + (slot - barW) / 2;
              const h = Math.max(d.value > 0 ? 2 : 0, innerH - (y(d.value) - PAD.top));
              return (
                <g key={d.label}>
                  <rect
                    x={PAD.left + slot * i}
                    y={PAD.top}
                    width={slot}
                    height={innerH}
                    className="fill-transparent"
                    onMouseEnter={() => setActive(i)}
                    onMouseLeave={() => setActive(null)}
                  />
                  <rect
                    x={x}
                    y={PAD.top + innerH - h}
                    width={barW}
                    height={h}
                    rx={2}
                    tabIndex={0}
                    role="img"
                    aria-label={`${d.label}: ${formatValue(d.value)} ${unit}`.trim()}
                    onFocus={() => setActive(i)}
                    onBlur={() => setActive(null)}
                    className={cn('pointer-events-none fill-brand outline-none focus-visible:stroke-focus focus-visible:stroke-2', active === i && 'opacity-80')}
                  />
                  {i % labelEvery === 0 ? (
                    <text x={x + barW / 2} y={H - 8} textAnchor="middle" className="fill-fg-secondary text-xs">
                      {d.label}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </svg>
          {activeDatum && active !== null ? (
            <div
              role="status"
              className="pointer-events-none absolute z-tooltip -translate-x-1/2 rounded-md bg-surface-inverse px-3 py-1.5 text-sm text-fg-inverse shadow-md"
              style={{ left: `${((PAD.left + slot * active + slot / 2) / W) * 100}%`, top: 0 }}
            >
              <span className="font-semibold tabular-nums">{formatValue(activeDatum.value)}</span> {unit} · {activeDatum.label}
            </div>
          ) : null}
        </div>
      )}
    </figure>
  );
}
