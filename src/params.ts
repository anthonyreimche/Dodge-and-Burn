// Dodge & Burn — a Safelight extension.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 or later;
// see LICENSE.

// Ids, the photo's edit keys and the Exposure slider. The strokes live in the
// photo's param bag under "{STAGE_ID}.{key}"; the brush and the next stroke's
// settings are session state (store.ts), not part of the edit.

export const EXT_ID = "dodge-and-burn";
export const STAGE_ID = `${EXT_ID}.tone`;
export const PANEL_ID = `${EXT_ID}.panel`;
export const PAINT_ACTION_ID = `${EXT_ID}.paint`;

/** What a stroke does. Each mode's strokes are one layer of the paint
 *  texture, in this order: dodge is layer 0, burn layer 1. */
export type Mode = "dodge" | "burn";
export const MODES: readonly Mode[] = ["dodge", "burn"];

/** The paint layers (a PaintLayer per mode, core bakes them per render) and
 *  the switch that is 1 while they hold any paint: the stage is dormant at 0. */
export const LAYERS_KEY = "layers";
export const PAINTED_KEY = "painted";

export const PARAM = {
  layers: `${STAGE_ID}.${LAYERS_KEY}`,
  painted: `${STAGE_ID}.${PAINTED_KEY}`,
} as const;

/** The Exposure slider, in stops. */
export const EXPOSURE = { min: 0.05, max: 2, step: 0.05, default: 0.5 } as const;

/** A typed or dragged Exposure on the slider's range and step. */
export function snapExposure(value: number): number {
  if (!Number.isFinite(value)) return EXPOSURE.default;
  const held = Math.min(EXPOSURE.max, Math.max(EXPOSURE.min, value));
  return Math.round(held / EXPOSURE.step) / Math.round(1 / EXPOSURE.step);
}
