// Dodge & Burn — a Safelight extension.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 or later;
// see LICENSE.

// The canvas tool held while the brush is on (DODGE_BURN_TOOL), so crop,
// masks and heal never paint at the same time. It captures the pointer, maps
// it to source-UV through the overlay's mapping, stamps dabs into the mode's
// layer at the official brush's spacing (or the picked tip's, scattered,
// counted and jittered as the tip says, through core's tip helpers) with the
// stroke's Range and Exposure in their colour, and commits one history entry
// per stroke. It draws the official brush ring, a centred reference ring
// while a brush slider is dragged, and, with Show mask on, core's tint of the
// mode's painted area. Ctrl, Cmd or Space held hands the pointer to the
// canvas's pan and zoom: core does that for a zoomable tool.

import type { PointerEvent as ReactPointerEvent } from "react";
import { brushPatch, dabStyle, makeDab, officialBrush, resolveTip, type Dab, type DabStyle, type Point } from "./brush";
import { strokeColour, type Rgb } from "./model";
import { PARAM, type Mode } from "./params";
import { appendDabs, endStroke, parseLayers } from "./persistence";
import { React, api } from "./rt";
import type { BrushTipContribution, CanvasTool } from "./safelight";
import { store, type BrushState } from "./store";

/** What a stroke keeps from its first dab: the layer it paints, whether it
 *  erases, its colour and its tip. */
interface Stroke {
  last: Point;
  mode: Mode;
  erase: boolean;
  colour: Rgb;
  tip: BrushTipContribution | null;
}

/** A stroke started now at `p`, with Alt held or not, and its first dab's style. */
function startStroke(s: BrushState, p: Point, altKey: boolean): { stroke: Stroke; style: DabStyle } {
  const tip = resolveTip(s.tip, api.develop.brushTips());
  const colour = strokeColour(s.range, s.exposure);
  const style = dabStyle(s, colour, tip, altKey);
  return { stroke: { last: p, mode: s.mode, erase: style.erase, colour, tip }, style };
}

export function DodgeBurnOverlay() {
  const dev = api.stores.useDevelopStore;
  const armed = store()((s) => s.armed);
  const mode = store()((s) => s.mode);
  const showMask = store()((s) => s.showMask);
  const brushSize = store()((s) => s.brushSize);
  const brushFeather = store()((s) => s.brushFeather);
  const brushErase = store()((s) => s.brushErase);
  const brushPreview = store()((s) => s.brushPreview);
  const tipId = store()((s) => s.tip);
  const tips = api.develop.useBrushTips();
  const photoId = dev((s) => s.photoId);
  const layersValue = dev((s) => s.paramBag[PARAM.layers]);
  const { rect, toImage, toScreen, radiusToScreen, imageAspect: aspect } = api.develop.useDevelopOverlay();
  // One list per bag value, so core's tint draws only the dabs a stroke adds.
  const layers = React.useMemo(() => parseLayers(layersValue), [layersValue]);
  // A tip has no feather, so its brush shows the one ring.
  const feathered = !tips.some((t) => t.id === tipId);

  const [alt, setAlt] = React.useState(false);
  const [pointer, setPointer] = React.useState<Point | null>(null);
  const stroke = React.useRef<Stroke | null>(null);
  const lastPoint = React.useRef<Point | null>(null);

  const visible = armed && !!rect && !!photoId && !!toImage && !!toScreen && !!radiusToScreen;

  React.useEffect(() => {
    if (!visible) return;
    return api.develop.setCanvasCursor("crosshair", { priority: 20 });
  }, [visible]);

  // A photo switch mid-stroke must not carry the stroke, or a Shift+click
  // line, over to the next photo.
  React.useEffect(() => {
    stroke.current = null;
    lastPoint.current = null;
  }, [photoId]);

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!visible || e.button !== 0 || !toImage) return;
    const at = api.develop.framePoint(e.currentTarget, e.clientX, e.clientY);
    const p = toImage(at.x, at.y);
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const started = startStroke(store().getState(), p, e.altKey);
    const tip = started.stroke.tip?.brush;
    const { lineDabs, tipDabs, tipSpacing } = api.develop.brush;
    const from = lastPoint.current;
    const stamped: Dab[] =
      e.shiftKey && from
        ? lineDabs(from, p, started.style, aspect, tipSpacing(tip)).flatMap((d) =>
            tipDabs(d, tip, { x: p.x - from.x, y: p.y - from.y }, aspect, Math.random),
          )
        : tipDabs(makeDab(p, started.style, true), tip, { x: 0, y: 0 }, aspect, Math.random);
    appendDabs(started.stroke.mode, stamped);
    lastPoint.current = p;
    stroke.current = started.stroke;
    setPointer(at);
  };

  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!visible || !toImage) return;
    const at = api.develop.framePoint(e.currentTarget, e.clientX, e.clientY);
    setPointer(at);
    setAlt(e.altKey);
    const s = stroke.current;
    if (!s) return;
    const p = toImage(at.x, at.y);
    const brush = store().getState();
    const tip = s.tip?.brush;
    const { shouldStamp, tipDabs, tipSpacing } = api.develop.brush;
    if (!shouldStamp(s.last, p, brush.brushSize, aspect, tipSpacing(tip))) return;
    const heading = { x: p.x - s.last.x, y: p.y - s.last.y };
    appendDabs(s.mode, tipDabs(makeDab(p, dabStyle(brush, s.colour, s.tip, s.erase), false), tip, heading, aspect, Math.random));
    s.last = p;
    lastPoint.current = p;
  };

  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const s = stroke.current;
    if (!s) return;
    stroke.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    void endStroke(s.mode, s.erase);
  };

  if (!visible) return null;

  return (
    <div
      data-testid="dodge-and-burn-overlay"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onPointerLeave={() => {
        if (!stroke.current) setPointer(null);
      }}
      style={{
        position: "absolute",
        inset: 0,
        touchAction: "none",
        overflow: "hidden",
      }}
    >
      {showMask ? <api.develop.BrushMaskTint dabs={layers[mode]} /> : null}
      <api.develop.BrushCursor
        at={brushPreview ? "centre" : pointer}
        size={brushSize}
        feather={feathered ? brushFeather : 0}
        erase={alt || brushErase}
      />
    </div>
  );
}

/** Steps the brush by `action` (one of Develop's brush shortcuts) when `run`;
 *  whether it is one. */
function takeAction(action: string, run: boolean): boolean {
  const step = api.develop.brush.step(action, officialBrush(store().getState()));
  if (!step) return false;
  if (run) store().getState().setBrush(brushPatch({ [step.key]: step.value }));
  return true;
}

/** The tool held while the brush is on. Develop's brush shortcuts set the
 *  brush; Escape turns it off. */
export const DODGE_BURN_TOOL: CanvasTool = {
  overlay: DodgeBurnOverlay,
  zoomable: true,
  onEscape: () => store().getState().setArmed(false),
  onAction: (action) => takeAction(action, true),
  wants: (action) => takeAction(action, false),
};
