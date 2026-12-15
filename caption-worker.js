import {listen} from './segments.js?v=4';
import {engines} from './engines.js?v=3';
const cdn='https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/';
self.onmessage=async({data})=>{
  try{
    const {env,pipeline}=await import(cdn+'transformers.min.js');
    env.allowLocalModels=false;
    env.backends.onnx.wasm.numThreads=1;
    env.backends.onnx.wasm.wasmPaths=cdn;
    const model=engines[data.model];
    // Avoid duplicating large weights in a browser with a small storage quota.
    if(data.model==='turbo'){
      const estimate=await navigator.storage?.estimate?.().catch(()=>null);
      if(estimate && estimate.quota-estimate.usage<1250000000){
        env.useBrowserCache=false;
        postMessage({uncached:true});
      }
    }
    const recognise=await pipeline('automatic-speech-recognition',model.id,{
      dtype:'q8',device:data.gpu?'webgpu':'wasm',progress_callback:p=>{
        if(p.status==='progress'&&p.file.endsWith('.onnx')&&Number.isFinite(p.progress))
          postMessage({status:'Loading '+(p.file.includes('encoder')?'encoder':'decoder')+' · '+Math.round(p.progress)+'%'});
      }
    });
    postMessage({status:'Listening for English words…'});
    const options={chunk_length_s:30,stride_length_s:5,return_timestamps:'word'};
    if(data.model==='turbo')Object.assign(options,{language:'english',task:'transcribe'});
    if(data.song){
      postMessage(await listen(data.samples,recognise,options,status=>postMessage({status})));return;
    }
    const result=await recognise(data.samples,options);
    const chunks=result.chunks||[];
    const failed=!chunks.length||chunks.some(({timestamp:[a,b]},i)=>a>=data.samples.length/16000||a<chunks[i-1]?.timestamp[0]||a===b);
    if(failed&&data.samples.length>160000){
      postMessage({status:'Checking unreliable timings in shorter sections…'});
      postMessage(await listen(data.samples,recognise,options,status=>postMessage({status})));
    }else postMessage({words:chunks});
  }catch(error){postMessage({error:String(error.message||error).slice(0,240)})}
};
