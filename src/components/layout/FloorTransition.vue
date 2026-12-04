<script setup lang="ts">
import type { FloorTransition } from "../../config/floors";
import { computed } from "vue";
import { useUltrawidePreview } from "../../composables/useUltrawidePreview";
import { assetUrl } from "../../services/assetUrl";

const props = defineProps<{ transition: FloorTransition }>();
const { ultrawidePreview } = useUltrawidePreview();
const artwork = computed(() => ultrawidePreview.value
  ? assetUrl(`/ultrawide-preview/assets/transitions/transition-${props.transition.id}-universal-ultrawide.webp`)
  : props.transition.artwork);
</script>
<template>
  <div :id="`transition-${transition.id}`" class="floor-transition" :class="`floor-transition--${transition.variant}`" :data-transition-id="transition.id" :data-ultrawide-preview="ultrawidePreview || undefined" aria-hidden="true">
    <img class="transition__art" :src="artwork" :width="ultrawidePreview ? 2560 : 2160" height="216" alt="" loading="lazy" decoding="async" />
    <!-- Same viewBox and center crop as the plate: light attenuation follows its fixture. -->
    <svg class="transition__light" viewBox="0 0 2160 216" preserveAspectRatio="xMidYMid slice" focusable="false">
      <defs>
        <radialGradient :id="`utility-light-${transition.id}`">
          <stop offset="0" stop-color="#080a09" stop-opacity=".85" />
          <stop offset="1" stop-color="#080a09" stop-opacity="0" />
        </radialGradient>
      </defs>
      <ellipse class="transition__light-pulse" :cx="transition.light.x" :cy="transition.light.y" rx="180" ry="76" :fill="`url(#utility-light-${transition.id})`" />
    </svg>
  </div>
</template>
