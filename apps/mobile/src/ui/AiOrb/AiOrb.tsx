import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { useSharedValue } from 'react-native-reanimated';

import {
  Canvas,
  PaintStyle,
  Picture,
  Skia,
  type SkPaint,
  type SkPicture,
} from '@shopify/react-native-skia';
import { MODE_FRAMES, resolvePreset, type OrbFrame, type OrbState } from 'thinking-orbs/engine';

import { useReducedMotion } from '@/lib';
import { useTheme } from '@/theme';
import { useScreenVisible } from '@/ui/motion/useScreenVisible';

/** What the AI is doing; the same names and table as the web's `AiOrb` (toreview §132.9). */
export type AiOrbState = 'working' | 'writing' | 'searching' | 'connecting' | 'shaping' | 'resting';

const ORB: Record<AiOrbState, OrbState> = {
  working: 'working',
  writing: 'composing',
  searching: 'searching',
  connecting: 'connecting',
  shaping: 'shaping',
  resting: 'breathing',
};

/** The library tunes 20/32/64; like the web's `xl`, a large orb is the 64 design drawn bigger. */
const DESIGN = 64;
/** The moment the web holds under reduced motion (`SharpOrb` draws 0.6s). */
const STILL_SECONDS = 0.6;

type Rgb = { r: number; g: number; b: number };

function hexToRgb(hex: string): Rgb {
  const raw = hex.replace('#', '');
  const full = raw.length === 3 ? raw.replace(/./g, (c) => c + c) : raw.slice(0, 6);
  const n = parseInt(full, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/**
 * The engine's own tinted ink (`inkColor` in thinking-orbs' `paint`, light theme), as the float
 * colour Skia takes: `white` 0 is the tint itself, 1 is paper.
 */
function setInk(paint: SkPaint, tint: Rgb, white: number, alpha: number) {
  const w = Math.min(1, Math.max(0, white));
  const ramp = (c: number) => Math.round(c + (255 - c) * w) / 255;
  paint.setColor(Float32Array.of(ramp(tint.r), ramp(tint.g), ramp(tint.b), alpha));
}

/**
 * One frame as a Skia picture: the web's `paintFrame` line for line (lines first so the nodes sit
 * on top, then the dots in the frame's z order), scaled from the 64 design to `px`.
 */
function recordFrame(frame: OrbFrame, px: number, tint: Rgb, fill: SkPaint, stroke: SkPaint) {
  const recorder = Skia.PictureRecorder();
  const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, px, px));
  const scale = px / DESIGN;
  canvas.scale(scale, scale);
  for (const l of frame.lines) {
    setInk(stroke, tint, l.white, l.a ?? 1);
    stroke.setStrokeWidth(l.w);
    canvas.drawLine(l.x1, l.y1, l.x2, l.y2, stroke);
  }
  for (const d of frame.dots) {
    setInk(fill, tint, d.white, d.a ?? 1);
    canvas.drawCircle(d.x, d.y, d.r, fill);
  }
  return recorder.finishRecordingAsPicture();
}

export type AiOrbProps = {
  state?: AiOrbState;
  /** The box's side in points. */
  size: number;
  /** An accessible name when nothing beside the orb says what it shows. */
  label?: string;
  style?: StyleProp<ViewStyle>;
};

/**
 * The AI at work as an orb of dots: the web's run-screen orb (§132.9, §232) on the phone (owner
 * 2026-12-11, toreview §281). thinking-orbs' own engine computes each frame with the same preset
 * and the same paint, and Skia draws it in the brand ink. The engine is plain JS, not worklets, so the
 * frames are computed on the JS thread and handed to the canvas as a picture. It rests while its
 * screen is hidden or the app is in the background, and holds a still frame under reduced motion.
 * Decorative by default: the text beside it says what is happening.
 */
export function AiOrb({ state = 'working', size, label, style }: AiOrbProps) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const visible = useScreenVisible();
  const tint = useMemo(() => hexToRgb(theme.colors.brand), [theme.colors.brand]);
  const paints = useMemo(() => {
    const fill = Skia.Paint();
    fill.setAntiAlias(true);
    const stroke = Skia.Paint();
    stroke.setAntiAlias(true);
    stroke.setStyle(PaintStyle.Stroke);
    return { fill, stroke };
  }, []);
  const preset = useMemo(() => resolvePreset(ORB[state], DESIGN), [state]);
  const frameFor = useCallback(
    (seconds: number): SkPicture =>
      recordFrame(
        MODE_FRAMES[preset.mode](DESIGN, seconds, preset.opts),
        size,
        tint,
        paints.fill,
        paints.stroke,
      ),
    [preset, size, tint, paints],
  );
  // The first frame is drawn once, so the canvas is never empty on its first paint.
  const [first] = useState(() => frameFor(STILL_SECONDS));
  const picture = useSharedValue<SkPicture>(first);

  useEffect(() => {
    if (reduced) {
      picture.value = frameFor(STILL_SECONDS);
      return undefined;
    }
    // The web's clock (`performance.now() * speed`), so the orb is mid-motion, never restarting,
    // when it comes back into view.
    const tick = () => {
      picture.value = frameFor((performance.now() / 1000) * preset.speed);
    };
    tick();
    if (!visible) return undefined;
    let frame = 0;
    const loop = () => {
      tick();
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [frameFor, preset.speed, reduced, visible, picture]);

  return (
    <View
      {...(label
        ? { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel: label }
        : {
            accessible: false,
            accessibilityElementsHidden: true,
            importantForAccessibility: 'no-hide-descendants' as const,
          })}
      style={[{ width: size, height: size }, style]}
    >
      <Canvas style={{ width: size, height: size }}>
        <Picture picture={picture} />
      </Canvas>
    </View>
  );
}
