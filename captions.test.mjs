import assert from 'node:assert/strict';
import {captionCues} from './captions.js';
import {exportSrt,exportAss} from './karaoke.js';
const word=(text,a,b)=>({text,timestamp:[a,b]});
const cues=captionCues([word('first',0,.5),word('line.',.5,1.1),word('Second',1,1.3),word('line',1.4,null),word('pause',3,null),word('skip',null,null)],3.25);
assert.equal(cues.length,3);
assert.equal(cues[0].end,1);
assert.equal(cues.at(-1).end,3.25);
assert.match(exportSrt(cues),/first line\./);
assert.match(exportAss(cues,{textColour:'#ffffff',highlight:'#89c925',font:'Arial',height:1080,width:1920,fontSize:6}),/\\kf50/);
assert.deepEqual(captionCues([],1),[]);
for(const cue of cues){
  assert(cue.end>cue.start);
  for(const p of cue.parts)assert(p.to>p.from&&p.to<=cue.end-cue.start);
}
