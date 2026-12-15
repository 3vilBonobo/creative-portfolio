# Afterhours

Open the playlist from the studio laptop or **Explore Studio → Afterhours playlist**.
The app creates a single audio element when the listener presses Play or chooses a song.
Minimize or press Escape to keep listening while exploring the portfolio.
Close stops playback and dismisses both players. The selected song and volume
are saved locally. Reopening never starts playback automatically.

## Track catalogue

Edit `PLAYLIST` in `src/data/radio.ts`. Track order determines the initial queue.
Each new song needs a stable ID, display title and duration in seconds.
Place matching `<id>.mp3` and `<id>.jpg` files in `public/audio/afterhours/`.
And Still I Call retains its existing MP3 path. Covers come from the supplied
audio files. The progress bars are decorative and the playhead follows media time.

Original tracks use Irinella Boutsika as artist and lyricist. For the three
remixes, the player identifies Irinella Boutsika as remixer and separately
credits the original lyricist and composer.

## Controls and verification

- Click a song to play it. Click the selected song to pause or resume.
- Previous and Next follow the queue. Shuffle keeps the current song first.
- Repeat cycles through off, all and one. The default queue stops at the end.
- Optional shortcuts use square brackets to skip and M to toggle mute.
  They are disabled while the player is closed or another experience is active.
- Use Node 26 and run `npm test` and `node node_modules/vue-tsc/bin/vue-tsc.js --noEmit`.
  Check the laptop, mobile menu, sound controls and both hosting paths as described
  in the [README](../README.md).
