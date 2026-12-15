<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from "vue";
import { useEnvironment } from "../../composables/useEnvironment";
import { EXTERIOR_SKY, getHeroExterior } from "../../services/heroExterior";
import WeatherEffects from "../environment/WeatherEffects.vue";
import MoonSky from "../environment/MoonSky.vue";
import AcropolisLightBeams from "./AcropolisLightBeams.vue";
import { assetUrl } from "../../services/assetUrl";

const props = defineProps<{ portrait?: boolean; paused?: boolean }>();
const root = ref<SVGSVGElement>();
const inactive = ref(document.hidden);
const offscreen = ref(false);
const reducedMotion = ref(false);
const effectsPaused = computed(() => props.paused || inactive.value || offscreen.value || reducedMotion.value);
let observer: IntersectionObserver | undefined;
let motion: MediaQueryList | undefined;
function syncVisibility() { inactive.value = document.hidden; }
function syncMotion() { reducedMotion.value = !!motion?.matches; }
onMounted(() => {
  motion = matchMedia("(prefers-reduced-motion: reduce)");
  syncMotion();
  motion.addEventListener("change", syncMotion);
  document.addEventListener("visibilitychange", syncVisibility);
  if (root.value && typeof IntersectionObserver !== "undefined") {
    observer = new IntersectionObserver(([entry]) => { if (entry) offscreen.value = !entry.isIntersecting; }, { rootMargin: "160px" });
    observer.observe(root.value);
  }
});
onBeforeUnmount(() => {
  observer?.disconnect();
  motion?.removeEventListener("change", syncMotion);
  document.removeEventListener("visibilitychange", syncVisibility);
});
const { state, previewIntensity, previewMoonPhase, previewMoonProgress, hiddenHeroLayers, showExteriorMask, showInteriorMask } = useEnvironment();
const id = useId().replace(/:/g, "");
const view = computed(() => getHeroExterior(state.value.timePhase, state.value.weatherCondition));
const sky = computed(() => view.value === "cloudy" ? EXTERIOR_SKY.cloudy : EXTERIOR_SKY.standard);
const frame = computed(() => props.portrait ? { x: -655, y: 215, width: 2260, height: 920 } : { x: 306, y: 184, width: 930, height: 379 });
const lit = computed(() => ["dusk", "night"].includes(state.value.timePhase));
const views = ["sunny", "cloudy", "sunset", "dusk", "night"] as const;
</script>

<template>
  <svg ref="root" class="hero-exterior" :class="{ 'hero-exterior--portrait': portrait }" :viewBox="portrait ? '0 0 941 1672' : '0 0 1672 941'" aria-hidden="true" :data-view="view">
    <defs>
      <clipPath :id="`${id}-window`">
        <!-- Follow the panes and stop at foreground silhouettes. The room's
             original frame, telescope, plants, people and displays stay above. -->
        <path v-if="!portrait" clip-rule="evenodd" d="M310 185H375V437L352 449 342 427 326 423V371L310 349ZM384 185H407C407 189.5 419 192 432 192C446 192 456 191 456 188L455.5 185H652V448.5L603 449V486H599Q596 474 587 472L585 460 581 459 581 457 575 458 575 461 569 469
          L566 470 546 491Q538 494 542 500L555 540 545 540 544 536 539 537 537 543 533 538 526 538 524 534 515 537 511 534 501 537 494 534 480 537 474 528L472 521V515H467V508L474 506V504H466V500L472 498Q482 494 473 485L465 481V479H475V476L466 478 491 456Q510 447 502 438Q497 432 492 433L459 456 456 455 446 462 444 456 447 451 445 450 420 466Q419 470 424 471L432 464 434 473 423 478 420 477 418 479 416 475 416 472H411V476H415L418 482 406 489Q400 495 407 503Q413 509 421 505L447 485 454 488 449 495 439 506 434 508 437 513 441 509 453 496 456 501 454 505 457 509V515H450L446 528H384Z
          M434 463L439 460 443 461 446 465 435 472Z
          M582 476L575 473 549 497 559 528 563 534 565 540 573 540 572 531 574 530 573 522
          L564 528 573 519 577 514 579 518 575 522 575 530 581 531 581 539 591 539 591 530
          L596 525 592 532 592 540 595 540 595 545H604L603 488Q585 496 574 494Q574 481 582 476Z
          M605 545L633 543V549H605Z M639 543H646V549H639Z
          M451 528L457 521V528Z M466 528V521L469 528Z
          M659 185H1095V390L980 391Q977 391 977 396L975 513H966.5V448L791 447.5
          Q789 443 785 444L781 440 777 440Q775 435 771 437L766 435 763 436
          Q758 429 752 434Q744 431 741 439Q735 439 733 443L730 445 729 448
          L726 450 725 455 723 459 726 463Q725 467 729 470L737 487
          Q743 499 734 509L722.5 512 721.5 448.5H659Z
          M770 507L774 508V513L770 511Z M966.5 519H975V548H948V543H966.5Z
          M1092 391H1095V526L1088 527 1084 543Z
          M663 542L683 541 680 549H663Z M822 541H858V548H826Z
          M880 542H900V548H880Z M906 542L942 543V546H934V548H906Z
          M1105 185H1234V421L1230 419 1232 428 1226 426 1229 433 1223 440 1228 438 1230 446 1234 448V451
          L1222 456 1227 448 1219 457 1209 450 1217 459 1210 466 1202 466 1206 474 1211 478 1214 486
          L1212 494 1207 495 1211 499 1208 506 1205 505 1206 510 1199 519 1191 522 1190 510 1186 509
          L1190 503 1196 502 1199 497 1194 493 1190 498 1186 498 1188 503 1182 512 1183 520 1176 524
          L1176 534 1166 534 1164 540H1153L1164 500Q1169 494 1162 492L1159 492 1139 472 1138 465
          L1136 462 1136 459 1134 459 1133 462Q1128 463 1126 476Q1117 479 1110 492Q1123 499 1139 500
          Q1141 486 1136 478L1139 478 1156 496 1158 500 1147 537 1138 534 1129 530 1112 528 1105 526Z
          M1215 494L1216 486 1222 482 1217 482 1218 475 1230 467 1215 473 1213 469 1220 462 1234 455V502
          L1229 505 1224 504 1230 510 1230 518 1222 516 1215 519 1217 510 1210 509 1214 501 1218 496Z" />
        <path v-else d="M95 218L208 247V678L181 696 153 715 134 728 111 744 88 761 66 768V649L84 632V555L95 534ZM225 252L240 255 238 266 261 277 319 279 350 269 351 281 720 354V751H558L542 734 516 721 494 724 474 745 461 754H281L272 748 258 738 246 742 237 757 225 763ZM737 360L842 384V678H754V751H737Z" />
      </clipPath>
      <clipPath :id="`${id}-sky`"><path :d="sky" :transform="view === 'cloudy' ? 'translate(-6 -48) scale(1.04)' : undefined" /></clipPath>
      <radialGradient :id="`${id}-glow`"><stop stop-color="#ffd59b" stop-opacity=".36"/><stop offset="1" stop-color="#efbd78" stop-opacity="0"/></radialGradient>
    </defs>
    <g :clip-path="`url(#${id}-window)`">
      <svg v-bind="frame" viewBox="0 0 1966 800" preserveAspectRatio="none" class="hero-exterior__photo-space">
        <image v-for="variant in views" :key="variant" :href="assetUrl(`/hero/exterior/${variant}.jpg`)" width="1966" height="800" :transform="variant === 'cloudy' ? 'translate(-6 -48) scale(1.04)' : undefined" preserveAspectRatio="none" :opacity="view === variant ? 1 : 0" class="hero-exterior__photo" />
        <g :clip-path="`url(#${id}-sky)`">
          <foreignObject width="1966" height="800">
            <div xmlns="http://www.w3.org/1999/xhtml" class="hero-exterior__effects" :data-phase="state.timePhase">
              <WeatherEffects mode="sky" :state="state" :intensity="previewIntensity" :paused="effectsPaused" />
              <MoonSky v-if="state.timePhase === 'night'" photo-space :state="state" :preview-phase="previewMoonPhase" :preview-progress="previewMoonProgress" :paused="effectsPaused" />
              <AcropolisLightBeams :visible="lit" :paused="effectsPaused" />
            </div>
          </foreignObject>
          <rect v-if="showInteriorMask" width="1966" height="800" fill="#ffb75e" opacity=".4" />
        </g>
        <ellipse v-if="lit" cx="1060" cy="322" rx="85" ry="30" :fill="`url(#${id}-glow)`" style="mix-blend-mode: screen" />
        <foreignObject width="1966" height="800">
          <div xmlns="http://www.w3.org/1999/xhtml" class="hero-exterior__effects">
            <WeatherEffects mode="atmosphere" :state="state" :intensity="previewIntensity" :paused="effectsPaused" />
            <WeatherEffects v-if="!hiddenHeroLayers.includes('exteriorPrecipitation')" mode="precipitation" :state="state" :intensity="previewIntensity" :paused="effectsPaused" />
          </div>
        </foreignObject>
        <rect v-if="showExteriorMask" width="1966" height="800" fill="#55d9f0" opacity=".4" />
      </svg>
    </g>
  </svg>
</template>

<style>
.hero-exterior { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 4; pointer-events: none; }
.hero-exterior__photo { transition: opacity .8s ease; }
.hero-exterior__effects { position: relative; width: 100%; height: 100%; overflow: hidden; --cloud-tint: .9; }
.hero-exterior__effects[data-phase="night"], .hero-exterior__effects[data-phase="dusk"] { --cloud-tint: .3; }
.hero-exterior .weather-effects { position: absolute; inset: 0; mask: none; clip-path: none; }
.hero-exterior .hero-exterior__effects .weather-clouds { inset: 0 0 45%; opacity: calc(var(--effect-cloud) * .22); mask: none; }
.hero-exterior .weather-clouds--dense { background: none; }
.hero-exterior .weather-cloud-bank { animation-duration: clamp(95s, var(--cloud-duration), 300s); }
.hero-exterior .weather-effects--precipitation { opacity: .65; }
.hero-exterior .acropolis-beams { z-index: 2; mask: none; }
.hero-exterior .hero-exterior__effects .acropolis-beams__canvas { inset: 0; width: 100%; height: 100%; transform: none; }
/* Extend past the photo's top even at the widest sweep. Keep the original
   launch height while allowing the full sky mask to trim the beam tips. */
.hero-exterior .acropolis-beams__beam { bottom: calc(95% - var(--beam-y)); height: 65%; }
.hero-exterior .moon-sky { z-index: 1; mask: none; }
.hero-exterior .moon-sky__moon { transform: translate(-50%, -50%) scale(1.2); }
@media (prefers-reduced-motion: reduce) { .hero-exterior__photo { transition: none; } }
</style>
