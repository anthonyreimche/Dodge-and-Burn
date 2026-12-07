// The stage on the real renderer. Run via `npm run test:gpu` (run.cjs copies
// this file into a SafeLight checkout and runs it under its headless
// Chromium + SwiftShader rig). What the CPU suite cannot check:
//  • core's stage contract takes the stage without a warning, and every
//    program builds with core's paint texture;
//  • an unpainted photo renders bit for bit as without the stage, dormant in
//    the live view and gated in an export;
//  • through core's paint bake (8-bit colour and coverage, both layers in one
//    texture) and float32 shading, a dodge or burn in each Range lands on the
//    CPU model (model.ts), highlights past white and channels below black
//    included;
//  • overlapping strokes of different Ranges keep each its own range, and an
//    equal dodge and burn cancel;
//  • only painted pixels change;
//  • a render at half the size (a thumbnail, a smaller export) makes the same
//    change;
//  • a stroke growing runs no pass and builds no program.
//
// Frames are read at "scene", linear: `lin` as the scene-linear stages leave
// it, with the open probe and no other stage, sign and headroom intact.

import { describe, expect, it } from "vitest";
import type { Dab } from "@dnb/brush";
import { dodgeBurn, strokeColour, type Range, type Rgb, type Rgba } from "@dnb/model";
import { EXT_ID, PARAM } from "@dnb/params";
import { layersPatch, type Layers } from "@dnb/persistence";
import { buildStage } from "@dnb/stage";
import { CURRENT_PROCESS_VERSION } from "@/catalog/types";
import { checkStageContract } from "@/extensions/stage-validation";
import type { WebGLRenderer } from "@/rendering/webgl/renderer";
import {
  OPEN_PROBE,
  type FloatImage,
  type Frame,
  floatImage,
  glHarness,
  identityParams,
  rendererBuildError,
  trackGlObjects,
  withRenderer,
} from "@/rendering/webgl/webgl.test-support";

const STAGE = buildStage();
const LINEAR = { encoding: "linear" } as const;

const W = 256;
const H = 64;

const decode = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/** Tones from near black to past white across, a tint per band of rows, and
 *  every 16th column with a channel below black. */
const SOURCE = floatImage(W, H, (x, y) => {
  const tone = decode(0.02 + (1.1 * x) / (W - 1));
  const tint: Rgb = y < H / 3 ? [1, 1, 1] : y < (2 * H) / 3 ? [1.2, 0.9, 0.7] : [0.6, 0.9, 1.3];
  const rgb = tint.map((t) => t * tone) as Rgb;
  if (x % 16 === 0) rgb[2] = -0.02;
  return rgb;
});

const NONE: Rgba = [0, 0, 0, 0];

const dab = (x: number, radius: number, color: Rgb, over: Partial<Dab> = {}): Dab => ({
  x,
  y: 0.5,
  radius,
  erase: false,
  feather: 0,
  opacity: 1,
  flow: 1,
  strokeStart: true,
  color: [...color],
  ...over,
});

/** Covers the whole frame. */
const everywhere = (color: Rgb, over: Partial<Dab> = {}): Dab => dab(0.5, 3, color, over);

const bag = (layers: Partial<Layers>): Record<string, unknown> => layersPatch({ dodge: [], burn: [], ...layers });

function read(renderer: WebGLRenderer): Frame {
  const f = renderer.readFloatFrame("scene", Infinity, LINEAR);
  if (!f) throw new Error("readFloatFrame returned null");
  return f;
}

function frame(b: Record<string, unknown> | null, { source = SOURCE, live = false, maxEdge }: { source?: FloatImage; live?: boolean; maxEdge?: number } = {}): Frame {
  return withRenderer({ stages: b ? [STAGE] : [], pipeline: OPEN_PROBE, skipDormantStages: live }, (renderer) => {
    renderer.setImage(source, maxEdge);
    renderer.setParams(identityParams({ processVersion: CURRENT_PROCESS_VERSION }));
    if (b) renderer.setContributedParams(b);
    return read(renderer);
  });
}

/** Texels that differ between two frames, and by how much at most. */
function difference(a: Frame, b: Frame): { count: number; worst: number } {
  let count = 0;
  let worst = 0;
  for (let i = 0; i < a.data.length; i++) {
    const d = Math.abs(a.data[i] - b.data[i]);
    if (d > 0 || Number.isNaN(d)) count++;
    worst = Math.max(worst, Number.isNaN(d) ? Infinity : d);
  }
  return { count, worst };
}

const pixel = (f: Frame, i: number): Rgb => [f.data[i * 4], f.data[i * 4 + 1], f.data[i * 4 + 2]];

/** Worst |GPU − model| relative to the value (absolute below 1e-3), and the
 *  largest change the model makes, in stops. */
function versusModel(base: Frame, out: Frame, dodge: Rgba, burn: Rgba): { worst: number; moved: number } {
  let worst = 0;
  let moved = 0;
  let where = "";
  for (let i = 0; i < W * H; i++) {
    const want = dodgeBurn(pixel(base, i), dodge, burn);
    const got = pixel(out, i);
    for (let ch = 0; ch < 3; ch++) {
      const e = Math.abs(got[ch] - want[ch]) / Math.max(1e-3, Math.abs(want[ch]));
      if (e > worst) where = `x ${i % W} y ${Math.floor(i / W)} ch ${ch}: in ${base.data[i * 4 + ch]} gpu ${got[ch]} model ${want[ch]}`;
      worst = Math.max(worst, Number.isFinite(e) ? e : Infinity);
      const b = base.data[i * 4 + ch];
      if (Math.abs(b) > 1e-3) moved = Math.max(moved, Math.abs(Math.log2(want[ch] / b)));
    }
  }
  console.log(`[dnb-gpu] worst at ${where}`);
  return { worst, moved };
}

const full = (c: Rgb, a = 1): Rgba => [c[0], c[1], c[2], a];

describe("Dodge & Burn on the GPU", () => {
  it("passes core's stage contract without a warning", () => {
    expect(checkStageContract(STAGE, EXT_ID)).toMatchObject({ error: null, warnings: [] });
  });

  it("builds every program", () => {
    const error = rendererBuildError({ stages: [STAGE] });
    if (error) console.log(`[dnb-gpu] build error: ${error}`);
    expect(error).toBeNull();
  });

  it("leaves an unpainted photo exactly as it was, live and in an export", () => {
    const plain = frame(null);
    const erased = bag({ dodge: [everywhere(strokeColour("midtones", 1), { erase: true })] });
    expect(erased[PARAM.painted]).toBe(0);
    for (const live of [true, false]) {
      expect(difference(frame({}, { live }), plain)).toEqual({ count: 0, worst: 0 });
      expect(difference(frame(bag({}), { live }), plain)).toEqual({ count: 0, worst: 0 });
      expect(difference(frame(erased, { live }), plain)).toEqual({ count: 0, worst: 0 });
    }
  });

  const cases: [string, Partial<Layers>, Rgba, Rgba][] = (["shadows", "midtones", "highlights"] as Range[]).flatMap((range) => [
    [`dodge ${range} 1.5 stops`, { dodge: [everywhere(strokeColour(range, 1.5))] }, full(strokeColour(range, 1.5)), NONE],
    [`burn ${range} 2 stops`, { burn: [everywhere(strokeColour(range, 2))] }, NONE, full(strokeColour(range, 2))],
  ]);
  cases.push(
    ["dodge midtones at 60 % opacity", { dodge: [everywhere(strokeColour("midtones", 1), { opacity: 0.6 })] }, full(strokeColour("midtones", 1), 0.6), NONE],
    [
      "a dodge and a burn of other ranges over each other",
      { dodge: [everywhere(strokeColour("shadows", 1.2))], burn: [everywhere(strokeColour("highlights", 0.7))] },
      full(strokeColour("shadows", 1.2)),
      full(strokeColour("highlights", 0.7)),
    ],
  );
  for (const [name, layers, dodge, burn] of cases) {
    it(`lands on the CPU model: ${name}`, () => {
      const base = frame(null);
      const { worst, moved } = versusModel(base, frame(bag(layers)), dodge, burn);
      console.log(`[dnb-gpu] ${name}: worst ${worst.toExponential(2)}, largest change ${moved.toFixed(3)} stops`);
      expect(moved).toBeGreaterThan(0.3);
      expect(worst).toBeLessThan(5e-5);
    });
  }

  it("keeps each overlapping stroke's own range within a layer, the later one on top by its coverage", () => {
    const shadows = strokeColour("shadows", 1);
    const highlights = strokeColour("highlights", 1);
    const out = frame(bag({ dodge: [everywhere(shadows), everywhere(highlights, { opacity: 0.6 })] }));
    // Where the second covers 60 %, 40 % of the first's shadows stays under it.
    const want: Rgba = [Math.round(0.4 * 100) / 255, 0, Math.round(0.6 * 100) / 255, 1];
    const { worst } = versusModel(frame(null), out, want, NONE);
    expect(worst).toBeLessThan(5e-5);
  });

  it("lifts the dark end with a shadows dodge and barely moves the light end", () => {
    const base = frame(null);
    const out = frame(bag({ dodge: [everywhere(strokeColour("shadows", 1))] }));
    const row = Math.floor(H / 6);
    const gain = (x: number) => out.data[(row * W + x) * 4 + 1] / base.data[(row * W + x) * 4 + 1];
    expect(gain(8)).toBeGreaterThan(1.8);
    expect(gain(W - 24)).toBeLessThan(1.02);
  });

  it("darkens every pixel with a burn", () => {
    const base = frame(null);
    const out = frame(bag({ burn: [everywhere(strokeColour("midtones", 1))] }));
    // Float rounding aside: near white a midtones burn's weight is all but 0.
    for (let i = 0; i < W * H * 4; i++) if (i % 4 !== 3) expect(Math.abs(out.data[i])).toBeLessThanOrEqual(Math.abs(base.data[i]) * (1 + 1e-5));
  });

  it("cancels where an equal dodge and burn overlap", () => {
    const c = strokeColour("midtones", 1.3);
    const out = frame(bag({ dodge: [everywhere(c)], burn: [everywhere(c)] }));
    const { worst } = difference(out, frame(null));
    expect(worst).toBeLessThan(1e-6);
  });

  it("changes only the painted pixels", () => {
    const base = frame(null);
    // Radius 0.3 image heights at x 0.25 on a 4:1 frame reaches x 0.325.
    const out = frame(bag({ dodge: [dab(0.25, 0.3, strokeColour("midtones", 1))] }));
    let changed = 0;
    let outside = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        for (let ch = 0; ch < 3; ch++) {
          const o = (y * W + x) * 4 + ch;
          const d = Math.abs(out.data[o] - base.data[o]);
          if (x > 0.4 * W) outside = Math.max(outside, d);
          else if (x > 0.2 * W && x < 0.3 * W && d > 1e-4) changed++;
        }
      }
    }
    expect(outside).toBe(0);
    expect(changed).toBeGreaterThan(500);
  });

  it("makes the same change in a render half the size, as a thumbnail or a smaller export does", () => {
    const ramp = floatImage(W, H, (x) => {
      const v = decode(0.15 + (0.7 * x) / (W - 1));
      return [v, v, v];
    });
    const b = bag({ dodge: [dab(0.5, 0.4, strokeColour("midtones", 1.5), { feather: 0.8 })], burn: [dab(0.2, 0.3, strokeColour("shadows", 1), { feather: 0.5 })] });
    const gains = (maxEdge: number): Frame => {
      const base = frame(null, { source: ramp, maxEdge });
      const out = frame(b, { source: ramp, maxEdge });
      return { ...out, data: out.data.map((v, i) => Math.log2(v / base.data[i])) };
    };
    const whole = gains(W);
    const half = gains(W / 2);
    expect([half.width, half.height]).toEqual([W / 2, H / 2]);
    let worst = 0;
    let moved = 0;
    for (let y = 2; y < H / 2 - 2; y++) {
      for (let x = 2; x < W / 2 - 2; x++) {
        const at = (xx: number, yy: number) => whole.data[(yy * W + xx) * 4 + 1];
        const down = (at(2 * x, 2 * y) + at(2 * x + 1, 2 * y) + at(2 * x, 2 * y + 1) + at(2 * x + 1, 2 * y + 1)) / 4;
        worst = Math.max(worst, Math.abs(down - half.data[(y * (W / 2) + x) * 4 + 1]));
        moved = Math.max(moved, Math.abs(down));
      }
    }
    console.log(`[dnb-gpu] half size vs whole: worst ${worst.toExponential(2)} stops of a change up to ${moved.toFixed(3)}`);
    expect(moved).toBeGreaterThan(0.5);
    expect(worst).toBeLessThan(0.03);
  });
});

describe("Dodge & Burn's cost while painting", () => {
  const { gl } = glHarness();
  const LIVE = { stages: [STAGE], pipeline: OPEN_PROBE, skipDormantStages: true } as const;
  const draws = (r: WebGLRenderer, take: () => unknown): { pass: number; split: number } => {
    const before = { ...r.renderDrawCounts };
    take();
    return { pass: r.renderDrawCounts.pass - before.pass, split: r.renderDrawCounts.split - before.split };
  };

  it("stays out of the program while nothing is painted", () => {
    withRenderer(LIVE, (r) => {
      r.setImage(SOURCE);
      r.setParams(identityParams({ processVersion: CURRENT_PROCESS_VERSION }));
      for (const b of [{}, bag({}), bag({ burn: [everywhere(strokeColour("midtones", 1), { erase: true })] })]) {
        r.setContributedParams(b);
        expect(draws(r, () => read(r))).toEqual({ pass: 0, split: 0 });
        expect(r.dormantStages).toEqual([STAGE.id]);
      }
    });
  });

  it("neither runs a pass nor builds a program as a stroke grows, is erased or cleared", () => {
    const colour = strokeColour("midtones", 1);
    const later = (x: number): Dab => {
      const { strokeStart: _, ...rest } = dab(x, 0.05, colour);
      return rest;
    };
    const dabs = [dab(0.05, 0.05, colour), ...Array.from({ length: 39 }, (_, i) => later(0.0725 + i * 0.0225))];
    withRenderer(LIVE, (r) => {
      r.setImage(SOURCE);
      r.setParams(identityParams({ processVersion: CURRENT_PROCESS_VERSION }));
      r.setContributedParams(bag({ dodge: dabs.slice(0, 1) }));
      read(r);
      const tally = trackGlObjects(gl);
      try {
        for (let n = 2; n <= dabs.length; n++) {
          r.setContributedParams(bag({ dodge: dabs.slice(0, n) }));
          expect(draws(r, () => read(r)), `dab ${n}`).toEqual({ pass: 0, split: 0 });
        }
        r.setContributedParams(bag({ dodge: [...dabs, dab(0.5, 0.1, colour, { erase: true })], burn: dabs.slice(0, 3) }));
        expect(draws(r, () => read(r))).toEqual({ pass: 0, split: 0 });
        expect(tally.created.program).toBe(0);
        expect(tally.created.shader).toBe(0);
      } finally {
        tally.restore();
      }
    });
  });
});
