// Dodge & Burn — a Safelight extension.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 or later;
// see LICENSE.

// The Develop panel: what the next stroke does (Dodge or Burn, its Range and
// its Exposure), the brush row (Paint or Done, Clear), and while the brush is
// on, core's tip picker and brush controls with Show mask beside Erase. None
// of the stroke settings touch the photo: each stroke keeps the ones it was
// painted with.

import { brushPatch, officialBrush } from "./brush";
import { RANGES, type Range } from "./model";
import { EXPOSURE, MODES, PAINT_ACTION_ID, type Mode } from "./params";
import { clearLayer, readLayers } from "./persistence";
import { React, api } from "./rt";
import type { SegmentedOption } from "./safelight";
import { store } from "./store";

const MODE_OPTIONS: Record<Mode, SegmentedOption> = {
  dodge: { value: "dodge", label: "Dodge", title: "Lighten where you paint" },
  burn: { value: "burn", label: "Burn", title: "Darken where you paint" },
};

const RANGE_OPTIONS: Record<Range, SegmentedOption> = {
  shadows: { value: "shadows", label: "Shadows", title: "Strokes act most on the dark tones and fade out toward the light ones" },
  midtones: { value: "midtones", label: "Midtones", title: "Strokes act most on the middle tones and leave black and white alone" },
  highlights: { value: "highlights", label: "Highlights", title: "Strokes act most on the light tones and fade out toward the dark ones" },
};

const EXPOSURE_TIP = "How far a stroke lightens or darkens its range, in stops. Each stroke keeps the value it was painted with";

const NO_TIPS_TITLE = "Round. Install Texture Brushes for fog, cloud and other brushes";

const pick = <T extends string>(list: readonly T[], value: string): T | undefined => list.find((x) => x === value);

export function DodgeBurnPanel() {
  const { Slider } = api.components;
  const { BrushControls, BrushTipPicker } = api.develop;
  const { Button, SegmentedControl, Toggle, Row, Stack } = api.ui;
  const paramBag = api.stores.useDevelopStore((s) => s.paramBag);
  const brush = store()((s) => s);
  const { armed, mode, range, exposure, showMask } = brush;
  const tips = api.develop.useBrushTips();
  const held = api.develop.useCanvasToolHeld();

  // Another tool took the canvas (crop, masks, heal): the brush goes off.
  React.useEffect(() => {
    if (armed && !held) store().getState().setArmed(false);
  }, [armed, held]);

  const painted = readLayers(paramBag)[mode].some((d) => !d.erase);
  const combo = api.keybindings.getBinding(PAINT_ACTION_ID);
  // A tip that is no longer registered (its extension is off) shows as Round.
  const pickedTip = tips.find((t) => t.id === brush.tip) ?? null;

  return (
    <Stack gap={6} style={{ padding: 12 }}>
      <SegmentedControl
        size="sm"
        value={mode}
        options={MODES.map((m) => MODE_OPTIONS[m])}
        onChange={(v) => {
          const next = pick(MODES, v);
          if (next) store().getState().setMode(next);
        }}
      />
      <SegmentedControl
        size="sm"
        value={range}
        options={RANGES.map((r) => RANGE_OPTIONS[r])}
        onChange={(v) => {
          const next = pick(RANGES, v);
          if (next) store().getState().setRange(next);
        }}
      />
      <Slider
        label="Exposure (EV)"
        title={EXPOSURE_TIP}
        value={exposure}
        min={EXPOSURE.min}
        max={EXPOSURE.max}
        step={EXPOSURE.step}
        defaultValue={EXPOSURE.default}
        onChange={(v: number) => store().getState().setExposure(v)}
      />
      <Row gap={6} style={{ marginTop: "4px" }}>
        <Button
          size="sm"
          active={armed}
          title={combo ? `Paint onto the photo (${combo})` : "Paint onto the photo"}
          onClick={() => store().getState().toggleArmed()}
        >
          {armed ? "Done" : "Paint"}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={!painted}
          title={`Remove every ${mode} stroke`}
          onClick={() => void clearLayer(mode)}
        >
          Clear
        </Button>
      </Row>
      {armed ? (
        <>
          <BrushTipPicker
            tips={tips}
            value={pickedTip?.id ?? null}
            roundTitle={tips.length === 0 ? NO_TIPS_TITLE : "Round"}
            onChange={(id) => store().getState().setTip(id)}
          />
          <BrushControls
            settings={officialBrush(brush)}
            onChange={(next) => store().getState().setBrush(brushPatch(next))}
            onPreview={(on) => store().getState().setBrushPreview(on)}
            erase={brush.brushErase}
            onEraseChange={(brushErase) => store().getState().setBrush({ brushErase })}
            extras={<Toggle checked={showMask} onChange={(v: boolean) => store().getState().setShowMask(v)} label="Show mask" />}
          />
        </>
      ) : null}
    </Stack>
  );
}
