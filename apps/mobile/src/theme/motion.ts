import { Easing, type WithSpringConfig, type WithTimingConfig } from 'react-native-reanimated';

/**
 * Motion tokens — derived from the Figma annotation notes:
 *  "sheet springs in (damping ≈ 0.8, slight overshoot, ~300ms); the nav + rotates 45° to ✕ in sync;
 *   rows stagger in 50–100ms apart; light haptic on open. Scrim tap or ✕ dismisses (exit faster, ~200ms)."
 * Every animated component must use these instead of inline numbers.
 */
export const durations = {
  instant: 0,
  press: 120,
  fast: 180,
  sheetOut: 200,
  base: 220,
  snappy: 250,
  sheetIn: 300,
  accordion: 260,
  slow: 400,
  /** Cross-fade for images decoding in (expo-image transition). */
  imageFade: 150,
  /** One half-cycle of the skeleton pulse (kept for anything still breathing). */
  pulse: 900,
  /**
   * One pass of the skeleton shimmer's diagonal light band across the whole screen (§191, §196).
   * Slow on purpose: it should read as light moving over the page, not as activity.
   */
  shimmer: 1600,
  /** A skeleton waits this long before it shows: a quicker load never flashes one (§191). */
  skeletonDelay: 150,
  meter: 800,
  /**
   * One beat of a live progress feed (the generation ticker). A value that arrives every beat and
   * glides linearly for exactly that long moves continuously instead of in move-and-hold steps.
   */
  follow: 1200,
  /** A tick drawing itself in (SuccessMark's stroke). */
  draw: 420,
  /**
   * How long a finished step holds its success mark before the flow moves on (an upload landing
   * on its review). Long enough to read as "done", short enough not to be a wait.
   */
  successHold: 450,
  /**
   * After a tap opens a screen, further opens are ignored for this long (§196): about one push
   * transition, so a double tap never stacks the same screen twice.
   */
  navGuard: 450,
  /** A one-tap answer (Zero's intake) holds its tick this long before the next question. */
  advance: 280,
  /** The welcome screen's logo holds this long before onboarding (§186). */
  welcomeHold: 1600,
} as const;

/**
 * Staged progress for work with no percentage (reading a job, the web's DEFAULT_STAGE_AT): when
 * each stage starts, and how long the fill creeps toward its ceiling after the first stage.
 */
export const stages = {
  at: [0, 1500, 5000],
  creep: 8000,
} as const;

/**
 * Periods of the ambient loops that say "this is working" (one full cycle each). They run only
 * while the work does, and never under Reduce Motion.
 */
export const loops = {
  /** Run art rising and settling, like something breathing. */
  float: 2800,
  /** One pass of the analysis scan down the page. */
  scan: 1600,
  /** One sparkle's glint, in and out. */
  twinkle: 1400,
  /** One pass of the light across a live bar, or across an AI placeholder. */
  sheen: 1600,
  /** The assistant's typing dots, one wave. */
  dots: 900,
  /** The writing highlight crossing one line of the page. */
  writeLine: 700,
} as const;

/** A one-shot nudge for an error: how far it travels and how many times it swings. */
export const shake = {
  distance: 6,
  swings: 3,
} as const;

export const easings = {
  standard: Easing.bezier(0.2, 0, 0, 1),
  decelerate: Easing.out(Easing.cubic),
  accelerate: Easing.in(Easing.cubic),
  linear: Easing.linear,
} as const;

export const springs = {
  /** Sheet entry: slight overshoot, ~300ms. */
  sheetIn: { duration: durations.sheetIn, dampingRatio: 0.8 } satisfies WithSpringConfig,
  /** Critically damped, quick — segmented pill, toggle thumbs. */
  snappy: { duration: durations.snappy, dampingRatio: 1 } satisfies WithSpringConfig,
  /** A dialog's card arriving (§196): the sheet's timing, critically damped — no overshoot. */
  dialogIn: { duration: durations.sheetIn, dampingRatio: 1 } satisfies WithSpringConfig,
  /** Gentle settle for layout transitions and chips. */
  gentle: { duration: 350, dampingRatio: 0.9 } satisfies WithSpringConfig,
  /**
   * Bouncy micro-interactions. Nothing in the app uses it since §196, which settled the bookmark,
   * step and success pops on `gentle`; kept for the dev gallery's demos.
   */
  bouncy: { duration: 320, dampingRatio: 0.6 } satisfies WithSpringConfig,
  /**
   * The bottom bar's liquid move (§194): the pill's leading end, its trailing end a beat later,
   * and the tabs and icons between them. None overshoots.
   */
  barLead: { duration: 340, dampingRatio: 0.92 } satisfies WithSpringConfig,
  barTrail: { duration: 560, dampingRatio: 0.95 } satisfies WithSpringConfig,
  barSlide: { duration: 440, dampingRatio: 0.92 } satisfies WithSpringConfig,
} as const;

export const timings = {
  press: { duration: durations.press, easing: easings.standard } satisfies WithTimingConfig,
  fast: { duration: durations.fast, easing: easings.standard } satisfies WithTimingConfig,
  sheetOut: { duration: durations.sheetOut, easing: easings.decelerate } satisfies WithTimingConfig,
  base: { duration: durations.base, easing: easings.standard } satisfies WithTimingConfig,
  accordion: { duration: durations.accordion, easing: easings.standard } satisfies WithTimingConfig,
  meter: { duration: durations.meter, easing: easings.decelerate } satisfies WithTimingConfig,
  tabSwitch: { duration: durations.fast, easing: easings.standard } satisfies WithTimingConfig,
  /** Live progress: linear over one feed beat, so consecutive updates join into one glide. */
  follow: { duration: durations.follow, easing: easings.linear } satisfies WithTimingConfig,
} as const;

export const stagger = {
  /** Delay between consecutive rows entering (sheet rows, criteria rows). */
  row: 60,
  /** Delay between cards in a grid/list first paint. */
  card: 40,
  /** Max number of items that get a staggered entrance; the rest appear immediately. */
  maxItems: 8,
} as const;

export const scales = {
  pressed: 0.97,
  pressedSubtle: 0.985,
  exit: 0.9,
  /** Where a dialog's card grows from and shrinks back to (§196): close to full size, calm. */
  dialogFrom: 0.96,
  fabPressed: 0.92,
  /** Where a bookmark's fill pops from when a job is saved. */
  popFrom: 0.7,
  /** A sparkle's glint at its brightest. */
  twinkle: 1.25,
  /** Where an empty or error state's art settles from as it arrives. */
  settleFrom: 0.94,
} as const;

export const sheet = {
  fabRotationOpenDeg: 45,
  swipeDismissVelocity: 800,
  swipeDismissFraction: 0.35,
  /**
   * Sheet surface drawn below the screen edge. The open spring overshoots (damping 0.8 lifts a
   * 600pt sheet ~9pt); without this skirt the lift shows a strip of scrim under the sheet.
   */
  overshootBleed: 48,
} as const;

/**
 * The skeleton shimmer's band (§196): one diagonal stripe of light in screen space, so every
 * block on the page lights up as part of one surface, like the light across a sheet of glass.
 */
export const shimmer = {
  /** The band's width as a share of the screen's width. Wide, so the falloff stays soft. */
  bandShare: 0.6,
  /** How far the band leans from upright, in degrees. */
  tiltDeg: 20,
  /** The band's brightest point, as an opacity of `skeletonHighlight`. */
  peak: 0.75,
} as const;

export const motion = {
  durations,
  easings,
  springs,
  timings,
  stagger,
  scales,
  sheet,
  loops,
  shake,
  shimmer,
  stages,
} as const;
