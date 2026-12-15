import test from 'node:test';
import assert from 'node:assert/strict';
import { createRadioController } from '../src/services/radioController.ts';
import { PLAYLIST, ARTIST } from '../src/data/radio.ts';
import { existsSync } from 'node:fs';

class FakeAudio extends EventTarget {
  src = ''; currentSrc = ''; paused = true; ended = false; error = null;
  readyState = 0; volume = 1; muted = false; preload = ''; calls = 0;
  pending = [];
  load() { this.currentSrc = this.src; this.error = null; this.ended = false; this.readyState = 0; }
  removeAttribute() { this.src = ''; }
  pause() { this.paused = true; this.dispatchEvent(new Event('pause')); }
  play() { this.calls++; this.paused = false; return new Promise((resolve,reject) => this.pending.push({resolve,reject})); }
  start(index = this.pending.length - 1) { this.readyState = 4; this.dispatchEvent(new Event('playing')); this.pending[index].resolve(); }
}
const song = id => ({id,title:id,artist:'Artist',src:`/audio/${id}.mp3`});
function fixture(saved = null, tracks = [song('one'), song('two'), song('three')]) {
  let count = 0; const audio = new FakeAudio(); let stored = saved;
  const controller = createRadioController(tracks, {createAudio:() => {count++; return audio;},baseUrl:'https://portfolio.test/',storage:{getItem:() => stored,setItem:(_key,value) => {stored=value;}}});
  return {controller,audio,count:()=>count,saved:()=>JSON.parse(stored)};
}
const tick = () => new Promise(resolve => queueMicrotask(resolve));

test('silent initialization, track navigation and mute never create or fetch media', () => {
  const f = fixture();
  f.controller.nextTrack(); f.controller.toggleMute();
  assert.equal(f.controller.getState().trackIndex, 1);
  f.controller.previousTrack();
  assert.equal(f.count(),0); assert.equal(f.controller.getState().activated,false);
});
test('closing cancels pending playback, unloads audio and allows a fresh play', async () => {
  const {controller, audio} = fixture();
  const pending = controller.play();
  controller.stop();
  audio.start();
  await pending;
  assert.equal(audio.paused, true);
  assert.equal(audio.src, '');
  assert.equal(controller.getState().status, 'idle');
  assert.equal(controller.getState().activated, false);
  const restarted = controller.play();
  audio.start();
  await restarted;
  assert.equal(controller.getState().status, 'playing');
  controller.stop();
  assert.equal(audio.paused, true);
});

test('play, buffering, pause, mute and volume share one media element', async () => {
  const f = fixture(); const started = f.controller.play();
  assert.equal(f.controller.getState().status,'loading'); f.audio.start(); await started;
  assert.equal(f.controller.getState().status,'playing');
  f.audio.readyState=2; f.audio.dispatchEvent(new Event('waiting'));
  assert.equal(f.controller.getState().status,'buffering');
  f.controller.toggleMute(); f.controller.setVolume(.2);
  assert.equal(f.audio.muted,true); assert.equal(f.audio.volume,.2); assert.equal(f.audio.paused,false);
  f.controller.pause(); assert.equal(f.audio.paused,true); assert.equal(f.controller.getState().status,'paused');
  const resumed = f.controller.play(); f.audio.start(); await resumed; assert.equal(f.count(),1);
});
test('pause wins over unresolved play and late playing events', async () => {
  const f=fixture(); const started=f.controller.play(); f.controller.pause();
  f.audio.paused=false; f.audio.start(); await started;
  assert.equal(f.audio.paused,true); assert.equal(f.controller.getState().status,'paused');
});
test('rapid switches ignore obsolete play rejections and stale media state', async () => {
  const f=fixture(); const old=f.controller.play();
  f.controller.selectTrack(2); f.controller.selectTrack(0);
  assert.equal(f.audio.pending.length,3); assert.equal(f.count(),1);
  f.audio.currentSrc='https://portfolio.test/audio/three.mp3'; f.audio.error={code:4};
  f.audio.dispatchEvent(new Event('error'));
  assert.equal(f.controller.getState().status,'loading');
  f.audio.currentSrc=f.audio.src; f.audio.error=null;
  f.audio.dispatchEvent(new Event('ended')); f.audio.dispatchEvent(new Event('pause'));
  assert.equal(f.controller.getState().trackIndex,0);
  f.audio.pending[0].reject(new Error('old')); await old;
  f.audio.start(2); await tick(); assert.equal(f.controller.getState().status,'playing');
});
function finish(audio) {
  audio.ended = true;
  audio.paused = true;
  audio.dispatchEvent(new Event('ended'));
}
test('ordered playback stops at the end unless repeat is enabled', () => {
  const {controller, audio} = fixture();
  controller.play();
  finish(audio);
  assert.match(audio.src,/two/);
  finish(audio);
  assert.match(audio.src,/three/);
  finish(audio);
  assert.equal(audio.src,'');
  assert.equal(controller.getState().status,'idle');
  controller.cycleRepeat();
  controller.selectTrack(2);
  finish(audio);
  assert.match(audio.src,/one/);
  controller.cycleRepeat();
  finish(audio);
  assert.match(audio.src,/one/);
  controller.cycleRepeat();
  assert.equal(controller.getState().repeat,'off');
});
test('shuffle keeps the playing track and previous follows the queue', () => {
  const {controller} = fixture();
  controller.selectTrack(1);
  controller.toggleShuffle();
  const current = () => controller.getState().trackIndex;
  assert.equal(current(),1);
  controller.nextTrack();
  const second = current();
  controller.nextTrack();
  assert.equal(new Set([1, second, current()]).size,3);
  controller.previousTrack();
  assert.equal(current(),second);
});
test('seek clamps to the loaded track and resets on switch', () => {
  const {controller,audio} = fixture();
  controller.play();
  audio.duration = 90;
  audio.dispatchEvent(new Event('loadedmetadata'));
  controller.seek(100);
  assert.equal(audio.currentTime,90);
  controller.seek(15);
  assert.equal(controller.getState().position,15);
  controller.nextTrack();
  assert.equal(controller.getState().position,0);
  assert.equal(controller.getState().duration,0);
});
test('errors are recoverable and never create duplicate audio instances', async () => {
  const f=fixture(); const started=f.controller.play(); f.audio.pending[0].reject(new Error('blocked')); await started;
  assert.equal(f.controller.getState().status,'error'); assert.equal(f.audio.paused,true);
  const retry=f.controller.play(); f.audio.start(); await retry;
  f.audio.error={code:4}; f.audio.dispatchEvent(new Event('error'));
  assert.equal(f.controller.getState().status,'error'); assert.equal(f.audio.paused,true);
  const again=f.controller.play(); f.audio.start(); await again; assert.equal(f.count(),1);
});
test('preferences restore track and volume without resuming or fetching', () => {
  const f=fixture(); f.controller.selectTrack(2,false); f.controller.setVolume(.72);
  const fresh=fixture(JSON.stringify(f.saved()));
  assert.equal(fresh.controller.getState().trackIndex,2); assert.equal(fresh.controller.getState().volume,.72);
  assert.equal(fresh.controller.getState().activated,false); assert.equal(fresh.count(),0);
  assert.doesNotThrow(()=>fixture('{malformed'));
});
test('zero volume silences without pausing and one-tap unmute restores sound', async () => {
  const f=fixture(); const started=f.controller.play(); f.audio.start(); await started;
  f.controller.setVolume(0); assert.equal(f.audio.paused,false); assert.equal(f.audio.volume,0);
  f.controller.toggleMute(); assert.equal(f.audio.volume,.45); assert.equal(f.audio.muted,false);
  f.controller.toggleMute(); assert.equal(f.audio.muted,true); assert.equal(f.audio.paused,false);
});
test('all-empty manifests, denied storage and invalid preferences remain usable', async () => {
  const f=fixture(JSON.stringify({trackId:'removed',volume:'bad'}),[]);
  f.controller.nextTrack(); await f.controller.play(); assert.equal(f.count(),0); assert.equal(f.controller.getState().status,'offline');
  const controller=createRadioController([], {createAudio:()=>{throw Error('should not instantiate');},baseUrl:'https://test/',storage:{getItem:()=>{throw Error('denied');},setItem:()=>{throw Error('denied');}}});
  await controller.play(); controller.previousTrack(); controller.setVolume(.3); controller.dispose();
});
test('disposal removes listeners and invalidates pending work', async () => {
  const f=fixture(); let changes=0; f.controller.subscribe(()=>changes++);
  const started=f.controller.play(); f.controller.dispose(); const before=changes;
  f.audio.pending[0].reject(new Error('old')); await started; f.audio.dispatchEvent(new Event('error'));
  assert.equal(changes,before); assert.equal(f.audio.paused,true); assert.equal(f.audio.src,'');
});
test('Afterhours contains fourteen unique, credited songs with local audio and covers', () => {
  assert.equal(PLAYLIST.length,14);
  assert.equal(new Set(PLAYLIST.map(item => item.id)).size,PLAYLIST.length);
  assert.equal(PLAYLIST.filter(item => item.lyricist === ARTIST).length,9);
  assert.deepEqual(PLAYLIST.slice(-3).map(item => item.lyricist),['Phil Collins','Ελένη Γιαννατσούλια','Βασίλης Γιαννόπουλος']);
  for (const track of PLAYLIST) {
    for (const path of [track.src,track.artwork]) assert.ok(existsSync(new URL('../public'+path,import.meta.url)));
    assert.ok(track.duration > 0 && track.title);
  }
});

test('lyrics are readable without production cues, with both instrumentals identified', () => {
  assert.deepEqual(PLAYLIST.filter(song => !song.lyrics).map(song => song.id), ['electronic-sunset', 'tech-med-pop-folk']);
  for (const id of ['rise', 'absorb-me']) {
    const track = PLAYLIST.find(song => song.id === id);
    assert.equal(track.lyricist, ARTIST);
    assert.ok(track.lyrics.includes('\n\n'));
  }
  for (const song of PLAYLIST) {
    assert.equal(Boolean(song.lyrics), Boolean(song.lyricist));
    if (song.lyrics) {
      assert.ok(song.lyrics.includes('\n'));
      assert.doesNotMatch(song.lyrics, /[\[\]�]|^\(.*\)$/m);
    }
  }
  for (const song of PLAYLIST.slice(-2)) assert.match(song.lyrics, /\p{Script=Greek}/u);
});
