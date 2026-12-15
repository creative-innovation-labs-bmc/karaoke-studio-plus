# Karaoke Studio Plus

Independent development copy of [Karaoke Studio](https://github.com/creative-innovation-labs-bmc/karaoke-studio-web/tree/c101bd6005c34d2c08283249de4d003da42e9b7b).

[Open Plus](https://creative-innovation-labs-bmc.github.io/karaoke-studio-plus/)

Run locally from this directory with `python3 -m http.server 8000` and open http://localhost:8000. No build step. Use a current desktop Chromium browser for video encoding.

## Import and waveform

Choose an MP4 or a browser-decodable audio file. Drag a recording onto the drop area, or load ASS, SSA or SRT subtitles. Media stays in memory and is not bundled into project files. Reattach it when reopening a project.

The import panel reads media metadata with the bundled Mediabunny library and estimates frame rate from up to 120 packets. Match video dimensions updates frame size only. Click or drag the waveform to seek, or focus it and use the arrow keys to move one output frame. Analysis uses a mono 16 kHz copy and is limited to 350 MiB and 30 minutes. Codec support varies. Large sources can still be previewed with separately imported captions.

Use Style to change the look, Lyrics for corrections and Export for SRT, ASS, transparent overlays or burnt-in MP4. Bundled font and library licences live in fonts and vendor.

## English speech captions (beta)

After the waveform appears, click Generate captions. The browser downloads Transformers.js 3.7.2 and its WebAssembly runtime from jsDelivr and Xenova/whisper-tiny.en from Hugging Face on demand. The first use needs about 65 MB of downloads. Computation runs locally in a worker. Network requests for model assets require access to those services. No speech API key is needed.

Listen and review before using a draft. Click a draft line to seek, then choose Use captions to send timings to the Lyrics tab. Undo restores the previous cues. The model is intended for English speech and can miss names, mishear songs and hallucinate during silence. Inspect timings and spelling before exporting.

Run the caption grouping checks with Node 24 using `node captions.test.mjs`.
