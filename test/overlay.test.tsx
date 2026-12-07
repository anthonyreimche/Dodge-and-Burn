// The canvas tool's overlay against the fake API's 400 × 200 image: strokes
// become dabs in the mode's layer, carrying the Range and Exposure they were
// painted with, one undo step each; Alt erases; Shift+click draws a line;
// a picked brush tip stamps its shape; Space and Ctrl pan and zoom through
// core.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { activate, deactivate } from "../src/index";
import { strokeColour } from "../src/model";
import { DodgeBurnOverlay } from "../src/Overlay";
import { PARAM } from "../src/params";
import { readLayers } from "../src/persistence";
import { store } from "../src/store";
import { BRUSH_DEFAULTS, fakeApi, type Rig } from "./support/fake-api";

let rig: Rig;

beforeAll(() => {
  // jsdom has no pointer capture.
  Object.assign(HTMLElement.prototype, {
    setPointerCapture() {},
    releasePointerCapture() {},
    hasPointerCapture: () => false,
  });
});

beforeEach(() => {
  cleanup();
  rig = fakeApi();
  activate(rig.api);
});
afterEach(() => deactivate());

function armed() {
  act(() => store().getState().setArmed(true));
  render(<DodgeBurnOverlay />);
  return screen.getByTestId("dodge-and-burn-overlay");
}

const layers = () => readLayers(rig.params());

function click(el: HTMLElement, x: number, extra: Record<string, unknown> = {}) {
  fireEvent.pointerDown(el, { button: 0, clientX: x, clientY: 100, pointerId: 1, ...extra });
  fireEvent.pointerUp(el, { pointerId: 1 });
}

describe("the brush overlay", () => {
  it("draws nothing while the brush is off", () => {
    const { container } = render(<DodgeBurnOverlay />);
    expect(container.innerHTML).toBe("");
  });

  it("paints a dodge stroke at the brush's spacing into the dodge layer and commits it once", () => {
    const el = armed();
    fireEvent.pointerDown(el, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(el, { clientX: 101, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(el, { clientX: 110, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(el, { clientX: 120, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(el, { pointerId: 1 });
    const { dodge, burn } = layers();
    expect(burn).toEqual([]);
    expect(dodge.map((d) => [d.x, d.y])).toEqual([
      [0.25, 0.5],
      [0.275, 0.5],
      [0.3, 0.5],
    ]);
    expect(dodge.map((d) => d.strokeStart === true)).toEqual([true, false, false]);
    expect(dodge[0]).toMatchObject({ radius: BRUSH_DEFAULTS.size, feather: BRUSH_DEFAULTS.feather, opacity: BRUSH_DEFAULTS.opacity, flow: BRUSH_DEFAULTS.flow, erase: false });
    expect(rig.params()[PARAM.painted]).toBe(1);
    expect(rig.commits).toEqual(["Dodge Stroke"]);
  });

  it("starts as a midtones dodge of half a stop", () => {
    expect(store().getState()).toMatchObject({ mode: "dodge", range: "midtones", exposure: 0.5 });
    click(armed(), 100);
    expect(layers().dodge[0].color).toEqual(strokeColour("midtones", 0.5));
  });

  it("records each stroke's own Range and Exposure, and burns into the burn layer", () => {
    const el = armed();
    act(() => store().getState().setRange("shadows"));
    act(() => store().getState().setExposure(1.25));
    click(el, 100);
    act(() => {
      store().getState().setMode("burn");
      store().getState().setRange("highlights");
      store().getState().setExposure(0.3);
    });
    click(el, 200);
    const { dodge, burn } = layers();
    expect(dodge.map((d) => d.color)).toEqual([strokeColour("shadows", 1.25)]);
    expect(burn.map((d) => d.color)).toEqual([strokeColour("highlights", 0.3)]);
    expect(rig.commits).toEqual(["Dodge Stroke", "Burn Stroke"]);
  });

  it("erases from the mode's layer with Alt held, under its own undo name", () => {
    const el = armed();
    click(el, 100, { altKey: true });
    expect(layers().dodge[0].erase).toBe(true);
    expect(rig.params()[PARAM.painted]).toBe(0);
    expect(rig.commits).toEqual(["Erase Dodge"]);
  });

  it("draws a straight stroke from the last point on Shift+click", () => {
    const el = armed();
    click(el, 100);
    click(el, 200, { shiftKey: true });
    const { dodge } = layers();
    expect(dodge.length).toBeGreaterThan(10);
    expect(dodge.filter((d) => d.strokeStart)).toHaveLength(2);
    expect(dodge[dodge.length - 1].x).toBeCloseTo(0.5, 12);
    expect(dodge.every((d) => d.color.join() === strokeColour("midtones", 0.5).join())).toBe(true);
    expect(rig.commits).toEqual(["Dodge Stroke", "Dodge Stroke"]);
  });

  it("erases along a Shift+click line with Alt held", () => {
    const el = armed();
    click(el, 100);
    click(el, 200, { shiftKey: true, altKey: true });
    const line = layers().dodge.slice(1);
    expect(line.every((d) => d.erase)).toBe(true);
    expect(line[0]).toMatchObject({ radius: BRUSH_DEFAULTS.size, opacity: BRUSH_DEFAULTS.opacity, flow: BRUSH_DEFAULTS.flow, strokeStart: true });
  });

  it("starts afresh on another photo: no line back to the last one's point", () => {
    const el = armed();
    click(el, 100);
    act(() => rig.develop.setState({ photoId: "photo-2", paramBag: {} }));
    fireEvent.pointerDown(el, { button: 0, clientX: 200, clientY: 100, shiftKey: true, pointerId: 1 });
    expect(layers().dodge).toHaveLength(1);
  });

  const FOG = { spacing: 1, angle: 0.4, count: 3, scatter: 2, sizeJitter: 0.5, angleJitter: 0.3, flowJitter: 0.2, followStroke: true };

  it("stamps a picked tip by all its settings through core's tip helpers, and the round brush once it is gone", () => {
    rig.setTips([{ id: "fog", label: "Fog", alpha: { width: 1, height: 1, data: new Uint8Array([255]) }, brush: FOG }]);
    act(() => store().getState().setTip("fog"));
    const el = armed();
    fireEvent.pointerDown(el, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    // A tip spaced at its diameter: 0.14 image heights, 28 px at this size.
    fireEvent.pointerMove(el, { clientX: 120, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(el, { clientX: 130, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(el, { pointerId: 1 });
    expect(rig.tipSpacingCalls.every((t) => t === FOG)).toBe(true);
    const [first, next] = rig.tipDabsCalls;
    expect(rig.tipDabsCalls).toHaveLength(2);
    expect(first).toMatchObject({ dab: { x: 0.25, y: 0.5, tip: "fog", strokeStart: true }, tip: FOG, heading: { x: 0, y: 0 }, aspect: 2 });
    expect(first.dab).not.toHaveProperty("angle");
    expect(next).toMatchObject({ dab: { x: 0.325, y: 0.5 }, tip: FOG, aspect: 2 });
    expect(next.dab).not.toHaveProperty("tip");
    expect(next.heading.x).toBeCloseTo(0.075, 12);
    expect(next.heading.y).toBe(0);
    const { dodge } = layers();
    expect(dodge).toHaveLength(6);
    expect(dodge[0]).toMatchObject({ tip: "fog", angle: 0.4, strokeStart: true });
    expect(dodge.slice(1).some((d) => "tip" in d || "strokeStart" in d)).toBe(false);
    rig.setTips([]);
    click(el, 300);
    expect(rig.tipDabsCalls[2].tip).toBeUndefined();
    expect(layers().dodge[6]).not.toHaveProperty("tip");
  });

  it("lays a tip's Shift+click line by its spacing, each step through tipDabs headed along the line", () => {
    rig.setTips([{ id: "fog", label: "Fog", alpha: { width: 1, height: 1, data: new Uint8Array([255]) }, brush: FOG }]);
    act(() => store().getState().setTip("fog"));
    const el = armed();
    click(el, 100);
    const before = rig.tipDabsCalls.length;
    click(el, 200, { shiftKey: true });
    const steps = rig.tipDabsCalls.slice(before);
    // 0.25 image widths at aspect 2 is 0.5 heights: four steps of the tip's diameter, 0.14.
    expect(steps).toHaveLength(4);
    expect(steps[0].dab).toMatchObject({ tip: "fog", strokeStart: true });
    expect(steps.slice(1).some((c) => "tip" in c.dab)).toBe(false);
    for (const c of steps) {
      expect(c.tip).toBe(FOG);
      expect(c.heading.x).toBeCloseTo(0.25, 12);
      expect(c.heading.y).toBe(0);
    }
  });

  it("hands the round brush's dabs to tipDabs without a tip", () => {
    const el = armed();
    click(el, 100);
    expect(rig.tipDabsCalls).toHaveLength(1);
    expect(rig.tipDabsCalls[0].tip).toBeUndefined();
  });

  it("draws the ring without its feather for a tip, which has none", () => {
    rig.setTips([{ id: "fog", label: "Fog", alpha: { width: 1, height: 1, data: new Uint8Array([255]) } }]);
    act(() => store().getState().setTip("fog"));
    const el = armed();
    fireEvent.pointerMove(el, { clientX: 120, clientY: 80, pointerId: 1 });
    expect(rig.brushCursor()?.feather).toBe(0);
  });

  it("leaves Space, Ctrl and Cmd to core: no key listeners of its own", () => {
    const add = vi.spyOn(window, "addEventListener");
    try {
      armed();
      expect(add.mock.calls.filter(([type]) => type === "keydown" || type === "keyup")).toEqual([]);
    } finally {
      add.mockRestore();
    }
  });

  it("starts from the official brush's defaults", () => {
    expect(store().getState()).toMatchObject({ brushSize: BRUSH_DEFAULTS.size, brushFeather: BRUSH_DEFAULTS.feather, brushOpacity: BRUSH_DEFAULTS.opacity, brushFlow: BRUSH_DEFAULTS.flow });
  });

  it("keeps the crosshair under the official ring", () => {
    armed();
    expect(rig.cursors).toContain("crosshair");
    expect(rig.cursors).not.toContain("none");
  });

  it("draws the official ring at the pointer, sized by the brush, red when erasing", () => {
    const el = armed();
    expect(rig.brushCursor()).toBeNull();
    fireEvent.pointerMove(el, { clientX: 120, clientY: 80, pointerId: 1 });
    expect(rig.brushCursor()).toEqual({ at: { x: 120, y: 80 }, size: BRUSH_DEFAULTS.size, feather: BRUSH_DEFAULTS.feather, erase: false });
    fireEvent.pointerMove(el, { clientX: 120, clientY: 80, altKey: true, pointerId: 1 });
    expect(rig.brushCursor()?.erase).toBe(true);
    fireEvent.pointerLeave(el, { pointerId: 1 });
    expect(rig.brushCursor()).toBeNull();
  });

  it("shows the ring at the centre while a brush slider is dragged", () => {
    armed();
    act(() => store().getState().setBrushPreview(true));
    expect(rig.brushCursor()).toMatchObject({ at: "centre", size: BRUSH_DEFAULTS.size });
  });

  it("steps the brush with core's steps from the held tool's shortcuts", () => {
    armed();
    const tool = rig.tool();
    if (!tool?.onAction || !tool.wants) throw new Error("the tool takes no shortcuts");
    expect(tool.wants("brush.larger")).toBe(true);
    expect(tool.wants("develop.undo")).toBe(false);
    expect(tool.onAction("brush.larger")).toBe(true);
    expect(store().getState().brushSize).toBeCloseTo(BRUSH_DEFAULTS.size + 0.01, 12);
    expect(tool.onAction("brush.flowUp")).toBe(true);
    expect(store().getState().brushFlow).toBeCloseTo(BRUSH_DEFAULTS.flow + 0.1, 12);
    expect(tool.onAction("develop.undo")).toBe(false);
  });

  it("lays its strokes with core's brush helpers", () => {
    const el = armed();
    fireEvent.pointerDown(el, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(el, { clientX: 120, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(el, { pointerId: 1 });
    expect(rig.strokeHelperCalls).toEqual({ shouldStamp: 1, lineDabs: 0 });
    click(el, 200, { shiftKey: true });
    expect(rig.strokeHelperCalls.lineDabs).toBe(1);
  });

  it("tints the mode's painted area with core's tint only with Show mask on, which starts off", () => {
    const el = armed();
    click(el, 100);
    expect(rig.maskTint()).toBeNull();
    act(() => store().getState().setShowMask(true));
    expect(rig.maskTint()).toEqual(layers().dodge);
    act(() => store().getState().setMode("burn"));
    expect(rig.maskTint()).toEqual([]);
  });

  it("hands the tint the same list until the layer changes, so a stroke draws only its new dabs", () => {
    act(() => store().getState().setShowMask(true));
    const el = armed();
    const before = rig.maskTint();
    expect(before).toEqual([]);
    act(() => store().getState().setBrush({ brushSize: 0.1 }));
    expect(rig.maskTint()).toBe(before);
    fireEvent.pointerDown(el, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    const during = rig.maskTint();
    expect(during).toHaveLength(1);
    act(() => store().getState().setBrush({ brushSize: 0.12 }));
    expect(rig.maskTint()).toBe(during);
    fireEvent.pointerUp(el, { pointerId: 1 });
  });
});
