# Narration

The narrator's lines live in `src/client/audio/lines.json`. `render.py` speaks each one with a local
text-to-speech model and writes `public/voice/<id>.mp3`, plus the timings in `src/client/audio/voice.json`
that drive the subtitles. Both outputs are committed, so nobody needs the model to run the game.

## Model, voice and licences

| What | Which | Licence |
|---|---|---|
| Model | [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) v1.0, ONNX export from [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) `model-files-v1.0` | Apache 2.0 |
| Runner | `kokoro-onnx` 0.6.1 | MIT |
| Voice | 60% `bf_emma` (British) mixed with 40% `af_heart`, speed 0.9, `en-gb` | Part of the model, Apache 2.0 |
| Pronunciation | eSpeak NG, used by the runner while rendering. Nothing from it ships | GPL 3.0 |
| Check | [faster-whisper](https://github.com/SYSTRAN/faster-whisper) with `small.en`. Not shipped | MIT |

The mix was chosen by measurement, not by ear. Emma alone has the steadiest pitch, but the speech recogniser heard
stray sounds after her short sentences. Heart alone moves about more. The mix keeps most of the steadiness, and the
recogniser was surest of its words.

SHA-256 of the model files:

    7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5  kokoro-v1.0.onnx
    bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d  voices-v1.0.bin

## Setup

Everything goes under `.cache/voice`, which git ignores (about 1.5 GB).

    export UV_CACHE_DIR=$PWD/.cache/voice/uv
    uv venv --python 3.12 .cache/voice/venv
    uv pip install --python .cache/voice/venv/bin/python kokoro-onnx==0.6.1 soundfile scipy numpy faster-whisper
    mkdir -p .cache/voice/model
    for f in kokoro-v1.0.onnx voices-v1.0.bin; do
      curl -sSfL -o .cache/voice/model/$f https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/$f
    done

## Changing lines

1. Edit `lines.json`. `/` is a short pause and `//` is a long one. Subtitles break at both.
2. `.cache/voice/venv/bin/python tools/voice/render.py` renders only the lines that changed. Pass ids to redo those.
3. `render.py --check` measures length, peak, clipping, loudness and silence.
4. `render.py --listen` transcribes every file and prints the ones that do not match the script.
5. `npx vitest run tests/audio.test.ts`

To compare voices, `render.py --try af_heart,bm_george open-1` writes samples to `.artifacts/voice`.

Lines marked `count` are played after a spoken distance ("Fourteen metres."). Those are the files `m8` to `m115`.

The files are mono MP3 at 24 kHz because every browser decodes it. Safari only learned Ogg Opus in 18.4.

## Checking effects and music

`node tools/voice/soundcheck.ts` renders the real effects, music and mixing desk offline in Chromium and prints
the level and spectrum of each scene. Add `--wav` to listen to them. It needs the dev server.
