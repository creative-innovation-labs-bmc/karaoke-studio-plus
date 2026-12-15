import {captionCues} from './captions.js';
import {Input,BlobSource,ALL_FORMATS} from './vendor/mediabunny.min.mjs';
import {stamp} from './karaoke.js';
const $=id=>document.getElementById(id);
const rate=16000;
function tell(message,error=false){
  $('sourceState').textContent=message;
  $('sourceState').classList.toggle('error',error);
}
export function installImport(api){
  const {audio,seek,pause,states}=api,box=$('dropMedia'),wave=$('wave');
  let source=null,pcm,peaks,duration=0,job=0;
  box.onclick=()=>$('audioFile').click();
  $('loadTimed').onclick=()=>$('lyrics').click();
  for(const evt of ['dragover','dragleave','drop'])box.addEventListener(evt,e=>{
    e.preventDefault();box.classList.toggle('over',evt==='dragover');
    if(evt!=='drop'||states.rendering)return;
    const file=e.dataTransfer.files[0];
    if(!file)return;
    const timed=/\.(ass|ssa|srt)$/i.test(file.name);
    if(!timed&&!/^(audio\/|video\/mp4)/.test(file.type)&& !/\.(mp4|wav|mp3|flac|ogg|m4a)$/i.test(file.name))return tell('Choose an MP4, audio recording or timed subtitle file.',true);
    const input=$(timed?'lyrics':'audioFile'),data=new DataTransfer();
    data.items.add(file);input.files=data.files;input.dispatchEvent(new Event('change'));
  });
  let worker=null,draft=[];
  function speechStatus(message){
    $('speechState').textContent=message;
  }
  function stop(){
    worker?.terminate();worker=null;
    $('stopSpeech').hidden=true;$('transcribe').disabled=!pcm;
  }
  function discard(){
    draft=[];$('draft').hidden=true;$('draftLines').replaceChildren();
    $('transcribe').hidden=false;
    speechStatus(pcm?'Ready for speech recognition.':'Add a recording to begin.');
  }
  $('discardDraft').onclick=discard;
  $('stopSpeech').onclick=()=>{stop();speechStatus('Cancelled. Your lyrics are unchanged.')};
  $('keepDraft').onclick=()=>{
    if(!draft.length||states.rendering)return;
    api.accept(draft,source.name);discard();
  };
  $('transcribe').onclick=()=>{
    if(!pcm||worker||states.rendering)return;
    if(!peaks.some(n=>n>.0001))return speechStatus('The recording is silent.');
    pause();
    $('transcribe').disabled=true;$('stopSpeech').hidden=false;
    speechStatus('Preparing the speech model…');
    function fail(reason){
      stop();speechStatus('Could not generate captions. Check your connection and try again. '+reason);
    }
    try{
      const task=worker=new Worker(new URL('./caption-worker.js?v=1',import.meta.url),{type:'module'});
      task.onerror=e=>{if(task===worker)fail(e.message||'Model unavailable.')};
      task.onmessage=({data})=>{
        if(task!==worker)return;
        if(data.error)return fail(data.error);
        if(data.status)return speechStatus(data.status);
        stop();
        draft=captionCues(data.words,duration);
        if(!draft.length)return speechStatus('No timed speech detected. Try a clearer vocal recording.');
        $('transcribe').hidden=true;$('draft').hidden=false;
        const list=$('draftLines');list.replaceChildren();
        for(const c of draft){
          const button=document.createElement('button'),time=document.createElement('span');
          time.textContent=stamp(c.start,2).replace(/^00:/,'');
          button.append(time,c.parts.map(p=>p.text).join(''));
          button.onclick=()=>{pause();seek(c.start)};
          list.append(button);
        }
        speechStatus(draft.length+' screens. Click a line to seek. Use captions replaces current lyrics and can be undone.');
      };
      const samples=pcm.slice();
      task.postMessage({samples},[samples.buffer]);
    }catch(error){fail(error.message)}
  };

  function clear(){
    job++;source=pcm=peaks=null;duration=0;stop();discard();
    $('waveBlock').hidden=$('sourceFacts').hidden=$('matchSource').hidden=true;
    $('sourceName').textContent='Drop a video or song here';
    tell('Choose a recording to analyse its audio.');
  }
  function facts(info){
    const out=$('sourceFacts');out.replaceChildren();
    for(const [key,value] of Object.entries(info)){
      const d=document.createElement('div'),label=document.createElement('small');
      label.textContent=key;d.append(label,String(value));out.append(d);
    }
    out.hidden=false;
  }
  function draw(){
    if(!peaks||!wave.clientWidth)return;
    const w=wave.width=Math.round(wave.clientWidth*devicePixelRatio),h=wave.height=Math.round(wave.clientHeight*devicePixelRatio);
    const g=wave.getContext('2d');g.fillStyle='#354038';g.fillRect(0,h/2,w,1);
    const step=Math.max(2,Math.round(devicePixelRatio*3)),max=Math.max(.01,...peaks);
    g.fillStyle='#b6e776';
    for(let x=0;x<w;x+=step){
      let peak=0;
      for(let i=Math.floor(x/w*peaks.length);i<Math.min(peaks.length,(x+step)/w*peaks.length);i++)peak=Math.max(peak,peaks[i]);
      const a=peak/max*h*.43;g.fillRect(x,h/2-a,step*.68,Math.max(1,2*a));
    }
  }
  const head=time=>{
    if(!duration)return;
    const t=Math.min(duration,Math.max(0,time));
    $('waveHead').style.left=t/duration*100+'%';
    wave.setAttribute('aria-valuenow',t.toFixed(2));
    $('waveClock').textContent=stamp(t,2)+' / '+stamp(duration,2);
  };
  new ResizeObserver(draw).observe(wave);
  function scrub(e){
    const b=wave.getBoundingClientRect();
    seek(Math.min(1,Math.max(0,(e.clientX-b.left)/b.width))*duration);
  }
  wave.onpointerdown=e=>{pause();wave.setPointerCapture(e.pointerId);scrub(e)};
  wave.onpointermove=e=>{if(wave.hasPointerCapture(e.pointerId))scrub(e)};
  wave.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
    e.preventDefault();pause();
    seek(e.key==='Home'?0:e.key==='End'?duration:states.time+(e.key==='ArrowRight'?1:-1)/+$('fps').value);
  };
  $('jumpStart').onclick=()=>{pause();seek(0)};
  $('matchSource').onclick=()=>{
    const {videoWidth:w,videoHeight:h}=audio;
    tell(api.match(w,h)?'Output changed to '+w+' × '+h+'.':'Choose a frame size up to 8192 pixels.');
  };
  audio.addEventListener('loadedmetadata',()=>{$('matchSource').hidden=!audio.videoWidth});
  audio.addEventListener('error',()=>{if(source)tell('Your browser could not play this file. Try an H.264 MP4 with AAC audio or a WAV file.',true)});
  async function open(file){
    clear();source=file;const id=job;
    $('sourceName').textContent=file.name;
    tell('Reading media and building the waveform…');
    let length=0;const info={'File size':(file.size/1048576).toFixed(1)+' MB'};
    const input=new Input({formats:ALL_FORMATS,source:new BlobSource(file)});
    try{
      const v=await input.getPrimaryVideoTrack(),a=await input.getPrimaryAudioTrack();
      if(v){
        info.Video=v.displayWidth+' × '+v.displayHeight;
        const stats=await v.computePacketStats(120);
        if(stats.averagePacketRate)info['Frame rate']='≈ '+Number(stats.averagePacketRate.toFixed(2))+' fps';
      }
      if(a)info.Audio=a.numberOfChannels+' ch · '+a.sampleRate+' Hz';
      const len=await input.computeDuration();length=len;
      if(Number.isFinite(len))info.Duration=stamp(len,2);
    }catch{/* The browser may decode other containers. */}
    finally{input.dispose()}
    if(id!==job)return;
    facts(info);
    if(file.size>350*1024*1024||length>1800||audio.duration>1800)return tell('Preview is available. For waveform analysis use a file under 350 MB and 30 minutes, or import timed captions.');
    try{
      const buffer=await file.arrayBuffer();
      if(id!==job)return;
      const decoded=await new OfflineAudioContext(1,1,rate).decodeAudioData(buffer);
      if(id!==job)return;
      if(decoded.duration>1800)throw Error('Too long');
      pcm=new Float32Array(decoded.length);
      for(let c=0;c<decoded.numberOfChannels;c++){
        const channel=decoded.getChannelData(c);
        for(let i=0;i<pcm.length;i++)pcm[i]+=channel[i]/decoded.numberOfChannels;
      }
      duration=decoded.duration;
      peaks=new Float32Array(4096);
      for(let i=0;i<pcm.length;i++){
        const n=Math.floor(i/pcm.length*peaks.length);
        peaks[n]=Math.max(peaks[n],Math.abs(pcm[i]));
      }
      info.Duration=stamp(duration,2);facts(info);
      wave.setAttribute('aria-valuemax',duration.toFixed(2));$('waveBlock').hidden=false;
      draw();head(states.time);stop();discard();
      tell('Audio ready. Click the waveform to check a moment in the recording.');
    }catch{if(id===job)tell('No decodable audio found. Try a shorter WAV or MP3, or attach timed subtitles.',true)}
  }
  return {head,open,clear};
}
