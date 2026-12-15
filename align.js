// Anchor the supplied words to a longest ordered match. Fill gaps only within
// the detected vocal range, marking every affected line for review.
const key=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
export function alignLyrics(text,cues){
  const lines=text.trim().split(/\r?\n/).map(l=>l.match(/\S+/gu)||[]).filter(l=>l.length);
  const tokens=lines.flat().map(key);
  const heard=cues.flatMap(c=>c.parts.map(p=>({key:key(p.text),start:c.start+p.from,end:c.start+p.to})));
  const n=tokens.length,m=heard.length;
  if(!n||!m)throw Error('Enter lyrics and generate a transcript first.');
  if(n*m>12000000||n>5000)throw Error('Try a shorter section for lyric matching.');
  const rows=[new Uint16Array(m+1)];
  for(const token of tokens){
    const prev=rows.at(-1),row=new Uint16Array(m+1);
    for(let j=1;j<=m;j++)row[j]=token&&token===heard[j-1].key?prev[j-1]+1:Math.max(prev[j],row[j-1]);
    rows.push(row);
  }
  const matched=rows[n][m];
  if(matched<Math.min(2,n)||matched/n<.35)throw Error('Too few words match. Check the recording and repeated verses, or use the detected words.');
  const anchors=[];
  for(let i=n,j=m;i&&j;){
    if(tokens[i-1]&&tokens[i-1]===heard[j-1].key){anchors.push([--i,--j]);continue}
    if(rows[i-1][j]>=rows[i][j-1])i--;else j--;
  }
  anchors.reverse();
  const timings=[];
  let i=0,j=0;
  for(const [a,b] of [...anchors,[n,m]]){
    if(a>i){
      let t0=j<b?heard[j].start:(timings.at(-1)?.end??heard[0].start);
      let t1=j<b?heard[b-1].end:(heard[b]?.start??heard[m-1].end);
      if(t1-t0<.025*(a-i)){
        if(timings.length){
          const prev=timings.at(-1);
          t0=prev.end=(prev.start+prev.end)/2;prev.estimated=true;
        }else if(b<m){
          t1=(heard[b].start+heard[b].end)/2;heard[b].start=t1;heard[b].estimated=true;
        }
      }
      const step=(t1-t0)/(a-i);
      if(step<.001)throw Error('Too many unmatched words in a short gap. Check the pasted lyrics.');
      for(let k=i;k<a;k++)timings.push({start:t0+step*(k-i),end:k+1===a?t1:t0+step*(k-i+1),estimated:true});
    }
    if(a<n)timings.push({...heard[b]});
    i=a+1;j=b+1;
  }
  let offset=0;
  const result=lines.map(line=>{
    const times=timings.slice(offset,offset+line.length);offset+=line.length;
    const start=times[0].start;
    return {start,end:times.at(-1).end,estimated:times.some(t=>t.estimated),parts:times.map((t,k)=>({
      text:line[k]+(k===line.length-1?'':' '),from:t.start-start,to:t.end-start,sweep:true
    }))};
  });
  return {cues:result,matched,total:n};
}
