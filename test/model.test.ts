// The tone maths the stage's GLSL mirrors: where each Range acts, how a
// stroke's Range and Exposure ride its colour through the 8-bit paint
// texture, and what the two layers do to a pixel.

import { describe, expect, it } from "vitest";
import {
  EV_SCALE,
  RANGES,
  dodgeBurn,
  encodePerceptual,
  rangeWeights,
  strokeColour,
  toneWeights,
  type Rgb,
  type Rgba,
} from "../src/model";

const grid = Array.from({ length: 101 }, (_, i) => i / 100);
const decode = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const grey = (l: number): Rgb => [decode(l), decode(l), decode(l)];
const NONE: Rgba = [0, 0, 0, 0];

describe("the ranges", () => {
  it("are shadows, midtones and highlights, in that order", () => {
    expect(RANGES).toEqual(["shadows", "midtones", "highlights"]);
  });

  it("put each range at full strength at its own tone and nothing at the far end", () => {
    expect(rangeWeights(0)).toEqual([1, 0, 0]);
    expect(rangeWeights(0.5)).toEqual([0.25, 1, 0.25]);
    expect(rangeWeights(1)).toEqual([0, 0, 1]);
  });

  it("fade shadows out and highlights in as the tone rises, midtones peaking in the middle", () => {
    for (let i = 1; i < grid.length; i++) {
      const [s0, , h0] = rangeWeights(grid[i - 1]);
      const [s1, , h1] = rangeWeights(grid[i]);
      expect(s1).toBeLessThan(s0);
      expect(h1).toBeGreaterThan(h0);
    }
    for (const l of grid) {
      const [s, m, h] = rangeWeights(l);
      expect(m).toBeCloseTo(rangeWeights(1 - l)[1], 12);
      expect(m).toBeLessThanOrEqual(1);
      expect(s + h).toBeLessThanOrEqual(1);
      for (const w of [s, m, h]) expect(w).toBeGreaterThanOrEqual(0);
    }
  });

  it("weigh a colour by its luminance through the sRGB curve, held to black and white", () => {
    expect(encodePerceptual(0)).toBe(0);
    expect(encodePerceptual(1)).toBeCloseTo(1, 12);
    expect(encodePerceptual(decode(0.5))).toBeCloseTo(0.5, 9);
    expect(toneWeights(grey(0.5))).toEqual(rangeWeights(encodePerceptual(decode(0.5))));
    expect(toneWeights([-0.2, -0.1, -0.3])).toEqual(rangeWeights(0));
    toneWeights([4, 4, 4]).forEach((w, i) => expect(w).toBeCloseTo(rangeWeights(1)[i], 12));
    const green = toneWeights([0, 0.5, 0]);
    const blue = toneWeights([0, 0, 0.5]);
    expect(green[2]).toBeGreaterThan(blue[2]);
  });
});

describe("a stroke's colour", () => {
  it("holds the stroke's exposure in its range's channel, a hundredth of a stop to a byte", () => {
    expect(strokeColour("shadows", 1)).toEqual([100 / 255, 0, 0]);
    expect(strokeColour("midtones", EV_SCALE)).toEqual([0, 1, 0]);
    expect(strokeColour("highlights", 0.5)).toEqual([0, 0, 50 / 255]);
    expect(EV_SCALE).toBe(2.55);
  });

  it("lands on a byte, so what the photo's edit holds is what the paint texture bakes", () => {
    for (const range of RANGES) {
      for (let i = 0; i <= 51; i++) {
        for (const v of strokeColour(range, i * 0.05)) expect(Math.abs(v * 255 - Math.round(v * 255))).toBeLessThan(1e-9);
      }
    }
  });

  it("gives back the exposure exactly to the hundredth", () => {
    for (let i = 0; i <= 255; i++) expect(strokeColour("midtones", i / 100)[1] * EV_SCALE).toBeCloseTo(i / 100, 12);
    expect(strokeColour("midtones", 0.333)[1] * EV_SCALE).toBeCloseTo(0.33, 12);
  });

  it("holds an exposure outside what a byte holds to that end", () => {
    expect(strokeColour("highlights", 9)).toEqual([0, 0, 1]);
    expect(strokeColour("highlights", -1)).toEqual([0, 0, 0]);
  });
});

describe("dodging and burning a pixel", () => {
  it("leaves a pixel neither layer covers exactly as it was", () => {
    const c: Rgb = [0.3, -0.02, 5];
    expect(dodgeBurn(c, NONE, NONE)).toEqual(c);
  });

  it("raises a fully covered midtone by the stroke's exposure in stops", () => {
    const mid = grey(0.5);
    const out = dodgeBurn(mid, [...strokeColour("midtones", 1), 1], NONE);
    for (let ch = 0; ch < 3; ch++) expect(out[ch]).toBeCloseTo(mid[ch] * 2, 6);
  });

  it("lowers by the burn's exposure, scaling every channel alike so the hue stays", () => {
    const c: Rgb = [0.4, 0.2, 0.1];
    const out = dodgeBurn(c, NONE, [...strokeColour("highlights", 2), 1]);
    const w = toneWeights(c)[2];
    const k = 2 ** (-2 * w);
    for (let ch = 0; ch < 3; ch++) expect(out[ch]).toBeCloseTo(c[ch] * k, 9);
  });

  it("acts on its range: a shadows dodge lifts a dark tone far more than a light one", () => {
    const paint: Rgba = [...strokeColour("shadows", 1), 1];
    const dark = grey(0.15);
    const light = grey(0.85);
    const gain = (c: Rgb) => dodgeBurn(c, paint, NONE)[1] / c[1];
    expect(gain(dark)).toBeGreaterThan(1.5);
    expect(gain(light)).toBeLessThan(1.05);
  });

  it("scales the change by the coverage", () => {
    const mid = grey(0.5);
    const out = dodgeBurn(mid, [...strokeColour("midtones", 1), 0.5], NONE);
    expect(out[0] / mid[0]).toBeCloseTo(Math.SQRT2, 6);
  });

  it("cancels where an equal dodge and burn overlap", () => {
    const c: Rgb = [0.2, 0.3, 0.25];
    const paint: Rgba = [...strokeColour("midtones", 0.75), 0.8];
    expect(dodgeBurn(c, paint, paint)).toEqual(c);
  });

  it("keeps a channel's sign", () => {
    const out = dodgeBurn([0.3, -0.05, 0.2], [...strokeColour("midtones", 1), 1], NONE);
    expect(out[1]).toBeLessThan(-0.05);
  });
});
