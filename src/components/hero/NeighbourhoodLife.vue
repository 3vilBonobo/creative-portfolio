<script setup lang="ts">
import GardenWater from "./GardenWater.vue";
const source = import.meta.env.BASE_URL + "hero/telescope/neighbourhood/actors.webp";

// Local pivots and silhouettes in the 1536 × 1024 background coordinate system.
const parts = [
  ["train", "M871 153Q860 126 895 120L975 111Q998 109 1003 139L994 148L878 157Z"],
  ["washer", "M282 568L282 526L295 490Q285 458 313 460L330 474L325 492L338 505L361 482L376 490L367 502L358 500L338 524L317 511L316 567Z"],
  ["sheet", "M394 493Q450 502 484 477L479 622L412 632Z M157 478L196 486L194 558L159 552Z M214 489L272 492L266 562L222 558Z"],
  ["sock", "M372 490L379 490L379 522Q388 539 380 540L368 532Z"],
  ["cat", "M1277 826L1284 788L1276 774L1268 768L1276 745L1287 755L1292 746L1301 772Q1327 792 1321 820L1346 820L1345 828Z"],
  ["arm", "M662 913L661 856L604 875L597 862L665 844L683 856L684 913Z"],
  ["base", "M673 915H696V954H673Z"],
] as const;
</script>

<template>
  <svg aria-hidden="true" viewBox="0 0 1536 1024" class="life">
    <defs>
      <image id="athens-cast" :href="source" width="1536" height="1024" />
      <clipPath v-for="[id,path] in parts" :id="'cut-'+id" :key="id"><path :d="path" /></clipPath>
    </defs>
    <svg x="101" y="143" width="219.45" height="147" viewBox="0 0 1254 840" overflow="hidden">
      <defs>
        <image id="players" :href="source.replace('actors','players')" width="1254" height="1254"/>
        <clipPath id="left-player"><path d="M167 860Q170 518 321 470L321 410Q350 303 503 417L506 439L471 444L481 482L452 497L438 542L414 549L504 630L410 670L390 751L438 817L438 860Z"/></clipPath>
        <clipPath id="right-player"><path d="M705 632L776 510L811 496Q764 366 870 374Q941 375 926 481L1000 502L1074 654L1046 812H867L835 700Z"/></clipPath>
        <clipPath id="left-arm"><path d="M495 626Q542 645 518 679L472 684L451 738Q403 769 405 720Q402 665 495 626Z"/></clipPath>
        <clipPath id="right-arm"><path d="M702 628L806 651L871 665L892 706L861 720L812 677H695Z"/></clipPath>
        <clipPath id="board"><path d="M421 782L464 682L807 676L885 748L925 813L920 854H940V877H400V820Z"/></clipPath>
      </defs>
      <g class="left-player"><use href="#players" clip-path="url(#left-player)"/></g>
      <g class="right-player"><use href="#players" clip-path="url(#right-player)"/></g>
      <use href="#players" clip-path="url(#board)"/>
      <g class="left-arm"><use href="#players" clip-path="url(#left-arm)"/></g>
      <g class="right-arm"><use href="#players" clip-path="url(#right-arm)"/></g>
      <g v-for="i in 2" :key="i" class="dice" :style="{animationDelay:i*.085+'s'}">
        <rect :x="585+i*43" y="722" width="24" height="24" rx="5" fill="#ad1110" stroke="#5d130c" stroke-width="3"/>
        <circle :cx="597+i*43" cy="734" r="4" fill="white"/>
      </g>
    </svg>
    <g v-for="[id] in parts" :key="id" :class="id">
      <use v-if="id!=='arm'" href="#athens-cast" :clip-path="'url(#cut-'+id+')'" />
    </g>
    <defs>
      <image id="balcony-delivery" :href="source.replace('actors','balcony-delivery')" width="1536" height="1024"/>
      <!-- Split only through transparent pixels between the pepper and pot. -->
      <clipPath id="courier"><path d="M0 0H740V522H870V1024H0Z"/></clipPath>
      <clipPath id="grandmother"><path d="M740 0H1536V1024H870V522H740Z"/></clipPath>
      <clipPath id="balcony-rail"><path d="M1140 130H1440V280L1140 303Z"/></clipPath>
    </defs>
    <g clip-path="url(#balcony-rail)">
      <g class="delivery">
        <g transform="translate(1144 143) scale(.17)">
          <use href="#balcony-delivery" clip-path="url(#courier)"/>
          <ellipse v-for="x in [137,525]" :key="x" :cx="x" cy="220" rx="115" ry="9" fill="#35251988" class="rotor" />
        </g>
      </g>
      <g class="cook">
        <use href="#balcony-delivery" transform="translate(1152 150) scale(.17)" clip-path="url(#grandmother)"/>
      </g>
    </g>
    <GardenWater distant />
  </svg>
</template>

<style scoped>
.life { position:absolute; inset:0; width:100%; height:100%; pointer-events:none }
.washer,.cook,.cat,.sock,.sheet { animation: turn 4s ease-in-out infinite alternate }
.left-player,.right-player,.left-arm,.right-arm,.dice { animation:play 9s ease-in-out infinite }
.left-player { transform-origin:285px 802px; --gesture:rotate(12deg) }
.right-player { transform-origin:959px 801px; --gesture:rotate(-11deg); animation-delay:-4.5s }
.left-arm { transform-origin:504px 651px; --gesture:rotate(56deg) }
.right-arm { transform-origin:720px 643px; --gesture:rotate(-64deg); animation-delay:-4.5s }
.dice { animation-name:toss; animation-duration:4.5s }
@keyframes play { 0%,35%,100% { transform:none } 13%,21% { transform:var(--gesture) } }
@keyframes toss { 0%,14%,60%,100% { transform:none } 26% { transform:translate(-110px,-115px) } 37% { transform:translate(50px,0) } 42% { transform:translate(73px,-23px) } }
.washer { transform-origin:300px 560px; --angle:3deg; animation-duration:2.6s }
.cook { transform-origin:1360px 275px; --angle:-2deg }
.cat { transform-origin:1300px 824px; --angle:-7deg; animation-duration:2.8s }
.sheet { transform-origin:300px 490px; --angle:2deg; animation-duration:2s }
.sock { transform-origin:376px 492px; --angle:15deg; animation-duration:1.3s }
.delivery { animation:hover-flight 2s ease-in-out infinite alternate }
.rotor { transform-box:fill-box; transform-origin:center; animation:spin .12s infinite alternate }
.train { animation:train 14s ease-in-out infinite alternate }
@keyframes turn { to { transform:rotate(var(--angle)) } }
@keyframes hover-flight { to { transform:translate(-3px,-6px) } }
@keyframes spin { to { transform:scaleX(.25) } }
@keyframes train { 0%,15% { transform:translate(-108px,9px) } 85%,100% { transform:translate(31px,-2px) } }
@media(prefers-reduced-motion:reduce) { .life * { animation:none } }
</style>
