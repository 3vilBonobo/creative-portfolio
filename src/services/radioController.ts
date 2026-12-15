import type { RadioState, Track } from "../types/radio";

interface RadioOptions {
  beforePlay?: (media: HTMLAudioElement) => void;
  createAudio: () => HTMLAudioElement;
  storage?: Pick<Storage, "getItem" | "setItem">;
  baseUrl: string;
}
const STORAGE_KEY = "athens-radio-v1";

/** One lazy media element, owned by the application, independent of its views. */
export function createRadioController(playlist: readonly Track[], options: RadioOptions) {
  const state: RadioState = {
    position: 0, duration: 0, shuffle: false, repeat: "off",
    trackIndex: 0, status: "idle", volume: .45, muted: false, activated: false, error: null,
  };
  try {
    const saved = JSON.parse(options.storage?.getItem(STORAGE_KEY) ?? "null");
    const index = playlist.findIndex(item => item.id === saved?.trackId);
    if (index >= 0) state.trackIndex = index;
    if (typeof saved?.volume === "number" && Number.isFinite(saved.volume)) state.volume = Math.max(0, Math.min(1, saved.volume));
  } catch { /* Storage denial or old preferences must not prevent listening. */ }
  let audio: HTMLAudioElement | undefined;
  let wanted = false, generation = 0, operation = 0, disposed = false;
  let loadedTrack = "";
  let unbind = () => {};
  const subscribers = new Set<(value: RadioState) => void>();
  const track = () => playlist[state.trackIndex];
  const indices = playlist.map((_, index) => index);
  let order = [...indices];
  if (!track()) state.status = "offline";
  function publish() { subscribers.forEach(listener => listener({ ...state })); }
  function save() {
    try { options.storage?.setItem(STORAGE_KEY, JSON.stringify({ trackId: track()?.id, volume: state.volume })); } catch { /* Private browsing. */ }
  }
  function release() {
    state.position = state.duration = 0;
    generation++; operation++; unbind(); unbind = () => {}; loadedTrack = "";
    if (audio) { audio.pause(); audio.removeAttribute("src"); audio.load(); }
  }
  function fail(message: string) {
    wanted = false; state.status = "error"; state.error = message;
    audio?.pause(); publish();
  }
  function prepare() {
    const current = track();
    if (!current) return undefined;
    const url = new URL(current.src, options.baseUrl).href;
    if (audio && loadedTrack === current.id && audio.src === url && !audio.error) return audio;
    release();
    audio ??= options.createAudio();
    const media = audio, session = generation;
    media.preload = "none"; media.volume = state.volume; media.muted = state.muted;
    const listeners: [string, EventListener][] = [];
    // Check native state as well as the source generation: queued events from a
    // replaced resource can otherwise be delivered to the new event handlers.
    const valid = () => !disposed && generation === session && media.currentSrc === url;
    function listen(name: string, handler: () => void) {
      const listener = () => { if (valid()) handler(); };
      media.addEventListener(name, listener); listeners.push([name, listener]);
    }
    listen("loadedmetadata", () => {
      if (Number.isFinite(media.duration)) state.duration = media.duration;
      publish();
    });
    listen("timeupdate", () => {
      state.position = media.currentTime;
      publish();
    });
    listen("playing", () => {
      if (!wanted) { media.pause(); return; }
      if (!media.paused && media.readyState >= 2) { state.status = "playing"; state.error = null; publish(); }
    });
    listen("waiting", () => { if (wanted && !media.paused && media.readyState < 3) { state.status = "buffering"; publish(); } });
    listen("pause", () => {
      if (media.paused && !media.ended && state.status !== "error") {
        wanted = false; state.status = "paused"; publish();
      }
    });
    listen("error", () => { if (media.error) fail("This song could not be loaded. Try again or choose another track."); });
    listen("ended", () => {
      if (!media.ended || !wanted) return;
      if (state.repeat === "one") selectTrack(state.trackIndex);
      else if (state.repeat === "off" && order[order.length - 1] === state.trackIndex) {
        stop();
        selectTrack(order[0], false);
      } else nextTrack();
    });
    unbind = () => listeners.forEach(([name, listener]) => media.removeEventListener(name, listener));
    loadedTrack = current.id; media.src = url; media.load();
    return media;
  }
  async function play() {
    if (disposed) return;
    if (!track()) { wanted = false; state.status = "offline"; publish(); return; }
    wanted = true; state.activated = true; state.error = null; state.status = "loading";
    const media = prepare();
    if (!media) return;
    const attempt = ++operation, session = generation;
    publish();
    try {
      options.beforePlay?.(media);
      await media.play();
      if (disposed || session !== generation || attempt !== operation) return;
      if (!wanted) { media.pause(); return; }
      if (!media.paused && media.readyState >= 2) { state.status = "playing"; publish(); }
    } catch {
      if (!disposed && session === generation && attempt === operation && wanted) {
        fail("Playback did not start. Press Play to retry or choose another track.");
      }
    }
  }
  function pause() {
    wanted = false; operation++; audio?.pause();
    state.status = track() ? "paused" : "offline"; publish();
  }
  function stop() {
    wanted = false;
    release();
    state.activated = false;
    state.status = track() ? "idle" : "offline";
    state.error = null;
    publish();
  }
  function selectTrack(index: number, resume = true) {
    if (disposed || !playlist[index]) return;
    wanted = false;
    release();
    state.trackIndex = index;
    state.status = "idle";
    state.error = null;
    save();
    if (resume) void play();
    else publish();
  }
  function step(direction: number) {
    const index = order.indexOf(state.trackIndex);
    selectTrack(order[(index + direction + order.length) % order.length], wanted);
  }
  function nextTrack() { step(1); }
  function previousTrack() { step(-1); }
  function toggleShuffle() {
    state.shuffle = !state.shuffle;
    order = [...indices];
    if (state.shuffle && order.length) {
      // Keep the current song first, then shuffle the remaining queue once.
      order.unshift(...order.splice(state.trackIndex, 1));
      for (let i = order.length - 1; i > 1; i--) {
        const j = 1 + Math.floor(Math.random() * i);
        [order[i], order[j]] = [order[j], order[i]];
      }
    }
    publish();
  }
  return {
    getState: () => ({ ...state }),
    subscribe(listener: (value: RadioState) => void) { subscribers.add(listener); listener({ ...state }); return () => { subscribers.delete(listener); }; },
    stop, play, pause, selectTrack, previousTrack, nextTrack, toggleShuffle,
    cycleRepeat() {
      state.repeat = state.repeat === "off" ? "all" : state.repeat === "all" ? "one" : "off";
      publish();
    },
    seek(seconds: number) {
      if (!audio || !state.duration || !Number.isFinite(seconds)) return;
      audio.currentTime = Math.min(state.duration, Math.max(0, seconds));
      state.position = audio.currentTime;
      publish();
    },
    togglePlayback() { if (wanted) pause(); else void play(); },
    setVolume(value: number) {
      if (!Number.isFinite(value)) return;
      state.volume = Math.max(0, Math.min(1, value)); if (audio) audio.volume = state.volume;
      save(); publish();
    },
    toggleMute() {
      // A silent volume slider can be restored with the same one-tap control.
      if (state.volume === 0 && !state.muted) { state.volume = .45; save(); }
      else state.muted = !state.muted;
      if (audio) { audio.muted = state.muted; audio.volume = state.volume; }
      publish();
    },
    dispose() { disposed = true; wanted = false; release(); subscribers.clear(); audio?.remove?.(); audio = undefined; },
  };
}
