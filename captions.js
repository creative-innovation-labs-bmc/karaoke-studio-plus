export function captionCues(chunks,duration){
  const words=[];
  for(const chunk of chunks){
    const text=chunk.text?.trim(),[start,end]=chunk.timestamp||[];
    if(!text||!Number.isFinite(start)||start<0||start>=duration)continue;
    const prev=words.at(-1);
    if(prev&&start<=prev.start){
      if(start===prev.start)prev.text+=' '+text;
      continue;
    }
    words.push({text,start,end,estimated:chunk.estimated,section:chunk.section});
  }
  const cues=[];
  let group=[];
  function flush(){
    if(!group.length)return;
    const start=group[0].start,end=group.at(-1).end;
    cues.push({start,end,estimated:group.some(w=>w.estimated),parts:group.map((w,i)=>({text:w.text+(i===group.length-1?'':' '),from:w.start-start,to:w.end-start,sweep:true}))});
    group=[];
  }
  for(const [i,w] of words.entries()){
    const next=words[i+1];
    w.end=Math.min(next?.start??duration,Number.isFinite(w.end)&&w.end>w.start?w.end:w.start+.35);
    if(group.length&&(w.end-group[0].start>5||group.length>=8||group.reduce((n,x)=>n+x.text.length+1,0)+w.text.length>46))flush();
    group.push(w);
    if(!next||next.section!==w.section||next.start-w.end>.55||/[.!?]$/.test(w.text)||(/[,;]$/.test(w.text)&&group.length>=4))flush();
  }
  flush();return cues;
}
