import type { TextStyle } from 'react-native';

/** Font family names as registered by @expo-google-fonts/plus-jakarta-sans. */
export const fontFamily = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semiBold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  /** Brand wordmark only (Figma uses Inter Bold for the "NextKin" logotype). */
  brand: 'Inter_700Bold',
} as const;

export type FontWeightKey = keyof typeof fontFamily;

export type TypeRole = Pick<TextStyle, 'fontFamily' | 'fontSize' | 'lineHeight' | 'letterSpacing'>;

/**
 * The Figma file draws every screen twice: the "Mobile App" page at 520 and the "Mobile 2" page
 * at 390. Measured node by node, the second is the first at exactly this factor — every box,
 * gap, radius, border, shadow offset, *leading* and *tracking*. Font size is the single
 * exception, which is what `role()` below exists to record.
 */
export const BOARD_RATIO = 390 / 520; // 0.75

/** A role's measurements on one artboard. */
export type TypeAnchor = { fontSize: number; lineHeight: number; letterSpacing: number };

/** The same role as drawn on each of the two artboards. */
export type TypeAnchors = {
  fontFamily: string;
  at520: TypeAnchor;
  at390: TypeAnchor;
  /**
   * This role is sized to fit a fixed-width cell rather than to be read at a chosen size, so
   * it tracks that cell all the way down instead of holding at the narrow board. See
   * `typographyFor`, and the Home tile rows at the bottom of this file.
   */
  cellBound?: true;
  /** Set when `at390` is the drawn measurement and `at520` is derived. See `boardRole`. */
  drawnAt390?: true;
  /**
   * Set when neither anchor was drawn: the role comes from a board at some third width and both
   * anchors are projected from it, so the pair sits on the flat geometry line. See `authRole`.
   */
  singleBoard?: true;
};

/** As drawn on one artboard: [fontSize, lineHeight, letterSpacing?]. */
type Drawn = readonly [fontSize: number, lineHeight: number, letterSpacing?: number];

/**
 * One text role, measured on both artboards.
 *
 * The design team scaled the layout down by `BOARD_RATIO` and deliberately did *not* scale type
 * with it: the larger the role the closer it stayed to 0.75, the smaller the role the closer to
 * 1.0, and the tab label did not move at all. That bend is what keeps text legible at phone
 * width, and no single factor can express it — hence two anchors per role rather than one
 * number and a multiplier.
 *
 * `at390` is normally just the font size. Leading and tracking *did* scale by `BOARD_RATIO`, so
 * they are derived rather than retyped — one less digit to get wrong. The handful of Home tiles
 * that pin their leading pass the full triple instead.
 */
const role = (family: FontWeightKey, at520: Drawn, at390: number | Drawn): TypeAnchors => {
  const [fontSize, lineHeight, letterSpacing = 0] = at520;
  const drawn390: Drawn =
    typeof at390 === 'number'
      ? [at390, lineHeight * BOARD_RATIO, letterSpacing * BOARD_RATIO]
      : at390;
  const [fontSize390, lineHeight390, letterSpacing390 = letterSpacing * BOARD_RATIO] = drawn390;

  return {
    fontFamily: fontFamily[family],
    at520: { fontSize, lineHeight, letterSpacing },
    at390: { fontSize: fontSize390, lineHeight: lineHeight390, letterSpacing: letterSpacing390 },
  };
};

/**
 * A role whose size is decided by the box around it, not by how big it wants to be.
 *
 * The rule the rest of the ramp follows — hold at the 390 board below that width, so text stays
 * readable on a narrow phone — is exactly wrong for text living inside a fixed-height or
 * fixed-width box, because those boxes are artboard lengths and keep scaling under 390. Text that
 * stopped shrinking while its box did not would end up taller or wider than the thing drawn
 * around it: a count badge whose digit spills past its circle, a ring caption that meets its own
 * stroke, a tile label that wraps where it should not.
 *
 * So these carry their box down with them: the same slack at every width, and never a fit that
 * only held at 390. `__tests__/theme/typeRamp.test.ts` holds the arithmetic for each one.
 */
const cellRole = (family: FontWeightKey, at520: Drawn, at390: Drawn): TypeAnchors => ({
  ...role(family, at520, at390),
  cellBound: true,
});

/**
 * A role measured on Home Screen 210:262, which is drawn at 390 rather than projected down to it.
 *
 * Every other board in this file was authored at 520 and scaled by `BOARD_RATIO`, so `at520` is
 * the measurement and `at390` the design team's answer to it. The new Home board inverts that:
 * the 390 numbers are the drawn ones, and no 520 counterpart exists to measure. Deriving `at520`
 * as `at390 / BOARD_RATIO` puts the pair exactly on the geometry line, which is both the honest
 * reading — the same design, unprojected — and the reason these roles need no leading exemption.
 *
 * Their sizes are noticeably larger than the Mobile 2 roles they replace, because the board is:
 * 210:262 re-typed Home at 20pt headings and 17pt card titles where 115:2 had 14.5 and 15.
 */
const boardRole = (family: FontWeightKey, at390: Drawn): TypeAnchors => {
  const [fontSize, lineHeight, letterSpacing = 0] = at390;
  const up = (value: number): number => value / BOARD_RATIO;
  return {
    ...role(family, [up(fontSize), up(lineHeight), up(letterSpacing)], at390),
    drawnAt390: true,
  };
};

/** `boardRole`, for text the box decides the size of. See `cellRole`. */
const boardCellRole = (family: FontWeightKey, at390: Drawn): TypeAnchors => ({
  ...boardRole(family, at390),
  cellBound: true,
});

/**
 * Text roles (Plus Jakarta Sans), measured at 390 like the newer Mobile 2 boards.
 *
 * Every reading surface uses the ramp at the top: one size per job, weights as emphasis
 * (UX audit Phase 2, T1; toreview.md §277). The roles under it are not reading text — numerals,
 * monograms and labels that live inside a fixed box (a ring, a tile, a badge, the nav pill) —
 * and the miniature resume page. A new role needs a reason of that kind.
 */
export const typography = {
  // ---------------------------------------------------------------------------------------
  // The ramp. Titles: largeTitle (first-run heroes) → title1 (page titles) → title2 (Home
  // sections, sheet heroes) → title3 (sheet, card and section titles). Reading: bodyLg (15,
  // long-form and list rows) → callout (14, body and controls) → footnote (13, meta) → micro
  // (12, the smallest free-standing text). eyebrow is the one uppercase group label.
  // ---------------------------------------------------------------------------------------
  largeTitle: boardRole('bold', [30, 36, -0.6]),
  title1: boardRole('bold', [24, 30, -0.4]),
  title2: boardRole('bold', [20, 26, -0.2]),
  title3: boardRole('semiBold', [17, 22, -0.1]),
  bodyLg: boardRole('regular', [15, 22]),
  bodyLgMedium: boardRole('medium', [15, 22]),
  bodyLgStrong: boardRole('semiBold', [15, 22]),
  buttonLabel: boardRole('semiBold', [16, 20]),
  callout: boardRole('regular', [14, 20]),
  calloutMedium: boardRole('medium', [14, 20]),
  calloutStrong: boardRole('semiBold', [14, 20]),
  footnote: boardRole('medium', [13, 18]),
  footnoteRegular: boardRole('regular', [13, 18]),
  footnoteStrong: boardRole('semiBold', [13, 18]),
  micro: boardRole('medium', [12, 16]),
  microStrong: boardRole('semiBold', [12, 16]),
  eyebrow: boardRole('semiBold', [12, 16, 0.6]),
  numberLg: boardRole('bold', [28, 32, -0.5]),

  // ---------------------------------------------------------------------------------------
  // Numerals and marks.
  // ---------------------------------------------------------------------------------------
  /** "NextKin" logotype — Figma 1:28 / 115:28. */
  wordmark: boardRole('brand', [38.038, 46.189]), // 210:270
  scoreHero: role('bold', [42, 48], 31.5), // score-panel ring value (1:2116 / 95:2317)
  scoreSm: role('bold', [13, 20], 11.5), // mini ATS badge value (Figma 1:1418)
  statLg: role('bold', [22, 28, -0.3], 17.5),
  statRegular: role('regular', [20, 30], 16.5), // ATS ring value on Resumes (Home uses homeRingValue)
  stat: role('bold', [18, 24, -0.2], 15),
  /** The score inside the Home ATS ring. `statRegular` is 16.5 and overruns the stroke. */
  homeRingValue: boardRole('bold', [20, 24]), // 210:434
  homeMatchValue: boardRole('bold', [13, 16]), // "98%" in the Home match badge (210:369)
  logoInitial: role('bold', [18, 22], 15),
  companyInitial: boardRole('bold', [29, 34]), // the company page's 68 mark (JOBS 09 580:1657)
  // The profile editors' company/school letter tiles (PROFILE 04 573:43, PROFILE 05 573:154).
  entryInitial: boardRole('bold', [17, 20]),
  entryInitialLg: boardRole('bold', [20, 24]),
  tileCode: boardRole('bold', [12.5, 16]), // "EN" on the language sheet's tiles (577:1850)
  notifInitial: boardRole('bold', [19, 22.8]), // 619:54 — the letter in a company tile
  notifStackInitial: boardCellRole('bold', [12, 14.4]), // 619:24 — 26pt digest tiles
  notifStackMore: boardCellRole('semiBold', [11, 14]), // 619:32 — "+2"

  // ---------------------------------------------------------------------------------------
  // Labels inside a fixed box.
  // ---------------------------------------------------------------------------------------
  /**
   * "ATS Score" inside the Home progress ring (1:173 / 115:173). Box-bound, and sized to clear
   * the stroke rather than to match the board: 8pt is 38.4dp wide inside a 60dp ring, leaving
   * ~10.8dp a side against a 3dp stroke.
   */
  ringCaption: cellRole('semiBold', [10.5, 14], [8, 10.5]),
  scoreRingLabel: boardRole('bold', [10.5, 13, 0.45]), // "ATS SCORE" in the score ring (95:2318)
  badge: role('bold', [10, 14, 0.2], 9.5), // "AI" badge (Figma 1:1264 / 95:2246)
  /**
   * Filter count badge (1:274) and the profile completeness badge. Box-bound: both sit in a
   * bordered circle whose size is an artboard length. The board's 22pt line is Figma centring
   * one glyph; React Native centres with flexbox, so the leading can just be leading.
   */
  badgeCount: cellRole('bold', [11, 16], [10.5, 12]),
  /**
   * Bottom-nav label, as the bar draws it (Figma 429:7586): 7.256 / 10.883 on a 299 pill, times
   * NAV_BOOST (1.1) like the rest of the bar — 7.98 / 11.97 at 390. Box-bound: it lives in a tab
   * slot inside the pill, so it tracks the pill all the way down.
   */
  tabLabel: cellRole('semiBold', [7.98 / 0.75, 11.97 / 0.75], [7.98, 11.97]),
  /**
   * The ramp's own sizes (callout medium, title3, footnote regular, micro), box-bound for the
   * four Home lines that sit in a residual `flex: 1` column between artboard-length siblings.
   * Those columns keep shrinking below 390 while a plain `boardRole` holds flat, so "UX Designer
   * Resume" overran its column by 23.51dp at 320. Box-bound, they track their columns down.
   */
  homeCardRole: boardCellRole('medium', [14, 20]), // 210:373
  homeResumeTitle: boardCellRole('semiBold', [17, 22]), // 210:427
  homeResumeMeta: boardCellRole('regular', [13, 18]), // 210:429
  homeCheckLabel: boardCellRole('medium', [12, 16]), // 210:445
  /**
   * Quick Start, four across, wrapping to two lines so only the longest word ("Resume") has to
   * fit: 3.0dp/pt against a 66.6dp cell even on a 320dp screen, so 14 holds flat on every phone.
   */
  tileLabel: boardRole('semiBold', [14, 14]), // 210:305 — leading is set to the size on the board
  /**
   * Shortcut grid, five across: the cell is 64.5dp and the longest words are "Interview" and
   * "Assistant" at 4.5dp/pt, so the type tracks the cell. __tests__/theme/typeRamp.test.ts
   * holds that budget.
   */
  shortcutLabel: boardCellRole('semiBold', [11, 14]), // 210:341

  // ---------------------------------------------------------------------------------------
  // The miniature resume page (generation and Zero previews): a page drawn at thumbnail
  // scale, so its type is the page's, not the app's.
  // ---------------------------------------------------------------------------------------
  microOverline: role('bold', [10, 14, 0.6], 9.5),
  tiny: role('regular', [10, 15], 9.5),

  // The brand splash, brought back by the owner on 2026-11-08 (§181): its lock-up is display type
  // the reading ramp has no place for, so these three stay its own.
  welcomeWordmark: boardRole('bold', [62, 62, -2.7]),
  welcomeEyebrow: boardRole('medium', [11.5, 20.7, 4.4]),
  welcomeTagline: boardRole('medium', [11.5, 20.7, 3.5]),
} as const satisfies Record<string, TypeAnchors>;

export type TypographyRole = keyof typeof typography;
