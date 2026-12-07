// The stroke model, the brush tips, and the writes to the photo's edit: what
// reaches the param bag and which undo steps it makes.

import { beforeEach, describe, expect, it } from "vitest";
import * as brushModule from "../src/brush";
import { brushPatch, dabStyle, makeDab, officialBrush, resolveTip, type BrushSettings, type Dab } from "../src/brush";
import { strokeColour, type Rgb } from "../src/model";
import { PARAM } from "../src/params";
import { appendDabs, clearLayer, endStroke, hasPaint, layersPatch, readLayers, resetAll } from "../src/persistence";
import { initRuntime } from "../src/rt";
import type { BrushTipContribution } from "../src/safelight";
import { fakeApi, type Rig } from "./support/fake-api";

const BRUSH: BrushSettings = { brushSize: 0.1, brushFeather: 0.4, brushOpacity: 0.8, brushFlow: 0.6, brushErase: false };
const COLOUR: Rgb = strokeColour("midtones", 0.5);

const tip = (id: string, brush?: BrushTipContribution["brush"]): BrushTipContribution => ({
  id,
  label: id,
  alpha: { width: 1, height: 1, data: new Uint8Array([255]) },
  ...(brush ? { brush } : {}),
});

describe("the stroke model", () => {
  it("stamps a dab with the brush and the stroke's colour frozen into it", () => {
    expect(makeDab({ x: 0.2, y: 0.3 }, dabStyle(BRUSH, COLOUR, null, false), true)).toEqual({
      x: 0.2,
      y: 0.3,
      radius: 0.1,
      erase: false,
      feather: 0.4,
      opacity: 0.8,
      flow: 0.6,
      color: [...COLOUR],
      strokeStart: true,
    });
    expect(makeDab({ x: 0, y: 0 }, dabStyle(BRUSH, COLOUR, null, false), false)).not.toHaveProperty("strokeStart");
  });

  it("gives each dab a colour of its own, never the one passed in", () => {
    const colour: Rgb = [0.1, 0.2, 0.3];
    const d = makeDab({ x: 0, y: 0 }, dabStyle(BRUSH, colour, null, false), true);
    colour[0] = 0.9;
    expect(d.color).toEqual([0.1, 0.2, 0.3]);
  });

  it("erases with Alt held or with Erase on", () => {
    expect(dabStyle(BRUSH, COLOUR, null, true).erase).toBe(true);
    expect(dabStyle({ ...BRUSH, brushErase: true }, COLOUR, null, false).erase).toBe(true);
    expect(dabStyle(BRUSH, COLOUR, null, false).erase).toBe(false);
  });

  it("names the tip on the dab that starts the stroke only, leaving its turn to core's tipDabs", () => {
    const style = dabStyle(BRUSH, COLOUR, tip("fog", { angle: 0.5 }), false);
    expect(style).toMatchObject({ tip: "fog" });
    expect(style).not.toHaveProperty("angle");
    expect(makeDab({ x: 0, y: 0 }, style, true)).toMatchObject({ tip: "fog", strokeStart: true });
    expect(makeDab({ x: 0, y: 0 }, style, false)).not.toHaveProperty("tip");
    expect(dabStyle(BRUSH, COLOUR, null, false)).not.toHaveProperty("tip");
  });

  it("hands core's brush controls its settings and takes theirs back", () => {
    expect(officialBrush(BRUSH)).toEqual({ size: 0.1, feather: 0.4, opacity: 0.8, flow: 0.6 });
    expect(brushPatch({ size: 0.2, feather: 0.1, opacity: 0.5, flow: 0.3 })).toEqual({
      brushSize: 0.2,
      brushFeather: 0.1,
      brushOpacity: 0.5,
      brushFlow: 0.3,
    });
    expect(brushPatch({ flow: 0.7 })).toEqual({ brushFlow: 0.7 });
  });
});

describe("brush tips", () => {
  const tips = [tip("fog", { spacing: 0.3, angle: 1.2, scatter: 2 }), tip("plain")];

  it("stamps a tip something still registers", () => {
    expect(resolveTip("fog", tips)).toBe(tips[0]);
    expect(resolveTip("plain", tips)).toBe(tips[1]);
  });

  it("falls back to the round brush for no tip or one no longer registered", () => {
    expect(resolveTip(null, tips)).toBeNull();
    expect(resolveTip("gone", tips)).toBeNull();
  });

  it("keeps no tip spacing or dab maths of its own: core's tipSpacing and tipDabs lay them", () => {
    for (const name of ["stampSpacing", "tipSpacing", "tipDabs", "strokeDabs"]) expect(name in brushModule).toBe(false);
  });
});

describe("the photo's edit", () => {
  let rig: Rig;
  beforeEach(() => {
    rig = fakeApi();
    initRuntime(rig.api);
  });

  const dab = (erase = false, color: Rgb = COLOUR): Dab => ({
    x: 0.5,
    y: 0.5,
    radius: 0.1,
    erase,
    feather: 0.5,
    opacity: 1,
    flow: 1,
    color: [...color],
  });

  it("keeps the dodge and burn strokes in two layers, dodge first", () => {
    const patch = layersPatch({ dodge: [dab()], burn: [] });
    expect(patch[PARAM.layers]).toEqual([
      { id: "dodge", dabs: [dab()] },
      { id: "burn", dabs: [] },
    ]);
  });

  it("reads back only well-formed layers and dabs", () => {
    const good = { [PARAM.layers]: [{ id: "burn", dabs: [dab()] }, { id: "dodge", dabs: [dab(true)] }] };
    expect(readLayers(good)).toEqual({ dodge: [dab(true)], burn: [dab()] });
    expect(readLayers({ [PARAM.layers]: [{ id: "dodge", dabs: [{ ...dab(), color: [1, 2] }] }] })).toEqual({ dodge: [], burn: [] });
    expect(readLayers({ [PARAM.layers]: [{ id: "dodge", dabs: [{ x: 0.5 }] }, { id: "burn", dabs: [dab()] }] })).toEqual({ dodge: [], burn: [dab()] });
    expect(readLayers({ [PARAM.layers]: "nope" })).toEqual({ dodge: [], burn: [] });
    expect(readLayers({})).toEqual({ dodge: [], burn: [] });
  });

  it("turns the stage on only while something is painted", () => {
    expect(layersPatch({ dodge: [dab()], burn: [] })[PARAM.painted]).toBe(1);
    expect(layersPatch({ dodge: [], burn: [dab()] })[PARAM.painted]).toBe(1);
    expect(layersPatch({ dodge: [dab(true)], burn: [dab(true)] })[PARAM.painted]).toBe(0);
    expect(layersPatch({ dodge: [], burn: [] })[PARAM.painted]).toBe(0);
    expect(hasPaint({ dodge: [dab(true), dab()], burn: [] })).toBe(true);
  });

  it("lands a dodge stroke in the dodge layer and a burn stroke in the burn layer", () => {
    appendDabs("dodge", [dab()]);
    appendDabs("burn", [dab(false, strokeColour("shadows", 1)), dab()]);
    const layers = readLayers(rig.params());
    expect(layers.dodge).toHaveLength(1);
    expect(layers.burn).toHaveLength(2);
    expect(layers.burn[0].color).toEqual(strokeColour("shadows", 1));
  });

  it("appends a stroke live, and commits it once at its end under its mode's name", async () => {
    appendDabs("dodge", [dab()]);
    const first = rig.params()[PARAM.layers];
    appendDabs("dodge", [dab(), dab()]);
    expect(rig.params()[PARAM.layers]).not.toBe(first);
    expect(readLayers(rig.params()).dodge).toHaveLength(3);
    expect(rig.params()[PARAM.painted]).toBe(1);
    expect(rig.commits).toEqual([]);
    await endStroke("dodge", false);
    await endStroke("burn", false);
    await endStroke("dodge", true);
    await endStroke("burn", true);
    expect(rig.commits).toEqual(["Dodge Stroke", "Burn Stroke", "Erase Dodge", "Erase Burn"]);
    expect(rig.details).toEqual(["Dodge layer", "Burn layer", "Dodge layer", "Burn layer"]);
  });

  it("keeps each stroke's own range and exposure in its dabs", () => {
    appendDabs("dodge", [dab(false, strokeColour("shadows", 0.3))]);
    appendDabs("dodge", [dab(false, strokeColour("highlights", 1.2))]);
    expect(readLayers(rig.params()).dodge.map((d) => d.color)).toEqual([strokeColour("shadows", 0.3), strokeColour("highlights", 1.2)]);
  });

  it("clears one mode's strokes as one undo step, leaving the other's", async () => {
    appendDabs("dodge", [dab()]);
    appendDabs("burn", [dab()]);
    await clearLayer("dodge");
    expect(readLayers(rig.params())).toEqual({ dodge: [], burn: [dab()] });
    expect(rig.params()[PARAM.painted]).toBe(1);
    await clearLayer("burn");
    expect(rig.params()[PARAM.painted]).toBe(0);
    expect(rig.commits).toEqual(["Clear Dodge", "Clear Burn"]);
    expect(rig.details).toEqual(["Dodge layer", "Burn layer"]);
  });

  it("resets by clearing both as one undo step", async () => {
    appendDabs("dodge", [dab()]);
    appendDabs("burn", [dab()]);
    await resetAll();
    expect(readLayers(rig.params())).toEqual({ dodge: [], burn: [] });
    expect(rig.params()[PARAM.painted]).toBe(0);
    expect(rig.commits).toEqual(["Reset Dodge & Burn"]);
    expect(rig.details).toEqual(["Both layers"]);
  });
});
