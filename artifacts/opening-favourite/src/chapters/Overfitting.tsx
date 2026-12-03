import type { Slide } from '@/deck';
import { Copy, Plate, Lead, Foot, Takeaway } from '@/components/Layout';

export function Overfitting({ ch }: { ch: Slide }) {
  return (
    <>
      <Copy ch={ch}>
        <Lead>A simple rule gives us fewer ways to fit the past.</Lead>
        <p className="body" style={{ marginTop: '.9rem' }}>
          More complex quoting rules that decide what price to pay, or strategies that selectively pick
          which races to enter, add choices that can fit historical noise and fail on new data.
        </p>
        <p className="body" style={{ marginTop: '.9rem' }}>
          Our strategy instead applies the same simple buying rule across the fixed roster,
          many voting dates and different types of elections. It does not tune a separate rule for each race.
        </p>
        <Takeaway>Fewer knobs to tune. Broader coverage. Less room to cherry-pick.</Takeaway>
        <Foot>
          Less prone to overfitting is not immune to it. The roster and parameters were chosen in hindsight;
          only a held-out or forward test can show whether the edge survives on new data.
        </Foot>
      </Copy>
      <Plate ch={ch}>
        <div className="figure" data-testid="overfitting-reasons">
          <h2 className="figure-title">One rule, repeated across the sample</h2>
          <ol className="steps" style={{ marginTop: '1.8rem' }}>
            <li><span><b>Simple decisions.</b> Buy the opening favourite, use fixed order sizes and position caps, and hold to settlement.</span></li>
            <li><span><b>Many voting dates.</b> Apply the same rule across 2024–2026, rather than present one chosen election night.</span></li>
            <li><span><b>Different election types.</b> Presidential, congressional, state and local races; primaries, runoffs and ballot measures.</span></li>
          </ol>
          <p className="takeaway">More ways to tune a strategy mean more ways to mistake luck for an edge.</p>
        </div>
      </Plate>
    </>
  );
}
