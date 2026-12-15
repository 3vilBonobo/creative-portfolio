import { computed, inject, onBeforeUnmount, provide, readonly, shallowRef, type InjectionKey } from "vue";
import { createMusicMeter } from "../services/musicMeter";
import { PLAYLIST } from "../data/radio";
import { createRadioController } from "../services/radioController";

function createRadio() {
  let storage: Storage | undefined;
  try { storage = window.localStorage; } catch { /* Optional preferences. */ }
  const meter = createMusicMeter();
  const controller = createRadioController(PLAYLIST, {
    beforePlay: meter.connect,
    createAudio: () => {
      const media = new Audio();
      media.hidden = true; media.dataset.athensRadio = "";
      document.body.append(media);
      return media;
    }, storage, baseUrl: document.baseURI,
  });
  const state = shallowRef(controller.getState());
  const unsubscribe = controller.subscribe(value => { state.value = value; });
  const opened = shallowRef(false);
  const discovered = shallowRef(false);
  let opener: Element | null = null;
  const track = computed(() => PLAYLIST[state.value.trackIndex]);
  const busy = computed(() => state.value.status === "loading" || state.value.status === "buffering");
  const playing = computed(() => state.value.status === "playing");
  const audible = computed(() => playing.value && !state.value.muted && state.value.volume > 0);
  const statusLabel = computed(() => {
    if (state.value.status === "error") return "Playback error";
    if (!track.value) return "Unavailable";
    if (busy.value) return state.value.status === "buffering" ? "Buffering" : "Connecting";
    if (playing.value) return state.value.muted || state.value.volume === 0 ? "Playing · muted" : "Playing";
    return state.value.status === "paused" ? "Paused" : "Ready";
  });
  function hide() {
    opened.value = false;
    if (opener instanceof HTMLElement || opener instanceof SVGElement) opener.focus({ preventScroll: true });
    opener = null;
  }
  return {
    state: readonly(state), track, busy, playing, audible, statusLabel, opened: readonly(opened), discovered: readonly(discovered), playlist: PLAYLIST,
    ...controller, meter,
    show() { discovered.value = true; if (!opened.value) { opener = document.activeElement; opened.value = true; } },
    hide,
    close() { controller.stop(); discovered.value = false; hide(); },
    dispose() { unsubscribe(); controller.dispose(); meter.dispose(); },
  };
}
type Radio = ReturnType<typeof createRadio>;
const key: InjectionKey<Radio> = Symbol("athens-radio");
export function provideRadio() {
  const radio = createRadio(); provide(key, radio); onBeforeUnmount(radio.dispose); return radio;
}
export function useRadio() {
  const radio = inject(key);
  if (!radio) throw new Error("Radio requires AppShell");
  return radio;
}
