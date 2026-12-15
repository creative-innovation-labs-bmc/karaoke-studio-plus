// Partition at quiet stretches so a model cannot shift words across a 30 s boundary.
const hz=16000,frame=320;
export function regions(samples){
  const power=[];
  let max=0;
  for(let i=0;i<samples.length;i+=frame){
    let sum=0;
    for(let k=i;k<Math.min(i+frame,samples.length);k++)sum+=samples[k]*samples[k];
    power.push(sum);max=Math.max(max,sum);
  }
  if(!max)return [];
  const spans=[];
  let start=-1,last=-1;
  function add(){
    if(last-start>=3)spans.push([Math.max(0,start-9),Math.min(power.length,last+10)]);
  }
  for(let t=0;t<power.length;t++){
    if(power[t]<max*.00065)continue;
    if(start<0||t-last>23){if(start>=0)add();start=t}
    last=t;
  }
  if(start>=0)add();
  const out=[];
  for(let [a,b] of spans){
    while(b-a>565){
      let cut=a+400,min=Infinity;
      for(let k=a+280;k<Math.min(b-130,a+510);k++){
        const p=power[k-1]+2*power[k]+power[k+1];
        if(p<min){min=p;cut=k}
      }
      out.push([a/50,cut/50]);a=cut;
    }
    out.push([a/50,Math.min(samples.length/hz,b/50)]);
  }
  return out;
}
export async function listen(samples,recognise,options,progress){
  const words=[],sections=regions(samples),gaps=[];
  for(const [i,[a,b]] of sections.entries()){
    progress('Listening to section '+(i+1)+' / '+sections.length);
    const clip=samples.slice(Math.round(a*hz),Math.round(b*hz));
    const {chunks=[]}=await recognise(clip,options);
    const valid=chunks.filter(c=>/[\p{L}\p{N}]/u.test(c.text||''));

    let cursor=0;
    const broken=valid.some(({timestamp})=>{
      const [s,e]=timestamp||[];
      const bad=!Number.isFinite(s)||s<cursor-.01||s>=b-a||!Number.isFinite(e)||e<=s||e>b-a+.3;
      cursor=e;return bad;
    });
    // Retry a skipped or collapsed phrase as two shorter passages.
    if((broken||!valid.length)&&b-a>5){
      let cut=0,min=Infinity;
      for(let t=Math.floor((a+(b-a)*.38)*50);t<(a+(b-a)*.62)*50;t++){
        let sum=0;
        for(let j=t*frame;j<(t+1)*frame;j++)sum+=samples[j]*samples[j];
        if(sum<min){min=sum;cut=t/50}
      }
      sections.splice(i+1,0,[a,cut],[cut,b]);continue;
    }
    if(!valid.length){gaps.push(a);continue}
    const units=valid.reduce((n,w)=>n+w.text.trim().length,0);
    cursor=0;
    for(const w of valid){
      const end=cursor+(b-a)*w.text.trim().length/units;
      const [x,y]=broken?[cursor,end]:w.timestamp;
      words.push({text:w.text,timestamp:[a+x,Math.min(b,a+y)],estimated:broken,section:i});
      cursor=end;
    }
  }
  return {words,gaps};
}
