import { X, longDate, type Scenario } from '@/data/exhibits';
import { Figure, YAxis, linear, usd, SERIES_1, INK } from './kit';

const signedPct = (v: number, d = 1) => `${v < 0 ? '−' : '+'}${Math.abs(v * 100).toFixed(d)}%`;

/** Our return per voting date against a passive favourite index on the same date, with the fitted line. */
export function FactorFigure({ scenario, onScenario }: { scenario: Scenario; onScenario: (s: Scenario) => void }) {
  const f = X.scenarios[scenario].factor;
  const fit = f.regression;
  const biggest = Math.max(...f.points.map((p) => p.cost));
  return (
    <Figure
      phoneHeight="21rem"
      testId="figure-factor"
      title="Our return against the favourite factor"
      sub={`One dot per voting date with purchases, ${fit.n} in all. Dot area is the dollars we spent on that date.`}
      source={`Factor: one share of every favourite at its opening ask, held to settlement, with fees and ${scenario} extra cost. Line: least squares, each date weighted equally.`}
      legend={<><span><i className="line" style={{ color: SERIES_1 }} />Fitted line, slope β</span><span><i className="line" style={{ color: INK, opacity: 0.5, borderTopStyle: 'dashed' }} />Same return as the factor</span></>}
      table={{
        head: ['Voting date', 'Contracts in the factor', 'Factor return', 'Our return', 'We spent'],
        rows: f.points.map((p) => [longDate(p.date), p.contracts, signedPct(p.index), signedPct(p.strategy), usd(p.cost)]),
      }}
      controls={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '1rem', flexWrap: 'wrap' }}>
          <div className="tiles" style={{ flex: 1, minWidth: '16rem' }}>
            <div className="tile"><div className="k">Beta, with standard error</div><div className="v">{fit.beta.toFixed(2)} ± {fit.se_beta.toFixed(2)}</div></div>
            <div className="tile"><div className="k">Variance explained, R²</div><div className="v">{fit.r2.toFixed(2)}</div></div>
            <div className="tile"><div className="k">Alpha per date, with standard error</div><div className="v">{signedPct(fit.alpha)} ± {(fit.se_alpha * 100).toFixed(1)}</div></div>
          </div>
          <div className="seg" role="group" aria-label="Execution assumptions">
            {(['normal', 'stressed'] as const).map((s) => (
              <button key={s} aria-pressed={scenario === s} onClick={() => onScenario(s)} data-testid={`button-factor-${s}`}>{s === 'normal' ? 'Normal' : 'Stressed'}</button>
            ))}
          </div>
        </div>
      }
    >
      {({ w, h, rem }, setTip) => {
        const m = { l: 3.4 * rem, r: 1 * rem, t: 0.9 * rem, b: 3.2 * rem };
        const x = linear(-1.08, 0.4, m.l, w - m.r);
        const y = linear(-1.15, 1.15, h - m.b, m.t);
        const y0 = h - m.b;
        const radius = (cost: number) => Math.max(0.28 * rem, Math.sqrt(cost / biggest) * 1.5 * rem);
        const line = (a: number, bb: number, lo: number, hi: number) => `M${x(lo)},${y(a + bb * lo)}L${x(hi)},${y(a + bb * hi)}`;
        const xt = [-1, -0.75, -0.5, -0.25, 0, 0.25];
        const ordered = [...f.points].sort((a, b) => b.cost - a.cost);
        return (
          <svg role="img" aria-label={`Scatter of our return against the favourite factor by voting date. Fitted slope ${fit.beta.toFixed(2)}`} key={scenario}>
            <YAxis ticks={[-1, -0.5, 0, 0.5, 1]} y={y} x0={m.l} x1={w - m.r} rem={rem} format={(v) => (v === 0 ? '0%' : signedPct(v, 0))} />
            <line className="fig-axis" x1={m.l} x2={w - m.r} y1={y0} y2={y0} />
            {xt.map((t) => (
              <text key={t} className="fig-tick" x={x(t)} y={y0 + 1.15 * rem} textAnchor="middle" fontSize={0.72 * rem}>{t === 0 ? '0%' : signedPct(t, 0)}</text>
            ))}
            <text className="fig-muted" x={(m.l + w - m.r) / 2} y={y0 + 2.4 * rem} textAnchor="middle" fontSize={0.76 * rem}>Return of the favourite factor on that date</text>
            <text className="fig-muted" x={m.l + 0.4 * rem} y={m.t + 0.2 * rem} fontSize={0.76 * rem}>Our return on the dollars spent that date</text>
            <line x1={x(0)} x2={x(0)} y1={m.t} y2={y0} stroke={INK} strokeWidth={1} opacity={0.3} />
            <line x1={m.l} x2={w - m.r} y1={y(0)} y2={y(0)} stroke={INK} strokeWidth={1} opacity={0.3} />
            <path d={line(0, 1, -1.05, 0.38)} fill="none" stroke={INK} strokeWidth={1.25} strokeDasharray="4 4" opacity={0.5} />
            <path d={line(fit.alpha, fit.beta, -0.84, 0.38)} fill="none" stroke={SERIES_1} strokeWidth={2} strokeLinecap="round" pathLength={1} className="draw" />
            {ordered.map((p, i) => (
              <circle key={p.date} cx={x(p.index)} cy={y(p.strategy)} r={radius(p.cost)} fill={INK} fillOpacity={0.3} stroke="var(--plate)" strokeWidth={2}
                className="fade-in" style={{ animationDelay: `${0.25 + i * 0.02}s` }} />
            ))}
            <g className="fade-in" style={{ animationDelay: '1s' }}>
              <text className="fig-text fig-halo" x={x(0.38)} y={y(fit.alpha + fit.beta * 0.38) - 0.7 * rem} textAnchor="end" fontSize={0.86 * rem} fontWeight={650}>β = {fit.beta.toFixed(2)}</text>
              {ordered.slice(0, 2).map((p) => (
                <text key={p.date} className="fig-muted fig-halo" x={x(p.index) - radius(p.cost) - 0.4 * rem} y={y(p.strategy)} dy="0.32em" textAnchor="end" fontSize={0.72 * rem}>{longDate(p.date)}</text>
              ))}
            </g>
            {ordered.slice().reverse().map((p) => (
              <circle key={p.date} className="fig-hit" tabIndex={0} cx={x(p.index)} cy={y(p.strategy)} r={Math.max(radius(p.cost), 0.75 * rem)}
                aria-label={`${longDate(p.date)}: factor ${signedPct(p.index)}, ours ${signedPct(p.strategy)}, ${usd(p.cost)} spent`}
                onPointerMove={() => setTip({ x: x(p.index), y: y(p.strategy) - radius(p.cost) - 0.3 * rem, body: (
                  <>
                    <div>{longDate(p.date)}</div>
                    <div><b>{signedPct(p.strategy)}</b> ours, <b>{signedPct(p.index)}</b> factor</div>
                    <div>{usd(p.cost)} spent, {p.contracts} {p.contracts === 1 ? 'contract' : 'contracts'}</div>
                  </>) })} />
            ))}
          </svg>
        );
      }}
    </Figure>
  );
}
