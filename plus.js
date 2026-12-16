import {engines,hasGPU} from './engines.js?v=3';

function mono(decoded){
  const samples=new Float32Array(decoded.length);
  for(let c=0;c<decoded.numberOfChannels;c++){
    const channel=decoded.getChannelData(c);
    for(let i=0;i<samples.length;i++)samples[i]+=channel[i]/decoded.numberOfChannels;
  }
  return samples;
}
import {captionCues} from './captions.js?v=4';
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
  $('editImported').onclick=()=>$('lyricsTab').click();
  for(const target of [box,$('loadTimed')])for(const evt of ['dragover','dragleave','drop'])target.addEventListener(evt,e=>{
    e.preventDefault();target.classList.toggle('over',evt==='dragover');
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
  const mode=$('vocalMode'),quality=$('alignQuality');
  if(matchMedia('(max-width: 760px)').matches||navigator.deviceMemory<6)quality.value='base';
  quality.onchange=describe;
  let aligned=false,gaps=[];
  const toText=cues=>cues.map(c=>c.parts.map(p=>p.text).join('')).join('\n');
  $('fromEditor').onclick=()=>{if(!states.cues.length)return speechStatus('Load captions in the editor first.');lyrics.value=toText(states.cues);lyrics.oninput()};
  $('fromDraft').onclick=()=>{lyrics.value=toText(raw);lyrics.oninput()};
  mode.onchange=()=>{describe();controls()};
  function speechStatus(message){$('speechState').textContent=message}
  function describe(){
    const sync=mode.value==='align';
    $('alignmentText').hidden=!sync;
    for(const field of [model,processor])field.closest('label').hidden=sync;
    $('modeHint').textContent=sync?'Use this when you know the words. Each line is timed directly against the vocal recording.':mode.value==='song'?'Find quiet breaks and listen to shorter sections separately. For names, missing words or repeated choruses, use Sync my lyrics.':'Transcribe spoken English. A failed timing pass retries in shorter sections.';
    $('transcribe').textContent=sync?'Sync lyrics to audio':mode.value==='song'?'Detect lyrics':'Generate captions';
    if(sync){
      $('engineInfo').textContent=quality.value==='large'?'Large · 355 MB on first use. Allow extra time and memory. Choose Light on smaller devices.':'Base · 95 MB on first use';
      $('hardware').textContent='On device · CPU';return;
    }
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
    const sync=mode.value==='align';
    mode.disabled=busy||reading;quality.disabled=busy;$('wordRepair').disabled=busy;
    model.disabled=processor.disabled=locked;
    $('fromEditor').disabled=busy;
    $('fromDraft').disabled=busy;$('fromDraft').hidden=!raw.length||aligned;
    $('rematch').hidden=sync;$('rawDraft').hidden=!sync||aligned;
    $('discardDraft').disabled=busy;
    $('stemFile').disabled=!pcm||locked;
    $('clearStem').disabled=locked;
    lyrics.disabled=busy;
    $('rawDraft').disabled=$('rematch').disabled=busy;
    $('stopSpeech').hidden=!busy;
    $('transcribe').disabled=!pcm||busy||reading;
    $('transcribe').hidden=raw.length>0&&!sync;
    $('draft').hidden=!raw.length;
  }
  function stop(){
    worker?.terminate();worker=null;
    controls();
  }
  function discard(){
    draft=[];raw=[];aligned=false;gaps=[];$('draftLines').replaceChildren();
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
  let selectWord;
  function installRepair(){
    const slider=$('wordSlide'),rows=$('draftLines').children,history=[];
    const flagged=draft.flatMap(c=>c.parts.map((p,i)=>({c,i})).filter(({i})=>c.parts[i].review));
    let active,index;
    $('nextWeak').hidden=!flagged.length;
    $('nextWeak').onclick=()=>{
      const n=flagged.findIndex(w=>w.c===active&&w.i===index);
      const {c,i}=flagged[(n+1)%flagged.length];
      selectWord(c,i);api.audition(c.start,c.end);
    };
    $('undoWord').onclick=()=>{
      const edit=history.pop();
      if(!edit)return;
      for(const [cue,snapshot] of edit.changes)Object.assign(cue,snapshot);
      selectWord(edit.c,edit.i);
    };
    selectWord=(c,i)=>{
      active=c;index=i;
      const line=draft.indexOf(c),prev=draft[line-1],p=c.parts[i],before=c.parts[i-1];
      for(const row of rows)row.classList.remove('editing');
      const row=rows[line];row.classList.add('editing');
      const list=$('draftLines');
      list.scrollTop=row.offsetTop-list.offsetTop-(list.clientHeight-row.offsetHeight)/2;
      const chips=$('repairWords');chips.replaceChildren();
      c.parts.forEach((word,k)=>{
        const b=document.createElement('button');b.textContent=word.text.trim();
        b.setAttribute('aria-pressed',String(k===i));if(word.review)b.className='weak';
        b.onclick=()=>{selectWord(c,k);$('hearWord').click()};chips.append(b);
      });
      const left=before?c.start+before.from+.02:prev?prev.start+prev.parts.at(-1).from+.02:0;
      slider.min=Math.ceil(1000*Math.max(left,c.start+p.from-1.5));
      slider.max=Math.floor(1000*(c.start+p.to-.02));
      slider.value=Math.round(1000*(c.start+p.from));
      const refresh=()=>{
        $('wordStart').textContent=p.text.trim()+' · '+stamp(c.start+p.from,3);
        row.firstChild.textContent=stamp(c.start,2).replace(/^00:/,'');
        $('undoWord').disabled=!history.length;
      };
      refresh();
      $('hearWord').onclick=()=>api.audition(c.start+p.from,c.start+p.to);
      $('hearLine').onclick=()=>api.audition(c.start,c.end);
      let saved=false;
      const joined=before?Math.abs(before.to-p.from)<.001:prev&&Math.abs(prev.end-c.start)<.001;
      slider.oninput=()=>{
        if(!saved){
          history.push({c,i,changes:[c,...(!i&&prev?[prev]:[])].map(x=>[x,structuredClone(x)])});
          saved=true;
        }
        const t=+slider.value/1000;
        if(before){
          p.from=t-c.start;
          before.to=joined?p.from:Math.min(before.to,p.from);
        }else{
          if(prev&&(joined||prev.end>t)){prev.end=t;prev.parts.at(-1).to=t-prev.start}
          for(const w of c.parts){w.from+=c.start-t;w.to+=c.start-t}
          c.start=t;p.from=0;
        }
        refresh();
      };
      slider.onchange=()=>{saved=false;$('hearWord').click()};
    };
    if(flagged.length)selectWord(flagged[0].c,flagged[0].i);
    else selectWord(draft[0],0);
  }
  function showDraft(){
    const list=$('draftLines');list.replaceChildren();
    draft=raw;
    $('wordRepair').hidden=!aligned;
    const reviewed=draft.filter(c=>c.estimated).length;
    const message=(aligned?'Synced to audio. ':'Detected words. ')+(reviewed?reviewed+' amber lines need review. ':'')+
      (gaps.length?'No words detected near '+gaps.slice(0,5).map(t=>stamp(t,2)).join(', ')+'. ':'');
    for(const c of draft){
      const button=document.createElement('button'),time=document.createElement('span');
      if(c.estimated){button.classList.add('review');button.title='Estimated timing. Check this line.'}
      time.textContent=stamp(c.start,2).replace(/^00:/,'');
      const label=document.createElement('span');label.className='draftText';
      for(const part of c.parts){
        const word=document.createElement('span');word.textContent=part.text;
        if(part.review)word.className='uncertain';
        label.append(word);
      }
      button.append(time,label);
      button.onclick=e=>{
        if(aligned)selectWord(c,Math.max(0,Array.from(label.children).indexOf(e.target)));
        api.audition(c.start,c.end);
      };
      list.append(button);
    }
    if(aligned)installRepair();
    $('keepDraft').disabled=false;
    speechStatus(message+draft.length+' screens. Click a line to listen. Applying replaces existing cues and can be undone.');
  }
  $('rematch').onclick=()=>{
    mode.value='align';mode.onchange();
    if(!lyrics.value.trim())lyrics.value=toText(raw);
    lyrics.oninput();lyrics.focus();
  };
  $('rawDraft').onclick=()=>{mode.value='song';mode.onchange();showDraft()};
  lyrics.oninput=()=>{if(raw.length){$('keepDraft').disabled=true;speechStatus('Sync the updated lyrics before applying.')}};
  mode.addEventListener('change',()=>{
    if(!raw.length)return;
    if(aligned&&mode.value!=='align'){discard();return}
    if(mode.value==='align')lyrics.oninput();else showDraft();
  });
  $('discardDraft').onclick=discard;
  $('stopSpeech').onclick=()=>{stop();describe();speechStatus('Cancelled. Your lyrics are unchanged.')};
  $('keepDraft').onclick=()=>{
    if(worker||!draft.length||states.rendering)return;
    api.accept(draft,source.name);discard();
  };
  $('transcribe').onclick=()=>{
    if(!pcm||worker||reading||states.rendering)return;
    const sync=mode.value==='align';
    if(sync&&!lyrics.value.trim()){lyrics.focus();return speechStatus('Paste your lyrics first.')}
    const signal=stem||pcm;
    if(!stem&&!peaks.some(n=>n>.0001))return speechStatus('The recording is silent.');
    pause();
    const choice=model.value;
    function run(gpu,retry=false){
      $('hardware').textContent=(sync?'Wav2Vec2 '+quality.value:engines[choice].name)+' · '+(gpu?'WebGPU':retry?'CPU fallback · WebGPU failed':'CPU')+(stem?' · Vocal stem':' · Original');
      speechStatus('Preparing the speech model…');
      function fail(reason){
        stop();
        if(gpu)return run(false,true);
        speechStatus((sync?'Unable to sync. '+(quality.value==='large'?'Try Light if the model failed to load. ':''):'Unable to transcribe. Check your connection or choose a smaller model. ')+reason);
      }
      try{
        const task=worker=new Worker(new URL(sync?'./align-worker.js?v=5':'./caption-worker.js?v=4',import.meta.url),{type:'module'});
        controls();$('keepDraft').disabled=true;
        task.onerror=e=>{if(task===worker)fail(e.message||'Model unavailable.')};
        task.onmessage=({data})=>{
          if(task!==worker)return;
          if(data.uncached){$('engineInfo').textContent='Low browser storage. Turbo will run without caching the model and may download 1.1 GB again next time.';return}
          if(data.error)return fail(data.error);
          if(data.status)return speechStatus(data.status);
          aligned=sync;gaps=data.gaps||[];
          raw=sync?data.cues:captionCues(data.words,duration);stop();
          if(!raw.length)return speechStatus('No timed speech detected. Try a clearer vocal recording.');
          showDraft();
        };
        const samples=signal.slice();
        task.postMessage({samples,quality:quality.value,model:choice,gpu,text:sync?lyrics.value:'',song:mode.value==='song'},[samples.buffer]);
      }catch(error){fail(error.message)}
    }
    run(!sync&&processor.value==='auto'&&gpuReady);
  };
  function clear(){
    if(source)lyrics.value='';
    job++;source=pcm=peaks=null;duration=0;stop();resetStem();discard();
    $('waveBlock').hidden=$('sourceFacts').hidden=$('matchSource').hidden=true;
    $('sourceName').textContent='Audio or video';
    tell('Drop files above or browse. You can use either file on its own.');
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
      tell('Audio ready.');
    }catch{if(id===job)tell('No decodable audio found. Try a shorter WAV or MP3, or attach timed subtitles.',true)}
  }
  return {head,open,clear};
}
