// On-demand inference. The worker receives only the local 16 kHz mono buffer.
const cdn='https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/';
self.onmessage=async({data})=>{
  try{
    const {env,pipeline}=await import(cdn+'transformers.min.js');
    env.allowLocalModels=false;
    env.backends.onnx.wasm.numThreads=1;
    env.backends.onnx.wasm.wasmPaths=cdn;
    const recognise=await pipeline('automatic-speech-recognition','Xenova/whisper-tiny.en',{
      dtype:'q8',device:'wasm',progress_callback:p=>{
        if(p.status==='progress'&&p.file.endsWith('.onnx'))
          postMessage({status:'Loading '+(p.file.includes('encoder')?'encoder':'decoder')+' · '+Math.round(p.progress)+'%'});
      }
    });
    postMessage({status:'Listening for English words…'});
    const result=await recognise(data.samples,{chunk_length_s:30,stride_length_s:5,return_timestamps:'word'});
    postMessage({words:result.chunks||[]});
  }catch(error){postMessage({error:String(error.message||error).slice(0,240)})}
};
