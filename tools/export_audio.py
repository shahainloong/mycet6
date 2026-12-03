#!/usr/bin/env python
"""Export the lesson audio for ordinary music players, with subtitles.

usage: python -I tools/export_audio.py [--out DIR] [lessons, e.g. 1-30]

Writes, under DIR (default: next to the original recordings):
  英文朗读/Lesson NN 英文.mp3 + .lrc          the whole lesson (English only), subtitles timed word by word
  英文朗读（单词）/Lesson NN/NNN word.mp3 + .lrc  one file per word: next/previous track = next/previous word

Every mp3 gets an ID3v2.3 tag: title (word + Chinese), album, artist, track number, and the subtitles as
embedded lyrics (USLT, LRC text), which Windows Media Player and most phone players show. The .lrc files
next to the mp3s are for players that only read separate lyric files.
The audio comes from pwa/lessons (made by build_lesson.py); per-word clips are cut at the word's start/end
and re-encoded with a little silence around them, so no player clips the first syllable.
"""
import argparse, json, os, re, struct, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_lesson as B  # noqa: E402

LESSONS = B.LESSONS
DEFAULT_OUT = B.SRC_DEFAULT
LEAD, TAIL = 0.15, 0.35          # silence added around a word clip (seconds)


# ---------------------------------------------------------------------------- ID3v2.3
def _syncsafe(n):
    return bytes([(n >> 21) & 0x7F, (n >> 14) & 0x7F, (n >> 7) & 0x7F, n & 0x7F])


def _utf16(s, end=False):
    return b"\xff\xfe" + s.encode("utf-16-le") + (b"\x00\x00" if end else b"")


def _frame(fid, body):
    return fid.encode("ascii") + struct.pack(">I", len(body)) + b"\x00\x00" + body


def id3(title, album, artist, track, lyrics):
    text = lambda fid, s: _frame(fid, b"\x01" + _utf16(s))          # encoding 1 = UTF-16 with BOM
    frames = text("TIT2", title) + text("TALB", album) + text("TPE1", artist) + text("TRCK", track)
    frames += _frame("USLT", b"\x01" + b"chi" + _utf16("", end=True) + _utf16(lyrics))
    return b"ID3\x03\x00\x00" + _syncsafe(len(frames)) + frames


def strip_id3(b):
    if b[:3] == b"ID3":
        size = ((b[6] & 0x7F) << 21) | ((b[7] & 0x7F) << 14) | ((b[8] & 0x7F) << 7) | (b[9] & 0x7F)
        return b[10 + size + (10 if b[5] & 0x10 else 0):]
    return b


# ---------------------------------------------------------------------------- text
def ts(t):
    t = max(0.0, t)
    return f"[{int(t // 60):02d}:{t % 60:05.2f}]"


def ipa_text(w):
    uk, us = w["ipa"].get("uk", ""), w["ipa"].get("us", "")
    if uk and us and uk != us:
        return f"英 /{uk}/  美 /{us}/"
    return f"/{uk or us}/" if (uk or us) else ""


def short_zh(w, n=3):
    return "；".join([z for z in re.split(r"[；;]", w.get("zh", "")) if z.strip()][:n])


def safe_name(s):
    return re.sub(r'[\\/:*?"<>|]', "_", s).strip()


def write(path, data, text=False):
    with open(path, "w" if text else "wb", **({"encoding": "utf-8", "newline": "\n"} if text else {})) as f:
        f.write(data)


# ---------------------------------------------------------------------------- export
def export_lesson(n, out):
    d = json.load(open(os.path.join(LESSONS, f"lesson{n:02d}.json"), encoding="utf-8"))
    words = sorted(d["words"], key=lambda w: w["start"])
    mp3 = os.path.join(LESSONS, f"lesson{n:02d}.mp3")
    name = f"Lesson {n:02d}"

    # whole lesson: same audio, tag + subtitles timed word by word
    lines = [f"[ti:{name}（{len(words)} 词）]", "[ar:六级词汇]", "[al:六级词汇 英文朗读]"]
    for w in words:
        lines.append(f"{ts(w['start'])}{w['word']}  {ipa_text(w)}  {short_zh(w)}")
    lrc = "\n".join(lines) + "\n"
    whole = os.path.join(out, "英文朗读"); os.makedirs(whole, exist_ok=True)
    base = os.path.join(whole, f"{name} 英文")
    audio = strip_id3(open(mp3, "rb").read())
    write(base + ".mp3", id3(f"{name}（{len(words)} 词）", "六级词汇 英文朗读", "六级词汇", f"{n}/30", lrc) + audio)
    write(base + ".lrc", lrc, text=True)

    # one file per word
    x = B.load_audio(mp3, B.OUT_SR)
    sr = B.OUT_SR
    folder = os.path.join(out, "英文朗读（单词）", name); os.makedirs(folder, exist_ok=True)
    for old in os.listdir(folder):                       # a rebuilt lesson may have different words
        if old.endswith((".mp3", ".lrc")):
            os.remove(os.path.join(folder, old))
    album = f"六级词汇 {name}"
    for k, w in enumerate(words, 1):
        clip = x[int(w["start"] * sr): int(w["end"] * sr)]
        clip = B.np.concatenate([B.np.zeros(int(LEAD * sr), B.np.float32), clip, B.np.zeros(int(TAIL * sr), B.np.float32)])
        zh = short_zh(w)
        lines = [f"[ti:{w['word']}]", f"[al:{album}]",
                 f"[00:00.00]{w['word']}", f"[00:00.00]{ipa_text(w)}", f"[00:00.00]{' · '.join(w.get('pos', []))}",
                 f"[00:00.00]{w.get('zh', '')}", f"[00:00.00]{w.get('en', '')}"]
        lrc = "\n".join(l for l in lines if not re.fullmatch(r"\[\d\d:\d\d\.\d\d\]", l)) + "\n"   # drop empty lines
        base = os.path.join(folder, f"{k:03d} {safe_name(w['word'])}")
        body = strip_id3(B.encode_mp3(clip, sr, B.OUT_KBPS))
        write(base + ".mp3", id3(f"{w['word']}  {zh}", album, "六级词汇", f"{k}/{len(words)}", lrc) + body)
        write(base + ".lrc", lrc, text=True)
    return len(words)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("lessons", nargs="*", default=["1-30"])
    ap.add_argument("--out", default=DEFAULT_OUT)
    a = ap.parse_args()
    total = 0
    for n in B.parse_lessons(a.lessons):
        c = export_lesson(n, a.out); total += c
        print(f"Lesson {n:02d}: {c} 个词", flush=True)
    print(f"完成：{total} 个单词文件，输出在 {a.out}")


if __name__ == "__main__":
    main()
