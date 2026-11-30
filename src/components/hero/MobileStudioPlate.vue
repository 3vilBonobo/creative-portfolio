<script setup lang="ts">
import { computed } from "vue";
import { useEnvironment } from "../../composables/useEnvironment";
import HeroExterior from "./HeroExterior.vue";
import ChristmasTree from "./ChristmasTree.vue";
const { state } = useEnvironment();
const expanded = defineModel<boolean>("expanded", { default: false });
const variant = computed(() => ["night", "dusk"].includes(state.value.timePhase) ? "night" : "day");
import { assetUrl } from "../../services/assetUrl";

const base = assetUrl("/hero/loft-mobile-v1/");
</script>

<template>
  <figure class="mobile-studio-plate" :class="{ 'mobile-studio-plate--full': expanded }" :data-phase="state.timePhase">
    <div class="mobile-studio-plate__art">
      <img :src="`${base}${variant}-941.webp`"
        :srcset="`${base}${variant}-720.webp 720w, ${base}${variant}-941.webp 941w`"
        sizes="100vw" width="941" height="1672" fetchpriority="high"
        alt="An Athens studio overlooking the Acropolis, with a developer at the workstation, a telescope and a cat on the sofa." />
      <HeroExterior portrait />
      <ChristmasTree portrait />
    </div>
    <button type="button" :aria-expanded="expanded" @click.stop="expanded = !expanded">
      {{ expanded ? 'Frame the studio' : 'View full artwork' }} <span aria-hidden="true">{{ expanded ? '−' : '+' }}</span>
    </button>
  </figure>
</template>

<style scoped>
.mobile-studio-plate { position: relative; margin: 0; width: 100%; height: min(38svh, 18rem); min-height: 12rem; overflow: hidden; }
.mobile-studio-plate__art { position: relative; top: 44%; transform: translateY(-44%); width: 100%; aspect-ratio: 941 / 1672; }
.mobile-studio-plate img { display: block; width: 100%; height: auto; aspect-ratio: 941 / 1672; }
.mobile-studio-plate[data-phase="dawn"] img { filter: brightness(1.04) saturate(.94); }
.mobile-studio-plate[data-phase="goldenHour"] img { filter: sepia(.06) saturate(1.08); }
.mobile-studio-plate[data-phase="dusk"] img { filter: brightness(.84) saturate(.9); }
.mobile-studio-plate--full { height: auto; }
.mobile-studio-plate--full .mobile-studio-plate__art { top: auto; transform: none; }
.mobile-studio-plate--full img { height: auto; }
.mobile-studio-plate button { position: absolute; z-index: 5; right: max(1rem, env(safe-area-inset-right)); bottom: .6rem; min-height: 44px; padding: .5rem .75rem; border: 1px solid #e8dfcf55; background: #0d1112e8; color: #f3eee4; font: 500 .7rem "IBM Plex Mono", monospace; }
.mobile-studio-plate button span { margin-left: .75rem; color: var(--cyan); }
</style>
