import { computed, inject, onBeforeUnmount, onMounted, provide, readonly, ref, type InjectionKey, type Ref } from "vue";
import { WEATHER_CACHE_TTL_MS } from "../config/environment";
import { TIME_PHASES, WEATHER_CONDITIONS, type EnvironmentData, type EnvironmentSource, type EnvironmentState, type TimePhase, type WeatherCondition } from "../types/environment";
import { deriveTimePhase, formatAthensTime } from "../services/environmentMath";
import { fetchAthensWeather } from "../services/weatherService";
import { readWeatherCache, writeWeatherCache } from "../services/weatherCache";
import type { EffectIntensity } from "../services/weatherEffects";
import { HERO_LAYER_IDS, type HeroLayerId } from "../config/heroLayers";

import { CAT_SPOTS, getHourlyCat, type CatSpot, type CatPose } from "../config/heroCat";
import { isChristmasSeason } from "../services/christmasSeason";

const FALLBACK_DATA: EnvironmentData = { weatherCondition: "partlyCloudy", temperature: 27, apparentTemperature: 27, cloudCover: 35, precipitation: 0, rain: 0, windSpeed: 9, isDay: true, sunrise: null, sunset: null };

export type HeroCompositeMode = "layers" | "reference";
interface EnvironmentContext { now: Readonly<Ref<Date>>; catScene: Readonly<Ref<ReturnType<typeof getHourlyCat>>>; previewCatSpot: Ref<CatSpot | null>; previewCatPose: Ref<CatPose | null>; state: Readonly<Ref<EnvironmentState>>; timePhases: typeof TIME_PHASES; weatherConditions: typeof WEATHER_CONDITIONS; heroLayerIds: typeof HERO_LAYER_IDS; previewTimePhase: Ref<TimePhase | null>; previewWeather: Ref<WeatherCondition | null>; previewMoonPhase: Ref<number | null>; previewMoonProgress: Ref<number>; previewIntensity: Ref<EffectIntensity>; heroCompositeMode: Ref<HeroCompositeMode>; hiddenHeroLayers: Ref<HeroLayerId[]>; showExteriorMask: Ref<boolean>; showInteriorMask: Ref<boolean>; tintHeroLayers: Ref<boolean>; freezeParallax: Ref<boolean>; resetPreview: () => void }
const environmentKey: InjectionKey<EnvironmentContext> = Symbol("environment");

interface EnvironmentContext {
  christmasVisible: Readonly<Ref<boolean>>;
  previewChristmas: Ref<boolean | null>;
}

export function provideEnvironment() {
  const now = ref(new Date()); const data = ref<EnvironmentData>(FALLBACK_DATA);
  const previewChristmas = ref<boolean | null>(null);
  const christmasVisible = computed(() => (import.meta.env.DEV ? previewChristmas.value : null) ?? isChristmasSeason(now.value));
  const source = ref<EnvironmentSource>("fallback"); const loading = ref(true); const error = ref<string | null>(null);
  const lastUpdated = ref(now.value); const previewTimePhase = ref<TimePhase | null>(null); const previewWeather = ref<WeatherCondition | null>(null);
  const previewMoonPhase = ref<number | null>(null); const previewMoonProgress = ref(.5);
  const previewCatSpot = ref<CatSpot | null>(null); const previewCatPose = ref<CatPose | null>(null);
  const catScene = computed(() => {
    const live = getHourlyCat(now.value.getTime());
    return { spot: CAT_SPOTS.find(spot => spot.id === previewCatSpot.value) ?? live.spot, pose: previewCatPose.value ?? live.pose };
  });
  const previewIntensity = ref<EffectIntensity>("auto");
  const heroCompositeMode = ref<HeroCompositeMode>("reference"); const hiddenHeroLayers = ref<HeroLayerId[]>([]);
  const showExteriorMask = ref(false); const showInteriorMask = ref(false); const tintHeroLayers = ref(false); const freezeParallax = ref(false);
  let clockTimer: number | undefined; let refreshTimer: number | undefined; let controller: AbortController | undefined; let activeRequest: Promise<void> | null = null;

  const state = computed<EnvironmentState>(() => {
    const previewing = previewTimePhase.value !== null || previewWeather.value !== null || previewMoonPhase.value !== null;
    const timePhase = previewTimePhase.value ?? deriveTimePhase(now.value, data.value.sunrise, data.value.sunset);
    return { ...data.value, timePhase, weatherCondition: previewWeather.value ?? data.value.weatherCondition, localTime: formatAthensTime(now.value), lastUpdated: lastUpdated.value, source: previewing ? "preview" : source.value, loading: loading.value, error: error.value };
  });

  function scheduleRefresh(delay = WEATHER_CACHE_TTL_MS) { window.clearTimeout(refreshTimer); refreshTimer = window.setTimeout(() => void refreshWeather(), Math.max(1_000, delay)); }
  function scheduleClockTick() {
    window.clearTimeout(clockTimer);
    const delayToNextMinute = 60_000 - (Date.now() % 60_000) + 50;
    clockTimer = window.setTimeout(() => { now.value = new Date(); scheduleClockTick(); }, delayToNextMinute);
  }
  async function refreshWeather() {
    if (activeRequest) return activeRequest;
    controller = new AbortController(); loading.value = true; error.value = null;
    activeRequest = (async () => {
      try {
        const next = await fetchAthensWeather(controller!.signal); const savedAt = Date.now();
        data.value = next; source.value = "live"; lastUpdated.value = new Date(savedAt); writeWeatherCache(localStorage, next, savedAt);
      } catch (reason) {
        if (controller?.signal.aborted) return;
        const stale = readWeatherCache(localStorage);
        if (stale) { data.value = stale.data; source.value = "staleCache"; lastUpdated.value = new Date(stale.savedAt); }
        else { data.value = FALLBACK_DATA; source.value = "fallback"; lastUpdated.value = now.value; }
        error.value = reason instanceof Error ? reason.message : "Athens weather is temporarily unavailable.";
        if (import.meta.env.DEV) console.info("Environment fallback active:", error.value);
      } finally { loading.value = false; activeRequest = null; scheduleRefresh(); }
    })();
    return activeRequest;
  }
  function initialize() {
    const cached = readWeatherCache(localStorage);
    if (cached) { data.value = cached.data; lastUpdated.value = new Date(cached.savedAt); source.value = cached.fresh ? "cache" : "staleCache"; loading.value = !cached.fresh; }
    if (cached?.fresh) scheduleRefresh(WEATHER_CACHE_TTL_MS - (Date.now() - cached.savedAt)); else void refreshWeather();
  }
  function onVisibilityChange() { if (document.visibilityState !== "visible") return; now.value = new Date(); scheduleClockTick(); const cached = readWeatherCache(localStorage); if (!cached?.fresh) void refreshWeather(); }

  onMounted(() => { initialize(); scheduleClockTick(); document.addEventListener("visibilitychange", onVisibilityChange); });
  onBeforeUnmount(() => { window.clearTimeout(clockTimer); window.clearTimeout(refreshTimer); controller?.abort(); document.removeEventListener("visibilitychange", onVisibilityChange); });
  const context: EnvironmentContext = { now: readonly(now), christmasVisible, previewChristmas, catScene, previewCatSpot, previewCatPose, state: readonly(state), timePhases: TIME_PHASES, weatherConditions: WEATHER_CONDITIONS, heroLayerIds: HERO_LAYER_IDS, previewTimePhase, previewWeather, previewMoonPhase, previewMoonProgress, previewIntensity, heroCompositeMode, hiddenHeroLayers, showExteriorMask, showInteriorMask, tintHeroLayers, freezeParallax, resetPreview: () => { previewChristmas.value = null; previewCatSpot.value = null; previewCatPose.value = null; previewTimePhase.value = null; previewWeather.value = null; previewMoonPhase.value = null; previewMoonProgress.value = .5; previewIntensity.value = "auto"; heroCompositeMode.value = "reference"; hiddenHeroLayers.value = []; showExteriorMask.value = false; showInteriorMask.value = false; tintHeroLayers.value = false; freezeParallax.value = false; } };
  provide(environmentKey, context); return context;
}

export function useEnvironment() { const context = inject(environmentKey); if (!context) throw new Error("useEnvironment must be used inside the environment provider"); return context; }
