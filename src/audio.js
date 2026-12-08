const KEY='alien-blast-audio-v1';

export function readAudioPreferences(storage){
  try{
    const saved=JSON.parse(storage()?.getItem(KEY)??'null');
    return {music:saved?.music!==false,sfx:saved?.sfx!==false};
  }catch{return {music:true,sfx:true};}
}
export function saveAudioPreferences(storage,prefs){
  try{storage()?.setItem(KEY,JSON.stringify(prefs));}catch{}
}
export function musicShouldPlay({armed,stage,beaten,visible,inXR,enteringXR}){
  if(enteringXR)return stage==='idle'||(armed&&stage!=='lose'&&!beaten);
  return armed&&(visible||inXR)&&stage!=='idle'&&stage!=='lose'&&!beaten;
}
export function makeSoundtrack(media){
  let pending=null;
  return {
    sync(playing){
      if(!playing){if(!media.paused)media.pause();return;}
      if(!media.paused||pending)return;
      try{
        const next=media.play();
        if(next?.then){
          // Disabled autoplay is recoverable: retry on the next user gesture.
          pending=Promise.resolve(next).catch(()=>{}).finally(()=>{pending=null;});
        }
      }catch{}
    },
    restart(){try{media.currentTime=0;}catch{}}
  };
}
