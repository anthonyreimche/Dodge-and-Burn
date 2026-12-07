// Dodge & Burn — a Safelight extension.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 or later;
// see LICENSE.

// Session state: whether the brush is on, its settings and tip, what the next
// stroke does (mode, Range, Exposure) and whether the painted area is shown.
// Not part of the photo's edit: each stroke keeps its own settings in its
// dabs (persistence.ts).

import type { BrushSettings } from "./brush";
import type { Range } from "./model";
import { EXPOSURE, snapExposure, type Mode } from "./params";
import { api } from "./rt";
import type { AppStore } from "./safelight";

export interface BrushState extends BrushSettings {
  armed: boolean;
  mode: Mode;
  range: Range;
  /** In stops, on the Exposure slider's range and step. */
  exposure: number;
  /** The picked brush tip's id, or null for the round brush. */
  tip: string | null;
  /** Tint the painted area of the shown mode on the canvas while the brush is on. */
  showMask: boolean;
  /** A brush slider is being dragged: the overlay shows the brush at the
   *  view's centre. */
  brushPreview: boolean;
  setArmed(v: boolean): void;
  toggleArmed(): void;
  setMode(mode: Mode): void;
  setRange(range: Range): void;
  setExposure(ev: number): void;
  setTip(id: string | null): void;
  setShowMask(v: boolean): void;
  setBrush(patch: Partial<BrushSettings>): void;
  setBrushPreview(v: boolean): void;
}

let instance: AppStore<BrushState> | null = null;

export function initStore(): AppStore<BrushState> {
  instance = api.stores.create<BrushState>()((set) => ({
    brushSize: api.develop.brush.defaults.size,
    brushFeather: api.develop.brush.defaults.feather,
    brushOpacity: api.develop.brush.defaults.opacity,
    brushFlow: api.develop.brush.defaults.flow,
    brushErase: false,
    armed: false,
    mode: "dodge",
    range: "midtones",
    exposure: EXPOSURE.default,
    tip: null,
    showMask: false,
    brushPreview: false,
    setArmed: (armed) => set({ armed }),
    toggleArmed: () => set((s) => ({ armed: !s.armed })),
    setMode: (mode) => set({ mode }),
    setRange: (range) => set({ range }),
    setExposure: (ev) => set({ exposure: snapExposure(ev) }),
    setTip: (tip) => set({ tip }),
    setShowMask: (showMask) => set({ showMask }),
    setBrush: (patch) => set(patch),
    setBrushPreview: (brushPreview) => set({ brushPreview }),
  }));
  return instance;
}

export function store(): AppStore<BrushState> {
  if (!instance) throw new Error("[dodge-and-burn] store used before activate()");
  return instance;
}
