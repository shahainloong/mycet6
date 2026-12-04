#!/usr/bin/env python
"""Build one PWA lesson from an original recording ("English word, Chinese gloss" read alternately, A-Z).

usage:
  python tools/build_lesson.py 13            # build lesson 13
  python tools/build_lesson.py 1-5 13 20-30  # several lessons
  options: --src DIR (recordings)  --fresh (ignore cached recognition)  --offline-dict

Steps: decode (sniffs MP3 vs M4A by header) -> split on silence -> Chinese-mode recognition of every segment
-> English recognition of segments that look English -> keep segments whose words run in alphabetical order
(dynamic programming), drop Chinese glosses -> recover misheard words from the CET word list -> look for
words that were missed by matching the Chinese glosses -> packed English re-check + Chinese gloss re-check
-> Cambridge dictionary -> join audio, write lessons/lessonNN.json (ids kept stable) -> validate -> report.

Recognition engine: faster-whisper "small" (offline). Intermediate results are cached in tools/work/.
"""
import argparse, bisect, difflib, hashlib, json, os, re, sys, tempfile, time, urllib.parse
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PWA = os.path.join(ROOT, "pwa")
LESSONS = os.path.join(PWA, "lessons")
WORK = os.path.join(HERE, "work")
SRC_DEFAULT = r"C:\D\OneDrive\LearnEnglish\六级词汇"
sys.path.insert(0, HERE)
import cambridge  # noqa: E402

SR = 16000
OUT_SR, OUT_KBPS = 24000, 48
GAP_OUT, PRE, POST = 0.5, 0.06, 0.12
ZH_PROMPT = "以下是六级词汇朗读，先读英文单词再读简体中文释义。Elevate 提高，提升。Eliminate 消除，排除。"
EN_PROMPT = "A list of English vocabulary words, one at a time."


# ----------------------------------------------------------------------------- audio
def sniff(path):
    head = open(path, "rb").read(12)
    if head[4:8] == b"ftyp":
        return "m4a"
    if head[:3] == b"ID3" or (head[0] == 0xFF and head[1] & 0xE0 == 0xE0):
        return "mp3"
    return "unknown"


def load_audio(path, sr):
    import av
    c = av.open(path)
    r = av.AudioResampler(format="flt", layout="mono", rate=sr)
    out = []
    for f in c.decode(audio=0):
        for g in r.resample(f):
            out.append(g.to_ndarray().reshape(-1))
    for g in r.resample(None):
        out.append(g.to_ndarray().reshape(-1))
    c.close()
    return np.concatenate(out).astype(np.float32)


def encode_mp3(x, sr, kbps):
    import av
    fd, tmp = tempfile.mkstemp(suffix=".mp3"); os.close(fd)
    c = av.open(tmp, "w", format="mp3")
    st = c.add_stream("libmp3lame", rate=sr)
    st.layout = "mono"; st.bit_rate = kbps * 1000
    pcm = (np.clip(x, -1, 1) * 32767).astype(np.int16)
    fr = av.AudioFrame.from_ndarray(pcm.reshape(1, -1), format="s16", layout="mono"); fr.sample_rate = sr
    for p in st.encode(fr): c.mux(p)
    for p in st.encode(None): c.mux(p)
    c.close()
    b = open(tmp, "rb").read(); os.remove(tmp)
    return b


def frame_db(x, a=0.0, b=None, hop=160):
    s = int(a * SR); e = len(x) if b is None else int(b * SR)
    c = x[s:e]; k = len(c) // hop
    if k == 0:
        return np.zeros(0)
    return 20 * np.log10(np.sqrt((c[: k * hop].reshape(k, hop) ** 2).mean(1)) + 1e-9)


def segment(x, min_sil=0.35, min_len=0.15):
    db = frame_db(x)
    th = np.percentile(db, 95) - 35
    on = db > th
    segs, i, n = [], 0, len(on)
    while i < n:
        if on[i]:
            j = i
            while j < n and on[j]: j += 1
            segs.append([i, j]); i = j
        else:
            i += 1
    merged = []
    for s in segs:
        if merged and (s[0] - merged[-1][1]) / 100 < min_sil:
            merged[-1][1] = s[1]
        else:
            merged.append(s)
    return [(a / 100, b / 100) for a, b in merged if (b - a) / 100 >= min_len]


def pauses(x, a, b, min_len=0.08):
    """Silent stretches inside [a, b] as (start, end) seconds, relative-threshold."""
    db = frame_db(x, a, b)
    if len(db) == 0:
        return []
    low = db < db.max() - 32
    out, j, k = [], 0, len(low)
    while j < k:
        if low[j]:
            t = j
            while t < k and low[t]: t += 1
            if (t - j) / 100 >= min_len and j > 0 and t < k:
                out.append((round(a + j / 100, 2), round(a + t / 100, 2)))
            j = t
        else:
            j += 1
    return out


def english_span(x, seg, latin_end=None):
    """English part at the start of a segment: up to the first pause >= 0.3 s (after the Latin word if known)."""
    a, b = seg
    after = a + 0.3 if latin_end is None else max(a + 0.3, latin_end - 0.15)
    ps_all = pauses(x, a, b)
    for ps, pe in ps_all:
        if ps >= after and pe - ps >= 0.3:
            return (a, ps)
    if latin_end is not None and b - latin_end > 0.5:
        # no clear pause, but the recognizer says the English ends well before the segment does
        for ps, pe in ps_all:
            if ps >= latin_end - 0.1 and pe - ps >= 0.12:
                return (a, ps)
        return (a, min(b, latin_end + 0.15))
    return (a, b)


def split_inner_english(x, segs, zw, extra=()):
    """Cut a segment where another English word starts after Chinese ("elastic 松紧带… electric 电的…"):
    without a long enough pause the silence split keeps them together, and every English word must start a segment.
    The cut goes into the pause before the English word; with no pause at all it is made only after a real gloss.
    `extra`: English start times found later by the one-by-one gap re-check (tools/work/LNN/cuts.json)."""
    out = []
    for a, b in segs:
        ws = [w for w in zw if a - 0.3 <= (w[1] + w[2]) / 2 <= b + 0.3]
        cuts, n_cjk, k = [], 0, 0
        for t in extra:
            if a + 0.25 < t < b - 0.25:
                ps = [p for p in pauses(x, max(a, t - 0.6), min(b, t + 0.15), min_len=0.05)]
                cuts.append(min(ps, key=lambda p: abs(p[1] - t)) if ps else (t - 0.05, t - 0.05))
        while k < len(ws):
            t = ws[k][0]
            if cjk(t):
                n_cjk += len(cjk(t)); k += 1
                continue
            if not has_latin(t):
                k += 1
                continue
            m = k + 1
            while m < len(ws) and has_latin(ws[m][0]) and not cjk(ws[m][0]):
                m += 1
            word = key("".join(w[0] for w in ws[k:m]))
            ls = ws[k][1]
            if n_cjk >= 1 and len(word) >= 4 and ls > a + 0.3 and b - ls > 0.3:
                prev_end = ws[k - 1][2] if k else a
                ps = pauses(x, max(a, min(prev_end, ls) - 0.3), min(b, ls + 0.3), min_len=0.05)
                if ps:
                    cuts.append(min(ps, key=lambda p: abs(p[1] - ls)))
                elif n_cjk >= 3:
                    cuts.append((ls - 0.08, ls - 0.08))
            n_cjk, k = 0, m
        cur = a
        for ps, pe in sorted(cuts):
            if ps - cur >= 0.25 and b - pe >= 0.25:
                out.append((cur, round(ps, 2))); cur = round(pe, 2)
        out.append((cur, b))
    return out


# ----------------------------------------------------------------------------- text helpers
LATIN = re.compile(r"[A-Za-z][A-Za-z'\-]*")
def key(w): return re.sub(r"[^a-z]", "", w.lower())
# The recognizer sometimes writes traditional characters; map the common ones so glosses can be compared.
_T = ("\u53d1\u767c\u5f00\u958b\u5bfc\u5c0e\u542f\u555f\u52a8\u52d5\u673a\u6a5f\u8fd9\u9019\u4e2a\u500b\u4e3a\u70ba\u4eec\u5011\u8bf4\u8aaa\u5bf9\u5c0d\u65f6\u6642\u4f1a\u6703\u6765\u4f86\u540e\u5f8c\u73b0\u73fe\u5b9e\u5be6\u4f53\u9ad4\u5173\u95dc\u957f\u9577\u70b9\u9ede\u4ece\u5f9e\u95ee\u554f\u95f4\u9593\u79cd\u7a2e\u4e0e\u8207\u89c1\u898b\u6837\u6a23\u7ecf\u7d93\u5b66\u5b78\u4e1a\u696d\u4e1c\u6771\u8f66\u8eca\u8fdb\u9032\u8fc7\u904e\u5e94\u61c9\u8fbe\u9054"
      "\u4e89\u722d\u4ea7\u7522\u5904\u8655\u8fd0\u904b\u4f20\u50b3\u4ef7\u50f9\u52a1\u52d9\u534e\u83ef\u4e25\u56b4\u73af\u74b0\u9f50\u9f4a\u51fb\u64ca\u4e50\u6a02\u636e\u64da\u6218\u6230\u5386\u6b77\u4f18\u512a\u534f\u5354\u6807\u6a19\u8d5b\u8cfd\u89c4\u898f\u8ba4\u8a8d\u8bc6\u8b58\u8bae\u8b70\u8ba9\u8b93\u8ba1\u8a08\u8bbe\u8a2d\u8bc1\u8b49\u8c03\u8abf\u8c08\u8ac7\u8bba\u8ad6\u8bf7\u8acb\u8bfb\u8b80\u53d8\u8b8a\u9519\u932f\u94b1\u9322\u94c1\u9435\u94f6\u9280\u5f55\u9304\u677e\u9b06\u65ad\u65b7\u62c5\u64d4\u62e5\u64c1\u62e9\u64c7\u6269\u64f4\u635f\u640d\u6362\u63db\u9a8c\u9a57\u60ca\u9a5a\u6597\u9b25\u515a\u9ee8\u9f7f\u9f52\u9f99\u9f8d\u5e9e\u9f90\u5c5e\u5c6c\u5c42\u5c64\u5c81\u6b72\u6b8b\u6b98\u6c14\u6c23\u6c49\u6f22\u6d4e\u6fdf\u70ed\u71b1\u72ec\u7368\u5956\u734e\u786e\u78ba\u7840\u790e\u89c6\u8996\u4eb2\u89aa\u89c2\u89c0\u89c9\u89ba\u8ba8\u8a0e\u8bb0\u8a18\u8bb8\u8a31\u8bc4\u8a55\u8bcd\u8a5e\u8bd5\u8a66\u8bef\u8aa4\u8bfe\u8ab2\u8c13\u8b02\u8c22\u8b1d\u62a4\u8b77\u4e30\u8c50\u8d1f\u8ca0\u8d23\u8cac\u8d27\u8ca8\u8d28\u8cea\u8d39\u8cbb\u8d44\u8cc7\u5bbe\u8cd3\u5356\u8ce3\u8d5e\u8d0a\u8d76\u8d95\u8ff9\u8de1\u8f83\u8f03\u8f7d\u8f09\u8f7b\u8f15\u529e\u8fa6\u519c\u8fb2\u8fdc\u9060\u9002\u9069\u9009\u9078\u9057\u907a\u4e61\u9109\u533b\u91ab\u91ca\u91cb\u9488\u91dd\u9500\u92b7\u94a2\u92fc\u955c\u93e1\u95e8\u9580\u95ed\u9589\u95f2\u9592\u9605\u95b1\u9614\u95ca\u9635\u9663\u9634\u9670\u9648\u9673\u9646\u9678\u9645\u969b\u968f\u96a8\u9669\u96aa\u9690\u96b1\u867d\u96d6\u53cc\u96d9\u6742\u96dc\u79bb\u96e2\u96be\u96e3\u7535\u96fb\u9759\u975c\u54cd\u97ff\u9879\u9805\u987a\u9806\u987b\u9808\u9884\u9810\u9886\u9818\u9891\u983b\u9898\u984c\u989d\u984d\u613f\u9858\u7c7b\u985e\u987e\u9867\u98ce\u98a8\u98de\u98db\u996e\u98f2\u996d\u98ef\u517b\u990a\u4f59\u9918\u9986\u9928\u9a6c\u99ac\u9a76\u99db\u9a97\u9a19\u9a71\u9a45\u810f\u9ad2\u9c7c\u9b5a\u9e1f\u9ce5\u9e23\u9cf4\u9ea6\u9ea5\u9ec4\u9ec3\u9f84\u9f61\u62df\u64ec\u53f0\u81fa\u65e7\u820a\u5174\u8208\u5e84\u838a\u5170\u862d\u53f7\u865f\u866b\u87f2\u672f\u8853\u536b\u885b\u8865\u88dc\u5236\u88fd\u590d\u8907\u88ad\u8972\u89c8\u89bd\u89e6\u89f8\u8ba2\u8a02\u8bad\u8a13\u6258\u8a17\u8bc9\u8a34\u8be6\u8a73\u8bda\u8aa0\u8bf1\u8a98\u8bed\u8a9e\u8c01\u8ab0\u8bf8\u8af8\u8c0b\u8b00\u8c28\u8b39\u8bd1\u8b6f\u8d5e\u8b9a\u7ad6\u8c4e\u732b\u8c93\u8d21\u8ca2\u8d29\u8ca9\u8d2f\u8cab\u8d2b\u8ca7\u8d2a\u8caa\u8d38\u8cbf\u8d3a\u8cc0\u8d4b\u8ce6\u8d56\u8cf4\u8d2d\u8cfc\u8d60\u8d08\u8d8b\u8da8\u8df5\u8e10\u8e2a\u8e64\u8dc3\u8e8d\u519b\u8ecd\u8f68\u8ecc\u8f6f\u8edf\u8f74\u8ef8\u8f85\u8f14\u8f86\u8f1b\u8f89\u8f1d\u8f88\u8f29\u8f6e\u8f2a\u8f93\u8f38\u8f6c\u8f49\u8f9e\u8fad\u9012\u905e\u8fc1\u9077\u90bb\u9130\u917f\u91c0\u949d\u920d\u94fa\u92ea\u952e\u9375\u9501\u9396\u949f\u9418\u95ea\u9583\u9601\u95a3\u9610\u95e1\u9633\u967d\u961f\u968a\u9636\u968e\u96b6\u96b8\u4e91\u96f2\u96fe\u9727\u7075\u9748\u9876\u9802\u987f\u9813\u9888\u9838\u9897\u9846\u663e\u986f\u98d8\u98c4\u9976\u9952\u9aa4\u9a5f\u95f9\u9b27\u9c81\u9b6f\u9c9c\u9bae\u76d0\u9e7d\u4e3d\u9e97"
      "\u4e49\u7fa9\u4e60\u7fd2\u4e66\u66f8\u4e70\u8cb7\u4e71\u4e82\u4e89\u722d\u4e8f\u8667\u4e9a\u4e9e\u4ec5\u50c5\u4ece\u5f9e\u4ed1\u4f96\u4ed3\u5009\u4eea\u5100\u4eec\u5011\u4f17\u773e\u4f18\u512a\u4f19\u5925\u4f1a\u6703\u4f1e\u5098\u4f20\u50b3\u4f24\u50b7\u4f26\u502b\u4f2a\u507d\u4f53\u9ad4\u4f63\u50ad\u4fa0\u4fe0\u4fa3\u4fb6\u4fa6\u5075\u4fa7\u5074\u4fa8\u50d1\u4fed\u5109\u503a\u50b5\u503e\u50be\u4ec6\u50d5\u5151\u514c\u515a\u9ee8\u5170\u862d\u5173\u95dc\u5174\u8208\u517b\u990a\u517d\u7378\u5188\u5ca1\u518c\u518a\u51b2\u885d\u51b3\u6c7a\u51b5\u6cc1\u51bb\u51cd\u51c0\u6de8\u51c9\u6dbc\u51cf\u6e1b\u51d1\u6e4a\u51e4\u9cf3\u51ed\u6191\u51fb\u64ca\u51ff\u947f\u5218\u5289\u5219\u5247\u521a\u525b\u521b\u5275\u5220\u522a\u522b\u5225\u522e\u98b3\u5236\u88fd\u5239\u524e\u5242\u5291\u5251\u528d\u5267\u5287\u529d\u52f8\u529e\u8fa6\u52a1\u52d9\u52a8\u52d5\u52b1\u52f5\u52b2\u52c1\u52b3\u52de\u52bf\u52e2\u52cb\u52f3\u5300\u52fb\u534e\u83ef\u534f\u5354\u5355\u55ae\u5356\u8ce3\u5362\u76e7\u536b\u885b\u5382\u5ee0\u5385\u5ef3\u5386\u6b77\u5389\u53b2\u538b\u58d3\u538c\u53ad\u5395\u5ec1\u53a8\u5eda\u53bf\u7e23\u53c2\u53c3\u53cc\u96d9\u53d1\u767c\u53d8\u8b8a\u53d9\u6558\u53e0\u758a\u53f6\u8449\u53f7\u865f\u53f9\u5606\u5413\u5687\u5415\u5442\u5417\u55ce\u5428\u5678\u542c\u807d\u542f\u555f\u5434\u5433\u5450\u5436\u5458\u54e1\u545c\u55da\u548f\u8a60\u54cd\u97ff\u54d1\u555e\u5524\u559a\u5570\u56c9\u55b7\u5674\u56ed\u5712\u56f4\u570d\u56fd\u570b\u56fe\u5716\u5706\u5713\u5723\u8056\u573a\u5834\u574f\u58de\u5757\u584a\u575a\u5805\u575b\u58c7\u575d\u58e9\u575f\u58b3\u5760\u589c\u5784\u58df\u5792\u58d8\u57a6\u58be\u57cb\u57cb\u6267\u57f7\u6269\u64f4\u626b\u6383\u626c\u63da\u6270\u64fe\u629a\u64ab\u629b\u62cb\u62a2\u6436\u62a4\u8b77\u62a5\u5831\u62df\u64ec\u62e2\u650f\u62e3\u63c0\u62e5\u64c1\u62e6\u6514\u62e8\u64a5\u62e9\u64c7\u6302\u639b\u631a\u646f\u6321\u64cb\u6323\u6399\u6324\u64e0\u6325\u63ee\u635e\u6488\u635f\u640d\u6361\u64bf\u6362\u63db\u6363\u6417\u636e\u64da\u63b3\u64c4\u63b7\u64f2\u63fd\u652c\u6400\u6519\u6444\u651d\u6446\u64fa\u6447\u6416\u644a\u6524\u6491\u6490\u64b5\u6506\u64b7\u64f7\u64b8\u64fc\u6512\u6522\u654c\u6575\u6570\u6578\u658b\u9f4b\u65a9\u65ac\u65e0\u7121\u65e7\u820a\u65f6\u6642\u65f7\u66e0\u663c\u665d\u663e\u986f\u6652\u66ec\u6653\u66c9\u6655\u6688\u6682\u66ab\u672f\u8853\u673a\u6a5f\u6740\u6bba\u6742\u96dc\u6743\u6b0a\u6761\u689d\u6765\u4f86\u6768\u694a\u6781\u6975\u6784\u69cb\u67aa\u69cd\u67dc\u6ac3\u6807\u6a19\u6808\u68e7\u680b\u68df\u680f\u6b04\u6811\u6a39\u6837\u6a23\u6863\u6a94\u6865\u6a4b\u68a6\u5922\u68c0\u6aa2\u697c\u6a13\u6984\u6b16\u6a2a\u6a6b\u6b22\u6b61\u6b27\u6b50\u6b7c\u6bb2\u6b8b\u6b98\u6bc1\u6bc0\u6bd5\u7562\u6bd9\u6583\u6c14\u6c23\u6c47\u532f\u6c49\u6f22\u6c61\u6c59\u6c64\u6e6f\u6c9f\u6e9d\u6ca1\u6c92\u6caa\u6eec\u6ca7\u6ec4\u6cea\u6dda\u6cfc\u6f51\u6cfd\u6fa4\u6d01\u6f54\u6d12\u7051\u6d45\u6dfa\u6d47\u6f86\u6d4a\u6fc1\u6d4b\u6e2c\u6d4e\u6fdf\u6d4f\u700f\u6d53\u6fc3\u6d82\u5857\u6d9b\u6fe4\u6d9d\u6f87\u6da1\u6e26\u6da6\u6f64\u6da8\u6f32\u6e0a\u6df5\u6e10\u6f38\u6e14\u6f01\u6e29\u6eab\u6e7e\u7063\u6e7f\u6fd5\u6e83\u6f70\u6eda\u6efe\u6ee1\u6eff\u6ee4\u6ffe\u6ee5\u6feb\u706d\u6ec5\u706f\u71c8\u7075\u9748\u707e\u707d\u7089\u7210\u70b9\u9ede\u70bc\u7149\u70c2\u721b\u70db\u71ed\u70df\u7159\u70e6\u7169\u70e7\u71d2\u70ed\u71b1\u7115\u7165\u7231\u611b\u7237\u723a\u7275\u727d\u72b6\u72c0\u72b9\u7336\u72ed\u72f9\u72ec\u7368\u72ee\u7345\u730e\u7375\u732e\u737b\u73af\u74b0\u73b0\u73fe\u7410\u7463\u753b\u756b\u7545\u66a2\u7597\u7642\u75ae\u7621\u75af\u760b\u76d6\u84cb\u76d8\u76e4\u7792\u779e\u77eb\u77ef\u7840\u790e\u7855\u78a9\u786e\u78ba\u7840\u790e\u788d\u7919\u793c\u79ae\u7978\u798d\u79bb\u96e2\u79cd\u7a2e\u79ef\u7a4d\u79f0\u7a31\u7a33\u7a69\u7a83\u7aca\u7a8d\u7ac5\u7ade\u7af6\u7b14\u7b46\u7b3c\u7c60\u7b51\u7bc9\u7b7e\u7c3d\u7b80\u7c21\u7cae\u7ce7\u7d27\u7dca\u7ea0\u7cfe\u7ea2\u7d05\u7ea6\u7d04\u7ea7\u7d1a\u7eaa\u7d00\u7eaf\u7d14\u7eb2\u7db1\u7eb3\u7d0d\u7eb5\u7e31\u7eb7\u7d1b\u7eb8\u7d19\u7eb9\u7d0b\u7ebf\u7dda\u7ec3\u7df4\u7ec4\u7d44\u7ec6\u7d30\u7ec7\u7e54\u7ec8\u7d42\u7ecf\u7d93\u7ed1\u7d81\u7ed3\u7d50\u7ed5\u7e5e\u7ed8\u7e6a\u7ed9\u7d66\u7edc\u7d61\u7edd\u7d55\u7edf\u7d71\u7ee7\u7e7c\u7ee9\u7e3e\u7eed\u7e8c\u7ef4\u7dad\u7efc\u7d9c\u7eff\u7da0\u7f13\u7de9\u7f16\u7de8\u7f18\u7de3\u7f29\u7e2e\u7f3a\u7f3a\u7f51\u7db2\u7f57\u7f85\u7f5a\u7f70\u7f62\u7f77\u804c\u8077\u8054\u806f\u806a\u8070\u8083\u8085\u80a0\u8178\u80a4\u819a\u80bf\u816b\u80c0\u8139\u80c1\u8105\u80c6\u81bd\u80dc\u52dd\u80f6\u81a0\u8109\u8108\u8111\u8166\u811a\u8173\u8131\u812b\u817e\u9a30\u8230\u8266\u8231\u8259\u827a\u85dd\u8282\u7bc0\u82a6\u8606\u82cf\u8607\u8303\u7bc4\u8350\u85a6\u8363\u69ae\u836f\u85e5\u83b7\u7372\u8425\u71df\u841d\u863f\u84dd\u85cd\u8651\u616e\u867d\u96d6\u8680\u8755\u86ee\u883b\u8865\u88dc\u886c\u896f\u889c\u896a\u88ad\u8972\u88c5\u88dd\u89c8\u89bd\u89c2\u89c0\u89c4\u898f\u89c9\u89ba\u8a89\u8b7d\u8ba1\u8a08\u8ba2\u8a02\u8ba4\u8a8d\u8ba8\u8a0e\u8ba9\u8b93\u8bad\u8a13\u8bae\u8b70\u8baf\u8a0a\u8bb0\u8a18\u8bb2\u8b1b\u8bb3\u8af1\u8bb8\u8a31\u8bba\u8ad6\u8bbe\u8a2d\u8bbf\u8a2a\u8bc1\u8b49\u8bc4\u8a55\u8bc6\u8b58\u8bc8\u8a50\u8bca\u8a3a\u8bcd\u8a5e\u8bd1\u8b6f\u8bd5\u8a66\u8bd7\u8a69\u8bda\u8aa0\u8bdd\u8a71\u8be2\u8a62\u8be5\u8a72\u8be6\u8a73\u8bef\u8aa4\u8bf4\u8aaa\u8bf7\u8acb\u8bf8\u8af8\u8bfb\u8b80\u8bfe\u8ab2\u8c01\u8ab0\u8c03\u8abf\u8c05\u8ad2\u8c08\u8ac7\u8c0a\u8abc\u8c0b\u8b00\u8c0e\u8b0a\u8c1c\u8b0e\u8c22\u8b1d\u8c23\u8b20\u8c26\u8b19\u8c28\u8b39\u8c31\u8b5c\u8d1d\u8c9d\u8d1e\u8c9e\u8d1f\u8ca0\u8d21\u8ca2\u8d22\u8ca1\u8d23\u8cac\u8d24\u8ce2\u8d25\u6557\u8d26\u8cec\u8d27\u8ca8\u8d28\u8cea\u8d29\u8ca9\u8d2a\u8caa\u8d2b\u8ca7\u8d2d\u8cfc\u8d2f\u8cab\u8d31\u8ce4\u8d34\u8cbc\u8d35\u8cb4\u8d37\u8cb8\u8d38\u8cbf\u8d39\u8cbb\u8d3a\u8cc0\u8d3c\u8cca\u8d44\u8cc7\u8d4b\u8ce6\u8d4c\u8ced\u8d4f\u8cde\u8d50\u8cdc\u8d54\u8ce0\u8d56\u8cf4\u8d5a\u8cfa\u8d5b\u8cfd\u8d5e\u8d0a\u8d60\u8d08\u8d62\u8d0f\u8d75\u8d99\u8d8b\u8da8\u8dc3\u8e8d\u8e2a\u8e64\u8f66\u8eca\u8f67\u8ecb\u8f68\u8ecc\u8f69\u8ed2\u8f6c\u8f49\u8f6e\u8f2a\u8f6f\u8edf\u8f70\u8f5f\u8f7b\u8f15\u8f7d\u8f09\u8f83\u8f03\u8f85\u8f14\u8f86\u8f1b\u8f88\u8f29\u8f89\u8f1d\u8f91\u8f2f\u8f93\u8f38\u8f96\u8f44\u8fa9\u8faf\u8fab\u8fae\u8fb9\u908a\u8fbd\u907c\u8fbe\u9054\u8fc1\u9077\u8fc8\u9081\u8fc7\u904e\u8fd0\u904b\u8fd8\u9084\u8fd9\u9019\u8fdb\u9032\u8fdc\u9060\u8fdd\u9055\u8fde\u9023\u8fdf\u9072\u9009\u9078\u900a\u905c\u9012\u905e\u903b\u908f\u9057\u907a\u90ae\u90f5\u90bb\u9130\u90d1\u912d\u915d\u919e\u9171\u91ac\u91ca\u91cb\u9274\u9451\u9488\u91dd\u9493\u91e3\u949e\u9214\u949f\u9418\u94a2\u92fc\u94a5\u9470\u94a9\u9264\u94b1\u9322\u94bb\u947d\u94c1\u9435\u94c3\u9234\u94c5\u925b\u94dc\u9285\u94ed\u9298\u94f6\u9280\u94fa\u92ea\u94fe\u93c8\u9500\u92b7\u9501\u9396\u9505\u934b\u950b\u92d2\u9519\u932f\u9521\u932b\u9526\u9326\u952e\u9375\u953b\u935b\u9547\u93ae\u955c\u93e1\u957f\u9577\u95e8\u9580\u95ea\u9583\u95ed\u9589\u95ee\u554f\u95ef\u95d6\u95f2\u9592\u95f4\u9593\u95f7\u60b6\u95f8\u9598\u95f9\u9b27\u95fb\u805e\u9605\u95b1\u9610\u95e1\u961f\u968a\u9633\u967d\u9634\u9670\u9635\u9663\u9636\u968e\u9645\u969b\u9646\u9678\u9648\u9673\u9669\u96aa\u968f\u96a8\u9690\u96b1\u96be\u96e3\u96fe\u9727\u987b\u9808\u9876\u9802\u9879\u9805\u987a\u9806\u987d\u9811\u987e\u9867\u987f\u9813\u9881\u9812\u9884\u9810\u9886\u9818\u9891\u983b\u9897\u9846\u9898\u984c\u989c\u984f\u989d\u984d\u98ce\u98a8\u98d8\u98c4\u98de\u98db\u9965\u9951\u996d\u98ef\u996e\u98f2\u9970\u98fe\u9971\u98fd\u9972\u98fc\u997c\u9905\u9986\u9928\u9a6c\u99ac\u9a71\u9a45\u9a73\u99c1\u9a7b\u99d0\u9a7e\u99d5\u9a8c\u9a57\u9a82\u7f75\u9a84\u9a55\u9a97\u9a19\u9e21\u96de\u9e2d\u9d28\u9e3f\u9d3b\u9ec4\u9ec3\u9f50\u9f4a\u9f99\u9f8d\u9f9f\u9f9c")
T2S = {}
for _i in range(0, len(_T) - 1, 2):
    T2S[_T[_i + 1]] = _T[_i]
def cjk(s): return "".join(T2S.get(c, c) for c in s if "\u4e00" <= c <= "\u9fff")
def has_latin(s): return bool(re.search(r"[A-Za-z]{2,}", s))


def variants(k):
    out = {k}
    for a, b in [("our", "or"), ("or", "our"), ("ise", "ize"), ("ize", "ise"), ("yse", "yze"), ("yze", "yse"), ("isation", "ization"), ("ization", "isation"),
                 ("tre", "ter"), ("ter", "tre"), ("ence", "ense"), ("gement", "gment"), ("gment", "gement"), ("ll", "l"), ("ogue", "og")]:
        if a in k:
            out.add(k.replace(a, b))
    if k.startswith("e"): out.add("a" + k)
    if k.startswith("ae"): out.add(k[1:])
    if k.endswith("s") and len(k) > 4: out.add(k[:-1])
    return out


def phon(k):
    s = re.sub(r"c(?=[eiy])", "s", k)          # soft c: bruce ~ bruise
    for a, b in [("ph", "f"), ("ck", "k"), ("qu", "kw"), ("q", "k"), ("c", "k"), ("z", "s"), ("x", "ks"), ("v", "f"), ("dg", "j"), ("tion", "shn"), ("sion", "shn"), ("wh", "w")]:
        s = s.replace(a, b)
    s = s[:1] + re.sub(r"[aeiouy]", "", s[1:])
    return re.sub(r"(.)\1+", r"\1", s)


def sim(a, b):
    if not a or not b:
        return 0.0
    r1 = difflib.SequenceMatcher(None, a, b).ratio()
    r2 = difflib.SequenceMatcher(None, phon(a), phon(b)).ratio()
    return max(r1, 0.92 * r2)


def overlap(spoken, gloss):
    a, b = set(cjk(spoken)), set(cjk(gloss))
    if not a or not b:
        return 0.0
    return len(a & b) / len(a)


class WordList:
    def __init__(self, path):
        self.word, self.gloss = {}, {}
        for line in open(path, encoding="utf-8"):
            if line.startswith("#") or not line.strip():
                continue
            parts = line.rstrip("\n").split("\t")
            w = parts[0]; k = key(w)
            if k and k not in self.word:
                self.word[k] = w; self.gloss[k] = parts[-1]
        self.keys = sorted(self.word)

    def exact(self, k):
        for v in variants(k):
            if v in self.word:
                return v
        return None

    def between(self, lo, hi, limit=400):
        i = bisect.bisect_right(self.keys, lo) if lo else 0
        j = bisect.bisect_left(self.keys, hi) if hi else len(self.keys)
        return self.keys[i:j][:limit]


# ----------------------------------------------------------------------------- recognition
class Recognizer:
    """faster-whisper wrapper. packed(): many short clips in one 30 s window, words mapped back by time."""
    def __init__(self):
        from faster_whisper import WhisperModel
        self.m = WhisperModel("small", device="cpu", compute_type="int8", cpu_threads=os.cpu_count() or 4)

    def packed(self, x, spans, language, prompt, gap=1.5, win=26.0, max_n=12, beam=1):
        res = [[] for _ in spans]
        i = 0
        while i < len(spans):
            parts = [np.zeros(int(0.5 * SR), np.float32)]; pos = []; t = 0.5; j = i
            while j < len(spans) and (j == i or (t + spans[j][1] - spans[j][0] + gap <= win and j - i < max_n)):
                c = x[int(spans[j][0] * SR): int(spans[j][1] * SR)]
                pos.append((t, t + len(c) / SR)); parts += [c, np.zeros(int(gap * SR), np.float32)]
                t += len(c) / SR + gap; j += 1
            segs, _ = self.m.transcribe(np.concatenate(parts), language=language, beam_size=beam, word_timestamps=True,
                                        condition_on_previous_text=False, initial_prompt=prompt, vad_filter=False)
            for s in segs:
                for w in s.words:
                    mid = (w.start + w.end) / 2
                    best, bd = None, 9.0
                    for q, (ps, pe) in enumerate(pos):
                        d = 0 if ps - 0.25 <= mid <= pe + 0.25 else min(abs(mid - ps), abs(mid - pe))
                        if d < bd: best, bd = q, d
                    if best is not None and bd <= 0.5:
                        o = spans[i + best][0] - pos[best][0]
                        res[i + best].append((w.word, round(w.start + o, 2), round(w.end + o, 2), round(w.probability, 2)))
            i = j
        return res

    def single(self, x, span, language=None, prompt=None, timestamps=True):
        c = np.concatenate([x[int(span[0] * SR): int(span[1] * SR)], np.zeros(8000, np.float32)])
        segs, info = self.m.transcribe(c, language=language, beam_size=5, word_timestamps=timestamps,
                                       condition_on_previous_text=False, initial_prompt=prompt, vad_filter=False)
        if not timestamps:
            return info.language, round(info.language_probability, 2), "".join(s.text for s in segs).strip(), []
        ws = [(w.word, round(span[0] + w.start, 2), round(span[0] + w.end, 2), round(w.probability, 2)) for s in segs for w in s.words]
        return info.language, round(info.language_probability, 2), "".join(w[0] for w in ws).strip(), ws


def cached(path, fresh, fn):
    if not fresh and os.path.exists(path):
        return json.load(open(path, encoding="utf-8"))
    v = fn()
    json.dump(v, open(path, "w", encoding="utf-8"), ensure_ascii=False)
    return v


# ----------------------------------------------------------------------------- the pipeline
def build(n, args, wl, rec_holder, again_ok=False):
    t0 = time.time()
    src = os.path.join(args.src, f"Lesson_{n:02d}.mp3")
    kind = sniff(src)
    work = os.path.join(WORK, f"L{n:02d}"); os.makedirs(work, exist_ok=True)
    srchash = hashlib.sha1(open(src, "rb").read()).hexdigest()[:12]
    stamp = os.path.join(work, "source.txt")
    fresh = args.fresh or not os.path.exists(stamp) or open(stamp).read().strip() != srchash
    open(stamp, "w").write(srchash)
    log = []
    def say(*a):
        print(f"[L{n:02d} {time.time() - t0:5.0f}s]", *a, flush=True)

    say(f"source {os.path.basename(src)} container={kind}")
    x = load_audio(src, SR)
    segs = segment(x)

    def rec():
        if rec_holder[0] is None:
            say("loading recognizer"); rec_holder[0] = Recognizer()
        return rec_holder[0]

    # 1) Chinese-mode recognition of the whole recording (English words mostly come out in Latin letters),
    #    words mapped onto the silence segments
    def whole_zh():
        out, _ = rec().m.transcribe(x, language="zh", beam_size=1, word_timestamps=True, condition_on_previous_text=False,
                                    initial_prompt=ZH_PROMPT, vad_filter=False)
        return [(w.word, round(w.start, 2), round(w.end, 2), round(w.probability, 2)) for s in out for w in s.words]
    zw = cached(os.path.join(work, "zh_whole.json"), fresh, whole_zh)
    cpath = os.path.join(work, "cuts.json")
    extra_cuts = json.load(open(cpath, encoding="utf-8")) if os.path.exists(cpath) else []
    fixes = load_fixes().get(str(n), [])          # corrections found by listening (tools/fixes.json)
    segs = split_inner_english(x, segs, zw, extra_cuts + [f["at"] for f in fixes])
    say(f"{len(x) / SR:.0f}s audio, {len(segs)} segments")

    # caches keyed by segment number (en_heads.json, probe.json) follow their segment when the segmentation changes
    spath = os.path.join(work, "segs.json")
    rpath = os.path.join(work, "result.json")
    old_segs = None
    if not fresh:
        if os.path.exists(spath):
            old_segs = json.load(open(spath, encoding="utf-8"))
        elif os.path.exists(rpath):
            old_segs = json.load(open(rpath, encoding="utf-8"))["segs"]
    new_at = {(round(a, 2), round(b, 2)): j for j, (a, b) in enumerate(segs)}
    epath, ppath = os.path.join(work, "en_heads.json"), os.path.join(work, "probe.json")
    by_seg = {}
    for path in (epath, ppath):
        out = {}
        if old_segs is not None and os.path.exists(path):
            for i, v in json.load(open(path, encoding="utf-8")).items():
                if int(i) < len(old_segs):
                    j = new_at.get(tuple(round(t, 2) for t in old_segs[int(i)]))
                    if j is not None:
                        out[str(j)] = v
        by_seg[path] = out
        json.dump(out, open(path, "w", encoding="utf-8"), ensure_ascii=False)
    json.dump(segs, open(spath, "w", encoding="utf-8"))     # written last: the caches above now match it

    zh = [[] for _ in segs]
    starts = [s for s, _ in segs]
    for w in zw:
        mid = (w[1] + w[2]) / 2
        j = bisect.bisect_right(starts, mid + 0.3) - 1
        if j >= 0 and segs[j][0] - 0.3 <= mid <= segs[j][1] + 0.3:
            zh[j].append(list(w))
    # a word split across a segment boundary by the timestamps ("…批准。App" + "rove贊"): move the fragment forward,
    # because English always starts a segment
    for i in range(len(segs) - 1):
        if zh[i] and zh[i + 1] and re.search(r"[A-Za-z]$", zh[i][-1][0]) and re.match(r"\s*[A-Za-z]", zh[i + 1][0][0]):
            w = zh[i].pop()
            m = re.search(r"[A-Za-z]+$", w[0])
            if w[0][:m.start()].strip():
                zh[i].append([w[0][:m.start()], w[1], w[2], w[3]])
            nx = zh[i + 1][0]
            zh[i + 1][0] = [" " + m.group(0) + nx[0].lstrip(), w[1], nx[2], nx[3]]
    zh_text = ["".join(w[0] for w in ws).strip() for ws in zh]
    say("chinese pass done")

    # skip the book title and the "Word List N" announcement
    first = 0
    for i in range(min(len(segs), 12)):
        if segs[i][0] < 90 and re.search(r"word\s*l(ist|ess)", zh_text[i], re.I):
            first = i + 1
            break
    else:
        if zh_text and re.search(r"(word|list|lesson|\d)", zh_text[0], re.I) and segs[0][1] - segs[0][0] < 3:
            first = 1

    # 2) English recognition of the start of every segment, many segments per window
    def latin_end(i):
        ends = [w[2] for w in zh[i] if has_latin(w[0])]
        return max(ends) if ends else None
    heads = {}
    for i in range(first, len(segs)):
        a, b = english_span(x, segs[i], latin_end(i))
        heads[i] = (a, min(b, a + 2.0))
    hl = list(heads)
    en = by_seg[epath]
    todo = [i for i in hl if str(i) not in en]
    if todo:
        en.update({str(i): r for i, r in zip(todo, rec().packed(x, [heads[i] for i in todo], "en", EN_PROMPT, gap=1.6, max_n=6, beam=5))})
        json.dump(en, open(epath, "w", encoding="utf-8"), ensure_ascii=False)
    en = {k: v for k, v in en.items() if int(k) in heads}
    en_text = {int(i): "".join(w[0] for w in v).strip() for i, v in en.items()}
    say(f"english pass done ({len(hl)} segments)")

    def gloss_of(k):
        return wl.gloss.get(k, "")

    def after_text(i, n=2):
        # the segment's own Chinese (English and gloss are sometimes read without a pause) and the next ones
        return "".join(zh_text[j] for j in range(i, min(len(segs), i + 1 + n)))

    def evidence(i):
        t = zh_text[i]; d = segs[i][1] - segs[i][0]
        if has_latin(t): return 1.0, "latin"
        if len(cjk(t)) <= 1: return 0.5, "empty"
        if len(cjk(t)) <= 2 and d <= 1.6: return 0.15, "weak"      # timestamps often pull in the next Chinese syllable
        return -0.3, "chinese"

    def clean_en(i):
        t = en_text.get(i, "")
        return has_latin(t) and not cjk(t)

    def cands_for(text):
        raw = [key(t) for t in LATIN.findall(text)]
        joined = "".join(raw)                       # "f law" -> "flaw" before looking at the pieces
        toks = [t for t in raw if len(t) >= 3]
        out = []
        for t in ([joined] if joined else []) + toks:
            k = wl.exact(t)
            if k and k not in out:
                out.append(k)
        return out

    # 3) score every (segment, word) pair and keep the best alphabetical chain (dynamic programming).
    #    Score = is-it-English evidence + recognition match + how well the following Chinese matches the word's gloss.
    ev, heard, nodes = {}, {}, []
    for i in hl:
        ev[i] = evidence(i)
        zl = " ".join(w[0] for w in zh[i] if has_latin(w[0]))
        heard[i] = (en_text.get(i, "") if ev[i][1] != "chinese" or not zl else zl).strip() or zl
        seen_k = []
        for q, text in ((1.0, en_text.get(i, "")), (0.9, zl)):
            for k in cands_for(text):
                if k in seen_k: continue
                seen_k.append(k)
                dur = segs[i][1] - segs[i][0]
                sc = ev[i][0] + q - 0.85 + 0.6 * overlap(after_text(i), gloss_of(k)) - 0.1 * max(0.0, dur - 1.6)
                if sc > 0:
                    nodes.append((i, k, sc))
    best, prev = [0.0] * len(nodes), [-1] * len(nodes)
    for a, (i, k, sc) in enumerate(nodes):
        best[a] = sc
        for b in range(a):
            j, kb, _ = nodes[b]
            if j >= i or kb > k:
                continue
            if kb == k and not (ev[i][1] in ("latin", "empty") and ev[j][1] in ("latin", "empty") and i - j >= 2
                                and clean_en(i) and clean_en(j)):
                continue    # the same word twice (two parts of speech) only when both segments are clearly English
                            # (not e.g. the Chinese loanword 芭蕾 right after "ballet")
            if best[b] + sc > best[a]:
                best[a], prev[a] = best[b] + sc, b
    chain = {}
    if nodes:
        a = int(np.argmax(best))
        while a >= 0:
            i, k, _ = nodes[a]; chain[i] = k; a = prev[a]
    flags = {}   # seg -> list of notes
    say(f"alphabetical chain: {len(chain)} words")

    def bounds(i):
        lo = max([chain[j] for j in chain if j < i], default="")
        hi = min([chain[j] for j in chain if j > i], default="")
        return lo, hi

    def fuzzy(i, text, extra=(), inclusive=False):
        lo, hi = bounds(i)
        if inclusive:      # the neighbour may itself sit on the wrong segment; let the later checks sort it out
            extra = list(extra) + [b for b in (lo, hi) if b]
        if lo and hi:
            pool = wl.between(lo, hi)
        elif lo:
            pool = wl.between(lo, "", limit=120)          # lesson end: stay close to the last word
        elif hi:
            pool = wl.between("", hi, limit=100000)[-120:]
        else:
            pool = []
        pool = list(dict.fromkeys(list(pool) + [e for e in extra if (not lo or e >= lo) and (not hi or e <= hi)]))
        toks = [key(t) for t in LATIN.findall(text) if len(key(t)) >= 2]
        trials = (["".join(toks)] if len(toks) > 1 else []) + toks
        for t in trials:
            # a real English word that fits the order is taken as heard ("enclosure" is not in the CET list)
            if len(t) >= 4 and (not lo or t >= lo) and (not hi or t <= hi) and t not in wl.word:
                d = cambridge.lookup(t, offline=args.offline_dict)
                # the page must be this word's own entry: "curbed" redirects to "curb", "pros" to "pro"
                page = key(urllib.parse.urlsplit(d.get("url", "")).path.rsplit("/", 1)[-1])
                if d.get("found") and key(d.get("query", t)) == t and page == t and not d.get("see"):
                    return t, 1.0, lo, hi
        g = after_text(i)
        bestk, bests, rank = None, 0.0, -1.0
        for t in trials:
            for k in pool:
                s = sim(t, k)
                r = s + 0.25 * overlap(g, gloss_of(k))        # break near-ties with the Chinese gloss
                if r > rank: bestk, bests, rank = k, s, r
        return bestk, bests, lo, hi

    # 4) segments left out of the chain: near-homophones of words in the CET list (or real words not in it)
    for i in hl:
        if i in chain:
            continue
        kind_ = ev[i][1]
        text = heard[i] + " " + " ".join(w[0] for w in zh[i] if has_latin(w[0]))
        lo, hi = bounds(i)
        ex = [c for c in cands_for(text) if (not lo or c >= lo) and (not hi or c <= hi)]
        if ex:
            # a real word that fits the order but was not chosen: the second reading of a neighbour,
            # a word the Chinese pass missed, or a translated gloss. Never swap it for a different look-alike word.
            k = ex[0]
            twins = [j for j in chain if chain[j] == k]
            if k in (lo, hi):
                if kind_ in ("latin", "empty") and clean_en(i) and twins and all(abs(j - i) >= 2 for j in twins):
                    chain[i] = k
            elif clean_en(i) and heads[i][1] < segs[i][1] - 0.05 and key(en_text[i]) in variants(k) | {k}:
                # the English part is acoustically separate from the Chinese that follows it
                chain[i] = k
                flags.setdefault(i, []).append("中文识别没有认出英文，按英文识别收录")
            continue
        # fragment of the neighbour word read a second time ("iffuse" after "diffuse")
        toks = [key(t) for t in LATIN.findall(text) if len(key(t)) >= 4]
        twin = lo if lo and any(sim(t, lo) >= 0.85 for t in toks) else None   # a second reading follows the first
        if twin and kind_ == "latin":
            twins = [j for j in chain if chain[j] == twin]
            if all(abs(j - i) >= 2 for j in twins):
                chain[i] = twin
                flags.setdefault(i, []).append(f"第二次朗读：听成 {' '.join(LATIN.findall(text))!r}")
            continue
        k, s, lo, hi = fuzzy(i, text)
        if not k:
            continue
        gb = overlap(after_text(i), gloss_of(k))
        prev_seg = max([j for j in chain if j < i], default=None)
        if prev_seg is not None and chain[prev_seg] == k and kind_ != "latin":
            continue                                  # a translated gloss of the previous word
        ok = ((kind_ == "latin" and s >= 0.55) or (kind_ == "empty" and (s >= 0.72 or (s >= 0.6 and gb >= 0.4)))
              or (kind_ == "weak" and (s >= 0.8 or (s >= 0.65 and gb >= 0.4))) or (kind_ == "chinese" and s >= 0.85 and gb >= 0.5))
        if ok:
            chain[i] = k
            said = " ".join(LATIN.findall(text)) or heard[i]
            if key(said) != k:
                flags.setdefault(i, []).append(f"近音词纠正：听成 {said!r} → {wl.word.get(k, k)}（相似度 {s:.2f}）")
        elif kind_ == "latin":
            raw = key(heard[i])
            if len(raw) >= 4 and (not lo or raw >= lo) and (not hi or raw <= hi) and has_latin(en_text.get(i, "")):
                chain[i] = raw
                flags.setdefault(i, []).append(f"不在词表：按识别结果 {heard[i]!r} 收录")
            else:
                log.append(f"剔除：段 {i} @{segs[i][0]:.1f}s 识别为 {heard[i]!r}，不符合字母序")
    say(f"after near-homophone recovery: {len(chain)} words")

    # 5) gaps whose Chinese the previous word's gloss does not explain: check a few segments one by one
    spans = {}
    order = sorted(chain)
    probe = []
    for a_idx in range(-1, len(order)):
        a = order[a_idx] if a_idx >= 0 else first - 1
        b = order[a_idx + 1] if a_idx + 1 < len(order) else len(segs)
        run = [r for r in range(a + 1, b) if r not in chain]
        if not run:
            continue
        ka = chain.get(a, ""); kb = chain.get(b, "")
        between = wl.between(ka, kb, limit=80)
        for r in run:
            txt = zh_text[r]
            own = overlap(txt, gloss_of(ka)) if ka else 0
            nxt = txt + (zh_text[r + 1] if r + 1 < len(segs) else "")
            hit = max(((overlap(nxt, gloss_of(v)), v) for v in between), default=(0, None))
            if hit[1] and hit[0] >= 0.5 and hit[0] > own + 0.25:
                tgt = r - 1 if (r - 1 in run and segs[r - 1][1] - segs[r - 1][0] <= 2.2) else r
                probe.append((0, tgt, hit[1]))
            elif ev.get(r, (0, ""))[1] in ("empty", "weak") and segs[r][1] - segs[r][0] <= 1.7:
                probe.append((1, r, None))
            elif (ka and len(cjk(txt)) >= 3 and own < 0.25 and segs[r][1] - segs[r][0] >= 1.0
                  and (r - 1 not in run or overlap(zh_text[r - 1], gloss_of(ka)) >= 0.25)):
                # Chinese that does not belong to the previous word, right after Chinese that does:
                # an English word may be read into the start of this segment without a pause
                probe.append((2, r, None))
    seen = set()
    rank_ = {0: 0, 2: 1, 1: 2}       # gloss hits first, then unexplained Chinese, then short blank segments
    probe = sorted((p for p in probe if not (p[1] in seen or seen.add(p[1]))), key=lambda p: (rank_[p[0]], p[1]))[:60]
    pr = by_seg[ppath]
    for _, i, _ in probe:
        if str(i) not in pr:
            pr[str(i)] = rec().single(x, english_span(x, segs[i]), None)
    json.dump(pr, open(ppath, "w", encoding="utf-8"), ensure_ascii=False)
    for _, i, hint in probe:
        lang, p, text, ws = pr[str(i)]
        if lang != "en" and not has_latin(text):
            continue
        k, s, lo, hi = fuzzy(i, text, extra=[hint] if hint else [], inclusive=True)
        if k and (s >= 0.6 or (hint == k and s >= 0.45)):
            chain[i] = k
            flags.setdefault(i, []).append(f"由中文释义找回：单独识别为 {text!r}" + (f"，按释义推断 {wl.word.get(k, k)}" if hint == k and key(text) != k else ""))
            latin = [w for w in ws if has_latin(w[0])]
            if latin and latin[0][1] > segs[i][0] + 0.5:      # English at the end of a merged segment
                st = max([pe for ps, pe in pauses(x, *segs[i]) if pe <= latin[0][1] + 0.05], default=latin[0][1] - 0.05)
                spans[i] = (st, segs[i][1])
    say(f"probe done ({len(probe)} segments checked), chain: {len(chain)} words")

    order = sorted(chain)
    for i in order:
        if i not in spans:
            spans[i] = english_span(x, segs[i], latin_end(i))
        d = spans[i][1] - spans[i][0]
        if d > 2.0:
            flags.setdefault(i, []).append(f"片段偏长 {d:.2f}s，可能混入中文")
        if d < 0.35:
            flags.setdefault(i, []).append(f"片段过短 {d:.2f}s")
        if spans[i][1] < segs[i][1] - 0.05:
            flags.setdefault(i, []).append("英文和中文连在一起，已按停顿切开")

    # 6) English re-check of every final clip, one clip at a time (in packed windows a word can drift into the
    #    neighbouring clip, so a word may have landed on the Chinese segment next to the real one)
    vpath = os.path.join(work, "verify.json")
    vc = {} if fresh or not os.path.exists(vpath) else json.load(open(vpath, encoding="utf-8"))

    def hear(span):
        k_ = f"{span[0]:.2f}-{span[1]:.2f}"
        if k_ not in vc:
            vc[k_] = rec().single(x, (max(0, span[0] - PRE), span[1] + POST), "en", EN_PROMPT, timestamps=False)[2]
        return vc[k_]

    def same(text, want):
        g = key(text)
        return bool(g) and (g == want or wl.exact(g) == want or want in variants(g) or sim(g, want) >= 0.85)

    # Words the one-by-one check confirms are anchors; the order between anchors decides what the others may be.
    heardv = {i: hear(spans[i]) for i in order}
    confirmed = {i for i in order if same(heardv[i], chain[i])}
    # chosen by the first passes AND heard exactly so one by one: two independent results agree (used in 6c)
    agreed = {i: chain[i] for i in order if key(heardv[i]) == chain[i]}

    def anchor_bounds(i):
        lo = max([chain[j] for j in confirmed if j < i and j in chain], default="")
        hi = min([chain[j] for j in confirmed if j > i and j in chain], default="")
        return lo, hi

    for i in [i for i in order if i not in confirmed]:
        want = chain[i]
        text = heardv[i]
        moved = False
        for nb in (i - 1, i + 1, i - 2, i + 2):
            if nb < first or nb >= len(segs) or nb in chain:
                continue
            if abs(nb - i) == 2 and not (has_latin(zh_text[nb]) or ev.get(nb, (0, ""))[1] in ("empty", "weak")):
                continue
            sp = english_span(x, segs[nb], latin_end(nb))
            if same(hear(sp), want):
                del chain[i]; chain[nb] = want; spans[nb] = sp
                flags[nb] = [f for f in flags.pop(i, []) if "切开" not in f] + [f"单词实际在相邻片段，已改用（原片段听成 {text!r}）"]
                if sp[1] < segs[nb][1] - 0.05:
                    flags[nb].append("英文和中文连在一起，已按停顿切开")
                confirmed.add(nb)
                moved = True
                break
        if moved:
            continue
        if cjk(text) and not has_latin(text):
            # forced-English recognition still hears Chinese: this clip is a gloss, not a word
            del chain[i]; flags.pop(i, None)
            log.append(f"剔除：原音频 {spans[i][0]:.1f}s 的 {wl.word.get(want, want)}，英文复核听到的是中文 {text!r}")
            continue
        g2 = key(text)
        lo, hi = anchor_bounds(i)
        k2 = wl.exact(g2) if g2 else None
        if g2 and not k2:
            # misheard spelling: closest list word between the confirmed neighbours
            if lo and hi: pool = wl.between(lo, hi)
            elif lo: pool = wl.between(lo, "", limit=120)
            elif hi: pool = wl.between("", hi, limit=100000)[-120:]
            else: pool = []
            pool = list(pool) + [b for b in (lo, hi) if b]
            scored = [(sim(g2, k) + 0.25 * overlap(after_text(i), gloss_of(k)), sim(g2, k), k) for k in pool]
            best_ = max(scored, default=None)
            if best_ and best_[1] >= 0.7:
                k2 = best_[2]
        prev_seg = max([j for j in chain if j < i], default=None)
        dup = prev_seg is not None and chain[prev_seg] == k2 and ev.get(i, (0, ""))[1] == "chinese"
        if k2 and k2 != want and (not lo or k2 >= lo) and (not hi or k2 <= hi) and not dup:
            flags.setdefault(i, []).append(f"英文复核后改为 {wl.word.get(k2, k2)}（原为 {wl.word.get(want, want)}，听成 {text!r}）")
            chain[i] = k2
            confirmed.add(i)
        else:
            flags.setdefault(i, []).append(f"英文复核不一致：听成 {text!r}")

    # 6b) words picked from segments the Chinese pass heard as plain Chinese: a translated gloss sounds like a
    #     list word in forced-English mode ("专门知识" -> "expertise"), so ask for the language without forcing it
    for i in sorted(chain):
        if ev.get(i, (0, ""))[1] != "chinese":
            continue
        k_ = f"lang:{spans[i][0]:.2f}-{spans[i][1]:.2f}"
        if k_ not in vc:
            r_ = rec().single(x, spans[i], None, timestamps=False)
            vc[k_] = [r_[0], r_[1], r_[2]]
        lang, lp, t_ = vc[k_]
        if lang == "zh" and lp >= 0.6 and not has_latin(t_):
            log.append(f"剔除：原音频 {spans[i][0]:.1f}s 的 {wl.word.get(chain[i], chain[i])}，这一段是中文 {t_!r}")
            del chain[i]; flags.pop(i, None); confirmed.discard(i)

    # 6c) look-alike words decided by the Chinese that follows ("fowl" vs "foul", "gas" vs "gasp")
    dcache = {}

    def gloss_full(k):
        if k not in dcache:
            d = cambridge.lookup(wl.word.get(k, k), offline=args.offline_dict)
            s_ = cambridge.summarize(d) if d.get("found") else None
            dcache[k] = gloss_of(k) + (s_["zh"] if s_ else "")
        return dcache[k]

    icache = {}

    def ipas(k):
        """The word's dictionary pronunciations (UK and US, stress marks dropped), to tell homophones."""
        if k not in icache:
            d = cambridge.lookup(wl.word.get(k, k), offline=args.offline_dict)
            s_ = cambridge.summarize(d) if d.get("found") else None
            icache[k] = {v.replace("ˈ", "").replace("ˌ", "") for v in (s_["ipa"].values() if s_ else []) if v}
        return icache[k]

    for i in sorted(chain):
        want = chain[i]
        nxt = min([j for j in chain if j > i], default=len(segs))
        spoken_ = "".join(zh_text[j] for j in range(i, nxt))
        if len(cjk(spoken_)) < 3:
            continue
        own = overlap(spoken_, gloss_full(want))
        if own >= 0.35:
            continue
        # Chosen first and heard exactly so one by one ("Disposal", "Distort"): only a homophone may replace it
        # ("fowl" -> "foul": same sound, only the Chinese can tell). A word the one-by-one check alone put there
        # ("concede" heard as "Conceit") is still decided by the Chinese, as before.
        heard_exact = agreed.get(i) == want
        lo, hi = anchor_bounds(i)
        if lo and hi: pool = wl.between(lo, hi)
        elif lo: pool = wl.between(lo, "", limit=120)
        elif hi: pool = wl.between("", hi, limit=100000)[-120:]
        else: pool = []
        hk = key(heardv.get(i, "")) or want
        best_ = None
        # a word already read in a nearby segment is not a replacement ("fabric" is not "fabricate" read twice)
        nearby = {chain[j] for j in chain if j != i and abs(j - i) <= 3}
        for k in list(pool) + [b for b in (lo, hi) if b]:
            if k == want or k in nearby or max(sim(hk, k), sim(want, k)) < 0.6:
                continue
            if heard_exact and not (ipas(k) & ipas(want)):
                continue
            ov = overlap(spoken_, gloss_full(k))
            near = max(sim(hk, k), sim(want, k)) >= 0.75
            strong = ov >= own + 0.3 and ov >= 0.5
            homophone = near and own <= 0.05 and ov >= 0.15        # "fowl" (家禽) vs "foul" (难闻的…)
            if (strong or homophone) and (best_ is None or ov > best_[0]):
                best_ = (ov, k)
        if best_:
            flags.setdefault(i, []).append(f"按中文释义改为 {wl.word.get(best_[1], best_[1])}（原为 {wl.word.get(want, want)}，释义吻合度 {own:.2f} → {best_[0]:.2f}）")
            chain[i] = best_[1]

    # 6d) long Chinese runs the previous word's gloss does not explain (possible missed words): recognise every
    #     segment in them on its own, language not forced. Out of the whole recording's context an English word
    #     the Chinese pass wrote as Chinese often comes out in Latin letters ("BAST" -> vast, "…制止WITNESS").
    gpath = os.path.join(work, "gaps.json")
    gc = {} if fresh or not os.path.exists(gpath) else json.load(open(gpath, encoding="utf-8"))

    def gap_runs():
        order_ = sorted(chain); out = []
        for p, i in enumerate(order_ + [len(segs)]):
            a = order_[p - 1] if p > 0 else first - 1
            run = [r for r in range(max(a + 1, first), i) if r not in chain]
            if not run:
                continue
            ka = chain.get(a, "")
            dur = sum(segs[r][1] - segs[r][0] for r in run)
            ov = overlap("".join(zh_text[r] for r in run), gloss_full(ka)) if ka else 0
            if (dur > 9 and ov < 0.45) or (len(run) >= 8 and ov < 0.35) or (a < first and dur > 2):
                out.append(run)
        return out

    found_, new_cuts = 0, []
    for run in gap_runs():
        for r in run:
            a_, b_ = segs[r]
            k_ = f"{a_:.2f}-{b_:.2f}"
            if k_ not in gc:
                gc[k_] = rec().single(x, (a_, min(b_, a_ + 12)), None)
            lang, lp, text, ws = gc[k_]
            groups, cur_ = [], []
            for w in ws:
                if has_latin(w[0]) and not cjk(w[0]):
                    cur_.append(w)
                elif cur_:
                    groups.append(cur_); cur_ = []
            if cur_:
                groups.append(cur_)
            for g in groups:
                said = " ".join(w[0].strip() for w in g)
                if len(key(said)) < 3:
                    continue
                lo, hi = bounds(r)
                k, s, _, _ = fuzzy(r, said)
                if not k or (lo and k <= lo) or (hi and k >= hi):
                    continue
                after_ = cjk("".join(w[0] for w in ws if w[1] >= g[-1][2] - 0.05)) + (zh_text[r + 1] if r + 1 < len(segs) else "")
                gb = overlap(after_, gloss_full(k))
                if not (s >= 0.8 or (s >= 0.6 and gb >= 0.3)):
                    continue
                # the token(s) that spell the word ("toe toe la chain in toxic": the clip starts at "toxic")
                tj, ts_ = 0, -1.0
                for j in range(len(g)):
                    for m_ in (1, 2, 3):
                        sc_ = sim(key("".join(w[0] for w in g[j:j + m_])), k)
                        if sc_ > ts_ + 0.05:
                            tj, ts_ = j, sc_
                t_on = g[tj][1]
                st = a_
                if t_on > a_ + 0.4:          # the English comes after Chinese (or another word) inside this segment
                    st = max([pe for ps, pe in pauses(x, a_, b_) if pe <= t_on + 0.05], default=t_on - 0.05)
                    if all(abs(c - t_on) > 0.3 for c in extra_cuts):
                        # cut the segment there next time, so what comes before it is checked as a segment of its own
                        extra_cuts.append(round(t_on, 2)); new_cuts.append(round(t_on, 2))
                sp = english_span(x, (st, b_), g[-1][2])
                heard_ = hear(sp)
                if cjk(heard_) and not has_latin(heard_):
                    continue
                if not (same(heard_, k) or sim(key(heard_), k) >= 0.6):
                    continue
                chain[r] = k; spans[r] = sp; heardv[r] = heard_; confirmed.add(r); found_ += 1
                flags.setdefault(r, []).append(f"漏词复查找回：单独识别为 {said!r}，英文复核听成 {heard_!r}")
                if sp[1] < b_ - 0.05:
                    flags[r].append("英文和中文连在一起，已按停顿切开")
                break
    json.dump(gc, open(gpath, "w", encoding="utf-8"), ensure_ascii=False)
    say(f"gap re-check: {found_} words found, chain: {len(chain)} words")
    if new_cuts:
        json.dump(sorted(extra_cuts), open(cpath, "w", encoding="utf-8"))
        if again_ok:
            json.dump(vc, open(vpath, "w", encoding="utf-8"), ensure_ascii=False)
            say(f"new cuts inside segments at {new_cuts}: building this lesson again")
            return "again"
    json.dump(vc, open(vpath, "w", encoding="utf-8"), ensure_ascii=False)

    # 6e) corrections found by listening (tools/fixes.json): the word read at that time, whatever was chosen
    for f in fixes:
        r = min(range(len(segs)), key=lambda j: abs(segs[j][0] - f["at"]))
        if abs(segs[r][0] - f["at"]) > 0.6:
            log.append(f"人工更正未生效：原音频 {f['at']}s 附近没有段落起点（{f['word']}）")
            continue
        k = key(f["word"])
        for j in [j for j in chain if j != r and abs(spans[j][0] - f["at"]) <= 0.6]:
            del chain[j]; flags.pop(j, None)               # the same reading picked on a neighbouring segment
        old = chain.get(r)
        chain[r] = k
        # where the word ends: ask the recognizer (a short pause inside the word must not end the clip)
        a_, b_ = segs[r]
        fk = f"fix:{a_:.2f}-{b_:.2f}"
        if fk not in vc:
            vc[fk] = rec().single(x, (a_, min(b_, a_ + 4.0)), "en", EN_PROMPT)[3]
        hit = [w_ for w_ in vc[fk] if sim(key(w_[0]), k) >= 0.6]
        spans[r] = english_span(x, segs[r], hit[0][2] if hit else None)
        flags[r] = ["人工更正" + (f"（原为 {wl.word.get(old, old)}）" if old and old != k else "")]
    if fixes:
        json.dump(vc, open(vpath, "w", encoding="utf-8"), ensure_ascii=False)
    order = sorted(chain)

    # 7) Chinese gloss re-check against the dictionary
    results, missing = [], []
    occurrences = {}
    for pos_i, i in enumerate(order):
        k = chain[i]
        word = wl.word.get(k, k)
        occ = occurrences.get(k, 0); occurrences[k] = occ + 1
        d = cambridge.lookup(word, offline=args.offline_dict)
        summ = cambridge.summarize(d) if d.get("found") else None
        if summ and occ > 0:   # second reading of the same word (other part of speech): use that entry's IPA
            ents = [e for e in d["entries"] if e["uk"] or e["us"]]
            if len(ents) > occ:
                summ["ipa"] = {"uk": ents[occ]["uk"], "us": ents[occ]["us"] or ents[occ]["uk"]}
        if summ and not re.search(r"[一-鿿]", summ["zh"]) and gloss_of(k):
            # the dictionary has no Chinese for this word: use the CET list's gloss
            summ["zh"] = gloss_of(k)
            flags.setdefault(i, []).append("剑桥词典没有中文释义，已用四六级词表的释义")
        nxt = order[pos_i + 1] if pos_i + 1 < len(order) else len(segs)
        spoken = "".join(zh_text[j] for j in range(i, nxt)) + "".join(w[0] for w in zh[i] if w[1] >= spans[i][1])
        ref = (summ["zh"] if summ else "") + gloss_of(k)
        ov = overlap(spoken, ref)
        if len(cjk(spoken)) >= 2 and ov < 0.2:
            flags.setdefault(i, []).append(f"中文复核对不上：读的是「{cjk(spoken)[:16]}」，词典是「{ref[:24]}」")
        if not summ:
            missing.append(word)
        results.append({"seg": i, "word": word, "src": [round(spans[i][0], 3), round(spans[i][1], 3)], "dict": summ})

    # possible missed words: long Chinese runs that the previous word's gloss does not explain
    gaps = []
    for pos_i, i in enumerate(order + [len(segs)]):
        a = order[pos_i - 1] if pos_i > 0 else first - 1
        run = list(range(a + 1, i)) if a >= first - 1 else []
        run = [r for r in run if r not in chain]
        if not run:
            continue
        ka = chain.get(a, "")
        dur = sum(segs[r][1] - segs[r][0] for r in run)
        txt = "".join(zh_text[r] for r in run)
        ov = overlap(txt, gloss_of(ka) + (results[pos_i - 1]["dict"]["zh"] if pos_i > 0 and results[pos_i - 1]["dict"] else "")) if ka else 0
        if (dur > 9 and ov < 0.45) or (len(run) >= 8 and ov < 0.35) or (a < first and dur > 2):
            t1 = segs[run[0]][0]; t2 = segs[run[-1]][1]
            gaps.append(f"原音频 {t1:.1f}–{t2:.1f}s（{wl.word.get(ka, ka) or '开头'} 之后，{len(run)} 段 {dur:.0f}s，释义吻合度 {ov:.2f}）：「{cjk(txt)[:30]}」")

    # 8) audio + JSON
    xo = load_audio(src, OUT_SR)
    parts, t = [], 0.0
    gap = np.zeros(int(GAP_OUT * OUT_SR), np.float32)
    for r in results:
        a = int(max(0, r["src"][0] - PRE) * OUT_SR); b = int(min(len(xo) / OUT_SR, r["src"][1] + POST) * OUT_SR)
        clip = xo[a:b].copy()
        f = min(len(clip) // 4, int(0.01 * OUT_SR))
        if f > 0:
            clip[:f] *= np.linspace(0, 1, f); clip[-f:] *= np.linspace(1, 0, f)
        r["start"] = round(t, 3); r["end"] = round(t + len(clip) / OUT_SR, 3)
        parts += [clip, gap]; t += len(clip) / OUT_SR + GAP_OUT
    audio = np.concatenate(parts[:-1]) if parts else np.zeros(OUT_SR, np.float32)
    peak = float(np.abs(audio).max()) or 1.0
    audio *= min(1.0, 0.95 / peak)
    mp3 = encode_mp3(audio, OUT_SR, OUT_KBPS)

    os.makedirs(LESSONS, exist_ok=True)
    jpath = os.path.join(LESSONS, f"lesson{n:02d}.json")
    old = json.load(open(jpath, encoding="utf-8")) if os.path.exists(jpath) else None
    ids = assign_ids(n, results, old)
    overrides = load_overrides()
    words = []
    for r, wid in zip(results, ids):
        d = r["dict"] or {"ipa": {"uk": "", "us": ""}, "pos": [], "en": "", "zh": ""}
        o = overrides.get(r["word"].lower(), {})
        words.append({
            "id": wid, "word": r["word"], "start": r["start"], "end": r["end"],
            "ipa": o.get("ipa", d["ipa"]), "pos": o.get("pos", d["pos"]),
            "en": o.get("en", d["en"]), "zh": o.get("zh", d["zh"]),
        })
    retired = sorted(set((old or {}).get("retired", [])) | ({w["id"] for w in (old or {}).get("words", [])} - set(ids)))
    data = {"lesson": n, "title": f"Lesson {n:02d}", "audio": f"lesson{n:02d}.mp3", "duration": round(t - GAP_OUT, 3),
            "words": words, "retired": retired}
    open(os.path.join(LESSONS, f"lesson{n:02d}.mp3"), "wb").write(mp3)
    with open(jpath, "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, ensure_ascii=False, indent=2); f.write("\n")
    json.dump({"segs": segs, "chain": {str(k): v for k, v in chain.items()}, "spans": {str(k): v for k, v in spans.items()},
               "results": results}, open(os.path.join(work, "result.json"), "w", encoding="utf-8"), ensure_ascii=False)
    write_index()

    # 9) report
    print(f"\n===== Lesson {n:02d}: {len(words)} 个词，音频 {t - GAP_OUT:.0f}s，{len(mp3) // 1024} KB，用时 {time.time() - t0:.0f}s =====")
    sus = [(i, f) for i, f in sorted(flags.items()) if i in chain]
    if sus:
        print(f"-- 可疑词 {len(sus)} 个（请抽听）：")
        for i, fs in sus:
            r = next(r for r in results if r["seg"] == i); w = next(w for w in words if w["start"] == r["start"])
            print(f"   {w['id']} {w['word']:<16} 课内 {w['start']:6.1f}s  原音频 {r['src'][0]:6.1f}s  " + "；".join(fs))
    if gaps:
        print(f"-- 可能漏词的位置 {len(gaps)} 处：")
        for g in gaps: print("   " + g)
    if missing:
        print(f"-- 词典查不到 {len(missing)} 个，请在 tools/overrides.json 补全：{', '.join(missing)}")
    for l in log: print("   " + l)
    return data


def assign_ids(n, results, old):
    """Keep ids stable: match by (word, occurrence) against the previous JSON; new words get fresh numbers."""
    prev = {}
    used = set((old or {}).get("retired", []))
    if old:
        cnt = {}
        for w in old["words"]:
            k = w["word"].lower(); c = cnt.get(k, 0); cnt[k] = c + 1
            prev[(k, c)] = w["id"]; used.add(w["id"])
    nums = [int(i.split("-")[1]) for i in used if re.fullmatch(rf"{n:02d}-\d+", i)]
    nxt = max(nums, default=0) + 1
    ids, cnt = [], {}
    for r in results:
        k = r["word"].lower(); c = cnt.get(k, 0); cnt[k] = c + 1
        if (k, c) in prev:
            ids.append(prev[(k, c)])
        else:
            ids.append(f"{n:02d}-{nxt:03d}"); nxt += 1
    return ids


def load_overrides():
    p = os.path.join(HERE, "overrides.json")
    if not os.path.exists(p):
        return {}
    return {k.lower(): v for k, v in json.load(open(p, encoding="utf-8")).items() if not k.startswith("_")}


def load_fixes():
    p = os.path.join(HERE, "fixes.json")
    if not os.path.exists(p):
        return {}
    return {k: v for k, v in json.load(open(p, encoding="utf-8")).items() if not k.startswith("_")}


def write_index():
    lessons = []
    for fn in sorted(os.listdir(LESSONS)):
        m = re.fullmatch(r"lesson(\d+)\.json", fn)
        if not m:
            continue
        jb = open(os.path.join(LESSONS, fn), "rb").read()
        ab = open(os.path.join(LESSONS, f"lesson{m.group(1)}.mp3"), "rb").read()
        d = json.loads(jb)
        lessons.append({"file": f"lesson{m.group(1)}", "title": d["title"], "count": len(d["words"]),
                        "hash": hashlib.sha1(jb + ab).hexdigest()[:10], "bytes": len(jb) + len(ab)})
    with open(os.path.join(LESSONS, "index.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump({"lessons": lessons}, f, ensure_ascii=False, indent=2); f.write("\n")


def parse_lessons(specs):
    out = []
    for s in specs:
        if "-" in s:
            a, b = s.split("-"); out += list(range(int(a), int(b) + 1))
        else:
            out.append(int(s))
    return out


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("lessons", nargs="+")
    ap.add_argument("--src", default=SRC_DEFAULT)
    ap.add_argument("--fresh", action="store_true", help="ignore cached recognition results")
    ap.add_argument("--offline-dict", action="store_true", help="use only the local dictionary cache")
    args = ap.parse_args()
    if sys.platform == "win32":
        # keep Windows from idle-sleeping while this process runs (released automatically when it exits)
        import ctypes
        ctypes.windll.kernel32.SetThreadExecutionState(0x80000000 | 0x00000001)  # ES_CONTINUOUS | ES_SYSTEM_REQUIRED
    wl = WordList(os.path.join(HERE, "cet6.txt"))
    holder = [None]
    failed = []
    for n in parse_lessons(args.lessons):
        try:
            for round_ in range(3):   # again after new cuts inside segments (each round only adds cuts)
                if build(n, args, wl, holder, again_ok=round_ < 2) != "again":
                    break
        except Exception as e:  # keep going with the other lessons, report at the end
            import traceback
            traceback.print_exc()
            failed.append(n)
    import subprocess
    rc = subprocess.call([sys.executable, "-I", os.path.join(HERE, "validate.py")])
    if failed:
        print("这些课生成失败：", ", ".join(f"{n:02d}" for n in failed))
    sys.exit(rc or (1 if failed else 0))
