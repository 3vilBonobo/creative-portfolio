/** Attach once to the player's single element, and only after a playback gesture. */
export function createMusicMeter() {
  let context: AudioContext | undefined;
  let analyser: AnalyserNode | undefined;
  let source: MediaElementAudioSourceNode | undefined;
  const samples = new Uint8Array(512);

  async function connect(media: HTMLAudioElement) {
    if (!window.AudioContext) return;
    try {
      const audio = context ??= new AudioContext();
      if (audio.state !== "running") await audio.resume();
      if (context !== audio || source || audio.state !== "running") return;
      const meter = audio.createAnalyser();
      meter.fftSize = samples.length * 2;
      meter.smoothingTimeConstant = .78;
      // Keep the output independent of the meter so drawing can stop at any time.
      source = audio.createMediaElementSource(media);
      source.connect(audio.destination);
      source.connect(meter);
      analyser = meter;
    } catch {
      // Browsers without Web Audio or with restricted contexts retain native playback.
    }
  }

  return {
    connect,
    read() {
      if (!analyser || context?.state !== "running") return;
      analyser.getByteFrequencyData(samples);
      return samples;
    },
    dispose() {
      source?.disconnect();
      analyser?.disconnect();
      void context?.close().catch(() => {});
      context = undefined;
      source = analyser = undefined;
    },
  };
}
