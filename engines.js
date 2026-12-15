export const engines={
 tiny:{id:'Xenova/whisper-tiny.en',name:'Tiny',size:'41 MB'},
 base:{id:'Xenova/whisper-base.en',name:'Base',size:'77 MB'},
 small:{id:'Xenova/whisper-small.en',name:'Small',size:'249 MB'},
 turbo:{id:'onnx-community/whisper-large-v3-turbo_timestamped',name:'Large V3 Turbo',size:'1.1 GB'}
};
export async function hasGPU(){
  try{
    const adapter=await navigator.gpu?.requestAdapter();
    return Boolean(adapter&&!adapter.isFallbackAdapter&&!adapter.info?.isFallbackAdapter);
  }catch{return false}
}
