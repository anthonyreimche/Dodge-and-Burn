// Dodge & Burn — a Safelight extension.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 or later;
// see LICENSE.

// Writes to the photo's edit. Everything goes through the develop store's
// param bag, which gives undo and redo, the sidecar, photo switches and paste
// settings for free; core bakes the paint layers per render, so thumbnails
// and exports draw the strokes as the view does. A stroke writes live and
// commits once, at its end.

import type { Dab } from "./brush";
import { MODES, PARAM, type Mode } from "./params";
import { api } from "./rt";
import type { PaintLayer } from "./safelight";

/** Each mode's strokes, as its layer's dabs. */
export type Layers = Record<Mode, Dab[]>;

const NAME: Record<Mode, string> = { dodge: "Dodge", burn: "Burn" };

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

// The bag comes back from sidecar JSON, so a dab is checked field by field.
function isDab(value: unknown): value is Dab {
  if (typeof value !== "object" || value === null) return false;
  const d = value as Partial<Record<keyof Dab, unknown>>;
  return (
    finite(d.x) &&
    finite(d.y) &&
    finite(d.radius) &&
    finite(d.feather) &&
    finite(d.opacity) &&
    finite(d.flow) &&
    typeof d.erase === "boolean" &&
    Array.isArray(d.color) &&
    d.color.length === 3 &&
    d.color.every(finite)
  );
}

function layerDabs(list: readonly unknown[], mode: Mode): Dab[] {
  const layer = list.find((l): l is { id: unknown; dabs: unknown } => typeof l === "object" && l !== null && "id" in l && l.id === mode);
  const dabs = layer && "dabs" in layer ? layer.dabs : undefined;
  return Array.isArray(dabs) && dabs.every(isDab) ? dabs : [];
}

/** The strokes of the layers' bag entry, a mode's empty where its layer is
 *  missing or malformed. */
export function parseLayers(value: unknown): Layers {
  const list = Array.isArray(value) ? value : [];
  return { dodge: layerDabs(list, "dodge"), burn: layerDabs(list, "burn") };
}

export function readLayers(bag: Readonly<Record<string, unknown>>): Layers {
  return parseLayers(bag[PARAM.layers]);
}

/** Whether either layer holds any paint: erase strokes alone paint nothing,
 *  and leave the stage dormant. */
export const hasPaint = (layers: Layers): boolean => MODES.some((m) => layers[m].some((d) => !d.erase));

/** The bag entries for `layers`, dodge first: new arrays each time, which is
 *  what tells the renderer to bake them again. */
export function layersPatch(layers: Layers): Record<string, unknown> {
  const list: PaintLayer[] = MODES.map((id) => ({ id, dabs: [...layers[id]] }));
  return { [PARAM.layers]: list, [PARAM.painted]: hasPaint(layers) ? 1 : 0 };
}

function develop() {
  return api.stores.useDevelopStore.getState();
}

/** Appends a stroke's dabs to `mode`'s layer live, with no history entry. */
export function appendDabs(mode: Mode, dabs: readonly Dab[]): void {
  const d = develop();
  const layers = readLayers(d.paramBag);
  d.setDynParams(layersPatch({ ...layers, [mode]: [...layers[mode], ...dabs] }));
}

/** Ends a stroke as one undo step, named for its mode and whether it erased. */
export function endStroke(mode: Mode, erase: boolean): Promise<void> {
  return develop().commitEdit(erase ? `Erase ${NAME[mode]}` : `${NAME[mode]} Stroke`, { detail: `${NAME[mode]} layer` });
}

export async function clearLayer(mode: Mode): Promise<void> {
  const d = develop();
  d.setDynParams(layersPatch({ ...readLayers(d.paramBag), [mode]: [] }));
  await d.commitEdit(`Clear ${NAME[mode]}`, { detail: `${NAME[mode]} layer` });
}

/** The panel's reset: both modes' strokes cleared. */
export async function resetAll(): Promise<void> {
  const d = develop();
  d.setDynParams(layersPatch({ dodge: [], burn: [] }));
  await d.commitEdit("Reset Dodge & Burn", { detail: "Both layers" });
}
