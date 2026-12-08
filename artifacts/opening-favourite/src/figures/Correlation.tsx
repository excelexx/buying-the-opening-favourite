import { X, NORMAL, type Level } from '@/data/exhibits';
import { Figure, XAxis, YAxis, linear, pct, usd, signedUsd, SERIES_1, SERIES_2, INK } from './kit';

export const sdAt = (rho: number) => Math.sqrt(NORMAL.risk.own_variance + rho * NORMAL.risk.same_night_cross);
export const zAt = (rho: number) => (NORMAL.risk.net - NORMAL.risk.null_mean) / sdAt(rho);
/** Independent-bet equivalent of n equal bets that share pairwise correlation rho. */
export const effective = (n: number, rho: number) => n / (1 + (n - 1) * rho);
/** One-sided normal tail, P(Z ≥ z). Abramowitz and Stegun 7.1.26, good to about 1e-7. */
export function tail(z: number) {
  const t = 1 / (1 + (0.3275911 * Math.abs(z)) / Math.SQRT2);
  const poly = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  const p = 0.5 * poly * Math.exp((-z * z) / 2);
  return z >= 0 ? p : 1 - p;
}

const rhoText = (rho: number) => (rho === 0 ? '0' : rho.toFixed(rho * 100 === Math.round(rho * 100) ? 2 : 3));

/** The profit as a z-score against a fair market, and the chance of luck that goes with it, as same-night correlation rises. */
export function CorrelationFigure() {
  const sig = NORMAL.significance;
  const night = sig.night.contracts;
  const marks: { key: string; name: string; level: Level; color: string; tone?: 'yes' | 'no' }[] = [
    { key: 'independent', name: 'Zero correlation', level: sig.independent, color: INK },
    { key: 'estimate', name: 'Point estimate', level: sig.estimate, color: SERIES_1, tone: 'yes' },
    { key: 'bound', name: 'Upper null bound', level: sig.bound, color: SERIES_2, tone: 'no' },
  ];
  return (
    <Figure
      testId="figure-correlation"
      title={`How surprising is ${signedUsd(NORMAL.risk.net)} profit?`}
      sub="Z-score and one-sided chance of luck, as the correlation between same-night contracts rises."
      source={`Model: each of ${NORMAL.positions.settled} settled positions is one weighted coin, and every same-night pair shares one correlation. A fair market expects a loss equal to fees and costs, ${usd(NORMAL.risk.null_mean)}. Chance of luck: how often a normal draw from that fair market pays at least this much. Estimate: intraclass correlation of standardized surprises, ${X.opening.settled} opening prices.`}
      table={{
        head: ['Correlation', 'Std. dev. of profit', 'Z-score', 'Chance of luck', `${night} contracts count as`],
        rows: [0, 0.01, sig.estimate.rho, sig.double.rho, sig.bound.rho, 0.2, 0.3, 0.5].map((r) => [rhoText(r), usd(sdAt(r), 0), zAt(r).toFixed(2), pct(tail(zAt(r))), `${effective(night, r).toFixed(r === 0 ? 0 : 1)} bets`]),
      }}
      controls={
        <div className="levels">
          {marks.map((m) => (
            <div key={m.key} className="level" data-tone={m.tone} data-testid={`level-${m.key}`}>
              <div className="k"><i style={{ background: m.color }} />{m.name} (ρ = {rhoText(m.level.rho)})</div>
              <div className="v">z = {m.level.z.toFixed(2)}</div>
              <div className="d">{pct(m.level.p)} chance of luck</div>
            </div>
          ))}
        </div>
      }
    >
      {({ w, h, rem }, setTip) => {
        const m = { l: 2.6 * rem, r: 1.1 * rem, t: 0.9 * rem, b: 2.9 * rem };
        const x = linear(0, 0.5, m.l, w - m.r);
        const y = linear(0, 2, h - m.b, m.t);
        const y0 = h - m.b;
        const pts = Array.from({ length: 101 }, (_, i) => i * 0.005);
        const line = pts.map((r, i) => `${i ? 'L' : 'M'}${x(r)},${y(zAt(r))}`).join('');
        const dot = Math.max(5, 0.36 * rem);
        const bound = sig.bound.rho;
        return (
          <svg role="img" aria-label="Z-score of the profit against a fair market as same-night correlation rises, with three marked cases"
            onPointerMove={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              const px = e.clientX - box.left;
              if (px < m.l || px > w - m.r) { setTip(null); return; }
              const r = Math.min(0.5, Math.max(0, ((px - m.l) / (w - m.l - m.r)) * 0.5));
              setTip({ x: x(r), y: y(zAt(r)) - 0.4 * rem, body: <><div>ρ = {r.toFixed(3)}</div><div><b>z = {zAt(r).toFixed(2)}</b></div><div><b>{pct(tail(zAt(r)))}</b> chance of luck</div></> });
            }}
            onPointerLeave={() => setTip(null)}>
            <YAxis ticks={[0, 0.5, 1, 1.5, 2]} y={y} x0={m.l} x1={w - m.r} rem={rem} format={(v) => v.toFixed(1)} />
            <XAxis ticks={[0, 0.1, 0.2, 0.3, 0.4, 0.5]} x={x} y0={y0} x0={m.l} x1={w - m.r} rem={rem} format={(v) => v.toFixed(1)} label="Correlation ρ between contracts decided on the same night" />
            <rect x={x(0)} width={x(bound) - x(0)} y={m.t} height={Math.max(0, y0 - m.t)} fill={INK} fillOpacity={0.07} className="fade-in" />
            <text className="fig-muted fade-in" x={x(bound) + 0.5 * rem} y={y0 - 0.6 * rem} fontSize={0.74 * rem}>shuffled dates reach {bound.toFixed(2)}</text>
            <line x1={m.l} x2={w - m.r} y1={y(1.645)} y2={y(1.645)} stroke={INK} strokeWidth={1.25} strokeDasharray="5 5" opacity={0.6} />
            <text className="fig-muted" x={w - m.r} y={y(1.645) - 0.45 * rem} textAnchor="end" fontSize={0.74 * rem}>the usual bar: a 1 in 20 chance of luck</text>
            <path d={`${line}L${x(0.5)},${y(0)}L${x(0)},${y(0)}Z`} fill={SERIES_1} opacity={0.1} />
            <path d={line} fill="none" stroke={SERIES_1} strokeWidth={2} strokeLinejoin="round" pathLength={1} className="draw" />
            <g className="fade-in" style={{ animationDelay: '.9s' }}>
              <line x1={x(sig.estimate.rho)} x2={x(sig.estimate.rho)} y1={y(sig.estimate.z)} y2={y0} stroke={SERIES_1} strokeWidth={1.25} />
              {marks.map((mk) => (
                <circle key={mk.key} cx={x(mk.level.rho)} cy={y(mk.level.z)} r={dot} fill={mk.color} stroke="var(--plate)" strokeWidth={2} />
              ))}
              <text className="fig-text fig-halo" x={x(sig.estimate.rho) + 0.7 * rem} y={y(sig.estimate.z) - 0.8 * rem} fontSize={0.78 * rem} fontWeight={600}>our estimate, z = {sig.estimate.z.toFixed(2)}</text>
            </g>
          </svg>
        );
      }}
    </Figure>
  );
}
