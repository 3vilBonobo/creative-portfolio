<script setup lang="ts">
import { computed } from "vue";
import { useEnvironment } from "../../composables/useEnvironment";
import { getMoonAppearance, getPreviewMoonAppearance } from "../../services/moonMath";

const { state, now, previewMoonPhase, previewMoonProgress } = useEnvironment();
const condition = computed(() => state.value.weatherCondition.replace(/([A-Z])/g, " $1").toLowerCase());
const source = computed(() => {
  switch (state.value.source) {
    case "fallback": return "sample";
    case "staleCache": return "cached";
    case "preview": return "preview";
    default: return "";
  }
});
const moon = computed(() => {
  if (state.value.timePhase !== "dusk" && state.value.timePhase !== "night") return null;
  return previewMoonPhase.value === null
    ? getMoonAppearance(now.value)
    : getPreviewMoonAppearance(previewMoonPhase.value, previewMoonProgress.value);
});
</script>

<template>
  <div class="athens-conditions" role="group" aria-label="Athens conditions">
    <span><b>Athens</b> {{ state.localTime }}</span>
    <span v-if="state.loading && state.source === 'fallback'">Updating weather…</span>
    <span v-else>{{ Math.round(state.temperature) }}°C {{ condition }} <em v-if="source">{{ source }}</em></span>
    <span v-if="moon">
      <svg viewBox="0 0 100 100" role="img" :aria-label="'Moon, ' + moon.label">
        <circle cx="50" cy="50" r="48" stroke="currentColor" stroke-width="4" fill="#252935"/>
        <path :d="moon.path" fill="currentColor" />
      </svg>{{ moon.positionLabel }}
    </span>
  </div>
</template>

<style scoped>
.athens-conditions {
  display:flex;
  align-items:center;
  justify-content:center;
  flex-wrap:wrap;
  gap:.35rem .85rem;
  font:500 .66rem/1.5 "IBM Plex Mono",monospace;
  text-transform:uppercase;
  letter-spacing:.045em;
  color:#e7e4dc;
  text-shadow:0 1px 5px #000;
}
span { display:inline-flex; align-items:center; gap:.45rem; white-space:nowrap; }
span+span { border-left:1px solid #ffffff44; padding-left:.85rem; }
svg { width:14px; height:14px; color:#f8e9be; }
b { color:var(--cyan); font-weight:500; }
em { color:#efc29b; font-size:.58rem; font-style:normal; }
.site-nav .athens-conditions { grid-column:1/-1; padding:.6rem .25rem; border-bottom:1px solid #ffffff20; gap:.25rem .5rem; }
.site-nav span { border:0; padding:0; }
@media(min-width:1450px) {
  .site-header>.athens-conditions { position:absolute; left:50%; transform:translateX(-50%); }
}
@media(min-width:761px) and (max-width:1120px) {
  .site-header>.athens-conditions { gap:.15rem .45rem; font-size:.6rem; }
  .site-header>.athens-conditions span { border:0; padding:0; }
  .site-header>.athens-conditions b { display:none; }
}
</style>
