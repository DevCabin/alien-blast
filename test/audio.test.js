import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {makeSoundtrack,musicShouldPlay,readAudioPreferences,saveAudioPreferences} from '../src/audio.js';

function audioStub(){
  return {
    paused:true,currentTime:0,plays:0,pauses:0,
    play(){this.plays++;this.paused=false;return Promise.resolve();},
    pause(){this.pauses++;this.paused=true;}
  };
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const live={armed:true,stage:'sky',beaten:false,visible:true,inXR:false,enteringXR:false};

test('song is a local full-length MP3 with loop and no autoplay',()=>{
  const src=new URL('../index.html',import.meta.url);
  const markup=readFileSync(src,'utf8');
  const tag=markup.match(/<audio id="soundtrack"[^>]+>/)?.[0];
  assert.match(tag,/\bsrc="\/audio\/pixel-ragtime\.mp3"/);
  assert.match(tag,/\bloop\b/);
  assert.match(tag,/preload="none"/);
  assert.doesNotMatch(tag,/autoplay/);
  assert.ok(statSync(new URL('../public/audio/pixel-ragtime.mp3',import.meta.url)).size>2_000_000);
  assert.match(markup,/id="music"[^>]+aria-pressed="true"/);
  assert.match(markup,/id="audio"[^>]+aria-pressed="true"/);
});
test('music sticks with an active run through sky, report, ground and ordinary level clears',()=>{
  assert.equal(musicShouldPlay({...live,armed:false,stage:'idle'}),false);
  for(const stage of ['sky','convoy','airReport','ground','win'])assert.equal(musicShouldPlay({...live,stage}),true);
  assert.equal(musicShouldPlay({...live,stage:'win',beaten:true}),false);
  assert.equal(musicShouldPlay({...live,stage:'lose'}),false);
  assert.equal(musicShouldPlay({...live,visible:false}),false);
  assert.equal(musicShouldPlay({...live,visible:false,inXR:true}),true);
  assert.equal(musicShouldPlay({...live,armed:false,stage:'idle',enteringXR:true}),true);
  assert.equal(musicShouldPlay({...live,armed:false,stage:'idle',enteringXR:false}),false);
});
test('silencing or hiding the game pauses in place; only a requested restart rewinds',async()=>{
  const audio=audioStub(),track=makeSoundtrack(audio);
  track.sync(true);track.sync(true);await tick();
  assert.equal(audio.plays,1);
  audio.currentTime=50;
  track.sync(true);
  assert.equal(audio.currentTime,50);
  track.sync(false);
  assert.ok(audio.paused);assert.equal(audio.currentTime,50);
  track.sync(true);await tick();
  assert.equal(audio.plays,2);assert.equal(audio.currentTime,50);
  track.restart();assert.equal(audio.currentTime,0);
});
test('a rejected media start does not throw or prevent a later retry',async()=>{
  const audio=audioStub();
  const start=audio.play;
  audio.play=()=>Promise.reject(new Error('User gesture required'));
  const track=makeSoundtrack(audio);
  track.sync(true);await tick();
  assert.equal(audio.paused,true);
  audio.play=start;track.sync(true);await tick();
  assert.equal(audio.paused,false);assert.equal(audio.plays,1);
});
test('Music and SFX preferences can be saved independently and bad storage is harmless',()=>{
  let saved;
  const store=()=>({getItem:()=>saved,setItem:(key,value)=>{assert.equal(key,'alien-blast-audio-v1');saved=value;}});
  assert.deepEqual(readAudioPreferences(store),{music:true,sfx:true});
  saveAudioPreferences(store,{music:false,sfx:true});
  assert.deepEqual(readAudioPreferences(store),{music:false,sfx:true});
  saveAudioPreferences(store,{music:true,sfx:false});
  assert.deepEqual(readAudioPreferences(store),{music:true,sfx:false});
  const denied=()=>{throw new Error('Storage denied');};
  assert.doesNotThrow(()=>saveAudioPreferences(denied,{music:false,sfx:false}));
  assert.deepEqual(readAudioPreferences(denied),{music:true,sfx:true});
});
