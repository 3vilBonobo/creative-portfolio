<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from "vue";

const props = defineProps<{ distant?: boolean }>();
const parts = import.meta.env.BASE_URL + "hero/telescope/neighbourhood/garden-parts.webp";
const root = ref<SVGGElement>();
const sprinkler = ref<SVGGElement>();
const tentacle = ref<SVGGElement>();
const can = ref<SVGGElement>();
const mist = ref<SVGPathElement>();
const beads = ref<SVGPathElement>();
const highlights = ref<SVGPathElement>();
const motion = matchMedia("(prefers-reduced-motion: reduce)");
let frame = 0;
let visible = false;
let observer: IntersectionObserver;
let start = 0;
let last = 0;

function rotate(x:number, y:number, cx:number, cy:number, degrees:number) {
  const a = degrees * Math.PI / 180;
  return {
    x: cx + (x-cx)*Math.cos(a) - (y-cy)*Math.sin(a),
    y: cy + (x-cx)*Math.sin(a) + (y-cy)*Math.cos(a),
  };
}
function ramp(t:number) {
  const u = Math.min(1,Math.max(0,t));
  return u*u*(3-2*u);
}

// Evaluate each drop at its release time so it continues under gravity as the arm turns.
function pose(t:number) {
  const phase = t % 8;
  const sweep = -6 + 10*ramp((phase-.4)/2.6) - 10*ramp((phase-3.1)/3.2);
  const lift = 13*(ramp((phase-1)/1.2)-ramp((phase-6)/1.3));
  const tilt = -29*(ramp((phase-2)/.85)-ramp((phase-5.5)/.8));
  return { sweep, lift, tilt };
}

function draw(t:number) {
  const far = props.distant;
  const { sweep, lift, tilt } = pose(t);
  sprinkler.value?.setAttribute("transform", far ? `rotate(${sweep} 676 913)` : `rotate(${sweep} 1306 83)`);
  tentacle.value?.setAttribute("transform", `rotate(${lift} 930 635)`);
  can.value?.setAttribute("transform", `rotate(${tilt} 816 493)`);

  const lines = ["","",""];
  const point = (n:number) => Math.round(n*10)/10;
  function stroke(layer:number,x:number,y:number,dx:number,dy:number) {
    lines[layer] += `M${point(x)} ${point(y)}l${point(dx)} ${point(dy)}`;
  }
  function spray(small:boolean) {
    const count = small ? 6 : far ? 7 : 26;
    const scale = far ? .082 : 1;
    const interval = far ? .052 : .022;
    for (let i=0;i<count;i++) {
      const spread = (i+.5)/count-.5;
      const delay = interval*((i*.618)%1);
      const tick = Math.floor((t-delay)/interval);
      for (let j=0;j<=Math.ceil(.68/interval);j++) {
        const release = (tick-j)*interval+delay;
        if (release<0) continue;
        const phase = release%8;
        const elapsed = phase-(small ? 2.64 : .55);
        const duration = small ? 2.98 : 4.65;
        if (elapsed<0 || elapsed>duration+.65) continue;
        const seed = Math.sin((tick-j)*17.31+i*75.67);
        const drip = elapsed>duration;
        if (drip && (i!==Math.floor(count/2) || (tick-j)%6)) continue;
        const pressure = drip ? .045 : .25+.75*ramp(elapsed/.28)*ramp((duration-elapsed)/.22);
        const p = pose(release);
        let origin;
        if (small) {
          const tip = rotate(698,559+spread*31,816,493,p.tilt);
          origin = rotate(tip.x,tip.y,930,635,p.lift);
        } else if (far) {
          origin = rotate(601+spread*6,870+spread*5,676,913,p.sweep);
        } else {
          origin = rotate(758+spread*99,225+spread*64+6*Math.sin(i*8),1306,83,p.sweep);
        }
        const vx = -(small ? 380+spread*120 : 820-spread*330+24*p.sweep)*pressure + seed*26;
        const vy = (small ? 135 : 360+spread*145)*pressure;
        const age = t-release;
        const fall = small ? 162+spread*34 : 394+spread*93+28*Math.cos(i*3);
        const impact = (Math.sqrt(vy*vy+3600*fall)-vy)/1800;
        const a = Math.min(age,impact);
        const x = origin.x + scale*vx*a;
        const y = origin.y + scale*(vy*a+900*a*a);
        if (age>impact) {
          const bounce = age-impact;
          if (!far && bounce<.115 && seed>.25)
            stroke(2,x+seed*270*bounce,y-750*bounce*(.12-bounce)*4,1,1.5);
          continue;
        }
        const length = drip ? .004 : interval*(age<.16+seed*.06 ? 1.12 : .08+.26*(1+seed)/2);
        const tail = Math.min(age,length);
        stroke(seed>.77 ? 2 : seed<-.35 ? 0 : 1,x,y,-vx*tail*scale,-tail*(vy+900*(2*age-tail))*scale);
      }
    }
  }
  spray(false);
  if (!far) spray(true);
  mist.value?.setAttribute("d",lines[0]);
  beads.value?.setAttribute("d",lines[1]);
  highlights.value?.setAttribute("d",lines[2]);
}

function animate(now:number) {
  if (!start) start=now;
  if (now-last>=32) {
    draw((now-start)/1000);
    last=now;
  }
  frame=requestAnimationFrame(animate);
}
function sync() {
  cancelAnimationFrame(frame);
  if (motion.matches) draw(4);
  else if (visible && !document.hidden) frame=requestAnimationFrame(animate);
}
onMounted(()=>{
  observer = new IntersectionObserver(([entry])=>{ visible=entry.isIntersecting; sync(); });
  observer.observe(root.value!);
  motion.addEventListener("change",sync);
  document.addEventListener("visibilitychange",sync);
  sync();
});
onBeforeUnmount(()=>{
  observer.disconnect();
  motion.removeEventListener("change",sync);
  document.removeEventListener("visibilitychange",sync);
  cancelAnimationFrame(frame);
});
</script>

<template>
  <g ref="root" pointer-events="none">
    <g v-if="distant" ref="sprinkler">
      <use href="#athens-cast" clip-path="url(#cut-arm)"/>
    </g>
    <template v-else>
      <defs>
        <image id="garden-tools" :href="parts" width="1536" height="1024"/>
        <clipPath id="upper-arm"><path d="M0 0H1536V345H0Z"/></clipPath>
        <clipPath id="can-handle"><path d="M650 475H803L807 502L831 514L846 618H650Z"/></clipPath>
        <clipPath id="brass-limb"><path d="M803 450H960V665H847V518L806 502Z"/></clipPath>
      </defs>
      <g ref="sprinkler">
        <use href="#garden-tools" clip-path="url(#upper-arm)"/>
      </g>
      <g ref="tentacle">
        <g ref="can"><use href="#garden-tools" clip-path="url(#can-handle)"/></g>
        <use href="#garden-tools" clip-path="url(#brass-limb)"/>
      </g>
    </template>
    <g fill="none" stroke-linecap="round">
      <path ref="mist" stroke="#abd5e660" :stroke-width="distant ? .52 : 3.6"/>
      <path ref="beads" stroke="#def5ff89" :stroke-width="distant ? .68 : 2.1"/>
      <path ref="highlights" stroke="#fff9dfcb" :stroke-width="distant ? .8 : 2.7"/>
    </g>
  </g>
</template>
