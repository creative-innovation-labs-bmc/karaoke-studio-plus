# Karaoke Studio Plus

Independent development copy of [Karaoke Studio](https://github.com/creative-innovation-labs-bmc/karaoke-studio-web/tree/c101bd6005c34d2c08283249de4d003da42e9b7b).

[Open Plus](https://creative-innovation-labs-bmc.github.io/karaoke-studio-plus/)

Run locally from this directory with `python3 -m http.server 8000` and open http://localhost:8000. No build step. Use a current desktop Chromium browser for video encoding.

## Import and waveform

Choose an MP4 or a browser-decodable audio file. Drag a recording onto the drop area, or load ASS, SSA or SRT subtitles. Media stays in memory and is not bundled into project files. Reattach it when reopening a project.

The import panel reads media metadata with the bundled Mediabunny library and estimates frame rate from up to 120 packets. Match video dimensions updates frame size only. Click or drag the waveform to seek, or focus it and use the arrow keys to move one output frame. Analysis uses a mono 16 kHz copy and is limited to 350 MiB and 30 minutes. Codec support varies. Large sources can still be previewed with separately imported captions.

Use Style to change the look, Lyrics for corrections and Export for SRT, ASS, transparent overlays or burnt-in MP4. Bundled font and library licences live in fonts and vendor.

## English caption engines

Select a model under Import → Auto captions. The default is Fast. On first use the editor fetches Transformers.js 3.7.2, the ONNX WebAssembly runtime and tokenizer files (about 25 MB), plus the selected quantised model. Files come from jsDelivr and Hugging Face. Model weights may be cached by your browser. The recording stays local.

| Mode | Model | Approximate weight download |
|---|---|---|
| Fast | Xenova/whisper-tiny.en | 41 MB |
| Balanced | Xenova/whisper-base.en | 77 MB |
| Quality | Xenova/whisper-small.en | 249 MB |
| Pro (experimental) | onnx-community/whisper-large-v3-turbo_timestamped | 1.1 GB |

Auto attempts WebGPU on a compatible adapter. A GPU error triggers one retry in a fresh CPU worker. CPU only skips that attempt. Large models can require several GB of memory and take a long time on a CPU. Save before using Turbo. One test tab crashed under memory pressure. Turbo skips browser model caching if estimated storage headroom is below 1.25 GB. Use a smaller model if the tab stalls. Cancelling terminates the worker.

## Song tools

1. Import the original recording. Optionally attach a separate full-length vocal stem starting at the same point and within half a second of the source duration. This is a transcription input only. The original remains the preview and export soundtrack. Automatic stem separation is not included.
2. Paste the lyrics, including repeated choruses, one screen per line. Or leave the box blank for speech transcription.
3. Generate captions. The editor uses ordered word matches and estimates gaps, marking affected lines in amber. This is text matching against speech recognition. It does not detect the end of sustained notes. Repeated sections may align incorrectly. If too few words match, review the detected text.
4. Edit the pasted words and rematch without running Whisper again. Use captions applies the draft to the timeline. Undo restores previous lyrics. Save the project to keep accepted cues. Drafts and stem files are temporary.

Run checks with Node 24 using `node captions.test.mjs` and `node align.test.mjs`.
