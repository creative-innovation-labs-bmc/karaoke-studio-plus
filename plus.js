import {engines,hasGPU} from './engines.js?v=3';
import {alignLyrics} from './align.js?v=3';
function mono(decoded){
  const samples=new Float32Array(decoded.length);
  for(let c=0;c<decoded.numberOfChannels;c++){
    const channel=decoded.getChannelData(c);
    for(let i=0;i<samples.length;i++)samples[i]+=channel[i]/decoded.numberOfChannels;
  }
  return samples;
}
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
  let worker=null,draft=[],raw=[],stem=null,stemVersion=0,gpuReady=false,reading=false;
  const model=$('engine'),processor=$('processor'),lyrics=$('givenLyrics');
  function speechStatus(message){$('speechState').textContent=message}
  function describe(){
    const spec=engines[model.value];
    $('engineInfo').textContent='On device · '+spec.size+' model + about 25 MB on first use.'+
      (model.value==='turbo'?' High memory use can crash the tab. Save your project first or choose Small.':'');
    $('hardware').textContent=processor.value==='cpu'?'CPU selected':gpuReady?'WebGPU available · CPU fallback':'CPU · WebGPU unavailable';
  }
  model.onchange=processor.onchange=describe;
  describe();$('hardware').textContent='Checking WebGPU…';
  hasGPU().then(value=>{gpuReady=value;if(!worker&&!raw.length)describe()});
  function controls(){
    const busy=!!worker,locked=busy||reading||raw.length>0;
    model.disabled=processor.disabled=locked;
    $('stemFile').disabled=!pcm||locked;
    $('clearStem').disabled=locked;
    lyrics.disabled=busy;
    $('stopSpeech').hidden=!busy;
    $('transcribe').disabled=!pcm||busy||reading;
    $('transcribe').hidden=raw.length>0;
    $('draft').hidden=!raw.length;
  }
  function stop(){
    worker?.terminate();worker=null;
    controls();
  }
  function discard(){
    draft=[];raw=[];$('draftLines').replaceChildren();
    describe();controls();
    speechStatus(pcm?'Ready for speech recognition.':'Add a recording to begin.');
  }
  function resetStem(){
    stemVersion++;stem=null;reading=false;
    $('clearStem').hidden=true;$('stemInfo').textContent='Using original audio';
    controls();
  }
  $('clearStem').onclick=resetStem;
  $('stemFile').onchange=async event=>{
    const file=event.target.files[0];event.target.value='';
    if(!pcm||!file||worker||raw.length)return;
    resetStem();const id=stemVersion;
    reading=true;controls();$('stemInfo').textContent='Checking isolated vocals…';
    try{
      if(file.size>350*1024*1024)throw Error('Choose a file under 350 MB.');
      const decoded=await new OfflineAudioContext(1,1,rate).decodeAudioData(await file.arrayBuffer());
      if(id!==stemVersion)return;
      if(Math.abs(decoded.duration-duration)>.5)throw Error('Duration differs by more than half a second. Export the full-length stem with leading silence.');
      const signal=mono(decoded);
      if(!signal.some(x=>Math.abs(x)>.0001))throw Error('This vocal track is silent.');
      stem=signal;$('clearStem').hidden=false;
      $('stemInfo').textContent='Transcribing vocals from '+file.name;
    }catch(err){
      if(id===stemVersion)$('stemInfo').textContent='Using original audio. '+err.message;
    }finally{if(id===stemVersion){reading=false;controls()}}
  };
  function showDraft(match){
    const list=$('draftLines');list.replaceChildren();
    draft=[];$('keepDraft').disabled=true;
    let message='Detected words. ';
    if(match){
      try{
        const result=alignLyrics(lyrics.value,raw);
        draft=result.cues;
        message=result.matched+' of '+result.total+' words matched. '+(draft.some(c=>c.estimated)?'Check the amber lines with estimated timing. ':'');
      }catch(err){$('songOptions').open=true;speechStatus(err.message);return}
    }else draft=raw;
    for(const c of draft){
      const button=document.createElement('button'),time=document.createElement('span');
      if(c.estimated){button.classList.add('review');button.title='Estimated timing. Check this line.'}
      time.textContent=stamp(c.start,2).replace(/^00:/,'');
      button.append(time,c.parts.map(p=>p.text).join(''));
      button.onclick=()=>{pause();seek(c.start)};
      list.append(button);
    }
    $('keepDraft').disabled=false;
    speechStatus(message+draft.length+' screens. Click a line to seek. Applying replaces existing cues and can be undone.');
  }
  $('rematch').onclick=()=>showDraft(true);
  $('rawDraft').onclick=()=>showDraft(false);
  lyrics.oninput=()=>{if(raw.length){$('keepDraft').disabled=true;speechStatus('Match the updated text or show the detected words before applying.')}};
  $('discardDraft').onclick=discard;
  $('stopSpeech').onclick=()=>{stop();describe();speechStatus('Cancelled. Your lyrics are unchanged.')};
  $('keepDraft').onclick=()=>{
    if(!draft.length||states.rendering)return;
    api.accept(draft,source.name);discard();
  };
  $('transcribe').onclick=()=>{
    if(!pcm||worker||reading||states.rendering)return;
    const signal=stem||pcm;
    if(!stem&&!peaks.some(n=>n>.0001))return speechStatus('The recording is silent.');
    pause();
    const choice=model.value;
    function run(gpu,retry=false){
      $('hardware').textContent=engines[choice].name+' · '+(gpu?'WebGPU':retry?'CPU fallback · WebGPU failed':'CPU')+(stem?' · Vocal stem':' · Original');
      speechStatus('Preparing the speech model…');
      function fail(reason){
        stop();
        if(gpu)return run(false,true);
        speechStatus('Unable to transcribe. Check your connection or choose a smaller model. '+reason);
      }
      try{
        const task=worker=new Worker(new URL('./caption-worker.js?v=3',import.meta.url),{type:'module'});
        controls();
        task.onerror=e=>{if(task===worker)fail(e.message||'Model unavailable.')};
        task.onmessage=({data})=>{
          if(task!==worker)return;
          if(data.uncached){$('engineInfo').textContent='Low browser storage. Turbo will run without caching the model and may download 1.1 GB again next time.';return}
          if(data.error)return fail(data.error);
          if(data.status)return speechStatus(data.status);
          raw=captionCues(data.words,duration);stop();
          if(!raw.length)return speechStatus('No timed speech detected. Try a clearer vocal recording.');
          showDraft(Boolean(lyrics.value.trim()));
        };
        const samples=signal.slice();
        task.postMessage({samples,model:choice,gpu},[samples.buffer]);
      }catch(error){fail(error.message)}
    }
    run(processor.value==='auto'&&gpuReady);
  };
  function clear(){
    if(source)lyrics.value='';
    job++;source=pcm=peaks=null;duration=0;stop();resetStem();discard();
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
      pcm=mono(decoded);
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
