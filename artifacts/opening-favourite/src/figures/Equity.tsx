import { useMemo } from 'react';
import { X, longDate, type Scenario } from '@/data/exhibits';
import { Figure, YAxis, linear, pct, usd, SERIES_1, INK } from './kit';

const DAY = 86400;
const utc = (y: number, m: number, d = 1) => Date.UTC(y, m - 1, d) / 1000;
const fmt = (ts: number) => new Date(ts * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const stamp = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 1000;
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The equity curve, with profit booked on each voting date and the fall from each running peak shaded. */
export function EquityFigure({ scenario, onScenario }: { scenario: Scenario; onScenario: (s: Scenario) => void }) {
  const perf = X.scenarios[scenario].performance;
  const t0 = stamp(perf.start), t1 = stamp(perf.end) + 12 * DAY;
  // Each point carries the equity and the highest equity reached so far.
  const path = useMemo(() => {
    let peak = 1000;
    return perf.curve.map(([date, level]) => { peak = Math.max(peak, level); return { t: stamp(date), v: level, peak }; });
  }, [perf]);
  const last = path[path.length - 1]!;
  const trough = stamp(perf.drawdown_trough);
  const low = path.reduce((a, b) => (b.t <= trough + DAY ? b : a), path[0]!);
  let running = 1000;
  const rows = perf.month_labels.map((label, i) => {
    const r = perf.monthly_returns[i]!;
    running *= 1 + r;
    const [y, m] = label.split('-').map(Number);
    return [`${MONTH[m! - 1]} ${y}`, r === 0 ? '0.00%' : `${r > 0 ? '+' : '−'}${Math.abs(r * 100).toFixed(2)}%`, usd(running)];
  });
  return (
    <Figure
      phoneHeight="19rem"
      testId="figure-equity"
      title={`$1,000 became ${usd(1000 + perf.total_return * 1000)}`}
      sub="The account's equity after each voting date. The shaded gap is the drawdown: how far equity sits below its best level so far."
      source={`${scenario === 'normal' ? 'Normal' : 'Stressed'} execution. Each contract's profit is booked on its voting date, when the result is decided. The table lists monthly returns.`}
      legend={<><span><i className="line" style={{ color: SERIES_1 }} />Equity</span><span><i style={{ background: INK, opacity: 0.16 }} />Drawdown from the running peak</span></>}
      table={{ head: ['Month', 'Return', 'Equity at month end'], rows }}
      controls={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '1rem', flexWrap: 'wrap' }}>
          <div className="tiles" style={{ flex: 1, minWidth: '16rem' }}>
            <div className="tile"><div className="k">Months with a result</div><div className="v">{perf.months_up} up, {perf.months_down} down</div></div>
            <div className="tile"><div className="k">Best month</div><div className="v">+{pct(perf.best_month)}</div></div>
            <div className="tile"><div className="k">Lowest equity</div><div className="v">{usd(perf.lowest_equity, 0)}</div></div>
          </div>
          <div className="seg" role="group" aria-label="Execution assumptions">
            {(['normal', 'stressed'] as const).map((s) => (
              <button key={s} aria-pressed={scenario === s} onClick={() => onScenario(s)} data-testid={`button-equity-${s}`}>{s === 'normal' ? 'Normal' : 'Stressed'}</button>
            ))}
          </div>
        </div>
      }
    >
      {({ w, h, rem }, setTip) => {
        const m = { l: 3.7 * rem, r: 1 * rem, t: 1.2 * rem, b: 2 * rem };
        const x = linear(t0, t1, m.l, w - m.r);
        const y = linear(850, 1400, h - m.b, m.t);
        const y0 = h - m.b;
        // Step-after: equity holds until the next day a contract settles.
        const step = (key: 'v' | 'peak') => {
          let d = `M${x(t0)},${y(1000)}`;
          let prev = 1000;
          for (const p of path) { d += `L${x(p.t)},${y(prev)}L${x(p.t)},${y(p[key])}`; prev = p[key]; }
          return d + `L${x(t1)},${y(prev)}`;
        };
        const under = () => {
          let top = `M${x(t0)},${y(1000)}`, back = '';
          let pv = 1000, pp = 1000;
          const pts: [number, number][] = [[x(t0), y(1000)]];
          for (const p of path) {
            top += `L${x(p.t)},${y(pp)}L${x(p.t)},${y(p.peak)}`;
            pts.push([x(p.t), y(pv)], [x(p.t), y(p.v)]);
            pv = p.v; pp = p.peak;
          }
          top += `L${x(t1)},${y(pp)}`;
          pts.push([x(t1), y(pv)]);
          for (let i = pts.length - 1; i >= 0; i--) back += `L${pts[i]![0]},${pts[i]![1]}`;
          return `${top}${back}Z`;
        };
        const ticks = [[2024, 7], [2025, 1], [2025, 7], [2026, 1], [2026, 7]] as const;
        const nearest = (px: number) => {
          const t = t0 + ((px - m.l) / (w - m.l - m.r)) * (t1 - t0);
          let best = { t: t0, v: 1000, peak: 1000 };
          for (const p of path) { if (p.t <= t) best = p; else break; }
          return best;
        };
        return (
          <svg role="img" aria-label={`Equity curve from $1,000 to ${usd(last.v)} with drawdowns shaded`}
            onPointerMove={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              const px = e.clientX - box.left;
              if (px < m.l || px > w - m.r) { setTip(null); return; }
              const p = nearest(px);
              const dd = p.v / p.peak - 1;
              setTip({ x: px, y: y(p.peak), body: <><div>{fmt(p.t)}</div><div><b>{usd(p.v)}</b> equity</div><div>{dd < -0.0005 ? <><b>−{pct(Math.abs(dd))}</b> below the peak</> : 'at its peak'}</div></> });
            }}>
            <YAxis ticks={[900, 1000, 1100, 1200, 1300, 1400]} y={y} x0={m.l} x1={w - m.r} rem={rem} format={(v) => `$${v.toLocaleString('en-US')}`} />
            <line className="fig-axis" x1={m.l} x2={w - m.r} y1={y0} y2={y0} />
            {ticks.map(([yr, mo]) => (
              <text key={`${yr}-${mo}`} className="fig-tick" x={x(utc(yr, mo))} y={y0 + 1.15 * rem} textAnchor="middle" fontSize={0.72 * rem}>{MONTH[mo - 1]} {yr}</text>
            ))}
            <line x1={m.l} x2={w - m.r} y1={y(1000)} y2={y(1000)} stroke={INK} strokeWidth={1} strokeDasharray="3 4" opacity={0.5} />
            <path d={under()} fill={INK} opacity={0.14} className="fade-in" style={{ animationDelay: '.9s' }} />
            <path d={step('v')} fill="none" stroke={SERIES_1} strokeWidth={2} strokeLinejoin="round" pathLength={1} className="draw" />
            <g className="fade-in" style={{ animationDelay: '1s' }}>
              <circle cx={x(last.t)} cy={y(last.v)} r={Math.max(4.5, 0.3 * rem)} fill={SERIES_1} stroke="var(--plate)" strokeWidth={2} />
              <text className="fig-text fig-halo" x={x(t1)} y={y(last.v) - 1.85 * rem} textAnchor="end" fontSize={0.92 * rem} fontWeight={650}>{usd(last.v)}</text>
              <text className="fig-muted fig-halo" x={x(t1)} y={y(last.v) - 0.8 * rem} textAnchor="end" fontSize={0.72 * rem}>+{pct(perf.total_return, 2)} at the cutoff</text>
              <text className="fig-muted fig-halo" x={x(t0) + 0.5 * rem} y={y(1000) + 1.1 * rem} fontSize={0.72 * rem}>starting $1,000</text>
              <text className="fig-text fig-halo" x={x(low.t) - 0.8 * rem} y={y(low.v) + 0.9 * rem} textAnchor="end" fontSize={0.78 * rem} fontWeight={600}>max drawdown −{pct(Math.abs(perf.max_drawdown))}</text>
              <text className="fig-muted fig-halo" x={x(low.t) - 0.8 * rem} y={y(low.v) + 1.95 * rem} textAnchor="end" fontSize={0.72 * rem}>{longDate(perf.drawdown_peak)} to {longDate(perf.drawdown_trough)}</text>
            </g>
          </svg>
        );
      }}
    </Figure>
  );
}
