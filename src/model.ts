// Dodge & Burn — a Safelight extension.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 or later;
// see LICENSE.

// The tone maths, in plain TypeScript: the stage's GLSL (stage.ts) does the
// same per pixel, and the GPU spec holds the two together.
//
// A stroke's Range and Exposure ride its paint colour, one channel per range:
// shadows in red, midtones in green, highlights in blue, the stroke's
// exposure in its range's channel at a hundredth of a stop to a byte, the
// other two at 0. Core bakes a layer's strokes over each other by coverage,
// colour included, so at a pixel the layer holds each stroke's exposure per
// range in proportion to how much of it lies on top. The effect is linear in
// that colour, so overlapping strokes of different Ranges each keep their own
// range rather than blending into a third.
//
// At a pixel, each range's weight comes from the pixel's luminance through
// the sRGB curve; the layer's stops are its colour weighted by those, times
// its coverage. Dodge adds its stops and burn takes its away, and the pixel
// is scaled by 2 to that many stops: an exposure change, every channel
// alike, so hue and saturation stay.

export type Rgb = [number, number, number];
export type Rgba = [number, number, number, number];

export type Range = "shadows" | "midtones" | "highlights";
/** In channel order. */
export const RANGES: readonly Range[] = ["shadows", "midtones", "highlights"];

/** Stops per unit of a stroke channel: a byte is a hundredth of a stop. */
export const EV_SCALE = 2.55;

/** Rec.709 luminance, the working primaries'. */
export const LUMA: Rgb = [0.2126, 0.7152, 0.0722];

/** Linear light 0 to 1 through the sRGB curve. */
export function encodePerceptual(y: number): number {
  const v = Math.min(1, Math.max(0, y));
  return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
}

/** Each range's share at perceptual tone `l` (0 black, 1 white): shadows
 *  (1 − l)², midtones 4l(1 − l), highlights l², each 1 at its own tone. */
export function rangeWeights(l: number): Rgb {
  const k = 1 - l;
  return [k * k, 4 * l * k, l * l];
}

/** The range weights of a linear colour, by its luminance. */
export function toneWeights(lin: Readonly<Rgb>): Rgb {
  return rangeWeights(encodePerceptual(LUMA[0] * lin[0] + LUMA[1] * lin[1] + LUMA[2] * lin[2]));
}

/** The colour a stroke paints with: its exposure, to the hundredth of a stop
 *  and held to what a byte holds, in its range's channel. */
export function strokeColour(range: Range, ev: number): Rgb {
  const bytes = Math.round(Math.min(EV_SCALE, Math.max(0, ev)) * 100);
  const out: Rgb = [0, 0, 0];
  out[RANGES.indexOf(range)] = bytes / 255;
  return out;
}

const stops = (paint: Readonly<Rgba>, w: Readonly<Rgb>): number =>
  (paint[0] * w[0] + paint[1] * w[1] + paint[2] * w[2]) * paint[3];

/** A linear pixel under the dodge and burn layers' baked paint (straight
 *  colour and coverage, as the paint texture holds them). */
export function dodgeBurn(lin: Readonly<Rgb>, dodge: Readonly<Rgba>, burn: Readonly<Rgba>): Rgb {
  const w = toneWeights(lin);
  const gain = 2 ** (EV_SCALE * (stops(dodge, w) - stops(burn, w)));
  return [lin[0] * gain, lin[1] * gain, lin[2] * gain];
}
