// Dodge & Burn in the interface's language (Safelight 3.2.11, #326). Its text
// is keyed by the English: the panel reads it through api.i18n, and what it
// registers (the panel's title, the shortcut's label) Safelight translates
// under the same keys. Every locale file translates every key the extension
// shows.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import * as React from "react";
import { afterEach, describe, expect, it } from "vitest";
import manifest from "../safelight.json";
import { activate, deactivate } from "../src/index";
import { DodgeBurnPanel } from "../src/Panel";
import { store } from "../src/store";
import { fakeApi } from "./support/fake-api";

const LOCALES = join(dirname(fileURLToPath(import.meta.url)), "..", "locales");
const locale = (code: string): Record<string, string> => JSON.parse(readFileSync(join(LOCALES, `${code}.json`), "utf8"));
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

const fog = { id: "fog", label: "Fog", alpha: { width: 1, height: 1, data: new Uint8Array([255]) } };

afterEach(() => {
  cleanup();
  deactivate();
});

/** Every key Dodge & Burn shows: what it registers, and what its panel asks
 *  for in each mode, with the brush off and on, with and without tips and a
 *  shortcut. */
function shownKeys(): Set<string> {
  const keys = new Set<string>([manifest.name]);
  const rig = fakeApi();
  activate(rig.api);
  for (const p of rig.panels) keys.add(p.title);
  for (const k of rig.keybindings) keys.add(k.label);
  render(<DodgeBurnPanel />);
  act(() => store().getState().setMode("burn"));
  fireEvent.click(screen.getByText("Paint"));
  act(() => rig.setTips([fog]));
  cleanup();
  rig.keybindings.length = 0;
  render(<DodgeBurnPanel />);
  for (const k of rig.asked) keys.add(k);
  return keys;
}

describe("Dodge & Burn in other languages", () => {
  it("declares the languages it ships, and needs the Safelight that reads them", () => {
    const files = readdirSync(LOCALES).map((f) => f.replace(/\.json$/, "")).sort();
    expect([...manifest.languages.available].sort()).toEqual(files);
    expect(manifest.minAppVersion).toBe("3.2.11");
  });

  it("translates every key it shows, in every language, with the same placeholders", () => {
    const keys = [...shownKeys()].sort();
    for (const code of manifest.languages.available) {
      const table = locale(code);
      expect(keys.filter((k) => !(k in table)), `${code} is missing`).toEqual([]);
      expect(Object.keys(table).filter((k) => !keys.includes(k)), `${code} has unused`).toEqual([]);
      for (const k of keys) expect(placeholders(table[k]), `${code} ${k}`).toEqual(placeholders(k));
    }
  });

  it("labels the stroke settings and the brush row in the language in use", () => {
    const fr = locale("fr");
    const rig = fakeApi({}, { language: "fr", messages: fr });
    activate(rig.api);
    const { container } = render(<DodgeBurnPanel />);
    expect(screen.getByText(fr.Dodge).getAttribute("title")).toBe(fr["Lighten where you paint"]);
    expect(screen.getByText(fr.Midtones)).toBeTruthy();
    expect(rig.sliders(container)[0].label).toBe(fr["Exposure (EV)"]);
    const paint = screen.getByText(fr.Paint);
    expect(paint.getAttribute("title")).toBe(fr["Paint onto the photo ({shortcut})"].replace("{shortcut}", "Shift+D"));
    expect(screen.getByText(fr.Clear).getAttribute("title")).toBe(fr["Remove every dodge stroke"]);
    fireEvent.click(paint);
    expect(screen.getByText(fr["Show mask"])).toBeTruthy();
    expect(rig.tipPicker()?.roundTitle).toBe(fr["Round. Install Texture Brushes for fog, cloud and other brushes"]);
  });
});
