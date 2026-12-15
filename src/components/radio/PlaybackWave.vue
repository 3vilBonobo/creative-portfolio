<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRadio } from "../../composables/useRadio";

defineProps<{ progress: string }>();
const { meter, playing, opened, track } = useRadio();
const wave = ref<SVGGElement>();
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
const count = 72;
let frame = 0;
let last = 0;
let drawnTrack = "";

function draw(samples?: Uint8Array) {
  const bars = wave.value?.children;
  if (!bars) return;
  drawnTrack = track.value.id;
  for (let i = 0; i < count; i++) {
    // More horizontal resolution for bass and midrange frequencies.
    const bin = Math.floor(2 + 235 * Math.pow(i / count, 2));
    const level = samples
      ? samples[bin] / 255
      : .15 + .43 * Math.abs(Math.sin(i * 3.8) * Math.cos(i * .29));
    const height = 1.5 + 15 * level;
    bars[i].setAttribute("d", "M" + (2 + 4 * i) + " " + (18 - height) + "v" + (2 * height));
  }
}

function update(now: number) {
  if (now - last >= 1000 / 30) {
    draw(meter.read());
    last = now;
  }
  frame = requestAnimationFrame(update);
}

function sync() {
  cancelAnimationFrame(frame);
  if (!opened.value || document.hidden) return;
  if (playing.value && !reduced.matches) frame = requestAnimationFrame(update);
  else if (reduced.matches || drawnTrack !== track.value.id) draw();
}

watch([playing, opened, track], sync);
onMounted(() => {
  reduced.addEventListener("change", sync);
  document.addEventListener("visibilitychange", sync);
  sync();
});
onBeforeUnmount(() => {
  cancelAnimationFrame(frame);
  reduced.removeEventListener("change", sync);
  document.removeEventListener("visibilitychange", sync);
});
</script>

<template>
  <svg viewBox="0 0 288 36" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="ah-spectrum" gradientUnits="userSpaceOnUse" x1="0" x2="288">
        <stop :offset="progress" stop-color="#ffcb9f" />
        <stop :offset="progress" stop-color="#9c929e" />
      </linearGradient>
    </defs>
    <g ref="wave" stroke="url(#ah-spectrum)" stroke-width="2.25" stroke-linecap="round">
      <path v-for="i in count" :key="i" />
    </g>
  </svg>
</template>
