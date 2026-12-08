import { useState } from 'react';
import type { Slide } from '@/deck';
import { X, NORMAL, STRESSED, FRICTION, fee, longDate, type Scenario } from '@/data/exhibits';
import { Card, Copy, Plate, Points, Lead, Foot, Takeaway, Tiles } from '@/components/Layout';
import { Tex } from '@/components/Tex';
import { cents, pct, signedUsd, usd } from '@/figures/kit';
import { CalibrationFigure } from '@/figures/Calibration';
import { BreakEvenFigure, bucketFor } from '@/figures/BreakEven';
import { LedgerFigure } from '@/figures/Ledger';
import { CapitalFigure } from '@/figures/Capital';
import { SourcesFigure, type SourceView } from '@/figures/Sources';
import { CorrelationFigure } from '@/figures/Correlation';
import { DatesFigure, type DateView } from '@/figures/Dates';
import { RobustnessFigure } from '@/figures/Robustness';
import { EquityFigure } from '@/figures/Equity';
import { BenchmarksFigure } from '@/figures/Benchmarks';
import { FactorFigure } from '@/figures/Factor';
import { Overfitting } from './Overfitting';

const o = X.opening;
const int = (v: number) => Math.round(v).toLocaleString('en-US');
const f2 = (v: number) => v.toFixed(2).replace('-', '−');
const signedPct = (v: number, d = 1) => `${v < 0 ? '−' : '+'}${Math.abs(v * 100).toFixed(d)}%`;
const ROMNEY = 'https://ssrn.com/abstract=2322420';
const STATE: Record<string, string> = { TX: 'Texas', FL: 'Florida', CA: 'California' };
/** Cents without a trailing zero: 93¢, 92.5¢. */
const plainCents = (v: number) => `${Number((v * 100).toFixed(1))}¢`;
const rhoText = (rho: number) => rho.toFixed(rho * 100 === Math.round(rho * 100) ? 2 : 3);
const PAPER = 'https://www.ifo.de/en/cesifo/publications/2025/working-paper/makers-and-takers-economics-kalshi-prediction-market';
const link = { textDecoration: 'underline', textUnderlineOffset: '.15em' } as const;

/** Why the favourite: the market's own favourites are priced too low. */
function Thesis({ ch }: { ch: Slide }) {
  return (
    <>
      <Copy ch={ch}>
        <Lead>
          A contract that pays $1 if a candidate wins is a probability with a price tag. At 86¢ the market is saying 86%.
          If that were exactly right, no buying rule could win, and fees would make every rule lose.
        </Lead>
        <p className="body" style={{ marginTop: '.8rem' }}>
          So we ran a calibration test, looking for prices that are reliably off. As each buying window opened, three days before the vote, we noted the favourite’s price, then waited to see who won.
        </p>
        <Tiles items={[
          { k: 'Favourites were priced at', v: pct(o.mean_mid), d: `average of ${o.settled} contracts` },
          { k: 'They won', v: pct(o.win_rate), d: `${o.wins} of ${o.settled}` },
          { k: 'Gap', v: `+${(o.gap_mid.mean * 100).toFixed(1)} points`, d: 'won more often than priced' },
        ]} />
        <Takeaway>
          We never forecast an election. The market picks the side, and we bet it has not gone far enough.
          The gap sits in the strong favourites: above 70¢ every group won more often than it cost.
        </Takeaway>
        <Foot>
          This is the favourite-longshot bias: cheap contracts overpriced, expensive ones underpriced. It is documented across over 300,000 Kalshi contracts
          by <a href={PAPER} target="_blank" rel="noreferrer" style={link}>Bürgi, Deng and Whelan (2025)</a>.
          They find it weaker in politics, one reason we size the claim carefully later on.
        </Foot>
      </Copy>
      <Plate ch={ch}><CalibrationFigure /></Plate>
    </>
  );
}

/** One share: expected value, the fee hump, the break-even win rate. */
function Share({ ch }: { ch: Slide }) {
  const [price, setPrice] = useState(0.88);
  const [scenario, setScenario] = useState<Scenario>('normal');
  const c = FRICTION[scenario];
  const b = bucketFor(price);
  const need = price + fee(price) + c;
  const strong = o.buckets.filter((k) => k.lo >= 0.7);
  const gaps = strong.map((k) => k.win_rate - k.mean_ask);
  return (
    <>
      <Copy ch={ch}>
        <Lead>Buy one share at price <Tex>p</Tex>. It pays $1 with probability <Tex>q</Tex> and nothing otherwise. Everything else is built from its expected value.</Lead>
        <Tex block>{String.raw`\mathbb{E}[\text{profit}] \;=\; q \;-\; p \;-\; \underbrace{0.07\,p\,(1-p)}_{\text{taker fee}} \;-\; \underbrace{c}_{\text{slippage}}`}</Tex>
        <p className="body" style={{ marginTop: '.8rem' }}>Set it to zero and you get the break-even win rate:</p>
        <Tex block>{String.raw`q^{*} \;=\; p + 0.07\,p\,(1-p) + c`}</Tex>
        <div className="eq eq-sm" data-testid="live-breakeven" style={{ marginTop: '.5rem', color: 'var(--ink-soft)' }}>
          <Tex>{String.raw`q^{*} = ${price.toFixed(2)} + 0.07(${price.toFixed(2)})(${(1 - price).toFixed(2)}) + ${c.toFixed(3)} = ${(need * 100).toFixed(2)}\%`}</Tex>
        </div>
        <dl className="where">
          <dt><Tex>p</Tex></dt><dd>price paid, in dollars</dd>
          <dt><Tex>q</Tex></dt><dd>true chance the chosen side wins. The edge is <Tex>q - p</Tex></dd>
          <dt><Tex>c</Tex></dt><dd>modeled slippage per share: 0.1¢ normal, 1.1¢ stressed</dd>
        </dl>
        <Takeaway>
          The taker fee is a hump: {cents(fee(0.5), 2)} on a 50¢ coin flip, {cents(fee(0.95), 2)} at 95¢. Favourites are the cheapest contracts to trade.
          Above 70¢ the hurdle is at most {cents(fee(0.7) + c, 1)}, and the sample cleared the ask by {cents(Math.min(...gaps), 1)} to {cents(Math.max(...gaps), 1)}.
        </Takeaway>
        <Foot>
          At {Math.round(price * 100)}¢ a share must win {pct(need, 2)} of the time. Contracts that opened in this range won {pct(b.win_rate)}, {b.wins} of {b.n}.
        </Foot>
      </Copy>
      <Plate ch={ch}><BreakEvenFigure price={price} onPrice={setPrice} scenario={scenario} onScenario={setScenario} /></Plate>
    </>
  );
}

/** The account identity and the return split into margin and turnover. */
function Identity({ ch }: { ch: Slide }) {
  const [scenario, setScenario] = useState<Scenario>('normal');
  const id = X.scenarios[scenario].identity;
  return (
    <>
      <Copy ch={ch}>
        <Lead>Add up every share the account ever bought. Each one cost its price plus fees, and paid $1 or nothing.</Lead>
        <Tex block>{String.raw`\text{Profit} \;=\; \sum_i h_i\,(W_i - c_i) \;=\; H\,(\bar{w} - \bar{c})`}</Tex>
        <div className="eq eq-sm" data-testid="live-identity" style={{ marginTop: '.45rem' }}>
          <Tex>{String.raw`${id.shares.toLocaleString('en-US').replace(/,/g, '{,}')} \times (${id.win_rate.toFixed(6)} - ${id.avg_cost.toFixed(6)}) = \$${id.net.toFixed(2)}`}</Tex>
        </div>
        <dl className="where">
          <dt><Tex>H</Tex></dt><dd>shares bought across all markets</dd>
          <dt><Tex>{String.raw`\bar{w}`}</Tex></dt><dd>share of those that won, which is the average payout per share</dd>
          <dt><Tex>{String.raw`\bar{c}`}</Tex></dt><dd>average all-in cost per share: price, fees, extra cost</dd>
        </dl>
        <p className="body" style={{ marginTop: '.9rem' }}>The same profit as a return on capital, split into margin and turnover:</p>
        <Tex block small>{String.raw`\frac{\text{Profit}}{\$1{,}000} \;=\; \underbrace{\frac{\text{Profit}}{\text{Spent}}}_{\text{margin } ${(id.margin * 100).toFixed(3)}\%} \times \underbrace{\frac{\text{Spent}}{\$1{,}000}}_{\text{turnover } ${id.turnover.toFixed(3)}} \;=\; ${id.return_pct.toFixed(2)}\%`}</Tex>
        <Takeaway>
          The edge is thin: {cents(id.edge_per_share, 1)} on a {cents(id.avg_cost, 0)} share. The return is not, because settled cash goes
          straight back to work. The account was spent {id.turnover.toFixed(1)} times over.
        </Takeaway>
      </Copy>
      <Plate ch={ch}><LedgerFigure scenario={scenario} onScenario={setScenario} /></Plate>
    </>
  );
}

/** One shared account: reservation, pro-rata funding, the fill model, and sizing. */
function Capital({ ch }: { ch: Slide }) {
  const cap = NORMAL.capital;
  return (
    <>
      <Copy ch={ch}>
        <Lead>Every market draws on the same cash. On a big night hundreds of contracts ask for it at once, so the model needs an allocation rule.</Lead>
        <ol className="steps">
          <li><span>
            <b>Reserve.</b> Each request sets aside its worst-case bill per share, the limit price plus fee and extra cost:
            <Tex block small>{String.raw`r \;=\; p + c + 0.07\,p\,(1-p) + \varepsilon`}</Tex>
          </span></li>
          <li><span>
            <b>Share.</b> If the requests at one instant exceed free cash, each is scaled by the same fraction and rounded down:
            <Tex block small>{String.raw`\varphi \;=\; \min\!\Big(1,\; \frac{\text{free cash}}{\sum_j q_j\,r_j}\Big), \qquad \tilde{q}_j = \lfloor \varphi\,q_j \rfloor`}</Tex>
          </span></li>
          <li><span>
            <b>Fill.</b> A later trade of size <Tex>V</Tex> fills at most a participation rate <Tex>{String.raw`\kappa`}</Tex> of it, 2.5% normal or 1% stressed, after a latency:
            <Tex block small>{String.raw`\text{fill} \;=\; \min\big(\text{remaining},\; \lfloor \kappa\,V \rfloor\big)`}</Tex>
          </span></li>
        </ol>
        <Tiles items={[
          { k: 'Orders placed', v: int(cap.orders) },
          { k: 'Fills', v: int(cap.fills) },
          { k: 'Requests cut to zero for lack of cash', v: int(cap.rejected_requests) },
        ]} />
        <Foot>
          Only {pct(NORMAL.identity.shares / cap.funded_shares, 1)} of the shares in funded orders ever filled: the limit was liquidity, not capital.
          Cash ran short only around the two general elections.
        </Foot>
      </Copy>
      <Plate ch={ch}><CapitalFigure /></Plate>
    </>
  );
}

/** Decomposition of the profit by discount, by day and by price paid. */
function Sources({ ch }: { ch: Slide }) {
  const [view, setView] = useState<SourceView>('anchor');
  const a = NORMAL.fills.by_anchor;
  const ph = NORMAL.fills.by_phase;
  const s = STRESSED.fills.by_anchor;
  return (
    <>
      <Copy ch={ch}>
        <Lead>The rule never asks for a discount. It fixes the favoured side at the first quote, then keeps buying that side at whatever the ask becomes.</Lead>
        <p className="body" style={{ marginTop: '.8rem' }}>
          A P&L attribution by entry price shows what that did. Shares bought below the opening midpoint made {usd(a.below.net)}.
          Shares bought at or above it lost {usd(Math.abs(a.at_or_above.net))}.
        </p>
        <Tiles items={[
          { k: 'Below the opening midpoint', v: signedUsd(a.below.net), d: `${cents(a.below.avg_cost)} paid, ${pct(a.below.win_rate)} won` },
          { k: 'At or above it', v: signedUsd(a.at_or_above.net), d: `${cents(a.at_or_above.avg_cost)} paid, ${pct(a.at_or_above.win_rate)} won` },
          { k: 'Dipped, then still won', v: `${a.below.markets_won} of ${a.below.markets}`, d: 'markets with a fill below the open' },
        ]} />
        <Takeaway>
          The first quote works as an anchor. The money came from buying the favourite when it was marked down. The appendix tests the natural next step: waiting for that discount.
        </Takeaway>
        <Foot>
          By timing, {usd(ph.before.net)} came from shares bought through voting day and {usd(ph.after.net)} from the day after.
          Stressed execution splits the same way: {signedUsd(s.below.net)} below the opening midpoint and {signedUsd(s.at_or_above.net)} at or above it.
        </Foot>
      </Copy>
      <Plate ch={ch}><SourcesFigure view={view} onView={setView} /></Plate>
    </>
  );
}

/** Same-night correlation: how few independent bets the positions are worth, and the chance of luck that follows. */
function Correlation({ ch }: { ch: Slide }) {
  const sig = NORMAL.significance;
  return (
    <>
      <Copy ch={ch} kicker="Effective sample and statistical likelihood">
        <Lead>{NORMAL.positions.settled} settled positions shrink when same-night outcomes move together.</Lead>
        <div className="card" data-sand style={{ marginTop: '1.1rem' }}>
          <Tex block small>{String.raw`N_{\text{eff}} \;=\; \frac{N}{1 + (N-1)\,\rho}`}</Tex>
          <p className="desc" style={{ marginTop: '.65rem' }}>
            At <b style={{ color: 'var(--ink-hex)' }}>ρ = {rhoText(sig.estimate.rho)}</b>, {sig.night.contracts} contracts count
            as <b style={{ color: 'var(--ink-hex)' }}>{sig.night.effective.toFixed(1)} independent bets</b>.
          </p>
        </div>
        <p className="body" style={{ marginTop: '1.1rem' }}>
          <b>Shuffled-date null:</b> 95% of random estimates fall between <b>{f2(o.same_night_null_lo)}</b> and <b>+{o.same_night_null_hi.toFixed(2)}</b>.
        </p>
        <p className="body" style={{ marginTop: '.6rem' }}>
          <b>Fair-market baseline:</b> expected fee drag of <b>{usd(NORMAL.risk.null_mean)}</b> versus <b>{signedUsd(NORMAL.risk.net)}</b> realized.
        </p>
      </Copy>
      <Plate ch={ch}><CorrelationFigure /></Plate>
    </>
  );
}

/** Why a z-score under independence flatters the result: shrinkage, one night, and what resampling whole nights shows. */
function Cluster({ ch }: { ch: Slide }) {
  const sig = NORMAL.significance;
  const r = NORMAL.risk;
  const p = NORMAL.performance;
  return (
    <Copy ch={ch} full kicker="Exact likelihoods" tone="no">
      <div className="cards">
        <Card>
          <div className="big" data-tone="yes">{pct(sig.night.shrinkage)}</div>
          <div className="name">Sample shrinkage</div>
          <div className="desc">{sig.night.contracts} contracts drop to {sig.night.effective.toFixed(1)} bets.</div>
        </Card>
        <Card>
          <div className="big">1 in {Math.round(1 / sig.estimate.p)}</div>
          <div className="name">Luck probability</div>
          <div className="desc">{pct(sig.estimate.p)} one-sided p-value at ρ = {rhoText(sig.estimate.rho)}.</div>
        </Card>
        <Card>
          <div className="big" data-tone="no">{pct(r.top_date_share, 0)}</div>
          <div className="name">Single-night profit</div>
          <div className="desc">{longDate(r.top_date)} generated {usd(r.top_date_net)} alone.</div>
        </Card>
      </div>
      <div className="card split" data-sand style={{ marginTop: '1.1rem' }}>
        <div>
          <div className="name" style={{ marginTop: 0 }}>Parametric equicorrelation limits</div>
          <Points items={[
            ['Uniform pairwise ρ', 'treats regional sweeps like national swings.'],
            ['Pre-vote proxy', 'opening prices miss election-night polling errors.'],
          ]} />
        </div>
        <div>
          <div className="name" style={{ marginTop: 0 }}>Non-parametric night resampling</div>
          <Points items={[
            [`${r.active_dates} voting clusters`, `${pct(sig.bootstrap_p, 0)} of bootstrap redraws lose money.`],
            ['Negative skew', `average loss (${usd(Math.abs(p.average_loss))}) is ${Math.round(1 / p.payoff_ratio)}× average win (${usd(p.average_win)}).`],
          ]} />
        </div>
      </div>
    </Copy>
  );
}

/** Which chance of luck to quote: independence, the date bootstrap, or the normal model with correlation. */
function PValue({ ch }: { ch: Slide }) {
  const sig = NORMAL.significance;
  const r = NORMAL.risk;
  return (
    <Copy ch={ch} full kicker="Empirical anchor vs. parametric bounds">
      <div className="cards">
        <Card>
          <div className="eyebrow">Too optimistic</div>
          <div className="big"><span className="pre">p =</span>{sig.independent.p.toFixed(2)}</div>
          <div className="name">Strict independence</div>
          <div className="desc">Ignores shared election-night polling shocks.</div>
        </Card>
        <Card tone="yes">
          <div className="eyebrow" data-tone="yes">Best empirical anchor</div>
          <div className="big" data-tone="yes"><span className="pre">p ≈</span>{sig.bootstrap_p.toFixed(2)}</div>
          <div className="name">Voting-night cluster bootstrap</div>
          <div className="desc">Preserves exact night correlation and payoff skew.</div>
        </Card>
        <Card>
          <div className="eyebrow" data-tone="no">Conservative adjustment</div>
          <div className="big" data-tone="no">{sig.estimate.p.toFixed(2)}<span className="pre" style={{ marginInline: '.3em' }}>to</span>{sig.double.p.toFixed(2)}</div>
          <div className="name">Selection and cluster shade</div>
          <div className="desc">The normal model with ρ at our estimate and at twice it. A shade for two-night concentration and rule tuning.</div>
        </Card>
      </div>
      <div className="card strip" data-sand>
        <p className="body">
          <b>Headline standard:</b> quote <b>p = {sig.bootstrap_p.toFixed(2)}</b>, a 1 in {Math.round(1 / sig.bootstrap_p)} chance of luck, against a $0 break-even hurdle.
        </p>
        <span className="mono">{sig.estimate.z.toFixed(1)} to {sig.independent.z.toFixed(1)} sd: a consistent signal</span>
      </div>
      <Foot>
        p = {sig.independent.p.toFixed(2)} and {sig.estimate.p.toFixed(2)} to {sig.double.p.toFixed(2)} are one-sided normal tails against a fair market, which expects {usd(r.null_mean)}.
        p ≈ {sig.bootstrap_p.toFixed(2)} is the share of {int(r.boot_draws)} redraws of whole voting dates, {r.active_dates} of them with purchases, that end at or below $0.
      </Foot>
    </Copy>
  );
}

/** Appendix: three explanations offered for the favourite-longshot bias in political markets. */
function Mispricing({ ch }: { ch: Slide }) {
  return (
    <Copy ch={ch} full kicker="Political market mechanics">
      <p className="lead" style={{ maxWidth: '56rem' }}>Three explanations that fit the bias we measured. Our data cannot tell them apart.</p>
      <div className="cards">
        <Card>
          <div className="eyebrow" data-tone="yes">1. Behavioral demand</div>
          <div className="name">Partisan wishcasting and lottery tickets</div>
          <div className="desc">Supporters buy cheap 10¢ to 15¢ underdog shares for expressive loyalty and 7× to 10× payouts.</div>
        </Card>
        <Card>
          <div className="eyebrow" data-tone="no">2. Hedging flow</div>
          <div className="name">Policy insurance against tail outcomes</div>
          <div className="desc">Investors bid up unlikely tariff or tax outcomes to insure equity portfolios.</div>
        </Card>
        <Card>
          <div className="eyebrow">3. Market friction</div>
          <div className="name">Capital lock-up and retail position caps</div>
          <div className="desc">Locking 90¢ for months yields little, deterring arbitrageurs from correcting safe seats.</div>
        </Card>
      </div>
    </Copy>
  );
}

/** Appendix: three episodes where political odds sat away from the evidence. The third is from our own quotes. */
function Episodes({ ch }: { ch: Slide }) {
  const safe = o.safe_states_2024;
  const prices = safe.map((row) => row.price);
  return (
    <Copy ch={ch} full kicker="Historical election episodes" tone="no">
      <div className="rows">
        <Card sand>
          <div>
            <div className="eyebrow" data-tone="yes">2012 U.S. presidential</div>
            <div className="name">The Intrade “Romney whale”</div>
          </div>
          <div className="desc">One trader placed about a third of the money bet on Romney in the final two weeks, while Intrade priced him higher than Betfair did.</div>
        </Card>
        <Card sand>
          <div>
            <div className="eyebrow" data-tone="no">2020 post-election markets</div>
            <div className="name">Delayed certification longshots</div>
          </div>
          <div className="desc">Traders kept Trump win contracts near 10¢ to 15¢ weeks after networks called Biden.</div>
        </Card>
        <Card sand>
          <div>
            <div className="eyebrow">2024 safe presidential states</div>
            <div className="name">Partisan states priced at {plainCents(Math.min(...prices))} to {plainCents(Math.max(...prices))}</div>
          </div>
          <div className="desc">
            Three days before the vote the favourite opened
            at {safe.slice(0, -1).map((row) => `${plainCents(row.price)} in ${STATE[row.state]}`).join(', ')} and {plainCents(safe[safe.length - 1]!.price)} in {STATE[safe[safe.length - 1]!.state]}.
            {safe.every((row) => row.won) ? ' All three won.' : ''}
          </div>
        </Card>
      </div>
      <Foot>
        2012: <a href={ROMNEY} target="_blank" rel="noreferrer" style={link}>Rothschild and Sethi</a>, from Intrade’s trade records. 2020: PredictIt prices reported in November and December 2020.
        2024: our own opening quotes on Kalshi.
      </Foot>
    </Copy>
  );
}

/** Appendix: why results on one night can move together, and why that risk might be paid for. */
function Wave({ ch }: { ch: Slide }) {
  const big = o.big_nights;
  return (
    <Copy ch={ch} full kicker="Shared shocks and the risk premium">
      <p className="lead" style={{ maxWidth: '62rem' }}>
        Shared shocks are why same-night results can move together. The premium is a hypothesis: it fits the {(o.gap_mid.mean * 100).toFixed(1)} point gap we
        measured{big.length === 2 ? `, and the ${(big[0]!.gap_mid * 100).toFixed(1)} and ${(big[1]!.gap_mid * 100).toFixed(1)} points on the two general-election nights` : ''}.
      </p>
      <div className="cards" data-cols="2">
        <Card>
          <div className="eyebrow" data-tone="no">Why races correlate (ρ &gt; 0)</div>
          <Points items={[
            ['Systematic polling misses', '2016 and 2020 Rust Belt errors swept states together.'],
            ['Straight-ticket coattails', '2024 top-of-ticket shifts carried Ohio and Montana Senate.'],
            ['Turnout waves', <>2022 <i>Dobbs</i> backlash lifted Democrats across swing districts.</>],
            ['Pollster herding', 'shared weighting models produce simultaneous surprises.'],
          ]} />
        </Card>
        <Card tone="yes">
          <div className="eyebrow" data-tone="yes">Why correlated risk pays a premium</div>
          <Points items={[
            ['Undiversifiable risk premium', 'market makers discount favourites 3¢ to 5¢ against macro sweeps.'],
            ['Retail basket herding', 'underdog buying waves discount dozens of safe favourites simultaneously.'],
            ['Consensus stability', 'most national waves confirm entrenched partisan leans across the map.'],
          ]} />
        </Card>
      </div>
    </Copy>
  );
}

/** The evidence for and against, stated plainly. */
function Confidence({ ch }: { ch: Slide }) {
  const [view, setView] = useState<DateView>('dates');
  const r = NORMAL.risk;
  const nets = X.start_days.map((d) => d.net);
  const li = { display: 'grid', gridTemplateColumns: '1.1rem 1fr', gap: '.4rem' } as const;
  const mark = (good: boolean) => <span aria-hidden style={{ fontWeight: 700, color: good ? 'var(--yes-hex)' : 'var(--ink-hex)' }}>{good ? '+' : '−'}</span>;
  return (
    <>
      <Copy ch={ch}>
        <Lead>Encouraged, not certain. The evidence, on both sides:</Lead>
        <ul style={{ marginTop: '.9rem', display: 'grid', gap: '.42rem', fontSize: '1rem', lineHeight: 1.4 }}>
          <li style={li}>{mark(true)}<span>All three years made money, under both execution settings.</span></li>
          <li style={li}>{mark(true)}<span>All eight full-period replays are positive, from {usd(Math.min(...nets), 0)} to {usd(Math.max(...nets), 0)}.</span></li>
          <li style={li}>{mark(true)}<span>{r.winning_dates} of {r.active_dates} voting dates with purchases made money.</span></li>
          <li style={li}>{mark(true)}<span>Favourites beat their opening price by {(o.gap_mid.mean * 100).toFixed(1)} points: about {(o.gap_mid.mean / o.gap_mid.se_iid).toFixed(0)} standard errors if contracts are independent, and still positive in {pct(o.gap_mid.boot_share_positive, 0)} of bootstrap redraws of whole voting dates.</span></li>
          <li style={li}>{mark(false)}<span>One night, {longDate(r.top_date)}, is {pct(r.top_date_share, 0)} of the profit. Without it the account made {usd(r.net_without_top_date)}.</span></li>
          <li style={li}>{mark(false)}<span>Redraw the voting dates and {pct(1 - r.boot_share_positive, 0)} of accounts lose money.</span></li>
          <li style={li}>{mark(false)}<span>The ride was rough: a {pct(Math.abs(NORMAL.performance.max_drawdown))} drawdown into June 2026, and the payoff is negatively skewed, with losses about {Math.round(1 / NORMAL.performance.payoff_ratio)} times the size of wins.</span></li>
          <li style={li}>{mark(false)}<span>After the spread, fees and costs, one share of every favourite at its opening ask kept {cents(o.net_per_share.mean, 1)}, with a standard error of {cents(o.net_per_share.se_iid, 1)}.</span></li>
        </ul>
        <Takeaway>This is evidence of an edge, not proof of one. The real test is out of sample: voting dates after the cutoff.</Takeaway>
      </Copy>
      <Plate ch={ch}><DatesFigure view={view} onView={setView} /></Plate>
    </>
  );
}

/** Limits of the test, and what to test next. */
function Limits({ ch }: { ch: Slide }) {
  const pres = X.lockup.by_type.find((t) => t.type.startsWith('President'));
  return (
    <>
      <Copy ch={ch}>
        <Lead>The replay establishes one narrow thing: these fixed rules, on this fixed data, give these numbers. Four things sit outside it.</Lead>
        <ol className="steps">
          <li><span><b>In sample.</b> The roster and the parameters were settled after the outcomes were known, so nothing here is out of sample.</span></li>
          <li><span><b>Execution.</b> A fill here is a slice of a recorded trade. It does not model our queue position or our market impact.</span></li>
          <li><span><b>Concentration.</b> Two general-election nights hold {o.largest_nights[0]! + o.largest_nights[1]!} of the {o.settled} priced contracts and most of the profit.</span></li>
          <li><span>
            <b>Capital lock-up.</b> Cash is stuck until settlement. Half of contracts paid out by the day after the vote,
            but the 2024 presidential contracts took {pres ? Math.round(pres.median_days) : 63} days.
          </span></li>
        </ol>
        <Takeaway>
          Next: an out-of-sample run on dates after the cutoff, resting limit orders instead of paying the ask, requiring the discount, and overweighting favourites above 70¢.
        </Takeaway>
      </Copy>
      <Plate ch={ch}><RobustnessFigure /></Plate>
    </>
  );
}

/** The return as a quant reads it: annualized, risk adjusted, and per dollar actually deployed. */
function Performance({ ch }: { ch: Slide }) {
  const [scenario, setScenario] = useState<Scenario>('normal');
  const id = X.scenarios[scenario].identity;
  const p = X.scenarios[scenario].performance;
  const s = STRESSED.performance;
  const breakEven = -p.average_loss / (p.average_win - p.average_loss);
  return (
    <>
      <Copy ch={ch}>
        <Lead>
          $1,000 became <b>{usd(1000 + id.net)}</b>. That is <b>{pct(p.total_return, 2)}</b> in {p.years.toFixed(1)} years, or <b>{pct(p.cagr)} a year</b> compounded,
          with on average only {pct(p.utilization, 0)} of the account in positions.
        </Lead>
        <Tiles items={[
          { k: 'Total return', v: signedPct(p.total_return, 2), d: `${usd(id.net)} on $1,000` },
          { k: 'Annualized, CAGR', v: signedPct(p.cagr), d: `over ${p.years.toFixed(2)} years` },
          { k: 'Sharpe ratio', v: p.sharpe.toFixed(2), d: `${pct(p.volatility)} annual volatility` },
          { k: 'Maximum drawdown', v: `−${pct(Math.abs(p.max_drawdown))}`, d: `into ${longDate(p.drawdown_trough)}` },
          { k: 'Hit rate', v: pct(p.hit_rate), d: `${p.won} of ${p.settled} positions` },
          { k: 'Profit factor', v: p.profit_factor.toFixed(2), d: 'gross gains ÷ gross losses' },
          { k: 'Capital in use', v: pct(p.utilization), d: `on average; peak ${usd(p.peak_in_use, 0)}` },
          { k: 'ROCE', v: `${Math.round(p.return_on_capital_in_use * 100)}% a year`, d: 'profit ÷ average capital in positions' },
        ]} />
        <Tex block small>{String.raw`\text{CAGR} = (1+R)^{1/T} - 1, \qquad \text{Sharpe} = \frac{\bar{r}_m}{s_m}\,\sqrt{12}`}</Tex>
        <Takeaway>
          A thin edge, turned over fast, with most of the account idle on most days. Under stressed execution the rule still returns {pct(s.total_return, 2)}, or {pct(s.cagr)} a year.
        </Takeaway>
        <Foot>
          <Tex>R</Tex> is the total return over <Tex>T</Tex> years. <Tex>{String.raw`\bar{r}_m`}</Tex> and <Tex>s_m</Tex> are the mean and standard deviation of the {p.months} monthly returns, with profit booked on voting dates and idle cash earning nothing.
          An average win of {usd(p.average_win)} against an average loss of {usd(Math.abs(p.average_loss))} needs a {pct(breakEven)} hit rate to break even.
        </Foot>
      </Copy>
      <Plate ch={ch}><EquityFigure scenario={scenario} onScenario={setScenario} /></Plate>
    </>
  );
}

/** Benchmarks: the market portfolio, its two halves, the mirror rule and the published average. */
function Benchmark({ ch }: { ch: Slide }) {
  const [scenario, setScenario] = useState<Scenario>('normal');
  const e = X.scenarios[scenario];
  const b = e.benchmarks;
  return (
    <>
      <Copy ch={ch}>
        <Lead>
          A return means little without a benchmark. On Kalshi the natural one is the market itself: buy both sides of every contract at the open.
          One side always pays $1, so this portfolio cannot win. It loses the spread and the fees.
        </Lead>
        <Tiles items={[
          { k: 'The market portfolio', v: signedPct(b.open.both.margin), d: 'per dollar staked' },
          { k: 'Our rule', v: signedPct(e.identity.margin), d: 'per dollar staked' },
          { k: 'Excess return', v: `+${(b.excess_over_market * 100).toFixed(1)} points`, d: 'ours minus the market' },
        ]} />
        <p className="body" style={{ marginTop: '.9rem' }}>
          Split the market in two and the bias shows. Favourites bought at the open returned {signedPct(b.open.favourite.margin)}. Longshots lost {pct(Math.abs(b.open.longshot.margin))}.
          Run our whole rule on the longshot side instead, and the same $1,000 account loses {usd(Math.abs(b.mirror.net))}.
        </p>
        <Takeaway>
          There is no rising tide here. The average dollar staked loses, so the return has to come from which side we hold and the price we pay.
        </Takeaway>
        <Foot>
          Published work agrees. Across all Kalshi markets from 2021 to April 2025, <a href={PAPER} target="_blank" rel="noreferrer" style={link}>Bürgi, Deng and Whelan</a> put
          the average contract’s return at about −20% before fees. Takers, who cross the spread as we do, lost about 31%.
        </Foot>
      </Copy>
      <Plate ch={ch}><BenchmarksFigure scenario={scenario} onScenario={setScenario} /></Plate>
    </>
  );
}

/** Alpha and beta against the favourite factor, and the exact dollar split at the opening ask. */
function Alpha({ ch }: { ch: Slide }) {
  const [scenario, setScenario] = useState<Scenario>('normal');
  const e = X.scenarios[scenario];
  const f = e.factor;
  const fit = f.regression;
  return (
    <>
      <Copy ch={ch}>
        <Lead>
          Beta is the return for holding a known exposure. Alpha is what is left. Kalshi has no market beta, since the market portfolio cannot win,
          so our factor is the favourite side.
        </Lead>
        <Tex block small>{String.raw`r_d \;=\; \alpha \;+\; \beta\,f_d \;+\; \varepsilon_d`}</Tex>
        <dl className="where">
          <dt><Tex>r_d</Tex></dt><dd>our return on the dollars spent on voting date <Tex>d</Tex></dd>
          <dt><Tex>f_d</Tex></dt><dd>the factor’s return that date: one share of every favourite at its opening ask</dd>
        </dl>
        <p className="body" style={{ marginTop: '.65rem' }}>
          <Tex>{String.raw`\beta`}</Tex> is {fit.beta.toFixed(2)}: when favourites win we win more, because we paid less. The factor explains {pct(fit.r2, 0)} of the variation in our returns.
          {' '}<Tex>{String.raw`\alpha`}</Tex> is {signedPct(fit.alpha)} per date, give or take {(fit.se_alpha * 100).toFixed(1)} points: positive, but not significant on {fit.n} dates.
        </p>
        <p className="body" style={{ marginTop: '.45rem' }}>In dollars the split is exact: what each fill earns at the opening ask, plus its price improvement from paying less.</p>
        <Tex block small>{String.raw`\text{Profit} \;=\; \underbrace{\sum_k q_k\,(W_k - a_k)}_{\text{at the ask: } \$${f.selection.toFixed(2)}} \;+\; \underbrace{\sum_k q_k\,(a_k - c_k)}_{\text{improvement: } \$${f.execution.toFixed(2)}}`}</Tex>
        <Takeaway>
          {pct(f.execution / e.identity.net, 0)} of the profit is execution: we paid {cents(e.identity.avg_cost, 2)} a share where the opening ask, all in, was {cents(f.arrival_cost, 2)}.
          The rest is the favourite premium itself.
        </Takeaway>
      </Copy>
      <Plate ch={ch}><FactorFigure scenario={scenario} onScenario={setScenario} /></Plate>
    </>
  );
}

function body(ch: Slide) {
  switch (ch.id) {
    case 'thesis': return <Thesis ch={ch} />;
    case 'share': return <Share ch={ch} />;
    case 'identity': return <Identity ch={ch} />;
    case 'capital': return <Capital ch={ch} />;
    case 'sources': return <Sources ch={ch} />;
    case 'performance': return <Performance ch={ch} />;
    case 'benchmark': return <Benchmark ch={ch} />;
    case 'alpha': return <Alpha ch={ch} />;
    case 'correlation': return <Correlation ch={ch} />;
    case 'cluster': return <Cluster ch={ch} />;
    case 'pvalue': return <PValue ch={ch} />;
    case 'mispricing': return <Mispricing ch={ch} />;
    case 'episodes': return <Episodes ch={ch} />;
    case 'wave': return <Wave ch={ch} />;
    case 'confidence': return <Confidence ch={ch} />;
    case 'overfitting': return <Overfitting ch={ch} />;
    case 'limits': return <Limits ch={ch} />;
    default: return null;
  }
}

/** On a wide screen the wrapper is invisible. On a phone it becomes one scrolling page: text, then figure. */
export function MathChapter({ ch }: { ch: Slide }) {
  return <div className="figure-chapter">{body(ch)}</div>;
}
