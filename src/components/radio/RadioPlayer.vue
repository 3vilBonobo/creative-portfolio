<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRadio } from "../../composables/useRadio";
import { ARTIST } from "../../data/radio";
import PlaybackWave from "./PlaybackWave.vue";
import RadioIcon from "./RadioIcon.vue";
import RadioArtwork from "./RadioArtwork.vue";
import "../../radio.css";

const radio = useRadio();
const { state, track, opened, discovered, playing, busy, statusLabel, playlist } = radio;
const dialog = ref<HTMLDialogElement>();
const shortcuts = ref(false);
const utilityHost = ref<HTMLElement | null>(null);
let modalObserver: MutationObserver | undefined;
function syncUtilityHost() {
  // Native modal dialogs make siblings inert. Keep one-tap mute in the active
  // experience, also letting existing focus traps include these same controls.
  const candidates = [...document.querySelectorAll<HTMLElement>('dialog[open], .telescope-app, .aquarium-app, .puzzle-book')];
  const host = candidates.reverse().find(el => el !== dialog.value && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden') ?? null;
  if (utilityHost.value !== host) utilityHost.value = host;
}
watch(opened, async open => {
  await nextTick();
  if (open && !dialog.value?.open) {
    dialog.value?.showModal();
    dialog.value?.scrollTo({ top: 0 });
  }
  else if (!open && dialog.value?.open) dialog.value?.close();
});
function dialogKeys(event: KeyboardEvent) {
  if (event.key !== "Tab" || !dialog.value) return;
  const controls = [...dialog.value.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), summary, [href], [tabindex="0"]')].filter(el => el.getClientRects().length);
  const first = controls[0], last = controls[controls.length - 1];
  if (!first || !last) return;
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}
const silent = computed(() => state.value.muted || state.value.volume === 0);
const lyricLanguage = computed(() => {
  if (track.value.id === "tiefer") return "de";
  if (track.value.id === "anemodarmena-ypsi" || track.value.id === "pali-den-eisai-edo") return "el";
  return "en";
});
const views = ["Playlist", "Lyrics"] as const;
const view = ref<typeof views[number]>("Playlist");
const rows = ref<HTMLElement>();
const words = ref<HTMLElement>();
const progress = computed(() => Math.min(100, state.value.position / (state.value.duration || track.value.duration) * 100) + "%");

function switchView(event: KeyboardEvent) {
  if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  if (event.key === "Home") view.value = "Playlist";
  else if (event.key === "End") view.value = "Lyrics";
  else view.value = view.value === "Playlist" ? "Lyrics" : "Playlist";
  document.getElementById("ah-tab-" + view.value)?.focus();
}

watch(track, () => { if (words.value) words.value.scrollTop = 0; });
watch([opened, view, track], async () => {
  await nextTick();
  if (!opened.value || view.value !== "Playlist") return;
  const list = rows.value;
  const current = list?.querySelector<HTMLElement>('[aria-current="true"]');
  if (!list || !current) return;
  const top = current.offsetTop;
  if (top < list.scrollTop || top + current.offsetHeight > list.scrollTop + list.clientHeight) {
    list.scrollTop = top - (list.clientHeight - current.offsetHeight) / 2;
  }
});
const total = playlist.reduce((sum, item) => sum + item.duration, 0);
function time(seconds: number) {
  return Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
}
function choose(index: number) {
  if (index === state.value.trackIndex) radio.togglePlayback();
  else radio.selectTrack(index);
}
function keydown(event: KeyboardEvent) {
  if (!discovered.value || !shortcuts.value || event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const target = event.target;
  if (target instanceof Element && target.closest('input, textarea, select, button, summary, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="slider"], [role="combobox"]')) return;
  if ([...document.querySelectorAll('.telescope-app, .aquarium-app, .puzzle-book, .mouse-office, dialog[open]:not(.radio-dialog)')].some(el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden')) return;
  if (event.key === "[" || event.key === "]") { event.preventDefault(); if (event.key === "[") radio.previousTrack(); else radio.nextTrack(); }
  else if (event.key.toLowerCase() === "m") { event.preventDefault(); radio.toggleMute(); }
}
onMounted(() => {
  window.addEventListener("keydown", keydown);
  modalObserver = new MutationObserver(syncUtilityHost);
  modalObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["open"] });
  syncUtilityHost();
});
onBeforeUnmount(() => { modalObserver?.disconnect(); window.removeEventListener("keydown", keydown); dialog.value?.close(); });
</script>
<template>
  <Teleport :to="utilityHost ?? 'body'">
    <div v-if="discovered" v-show="!opened" class="radio-global" :class="{ 'is-playing': playing }" :style="{ '--progress': progress }" role="group" aria-label="Afterhours controls">
      <button class="radio-global__open" type="button" aria-label="Open Afterhours" aria-haspopup="dialog" :disabled="!!utilityHost" @click="radio.show">
        <RadioArtwork :track="track" /><span>{{ track.title }}<small><span v-if="playing" class="ah-meter" aria-hidden="true"><i/><i/><i/><i/></span>{{ statusLabel }}</small></span>
      </button>
      <button aria-label="Previous track" title="Previous track" @click="radio.previousTrack"><RadioIcon name="previous" /></button>
      <button class="ah-mini-play" :aria-label="playing || busy ? 'Pause' : 'Play'" @click="radio.togglePlayback"><RadioIcon :name="playing || busy ? 'pause' : 'play'" /></button>
      <button aria-label="Next track" @click="radio.nextTrack"><RadioIcon name="next" /></button>
      <button :aria-label="silent ? 'Unmute' : 'Mute'" @click="radio.toggleMute"><RadioIcon :name="silent ? 'muted' : 'sound'" /></button>
      <button class="radio-close" aria-label="Close Afterhours" title="Close Afterhours" @click="radio.close">×</button>
    </div>
  </Teleport>
  <Teleport to="body">
    <dialog ref="dialog" class="radio-dialog" :class="{ 'is-playing': playing }" aria-labelledby="radio-title" @keydown="dialogKeys" @cancel.prevent="radio.hide" @close="radio.hide" @click.self="radio.hide">
      <header class="radio-heading">
        <h2 id="radio-title"><RadioIcon name="wave" />Afterhours</h2>
        <p>The things I make when I should be sleeping.</p>
        <button autofocus aria-label="Minimize Afterhours" title="Minimize" @click="radio.hide">−</button>
        <button aria-label="Close Afterhours" title="Close Afterhours" @click="radio.close">×</button>
      </header>
      <div class="ah-body">
        <section class="ah-now" aria-label="Now playing">
          <div class="ah-cover">
            <img class="ah-glow" :src="track.artwork" alt="" />
            <RadioArtwork :key="track.id" :track="track" />
          </div>
          <div class="ah-info" aria-live="polite">
            <h3>{{ track.title }} <small v-if="track.composer">Remix</small></h3>
            <p>{{ track.composer ? "Remix by " : "" }}{{ ARTIST }}</p>
            <p v-if="track.lyricist">Lyrics · {{ track.lyricist }}</p>
            <p v-else>Instrumental</p>
            <p v-if="track.composer">Music · {{ track.composer }}</p>
            <p v-if="state.error" role="alert">{{ state.error }}</p>
            <p v-else-if="busy">{{ statusLabel }}</p>
          </div>
          <div class="ah-seek">
            <span>{{ time(state.position) }}</span>
            <label>
              <PlaybackWave :progress="progress" />
              <input aria-label="Seek" type="range" min="0" step="1" :max="state.duration || track.duration" :disabled="!state.duration" :value="state.position" :aria-valuetext="time(state.position)" @input="radio.seek(($event.target as HTMLInputElement).valueAsNumber)" />
            </label>
            <span>{{ time(track.duration) }}</span>
          </div>
          <div class="ah-transport">
            <button aria-label="Shuffle" title="Shuffle" :aria-pressed="state.shuffle" @click="radio.toggleShuffle"><RadioIcon name="shuffle" /></button>
            <button aria-label="Previous track" title="Previous track" @click="radio.previousTrack"><RadioIcon name="previous" /></button>
            <button class="ah-play" :aria-label="playing || busy ? 'Pause' : 'Play'" @click="radio.togglePlayback"><RadioIcon :name="playing || busy ? 'pause' : 'play'" /></button>
            <button aria-label="Next track" title="Next track" @click="radio.nextTrack"><RadioIcon name="next" /></button>
            <button :aria-label="'Repeat '+state.repeat" :title="'Repeat '+state.repeat" :aria-pressed="state.repeat !== 'off'" @click="radio.cycleRepeat"><RadioIcon name="repeat" /><sup v-if="state.repeat === 'one'">1</sup></button>
          </div>
          <div class="ah-volume">
            <button :aria-label="silent ? 'Unmute' : 'Mute'" @click="radio.toggleMute"><RadioIcon :name="silent ? 'muted' : 'sound'" /></button>
            <input aria-label="Volume" type="range" min="0" max="1" step=".01" :value="state.volume" @input="radio.setVolume(($event.target as HTMLInputElement).valueAsNumber)" />
          </div>
        </section>
        <section class="ah-list" aria-label="Music library">
          <div class="ah-tabs" role="tablist" aria-label="Afterhours views">
            <button v-for="name in views" :id="'ah-tab-'+name" :key="name" role="tab"
              :aria-controls="'ah-panel-'+name" :aria-selected="view === name"
              :tabindex="view === name ? 0 : -1" @click="view = name" @keydown="switchView">
              {{ name }}
            </button>
            <span>{{ playlist.length }} tracks · {{ Math.round(total / 60) }} min</span>
          </div>
          <div v-show="view === 'Playlist'" id="ah-panel-Playlist" ref="rows" class="ah-rows" role="tabpanel" aria-labelledby="ah-tab-Playlist">
            <button v-for="(item,index) in playlist" :key="item.id" :aria-current="index === state.trackIndex ? 'true' : undefined"
              :aria-label="(index === state.trackIndex && (playing || busy) ? 'Pause ' : 'Play ') + item.title + (item.composer ? ' remix' : '')"
              @click="choose(index)">
              <span v-if="index === state.trackIndex && playing" class="ah-meter" aria-hidden="true"><i/><i/><i/><i/></span>
              <RadioIcon v-else-if="index === state.trackIndex" name="play" />
              <span v-else>{{ String(index+1).padStart(2,'0') }}</span>
              <RadioArtwork :track="item" />
              <b>{{ item.title }} <small v-if="item.composer">Remix</small></b>
              <span>{{ time(item.duration) }}</span>
            </button>
          </div>
          <div v-show="view === 'Lyrics'" id="ah-panel-Lyrics" ref="words" class="ah-lyrics" role="tabpanel" aria-labelledby="ah-tab-Lyrics" tabindex="0">
            <h3>{{ track.title }}</h3>
            <p v-if="track.lyricist" class="ah-byline">Lyrics by {{ track.lyricist }}</p>
            <div v-if="track.lyrics" :lang="lyricLanguage">
              <p v-for="(verse, index) in track.lyrics.split('\n\n')" :key="index">{{ verse }}</p>
            </div>
            <p v-else class="ah-instrumental"><RadioIcon name="wave" /> Instrumental</p>
          </div>
          <label class="ah-keys" title="[ and ] skip tracks, M toggles mute"><input v-model="shortcuts" type="checkbox" /> Keyboard shortcuts <span>[ &nbsp; ] &nbsp; Skip &nbsp; · &nbsp; M &nbsp; Mute</span></label>
        </section>
      </div>
    </dialog>
  </Teleport>
</template>
