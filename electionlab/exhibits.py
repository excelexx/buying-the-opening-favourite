"""Derive the presentation's math exhibits from verified market events.

The replay answers "what did the fixed rules earn?". This module answers "where did
it come from, and how sure can we be?" using the same verified tapes and the same
simulator. It writes one JSON file that the web presentation imports, so every
figure on the site traces to this code.

    python -m electionlab.exhibits --tapes /path/to/verified-tapes
    python -m electionlab.exhibits --archives /path/to/source-archives
    python -m electionlab.exhibits --kalshi --save-tapes /path/to/verified-tapes

Standard library only. Money is in US dollars; probabilities are in [0, 1].
"""
import argparse
import csv
import json
import math
import random
import re
from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal as D
from hashlib import sha256
from heapq import merge
from pathlib import Path

from .core import ASOF, Event, decimal_price
from .demand_funding import SETTINGS, collect, simulate
from .inputs import CALENDAR, CALENDAR_SHA256, ROOT, population
from .replay import MODES, window

OUT = ROOT / "artifacts/opening-favourite/src/data/exhibits.json"
DAY = 86400
YEAR = 365.25 * DAY
SEED = 20261120
TAKER = 0.07
OTHER = {"YES": "NO", "NO": "YES"}

# Roster key prefixes grouped into six readable contest types.
TYPES = [
    ("President, state by state", ("presidential_state_electoral",)),
    ("Senate and House, general and special", ("senate", "house", "house_general_sworn")),
    ("Governor, general", ("governor",)),
    ("Primaries and runoffs", (
        "us_primary_holdout", "us_primary_late", "house_nomination_funding",
        "house_primary_replication", "house_primary_remaining", "regular_senate_runoff",
        "us_ag_nomination")),
    ("Ballot measures", ("us_ballot_general", "us_ballot_measures_2025")),
    ("Mayor", ("mayor",)),
]
TYPE_OF = {prefix: index for index, (_, prefixes) in enumerate(TYPES) for prefix in prefixes}


# ---------------------------------------------------------------- inputs

def cached_population(directory, save=None):
    """Read normalized tapes named <sha256>.json, checking every digest."""
    roster = CALENDAR.read_bytes()
    if sha256(roster).hexdigest() != CALENDAR_SHA256:
        raise ValueError("The U.S. replay roster differs from the frozen manifest")
    rows = []
    for case in json.loads(roster):
        tape = []
        if case["ticker"]:
            raw = (directory / (case["events_sha256"] + ".json")).read_bytes()
            if sha256(raw).hexdigest() != case["events_sha256"]:
                raise ValueError(f"Frozen tape mismatch for {case['key']}")
            tape = [Event(*event) for event in json.loads(raw)]
        rows.append((case, tape))
    return rows


def save_tapes(rows, directory):
    """Write each verified tape back out byte-for-byte so later runs need no network."""
    directory.mkdir(parents=True, exist_ok=True)
    for case, tape in rows:
        if not case["ticker"]:
            continue
        raw = json.dumps([[e.ts, e.kind, e.price, e.size, e.aggressor, e.bid, e.ask] for e in tape],
                         separators=(",", ":"), allow_nan=False).encode()
        if sha256(raw).hexdigest() != case["events_sha256"]:
            raise ValueError(f"Cannot re-serialize {case['key']} exactly")
        (directory / (case["events_sha256"] + ".json")).write_bytes(raw)


# ---------------------------------------------------------------- small statistics

def wilson(wins, n, z=1.959964):
    """Wilson score interval for a binomial proportion."""
    if not n:
        return 0.0, 1.0
    p = wins / n
    centre = (p + z * z / (2 * n)) / (1 + z * z / n)
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return max(0.0, centre - half), min(1.0, centre + half)


def mean(values):
    return sum(values) / len(values)


def sample_sd(values):
    m = mean(values)
    return math.sqrt(sum((v - m) ** 2 for v in values) / (len(values) - 1))


def intraclass(values, groups):
    """Share of the variance that members of one group have in common: the correlation
    between two members of the same group. One-way random-effects estimate for groups
    of unequal size, (MSB - MSW) / (MSB + (n0 - 1) MSW)."""
    members = defaultdict(list)
    for v, g in zip(values, groups):
        members[g].append(v)
    n, count = len(values), len(members)
    grand = mean(values)
    between = sum(len(m) * (mean(m) - grand) ** 2 for m in members.values()) / (count - 1)
    within = sum(sum((v - mean(m)) ** 2 for v in m) for m in members.values()) / (n - count)
    typical = (n - sum(len(m) ** 2 for m in members.values()) / n) / (count - 1)
    denominator = between + (typical - 1) * within
    return (between - within) / denominator if denominator else 0.0


def group_bootstrap(rows, key, statistic, draws, rng):
    """Resample whole groups with replacement; return the sorted statistic."""
    groups = defaultdict(list)
    for row in rows:
        groups[row[key]].append(row)
    names = sorted(groups)
    out = []
    for _ in range(draws):
        sample = []
        for _ in names:
            sample.extend(groups[names[rng.randrange(len(names))]])
        out.append(statistic(sample))
    out.sort()
    return out


def quantile(sorted_values, q):
    position = q * (len(sorted_values) - 1)
    low = int(position)
    high = min(low + 1, len(sorted_values) - 1)
    return sorted_values[low] + (sorted_values[high] - sorted_values[low]) * (position - low)


def sd_with_correlation(own, cross, rho):
    """Standard deviation of a sum whose same-night pairs share correlation rho."""
    return math.sqrt(max(0.0, own + rho * cross))


def ols(xs, ys, weights=None):
    """Least-squares line y = alpha + beta x. Standard errors are the classical ones and are
    reported for the unweighted fit only."""
    w = weights or [1.0] * len(xs)
    total = sum(w)
    mx = sum(wi * x for wi, x in zip(w, xs)) / total
    my = sum(wi * y for wi, y in zip(w, ys)) / total
    sxx = sum(wi * (x - mx) ** 2 for wi, x in zip(w, xs))
    beta = sum(wi * (x - mx) * (y - my) for wi, x, y in zip(w, xs, ys)) / sxx
    alpha = my - beta * mx
    residual = [y - alpha - beta * x for x, y in zip(xs, ys)]
    syy = sum(wi * (y - my) ** 2 for wi, y in zip(w, ys))
    out = dict(n=len(xs), alpha=alpha, beta=beta,
               r2=1 - sum(wi * e * e for wi, e in zip(w, residual)) / syy)
    if weights is None:
        n = len(xs)
        s2 = sum(e * e for e in residual) / (n - 2)
        out.update(se_alpha=math.sqrt(s2 * (1 / n + mx * mx / sxx)), se_beta=math.sqrt(s2 / sxx))
        if s2 > 0:                                          # a perfect fit has no t-statistic
            out.update(t_alpha=out["alpha"] / out["se_alpha"], t_beta=out["beta"] / out["se_beta"])
    return out


def max_drawdown(values):
    """Largest fall from a running peak, as a negative fraction, with the peak and trough positions."""
    worst, peak, peak_at, span = 0.0, values[0], 0, (0, 0)
    for index, value in enumerate(values):
        if value > peak:
            peak, peak_at = value, index
        fall = value / peak - 1
        if fall < worst:
            worst, span = fall, (peak_at, index)
    return worst, span


def annualized(total_return, years):
    """Compound annual growth rate of a total return earned over `years`."""
    return (1 + total_return) ** (1 / years) - 1


def tail(z):
    """One-sided chance that a normal draw lands at least z standard deviations above its mean."""
    return 0.5 * math.erfc(z / math.sqrt(2))


def fee_per_share(price, fee_case):
    """Unrounded taker fee per share; 2024 election contracts were fee-free."""
    return 0.0 if fee_case == "waived" else TAKER * price * (1 - price)


# ---------------------------------------------------------------- opening quotes

def opening_quotes(rows):
    """The first usable quote of each contract, read exactly as the simulator reads it."""
    opening = {}
    for case, tape in rows:
        for event in tape:
            if event.kind == "quote" and 0 < event.bid < event.ask < 1:
                total = D(str(event.bid)) + D(str(event.ask))
                side = "YES" if total > 1 else "NO" if total < 1 else ""
                yes = side != "NO"
                opening[case["key"]] = dict(
                    side=side, ts=event.ts,
                    mid=(event.bid + event.ask) / 2 if yes else 1 - (event.bid + event.ask) / 2,
                    ask=event.ask if yes else 1 - event.bid,
                    bid=event.bid if yes else 1 - event.ask)
                break
    return opening


def won(case, side):
    if case.get("settled_at") is None:
        return None
    return int((side == "YES") == (case["yes_payoff"] == 1))


def stream(name):
    """A reproducible random stream per exhibit, so changing one never shifts another's draws."""
    return random.Random(f"{SEED}/{name}")


def calibration(rows, opening):
    """Does the opening favourite win as often as its opening price says?"""
    sample = []
    for case, _ in rows:
        quote = opening.get(case["key"])
        if not quote or not quote["side"]:
            continue
        outcome = won(case, quote["side"])
        if outcome is None:
            continue
        net = outcome - quote["ask"] - fee_per_share(quote["ask"], case["fee_case"]) - 0.001
        sample.append(dict(date=case["date"], p=quote["mid"], ask=quote["ask"], w=outcome, net=net,
                           type=TYPE_OF[case["key"].split("/")[0]]))
    n = len(sample)
    win_rate = mean([r["w"] for r in sample])

    def summary(field):
        values = [r["w"] - r[field] if field != "net" else r["net"] for r in sample]
        boot = group_bootstrap(
            sample, "date",
            lambda s: mean([r["w"] - r[field] if field != "net" else r["net"] for r in s]), 4000,
            stream("opening/" + field))
        return dict(mean=mean(values), se_iid=sample_sd(values) / math.sqrt(n),
                    boot_lo=quantile(boot, .025), boot_hi=quantile(boot, .975),
                    boot_share_positive=sum(v > 0 for v in boot) / len(boot))

    edges = [.5, .6, .7, .8, .9, .95, 1.0001]
    buckets = []
    for low, high in zip(edges, edges[1:]):
        members = [r for r in sample if low <= r["p"] < high]
        wins = sum(r["w"] for r in members)
        lo95, hi95 = wilson(wins, len(members))
        buckets.append(dict(lo=low, hi=min(high, 1.0), n=len(members), wins=wins,
                            mean_p=mean([r["p"] for r in members]),
                            mean_ask=mean([r["ask"] for r in members]),
                            win_rate=wins / len(members), lo95=lo95, hi95=hi95))

    sx = sum(r["p"] for r in sample)
    sy = sum(r["w"] for r in sample)
    sxx = sum(r["p"] ** 2 for r in sample)
    sxy = sum(r["p"] * r["w"] for r in sample)
    syy = sum(r["w"] ** 2 for r in sample)
    slope = (n * sxy - sx * sy) / (n * sxx - sx * sx)
    intercept = (sy - slope * sx) / n
    price_outcome_corr = (n * sxy - sx * sy) / math.sqrt((n * sxx - sx * sx) * (n * syy - sy * sy))

    # Standardized surprises: how far each outcome landed from its opening price.
    # Their same-night correlation is compared with what shuffled dates produce.
    z = [(r["w"] - r["p"]) / math.sqrt(r["p"] * (1 - r["p"])) for r in sample]
    dates = [r["date"] for r in sample]
    rho = intraclass(z, dates)
    shuffled = list(dates)
    null = []
    rng = stream("opening/shuffle")
    for _ in range(4000):
        rng.shuffle(shuffled)
        null.append(intraclass(z, shuffled))
    null.sort()
    nights = []
    for date in sorted(set(dates)):
        members = [r for r in sample if r["date"] == date]
        if len(members) >= 50:
            nights.append(dict(date=date, n=len(members), wins=sum(r["w"] for r in members),
                               mean_p=mean([r["p"] for r in members]),
                               gap_mid=mean([r["w"] - r["p"] for r in members])))

    by_year = []
    for year in ("2024", "2025", "2026"):
        members = [r for r in sample if r["date"].startswith(year)]
        by_year.append(dict(year=year, n=len(members), mean_p=mean([r["p"] for r in members]),
                            win_rate=mean([r["w"] for r in members])))
    by_type = []
    for index, (label, _) in enumerate(TYPES):
        members = [r for r in sample if r["type"] == index]
        if members:
            by_type.append(dict(type=label, n=len(members), mean_p=mean([r["p"] for r in members]),
                                win_rate=mean([r["w"] for r in members])))
    sizes = sorted((dates.count(d) for d in set(dates)), reverse=True)
    return dict(
        listed=sum(1 for case, _ in rows if case["ticker"]),
        quoted=len(opening), tied=sum(1 for q in opening.values() if not q["side"]),
        sided=sum(1 for q in opening.values() if q["side"]), settled=n,
        voting_dates=len(set(dates)), largest_nights=sizes[:3],
        mean_mid=mean([r["p"] for r in sample]), mean_ask=mean([r["ask"] for r in sample]),
        win_rate=win_rate, wins=sum(r["w"] for r in sample),
        gap_mid=summary("p"), gap_ask=summary("ask"), net_per_share=summary("net"),
        brier=mean([(r["p"] - r["w"]) ** 2 for r in sample]), brier_base_rate=win_rate * (1 - win_rate),
        slope=slope, intercept=intercept, price_outcome_corr=price_outcome_corr,
        same_night_corr=rho, same_night_null_lo=quantile(null, .025), same_night_null_hi=quantile(null, .975),
        same_night_null_share_above=sum(v >= rho for v in null) / len(null), big_nights=nights,
        buckets=buckets, by_year=by_year, by_type=by_type)


# ---------------------------------------------------------------- where the profit came from

def blank():
    return dict(fills=0, shares=0.0, cost=0.0, payout=0.0, markets=set(), markets_won=set())


def finish(cell):
    cell["net"] = cell["payout"] - cell["cost"]
    cell["avg_cost"] = cell["cost"] / cell["shares"] if cell["shares"] else 0.0
    cell["win_rate"] = cell["payout"] / cell["shares"] if cell["shares"] else 0.0
    cell["markets"] = len(cell["markets"])
    cell["markets_won"] = len(cell["markets_won"])
    return cell


def fill_breakdown(fills, by_key, opening):
    """Split every simulated fill by when it happened and what it cost."""
    by_day = defaultdict(blank)
    by_price = defaultdict(blank)
    by_anchor = defaultdict(blank)
    by_phase = defaultdict(blank)
    for fill in fills:
        case = by_key[fill["key"]]
        day = int((fill["ts"] - case["start"]) // DAY) - 3      # 0 is voting day (UTC)
        outcome = won(case, fill["side"]) or 0
        shares, cost = float(fill["shares"]), float(fill["cost"])
        price = float(fill["price"])
        anchor = "below" if price < opening[fill["key"]]["mid"] - 1e-9 else "at_or_above"
        for table, key in ((by_day, day), (by_price, min(int(price * 10 + 1e-9), 9)),
                           (by_anchor, anchor), (by_phase, "before" if day <= 0 else "after")):
            cell = table[key]
            cell["fills"] += 1
            cell["shares"] += shares
            cell["cost"] += cost
            cell["payout"] += shares * outcome
            cell["markets"].add(fill["key"])
            if outcome:
                cell["markets_won"].add(fill["key"])
    return dict(
        by_day=[dict(day=k, **finish(v)) for k, v in sorted(by_day.items())],
        by_price=[dict(lo=k / 10, hi=(k + 1) / 10, **finish(v)) for k, v in sorted(by_price.items())],
        by_anchor={k: finish(v) for k, v in by_anchor.items()},
        by_phase={k: finish(v) for k, v in by_phase.items()})


def position_tables(positions, by_key):
    held = [p for p in positions if p["shares"] > 0]
    rows = []
    for p in held:
        case = by_key[p["key"]]
        shares, cost = float(p["shares"]), float(p["cost"])
        price = (cost - float(p["fees"]) - float(p["friction"])) / shares
        rows.append(dict(key=p["key"], date=p["date"], side=p["side"], shares=shares, cost=cost,
                         price=price, net=float(p["net"]), w=won(case, p["side"]),
                         type=TYPE_OF[p["key"].split("/")[0]]))
    by_type = []
    for index, (label, _) in enumerate(TYPES):
        members = [r for r in rows if r["type"] == index]
        scheduled = sum(1 for key in by_key if TYPE_OF[key.split("/")[0]] == index)
        listed = sum(1 for key, case in by_key.items() if TYPE_OF[key.split("/")[0]] == index and case["ticker"])
        by_type.append(dict(type=label, scheduled=scheduled, listed=listed, positions=len(members),
                            won=sum(r["w"] or 0 for r in members), shares=sum(r["shares"] for r in members),
                            cost=sum(r["cost"] for r in members), net=sum(r["net"] for r in members)))
    by_year = []
    for year in ("2024", "2025", "2026"):
        members = [r for r in rows if r["date"].startswith(year)]
        by_year.append(dict(year=year, positions=len(members), won=sum(r["w"] or 0 for r in members),
                            shares=sum(r["shares"] for r in members), cost=sum(r["cost"] for r in members),
                            net=sum(r["net"] for r in members)))
    ranked = sorted(rows, key=lambda r: r["net"])
    pick = lambda r: dict(key=r["key"], side=r["side"], shares=r["shares"], cost=r["cost"], net=r["net"])
    settled = [r for r in rows if r["w"] is not None]
    return rows, dict(
        positions=len(rows), settled=len(settled), won=sum(r["w"] for r in settled),
        by_type=by_type, by_year=by_year,
        largest_losses=[pick(r) for r in ranked[:5]], largest_gains=[pick(r) for r in ranked[::-1][:5]])


# ---------------------------------------------------------------- how sure can we be?

def risk(rows, dates, summary, costs, scenario):
    """Two views of luck: a correlation model and a resampling of voting dates."""
    settled = [r for r in rows if r["w"] is not None]
    spread = [r["shares"] * math.sqrt(r["price"] * (1 - r["price"])) for r in settled]
    own = sum(s * s for s in spread)
    night = defaultdict(float)
    for s, r in zip(spread, settled):
        night[r["date"]] += s
    cross = sum(v * v for v in night.values()) - own
    z = [(r["w"] - r["price"]) / math.sqrt(r["price"] * (1 - r["price"])) for r in settled]
    rho = intraclass(z, [r["date"] for r in settled])

    net = float(summary["net"])
    active = [d for d in dates if d["shares"] > 0]
    nets = [float(d["net"]) for d in active]
    per_date = [dict(date=d["date"], net=float(d["net"])) for d in dates]
    boot = group_bootstrap(per_date, "date", lambda s: sum(r["net"] for r in s), 20000, stream("dates/" + scenario))
    ranked = sorted(active, key=lambda d: -float(d["net"]))
    top = ranked[0]
    width = 50
    low = math.floor(boot[0] / width) * width
    bins = [0] * (int((boot[-1] - low) // width) + 1)
    for value in boot:
        bins[int((value - low) // width)] += 1
    return dict(
        own_variance=own, same_night_cross=cross, null_mean=-costs, net=net,
        sd_independent=math.sqrt(own), z_independent=(net + costs) / math.sqrt(own),
        rho_positions=rho,
        active_dates=len(active), winning_dates=sum(v > 0 for v in nets), losing_dates=sum(v < 0 for v in nets),
        date_mean=mean(nets), date_sd=sample_sd(nets),
        date_t=mean(nets) / (sample_sd(nets) / math.sqrt(len(nets))),
        boot_lo=quantile(boot, .05), boot_median=quantile(boot, .5), boot_hi=quantile(boot, .95),
        boot_share_positive=sum(v > 0 for v in boot) / len(boot),
        boot_draws=len(boot), boot_hist=dict(start=low, width=width, counts=bins),
        top_date=top["date"], top_date_net=float(top["net"]), top_date_share=float(top["net"]) / net,
        net_without_top_date=net - float(top["net"]),
        largest_position_sd=max(spread))


# ---------------------------------------------------------------- the account through time

def equity_curve(fills, positions, by_key):
    """Realized equity and capital at work, sampled at the end of each UTC day that changes."""
    changes = defaultdict(lambda: [0.0, 0.0])          # day -> [realized change, deployed change]
    for fill in fills:
        changes[int(fill["ts"] // DAY)][1] += float(fill["cost"])
    for p in positions:
        case = by_key[p["key"]]
        if p["shares"] > 0 and case.get("settled_at") is not None:
            day = int(case["settled_at"] // DAY)
            changes[day][0] += float(p["net"])
            changes[day][1] -= float(p["cost"])
    realized = deployed = 0.0
    peak = (0.0, 0)
    series = []
    for day in sorted(changes):
        realized += changes[day][0]
        deployed += changes[day][1]
        if deployed > peak[0]:
            peak = (deployed, day)
        series.append([day * DAY, round(1000 + realized, 4), round(max(deployed, 0.0), 4)])
    series.append([int(ASOF), round(1000 + realized, 4), round(max(deployed, 0.0), 4)])
    return dict(series=series, peak_deployed=peak[0], peak_day=peak[1] * DAY)


def lockup(rows, positions):
    """Days between the start of voting day (UTC) and settlement: how long cash stays tied up."""
    held = {p["key"]: float(p["cost"]) for p in positions if p["shares"] > 0}
    days, weighted, weight = [], 0.0, 0.0
    by_type = defaultdict(list)
    for case, _ in rows:
        if not case["ticker"] or case.get("settled_at") is None:
            continue
        wait = (case["settled_at"] - case["start"]) / DAY - 3
        days.append(wait)
        by_type[TYPE_OF[case["key"].split("/")[0]]].append(wait)
        if case["key"] in held:
            weighted += wait * held[case["key"]]
            weight += held[case["key"]]
    days.sort()
    return dict(
        contracts=len(days), median_days=quantile(days, .5), p90_days=quantile(days, .9), longest_days=days[-1],
        cost_weighted_days=weighted / weight,
        by_type=[dict(type=TYPES[index][0], median_days=quantile(sorted(by_type[index]), .5),
                      longest_days=max(by_type[index])) for index in sorted(by_type)])


def universe(rows, positions):
    """One compact record per scheduled opportunity, in roster order, for the calendar exhibit."""
    held = {p["key"]: p for p in positions}
    dates = sorted({case["date"] for case, _ in rows})
    index = {d: i for i, d in enumerate(dates)}
    cells = []
    for case, _ in rows:
        p = held[case["key"]]
        outcome = won(case, p["side"]) if p["side"] else None
        cells.append([index[case["date"]], TYPE_OF[case["key"].split("/")[0]], int(bool(case["ticker"])),
                      {"": 0, "YES": 1, "NO": 2}[p["side"]], round(float(p["shares"]), 2),
                      0 if outcome is None else 2 - outcome, round(float(p["net"]), 2)])
    return dict(dates=dates, fields=["date", "type", "listed", "side", "shares", "result", "net"], cells=cells)


# ---------------------------------------------------------------- assembly

# ---------------------------------------------------------------- the return as a quant reads it

def iso_day(day):
    return datetime.fromtimestamp(day * DAY, timezone.utc).strftime("%Y-%m-%d")


def performance(fills, positions, by_key, net, start):
    """Return, risk and capital use over the test window.

    Profit is booked on each contract's voting date, when its result is decided, so the equity
    curve does not depend on the order in which contracts happen to settle. Capital in use is
    cash actually tied up: from each fill until that contract settles."""
    booked = defaultdict(float)                           # voting day -> profit decided that day
    tied = defaultdict(float)                             # day -> change in cash held in positions
    for p in positions:
        if p["shares"] > 0:
            booked[int(datetime.strptime(p["date"], "%Y-%m-%d").replace(tzinfo=timezone.utc).timestamp() // DAY)] += float(p["net"])
            settled_at = by_key[p["key"]].get("settled_at")
            if settled_at is not None:
                tied[int(settled_at // DAY)] -= float(p["cost"])
    for fill in fills:
        tied[int(fill["ts"] // DAY)] += float(fill["cost"])
    first, last = int(start // DAY), int(ASOF // DAY)
    equity, in_use, curve = [], [], []
    value = held = 0.0
    for day in range(first, last + 1):
        if day in booked:
            value += booked[day]
            curve.append([iso_day(day), 1000 + value])
        held += tied.get(day, 0.0)
        equity.append(1000 + value)
        in_use.append(max(held, 0.0))
    years = (ASOF - start) / YEAR
    month_end = {}
    for offset, level in enumerate(equity):
        month_end[iso_day(first + offset)[:7]] = level
    months, previous, monthly = list(month_end), 1000.0, []
    for month in months:
        monthly.append(month_end[month] / previous - 1)
        previous = month_end[month]
    drawdown, (peak_at, trough_at) = max_drawdown(equity)

    held_positions = [p for p in positions if p["shares"] > 0]
    settled = [p for p in held_positions if by_key[p["key"]].get("settled_at") is not None]
    wins = [float(p["net"]) for p in settled if p["redemption"] > 0]
    losses = [float(p["net"]) for p in settled if p["redemption"] == 0]
    gains = sum(float(p["net"]) for p in settled if p["net"] > 0)
    shortfalls = -sum(float(p["net"]) for p in settled if p["net"] < 0)
    average_in_use = mean(in_use)
    return dict(
        start=iso_day(first), end=iso_day(last), years=years,
        total_return=net / 1000, cagr=annualized(net / 1000, years),
        months=len(monthly), month_labels=months, monthly_returns=monthly,
        months_up=sum(r > 1e-12 for r in monthly), months_down=sum(r < -1e-12 for r in monthly),
        monthly_mean=mean(monthly), monthly_sd=sample_sd(monthly),
        volatility=sample_sd(monthly) * math.sqrt(12),
        sharpe=mean(monthly) / sample_sd(monthly) * math.sqrt(12),
        best_month=max(monthly), worst_month=min(monthly),
        max_drawdown=drawdown, drawdown_peak=iso_day(first + peak_at), drawdown_trough=iso_day(first + trough_at),
        lowest_equity=min(equity), curve=curve,
        positions=len(held_positions), settled=len(settled), won=len(wins), lost=len(losses),
        hit_rate=len(wins) / len(settled),
        average_win=mean(wins), average_loss=mean(losses), payoff_ratio=mean(wins) / -mean(losses),
        gross_gains=gains, gross_losses=shortfalls, profit_factor=gains / shortfalls,
        expectancy=mean([float(p["net"]) for p in settled]),
        average_in_use=average_in_use, utilization=average_in_use / 1000, peak_in_use=max(in_use),
        days=len(in_use), days_in_use=sum(v > 0.005 for v in in_use),
        return_on_capital_in_use=net / average_in_use / years)


# ---------------------------------------------------------------- benchmarks on the same universe

def collect_side(rows, choose):
    """The simulator's event stream, with each contract's side set by `choose(case, favourite)`.

    The engine fixes the favoured side inside `collect`. A benchmark needs another side on the
    same tapes, so this mirrors that function. `build` checks that choosing the favourite
    reproduces the engine's stream exactly before any benchmark is used."""
    streams = []
    for case, tape in rows:
        key = case["key"]
        if case.get("settled_at") is not None:
            streams.append([(case["settled_at"], key, -1, "settle", None, None)])
        stream_, side = [], None
        for index, event in enumerate(tape):
            if event.kind == "quote":
                interior = 0 < event.bid < event.ask < 1
                if side is None and interior:
                    total = D(str(event.bid)) + D(str(event.ask))
                    favourite = "YES" if total > 1 else "NO" if total < 1 else ""
                    side = choose(case, favourite) if favourite else ""
                if not side:
                    continue
                ask = decimal_price(event.ask if side == "YES" else 1 - event.bid) if interior else None
                stream_.append((event.ts, key, index, "quote", side, ask))
            elif side and event.aggressor == ("buy" if side == "YES" else "sell"):
                price = decimal_price(event.price if side == "YES" else 1 - event.price)
                stream_.append((event.ts, key, index, "trade", price, D(str(event.size))))
        if stream_:
            streams.append(stream_)
    return list(merge(*streams))


def portfolio(rows, events, setting):
    """One replay of the shared account, reduced to the figures a benchmark is compared on."""
    summary, positions, _, _ = simulate(rows, events, setting=setting, detail=False)
    cost, shares, paid = (float(sum((p[f] for p in positions), D(0))) for f in ("cost", "shares", "redemption"))
    net = float(summary["net"])
    return dict(net=net, cost=cost, shares=shares, filled=summary["filled"], margin=net / cost,
                win_rate=paid / shares, avg_cost=cost / shares)


def passive(rows, opening, friction):
    """One share of every settled contract at its opening quote, held to settlement.

    Three portfolios with no timing and no shared cash: the favoured side, the other side, and
    both. Buying both sides always pays exactly $1, so that portfolio loses the spread plus
    fees with certainty. It is what the average dollar taken at the open earned."""
    cells = {name: dict(net=0.0, cost=0.0, wins=0, contracts=0, returns=[]) for name in ("favourite", "longshot")}
    spread = 0.0
    for case, _ in rows:
        quote = opening.get(case["key"])
        outcome = won(case, quote["side"]) if quote and quote["side"] else None
        if outcome is None:
            continue
        spread += quote["ask"] - quote["bid"]
        for name, price, paid in (("favourite", quote["ask"], outcome), ("longshot", 1 - quote["bid"], 1 - outcome)):
            cost = price + fee_per_share(price, case["fee_case"]) + friction
            cell = cells[name]
            cell["net"] += paid - cost
            cell["cost"] += cost
            cell["wins"] += paid
            cell["contracts"] += 1
            cell["returns"].append(paid / cost - 1)
    out = {}
    for name, cell in cells.items():
        out[name] = dict(net=cell["net"], cost=cell["cost"], contracts=cell["contracts"], wins=cell["wins"],
                         margin=cell["net"] / cell["cost"], avg_cost=cell["cost"] / cell["contracts"],
                         win_rate=cell["wins"] / cell["contracts"], mean_return=mean(cell["returns"]))
    both = dict(net=out["favourite"]["net"] + out["longshot"]["net"],
                cost=out["favourite"]["cost"] + out["longshot"]["cost"], contracts=out["favourite"]["contracts"])
    both.update(margin=both["net"] / both["cost"], avg_spread=spread / both["contracts"],
                mean_return=mean(cells["favourite"]["returns"] + cells["longshot"]["returns"]))
    out["both"] = both
    return out


def benchmarks(rows, opening, setting, identity):
    """What the same universe paid other portfolios. Only the side or the timing differs.

    `mirror` runs the full rule through the same account and fill model on the side opposite
    the favourite. `open` holds the three passive portfolios bought at the opening quote."""
    mirror = portfolio(rows, collect_side(rows, lambda case, side: OTHER[side]), setting)
    at_open = passive(rows, opening, float(SETTINGS[setting][2]))
    return dict(mirror=mirror, open=at_open,
                excess_over_market=identity["margin"] - at_open["both"]["margin"],
                excess_over_index=identity["margin"] - at_open["favourite"]["margin"],
                excess_over_mirror=identity["margin"] - mirror["margin"])


# ---------------------------------------------------------------- alpha and beta

def factor(fills, dates, by_key, opening, friction):
    """How much of the result is the favourite premium itself, and how much is the price paid.

    The passive benchmark buys one share of every favourite at its opening ask and holds it to
    settlement. Per voting date, the account's return on the dollars it spent is regressed on
    the benchmark's return. Separately, every fill is split exactly into what it would have
    earned at the opening ask and what it saved by paying a different price."""
    index = defaultdict(lambda: [0.0, 0.0, 0])            # date -> [net, cost, contracts]
    arrival = {}
    for key, quote in opening.items():
        case = by_key[key]
        arrival[key] = quote["ask"] + fee_per_share(quote["ask"], case["fee_case"]) + friction
        outcome = won(case, quote["side"])
        if outcome is None or not quote["side"]:
            continue
        cell = index[case["date"]]
        cell[0] += outcome - arrival[key]
        cell[1] += arrival[key]
        cell[2] += 1
    points = []
    for d in dates:
        cell = index.get(d["date"])
        if d["cost"] > 0 and cell and cell[1] > 0:
            points.append(dict(date=d["date"], index=cell[0] / cell[1], strategy=d["net"] / d["cost"],
                               cost=d["cost"], contracts=cell[2]))
    xs, ys = [p["index"] for p in points], [p["strategy"] for p in points]
    selection = execution = shares = at_arrival = 0.0
    for fill in fills:
        case = by_key[fill["key"]]
        outcome = won(case, fill["side"]) or 0            # an unsettled share has paid nothing yet
        quantity = float(fill["shares"])
        selection += quantity * (outcome - arrival[fill["key"]])
        execution += quantity * arrival[fill["key"]] - float(fill["cost"])
        shares += quantity
        at_arrival += quantity * arrival[fill["key"]]
    totals = [sum(cell[i] for cell in index.values()) for i in range(3)]
    return dict(
        regression=ols(xs, ys), weighted=ols(xs, ys, [p["cost"] for p in points]), points=points,
        index=dict(net=totals[0], cost=totals[1], contracts=totals[2], margin=totals[0] / totals[1],
                   per_share=totals[0] / totals[2]),
        selection=selection, execution=execution, arrival_cost=at_arrival / shares,
        improvement_per_share=execution / shares)


# ---------------------------------------------------------------- the profit as a chance of luck

SAFE_STATES = ("TX", "FL", "CA")       # the 2024 presidential states the appendix cites as safe


def significance(model, opening):
    """The same profit read as a one-sided chance of luck, under four views of same-night correlation.

    Each level asks how often a fair market, which expects a loss equal to fees and costs, would
    pay at least this much if profit were normal with the model's standard deviation. The
    correlation is zero, the estimate rounded to three places, twice that, and the upper edge of
    the shuffled-date band. The bootstrap figure needs no model: it is the share of resampled
    accounts, voting dates drawn whole, that end at or below zero."""
    estimate = round(opening["same_night_corr"], 3)
    bound = round(opening["same_night_null_hi"], 2)

    def level(rho):
        sd = sd_with_correlation(model["own_variance"], model["same_night_cross"], rho)
        z = (model["net"] - model["null_mean"]) / sd
        return dict(rho=rho, sd=sd, z=z, p=tail(z))

    night = opening["largest_nights"][0]
    worth = night / (1 + (night - 1) * estimate)
    return dict(independent=level(0.0), estimate=level(estimate), double=level(2 * estimate), bound=level(bound),
                bootstrap_p=1 - model["boot_share_positive"],
                night=dict(contracts=night, effective=worth, shrinkage=1 - worth / night))


def safe_states(rows, opening):
    """Opening price of the favoured side in three safe 2024 presidential states, and whether it won."""
    found = {}
    for case, _ in rows:
        for state in SAFE_STATES:
            if case["ticker"] == f"PRESPARTY{state}-24-D":
                quote = opening[case["key"]]
                found[state] = dict(state=state, price=quote["mid"], won=bool(won(case, quote["side"])))
    return [found[state] for state in SAFE_STATES]


def frozen(name):
    with (ROOT / "results" / name).open() as f:
        return list(csv.DictReader(f))


def tidy(value, digits=6):
    """Round floats and convert Decimals so the JSON is stable and compact."""
    if isinstance(value, dict):
        return {k: tidy(v, digits) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [tidy(v, digits) for v in value]
    if isinstance(value, D):
        value = float(value)
    if isinstance(value, float):
        return round(value, digits)
    return value


def build(rows):
    selected = window(rows)
    events = collect(selected)
    by_key = {case["key"]: case for case, _ in selected}
    opening = opening_quotes(selected)
    if collect_side(selected, lambda case, side: side) != events:
        raise ValueError("Benchmark event stream differs from the simulator's")
    start = min(case["start"] for case, _ in selected)
    out = dict(
        cutoff="2026-11-20T00:00:00Z",
        tapes=dict(listed=sum(1 for case, _ in rows if case["ticker"]), verified=True),
        types=[label for label, _ in TYPES],
        opening=calibration(selected, opening),
        scenarios={})
    out["opening"]["safe_states_2024"] = safe_states(selected, opening)
    for scenario, setting in MODES.items():
        summary, positions, fills, batches = simulate(selected, events, setting=setting)
        account, = [r for r in frozen("accounts.csv")
                    if r["period"] == "2024–2026" and r["scenario"] == scenario]
        if D(account["net"]) != summary["net"]:
            raise ValueError("Replay differs from the frozen account: " + scenario)
        sides = {p["key"]: p["side"] for p in positions}
        if any(sides[key] != quote["side"] for key, quote in opening.items()):
            raise ValueError("Opening sides differ from the simulator")
        totals = {f: float(sum((p[f] for p in positions), D(0)))
                  for f in ("shares", "cost", "fees", "friction", "redemption")}
        principal = totals["cost"] - totals["fees"] - totals["friction"]
        identity = dict(
            **totals, principal=principal, net=float(summary["net"]),
            avg_price=principal / totals["shares"], avg_cost=totals["cost"] / totals["shares"],
            win_rate=totals["redemption"] / totals["shares"],
            edge_per_share=float(summary["net"]) / totals["shares"],
            margin=float(summary["net"]) / totals["cost"], turnover=totals["cost"] / 1000,
            return_pct=float(summary["net"]) / 10)
        dates = [dict(date=d["date"], scheduled=int(d["scheduled"]), filled=int(d["filled"]),
                      shares=float(d["shares"]), cost=float(d["cost"]), net=float(d["net"]))
                 for d in frozen("voting_dates.csv") if d["scenario"] == scenario]
        position_rows, tables = position_tables(positions, by_key)
        orders = sum(p["orders"] for p in positions)
        capital = dict(
            orders=orders, fills=len(fills),
            requested_shares=float(sum((p["requested_order_shares"] for p in positions), D(0))),
            funded_shares=float(sum((p["funded_order_shares"] for p in positions), D(0))),
            constrained_batches=summary["constrained_batches"], rejected_requests=summary["rejected_requests"],
            maximum_live_orders=summary["maximum_live_orders"],
            minimum_free_cash=float(summary["minimum_free_cash"]),
            maximum_order_cash=float(summary["maximum_order_cash"]))
        entry = dict(identity=identity, capital=capital, dates=dates, positions=tables,
                     fills=fill_breakdown(fills, by_key, opening),
                     risk=risk(position_rows, dates, summary, totals["fees"] + totals["friction"], scenario),
                     equity=equity_curve(fills, positions, by_key),
                     performance=performance(fills, positions, by_key, float(summary["net"]), start),
                     factor=factor(fills, dates, by_key, opening, float(SETTINGS[setting][2])),
                     benchmarks=benchmarks(selected, opening, setting, identity))
        entry["significance"] = significance(entry["risk"], out["opening"])
        split = entry["factor"]["selection"] + entry["factor"]["execution"]
        if abs(split - float(summary["net"])) > 1e-6:
            raise ValueError("Attribution does not add back to the account: " + scenario)
        print(f"{scenario}: benchmarks replayed", flush=True)
        if scenario == "normal":
            out["universe"] = universe(selected, positions)
            out["lockup"] = lockup(selected, positions)
        out["scenarios"][scenario] = entry
    out["accounts"] = [dict(period=r["period"], scenario=r["scenario"], net=float(r["net"]),
                            return_pct=float(r["return_pct"]), filled=int(r["filled"]),
                            elections=int(r["elections"])) for r in frozen("accounts.csv")]
    out["start_days"] = [dict(days=int(r["days_before_vote"]), scenario=r["scenario"], net=float(r["net"]),
                              filled=int(r["filled"])) for r in frozen("start_days.csv")]
    return tidy(out)


def main():
    cli = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    source = cli.add_mutually_exclusive_group(required=True)
    source.add_argument("--tapes", type=Path, help="directory of verified tapes named <sha256>.json")
    source.add_argument("--archives", type=Path, help="directory holding the 15 source archives")
    source.add_argument("--kalshi", action="store_true", help="request the frozen records from the public API")
    cli.add_argument("--save-tapes", type=Path, help="write the verified tapes here for later runs")
    cli.add_argument("--out", type=Path, default=OUT)
    cli.add_argument("--check", action="store_true", help="compare with the committed file instead of writing")
    args = cli.parse_args()
    print("Loading and checking market tapes…", flush=True)
    rows = cached_population(args.tapes) if args.tapes else population(args.archives)
    if args.save_tapes:
        save_tapes(rows, args.save_tapes)
    text = json.dumps(build(rows), indent=1, ensure_ascii=False) + "\n"
    # Keep each array of plain numbers on one line so the file stays small and diffs stay readable.
    text = re.sub(r"\[\s+((?:-?[\d.e+-]+,\s+)*-?[\d.e+-]+)\s+\]",
                  lambda m: "[" + re.sub(r"\s+", " ", m.group(1)) + "]", text)
    if args.check:
        if args.out.read_text() != text:
            raise SystemExit("Exhibits differ from the committed file")
        print("Exhibits match the committed file.")
        return
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(text)
    print("Wrote", args.out)


if __name__ == "__main__":
    main()
