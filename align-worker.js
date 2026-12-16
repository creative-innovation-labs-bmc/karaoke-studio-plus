import {forceAlign} from './forced.js?v=4';
const cdn='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
self.onmessage=async({data:{samples,text,quality}})=>{
  try{
    postMessage({status:'Loading the English alignment model…'});
    const ort=await import(cdn+'ort.wasm.min.mjs');
    ort.env.wasm.wasmPaths=cdn;
    ort.env.wasm.numThreads=1;
    const url=quality==='large'?'https://huggingface.co/SingQ/singq-models/resolve/main/wav2vec2-en.int8.onnx':'https://huggingface.co/Xenova/wav2vec2-base-960h/resolve/main/onnx/model_quantized.onnx';
    const session=await ort.InferenceSession.create(url,{executionProviders:['wasm']});
    const hop=320,block=160000,context=16000;
    const scores=new Float32Array(Math.ceil(samples.length/hop)*32);
    let count=0;
    for(let i=0;i<samples.length;i+=block){
      postMessage({status:'Locating words in audio · '+(1+i/block)+' / '+Math.ceil(samples.length/block)});
      const start=Math.max(0,i-context),chunk=samples.slice(start,i+block+context);
      if(chunk.length<400)break;
      let sum=0,square=0;
      for(const v of chunk){sum+=v;square+=v*v}
      const mean=sum/chunk.length,sd=Math.sqrt(Math.max(0,square/chunk.length-mean*mean)+1e-7);
      for(let k=0;k<chunk.length;k++)chunk[k]=(chunk[k]-mean)/sd;
      const out=await session.run({[session.inputNames[0]]:new ort.Tensor('float32',chunk,[1,chunk.length])});
      const a=out[session.outputNames[0]],offset=(i-start)/hop*32;
      const rows=a.data.subarray(offset,offset+block/hop*32);
      scores.set(rows,count);count+=rows.length;
      a.dispose();
    }
    await session.release();
    const cues=forceAlign(text,scores.subarray(0,count),samples);
    postMessage({cues});
  }catch(err){postMessage({error:err.message||String(err)})}
};
