"""Cambridge English-Chinese (Simplified) dictionary lookup with a local cache.

Only parsed fields are cached (tools/dict_cache/<word>.json), never whole pages.
Requests are rate-limited to one per second. Words the dictionary does not have are
cached as {"found": false} so they are not requested again; fill them in tools/overrides.json.

usage (manual check): python tools/cambridge.py elevate estimate
"""
import json, os, re, sys, time, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "dict_cache")
BASE = "https://dictionary.cambridge.org/dictionary/english-chinese-simplified/"
BASE_EN = "https://dictionary.cambridge.org/dictionary/english/"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) vocab-study/1.0"
_last = [0.0]


def _get(url):
    wait = 1.0 - (time.time() - _last[0])
    if wait > 0:
        time.sleep(wait)
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "en,zh-CN;q=0.8"})
    for attempt in range(3):
        try:
            _last[0] = time.time()
            r = urllib.request.urlopen(req, timeout=30)
            return r.geturl(), r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None, ""
            if attempt == 2:
                raise
        except Exception:
            if attempt == 2:
                raise
        time.sleep(3 * (attempt + 1))
    return None, ""


def _clean_ipa(s):
    return s.replace(".", "").strip()


def _tidy(s):
    s = re.sub(r"\s+", " ", s)
    s = re.sub(r"\s+([,.;:!?)\]])", r"\1", s)
    s = re.sub(r"([(\[])\s+", r"\1", s)
    return s.strip(" :")


XREF = re.compile(r"^(?:mainly )?(?:US|UK|American|British) spelling of ([A-Za-z-]+)|^(?:another word for|short form of) ([A-Za-z-]+)", re.I)


def parse(html):
    from bs4 import BeautifulSoup
    soup = BeautifulSoup(html, "html.parser")
    entries = []
    for e in soup.select(".pr.entry-body__el, .pv-block"):
        hw = e.select_one(".headword")
        if "pv-block" in (e.get("class") or []):
            # phrasal-verb page ("devote sth to sth"): IPA sits in the header, keep the base part of speech
            pos = [p.get_text(strip=True) for p in e.select(".pos") if p.get_text(strip=True) != "phrasal verb"][:1] or ["verb"]
            uk = e.select_one(".uk .ipa"); us = e.select_one(".us .ipa")
        else:
            pos = [p.get_text(strip=True) for p in e.select(".pos-header .pos")]
            uk = e.select_one(".pos-header .uk .ipa")
            us = e.select_one(".pos-header .us .ipa")
        senses = []
        for d in e.select(".def-block"):
            df = d.select_one(".def")
            tr = d.select_one(".def-body > .trans")
            en = _tidy(df.get_text(" ", strip=True)) if df else ""
            zh = tr.get_text(strip=True) if tr else ""
            if en or zh:
                senses.append({"en": en, "zh": zh})
        entries.append({
            "headword": hw.get_text(strip=True) if hw else "",
            "pos": pos,
            "uk": _clean_ipa(uk.get_text()) if uk else "",
            "us": _clean_ipa(us.get_text()) if us else "",
            "senses": senses,
        })
    return [x for x in entries if x["senses"] or x["uk"] or x["us"]]


def _variants(word):
    w = word.strip()
    out = [w]
    lw = w.lower()
    for a, b in [("our", "or"), ("ise", "ize"), ("yse", "yze"), ("isation", "ization"), ("tre", "ter"), ("ence", "ense"), ("gement", "gment")]:
        if a in lw:
            out.append(lw.replace(a, b))
    if lw.startswith("e") and not lw.startswith("ae"):
        out.append("a" + lw)
    out += [lw.replace("-", " "), lw.replace("-", ""), lw.replace(" ", "-")]
    seen, res = set(), []
    for v in out:
        if v and v not in seen:
            seen.add(v); res.append(v)
    return res


def lookup(word, offline=False):
    """Return {"found": bool, "word": ..., "url": ..., "entries": [...]} (cached)."""
    os.makedirs(CACHE, exist_ok=True)
    fn = os.path.join(CACHE, re.sub(r"[^a-z0-9-]", "_", word.lower()) + ".json")
    if os.path.exists(fn):
        return json.load(open(fn, encoding="utf-8"))
    if offline:
        return {"found": False, "word": word, "entries": [], "offline": True}
    res = {"found": False, "word": word, "url": "", "entries": [], "fetched": time.strftime("%Y-%m-%d")}
    for v in _variants(word):
        url = BASE + urllib.parse.quote(v.replace(" ", "-"))
        final, html = _get(url)
        if not final or "/dictionary/english-chinese-simplified/" not in final:
            continue
        ents = parse(html)
        if ents:
            res.update(found=True, url=final, entries=ents, query=v)
            # "US spelling of aesthetic": keep this word's IPA, borrow the target's senses
            first = ents[0]["senses"][0]["en"] if ents[0]["senses"] else ""
            m = XREF.match(first)
            if m and len(ents[0]["senses"]) <= 1:
                target = (m.group(1) or m.group(2)).lower()
                if target != word.lower():
                    t = lookup(target)
                    if t.get("found"):
                        for e in ents:
                            e["senses"] = []
                        ents[0]["senses"] = [s for te in t["entries"] for s in te["senses"]]
                        ents[0]["pos"] = ents[0]["pos"] or t["entries"][0]["pos"]
                        res["see"] = target
            break
    if not res["found"]:
        # not in the English-Chinese dictionary: the English dictionary still gives IPA, part of speech and senses
        for v in _variants(word):
            final, html = _get(BASE_EN + urllib.parse.quote(v.replace(" ", "-")))
            if final and "/dictionary/english/" in final:
                ents = parse(html)
                if ents:
                    res.update(found=True, url=final, entries=ents, query=v, source="english")
                    break
    with open(fn, "w", encoding="utf-8", newline="\n") as f:
        json.dump(res, f, ensure_ascii=False, indent=2)
    return res


def summarize(res, max_senses=3):
    """Flatten a lookup into the lesson JSON fields: ipa{uk,us}, pos[], en, zh."""
    if not res.get("found"):
        return None
    ents = res["entries"]
    first = next((e for e in ents if e["uk"] or e["us"]), ents[0])
    pos = []
    for e in ents:
        for p in e["pos"]:
            if p not in pos:
                pos.append(p)
    ens, zhs = [], []
    for e in ents:
        for s in e["senses"][:max_senses]:
            if s["en"] and len(ens) < max_senses and s["en"] not in ens:
                ens.append(s["en"])
            for z in re.split(r"[；;，,]", s["zh"]):
                z = z.strip()
                if z and z not in zhs and len(zhs) < 6:
                    zhs.append(z)
    return {
        "ipa": {"uk": first["uk"], "us": first["us"] or first["uk"]},
        "pos": pos[:4],
        "en": "; ".join(ens),
        "zh": "；".join(zhs),
    }


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    for w in sys.argv[1:]:
        r = lookup(w)
        print(w, "found" if r["found"] else "NOT FOUND", r.get("url", ""))
        print("  ", summarize(r))
