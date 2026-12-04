# Desktop Artwork Dimensions and Ultrawide Plan

## Scope

This handover covers the shipped desktop background artwork for Floors 04 through 00, scene transitions, hero time plates, exterior weather views, and masks. Mobile-specific artwork and interactive object assets are excluded.

## Current Desktop Canvases

| Area | Current runtime canvas or source family | Time and weather coverage | Ultrawide recommendation |
| --- | --- | --- | --- |
| Floor 04 Hero | 1672 x 941 shared hero canvas | Day, golden-hour source, night; separate dawn/day/golden-hour/dusk/night exterior layers; sunny, cloudy, sunset, dusk, night exterior views | Export a 2560 x 941 companion plate, retaining the existing 1672 x 941 composition in the central safe area. Extend only the ceiling, side walls, shelves, and distant city; keep desk, person, window mullions, masks, and hotspots in the central canvas. |
| Floor 03 About | v004 desktop source and mapped corridor layers | Static desktop corridor plus mask and portrait aperture assets | Export a 2560 px-wide desktop source at the same source aspect ratio. Extend wall texture and corridor architecture, leaving portrait/aperture geometry unchanged within the central safe area. |
| Floor 02 Projects | Desktop wall base, continuation, light spill, and emission plates | Desktop and mobile sets | Export 2560 px-wide base and continuation plates together. Re-render spill and emission overlays at identical dimensions and preserve their shared alignment. |
| Floor 01 Experience | Desktop wall base, continuation, spill, emission, and ceiling passes | Desktop, tablet, mobile sets | Export a 2560 px-wide base/continuation set and every matching light pass from the same camera. Do not stretch individual lighting passes independently. |
| Floor 00 Contact | 1448 x 814 desktop 16:9 family and 1916 x 821 ultrawide family | Day and night for desktop, tablet, mobile, and ultrawide | The supplied ultrawide family is the correct large-screen source. Keep 1916 x 821 as the minimum master; preferred future master is 2560 x 1096 while preserving the doorway, panel, and sky-mask coordinates. |
| Transitions | Universal transition plates | Four transitions plus concrete upper/lower texture plates | Export 2560 px-wide transition plates only if side gutters are visible after the floor masters are updated. Keep transition anchors centered. |

## Recommended Delivery Sizes

Use a 2560 px-wide master for new desktop-ultrawide artwork. This covers common 21:9 displays without enlarging the active scene above its native scale. Preserve the current centre composition as a 1672 px-wide safe region for Floor 04 and as the current desktop source region for the other floors. Provide WebP delivery files at 2560 px width; retain PNG only where alpha is required and SVG for masks.

## Alignment Rules

1. Every plate in a floor family must share exactly the same pixel dimensions and camera framing.
2. Generate masks, light passes, weather overlays, and hit areas from the same master canvas as their background.
3. Extend environmental material at the sides only. Do not move foreground subjects, interface overlays, window frames, or interactive hotspots.
4. Keep the current desktop master files. Add new ultrawide variants and switch at a wide-screen media query rather than scaling one source beyond its intended framing.
5. Verify at 1920 x 1080, 2560 x 1080, and 3440 x 1440 before replacing a runtime plate.

## Package Contents

The accompanying ZIP is organized by floor and includes the existing desktop environment families, transitions, hero plates/layers/exterior views, and weather/mask assets. It is source material for creating aligned ultrawide variants; it does not alter production artwork.
