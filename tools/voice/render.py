"""Renders the narration in src/client/audio/lines.json to public/voice/*.mp3.

    .cache/voice/venv/bin/python tools/voice/render.py            render what changed
    .cache/voice/venv/bin/python tools/voice/render.py --all      render everything
    .cache/voice/venv/bin/python tools/voice/render.py --try af_heart,bf_emma  samples in .artifacts/voice
    .cache/voice/venv/bin/python tools/voice/render.py --check    measure every file
    .cache/voice/venv/bin/python tools/voice/render.py --listen   transcribe every file and compare

Setup, model and licences are in tools/voice/README.md.
"""
import argparse, concurrent.futures as cf, difflib, hashlib, json, re, sys
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / ".cache/voice"
LINES = ROOT / "src/client/audio/lines.json"
MANIFEST = ROOT / "src/client/audio/voice.json"
OUT = ROOT / "public/voice"
RATE = 24_000

# The style vector is a mix of two stock voices: Emma for the accent and the dry
# delivery, Heart for warmth and cleaner consonants.
VOICE = "bf_emma:0.6+af_heart:0.4"
SPEED = 0.9
BEAT, LONG_BEAT = 0.42, 0.95
LOUDNESS, PEAK = -18.0, 0.82
METRES = range(8, 116)
# Bump when the processing below changes, so cached renders are redone.
RECIPE = 4

ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
TENS = "x x twenty thirty forty fifty sixty seventy eighty ninety".split()


def words(n: int) -> str:
    if n < 20: return ONES[n]
    if n < 100: return TENS[n // 10] + (f"-{ONES[n % 10]}" if n % 10 else "")
    return f"{ONES[n // 100]} hundred" + (f" and {words(n % 100)}" if n % 100 else "")


def script() -> dict[str, list[tuple[str, float]]]:
    """Every file to render, as (sentence group, pause after it)."""
    out = {}
    for line in json.loads(LINES.read_text()):
        parts = re.split(r"\s*(//|/)\s*", line["text"])
        out[line["id"]] = [(parts[i], {"//": LONG_BEAT, "/": BEAT}.get(parts[i + 1] if i + 1 < len(parts) else "", 0.0)) for i in range(0, len(parts), 2)]
    for n in METRES:
        out[f"m{n}"] = [(f"{words(n).capitalize()} metres.", 0.0)]
    return out


class Speaker:
    def __init__(self, voice: str, speed: float, threads=1):
        import onnxruntime as ort
        from kokoro_onnx import Kokoro
        o = ort.SessionOptions()
        o.intra_op_num_threads = threads
        # Spinning worker threads crawl on a busy machine.
        o.add_session_config_entry("session.intra_op.allow_spinning", "0")
        self.k = Kokoro.from_session(ort.InferenceSession(str(CACHE / "model/kokoro-v1.0.onnx"), o, providers=["CPUExecutionProvider"]), str(CACHE / "model/voices-v1.0.bin"))
        self.speed, self.style = speed, 0
        for part in voice.split("+"):
            name, _, w = part.partition(":")
            self.style = self.style + self.k.get_voice_style(name) * float(w or 1)
        self.lang = "en-gb" if voice.startswith("b") else "en-us"

    def say(self, text: str) -> np.ndarray:
        x, sr = self.k.create(text, voice=self.style, speed=self.speed, lang=self.lang)
        assert sr == RATE
        x = np.asarray(x, dtype=np.float64).ravel()
        last = re.sub(r"[^a-zæðŋɑɒɔəɚɛɜɡɪɫɹɾʃʊʌʒθᵊʤʧː]", "", self.k.tokenizer.phonemize(text, self.lang))[-1:]
        return trim(x if last in "szʃʒfvθðtkpdbɡʤʧ" else drop_hiss(x))


def drop_hiss(x: np.ndarray) -> np.ndarray:
    """The model often breathes out after the last word, which turns "hammer" into "hammers". Cuts that off."""
    hop = RATE // 100
    n = len(x) // hop
    level = lambda y: np.sqrt(np.mean(y[: n * hop].reshape(n, hop) ** 2, axis=1) + 1e-12)
    whole, high = level(x), level(signal.sosfiltfilt(signal.butter(4, 3500, "high", fs=RATE, output="sos"), x))
    quiet, hiss = whole < whole.max() * 0.025, high > whole * 0.45
    end = n
    while end > 0 and (quiet[end - 1] or hiss[end - 1]): end -= 1
    if not (hiss[end:] & ~quiet[end:]).any(): return x
    x = x[: (end + 1) * hop].copy()
    f = 3 * hop
    x[-f:] *= np.linspace(1, 0, f)
    return x


def trim(x: np.ndarray, floor_db=-46.0) -> np.ndarray:
    """Cuts silence at both ends, keeping a little breath and the tail of the last word."""
    hop = RATE // 100
    n = len(x) // hop
    level = np.sqrt(np.mean(x[: n * hop].reshape(n, hop) ** 2, axis=1) + 1e-12)
    loud = np.flatnonzero(20 * np.log10(level / level.max()) > floor_db)
    a, b = max(0, loud[0] * hop - hop * 2), min(len(x), (loud[-1] + 1) * hop + hop * 6)
    x = x[a:b].copy()
    f = hop
    x[:f] *= np.linspace(0, 1, f)
    x[-3 * f:] *= np.linspace(1, 0, 3 * f) ** 2
    return x


def shelf(x, freq, gain_db, high):
    """One-pole-style shelf: adds a scaled low or high band back to the signal."""
    sos = signal.butter(1, freq, "high" if high else "low", fs=RATE, output="sos")
    return x + (10 ** (gain_db / 20) - 1) * signal.sosfilt(sos, x)


def room(x: np.ndarray) -> np.ndarray:
    """A small furnished room: a few early reflections and a quarter-second tail."""
    rng = np.random.default_rng(7)
    ir = np.zeros(int(0.32 * RATE))
    for ms, g in ((9, 0.34), (14, -0.26), (21, 0.22), (29, 0.17), (38, -0.12)):
        ir[int(ms * RATE / 1000)] += g
    t = np.arange(len(ir)) / RATE
    ir += rng.standard_normal(len(ir)) * np.exp(-t / 0.055) * 0.02 * (t > 0.012)
    ir = signal.sosfilt(signal.butter(2, [180, 3800], "band", fs=RATE, output="sos"), ir)
    wet = signal.fftconvolve(np.pad(x, (0, len(ir))), ir)[: len(x) + len(ir)]
    return np.pad(x, (0, len(ir))) + 0.42 * wet


def loudness(x: np.ndarray) -> float:
    """Gated integrated loudness, ITU-R BS.1770, for mono."""
    y = signal.resample_poly(x, 2, 1)
    y = signal.lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], y)
    y = signal.lfilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], y)
    size, hop = int(0.4 * 48_000), int(0.1 * 48_000)
    if len(y) < size: y = np.pad(y, (0, size - len(y)))
    p = np.array([np.mean(y[i:i + size] ** 2) for i in range(0, len(y) - size + 1, hop)]) + 1e-12
    db = lambda v: -0.691 + 10 * np.log10(v)
    p = p[db(p) > -70]
    if not len(p): return -99.0
    kept = p[db(p) > db(p.mean()) - 10]
    return float(db(kept.mean()))


def master(x: np.ndarray) -> np.ndarray:
    x = signal.sosfilt(signal.butter(2, 65, "high", fs=RATE, output="sos"), x)
    x = shelf(shelf(x, 220, 1.5, False), 6500, -2.0, True)
    x = room(x)
    x *= 10 ** ((LOUDNESS - loudness(x)) / 20)
    # Hold back single loud syllables without touching the rest.
    env = np.maximum(signal.lfilter([1 - 0.9992], [1, -0.9992], np.abs(x)[::-1])[::-1] * 3, np.abs(x))
    env = signal.lfilter([0.02], [1, -0.98], env)
    x = x / np.maximum(1, env / 0.5) ** 0.5
    over = np.abs(x) > 0.6
    x[over] = np.sign(x[over]) * (0.6 + (PEAK - 0.6) * np.tanh((np.abs(x[over]) - 0.6) / (PEAK - 0.6)))
    return x


def render(sp: Speaker, parts):
    """Returns the finished audio and the start time of each sentence group."""
    out, cues, at = [], [], 0.0
    for text, pause in parts:
        x = sp.say(text)
        cues.append(round(at, 2))
        gap = np.zeros(int(pause * RATE))
        out += [x, gap]
        at += (len(x) + len(gap)) / RATE
    return master(np.concatenate(out)), cues, round(at, 2)


def write_mp3(path: Path, x: np.ndarray):
    path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(path, x.astype(np.float32), RATE, format="MP3", subtype="MPEG_LAYER_III", bitrate_mode="VARIABLE", compression_level=0.55)


def measure(path: Path):
    x, sr = sf.read(path, dtype="float64", always_2d=False)
    hop = sr // 50
    n = len(x) // hop
    rms = 20 * np.log10(np.sqrt(np.mean(x[: n * hop].reshape(n, hop) ** 2, axis=1)) + 1e-9)
    quiet, run, longest = rms < -50, 0, 0
    for q in quiet:
        run = run + 1 if q else 0
        longest = max(longest, run)
    lead = int(np.argmax(~quiet)) * 0.02
    return dict(d=len(x) / sr, peak=float(np.abs(x).max()), clipped=int((np.abs(x) > 0.985).sum()), lufs=loudness(x if sr == RATE else signal.resample_poly(x, RATE, sr)), lead=lead, hole=longest * 0.02, kb=path.stat().st_size / 1000)


def plain(text: str) -> list[str]:
    text = text.lower().replace("-", " ")
    text = re.sub(r"\d+", lambda m: words(int(m[0])), text)
    return re.findall(r"[a-z]+", text.replace("'", "").replace("’", "").replace("meters", "metres"))


def listen(ids, folder: Path, spoken):
    """Transcribes the files, several to each half-minute window, and yields (id, word error, what was heard nearby)."""
    from faster_whisper import WhisperModel
    asr = WhisperModel("small.en", device="cpu", compute_type="int8", cpu_threads=2, num_workers=4, download_root=str(CACHE / "asr"))
    packs, size = [[]], 0
    for i in ids:
        x, _ = sf.read(folder / f"{i}.mp3")
        if size + len(x) > 27 * RATE and packs[-1]:
            packs.append([])
            size = 0
        packs[-1].append((i, x))
        size += len(x) + RATE

    def one(pack):
        x = np.concatenate([np.pad(x, (0, RATE)) for _, x in pack])
        segs, _ = asr.transcribe(signal.resample_poly(x, 2, 3).astype(np.float32), beam_size=2, language="en", condition_on_previous_text=False)
        heard = plain(" ".join(s.text for s in segs))
        want = [(i, w) for i, _ in pack for w in plain(" ".join(t for t, _ in spoken[i]))]
        hit, near = {i: 0 for i, _ in pack}, {i: [] for i, _ in pack}
        for op, a0, a1, b0, b1 in difflib.SequenceMatcher(None, [w for _, w in want], heard, autojunk=False).get_opcodes():
            if op == "equal":
                for i, _ in want[a0:a1]: hit[i] += 1
            else:
                near[want[min(a0, len(want) - 1)][0]].append(f"{' '.join(w for _, w in want[a0:a1]) or '-'} -> {' '.join(heard[b0:b1]) or '-'}")
        return [(i, 1 - hit[i] / sum(j == i for j, _ in want), near[i]) for i, _ in pack]

    with cf.ThreadPoolExecutor(4) as pool:
        for rows in pool.map(one, packs):
            yield from rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("ids", nargs="*")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--try", dest="trial")
    ap.add_argument("--jobs", type=int, default=6)
    ap.add_argument("--speed", type=float, default=SPEED)
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--listen", action="store_true")
    a = ap.parse_args()
    spoken = script()
    ids = a.ids or list(spoken)

    if a.trial:
        folder = ROOT / ".artifacts/voice"
        for voice in a.trial.split(","):
            sp = Speaker(voice, a.speed)
            for i in a.ids or ["open-1", "mid-6", "end-3"]:
                x, _, _ = render(sp, spoken[i])
                write_mp3(folder / f"{voice.replace(':', '').replace('+', '-')}-{i}.mp3", x)
                print(voice, i, round(len(x) / RATE, 2))
        return

    if a.check:
        rows = {i: measure(OUT / f"{i}.mp3") for i in ids}
        for i, m in rows.items():
            bad = m["clipped"] or m["peak"] < 0.2 or m["lead"] > 0.12 or m["hole"] > 1.3 or abs(m["lufs"] - LOUDNESS) > 2 or (not i.startswith("m") and not 2 < m["d"] < 20)
            if bad or a.ids: print("CHECK" if bad else "ok", i, {k: round(v, 2) for k, v in m.items()})
        v = list(rows.values())
        print(f"{len(v)} files, {sum(m['d'] for m in v):.0f} s, {sum(m['kb'] for m in v) / 1000:.2f} MB, peak {max(m['peak'] for m in v):.2f}, loudness {min(m['lufs'] for m in v):.1f} to {max(m['lufs'] for m in v):.1f} LUFS")
        return

    if a.listen:
        errors = []
        for i, err, near in listen(ids, OUT, spoken):
            errors.append(err)
            if near: print(f"{i:14} {err:4.0%}  {'; '.join(near)}", flush=True)
        print(f"{len(errors)} files, {np.mean(errors):.1%} of words not heard as written")
        return

    old = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {}
    keys = {i: hashlib.sha256(json.dumps([RECIPE, VOICE, SPEED, parts]).encode()).hexdigest()[:8] for i, parts in spoken.items()}
    done = {i: old[i] for i in spoken if i in old and old[i]["v"] == keys[i] and (OUT / f"{i}.mp3").exists() and not a.all and i not in a.ids}
    todo = [i for i in spoken if i not in done]
    for f in OUT.glob("*.mp3"):
        if f.stem not in spoken: f.unlink()

    def save():
        rows = [f"  {json.dumps(i)}: {json.dumps(done[i], separators=(',', ':'))}" for i in spoken if i in done]
        MANIFEST.write_text("{\n" + ",\n".join(rows) + "\n}\n")

    with cf.ProcessPoolExecutor(a.jobs) as pool:
        for n, (i, d, cues) in enumerate(pool.map(produce, todo, [spoken[i] for i in todo]), 1):
            done[i] = {"v": keys[i], "d": d, "c": cues}
            print(f"{n}/{len(todo)} {i} {d}", flush=True)
            if n % 20 == 0: save()
    save()


_speaker = None


def produce(i, parts):
    global _speaker
    _speaker = _speaker or Speaker(VOICE, SPEED)
    x, cues, d = render(_speaker, parts)
    write_mp3(OUT / f"{i}.mp3", x)
    return i, d, cues


if __name__ == "__main__":
    sys.exit(main())
