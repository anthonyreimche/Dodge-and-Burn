// Dodge & Burn — a Safelight extension.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 or later;
// see LICENSE.

// The brush's dabs: captured in source-UV with the brush settings and the
// stroke's colour (its Range and Exposure, model.ts) frozen at paint time.
// Core's brush helpers space them and lay Shift+click lines; the first dab of
// each stroke carries `strokeStart`, so core caps each stroke's opacity on its
// own and stacks the strokes. A picked brush tip, any extension's, is named on
// that first dab; core's tip helpers lay the stroke by the tip's own settings
// (spacing, scatter, count, jitter, angle) and core stamps its shape.

import type { Rgb } from "./model";
import type { BrushSettings as OfficialBrush, BrushTipContribution, PaintDab } from "./safelight";

export interface Point {
  x: number;
  y: number;
}

/** The brush a dab is stamped with: size is a radius in image-height units,
 *  the rest 0 to 1. */
export interface BrushSettings {
  brushSize: number;
  brushFeather: number;
  brushOpacity: number;
  brushFlow: number;
  brushErase: boolean;
}

export interface Dab extends PaintDab {
  opacity: number;
  flow: number;
}

/** The tip to stamp: the one named `id` while something still registers it,
 *  otherwise null, the round brush (the id is kept for when its extension is
 *  back). */
export function resolveTip(id: string | null, tips: readonly BrushTipContribution[]): BrushTipContribution | null {
  return (id === null ? undefined : tips.find((t) => t.id === id)) ?? null;
}

export type DabStyle = Omit<Dab, "x" | "y" | "strokeStart">;

/** A dab of the brush, the stroke's colour and tip without its place, as
 *  core's lineDabs takes it. */
export function dabStyle(brush: BrushSettings, colour: Readonly<Rgb>, tip: BrushTipContribution | null, altKey: boolean): DabStyle {
  return {
    radius: brush.brushSize,
    erase: altKey || brush.brushErase,
    feather: brush.brushFeather,
    opacity: brush.brushOpacity,
    flow: brush.brushFlow,
    color: [colour[0], colour[1], colour[2]],
    ...(tip ? { tip: tip.id } : {}),
  };
}

/** A dab of `style` at `p`. Only a stroke's first dab names the tip; the
 *  stroke's other dabs take it from that one. */
export function makeDab(p: Point, style: DabStyle, strokeStart: boolean): Dab {
  const { tip, ...rest } = style;
  return {
    x: p.x,
    y: p.y,
    ...rest,
    color: [style.color[0], style.color[1], style.color[2]],
    ...(strokeStart ? { strokeStart: true, ...(tip === undefined ? {} : { tip }) } : {}),
  };
}

const STORE_KEY = { size: "brushSize", feather: "brushFeather", opacity: "brushOpacity", flow: "brushFlow" } as const;

/** The brush as core's brush controls and shortcuts hold it. */
export function officialBrush(s: BrushSettings): OfficialBrush {
  return { size: s.brushSize, feather: s.brushFeather, opacity: s.brushOpacity, flow: s.brushFlow };
}

/** The store patch for settings core's brush controls or shortcuts hand back. */
export function brushPatch(o: Partial<OfficialBrush>): Partial<BrushSettings> {
  const patch: Partial<BrushSettings> = {};
  for (const key of Object.keys(STORE_KEY) as (keyof OfficialBrush)[]) {
    const value = o[key];
    if (value !== undefined) patch[STORE_KEY[key]] = value;
  }
  return patch;
}
