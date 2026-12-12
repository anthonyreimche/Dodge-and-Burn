# Dodge & Burn

A Safelight extension for dodging and burning: paint straight onto the photo to lighten (dodge) or darken (burn) it. There is no mask to make first. Each stroke acts on the tones you choose, shadows, midtones or highlights, by the exposure you set, and keeps those settings after you change them for the next stroke.

## Using it

1. Open the **Dodge & Burn** panel in Develop.
2. Choose **Dodge** or **Burn**, the **Range** the stroke acts on (**Shadows**, **Midtones** or **Highlights**) and its **Exposure (EV)** in stops.
3. Click **Paint** (or press **Shift+D**) and paint over the photo.
4. Change the settings between strokes as you like: every stroke keeps the ones it was painted with.
5. Click **Done** (or press **Esc**) to put the brush away.

### The settings

- **Dodge** lightens where you paint; **Burn** darkens.
- **Range** sets which tones a stroke acts on. **Shadows** acts most on the dark tones and fades out toward white; **Highlights** acts most on the light tones and fades out toward black; **Midtones** acts most on the middle tones and leaves black and white alone. Tones in between get a share, so a stroke never leaves a hard edge between tones.
- **Exposure (EV)** is how far a stroke moves its range, in stops, from 0.05 to 2. One stop doubles the light (dodge) or halves it (burn) where the stroke covers fully and its range is at full strength.

### The brush

While the brush is on, the panel shows the brush tips, then **Size**, **Feather**, **Opacity** and **Flow**, an **Erase** switch and **Show mask**. Pick a brush tip any installed extension offers (Texture Brushes, for example) to paint with its shape and its own spacing, scatter, count and jitter, or the round brush. Develop's brush shortcuts work as they do for masks: **[** and **]** change the size, **Shift+[** and **Shift+]** the feather, **,** and **.** the opacity, **Shift+,** and **Shift+.** the flow. Hold **Alt** to erase, and **Shift+click** to paint a straight line from the last point. Hold **Space** or **Ctrl** to pan and zoom while the brush is on.

**Show mask** tints the area painted in the chosen mode (Dodge or Burn) in red. Erase works on the chosen mode's strokes too. **Clear** removes every stroke of the chosen mode; the panel's reset removes both.

## How strokes combine

- Dodge strokes and burn strokes add up in stops: where an equal dodge and burn overlap, they cancel.
- Strokes of the same mode lie over each other like paint. Painting over a spot again with the same settings builds it up toward that stroke's Exposure, the way Opacity and Flow build up any brush, but never past it. Where a later stroke covers an earlier one, its Range and Exposure take over in proportion to how much it covers; a stroke of another Range on top keeps both ranges, each in its share, rather than mixing them into a third.

## Things to know

- The strokes are saved with each photo's edit, so they come back when you reopen it, undo and redo step through them (one step per stroke), and thumbnails and exports show them. Presets leave them out, because strokes belong to one photo. Copy and paste settings carries them with the other extension settings.
- The brush size is a share of the photo, not of the screen, so strokes look the same at any zoom and in an export of any size.
- The strokes act in scene-linear light after Develop's own exposure and white balance, as an exposure change: every channel moves alike, so colours keep their hue. Highlights above white and colours outside sRGB are kept.
- A photo with nothing painted costs nothing to render.

## Languages

From 1.1.0, on Safelight 3.2.11 or newer, the panel and its shortcut's name follow Safelight's language: English, French, German, Simplified Chinese and Traditional Chinese. The translations are in `locales/`, keyed by the English text. Undo's step names stay in English, because they are saved with the edit.

## Licence

GPL-3.0-or-later. See `LICENSE`.
