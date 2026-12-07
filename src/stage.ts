// Dodge & Burn — a Safelight extension.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 or later;
// see LICENSE.

// The processing stage. It runs in scene-linear light after the core's linear
// edits, so a stroke is an exposure change at the pixels it covers, and ahead
// of the tone curve and the colour tools. Core bakes both modes' strokes into
// one paint texture per render (live view, thumbnails and exports alike); the
// inline reads the two layers and scales `lin` as model.ts says. No passes, so
// a stroke growing redraws nothing but the inline, and the stage is dormant
// while nothing is painted.
//
// Uniform and texture keys are rewritten into the stage's namespace by
// whole-identifier replace, so `layers` and `painted` appear only as those;
// the helpers carry a `dnb` prefix no engine helper uses.

import { EV_SCALE, LUMA } from "./model";
import { LAYERS_KEY, PAINTED_KEY, STAGE_ID } from "./params";
import type { ProcessingStageContribution } from "./safelight";

/** After Glow (70), before the stages that colour. */
export const STAGE_PRIORITY = 75;

/** A GLSL float literal. */
export const f = (v: number): string => (Number.isInteger(v) ? `${v}.0` : `${v}`);

export const HELPERS = `
float dnbEncode(float y) {
  float v = clamp(y, 0.0, 1.0);
  return v <= 0.0031308 ? 12.92 * v : 1.055 * pow(v, 1.0 / 2.4) - 0.055;
}
vec3 dnbWeights(vec3 lin) {
  float l = dnbEncode(dot(lin, vec3(${LUMA.map(f).join(", ")})));
  float k = 1.0 - l;
  return vec3(k * k, 4.0 * l * k, l * l);
}
float dnbStops(vec4 paint, vec3 w) { return dot(paint.rgb, w) * paint.a; }`;

export const INLINE_GLSL = `
if (${PAINTED_KEY} > 0.5) {
  vec3 dnbW = dnbWeights(lin);
  float dnbEv = ${f(EV_SCALE)} * (dnbStops(${LAYERS_KEY}(0, srcUv), dnbW) - dnbStops(${LAYERS_KEY}(1, srcUv), dnbW));
  lin *= exp2(dnbEv);
}`;

export function buildStage(): ProcessingStageContribution {
  return {
    id: STAGE_ID,
    name: "Dodge & Burn",
    phase: "scene-linear",
    priority: STAGE_PRIORITY,
    presetScope: "per-image",
    dormantWhen: { [PAINTED_KEY]: 0 },
    uniforms: [{ key: PAINTED_KEY, glslType: "float", default: 0, label: "Painted" }],
    textures: [{ key: LAYERS_KEY, kind: "paint" }],
    helpers: HELPERS,
    glsl: INLINE_GLSL,
  };
}
