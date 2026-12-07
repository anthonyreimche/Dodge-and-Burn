// The stage's shape and what its inline reads. The GLSL itself runs in
// test/gpu (npm run test:gpu); these pin the parts that keep an unpainted
// photo free, the strokes baked by core, and the draw within the read budget.

import { describe, expect, it } from "vitest";
import { EV_SCALE } from "../src/model";
import { LAYERS_KEY, MODES, PAINTED_KEY, STAGE_ID } from "../src/params";
import { buildStage, f } from "../src/stage";
import { inlineReads } from "./support/fetch-budget";

const stage = buildStage();

/** About what a GPU hang watchdog tolerates per draw at a large render. */
const READ_BUDGET = 25;

/** The longest array uniform a non-official extension may declare. */
const UNIFORM_ARRAY_CAP = 64;

describe("the stage", () => {
  it("runs in scene-linear light, after the core's linear edits, as exposure does", () => {
    expect(stage.id).toBe(STAGE_ID);
    expect(stage.phase).toBe("scene-linear");
    expect(stage.priority).toBe(75);
    expect(stage.space).toBeUndefined();
    expect(stage.passes).toBeUndefined();
  });

  it("is dormant while nothing is painted, and its inline is gated the same way", () => {
    expect(stage.dormantWhen).toEqual({ [PAINTED_KEY]: 0 });
    expect(stage.uniforms).toEqual([{ key: PAINTED_KEY, glslType: "float", default: 0, label: "Painted" }]);
    expect(stage.glsl.trim().startsWith(`if (${PAINTED_KEY} > 0.5) {`)).toBe(true);
  });

  it("reads its strokes from one paint texture core bakes, kept out of presets", () => {
    expect(stage.textures).toEqual([{ key: LAYERS_KEY, kind: "paint" }]);
    expect(stage.presetScope).toBe("per-image");
  });

  it("reads the dodge layer first and the burn layer second", () => {
    expect(MODES).toEqual(["dodge", "burn"]);
    expect(stage.glsl).toContain(`${LAYERS_KEY}(0, srcUv)`);
    expect(stage.glsl).toContain(`${LAYERS_KEY}(1, srcUv)`);
  });

  it("decodes a stroke's exposure at the scale its colour was written with", () => {
    expect(stage.glsl).toContain(f(EV_SCALE));
  });

  it("is not maskable: the strokes are its mask", () => {
    expect(stage.mask).toBeUndefined();
  });

  it("declares no array uniform past the cap", () => {
    for (const u of stage.uniforms) expect(u.length ?? 1).toBeLessThanOrEqual(UNIFORM_ARRAY_CAP);
  });

  it("names nothing with a word GLSL ES 3.00 keeps for itself", () => {
    const reserved = ["smooth", "flat", "centroid", "sample", "patch", "input", "output", "filter", "common", "partition", "active", "invariant", "layout", "precision", "attribute", "varying", "buffer", "shared", "resource", "noinline", "inline", "external", "interface", "union", "enum", "cast", "namespace", "using", "half", "fixed", "long", "short", "superp", "lowp", "highp", "mediump"];
    const declared = /\b(?:float|int|bool|u?int|[iu]?vec[234]|mat[234])\s+(\w+)/g;
    for (const text of [stage.glsl, stage.helpers ?? ""]) {
      for (const m of text.matchAll(declared)) expect(reserved).not.toContain(m[1]);
    }
  });

  it("writes float literals with a decimal point", () => {
    expect(f(2)).toBe("2.0");
    expect(f(2.55)).toBe("2.55");
    expect(`${stage.glsl}\n${stage.helpers}`).not.toMatch(/[^\w.]\d+\s*\)\s*\/\s*\d+\.0|\*\s*\d+\s*[;)]/);
  });
});

describe("reads per draw", () => {
  it("reads the two layers in the inline, and nothing else", () => {
    console.log(`[dodge-and-burn] inline reads ${inlineReads(stage)}`);
    expect(inlineReads(stage)).toBe(2);
    expect(inlineReads(stage)).toBeLessThanOrEqual(READ_BUDGET);
  });
});
