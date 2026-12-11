<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { assetUrl } from "../../services/assetUrl";

const open = ref(false);
const canvasHost = ref<HTMLElement>();
const closeButton = ref<HTMLButtonElement>();
const dialog = ref<HTMLElement>();
const hotspot = ref<SVGElement>();
const status = ref<"loading" | "ready" | "still">("loading");
const progress = ref(0);
const tanks = {
  freshwater: { name: "Freshwater", poster: assetUrl("/hero/aquarium/runtime/poster.jpg"), alt: "Driftwood and moss over stone banks" },
  reef: { name: "Cyber Reef", poster: assetUrl("/hero/aquarium/reef/poster.jpg"), alt: "Coral arches around a submerged research station" },
};
type Tank = keyof typeof tanks;
const selected = ref<Tank | null>(null);
const otherTank = computed<Tank>(() => selected.value === "reef" ? "freshwater" : "reef");
let opener: HTMLElement | SVGElement | null = null;
const foodCount = ref(0);
const canFeed = ref(false);
const foodKind = ref<import("../../services/reefSchool").ReefFood>("pellets");
const placingFood = ref(false);
const reefFoods = { pellets:"Pellets", flakes:"Flakes", tablets:"Sinking tablets" } as const;
function serve(kind: keyof typeof reefFoods) {
  if(!canFeed.value)return;
  foodKind.value=kind;
  placingFood.value=true;
  feed?.(kind);
}
let feed: ((kind: typeof foodKind.value) => void) | undefined;

function showAquarium() {
  if (open.value) return;
  const active = document.activeElement;
  opener = active instanceof HTMLElement || active instanceof SVGElement ? active : null;
  selected.value = null;
  open.value = true;
}

function hideAquarium() {
  open.value = false;
}

function onKeydown(event: KeyboardEvent) {
  if (!open.value) return;
  if (event.key === "Escape") {
    event.preventDefault();
    hideAquarium();
  } else if (event.key === "Tab") {
    if (event.defaultPrevented) return;
    const buttons = Array.from(dialog.value?.querySelectorAll<HTMLElement>("button, select") ?? []);
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = index + (event.shiftKey ? -1 : 1);
    if (next < 0 || next >= buttons.length) {
      event.preventDefault();
      buttons[event.shiftKey ? buttons.length - 1 : 0]?.focus();
    }
  }
}

watch([open, selected], async ([isOpen, tank], _, onCleanup) => {
  document.body.classList.toggle("aquarium-is-open", isOpen);
  if (!isOpen) {
    await nextTick();
    (opener?.isConnected ? opener : hotspot.value)?.focus({ preventScroll: true });
    opener = null;
    return;
  }
  status.value = "loading";
  placingFood.value = false;
  progress.value = 0;
  foodCount.value = 0;
  canFeed.value = false;
  let cancelled = false;
  let dispose: (() => void) | undefined;
  onCleanup(() => { cancelled = true; feed = undefined; dispose?.(); });
  await nextTick();
  if (cancelled) return;
  if (!tank) { dialog.value?.querySelector<HTMLButtonElement>(".tank-choice")?.focus(); return; }
  if (!canvasHost.value) return;
  dialog.value?.querySelector<HTMLButtonElement>(".tank-switch")?.focus();
  try {
    const { mountAquarium } = await import("../../services/aquariumRuntime");
    if (cancelled || !canvasHost.value) return;
    progress.value = 5;
    const mounted = mountAquarium(canvasHost.value,
      () => { if (!cancelled) status.value = "ready"; },
      () => { if (!cancelled) status.value = "still"; },
      (count,available) => {
        if (cancelled) return;
        foodCount.value=count;
        canFeed.value=available;
        if(!available)placingFood.value=false;
      }, percent => { if (!cancelled) progress.value = percent; }, tank, () => {
        if(!placingFood.value)return false;
        return foodKind.value;
      });
    feed=mounted.feed;
    const host=canvasHost.value;
    if(import.meta.env.DEV) Object.assign(host,{inspectAquarium:mounted.inspect});
    dispose=() => {
      if(import.meta.env.DEV) Reflect.deleteProperty(host,"inspectAquarium");
      mounted.dispose();
    };
  } catch {
    if (!cancelled) status.value = "still";
  }
});

onMounted(() => window.addEventListener("keydown", onKeydown));
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown);
  document.body.classList.remove("aquarium-is-open");
});
defineProps<{ hotspots?: boolean }>();
defineExpose({ open, show: showAquarium });
</script>

<template>
  <svg v-if="!open && hotspots !== false" class="aquarium-ambient" viewBox="0 0 1672 941" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <defs>
      <clipPath id="hero-aquarium-glass"><path d="M1328 452 1520 459 1520 576 1328 546Z" /></clipPath>
      <linearGradient id="hero-aquarium-wash" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#baffef" stop-opacity=".04"/><stop offset=".5" stop-color="#55e9bd" stop-opacity=".13"/><stop offset="1" stop-color="#0c604b" stop-opacity=".03"/></linearGradient>
      <filter id="hero-aquarium-blur"><feGaussianBlur stdDeviation="5" /></filter>
    </defs>
    <g clip-path="url(#hero-aquarium-glass)"><g transform="translate(-100 -78) scale(1.08 1)">
      <rect class="aquarium-ambient__wash" x="1284" y="510" width="216" height="207" fill="url(#hero-aquarium-wash)" />
      <g class="aquarium-ambient__caustics" fill="none" stroke="#b9ffe9" stroke-linecap="round" filter="url(#hero-aquarium-blur)">
        <path d="M1270 568c48-24 77 23 126 1s76 16 124-9" />
        <path d="M1268 610c42-18 71 18 111-3s82 21 137-8" />
        <path d="M1275 657c38-19 68 19 111-2s77 17 126-10" />
      </g>
      <g class="aquarium-ambient__bubbles" fill="#c9fff0">
        <circle cx="1321" cy="675" r="1.8"/><circle cx="1340" cy="641" r="1.2"/><circle cx="1375" cy="686" r="1.5"/><circle cx="1422" cy="660" r="1.1"/><circle cx="1461" cy="680" r="1.7"/>
      </g>
      <g class="aquarium-ambient__bubbles aquarium-ambient__bubbles--late" fill="#e5fff8">
        <circle cx="1308" cy="650" r="1.1"/><circle cx="1358" cy="690" r="1.6"/><circle cx="1404" cy="674" r="1.3"/><circle cx="1447" cy="638" r="1.4"/>
      </g>
    </g></g>
  </svg>
  <svg v-if="!open && hotspots !== false" class="aquarium-hotspot-map" viewBox="0 0 1672 941" preserveAspectRatio="xMidYMid meet">
    <defs><radialGradient id="aquarium-outer-halo"><stop offset="0%" stop-color="#52ff9b" stop-opacity="0"/><stop offset="79%" stop-color="#52ff9b" stop-opacity="0"/><stop offset="86%" stop-color="#52ff9b" stop-opacity=".34"/><stop offset="100%" stop-color="#52ff9b" stop-opacity="0"/></radialGradient></defs>
    <g ref="hotspot" class="aquarium-hotspot" transform="translate(35 -105)" role="button" tabindex="0" aria-label="Open the interactive aquarium" @click.stop="showAquarium" @keydown.enter.prevent.stop="showAquarium" @keydown.space.prevent.stop="showAquarium">
      <circle class="aquarium-hotspot__halo" cx="1390" cy="620" r="80"/><circle class="aquarium-hotspot__outline" cx="1390" cy="620" r="64"/>
      <g class="aquarium-hotspot__label"><rect x="1330" y="694" width="120" height="28"/><text x="1390" y="712" text-anchor="middle">Open aquarium</text></g>
    </g>
  </svg>
  <Teleport to="body"><Transition name="aquarium-reveal"><div v-if="open" ref="dialog" class="aquarium-app" role="dialog" aria-modal="true" aria-label="Interactive 3D aquarium">
    <div v-if="!selected" class="tank-choices">
      <button v-for="(tank, key) in tanks" :key="key" class="tank-choice" type="button" @click="selected = key">
        <i class="tank-choice__icon" aria-hidden="true" :class="key" :style="{ backgroundImage: `url(${assetUrl('/hero/aquarium/tank-icons.webp')})` }" /><span>{{ tank.name }} ↗</span>
      </button>
    </div>
    <div v-else :key="selected" class="aquarium-app__tank" :class="{ 'reef-tank': selected === 'reef' }">
      <Transition name="tank-fade"><img v-if="status !== 'ready'" class="aquarium-app__poster" :src="tanks[selected].poster" :alt="tanks[selected].alt" /></Transition>
      <div ref="canvasHost" class="aquarium-app__canvas" :class="{ 'is-ready': status === 'ready' }" />
      <Transition name="tank-fade"><div v-if="status === 'loading'" class="tank-loader" role="progressbar" aria-label="Loading aquarium" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="progress">
        <div class="tank-gauge" :style="{ '--fill': progress + '%' }"><strong>{{ progress }}%</strong></div>
      </div></Transition>
    </div>
    <header class="aquarium-app__header">
      <div><p>Living system</p><h2>{{ selected ? tanks[selected].name : "Choose aquarium" }}</h2></div>
      <button ref="closeButton" type="button" @click="hideAquarium">Exit aquarium <span aria-hidden="true">×</span></button>
    </header>
    <div v-if="selected" class="aquarium-app__guidance">
      <div class="tank-actions"><button type="button" class="aquarium-app__feed tank-switch" @click="selected = otherTank">Visit {{ tanks[otherTank].name }} ↗</button>
      <template v-if="status === 'ready' && selected === 'reef'">
        <button v-for="(label,kind) in reefFoods" :key="kind" class="aquarium-app__feed" type="button"
          :data-food="kind" :aria-pressed="placingFood && foodKind === kind" :disabled="!canFeed" @click="serve(kind)">{{ label }}</button>
      </template>
      <button v-else-if="status === 'ready'" class="aquarium-app__feed" type="button" :aria-disabled="!canFeed" @click="canFeed && feed?.('pellets')">Feed fish</button></div>
      <span role="status">{{ status === 'loading' ? 'Loading the aquascape…' : status === 'still' ? 'Still view · 3D unavailable on this device' : placingFood ? 'Tap open water to place food · each button scatters a new serving' : foodCount ? `${foodCount} food pieces in the tank` : 'Drag to orbit · scroll or pinch to zoom' }}</span>
    </div>
  </div></Transition></Teleport>
</template>
