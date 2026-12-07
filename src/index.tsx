// Dodge & Burn — a Safelight extension.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 or later;
// see LICENSE.

// Dodging and burning painted straight onto the photo. The stage (stage.ts)
// lightens or darkens each pixel by the strokes over it; the panel
// (Panel.tsx) holds what the next stroke does and the brush; the overlay
// (Overlay.tsx) is the canvas tool held while the brush is on, and paints the
// strokes into the photo's paint layers, which core bakes per render.

import { DODGE_BURN_TOOL } from "./Overlay";
import { DodgeBurnPanel } from "./Panel";
import { EXT_ID, PAINT_ACTION_ID, PANEL_ID, STAGE_ID } from "./params";
import { resetAll } from "./persistence";
import { initRuntime } from "./rt";
import type { SafelightAPI } from "./safelight";
import { buildStage } from "./stage";
import { initStore, store } from "./store";

export { EXT_ID, PANEL_ID };

// Null until activate() runs.
let activeHost: SafelightAPI | null = null;
let unfollow: (() => void) | null = null;

export function activate(host: SafelightAPI): void {
  initRuntime(host);
  initStore();
  activeHost = host;
  host.registerProcessingStage(buildStage());

  // The brush on holds the canvas; off lets it go.
  unfollow = store().subscribe((s, prev) => {
    if (s.armed !== prev.armed) host.develop.setCanvasTool(s.armed ? DODGE_BURN_TOOL : null);
  });

  host.registerKeybinding({
    id: PAINT_ACTION_ID,
    label: "Paint dodge and burn",
    category: "Develop",
    defaultCombo: "Shift+D",
    handler: () => {
      if (host.navigation.current() === "develop" && host.stores.useDevelopStore.getState().photoId) store().getState().toggleArmed();
    },
  });

  host.registerPanel({
    id: PANEL_ID,
    title: "Dodge & Burn",
    component: DodgeBurnPanel,
    defaultDock: { module: "develop", direction: "right", width: 250 },
    modules: ["develop"],
    onReset: () => void resetAll(),
  });
}

export function deactivate(): void {
  const host = activeHost;
  if (!host) return;
  activeHost = null;
  // The host sweeps the panel, shortcut, canvas tool and stage itself; this
  // drops the brush so a re-enable starts clean. A throw here would skip that
  // sweep, so a failure is logged instead.
  try {
    store().getState().setArmed(false);
    unfollow?.();
    unfollow = null;
    host.develop.setCanvasTool(null);
    host.unregisterProcessingStage(STAGE_ID);
  } catch (err) {
    console.warn("[dodge-and-burn] deactivate failed:", err);
  }
}
