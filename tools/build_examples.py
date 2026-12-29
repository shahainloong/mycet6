#!/usr/bin/env python
"""Turn the hand-written example sentences (tools/examples/lessonNN.txt) into pwa/examples/lessonNN.json.

usage: python -I tools/build_examples.py [lesson numbers]     (default: every file in tools/examples)

Checks every line: the id exists, the syllables spell the word, one stressed syllable at the place the
dictionary IPA has it, the sentence contains the word (or a form of it), sensible length, a translation, a known
animation. Any error: nothing is written for that lesson, exit code 1.
"""
import json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
PWA = os.path.join(os.path.dirname(HERE), "pwa")
SRC, OUT = os.path.join(HERE, "examples"), os.path.join(PWA, "examples")
VOWEL = re.compile(r"[aeiouæɑɒɔəɚɛɜɝɪʊʌ]+ː?")
SOUND = re.compile(r"(?:eɪ|aɪ|ɔɪ|aʊ|əʊ|oʊ|[aeiouæɑɒɔəɚɛɜɝɪʊʌ])ː?")   # one vowel or diphthong


def ipa_stress(ipa):
    """Possible indexes of the stressed syllable: neighbouring vowels are one syllable (near) or two (co-a-lition)."""
    before = ipa.split("ˈ")[0] if "ˈ" in ipa else ""
    return {len(VOWEL.findall(before)), len(SOUND.findall(before))}


def build(n):
    acts = set(re.findall(r"\.act-([a-z]+)", open(os.path.join(PWA, "styles.css"), encoding="utf-8").read()))
    words = {w["id"]: w for w in json.load(open(os.path.join(PWA, "lessons", f"lesson{n:02d}.json"), encoding="utf-8"))["words"]}
    out, errs = {}, []
    for ln in open(os.path.join(SRC, f"lesson{n:02d}.txt"), encoding="utf-8"):
        if not ln.strip() or ln.startswith("#"):
            continue
        parts = [p.strip() for p in ln.split("|")]
        if len(parts) != 5:
            errs.append(f"格式不对：{ln.strip()[:60]}"); continue
        num, syl, act, en, zh = parts
        wid = f"{n:02d}-{num}"; w = words.get(wid)
        if not w:
            errs.append(f"{wid} 不存在"); continue
        def bad(m): errs.append(f"{wid} {w['word']}: {m}")
        ss = syl.split("-"); st = [i for i, s in enumerate(ss) if s.startswith("'")]
        ss = [s.lstrip("'") for s in ss]
        if "".join(ss).lower() != re.sub(r"[^a-z]", "", w["word"].lower()): bad(f"音节拼不出这个词：{syl}")
        if len(st) != 1: bad("要有且只有一个重读音节")
        elif not any(st[0] in ipa_stress(v) for v in w["ipa"].values() if v): bad(f"重音位置和音标不一致：{syl} / {w['ipa']}")
        m = re.findall(r"\*([^*]+)\*", en)
        stem = w["word"].lower()[:max(3, len(w["word"]) - 2)]
        if len(m) != 1 or not m[0].lower().startswith(stem): bad(f"例句里没有标出这个词：{en}")
        k = len(en.split())
        if not 5 <= k <= 14: bad(f"例句 {k} 个词，太短或太长")
        if not re.search(r"[.?!]$", en) or not re.search(r"[\u4e00-\u9fff].*[。？！]$", zh): bad("句末标点或翻译不对")
        if act and act not in acts: bad(f"styles.css 里没有动画 act-{act}")
        if wid in out: bad("重复")
        done = 0
        for i, s in enumerate(ss):                       # air-conditioning: the page cuts the word by syllable lengths, so its hyphen belongs to a syllable
            done += len(s)
            if w["word"][done:done + 1] == "-": ss[i] += "-"; done += 1
        out[wid] = {"syl": ss, "st": st[0] if st else 0, "en": en, "zh": zh, **({"act": act} if act else {})}
    miss = [f"{i} {w['word']}" for i, w in words.items() if i not in out]
    if miss: errs.append("缺少例句：" + "，".join(miss))
    if errs:
        print(f"Lesson {n:02d}: {len(errs)} 个错误"); [print("  ", e) for e in errs]; return False
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, f"lesson{n:02d}.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(out, f, ensure_ascii=False, indent=1); f.write("\n")
    print(f"Lesson {n:02d}: {len(out)} 句，{sum('act' in v for v in out.values())} 个词义动画")
    return True


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    ns = [int(a) for a in sys.argv[1:]] or sorted(int(re.findall(r"\d+", f)[0]) for f in os.listdir(SRC) if f.endswith(".txt"))
    sys.exit(0 if all([build(n) for n in ns]) else 1)
