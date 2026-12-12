/**
 * These assertions are about the design system as drawn — the raw 520px artboard space that
 * `src/theme/tokens.ts` and `typography.ts` export. They deliberately do NOT run against a
 * scaled theme: on a phone a 16pt step becomes 12 and a 20pt step becomes 15, so a 4-pt grid is
 * off-grid by construction. Scaled-output laws live in scaledTheme.test.ts.
 */
import {
  colorsByScheme,
  durations,
  fontFamily,
  radii,
  scales,
  sizes,
  spacing,
  springs,
  stagger,
  timings,
  typography,
  type ColorScheme,
} from '@/theme';

const HEX_COLOR = /^#[0-9A-F]{6}(?:[0-9A-F]{2})?$/i;
const RGBA_COLOR =
  /^rgba\(\s*(?:\d|[1-9]\d|1\d\d|2[0-4]\d|25[0-5])\s*,\s*(?:\d|[1-9]\d|1\d\d|2[0-4]\d|25[0-5])\s*,\s*(?:\d|[1-9]\d|1\d\d|2[0-4]\d|25[0-5])\s*,\s*(?:0|1|0?\.\d+)\s*\)$/;

const schemes: ColorScheme[] = ['light', 'dark'];
const lightKeys = Object.keys(colorsByScheme.light).sort();
const darkKeys = Object.keys(colorsByScheme.dark).sort();

describe('colorsByScheme', () => {
  it('exposes exactly the two supported schemes', () => {
    expect(Object.keys(colorsByScheme).sort()).toEqual(['dark', 'light']);
  });

  it('defines every light colour key in the dark scheme', () => {
    const missingInDark = lightKeys.filter((key) => !(key in colorsByScheme.dark));
    expect(missingInDark).toEqual([]);
  });

  it('defines every dark colour key in the light scheme', () => {
    const missingInLight = darkKeys.filter((key) => !(key in colorsByScheme.light));
    expect(missingInLight).toEqual([]);
  });

  it('has identical key sets across schemes', () => {
    expect(darkKeys).toEqual(lightKeys);
    expect(lightKeys.length).toBeGreaterThan(0);
  });

  it.each(schemes)('uses only hex or rgba() values in the %s scheme', (scheme) => {
    const offenders = Object.entries(colorsByScheme[scheme]).filter(
      ([, value]) => !(HEX_COLOR.test(value) || RGBA_COLOR.test(value)),
    );
    expect(offenders).toEqual([]);
  });

  it.each(schemes)('keeps the %s scrim translucent', (scheme) => {
    expect(colorsByScheme[scheme].scrim).toMatch(RGBA_COLOR);
  });

  it('gives the two schemes different page surfaces', () => {
    expect(colorsByScheme.light.surfacePage).not.toBe(colorsByScheme.dark.surfacePage);
    expect(colorsByScheme.light.textPrimary).not.toBe(colorsByScheme.dark.textPrimary);
  });
});

/** WCAG relative luminance of a `#RRGGBB` colour. */
const luminance = (hex: string): number => {
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
};

const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

/**
 * Small text against the surfaces the app actually sets it on, held at WCAG AA (4.5:1). Each pair
 * failed once — toreview.md 38.3 measured them on the boards, 54 fixed them here — so the list is
 * the regression guard: a palette edit that slips one back under the line fails this.
 */
const TEXT_ON_SURFACE = [
  ['textSecondary', 'surfacePage'],
  ['textSecondary', 'surfaceSubtle'],
  ['textSecondary', 'surfaceUnread'],
  ['textTertiary', 'surfacePage'],
  ['textTertiary', 'surfaceCard'],
  ['textTertiary', 'surfaceUnread'],
  ['success', 'successSurface'],
  ['danger', 'dangerSurface'],
  ['warningStrong', 'warningSurface'],
] as const;

describe('text contrast', () => {
  it.each(schemes.flatMap((scheme) => TEXT_ON_SURFACE.map((pair) => [scheme, ...pair] as const)))(
    '%s: %s on %s reads at 4.5:1 or better',
    (scheme, text, surface) => {
      const colors = colorsByScheme[scheme];
      expect(contrast(colors[text], colors[surface])).toBeGreaterThanOrEqual(4.5);
    },
  );
});

describe('typography', () => {
  const families = Object.values(fontFamily) as string[];
  const roles = Object.entries(typography);

  it('registers four Plus Jakarta Sans weights plus the Inter wordmark face', () => {
    expect(families).toHaveLength(5);
    const jakarta = families.filter((family) => family !== fontFamily.brand);
    expect(jakarta).toHaveLength(4);
    for (const family of jakarta) expect(family).toMatch(/^PlusJakartaSans_\d{3}\w+$/);
    // Figma uses Inter Bold for the "NextKin" logotype and the two auth display roles.
    expect(fontFamily.brand).toBe('Inter_700Bold');
  });

  it('has at least one text role', () => {
    expect(roles.length).toBeGreaterThan(0);
  });

  /**
   * The wordmark, plus the two roles the onboarding board sets in Inter Bold itself (296:3036,
   * 296:3144). Everything else is Plus Jakarta Sans — including the roles standing in for the
   * board's DM Sans and Montserrat, which are deliberately not loaded (see toreview.md).
   */
  const interRoles = ['wordmark'];

  it.each(roles)('role "%s" uses a registered font family', (name, role) => {
    expect(typeof role.fontFamily).toBe('string');
    expect(role.fontFamily).toMatch(interRoles.includes(name) ? /^Inter_/ : /^PlusJakartaSans_/);
    expect(families).toContain(role.fontFamily);
  });

  it.each(roles)('role "%s" has a lineHeight no smaller than its fontSize', (_name, role) => {
    for (const anchor of [role.at520, role.at390]) {
      expect(anchor.fontSize).toBeGreaterThan(0);
      expect(anchor.lineHeight).toBeGreaterThanOrEqual(anchor.fontSize);
    }
  });

  it.each(roles)('role "%s" has a finite letterSpacing', (_name, role) => {
    expect(Number.isFinite(role.at520.letterSpacing)).toBe(true);
    expect(Number.isFinite(role.at390.letterSpacing)).toBe(true);
  });

  it.each(roles)('role "%s" is drawn no larger at 390 than at 520', (_name, role) => {
    // Mobile 2 is a scale-*down*. A role that grew outright would be a transcription slip —
    // the tab label is the one that comes closest, and it merely held still.
    expect(role.at390.fontSize).toBeLessThanOrEqual(role.at520.fontSize);
    expect(role.at390.lineHeight).toBeLessThanOrEqual(role.at520.lineHeight);
  });
});

describe('motion', () => {
  const springEntries = Object.entries(springs);
  const timingEntries = Object.entries(timings);

  it.each(springEntries)('spring "%s" has a dampingRatio in (0, 1]', (_name, config) => {
    expect(config.dampingRatio).toBeGreaterThan(0);
    expect(config.dampingRatio).toBeLessThanOrEqual(1);
  });

  it.each(springEntries)('spring "%s" has a positive duration', (_name, config) => {
    expect(config.duration).toBeGreaterThan(0);
  });

  it.each(timingEntries)('timing "%s" has a positive duration and an easing', (_name, config) => {
    expect(config.duration).toBeGreaterThan(0);
    expect(config.easing).toBeDefined();
  });

  it('keeps every named duration positive except "instant"', () => {
    const { instant, ...rest } = durations;
    expect(instant).toBe(0);
    for (const value of Object.values(rest)) expect(value).toBeGreaterThan(0);
  });

  it('matches the Figma sheet annotation (300ms in, 200ms out, 0.8 damping)', () => {
    expect(springs.sheetIn.duration).toBe(300);
    expect(springs.sheetIn.dampingRatio).toBe(0.8);
    expect(timings.sheetOut.duration).toBe(200);
    expect(timings.sheetOut.duration).toBeLessThan(springs.sheetIn.duration);
  });

  it('uses positive stagger delays with an integer item cap', () => {
    expect(stagger.row).toBeGreaterThan(0);
    expect(stagger.card).toBeGreaterThan(0);
    expect(Number.isInteger(stagger.maxItems)).toBe(true);
    expect(stagger.maxItems).toBeGreaterThan(0);
  });

  it('keeps press/exit scales strictly inside (0, 1), and the twinkle a growth above 1', () => {
    // `twinkle` is the one scale that grows on purpose: a sparkle's glint at its brightest.
    const { twinkle, ...shrinks } = scales;
    for (const value of Object.values(shrinks)) {
      expect(value).toBeGreaterThan(0);
      expect(value).toBeLessThan(1);
    }
    expect(twinkle).toBeGreaterThan(1);
  });
});

describe('layout tokens', () => {
  it('keeps the spacing scale on a 4-pt grid', () => {
    // The card paddings are set where they are seen, at 390 (UX audit Phase 3), so they are on
    // the grid there rather than in 520-space.
    const at390 = new Set(['cardPad', 'cardPadLg']);
    for (const [key, value] of Object.entries(spacing)) {
      expect((at390.has(key) ? value * 0.75 : value) % 4).toBeCloseTo(0, 9);
    }
    expect(spacing.gutter).toBe(24);
  });

  it('keeps numeric spacing steps strictly ascending', () => {
    const steps = Object.entries(spacing)
      .filter(([key]) => /^\d+$/.test(key))
      .map(([key, value]) => [Number(key), value] as const)
      .sort((a, b) => a[0] - b[0])
      .map(([, value]) => value);
    for (let i = 1; i < steps.length; i += 1) {
      expect(steps[i]).toBeGreaterThan(steps[i - 1] ?? Number.NEGATIVE_INFINITY);
    }
  });

  it('uses non-negative radii with "full" as the largest', () => {
    const values = Object.values(radii);
    for (const value of values) expect(value).toBeGreaterThanOrEqual(0);
    expect(radii.full).toBe(Math.max(...values));
  });
});

describe('sizes', () => {
  it('pins the Phase 9 field and sheet heights', () => {
    expect(sizes.textArea).toBe(140);
    expect(sizes.sheetMonthYearHeight).toBe(520);
    expect(sizes.sheetExportHeight).toBeCloseTo(339.5 / 0.75);
  });

  it('gives the multiline field the same box height as the search field', () => {
    // The TextField is the search field's box grown downwards, so the two share a height.
    expect(sizes.searchField).toBe(52);
    expect(sizes.buttonMd).toBe(52);
  });

  it('keeps every fixed sheet height at or under the filters sheet', () => {
    // The filters sheet is the tallest thing Sheet fills to; anything past it would clip.
    const sheetHeights = Object.entries(sizes).filter(([key]) => /^sheet.*Height$/.test(key));
    expect(sheetHeights.length).toBeGreaterThan(0);
    for (const [, value] of sheetHeights) {
      expect(value).toBeLessThanOrEqual(sizes.sheetFiltersHeight);
    }
  });

  it('holds the two scale-exempt keys at their fixed values', () => {
    expect(sizes.minHitTarget).toBe(44);
    expect(sizes.designWidth).toBe(520);
  });
});
