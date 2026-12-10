import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Table2, BarChart3 } from 'lucide-react';
import { formatINR, formatINRCompact } from '../lib/money';

export interface ChartRow {
  key: string;
  label: string;
  longLabel: string;
  values: number[];
}
export interface ChartSeries {
  name: string;
  /** CSS colour, normally a var(--series-n) token. */
  color: string;
}

const M = { top: 22, right: 8, bottom: 26, left: 46 };
const GAP = 2; // surface gap between stacked segments
const RADIUS = 4;

function niceMax(v: number): number {
  if (v <= 0) return 100_00;
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * exp >= v) return m * exp;
  return 10 * exp;
}

/** Rect with only the top corners rounded (data end), square at the baseline. */
function topRoundedRect(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, h, w / 2);
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
}

/**
 * Stacked column chart drawn in SVG at the container's real pixel width, with
 * animated growth, a per-column hover/focus tooltip, a legend and a table view.
 */
export function BarChart({ rows, series, height = 230, title }: { rows: ChartRow[]; series: ChartSeries[]; height?: number; title: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(560);
  const [hover, setHover] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(240, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [asTable]);

  const totals = rows.map((r) => r.values.reduce((a, b) => a + b, 0));
  const max = niceMax(Math.max(0, ...totals));
  const innerW = width - M.left - M.right;
  const innerH = height - M.top - M.bottom;
  const band = innerW / Math.max(rows.length, 1);
  const barW = Math.min(24, band * 0.56);
  const y = (v: number) => M.top + innerH - (v / max) * innerH;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const allZero = totals.every((t) => t === 0);
  const labelIdx = useMemo(() => {
    // Label the most recent non-zero column only (selective direct labelling).
    for (let i = totals.length - 1; i >= 0; i--) if (totals[i] > 0) return i;
    return -1;
  }, [totals]);

  const tip = hover !== null ? rows[hover] : null;
  // Skip every other x label when columns are too narrow for them (always keep the latest).
  const labelStep = band < 52 ? 2 : 1;
  const showLabel = (i: number) => (rows.length - 1 - i) % labelStep === 0;

  return (
    <div className="chart">
      <div className="row between wrap" style={{ marginBottom: 10 }}>
        {series.length > 1 ? (
          <div className="legend" aria-label="Legend">
            {series.map((s) => (
              <span key={s.name}>
                <i className="swatch" style={{ background: s.color }} />
                {s.name}
              </span>
            ))}
          </div>
        ) : (
          <span />
        )}
        <button type="button" className="link-btn" onClick={() => setAsTable((v) => !v)} aria-pressed={asTable}>
          {asTable ? <BarChart3 size={15} /> : <Table2 size={15} />}
          {asTable ? 'Show chart' : 'Show table'}
        </button>
      </div>

      {asTable ? (
        <div className="table-wrap" style={{ border: '1px solid var(--border)', borderRadius: 12 }}>
          <table className="table">
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr>
                <th>Time</th>
                {series.map((s) => (
                  <th key={s.name} className="r">
                    {s.name}
                  </th>
                ))}
                {series.length > 1 && <th className="r">Total</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.key}>
                  <td>{r.longLabel}</td>
                  {r.values.map((v, j) => (
                    <td key={j} className="r">
                      {formatINR(v)}
                    </td>
                  ))}
                  {series.length > 1 && (
                    <td className="r">
                      <b>{formatINR(totals[i])}</b>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={wrap} style={{ position: 'relative' }} onMouseLeave={() => setHover(null)}>
          <svg className="plot" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${title}. Use Show table for exact values.`}>
            {ticks.map((t) => (
              <g key={t}>
                <line className="gridline" x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} />
                <text className="axis-label" x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end">
                  {formatINRCompact(t)}
                </text>
              </g>
            ))}
            {rows.map((r, i) => {
              const cx = M.left + band * i + band / 2;
              let acc = 0;
              const nonZero = r.values.map((v, j) => (v > 0 ? j : -1)).filter((j) => j >= 0);
              const topIdx = nonZero[nonZero.length - 1];
              return (
                <g key={r.key} className={`bar-group ${hover !== null && hover !== i ? 'dim' : ''}`}>
                  <rect className={`hover-band ${hover === i ? 'on' : ''}`} x={M.left + band * i + 2} y={M.top} width={band - 4} height={innerH} rx={8} />
                  {r.values.map((v, j) => {
                    if (v <= 0) return null;
                    const y0 = y(acc);
                    acc += v;
                    const y1 = y(acc);
                    const isTop = j === topIdx;
                    const gap = j === nonZero[0] ? 0 : GAP;
                    const h = Math.max(1, y0 - y1 - gap);
                    const x = cx - barW / 2;
                    return isTop ? (
                      <path key={j} className="bar" d={topRoundedRect(x, y1, barW, h, RADIUS)} fill={series[j].color} style={{ animationDelay: `${i * 45}ms` }} />
                    ) : (
                      <rect key={j} className="bar" x={x} y={y1} width={barW} height={h} fill={series[j].color} style={{ animationDelay: `${i * 45}ms` }} />
                    );
                  })}
                  {i === labelIdx && (
                    <text className="axis-label" x={cx} y={y(totals[i]) - 7} textAnchor="middle" style={{ fill: 'var(--text-2)', fontWeight: 650 }}>
                      {formatINRCompact(totals[i])}
                    </text>
                  )}
                  {(showLabel(i) || hover === i) && (
                    <text className="axis-label" x={cx} y={height - 8} textAnchor="middle" style={hover === i ? { fill: 'var(--text)', fontWeight: 650 } : undefined}>
                      {r.label}
                    </text>
                  )}
                  <rect
                    className="hit"
                    x={M.left + band * i}
                    y={M.top - 10}
                    width={band}
                    height={innerH + 10 + M.bottom}
                    tabIndex={0}
                    aria-label={`${r.longLabel}: ${formatINR(totals[i])}`}
                    onMouseEnter={() => setHover(i)}
                    onFocus={() => setHover(i)}
                    onBlur={() => setHover(null)}
                    onTouchStart={() => setHover(i)}
                  />
                </g>
              );
            })}
          </svg>
          {allZero && (
            <div className="muted small" style={{ position: 'absolute', inset: `${M.top}px ${M.right}px ${M.bottom}px ${M.left}px`, display: 'grid', placeItems: 'center', pointerEvents: 'none' }}>
              No spending yet
            </div>
          )}
          {tip && hover !== null && (
            <div className="chart-tip" style={{ left: Math.min(Math.max(M.left + band * hover + band / 2, 90), width - 90), top: Math.max(y(totals[hover]), M.top + 40) }}>
              <div className="t">{tip.longLabel}</div>
              {series.map((s, j) => (
                <div className="r" key={s.name}>
                  <span>
                    <i className="swatch" style={{ background: s.color }} />
                    {s.name}
                  </span>
                  <b>{formatINR(tip.values[j])}</b>
                </div>
              ))}
              {series.length > 1 && (
                <div className="r total">
                  <span>Total</span>
                  <b>{formatINR(totals[hover])}</b>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
