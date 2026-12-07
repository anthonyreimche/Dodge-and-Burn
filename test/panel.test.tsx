// The panel against the fake API: the stroke settings (mode, Range,
// Exposure), the brush row that arms the brush and clears the mode's strokes,
// and the brush's own settings and tip while it is on.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { activate, deactivate } from "../src/index";
import { DodgeBurnPanel } from "../src/Panel";
import { EXPOSURE, PARAM } from "../src/params";
import { store } from "../src/store";
import { fakeApi, type Rig } from "./support/fake-api";

let rig: Rig;

function mount(initial: Record<string, unknown> = {}) {
  rig = fakeApi(initial);
  activate(rig.api);
  return render(<DodgeBurnPanel />);
}

const stroke = { x: 0.5, y: 0.5, radius: 0.1, erase: false, feather: 0.5, opacity: 1, flow: 1, strokeStart: true, color: [0, 0.2, 0] };
const burned = { [PARAM.layers]: [{ id: "dodge", dabs: [] }, { id: "burn", dabs: [stroke] }], [PARAM.painted]: 1 };

const exposure = (container: HTMLElement) => {
  const s = rig.sliders(container).find((x) => x.label === "Exposure (EV)");
  if (!s) throw new Error("no Exposure slider");
  return s;
};

beforeEach(() => cleanup());
afterEach(() => deactivate());

describe("the panel", () => {
  it("offers Dodge and Burn, the three Ranges and Exposure, each explained in a tooltip", () => {
    const { container } = mount();
    for (const label of ["Dodge", "Burn", "Shadows", "Midtones", "Highlights"]) {
      expect(screen.getByText(label).getAttribute("title")).toBeTruthy();
    }
    expect(screen.getByText("Dodge").getAttribute("data-active")).toBe("true");
    expect(screen.getByText("Midtones").getAttribute("data-active")).toBe("true");
    const s = exposure(container);
    expect([s.value, s.min, s.max, s.step, s.defaultValue]).toEqual([EXPOSURE.default, EXPOSURE.min, EXPOSURE.max, EXPOSURE.step, EXPOSURE.default]);
    expect(s.title).toBeTruthy();
    expect(container.querySelector(`[data-slider]`)?.parentElement?.getAttribute("title")).toBeNull();
  });

  it("draws the mode and Range switches at the small size, as Blurs, Enlarger and Composite do", () => {
    mount();
    const groups = screen.getAllByRole("radiogroup");
    expect(groups).toHaveLength(2);
    for (const g of groups) expect(g.getAttribute("data-size")).toBe("sm");
  });

  it("sets the next stroke's mode, Range and Exposure without touching the photo's edit", () => {
    const { container } = mount();
    fireEvent.click(screen.getByText("Burn"));
    fireEvent.click(screen.getByText("Shadows"));
    act(() => exposure(container).onChange(1.3));
    expect(store().getState()).toMatchObject({ mode: "burn", range: "shadows", exposure: 1.3 });
    expect(screen.getByText("Burn").getAttribute("data-active")).toBe("true");
    expect(exposure(container).value).toBe(1.3);
    expect(rig.params()).toEqual({});
    expect(rig.commits).toEqual([]);
  });

  it("holds a typed Exposure to its range and its step", () => {
    const { container } = mount();
    act(() => exposure(container).onChange(9));
    expect(store().getState().exposure).toBe(EXPOSURE.max);
    act(() => exposure(container).onChange(0));
    expect(store().getState().exposure).toBe(EXPOSURE.min);
    act(() => exposure(container).onChange(0.73));
    expect(store().getState().exposure).toBe(0.75);
  });

  it("arms the brush and turns it off again", () => {
    mount();
    fireEvent.click(screen.getByText("Paint"));
    expect(store().getState().armed).toBe(true);
    expect(rig.tool()).not.toBeNull();
    fireEvent.click(screen.getByText("Done"));
    expect(store().getState().armed).toBe(false);
  });

  it("names the shortcut on the Paint button", () => {
    mount();
    expect(screen.getByText("Paint").getAttribute("title")).toBe("Paint onto the photo (Shift+D)");
  });

  it("clears the shown mode's strokes, and offers to only when it has paint", () => {
    mount(burned);
    const clear = () => screen.getByText("Clear") as HTMLButtonElement;
    expect(clear().disabled).toBe(true);
    expect(clear().getAttribute("title")).toBe("Remove every dodge stroke");
    fireEvent.click(screen.getByText("Burn"));
    expect(clear().disabled).toBe(false);
    expect(clear().getAttribute("title")).toBe("Remove every burn stroke");
    fireEvent.click(clear());
    expect(rig.params()[PARAM.layers]).toEqual([
      { id: "dodge", dabs: [] },
      { id: "burn", dabs: [] },
    ]);
    expect(rig.params()[PARAM.painted]).toBe(0);
    expect(rig.commits).toEqual(["Clear Burn"]);
  });

  it("pads its body as the core panels do", () => {
    const { container } = mount();
    expect((container.firstElementChild as HTMLElement).style.padding).toBe("12px");
  });

  it("shows core's tip picker and brush controls while it is on, with Show mask beside Erase", () => {
    mount();
    expect(rig.brushControls()).toBeNull();
    expect(rig.tipPicker()).toBeNull();
    fireEvent.click(screen.getByText("Paint"));
    expect(rig.brushControls()?.settings).toEqual({ size: 0.07, feather: 0.4, opacity: 0.9, flow: 0.8 });
    expect(rig.brushControls()?.erase).toBe(false);
    expect(rig.tipPicker()?.value).toBeNull();
    expect(screen.getByText("Show mask")).toBeTruthy();
    fireEvent.click(screen.getByText("Done"));
    expect(rig.brushControls()).toBeNull();
    expect(rig.tipPicker()).toBeNull();
  });

  it("offers the registered tips and stamps the one picked", () => {
    mount();
    const fog = { id: "fog", label: "Fog", alpha: { width: 1, height: 1, data: new Uint8Array([255]) } };
    fireEvent.click(screen.getByText("Paint"));
    expect(rig.tipPicker()?.roundTitle).toBe("Round. Install Texture Brushes for fog, cloud and other brushes");
    act(() => rig.setTips([fog]));
    expect(rig.tipPicker()?.tips).toEqual([fog]);
    expect(rig.tipPicker()?.roundTitle).toBe("Round");
    act(() => rig.tipPicker()?.onChange("fog", fog));
    expect(store().getState().tip).toBe("fog");
    expect(rig.tipPicker()?.value).toBe("fog");
    act(() => rig.tipPicker()?.onChange(null, null));
    expect(store().getState().tip).toBeNull();
  });

  it("shows a tip no longer registered as the round brush", () => {
    mount();
    act(() => store().getState().setTip("gone"));
    fireEvent.click(screen.getByText("Paint"));
    expect(rig.tipPicker()?.value).toBeNull();
  });

  it("sets the brush from its controls and previews the size while one is dragged", () => {
    mount();
    fireEvent.click(screen.getByText("Paint"));
    const controls = () => {
      const c = rig.brushControls();
      if (!c) throw new Error("no brush controls");
      return c;
    };
    act(() => {
      controls().onChange({ ...controls().settings, size: 0.2 });
      controls().onPreview?.(true);
    });
    expect(store().getState().brushSize).toBeCloseTo(0.2, 9);
    expect(store().getState().brushPreview).toBe(true);
    act(() => controls().onPreview?.(false));
    expect(store().getState().brushPreview).toBe(false);
    expect(rig.commits).toEqual([]);
  });

  it("switches Erase and Show mask", () => {
    mount();
    fireEvent.click(screen.getByText("Paint"));
    act(() => rig.brushControls()?.onEraseChange?.(true));
    expect(store().getState().brushErase).toBe(true);
    const showMask = screen.getByText("Show mask").querySelector("input") as HTMLInputElement;
    expect(showMask.checked).toBe(false);
    fireEvent.click(showMask);
    expect(store().getState().showMask).toBe(true);
  });

  it("turns the brush off when another tool takes the canvas", () => {
    mount();
    fireEvent.click(screen.getByText("Paint"));
    act(() => rig.takeCanvas());
    expect(store().getState().armed).toBe(false);
  });

  it("names no other program anywhere it shows", () => {
    const { container } = mount();
    fireEvent.click(screen.getByText("Paint"));
    const text = `${container.textContent ?? ""} ${[...container.querySelectorAll("[title]")].map((el) => el.getAttribute("title")).join(" ")}`;
    for (const name of ["Photoshop", "Lightroom", "darktable", "GIMP", "Capture One"]) expect(text).not.toContain(name);
  });
});
