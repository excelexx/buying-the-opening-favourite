import { X, type Scenario } from '@/data/exhibits';
import { Figure, hbarPath, linear, pct, signedUsd, usd, SERIES_1, INK } from './kit';

type Row = { key: string; name: string; how: string; margin: number; net: number; cost: number; win: number; ours?: boolean };

const signedPct = (v: number, d = 1) => `${v < 0 ? '−' : '+'}${Math.abs(v * 100).toFixed(d)}%`;

/** Return per dollar staked: our rule against the market portfolio, its two halves and the mirror rule. */
export function BenchmarksFigure({ scenario, onScenario }: { scenario: Scenario; onScenario: (s: Scenario) => void }) {
  const e = X.scenarios[scenario];
  const b = e.benchmarks;
  const rows: Row[] = [
    { key: 'ours', name: 'Our rule', how: 'favourite side, full replay', margin: e.identity.margin, net: e.identity.net, cost: e.identity.cost, win: e.identity.win_rate, ours: true },
    { key: 'index', name: 'Favourites at the open', how: 'one share each, held to settlement', margin: b.open.favourite.margin, net: b.open.favourite.net, cost: b.open.favourite.cost, win: b.open.favourite.win_rate },
    { key: 'market', name: 'The market portfolio', how: 'both sides of every contract', margin: b.open.both.margin, net: b.open.both.net, cost: b.open.both.cost, win: 0.5 },
    { key: 'mirror', name: 'The mirror rule', how: 'longshot side, full replay', margin: b.mirror.margin, net: b.mirror.net, cost: b.mirror.cost, win: b.mirror.win_rate },
    { key: 'longshot', name: 'Longshots at the open', how: 'one share each, held to settlement', margin: b.open.longshot.margin, net: b.open.longshot.net, cost: b.open.longshot.cost, win: b.open.longshot.win_rate },
  ];
  return (
    <Figure
      phoneHeight="24rem"
      testId="figure-benchmarks"
      title="Return on every dollar staked"
      sub={`The same ${b.open.both.contracts} settled contracts, five ways. Only the side and the timing differ.`}
      source={`"At the open" buys at the first usable quote, with fees and ${scenario} extra cost. A full replay runs the whole rule through the shared $1,000 account and the ${scenario} fill model.`}
      table={{
        head: ['Portfolio', 'How', 'Staked', 'Net', 'Per dollar staked', 'Shares that won'],
        rows: rows.map((r) => [r.name, r.how, usd(r.cost), signedUsd(r.net), signedPct(r.margin, 2), r.key === 'market' ? 'one side of each' : pct(r.win)]),
      }}
      controls={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '1rem', flexWrap: 'wrap' }}>
          <div className="tiles" style={{ flex: 1, minWidth: '16rem' }}>
            <div className="tile"><div className="k">Our rule over the market portfolio</div><div className="v">+{(b.excess_over_market * 100).toFixed(1)} points</div></div>
            <div className="tile"><div className="k">Over favourites at the open</div><div className="v">+{(b.excess_over_index * 100).toFixed(1)} points</div></div>
            <div className="tile"><div className="k">Over the mirror rule</div><div className="v">+{(b.excess_over_mirror * 100).toFixed(1)} points</div></div>
          </div>
          <div className="seg" role="group" aria-label="Execution assumptions">
            {(['normal', 'stressed'] as const).map((s) => (
              <button key={s} aria-pressed={scenario === s} onClick={() => onScenario(s)} data-testid={`button-bench-${s}`}>{s === 'normal' ? 'Normal' : 'Stressed'}</button>
            ))}
          </div>
        </div>
      }
    >
      {({ w, h, rem }, setTip) => {
        const narrow = w < 26 * rem;
        const m = { l: narrow ? 0.4 * rem : 12.2 * rem, r: 1.2 * rem, t: 0.6 * rem, b: 2.1 * rem };
        const x = linear(-0.45, 0.1, m.l, w - m.r);
        const band = (h - m.t - m.b) / rows.length;
        const bar = Math.min(band * (narrow ? 0.34 : 0.46), 2 * rem);
        const ticks = [-0.4, -0.3, -0.2, -0.1, 0, 0.1];
        return (
          <svg role="img" aria-label="Return per dollar staked for our rule and four benchmark portfolios" key={scenario}>
            {ticks.map((t) => (
              <g key={t}>
                <line className="fig-grid" x1={x(t)} x2={x(t)} y1={m.t} y2={h - m.b} />
                <text className="fig-tick" x={x(t)} y={h - m.b + 1.15 * rem} textAnchor="middle" fontSize={0.72 * rem}>{t === 0 ? '0%' : `${t > 0 ? '+' : '−'}${Math.abs(Math.round(t * 100))}%`}</text>
              </g>
            ))}
            {rows.map((r, i) => {
              const cy = m.t + band * (i + 0.5) + (narrow ? 0.55 * rem : 0);
              const up = r.margin >= 0;
              const end = x(r.margin);
              // A long loss bar has no room to its left, so its value sits inside the bar.
              const inside = r.margin < -0.28;
              return (
                <g key={r.key}>
                  {narrow ? (
                    <text className="fig-text" x={m.l} y={cy - bar / 2 - 0.45 * rem} fontSize={0.8 * rem} fontWeight={r.ours ? 700 : 500}>{r.name}</text>
                  ) : (
                    <>
                      <text className="fig-text" x={m.l - 0.7 * rem} y={cy - 0.2 * rem} textAnchor="end" fontSize={0.84 * rem} fontWeight={r.ours ? 700 : 500}>{r.name}</text>
                      <text className="fig-muted" x={m.l - 0.7 * rem} y={cy + 0.9 * rem} textAnchor="end" fontSize={0.7 * rem}>{r.how}</text>
                    </>
                  )}
                  <path d={hbarPath(x(0), end, cy - bar / 2, bar, 4)} fill={up ? SERIES_1 : INK} fillOpacity={up ? (r.ours ? 1 : 0.55) : 0.78}
                    className="grow-right" style={{ animationDelay: `${i * 0.08}s`, transformOrigin: up ? '0% 50%' : '100% 50%' }} />
                  <text className={inside ? 'fade-in' : 'fig-text fig-halo fade-in'} style={{ animationDelay: `${0.5 + i * 0.08}s`, fontFamily: 'var(--font-sans)', fill: inside ? 'var(--plate)' : undefined }}
                    x={up || inside ? end + 0.5 * rem : end - 0.5 * rem} y={cy} dy="0.34em"
                    textAnchor={up || inside ? 'start' : 'end'} fontSize={(r.ours ? 1 : 0.86) * rem} fontWeight={r.ours ? 700 : 600}>{signedPct(r.margin)}</text>
                  <rect className="fig-hit" tabIndex={0} x={m.l} width={Math.max(0, w - m.l - m.r)} y={m.t + band * i} height={band}
                    aria-label={`${r.name}, ${r.how}: ${signedPct(r.margin, 2)} per dollar staked, ${signedUsd(r.net)} on ${usd(r.cost)}`}
                    onPointerMove={() => setTip({ x: (x(0) + end) / 2, y: cy - bar / 2 - 0.3 * rem, body: (
                      <>
                        <div>{r.name}: {r.how}</div>
                        <div><b>{signedPct(r.margin, 2)}</b> per dollar staked</div>
                        <div><b>{signedUsd(r.net)}</b> on {usd(r.cost)} staked</div>
                      </>) })} />
                </g>
              );
            })}
            <line x1={x(0)} x2={x(0)} y1={m.t} y2={h - m.b} stroke={INK} strokeWidth={1.25} opacity={0.75} />
          </svg>
        );
      }}
    </Figure>
  );
}
