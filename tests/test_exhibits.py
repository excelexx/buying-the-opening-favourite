import csv
import json
import math
import random
import re
import unittest
from hashlib import sha256

from electionlab.exhibits import (annualized, group_bootstrap, intraclass, max_drawdown, ols, OUT,
                                 quantile, sd_with_correlation, tail, wilson)
from electionlab.inputs import ROOT


def frozen(name):
    with (ROOT / "results" / name).open() as f:
        return list(csv.DictReader(f))


class StatisticsTests(unittest.TestCase):
    def test_wilson_interval_brackets_the_rate_and_stays_in_range(self):
        low, high = wilson(86, 92)
        self.assertLess(low, 86 / 92)
        self.assertGreater(high, 86 / 92)
        self.assertAlmostEqual(low, 0.8649, places=3)
        self.assertAlmostEqual(wilson(200, 200)[1], 1.0)
        self.assertGreater(wilson(200, 200)[0], 0.98)
        self.assertEqual(wilson(0, 0), (0.0, 1.0))

    def test_intraclass_correlation_recovers_perfect_and_absent_grouping(self):
        self.assertAlmostEqual(intraclass([1, 1, 1, -1, -1, -1], list("aaabbb")), 1.0)
        # Two groups with the same mean share nothing: the estimate falls to its floor, -1/(n0 - 1).
        self.assertAlmostEqual(intraclass([1, -1, 1, -1], list("aabb")), -1.0)
        # A shared group effect of the same size as the individual noise gives a value in between.
        mixed = intraclass([2, 0, 2, 0, -2, 0, -2, 0], list("aaaabbbb"))
        self.assertTrue(0.3 < mixed < 0.9)

    def test_correlation_inflates_the_standard_deviation_of_a_sum(self):
        # Four unit bets on one night: variance 4 when independent, 16 when identical.
        own, cross = 4.0, 12.0
        self.assertEqual(sd_with_correlation(own, cross, 0), 2.0)
        self.assertEqual(sd_with_correlation(own, cross, 1), 4.0)
        self.assertAlmostEqual(sd_with_correlation(own, cross, 0.5), math.sqrt(10))

    def test_group_bootstrap_is_reproducible_and_keeps_groups_whole(self):
        rows = [dict(g="a", v=1), dict(g="a", v=1), dict(g="b", v=10)]
        total = lambda sample: sum(r["v"] for r in sample)
        first = group_bootstrap(rows, "g", total, 200, random.Random(7))
        again = group_bootstrap(rows, "g", total, 200, random.Random(7))
        self.assertEqual(first, again)
        self.assertEqual(set(first), {4, 12, 20})          # aa, ab, bb: a group is never split
        self.assertEqual(quantile([0, 10, 20], 0.5), 10)
        self.assertEqual(quantile([0, 10, 20], 0.25), 5)

    def test_least_squares_recovers_a_known_line(self):
        xs = [0.0, 1.0, 2.0, 3.0]
        exact = ols(xs, [1 + 2 * x for x in xs])
        self.assertAlmostEqual(exact["alpha"], 1)
        self.assertAlmostEqual(exact["beta"], 2)
        self.assertAlmostEqual(exact["r2"], 1)
        self.assertNotIn("t_beta", exact)                      # no scatter, so no t-statistic
        noisy = ols(xs, [1.0, 3.5, 4.5, 7.0])                 # slope 1.9, intercept 1.15 by hand
        self.assertAlmostEqual(noisy["beta"], 1.9)
        self.assertAlmostEqual(noisy["alpha"], 1.15)
        self.assertAlmostEqual(noisy["t_beta"], noisy["beta"] / noisy["se_beta"])
        # A weight of zero removes a point; the rest still lie on y = 1 + 2x.
        weighted = ols(xs + [9.0], [1 + 2 * x for x in xs] + [100.0], [1, 1, 1, 1, 0])
        self.assertAlmostEqual(weighted["beta"], 2)
        self.assertNotIn("se_beta", weighted)

    def test_normal_tail_probability(self):
        self.assertAlmostEqual(tail(0), 0.5)
        self.assertAlmostEqual(tail(1.6448536269514722), 0.05, places=9)     # the usual one-sided bar
        self.assertAlmostEqual(tail(1.0), 0.15865525393145707, places=12)
        self.assertAlmostEqual(tail(-0.7) + tail(0.7), 1.0)

    def test_drawdown_and_annual_growth(self):
        fall, (peak, trough) = max_drawdown([100, 120, 90, 110, 130, 117])
        self.assertAlmostEqual(fall, -0.25)                    # 120 down to 90
        self.assertEqual((peak, trough), (1, 2))
        self.assertEqual(max_drawdown([1, 2, 3])[0], 0)
        self.assertAlmostEqual(annualized(0.21, 2), 0.10)      # 1.1 squared is 1.21
        self.assertAlmostEqual(annualized(0.5, 1), 0.5)


class CommittedExhibitsTests(unittest.TestCase):
    """The presentation's numbers must agree with the frozen results without any market data."""

    @classmethod
    def setUpClass(cls):
        cls.raw = OUT.read_bytes()
        cls.data = json.loads(cls.raw)

    def test_file_matches_the_recorded_digest(self):
        provenance = json.loads((ROOT / "data/provenance.json").read_text())
        self.assertEqual(sha256(self.raw).hexdigest(), provenance["exhibits_sha256"])

    def test_identity_matches_the_frozen_account(self):
        for row in frozen("accounts.csv"):
            if row["period"] != "2024–2026":
                continue
            identity = self.data["scenarios"][row["scenario"]]["identity"]
            for field in ("net", "cost", "fees", "friction", "redemption", "shares"):
                self.assertAlmostEqual(identity[field], float(row[field]), places=5)
            self.assertAlmostEqual(identity["shares"] * (identity["win_rate"] - identity["avg_cost"]),
                                   identity["net"], places=2)
            self.assertAlmostEqual(identity["margin"] * identity["turnover"] * 100, identity["return_pct"], places=3)

    def test_every_split_of_the_fills_adds_back_to_the_account(self):
        for scenario, entry in self.data["scenarios"].items():
            net = entry["identity"]["net"]
            fills = entry["fills"]
            for cells in (fills["by_day"], fills["by_price"], list(fills["by_anchor"].values()),
                          list(fills["by_phase"].values())):
                self.assertAlmostEqual(sum(c["net"] for c in cells), net, places=3, msg=scenario)
                self.assertAlmostEqual(sum(c["shares"] for c in cells), entry["identity"]["shares"], places=3)
            self.assertEqual(sum(c["fills"] for c in fills["by_day"]), entry["capital"]["fills"])

    def test_voting_dates_and_positions_match_the_frozen_tables(self):
        for scenario, entry in self.data["scenarios"].items():
            dates = [r for r in frozen("voting_dates.csv") if r["scenario"] == scenario]
            self.assertEqual([d["date"] for d in entry["dates"]], [r["date"] for r in dates])
            for mine, theirs in zip(entry["dates"], dates):
                self.assertAlmostEqual(mine["net"], float(theirs["net"]), places=5)
            positions = [r for r in frozen("positions.csv") if r["scenario"] == scenario]
            held = [r for r in positions if float(r["shares"]) > 0]
            self.assertEqual(entry["positions"]["positions"], len(held))
            self.assertEqual(sum(t["positions"] for t in entry["positions"]["by_type"]), len(held))
            self.assertAlmostEqual(sum(t["net"] for t in entry["positions"]["by_type"]), entry["identity"]["net"], places=3)
            risk = entry["risk"]
            self.assertAlmostEqual(risk["z_independent"],
                                   (risk["net"] - risk["null_mean"]) / math.sqrt(risk["own_variance"]), places=4)
            self.assertAlmostEqual(risk["net_without_top_date"] + risk["top_date_net"], risk["net"], places=4)
            self.assertEqual(sum(risk["boot_hist"]["counts"]), risk["boot_draws"])

    def test_calendar_and_opening_sample_are_complete(self):
        universe = self.data["universe"]
        self.assertEqual(len(universe["cells"]), 1780)
        self.assertEqual(len(universe["dates"]), 52)
        self.assertEqual(sum(cell[2] for cell in universe["cells"]), 530)
        bought = sum(1 for cell in universe["cells"] if cell[4] > 0)
        self.assertEqual(bought, self.data["scenarios"]["normal"]["positions"]["positions"])
        opening = self.data["opening"]
        self.assertEqual(sum(b["n"] for b in opening["buckets"]), opening["settled"])
        self.assertEqual(sum(b["wins"] for b in opening["buckets"]), opening["wins"])
        self.assertAlmostEqual(opening["wins"] / opening["settled"], opening["win_rate"], places=5)
        self.assertEqual(opening["sided"] + opening["tied"], opening["quoted"])

    def test_performance_and_benchmarks_tie_back_to_the_account(self):
        for scenario, entry in self.data["scenarios"].items():
            identity, perf, factor, bench = (entry[k] for k in ("identity", "performance", "factor", "benchmarks"))
            self.assertAlmostEqual(perf["total_return"] * 1000, identity["net"], places=2)
            self.assertAlmostEqual((1 + perf["cagr"]) ** perf["years"], 1 + perf["total_return"], places=5)
            self.assertEqual(len(perf["monthly_returns"]), perf["months"])
            growth = math.prod(1 + r for r in perf["monthly_returns"])
            self.assertAlmostEqual(growth, 1 + perf["total_return"], places=5)
            # The equity curve steps once per voting date with purchases and ends on the account total.
            self.assertEqual([d for d, _ in perf["curve"]], [d["date"] for d in entry["dates"] if d["shares"] > 0])
            self.assertAlmostEqual(perf["curve"][-1][1], 1000 + identity["net"], places=4)
            levels = [1000.0] + [level for _, level in perf["curve"]]
            self.assertAlmostEqual(perf["max_drawdown"], max_drawdown(levels)[0], places=5)
            self.assertEqual(perf["won"] + perf["lost"], perf["settled"])
            self.assertAlmostEqual(perf["gross_gains"] - perf["gross_losses"], identity["net"], delta=1.0)
            self.assertAlmostEqual(perf["sharpe"], perf["monthly_mean"] / perf["monthly_sd"] * math.sqrt(12), places=4)
            # Every fill splits exactly into its result at the opening ask and its price improvement.
            self.assertAlmostEqual(factor["selection"] + factor["execution"], identity["net"], places=3)
            self.assertEqual(len(factor["points"]), entry["risk"]["active_dates"])
            # Both sides of every contract pay exactly $1, so that portfolio is the sum of its halves.
            at_open = bench["open"]
            self.assertAlmostEqual(at_open["both"]["net"], at_open["favourite"]["net"] + at_open["longshot"]["net"], places=4)
            self.assertEqual(at_open["favourite"]["wins"] + at_open["longshot"]["wins"], at_open["both"]["contracts"])
            self.assertAlmostEqual(at_open["both"]["net"] + at_open["both"]["cost"], at_open["both"]["contracts"], places=3)
            self.assertAlmostEqual(factor["index"]["margin"], at_open["favourite"]["margin"])

    def test_chance_of_luck_follows_from_the_risk_model(self):
        opening = self.data["opening"]
        for entry in self.data["scenarios"].values():
            risk, sig = entry["risk"], entry["significance"]
            self.assertAlmostEqual(sig["independent"]["z"], risk["z_independent"], places=4)
            self.assertEqual(sig["estimate"]["rho"], round(opening["same_night_corr"], 3))
            self.assertAlmostEqual(sig["double"]["rho"], 2 * sig["estimate"]["rho"])
            self.assertEqual(sig["bound"]["rho"], round(opening["same_night_null_hi"], 2))
            for level in (sig[k] for k in ("independent", "estimate", "double", "bound")):
                sd = sd_with_correlation(risk["own_variance"], risk["same_night_cross"], level["rho"])
                self.assertAlmostEqual(level["sd"], sd, places=4)
                self.assertAlmostEqual(level["z"], (risk["net"] - risk["null_mean"]) / sd, places=4)
                self.assertAlmostEqual(level["p"], tail(level["z"]), places=5)
            self.assertAlmostEqual(sig["bootstrap_p"], 1 - risk["boot_share_positive"], places=6)
            night = sig["night"]
            self.assertEqual(night["contracts"], opening["largest_nights"][0])
            self.assertAlmostEqual(night["effective"], night["contracts"] / (1 + (night["contracts"] - 1) * sig["estimate"]["rho"]), places=4)
            self.assertAlmostEqual(night["shrinkage"], 1 - night["effective"] / night["contracts"], places=5)

    def test_findings_stated_in_words_still_hold(self):
        """The chapters say these in prose, so a change in the data must fail here before it misleads there."""
        opening = self.data["opening"]
        # "Above 70¢ every group won more often than it cost", and the cheaper groups did not.
        for group in opening["buckets"]:
            compare = self.assertGreater if group["lo"] >= 0.7 else self.assertLess
            compare(group["win_rate"], group["mean_ask"], group)
        # The same-night correlation "cannot be told from zero", and 0.1 is "not ruled out".
        self.assertLess(opening["same_night_null_lo"], 0)
        self.assertLess(opening["same_night_corr"], opening["same_night_null_hi"])
        self.assertGreater(opening["same_night_null_share_above"], 0.05)
        # "Safe 2024 states opened below 99 cents, and all three favourites won."
        safe = opening["safe_states_2024"]
        self.assertEqual([row["state"] for row in safe], ["TX", "FL", "CA"])
        self.assertTrue(all(row["won"] and 0.9 < row["price"] < 0.99 for row in safe), safe)
        for entry in self.data["scenarios"].values():
            fills, risk = entry["fills"], entry["risk"]
            # "The money came from buying the favourite when it was marked down."
            self.assertGreater(fills["by_anchor"]["below"]["net"], 0)
            self.assertLess(fills["by_anchor"]["at_or_above"]["net"], 0)
            # "Promising, not proven": above a fair market, but short of two standard deviations.
            self.assertTrue(0 < risk["z_independent"] < 2, risk["z_independent"])
            # "The market portfolio loses", "the mirror image loses", "ours is the side that pays".
            bench, factor = entry["benchmarks"], entry["factor"]
            self.assertLess(bench["open"]["both"]["margin"], 0)
            self.assertLess(bench["open"]["longshot"]["margin"], bench["open"]["both"]["margin"])
            self.assertLess(bench["mirror"]["net"], 0)
            self.assertGreater(bench["open"]["favourite"]["margin"], 0)
            self.assertGreater(entry["identity"]["margin"], bench["open"]["favourite"]["margin"])
            # "Beta above one, clearly not zero. Alpha positive, not statistically significant."
            fit = factor["regression"]
            self.assertGreater(fit["beta"], 1)
            self.assertGreater(fit["t_beta"], 2)
            self.assertTrue(0 < fit["t_alpha"] < 2, fit["t_alpha"])
            # "Most of the profit is price improvement on the opening ask."
            self.assertGreater(factor["execution"], factor["selection"])
            self.assertGreater(factor["selection"], 0)
            # "Many small wins, a few large losses."
            self.assertGreater(entry["performance"]["hit_rate"], 0.8)
            self.assertLess(entry["performance"]["payoff_ratio"], 0.5)
            # "Independence is too optimistic", "the bootstrap is the anchor", "the shade sits above it".
            sig = entry["significance"]
            ladder = [sig["independent"]["p"], sig["bootstrap_p"], sig["estimate"]["p"], sig["double"]["p"], sig["bound"]["p"]]
            self.assertEqual(ladder, sorted(ladder))
            self.assertLess(sig["bound"]["p"], 0.25)
            self.assertGreater(sig["independent"]["p"], 0.05)          # never "significant" at the usual bar
            self.assertGreater(sig["night"]["shrinkage"], 0.85)
            # "A drawdown into June 2026", deeper than any single month shows.
            self.assertEqual(entry["performance"]["drawdown_trough"][:7], "2026-06")
            self.assertLess(entry["performance"]["max_drawdown"], entry["performance"]["worst_month"])


class DeckTextTests(unittest.TestCase):
    """Figures typed into the original chapters must equal the frozen tables."""

    def test_result_tables_in_the_deck_match_accounts_and_start_days(self):
        deck = (ROOT / "artifacts/opening-favourite/src/deck.ts").read_text()
        for row in frozen("accounts.csv"):
            net, pct = float(row["net"]), float(row["return_pct"])
            self.assertIn(f"+${net:.2f}", deck, row)
            self.assertIn(f"{pct:.2f}%", deck, row)
        chart = re.search(r"startChart = \[(.*?)\];", deck, re.S).group(1)
        values = [float(v) for v in re.findall(r"v: ([\d.]+)", chart)]
        normal = {int(r["days_before_vote"]): float(r["net"]) for r in frozen("start_days.csv")
                  if r["scenario"] == "normal"}
        self.assertEqual(values, [round(normal[d], 2) for d in (3, 2, 1, 0)])


if __name__ == "__main__":
    unittest.main()
