// English character IDs from Xenova/wav2vec2-base-960h. 320 samples per frame.
const alphabet="....|ETAONIHSRDLUMWCFGYPBVK'XJQZ";
const id=c=>alphabet.indexOf(c);
const normalise=s=>s.normalize('NFKD').toUpperCase().replace(/’/g,"'").replace(/[^A-Z']/g,'').replace(/^'+|'+$/g,'');
export function forceAlign(text,logits,pcm){
  const lines=text.trim().split(/\r?\n/).map(line=>line.match(/\S+/gu)||[]).filter(line=>line.length);
  const words=lines.flat().map(text=>({text,letters:normalise(text)}));
  const labels=[],owners=[];
  for(const [i,w] of words.entries()){
    if(!w.letters||/\d/.test(w.text))throw Error('Write numbers and symbols as sung words. Check “'+w.text.slice(0,30)+'”.');
    if(i){labels.push(4);owners.push(-1)}
    for(const c of w.letters){labels.push(id(c));owners.push(i)}
  }
  const frames=Math.floor(logits.length/32),width=labels.length*2+1;
  if(!words.length||!frames)throw Error('Paste English lyrics in performance order.');
  if(frames*width>160000000)throw Error('Please align a shorter excerpt. This recording and text exceed the alignment memory limit.');
  if(labels.length>frames)throw Error('Too many lyrics for the recording. Check the repeated sections.');
  const trace=new Uint8Array(frames*width),energy=new Float32Array(frames);
  let last=new Float64Array(width).fill(-Infinity),now=new Float64Array(width);
  last[0]=0;
  let peak=0;
  for(let t=0;t<frames;t++){
    let power=0;
    for(let k=t*320;k<(t+1)*320&&k<pcm.length;k++)power+=pcm[k]*pcm[k];
    energy[t]=power/320;peak=Math.max(peak,energy[t]);
  }
  if(!peak)throw Error('No audio found.');
  // Viterbi over alternating blanks and letters. A repeated letter needs a blank.
  for(let t=0;t<frames;t++){
    const base=t*32,quiet=energy[t]<peak*.0003;
    for(let s=0;s<width;s++){
      const token=s&1?labels[s>>1]:0;
      let v=last[s],jump=0;
      if(s&&last[s-1]>v){v=last[s-1];jump=1}
      if(token&&s>1&&token!==labels[(s>>1)-1]&&last[s-2]>v){v=last[s-2];jump=2}
      now[s]=v+logits[base+token]-(quiet&&token>4?18:0);
      trace[t*width+s]=jump;
    }
    [last,now]=[now,last];
  }
  let s=last[width-1]>=last[width-2]?width-1:width-2;
  if(!Number.isFinite(last[s]))throw Error('Cannot fit these words into the audio.');
  const hits=new Set();
  for(let t=frames-1;t>=0;t--){
    if(s&1){
      const i=s>>1,w=words[owners[i]];
      if(w){
        w.first=t;w.last??=t;
        let best=0;
        for(let k=1;k<32;k++)if(logits[32*t+k]>logits[32*t+best])best=k;
        if(best===labels[i]&&!hits.has(i)){w.hits=(w.hits||0)+1;hits.add(i)}
      }
    }
    s-=trace[t*width+s];
  }
  const duration=pcm.length/16000;
  for(let i=0;i<words.length;i++){
    const w=words[i],next=words[i+1];
    w.start=Math.max(0,w.first*.02-.04);
    const bound=next?next.first*.02-.04:duration;
    let end=w.last+1,gap=0;
    for(let t=end;t<Math.min(frames,next?.first??frames,w.last+101);t++){
      if(energy[t]<peak*.0005){if(++gap>=8)break}
      else {end=t+1;gap=0}
    }
    w.end=Math.min(bound,Math.max(w.start+.02,end*.02+.035));
    if(bound-w.end<.16)w.end=bound;
    w.weak=(w.hits||0)/w.letters.length<.4||w.end-w.start<.055;
    if(w.end<=w.start)throw Error('Timing collapsed. Check the lyrics and try a shorter section.');
  }
  if(hits.size<words.reduce((sum,w)=>sum+w.letters.length,0)*.18)throw Error('Too few matching sounds. Check the lyrics, language and recording.');
  let offset=0;
  return lines.map(line=>{
    const group=words.slice(offset,offset+line.length);offset+=line.length;
    const start=group[0].start,end=group.at(-1).end;
    return {start,end,estimated:group.some(w=>w.weak),parts:group.map((w,k)=>({text:w.text+(k===group.length-1?'':' '),from:w.start-start,to:w.end-start,sweep:true,review:w.weak}))};
  });
}
