import { lyricsById } from "./afterhoursLyrics.ts";
import type { Track } from "../types/radio";
import { assetUrl } from "../services/assetUrl.ts";

export const ARTIST = "Irinella Boutsika";

function song(id: string, title: string, duration: number, lyricist: string | null = ARTIST, composer?: string): Track {
  const base = assetUrl("/audio/afterhours/" + id);
  return {
    id, title, duration, lyricist, lyrics: lyricsById[id], composer, artwork: base + ".jpg",
    src: id === "and-still-i-call"
      ? assetUrl("/audio/radio/404-fm/And still I call (Remix) (Remix) (Remastered).mp3")
      : base + ".mp3",
  };
}

export const PLAYLIST = [
  song("and-still-i-call", "And Still I Call", 339),
  song("electronic-sunset", "Electronic Sunset", 195, null),
  song("soft-damage", "Soft Damage", 182),
  song("tiefer", "Tiefer", 217),
  song("we-become", "We Become", 290),
  song("after-the-bloom", "After the Bloom", 193),
  song("let-me-in", "Let Me In", 230),
  song("too-late", "Too Late", 463),
  song("tech-med-pop-folk", "Tech Med Pop Folk", 244, null),
  song("rise", "Rise", 131),
  song("absorb-me", "Absorb Me", 302),
  song("in-the-air-tonight", "In the Air Tonight", 309, "Phil Collins", "Phil Collins"),
  song("anemodarmena-ypsi", "Ανεμοδαρμένα Ύψη", 218, "Ελένη Γιαννατσούλια", "Γιώργος Σαμπάνης"),
  song("pali-den-eisai-edo", "Πάλι Δεν Είσαι Εδώ", 312, "Βασίλης Γιαννόπουλος", "Κυριάκος Παπαδόπουλος"),
];
