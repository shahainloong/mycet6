#!/usr/bin/env python
"""Validate the PWA: lesson data, audio, index, id stability and the service-worker version.

usage: python tools/validate.py          (exit code 0 = no errors)
"""
import hashlib, json, os, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PWA = os.path.join(ROOT, "pwa")
LESSONS = os.path.join(PWA, "lessons")
STAMP = os.path.join(HERE, "sw_stamp.json")
SHELL = ["index.html", "styles.css", "app.js", "shadow.js", "recorder.js", "scenes.js", "examples.js", "manifest.json"]

errors, warns = [], []
def err(m): errors.append(m)
def warn(m): warns.append(m)
def key(w): return re.sub(r"[^a-z]", "", w.lower())


def git_show(path):
    rel = os.path.relpath(path, ROOT).replace("\\", "/")
    try:
        out = subprocess.run(["git", "-C", ROOT, "show", f"HEAD:{rel}"], capture_output=True, timeout=30)
        return json.loads(out.stdout.decode("utf-8")) if out.returncode == 0 else None
    except Exception:
        return None


def audio_duration(path):
    import av
    c = av.open(path)
    s = c.streams.audio[0]
    n = sum(f.samples for f in c.decode(audio=0))
    sr = s.rate
    c.close()
    return n / sr


def check_lesson(fn, all_ids):
    p = os.path.join(LESSONS, fn)
    text = open(p, encoding="utf-8").read()
    try:
        d = json.loads(text)
    except Exception as e:
        err(f"{fn}: JSON 解析失败 {e}"); return None
    if text != json.dumps(d, ensure_ascii=False, indent=2) + "\n":
        err(f"{fn}: 不是两格缩进的标准格式")
    n = int(re.findall(r"\d+", fn)[0])
    for k in ("lesson", "title", "audio", "duration", "words", "retired"):
        if k not in d: err(f"{fn}: 缺少字段 {k}")
    if d.get("lesson") != n: err(f"{fn}: lesson 字段是 {d.get('lesson')}，应为 {n}")
    words = d.get("words", [])
    if not words: err(f"{fn}: 没有单词")
    ap = os.path.join(LESSONS, d.get("audio", ""))
    dur = None
    if not os.path.exists(ap):
        err(f"{fn}: 音频 {d.get('audio')} 不存在")
    else:
        try:
            dur = audio_duration(ap)
            if abs(dur - d["duration"]) > 0.15:
                err(f"{fn}: 音频实际 {dur:.2f}s，JSON 写的是 {d['duration']}s")
        except Exception as e:
            err(f"{fn}: 音频无法解码 {e}")
    prev_end, prev_key = -1.0, ""
    ids = set()
    for i, w in enumerate(words):
        tag = f"{fn} #{i + 1} {w.get('word', '?')}"
        for k in ("id", "word", "start", "end", "ipa", "pos", "en", "zh"):
            if k not in w: err(f"{tag}: 缺少字段 {k}")
        wid = w.get("id", "")
        if not re.fullmatch(rf"{n:02d}-\d{{3}}", str(wid)): err(f"{tag}: id {wid!r} 格式应为 {n:02d}-NNN")
        if wid in ids or wid in all_ids: err(f"{tag}: id {wid} 重复")
        ids.add(wid); all_ids.add(wid)
        if wid in d.get("retired", []): err(f"{tag}: id {wid} 已作废，不能复用")
        if not re.fullmatch(r"[A-Za-z][A-Za-z' -]*", str(w.get("word", ""))): err(f"{tag}: 拼写不合法")
        s, e = w.get("start", 0), w.get("end", 0)
        if not (isinstance(s, (int, float)) and isinstance(e, (int, float)) and s < e):
            err(f"{tag}: 起止时间不合法 {s}-{e}")
        else:
            if e - s < 0.25 or e - s > 3.0: warn(f"{tag}: 片段长度 {e - s:.2f}s 异常")
            if s < prev_end + 0.2 - 1e-6: err(f"{tag}: 和上一个词重叠或间隔过短（{prev_end:.2f} → {s:.2f}）")
            if dur is not None and e > dur + 0.05: err(f"{tag}: 结束 {e}s 超出音频时长 {dur:.2f}s")
            prev_end = e
        ipa = w.get("ipa") or {}
        if not (ipa.get("uk") and ipa.get("us")): err(f"{tag}: 缺少英音或美音音标")
        if not w.get("pos"): err(f"{tag}: 缺少词性")
        if not w.get("en"): err(f"{tag}: 缺少英文释义")
        if not re.search(r"[一-鿿]", w.get("zh", "")): err(f"{tag}: 缺少中文释义")
        k = key(w.get("word", ""))
        if k < prev_key: err(f"{tag}: 不符合字母序（前一个是 {prev_key}）")
        prev_key = k
    # id stability against the committed version
    old = git_show(p)
    if old:
        now = ids | set(d.get("retired", []))
        lost = [w["id"] for w in old.get("words", []) if w["id"] not in now]
        if lost: err(f"{fn}: 这些 id 消失了（既不在词表也不在 retired）：{lost[:10]}")
        before = {w["id"]: key(w["word"]) for w in old.get("words", [])}
        for w in words:
            if w["id"] in before and before[w["id"]] != key(w["word"]):
                warn(f"{fn}: id {w['id']} 的拼写由 {before[w['id']]} 改为 {w['word']}（进度会跟着这个 id）")
        # the same word (k-th reading of it) must keep its id: retiring it and handing out a new one loses stars and scores
        def by_reading(ws):
            seen, out = {}, {}
            for w in sorted(ws, key=lambda w: w["start"]):
                k = key(w["word"]); seen[k] = seen.get(k, 0) + 1; out[(k, seen[k])] = w["id"]
            return out
        was, now_ = by_reading(old.get("words", [])), by_reading(words)
        moved = [f"{k}#{c}: {was[(k, c)]} → {i}" for (k, c), i in now_.items() if (k, c) in was and was[(k, c)] != i]
        if moved: err(f"{fn}: 这些词还在，但 id 变了：{moved[:10]}")
    return d


def check_index(lessons):
    p = os.path.join(LESSONS, "index.json")
    if not os.path.exists(p):
        err("lessons/index.json 不存在"); return
    idx = json.load(open(p, encoding="utf-8"))
    listed = {l["file"]: l for l in idx.get("lessons", [])}
    for fn, d in lessons.items():
        base = fn[:-5]
        l = listed.get(base)
        if not l: err(f"index.json 没有列出 {base}"); continue
        jb = open(os.path.join(LESSONS, fn), "rb").read()
        ab = open(os.path.join(LESSONS, base + ".mp3"), "rb").read()
        if l.get("hash") != hashlib.sha1(jb + ab).hexdigest()[:10]: err(f"index.json 里 {base} 的 hash 过期，请重跑 build_lesson.py 或 write_index")
        if l.get("count") != len(d["words"]): err(f"index.json 里 {base} 的单词数不对")
    for b in listed:
        if b + ".json" not in lessons: err(f"index.json 列出了不存在的 {b}")


def check_sw():
    sw = open(os.path.join(PWA, "sw.js"), encoding="utf-8").read()
    m = re.search(r'const VERSION = "([^"]+)"', sw)
    if not m: err("sw.js 里找不到 VERSION"); return
    version = m.group(1)
    files = re.search(r"SHELL_FILES = \[(.*?)\]", sw, re.S)
    shell = re.findall(r'"([^"]+)"', files.group(1)) if files else []
    for f in shell:
        if f != "./" and not os.path.exists(os.path.join(PWA, f)): err(f"sw.js 预缓存的 {f} 不存在")
    for f in SHELL:
        if f not in shell: err(f"sw.js 没有预缓存 {f}")
    # the page loads its script and style with ?v=<VERSION>, so a browser cache never hands out an old copy
    page = open(os.path.join(PWA, "index.html"), encoding="utf-8").read()
    for f in ("styles.css", "app.js", "shadow.js", "recorder.js", "scenes.js", "examples.js"):
        if f'{f}?v={version}"' not in page:
            err(f"index.html 引用 {f} 时要带 ?v={version}（和 sw.js 的 VERSION 一致）")
    man = json.load(open(os.path.join(PWA, "manifest.json"), encoding="utf-8"))
    for ic in man.get("icons", []):
        if not os.path.exists(os.path.join(PWA, ic["src"])): err(f"manifest 图标 {ic['src']} 不存在")
    h = hashlib.sha1()
    sc = os.path.join(PWA, "scenes")
    drawn = {"scenes/" + f for f in os.listdir(sc) if f.endswith(".js")} if os.path.isdir(sc) else set()   # loaded with ?v=<VERSION> too
    for f in sorted(set(SHELL) | drawn | {x for x in shell if x.startswith("icons/")}):
        h.update(f.encode()); h.update(open(os.path.join(PWA, f), "rb").read())
    digest = h.hexdigest()[:16]
    stamp = json.load(open(STAMP)) if os.path.exists(STAMP) else None
    if stamp and stamp["hash"] != digest and stamp["version"] == version:
        err(f"页面文件改过了，但 sw.js 的 VERSION 还是 {version}：请升版本号，否则用户会一直看到旧缓存")
        return
    if not stamp or stamp != {"version": version, "hash": digest}:
        with open(STAMP, "w", encoding="utf-8", newline="\n") as f:
            json.dump({"version": version, "hash": digest}, f, indent=2)
        warn(f"已记录页面文件指纹（VERSION {version}）")


def check_examples(lessons):
    """pwa/examples/lessonNN.json: exactly the lesson's word ids, and the page knows about every file."""
    d = os.path.join(PWA, "examples")
    have = {f for f in os.listdir(d) if f.endswith(".json")} if os.path.isdir(d) else set()
    js = open(os.path.join(PWA, "examples.js"), encoding="utf-8").read()
    listed = {f + ".json" for f in re.findall(r'"([^"]+)"', re.search(r"const HAVE = \[(.*?)\]", js, re.S).group(1))}
    if have != listed: err(f"examples.js 的 HAVE 和 pwa/examples/ 里的文件不一致：{sorted(have ^ listed)}")
    for f in sorted(listed):
        if not os.path.exists(os.path.join(PWA, "scenes", f[:-2])): err(f"缺少动画场景文件 pwa/scenes/{f[:-2]}")
    for fn in sorted(have & set(lessons)):
        ids = {w["id"] for w in lessons[fn]["words"]}; ex = set(json.load(open(os.path.join(d, fn), encoding="utf-8")))
        if ids != ex: err(f"examples/{fn} 和课程单词对不上：{sorted(ids ^ ex)[:10]}（改 tools/examples 后重跑 build_examples.py）")


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    lessons, all_ids = {}, set()
    if os.path.isdir(LESSONS):
        for fn in sorted(os.listdir(LESSONS)):
            if re.fullmatch(r"lesson\d+\.json", fn):
                d = check_lesson(fn, all_ids)
                if d: lessons[fn] = d
    check_index(lessons)
    check_sw()
    check_examples(lessons)
    total = sum(len(d["words"]) for d in lessons.values())
    for w in warns: print("提示 ", w)
    for e in errors: print("错误 ", e)
    print(f"校验完成：{len(lessons)} 课，{total} 个词，{len(errors)} 个错误，{len(warns)} 个提示")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
