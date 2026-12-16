# Karaoke Studio Plus

Independent development copy of [Karaoke Studio](https://github.com/creative-innovation-labs-bmc/karaoke-studio-web/tree/c101bd6005c34d2c08283249de4d003da42e9b7b).

[Open Plus](https://creative-innovation-labs-bmc.github.io/karaoke-studio-plus/)

Run locally from this directory with `python3 -m http.server 8000` and open http://localhost:8000. No build step. Use a current desktop Chromium browser for video encoding.

## Import and waveform

In Import, drop or browse for SRT, ASS or SSA subtitles first, then attach audio or an MP4 underneath. Either file also works alone. Choose Edit lyrics to adjust the cues. Expand Auto captions & lyric sync for transcription and alignment. Media stays in memory and is not bundled into project files. Reattach it when reopening a project.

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


## Choose a timing method

- **Song · Detect lyrics in sections** is the default. The app finds vocal activity, separates phrases at quiet points, runs Whisper on each section and adds the section offset back to each word. A longer section with missing or collapsed timestamps is retried in two parts. Short sections with unusable timings use estimated spacing inside their own window. This can still mishear names, skip words, or mistake instruments for vocals.
- **Song · Sync my lyrics to the audio** takes the full lyrics in performance order. Paste one screen per line, repeat choruses, remove headings and spell out numbers. Choose Quality (facebook/wav2vec2-large-960h-lv60-self, SingQ/singq-models wav2vec2-en.int8.onnx, 355 MB) or Light (Xenova/wav2vec2-base-960h, 95 MB). Both run locally using ONNX Runtime Web 1.22.0 on CPU. Narrow screens and devices reporting under 6 GB default to Light. Quality needs more memory and time. Save before switching. After syncing, use Next amber word or select any word. Drag its start, audition the word and line, or undo individual edits before choosing Use captions. Adjacent boundaries move together. Syncing again replaces draft adjustments. It aligns the written characters to acoustic scores using CTC and estimates phrase ends from nearby energy. This bypasses Whisper. Check amber words and listen for late entrances and early cuts. A forced match does not prove a word was sung. The memory limit depends on recording length and character count. Very long songs may need shorter excerpts.
- **Speech** keeps Whisper's regular transcription for interviews. It retries longer recordings in sections if timestamps collapse or go backwards.

Use a full-length isolated vocal with the same start as the source if available. The editor uses this file for analysis only. If the vocal is already your main recording, a second file is unnecessary. Automatic stem separation is not included.

Click any draft line to listen. To revise automatic lyrics, choose **Correct lyrics and sync to audio**, fix the text in performance order, then sync. Apply with **Use captions**. Undo restores the previous cues. Save a project for editable word timing or export ASS for karaoke tags. SRT stores screen timings only.

Tests use synthetic signals without user media. Run `node captions.test.mjs`, `node align.test.mjs` and `node vocal.test.mjs` with Node 24.
