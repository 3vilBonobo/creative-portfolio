<script setup lang="ts">
import GardenWater from "./GardenWater.vue";
import { computed, onMounted, ref } from "vue";
const props = defineProps<{ id:string; caption:string }>();
const emit = defineEmits<{ close:[] }>();
const root = import.meta.env.BASE_URL + "hero/telescope/neighbourhood/";
const art = ({ meal:"gemista-clean", game:"tavli-clean", sock:"sock-empty", garden:"garden-base" } as Record<string,string>)[props.id] ?? props.id;
const square = art.endsWith("-clean");
const width = square ? 1254 : 1536;
const height = square ? 1254 : 1024;
const zoom = ref(1.1);
const x = ref(({ sock: 450, cat: 325, tram: 360, garden: 260 }[props.id] ?? 0) + height/2);
const y = ref(height/2);
const size = computed(() => height / zoom.value);
const lens = ref<HTMLElement>();
const points = new Map<number, PointerEvent>();
function pan(cx:number, cy:number) {
  const edge = size.value / 2;
  x.value = Math.max(edge, Math.min(width-edge, cx));
  y.value = Math.max(edge, Math.min(height-edge, cy));
}
function magnify(factor:number, u=0, v=0) {
  if (zoom.value * factor < .96) {
    emit("close");
    return;
  }
  const before = size.value;
  zoom.value = Math.max(1, Math.min(3, zoom.value * factor));
  pan(x.value + u*(before-size.value), y.value + v*(before-size.value));
}
function wheel(e:WheelEvent) {
  const rect = lens.value!.getBoundingClientRect();
  magnify(Math.exp(-Math.max(-180, Math.min(180,e.deltaY))*.002),
    (e.clientX-rect.left)/rect.width-.5, (e.clientY-rect.top)/rect.height-.5);
}
function start(e:PointerEvent) {
  lens.value!.setPointerCapture(e.pointerId);
  points.set(e.pointerId,e);
}
function move(e:PointerEvent) {
  const last = points.get(e.pointerId);
  if (!last) return;
  points.set(e.pointerId,e);
  const other = [...points.values()].find(p=>p.pointerId!==e.pointerId);
  const rect = lens.value!.getBoundingClientRect();
  if (other) {
    const distance = (p:PointerEvent) => Math.hypot(p.clientX-other.clientX,p.clientY-other.clientY);
    magnify(distance(e)/Math.max(1,distance(last)),
      ((e.clientX+other.clientX)/2-rect.left)/rect.width-.5,
      ((e.clientY+other.clientY)/2-rect.top)/rect.height-.5);
  }
  const ratio = size.value / rect.width / (other ? 2 : 1);
  pan(x.value-(e.clientX-last.clientX)*ratio,y.value-(e.clientY-last.clientY)*ratio);
}
function keys(e:KeyboardEvent) {
  const step = size.value*.1;
  if (e.key==="+" || e.key==="=") magnify(1.25);
  else if (e.key==="-") magnify(.8);
  else if (e.key==="ArrowLeft") pan(x.value-step,y.value);
  else if (e.key==="ArrowRight") pan(x.value+step,y.value);
  else if (e.key==="ArrowUp") pan(x.value,y.value-step);
  else if (e.key==="ArrowDown") pan(x.value,y.value+step);
  else return;
  e.preventDefault();
}
const replay = ref(0);
const ready = ref(false);
const failed = ref(false);
const back = ref<HTMLButtonElement>();
onMounted(() => back.value?.focus());
</script>

<template>
  <div class="moment" ref="lens" @pointerdown.stop.prevent="start" @wheel.stop.prevent="wheel" @keydown="keys"
    @pointermove.stop="move" @lostpointercapture="points.delete($event.pointerId)">
    <svg :viewBox="[x-size/2,y-size/2,size,size].join(' ')" aria-hidden="true">
      <image :href="root+art+'.webp'" :width="width" :height="height"
        @load="ready=true" @error="failed=true" />
      <defs>
        <clipPath id="eyelid"><path d="M1072 400Q1120 296 1200 313Q1192 450 1072 400"/></clipPath>
        <clipPath id="nest"><path d="M1010 270H1210V375Q1125 525 1010 397Z"/></clipPath>
        <clipPath id="bird"><path d="M1035 402Q1072 290 1150 355L1176 379L1144 385L1140 435L1040 440Z"/></clipPath>
        <clipPath id="pigeon"><path d="M518 615L677 549L572 511L703 530L649 438Q777 456 836 565Q925 596 921 710L887 709L861 658L748 677L780 720L742 702L703 733L690 666Z"/></clipPath>
        <clipPath id="spoon"><path d="M629 596Q618 552 683 548L710 516L716 487L751 464L768 458L748 486L788 510L862 568L874 565L863 610L818 606L766 548L726 535L695 572L689 600L638 611Z"/></clipPath>
        <clipPath id="sleeve"><path d="M823 557L863 569L937 538L972 598L933 635L884 646L872 621L833 607Z"/></clipPath>
        <linearGradient id="glass"><stop stop-color="white" stop-opacity="0"/><stop offset=".5" stop-color="#fff5ce" stop-opacity=".42"/><stop offset="1" stop-color="white" stop-opacity="0"/></linearGradient>
      </defs>
      <g v-if="ready" :key="replay">
        <g v-if="id==='sock'" clip-path="url(#nest)">
          <g class="sock"><image :href="root+'sock.webp'" width="1536" height="1024" clip-path="url(#bird)"/></g>
        </g>
        <g v-if="id==='game'" transform="translate(-79 94) scale(.91)">
          <g class="game">
            <image :href="root+'bird.webp'" x="510" y="430" width="416" height="310" clip-path="url(#pigeon)"/>
          </g>
        </g>
        <g v-if="id==='meal'">
          <image :href="root+'serving.webp'" x="618" y="450" width="370" height="215" clip-path="url(#sleeve)"/>
          <g class="meal"><image :href="root+'serving.webp'" x="618" y="450" width="370" height="215" clip-path="url(#spoon)"/></g>
          <ellipse v-for="cx in [201,488]" :key="cx" :cx="cx" cy="429" rx="98" ry="6" class="blade"/>
          <path v-for="i in 6" :key="i" :d="'M'+(490+33*i)+' 660 q-65 -50 0 -95 t0 -110'" class="steam" :style="{ animationDelay:i*.3+'s' }"/>
        </g>
        <GardenWater v-if="id==='garden'"/>
        <g v-if="id==='cat'">
          <g class="wink" clip-path="url(#eyelid)">
            <image :href="root+'cat.webp'" y="120" width="1536" height="1024"/>
            <path d="M1076 399Q1146 409 1196 340" fill="none" stroke="#482616" stroke-width="8"/>
          </g>
          <circle cx="345" cy="408" r="192" fill="none" stroke="#111a" class="iris"/>
        </g>
        <g v-if="id==='tram'">
          <path d="M-400 50H-150L-340 620H-590Z" fill="url(#glass)" class="reflection"/>
          <path d="M1107 447L1098 434" stroke="#ffdb83" stroke-width="3" class="needle"/>
          <circle cx="1127" cy="575" r="9" fill="#99ff62" class="eyes"/>
        </g>
      </g>
    </svg>
    <div class="controls" @pointerdown.stop>
      <p role="status">{{ failed ? "Signal interrupted" : ready ? caption : "Focusing…" }}</p>
      <button aria-label="Zoom out of detail" @click="magnify(.8)">−</button>
      <button ref="back" @click.stop="$emit('close')">Back to city</button>
      <button v-if="ready && !failed" class="replay" @click.stop="replay++">Replay</button>
      <button aria-label="Zoom into detail" :disabled="zoom>=3" @click="magnify(1.25)">+</button>
    </div>
  </div>
</template>

<style scoped>
.moment { position:absolute; inset:0; z-index:9; background:#060b0e; cursor:grab; touch-action:none; animation:arrive .48s ease-out; pointer-events:auto }
svg { width:100%; height:100% }
.controls { position:absolute; bottom:12%; width:78%; left:11%; text-align:center; font:500 clamp(11px,1.6vmin,16px)/1.35 monospace; color:white }
p { margin:0 auto 6px; background:#041012df; padding:5px 9px; width:fit-content; max-width:100% }
button { padding:8px; background:#06191af5; color:#affaff; border:1px solid #91dfe6; font:inherit; cursor:pointer }
button:focus-visible { outline:2px solid orange }
.sock { animation:peek 4s ease-in-out infinite; transform-origin:1100px 425px }
.game { animation:escape 5s ease-in infinite; transform-origin:710px 671px }
.meal { animation:lift 5s ease-in-out infinite; transform-origin:850px 583px }
.steam { fill:none; stroke:#fff9e9; stroke-width:34; filter:blur(16px); opacity:0; animation:rise 2s infinite }
.eyes { animation:flow 4s infinite }
.wink { transform-origin:1130px 384px; animation:wink 3.8s infinite }
.iris { animation:focus 4s infinite }
.reflection { animation:pass 3s linear infinite }
.needle { transform-origin:1107px 447px; animation:rev 2s ease-in-out infinite alternate }
@keyframes peek { 0%,12%,100% { transform:translateY(132px) } 26%,75% { transform:none } 48% { transform:rotate(-14deg) translateY(-13px) } }
@keyframes escape { 0%,27% { transform:none } 35% { transform:rotate(10deg) } 48% { transform:rotate(-18deg) } 71%,100% { transform:translate(700px,-820px) rotate(-23deg) } }
@keyframes lift { 0%,100% { transform:rotate(-4deg) } 35%,75% { transform:rotate(13deg) } }
@keyframes rise { 35% { opacity:.45 } to { transform:translate(64px,-300px); opacity:0 } }
@keyframes flow { 0%,24%,95%,100% { opacity:0 } 35%,83% { opacity:1 } }
@keyframes wink { 0%,20%,31%,100% { transform:scaleY(0) } 24%,27% { transform:scaleY(1) } }
@keyframes focus { 0%,60%,100% { stroke-width:0 } 30% { stroke-width:75 } }
@keyframes pass { to { transform:translateX(2200px) } }
@keyframes rev { to { transform:rotate(-75deg) } }
.moment:active { cursor:grabbing }
.blade { transform-box:fill-box; transform-origin:center; fill:#362c2877; animation:spin .12s infinite alternate }
@keyframes spin { to { transform:scaleX(.2) } }
@keyframes arrive { from { opacity:0; transform:scale(.84) } }
@media(prefers-reduced-motion:reduce) { .moment,.moment * { animation:none } .wink,.iris,.replay { display:none } }
</style>
