import assert from 'node:assert/strict';
import {alignLyrics} from './align.js';
import {captionCues} from './captions.js';
const recording='go go sing it now go go';
const input=captionCues(recording.split(' ').map((text,i)=>({text,timestamp:[i*.5,(i+1)*.5]})),3.5);
const original=JSON.stringify(input);
for(const [lyrics,matched] of [['Go go\nSing it now\nGo go!',7],['Go go\nPlay it now\nGo go!',6],['Hey go go sing it now go go',7],['Go go sing it now go go yeah',7],['Go go sing it now',5],['Go go really sing it now go go',7]]){
  const result=alignLyrics(lyrics,input);
  assert.equal(result.matched,matched);
  assert.equal(result.cues.map(c=>c.parts.map(p=>p.text).join('')).join('\n'),lyrics);
  let last=0;
  for(const c of result.cues){
    assert(c.start>=last&&c.end<=3.5);
    for(const p of c.parts){
      assert(c.start+p.from>=last-1e-8&&p.to>p.from);
      last=c.start+p.to;
    }
  }
  if(result.total>matched)assert(result.cues.some(c=>c.estimated));
}
assert.throws(()=>alignLyrics('totally different song',input));
assert.equal(JSON.stringify(input),original);
console.log('Alignment tests passed');
