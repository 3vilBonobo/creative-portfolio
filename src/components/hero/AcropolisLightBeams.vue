<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";

type Profile = "hero" | "alley-desktop" | "alley-tablet" | "alley-wide" | "alley-portrait";
type LaunchPoint = { x: number; y: number };
type LaunchZones = readonly [readonly LaunchPoint[], readonly LaunchPoint[], readonly LaunchPoint[]];

const props = defineProps<{ visible: boolean; paused?: boolean; profile?: Profile }>();

type Beam = { x: number; y: number; angle: number; travel: number; width: number; height: number; intensity: number; delay: number; duration: number; hue: number };

const beams = ref<Beam[]>([]);
const sequence = ref(0);
let timer: number | undefined;

const between = (min: number, max: number) => min + Math.random() * (max - min);
const HERO_ZONES: LaunchZones = [
  [{ x: 43.4, y: 36.0 }, { x: 44.8, y: 35.2 }, { x: 46.1, y: 34.7 }],
  [{ x: 47.2, y: 34.6 }, { x: 48.3, y: 34.4 }, { x: 49.3, y: 34.7 }],
  [{ x: 50.0, y: 35.0 }, { x: 50.6, y: 35.6 }, { x: 51.1, y: 36.3 }],
];
const ALLEY_ZONES: Record<Exclude<Profile, "hero">, LaunchZones> = {
  "alley-desktop": [
    [{ x: 72.9, y: 40.5 }, { x: 73.8, y: 40.0 }, { x: 74.6, y: 39.7 }],
    [{ x: 75.4, y: 39.4 }, { x: 76.2, y: 39.2 }, { x: 77.0, y: 39.5 }],
    [{ x: 77.8, y: 39.8 }, { x: 78.6, y: 40.3 }, { x: 79.4, y: 40.8 }],
  ],
  "alley-tablet": [
    [{ x: 77.4, y: 40.9 }, { x: 78.3, y: 40.3 }, { x: 79.1, y: 39.9 }],
    [{ x: 79.9, y: 39.6 }, { x: 80.7, y: 39.4 }, { x: 81.5, y: 39.7 }],
    [{ x: 82.3, y: 40.0 }, { x: 83.1, y: 40.5 }, { x: 83.9, y: 41.0 }],
  ],
  "alley-wide": [
    [{ x: 72.4, y: 37.2 }, { x: 73.3, y: 36.7 }, { x: 74.1, y: 36.4 }],
    [{ x: 74.9, y: 36.1 }, { x: 75.7, y: 35.9 }, { x: 76.5, y: 36.2 }],
    [{ x: 77.3, y: 36.5 }, { x: 78.1, y: 37.0 }, { x: 78.9, y: 37.5 }],
  ],
  "alley-portrait": [
    [{ x: 81.7, y: 36.0 }, { x: 82.6, y: 35.5 }, { x: 83.4, y: 35.2 }],
    [{ x: 84.2, y: 34.9 }, { x: 85.0, y: 34.7 }, { x: 85.8, y: 35.0 }],
    [{ x: 86.6, y: 35.3 }, { x: 87.4, y: 35.8 }, { x: 88.2, y: 36.3 }],
  ],
};

function clearTimer() {
  window.clearTimeout(timer);
  timer = undefined;
}

function schedule(delay = between(1_200, 3_000)) {
  clearTimer();
  if (!props.visible || props.paused) return;
  timer = window.setTimeout(playSequence, delay);
}

function playSequence() {
  if (!props.visible || props.paused) return;

  const countRoll = Math.random();
  const count = countRoll < .48 ? 1 : countRoll < .82 ? 2 : 3;
  const pick = <T,>(items: readonly T[]) => items[Math.floor(Math.random() * items.length)];
  // Each floor artwork has its own perspective, so beam origins follow the
  // actual Parthenon ridge in desktop, tablet, wide, and portrait plates.
  const [left, middle, right] = props.profile && props.profile !== "hero" ? ALLEY_ZONES[props.profile] : HERO_ZONES;
  const launchPoints = count === 1
    ? [pick([...left, ...middle, ...right])]
    : count === 2
      ? [pick(left), pick(right)]
      : [pick(left), pick(middle), pick(right)];
  const palette = [188, 205, 226, 264, 292, 322, 36];

  beams.value = launchPoints.map((point, index) => ({
    ...point,
    angle: count === 1 ? between(-15, 15) : index === 0 ? between(7, 16) : index === count - 1 ? between(-16, -7) : between(-4, 4),
    travel: (index % 2 === 0 ? 1 : -1) * between(3.5, 7.5),
    width: between(2.6, 4),
    height: between(18, 25),
    intensity: between(.45, .65),
    delay: index * between(.7, 1.5),
    duration: between(12, 18),
    hue: palette[Math.floor(Math.random() * palette.length)],
  }));
  sequence.value += 1;

  const performanceLength = Math.max(...beams.value.map((beam) => beam.delay + beam.duration)) * 1_000 + 750;
  timer = window.setTimeout(() => {
    beams.value = [];
    schedule(between(4_000, 9_000));
  }, performanceLength);
}

watch(() => [props.visible, props.paused, props.profile], ([visible, paused]) => {
  clearTimer();
  beams.value = [];
  if (visible && !paused) schedule();
});

onMounted(() => { if (props.visible && !props.paused) schedule(); });
onBeforeUnmount(clearTimer);
</script>

<template>
  <div class="acropolis-beams" :data-paused="paused || undefined">
    <div class="acropolis-beams__canvas">
      <i
        v-for="(beam, index) in beams"
        :key="`${sequence}-${index}`"
        class="acropolis-beams__beam"
        :style="{
          '--beam-angle': `${beam.angle}deg`,
          '--beam-travel': `${beam.travel}deg`,
          '--beam-x': `${beam.x}%`,
          '--beam-y': `${beam.y}%`,
          '--beam-width': `${beam.width}%`,
          '--beam-height': `${beam.height}%`,
          '--beam-strength': beam.intensity,
          '--beam-delay': `${beam.delay}s`,
          '--beam-duration': `${beam.duration}s`,
          '--beam-hue': beam.hue,
        }"
      />
    </div>
  </div>
</template>
