export interface Track {
  id: string;
  title: string;
  src: string;
  artwork: string;
  duration: number;
  lyricist: string | null;
  lyrics?: string;
  composer?: string;
}

export interface RadioState {
  trackIndex: number;
  status: "idle" | "loading" | "playing" | "buffering" | "paused" | "offline" | "error";
  volume: number;
  muted: boolean;
  activated: boolean;
  error: string | null;
  position: number;
  duration: number;
  shuffle: boolean;
  repeat: "off" | "all" | "one";
}
