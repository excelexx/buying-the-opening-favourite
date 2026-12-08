import { X, NORMAL, STRESSED, longDate } from '@/data/exhibits';

const o = X.opening;
const n = NORMAL;
const usd = (v: number, d = 2) => `${v < 0 ? '−' : ''}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
const pct = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;
const cents = (v: number, d = 1) => `${(v * 100).toFixed(d)}¢`;
/** Kelly stake for one share of every opening favourite, bought at the ask with fees and normal extra cost. */
const kelly = o.net_per_share.mean / (1 - (o.win_rate - o.net_per_share.mean));
const starts = X.start_days.filter((d) => d.scenario === 'normal').map((d) => d.net);

/** Presenter notes: what to say, the number to land, and the question to expect. */
export const notes: Record<string, string[]> = {
  open: [
    'One rule, one $1,000 account, 52 voting dates from 2024 to the 20 November 2026 cutoff.',
    `${usd(n.identity.net)} is paper profit after modeled exchange fees and execution costs. It is not live trading.`,
    `Under stressed execution the same rule makes ${usd(STRESSED.identity.net)}.`,
  ],
  types: [
    `The roster has ${X.universe.cells.length.toLocaleString('en-US')} scheduled opportunities. ${o.listed} had a listed contract and ${n.positions.positions} were bought.`,
    'The roster is fixed, so the rule cannot pick and choose. It is a research population, not a live market scanner.',
    'Each tile on the right is one opportunity. Raised tiles are the markets we bought, and height is shares held.',
  ],
  thesis: [
    'A price is a probability. If prices were fair there would be nothing to win.',
    `Opening favourites were priced at ${pct(o.mean_mid)} and won ${pct(o.win_rate)}, across ${o.settled} contracts.`,
    'The gap is in the strong favourites. Between 50 and 70 cents there is no edge.',
    'If asked about the literature: the same tilt is documented across Kalshi, but weaker in politics.',
  ],
  buying: [
    'Clips of 10 shares, a cap of 100 per contract, one shared cash account.',
    'No forecast and no exit. Shares are held to settlement, so there is no second spread and no second fee.',
    'The side is fixed at the first usable quote and never flips.',
  ],
  replay: [
    'This is a fictional three-market example that shows the mechanics. It is not a record of historical fills.',
    'A buzzing card is an order that found no matching sellers. It expires after 30 seconds and the next quote tries again.',
    'Drag the slider to scrub. Our YES on Alice pays, our NO on Bob pays nothing, our YES on Carol pays.',
  ],
  trigger: [
    'Quotes place orders. Trades decide what fills.',
    'Normal execution takes at most 2.5% of an eligible trade after a 2 second delay.',
    'The 160-share trade fills 4 shares because 2.5% of 160 is 4.',
  ],
  results: [
    'Every year is positive. The annual rows restart at $1,000, so they do not add to the continuous total.',
    `The continuous account bought ${n.positions.positions} markets and ${n.positions.won} of the ${n.positions.settled} settled ones won.`,
    '2026 stops at the 20 November cutoff. Unsettled holdings count as no payout.',
  ],
  start: [
    'Same rule, started 3, 2, 1 and 0 days before each vote. All four are positive.',
    `The order is not monotone. The ${usd(Math.max(...starts) - Math.min(...starts), 0)} between best and worst is a fair picture of how noisy the estimate is.`,
  ],
  performance: [
    `Land the headline first: ${usd(1000 + n.identity.net)} from $1,000. ${pct(n.performance.total_return, 2)} in total, ${pct(n.performance.cagr)} a year.`,
    `Sharpe ${n.performance.sharpe.toFixed(2)} on monthly returns. The maximum drawdown is ${pct(Math.abs(n.performance.max_drawdown))}, from ${longDate(n.performance.drawdown_peak)} to ${longDate(n.performance.drawdown_trough)}, when equity touched ${usd(n.performance.lowest_equity, 0)}. Say it before someone asks.`,
    `Only ${pct(n.performance.utilization, 0)} of the account was in positions on average, so profit per dollar actually deployed is about ${Math.round(n.performance.return_on_capital_in_use * 100)}% a year. The peak still needs the whole account.`,
    `If asked about the risk-free rate: cash is taken to earn nothing. Idle cash would earn the bill rate either way, so the Sharpe ratio barely moves.`,
    `If asked about skew: ${n.performance.won} wins averaging ${usd(n.performance.average_win)} and ${n.performance.lost} losses averaging ${usd(Math.abs(n.performance.average_loss))}. It is a short-volatility payoff.`,
  ],
  benchmark: [
    `The market portfolio, both sides of every contract at the open, returns ${pct(n.benchmarks.open.both.margin)} per dollar staked. It always pays $1, so it loses the ${cents(n.benchmarks.open.both.avg_spread)} average spread plus fees.`,
    `We made ${pct(n.identity.margin)} per dollar staked: ${(n.benchmarks.excess_over_market * 100).toFixed(1)} points more than the market.`,
    `The mirror image of our rule, the longshot side, loses ${usd(Math.abs(n.benchmarks.mirror.net))} of the same $1,000.`,
    'If asked about the average Kalshi trader: published work puts the average contract at about minus 20% before fees and takers at about minus 31%, across all markets from 2021 to April 2025.',
    'If asked about beta to equities: not measured. Payoffs are election results, so we expect it near zero, and it is on the list of next steps.',
  ],
  share: [
    'Break-even win rate is price plus fee plus slippage. The edge is q minus p.',
    'The fee is 7% of p times 1 minus p. It peaks at 1.75 cents on a coin flip and nearly vanishes on a favourite.',
    'Drag the price. Above 70 cents the favourites cleared the hurdle. Below it they did not.',
  ],
  identity: [
    `Profit is shares times the gap: ${n.identity.shares.toLocaleString('en-US')} shares, ${pct(n.identity.win_rate, 2)} won, ${cents(n.identity.avg_cost, 2)} paid.`,
    `Return of ${n.identity.return_pct.toFixed(2)}% is a ${pct(n.identity.margin, 2)} margin times ${n.identity.turnover.toFixed(2)} turns of the account.`,
    'The lever is turnover. Settled cash funds the next election.',
  ],
  capital: [
    'Three modeling choices: reserve the worst-case bill, share scarce cash pro rata, fill only a slice of real trades.',
    `Cash ran short only around the two general elections. ${n.capital.constrained_batches.toLocaleString('en-US')} batches were scaled down.`,
    `If asked about sizing: the 100-share cap is at most 10% of the account per contract. The Kelly stake (q − c)/(1 − c) at the sample's edge is about ${pct(kelly, 0)}, and an edge this uncertain argues for less.`,
  ],
  sources: [
    `Shares bought below the opening midpoint made ${usd(n.fills.by_anchor.below.net)}. Shares at or above it lost ${usd(Math.abs(n.fills.by_anchor.at_or_above.net))}.`,
    `${n.fills.by_anchor.below.markets_won} of ${n.fills.by_anchor.below.markets} markets that dipped below their opening price still won.`,
    'This is a decomposition of the buy-immediately rule. It points the same way as the discount variants in the appendix.',
  ],
  alpha: [
    'There is no market beta on Kalshi: the market portfolio always pays $1 and always loses the spread. The systematic exposure is the favourite side.',
    `Beta to the favourite factor is ${n.factor.regression.beta.toFixed(2)} with a standard error of ${n.factor.regression.se_beta.toFixed(2)}, and R squared is ${n.factor.regression.r2.toFixed(2)}.`,
    `Alpha is ${pct(n.factor.regression.alpha)} per voting date with a t-statistic of ${n.factor.regression.t_alpha.toFixed(1)}. Say plainly that it is not significant on ${n.factor.regression.n} dates.`,
    `The dollar split is exact: ${usd(n.factor.selection)} at the opening ask plus ${usd(n.factor.execution)} of price improvement. We paid ${cents(n.identity.avg_cost, 2)} against an opening ask of ${cents(n.factor.arrival_cost, 2)}, all in.`,
    `If asked how robust beta is: weighting dates by dollars gives ${n.factor.weighted.beta.toFixed(2)}. Dropping small dates moves it between about 1.2 and 2. It is clearly above 1 in every version.`,
  ],
  correlation: [
    `${n.positions.settled} positions are not ${n.positions.settled} bets. At a correlation of ${n.significance.estimate.rho}, the ${n.significance.night.contracts} contracts on one night are worth ${n.significance.night.effective.toFixed(1)}.`,
    `Our estimate of same-night correlation is ${o.same_night_corr.toFixed(2)}, but shuffled dates produce anything from ${o.same_night_null_lo.toFixed(2)} to ${o.same_night_null_hi.toFixed(2)}. The data cannot pin it down.`,
    `Read the three boxes left to right: z of ${n.significance.independent.z.toFixed(2)}, ${n.significance.estimate.z.toFixed(2)} and ${n.significance.bound.z.toFixed(2)}, a chance of luck of ${pct(n.significance.independent.p)}, ${pct(n.significance.estimate.p)} and ${pct(n.significance.bound.p)}.`,
    'Chance of luck here is a one-sided normal tail: how often a fair market would pay at least this much.',
    'If asked why correlation might be low: favourites sit on both sides, safe seats of each party, primaries in both, ballot measures. That is a reason to expect it, not a measurement.',
  ],
  cluster: [
    `Three numbers carry the slide: ${pct(n.significance.night.shrinkage)} of the sample disappears, luck is about 1 in ${Math.round(1 / n.significance.estimate.p)}, and one night is ${pct(n.risk.top_date_share, 0)} of the profit.`,
    'The normal model assumes one correlation for every same-night pair. Real nights have regional and national components.',
    `Resampling whole voting nights needs no such assumption: ${pct(n.significance.bootstrap_p, 0)} of redraws lose money.`,
  ],
  pvalue: [
    `Quote ${n.significance.bootstrap_p.toFixed(2)}, the bootstrap figure. It is the share of redrawn accounts that end at or below zero.`,
    `${n.significance.independent.p.toFixed(2)} assumes every contract is independent. ${n.significance.estimate.p.toFixed(2)} to ${n.significance.double.p.toFixed(2)} is the normal model with correlation at our estimate and at twice it.`,
    'The hurdles differ: the normal figures are against a fair market that loses fees and costs, the bootstrap figure is against zero. Say so if asked.',
    'None of these is below 0.05. The signal is consistent, not significant.',
  ],
  confidence: [
    `${n.risk.winning_dates} winning dates and ${n.risk.losing_dates} losing ones. ${longDate(n.risk.top_date)} is ${pct(n.risk.top_date_share, 0)} of the profit.`,
    `Resampling the voting dates, ${pct(n.risk.boot_share_positive, 0)} of accounts end above zero.`,
    'Say it plainly: evidence of an edge, not proof of one. The test that matters is out of sample.',
  ],
  overfitting: [
    'The argument is fewer degrees of freedom: one simple buying rule across the fixed roster, many voting dates and different election types.',
    'Complex price-setting rules and selective race entry can fit historical noise and fail on new data. Complexity alone does not prove that every alternative overfits.',
    'The strategy does not tune a separate rule for each race, which leaves less room to cherry-pick within the roster.',
    'Do not claim cherry-picking is impossible or that this is an out-of-sample test. The roster and parameters were chosen in hindsight; held-out dates or a forward test are still needed.',
  ],
  limits: [
    'Everything here is in sample. The roster and parameters were chosen in hindsight, so the replay shows what the rules produce, not that we would have chosen them in advance.',
    'A fill is a hypothetical slice of a recorded trade. Queue position and market impact are not modeled.',
    'Next steps: an out-of-sample forward test, resting limit orders, the discount rule, overweighting strong favourites.',
    'If asked about scale: the test takes at most 100 shares per contract and a 2.5% slice of each eligible trade. It says nothing about larger size, where our own orders would move prices.',
  ],
  stressed: [
    'Stressed means slower fills, a smaller slice of each trade and 1.1 cents of extra cost per share.',
    'Every row stays positive.',
  ],
  mispricing: [
    'These are explanations from research on betting markets, not findings of ours. Our data shows the bias, not its cause.',
    'Lottery demand and partisan loyalty push longshots up, which is the same thing as favourites being cheap.',
    `Lock-up is in our own data: the 2024 presidential contracts took about two months to pay.`,
  ],
  episodes: [
    'Intrade 2012: one trader placed about a third of the money bet on Romney in the last two weeks and lost several million dollars. The motive is not known. Rothschild and Sethi call the evidence suggestive of manipulation.',
    'PredictIt 2020: Trump contracts stayed between about 10 and 15 cents for weeks after the race was called.',
    `2024: from our own quotes. ${o.safe_states_2024.map((r) => `${r.state} ${(r.price * 100).toFixed(1)}`).join(', ')} cents at the open, and all three favourites won.`,
  ],
  wave: [
    'The left box is why results on one night can move together. The right box is a hypothesis about why that risk might be paid for.',
    `Our measured same-night correlation is only ${o.same_night_corr.toFixed(2)} and cannot be told from zero, so do not overstate the wave.`,
    `The 3 to 5 cent figure matches what we measured: ${(o.gap_mid.mean * 100).toFixed(1)} points overall.`,
  ],
  appendix: [
    'Both variants keep the roster, the side, the account and the settlement rule. Only the entry price rule changes.',
    'These two rows come from the original slides.',
  ],
};
