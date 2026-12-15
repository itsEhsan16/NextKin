import { clampHigh, clampLow, dragTo, fractionOf, pxToValue, quantise } from '@/ui/RangeSlider';

/** The salary slider's real scale: ₹0–₹80L in ₹1L notches, thumbs kept ₹5L apart. */
const MIN = 0;
const MAX = 8_000_000;
const STEP = 100_000;
const GAP = 500_000;

describe('rangeMath (JOBS 04 salary slider)', () => {
  describe('quantise', () => {
    it('snaps to the nearest notch', () => {
      expect(quantise(2_040_000, MIN, MAX, STEP)).toBe(2_000_000);
      expect(quantise(2_060_000, MIN, MAX, STEP)).toBe(2_100_000);
    });

    it('clamps outside the scale', () => {
      expect(quantise(-500_000, MIN, MAX, STEP)).toBe(MIN);
      expect(quantise(99_000_000, MIN, MAX, STEP)).toBe(MAX);
    });

    it('degrades to a plain clamp when the step is meaningless', () => {
      expect(quantise(1_234_567, MIN, MAX, 0)).toBe(1_234_567);
    });
  });

  describe('fractionOf', () => {
    it('maps a value onto 0–1 across the scale', () => {
      expect(fractionOf(MIN, MIN, MAX)).toBe(0);
      expect(fractionOf(MAX, MIN, MAX)).toBe(1);
      expect(fractionOf(2_000_000, MIN, MAX)).toBeCloseTo(0.25);
    });

    it('returns 0 for a degenerate scale rather than dividing by zero', () => {
      expect(fractionOf(5, 10, 10)).toBe(0);
    });
  });

  describe('pxToValue', () => {
    it('converts a thumb offset back to a stepped value', () => {
      expect(pxToValue(0, MIN, MAX, 400, STEP)).toBe(MIN);
      expect(pxToValue(400, MIN, MAX, 400, STEP)).toBe(MAX);
      expect(pxToValue(200, MIN, MAX, 400, STEP)).toBe(4_000_000);
    });

    it('survives the first render, before the track has been measured', () => {
      expect(pxToValue(120, MIN, MAX, 0, STEP)).toBe(MIN);
    });
  });

  describe('thumb collision', () => {
    it('stops the low thumb a minimum gap below the high one, never swapping', () => {
      expect(clampLow(7_000_000, MIN, 4_500_000, GAP)).toBe(4_000_000);
      expect(clampLow(1_000_000, MIN, 4_500_000, GAP)).toBe(1_000_000);
    });

    it('stops the high thumb a minimum gap above the low one', () => {
      expect(clampHigh(1_000_000, 2_000_000, MAX, GAP)).toBe(2_500_000);
      expect(clampHigh(6_000_000, 2_000_000, MAX, GAP)).toBe(6_000_000);
    });

    it('clamps to the scale ends before honouring the gap', () => {
      expect(clampLow(-1, MIN, 200_000, GAP)).toBe(MIN);
      expect(clampHigh(99_000_000, 2_000_000, MAX, GAP)).toBe(MAX);
    });
  });
});

describe('dragTo (owner, 2026-12-16: the thumb ran to the end of the track)', () => {
  // $0–$300k in $5k steps over 300px of travel: one step is 5px.
  const drag = (start: number, dx: number) => dragTo(start, dx, 0, 300_000, 300, 5_000);

  it("moves from where the finger came down, by the finger's travel", () => {
    expect(drag(60_000, 0)).toBe(60_000);
    expect(drag(60_000, 5)).toBe(65_000);
    expect(drag(60_000, -10)).toBe(50_000);
  });

  it('gives the same value for the same finger position on every frame', () => {
    // The old update added the whole travel to the live value, so frame after frame at a still
    // finger kept moving the thumb. From the start value it stays put.
    const frames = [10, 10, 10, 10].map((dx) => drag(60_000, dx));
    expect(new Set(frames)).toEqual(new Set([70_000]));
  });

  it('steps one $5k at a time as the finger moves', () => {
    expect([0, 3, 5, 8, 10, 15].map((dx) => drag(100_000, dx))).toEqual([
      100_000, 105_000, 105_000, 110_000, 110_000, 115_000,
    ]);
  });

  it('stops at the ends', () => {
    expect(drag(290_000, 500)).toBe(300_000);
    expect(drag(10_000, -500)).toBe(0);
  });
});
