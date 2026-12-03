#!/usr/bin/env python
"""Compare a built lesson with a hand-checked reference list (tools/reference/lessonNN.json).

usage: python tools/compare_ref.py 13
Prints missed words (in the reference, not in the build), wrong/extra words, and spelling-only differences.
"""
import difflib, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
def key(w): return re.sub(r"[^a-z]", "", w.lower())
US = [("our", "or"), ("ise", "ize"), ("yse", "yze"), ("tre", "ter"), ("ence", "ense")]
def norm(k):
    for a, b in US: k = k.replace(a, b)
    if len(k) > 5 and k.endswith("ll"): k = k[:-1]        # fulfill/fulfil, enroll/enrol
    return k[1:] if k.startswith("ae") else k


def main(n):
    ref = json.load(open(os.path.join(HERE, "reference", f"lesson{n:02d}.json"), encoding="utf-8"))["words"]
    got = json.load(open(os.path.join(ROOT, "pwa", "lessons", f"lesson{n:02d}.json"), encoding="utf-8"))["words"]
    a = [norm(key(w["word"])) for w in ref]; b = [norm(key(w["word"])) for w in got]
    sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
    missed, wrong, spelling = [], [], []
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        if op == "equal":
            for i, j in zip(range(i1, i2), range(j1, j2)):
                if ref[i]["word"].lower() != got[j]["word"].lower():
                    spelling.append((ref[i]["word"], got[j]["word"], got[j]["id"]))
            continue
        if op in ("delete", "replace"):
            for i in range(i1, i2):
                missed.append((ref[i]["word"], ref[i].get("src_start")))
        if op in ("insert", "replace"):
            for j in range(j1, j2):
                wrong.append((got[j]["word"], got[j]["id"], got[j]["start"]))
    print(f"Lesson {n:02d}: 参考 {len(ref)} 词，流水线 {len(got)} 词，一致 {len(ref) - len(missed)} 词")
    print(f"-- 漏词 {len(missed)} 个：")
    for w, t in missed: print(f"   {w}" + (f"（原音频 {t:.1f}s）" if t is not None else ""))
    print(f"-- 错词或多出的词 {len(wrong)} 个：")
    for w, i, t in wrong: print(f"   {i} {w}（课内 {t:.1f}s）")
    if spelling:
        print(f"-- 只是拼写写法不同 {len(spelling)} 个：" + "，".join(f"{x}/{y}" for x, y, _ in spelling))
    return len(missed) + len(wrong)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(1 if sum(main(int(a)) for a in sys.argv[1:]) else 0)
