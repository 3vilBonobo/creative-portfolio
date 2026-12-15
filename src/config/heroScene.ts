// Native coordinates of the supplied wide composition. Every plate, SVG and
// interaction uses this same frame; no foreground colour masks are needed.
import { assetUrl } from "../services/assetUrl";

export const HERO_SCENE = {
  width: 1672,
  height: 941,
  day: assetUrl("/hero/loft-v2/day.png"),
  goldenHour: assetUrl("/hero/loft-v2/golden-hour.png"),
  night: assetUrl("/hero/loft-v2/night.png"),
  arcade: assetUrl("/hero/loft-v2/arcade.png"),
  skyMask: assetUrl("/hero/loft-v2/sky-mask.svg"),
  weatherMask: assetUrl("/hero/loft-v2/weather-mask.svg"),
} as const;
