"use strict";
/* 六级单词跟读 PWA. Progress (stars, settings, position) is keyed by word id and kept in localStorage. */

const $ = (s) => document.querySelector(s);
const audio = $("#audio");
const KEY = "cet6pwa:v1";
const DICT_URL = "https://dictionary.cambridge.org/dictionary/english-chinese-simplified/";

// Play modes as on the old lesson pages: "all" 循环全部 (every word `repeat` times, then the next, from the top again
// at the end), "one" 重复单词 (the current word until paused), "rand" 随机顺序 (like "all", next word at random).
const defaults = { mode: "all", repeat: 2, rate: 1, gap: 1.5, hideZh: false, starOnly: false };
const store = (() => {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
})();
store.settings = Object.assign({}, defaults, store.settings);
// earlier versions had 单词 (one word N times, then stop) / 连播 / 循环
store.settings.mode = { one: "one", list: "all", loop: "all" }[store.settings.mode] || store.settings.mode;
if (!["all", "one", "rand"].includes(store.settings.mode)) store.settings.mode = "all";
store.stars = store.stars || {};
store.last = store.last || {};
const S = store.settings;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* storage full or disabled */ } };

let index = null;        // lessons/index.json
let lesson = null;       // current lesson entry from index
let words = [];          // current lesson words
let cur = 0;             // index into words
let playing = false;     // user wants continuous playback
let segActive = false;   // a word segment is sounding right now
let endAt = 0, reps = 0, timer = 0, gapTimer = 0, token = 0;
const revealed = new Set();

/* ---------- helpers ---------- */
const lessonUrl = (l, ext) => `lessons/${l.file}.${ext}?v=${l.hash}`;
const toast = (msg, ms = 2600) => {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, ms);
};
const ipaText = (w) => {
  const p = [];
  if (w.ipa && w.ipa.uk) p.push(["英", w.ipa.uk]);
  if (w.ipa && w.ipa.us && w.ipa.us !== w.ipa.uk) p.push(["美", w.ipa.us]);
  return p;
};
function pool() {
  if (!S.starOnly) return words.map((_, i) => i);
  const p = words.map((w, i) => (store.stars[w.id] ? i : -1)).filter((i) => i >= 0);
  return p.length ? p : words.map((_, i) => i);
}

/* ---------- loading ---------- */
async function loadIndex() {
  const r = await fetch("lessons/index.json", { cache: "no-cache" });
  if (!r.ok) throw new Error("index " + r.status);
  index = await r.json();
  const sel = $("#lesson");
  sel.textContent = "";
  for (const l of index.lessons) {
    const o = document.createElement("option");
    o.value = l.file; o.textContent = `${l.title}（${l.count} 词）`;
    sel.append(o);
  }
  markOffline();
}

let audioUrl = null, openSeq = 0;
async function openLesson(file, keepId) {
  stopAll();
  const seq = ++openSeq;
  lesson = index.lessons.find((l) => l.file === file) || index.lessons[0];
  $("#lesson").value = lesson.file;
  $("#cWord").textContent = "加载中…";
  const [r, ra] = await Promise.all([fetch(lessonUrl(lesson, "json")), fetch(lessonUrl(lesson, "mp3"))]);
  if (!r.ok) throw new Error("lesson " + r.status);
  if (!ra.ok) throw new Error("audio " + ra.status);
  const [data, blob] = await Promise.all([r.json(), ra.blob()]);
  if (seq !== openSeq) return;          // another lesson was picked while this one loaded
  words = data.words;
  // The whole recording (about 1 MB) is played from memory: jumping to a word then works whatever serves the file.
  // python -m http.server answers no Range requests, and without them the browser cannot seek a streamed mp3.
  if (audioUrl) URL.revokeObjectURL(audioUrl);
  audioUrl = URL.createObjectURL(blob);
  audio.src = audioUrl;
  audio.load();
  const at = keepId ? words.findIndex((w) => w.id === keepId) : -1;
  cur = at >= 0 ? at : 0;
  store.last = { lesson: lesson.file, id: words[cur] && words[cur].id };
  save();
  revealed.clear();
  renderList();
  render();
  markOffline();
}

/* ---------- playback ---------- */
function stopAll() {
  token++;
  playing = false; segActive = false;
  clearTimeout(timer); clearTimeout(gapTimer);
  if (!audio.paused) audio.pause();
  setPlayState();
}

function playWord(i) {
  const w = words[i];
  if (!w) return;
  token++;
  const my = token;
  clearTimeout(timer); clearTimeout(gapTimer);
  if (cur !== i) { cur = i; reps = 0; }
  endAt = w.end;
  segActive = true;
  const go = () => {
    if (my !== token) return;
    audio.playbackRate = S.rate;
    audio.currentTime = w.start;
    const p = audio.play();
    if (p && p.catch) p.catch((e) => {
      if (my !== token) return;
      segActive = false; playing = false; setPlayState();
      if (e.name !== "AbortError") toast("无法播放：" + (e.message || e.name));
    });
    scheduleEnd();
  };
  // Seeking before the metadata is known is ignored by browsers, so wait for it on a fresh lesson.
  if (audio.readyState >= 1) go(); else audio.addEventListener("loadedmetadata", go, { once: true });
  render();
}

function scheduleEnd() {
  clearTimeout(timer);
  const left = (endAt - audio.currentTime) / (audio.playbackRate || 1);
  timer = setTimeout(checkEnd, Math.max(15, left * 1000 - 20));
}
function checkEnd() {
  if (!segActive) return;
  if (audio.currentTime >= endAt - 0.03 || audio.ended) segmentDone();
  else scheduleEnd();
}
audio.addEventListener("timeupdate", () => { if (segActive && audio.currentTime >= endAt - 0.03) segmentDone(); });
audio.addEventListener("ended", () => { if (segActive) segmentDone(); });
audio.addEventListener("seeked", () => { if (segActive) scheduleEnd(); });

function segmentDone() {
  segActive = false;
  clearTimeout(timer);
  audio.pause();
  if (!playing) { setPlayState(); return; }      // a word clicked in the list while stopped: once only
  reps++;
  const my = token;
  const again = S.mode === "one" || S.repeat === 0 || reps < S.repeat;
  let nextI = cur;
  if (!again) {
    reps = 0;
    nextI = nextIndex(cur);
  }
  gapTimer = setTimeout(() => { if (my === token && playing) playWord(nextI); }, S.gap * 1000);
}

// The word after i: in list order (from the top again after the last one), or at random in 随机顺序.
function nextIndex(i) {
  const p = pool();
  if (S.mode === "rand" && p.length > 1) {
    let n;
    do { n = p[Math.floor(Math.random() * p.length)]; } while (n === i);
    return n;
  }
  const k = p.indexOf(i);
  if (k >= 0) return p[(k + 1) % p.length];
  return p.find((x) => x > i) ?? p[0];          // the current word is not in the star list
}

function start() {
  if (!words.length) return;
  playing = true; reps = 0;
  if (S.starOnly && !store.stars[words[cur].id]) {
    const p = pool(); cur = p.find((i) => i >= cur) ?? p[0];
  }
  playWord(cur);
  setPlayState();
}
function toggle() { if (playing || segActive) stopAll(); else start(); }

function step(d) {
  if (!words.length) return;
  const p = pool();
  const k = p.indexOf(cur);
  if (d > 0) cur = nextIndex(cur);                                // 随机顺序: "next" jumps to a random word too
  else if (k >= 0) cur = p[(k - 1 + p.length) % p.length];
  else cur = [...p].reverse().find((i) => i < cur) ?? p[p.length - 1];   // current word is not in the star list
  reps = 0;
  revealed.clear();
  if (playing || segActive) { playing = true; playWord(cur); }
  else { render(); }
  store.last.id = words[cur].id; save();
}

/* ---------- media session (lock screen, headset, media keys) ---------- */
function setPlayState() {
  const on = playing || segActive;
  // <svg> elements have no .hidden property (HTMLElement only): set the attribute itself
  $("#icPlay").toggleAttribute("hidden", on); $("#icPause").toggleAttribute("hidden", !on);
  $("#play").setAttribute("aria-label", on ? "暂停" : "播放");
  if ("mediaSession" in navigator) navigator.mediaSession.playbackState = on ? "playing" : "paused";
}
function updateMeta() {
  if (!("mediaSession" in navigator) || !words[cur]) return;
  const w = words[cur];
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: w.word,
      artist: S.hideZh ? "" : w.zh,
      album: lesson ? lesson.title : "",
      artwork: [{ src: "icons/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" }],
    });
  } catch (e) { /* MediaMetadata unsupported */ }
}
if ("mediaSession" in navigator) {
  const h = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch (e) { /* action unsupported */ } };
  h("play", () => start());
  h("pause", () => stopAll());
  h("stop", () => stopAll());
  h("previoustrack", () => { playing = true; step(-1); setPlayState(); });
  h("nexttrack", () => { playing = true; step(1); setPlayState(); });
  h("seekbackward", () => { playing = true; step(-1); setPlayState(); });
  h("seekforward", () => { playing = true; step(1); setPlayState(); });
}

/* ---------- rendering ---------- */
function render() {
  const w = words[cur];
  if (!w) { $("#cWord").textContent = "没有单词"; return; }
  $("#cWord").textContent = w.word;
  $("#cPos").textContent = (w.pos || []).join(" · ");
  const ip = $("#cIpa"); ip.textContent = "";
  for (const [k, v] of ipaText(w)) {
    const s = document.createElement("span"); const i = document.createElement("i");
    i.textContent = k; s.append(i, `/${v}/`); ip.append(s);
  }
  // the dictionary the IPA and definitions come from, in a new tab (needs a network connection)
  const a = document.createElement("a");
  a.className = "cdict"; a.target = "_blank"; a.rel = "noopener";
  a.href = DICT_URL + encodeURIComponent(w.word.toLowerCase().replace(/\s+/g, "-"));
  a.textContent = "查词典 ↗"; a.title = "在剑桥英汉词典中查看";
  ip.append(a);
  const zh = $("#cZh");
  zh.textContent = w.zh || "";
  zh.classList.toggle("show", revealed.has("card"));
  $("#cEn").textContent = w.en || "";
  const p = pool();
  $("#cMeta").textContent = `第 ${cur + 1} / ${words.length} 个` + (S.starOnly ? `（星标 ${p.length} 个）` : "") + (playing && S.mode !== "one" && S.repeat !== 1 ? `，第 ${reps + 1}${S.repeat ? " / " + S.repeat : ""} 遍` : "");
  document.querySelectorAll("#list li").forEach((li, i) => {
    const on = i === cur;
    if (li.classList.contains("cur") !== on) li.classList.toggle("cur", on);
  });
  const li = $("#list").children[cur];
  if (li && render.lastScrolled !== cur) {
    render.lastScrolled = cur;
    const r = li.getBoundingClientRect();
    if (r.top < 80 || r.bottom > window.innerHeight - 100) li.scrollIntoView({ block: "center", behavior: "smooth" });
  }
  updateMeta();
}

function renderList() {
  const ol = $("#list"); ol.textContent = "";
  render.lastScrolled = -1;
  const frag = document.createDocumentFragment();
  words.forEach((w, i) => {
    const li = document.createElement("li");
    if (S.starOnly && !store.stars[w.id]) li.classList.add("dim");
    const n = document.createElement("span"); n.className = "num"; n.textContent = i + 1;
    const st = document.createElement("button"); st.type = "button";
    st.className = "star" + (store.stars[w.id] ? " on" : "");
    st.textContent = store.stars[w.id] ? "★" : "☆";
    st.setAttribute("aria-label", (store.stars[w.id] ? "取消星标 " : "星标 ") + w.word);
    st.onclick = () => toggleStar(i);
    const row = document.createElement("button"); row.type = "button"; row.className = "row";
    const ww = document.createElement("span"); ww.className = "w"; ww.textContent = w.word;
    const ip = document.createElement("span"); ip.className = "ipa";
    ip.textContent = ipaText(w).map(([k, v]) => `${k} /${v}/`).join("  ");
    const zh = document.createElement("span"); zh.className = "zh"; zh.textContent = w.zh || "";
    row.append(ww, zh, ip);
    row.onclick = (e) => {
      if (S.hideZh && e.target === zh) { zh.classList.toggle("show"); return; }
      cur = i; reps = 0; revealed.clear(); store.last.id = w.id; save();
      playWord(i); setPlayState();
    };
    li.append(n, st, row);
    frag.append(li);
  });
  ol.append(frag);
  updateCount();
}
function updateCount() {
  const n = words.filter((w) => store.stars[w.id]).length;
  $("#count").textContent = `${lesson ? lesson.title : ""} · ${words.length} 词 · 星标 ${n}`;
}
function toggleStar(i) {
  const w = words[i]; if (!w) return;
  if (store.stars[w.id]) delete store.stars[w.id]; else store.stars[w.id] = 1;
  save();
  const li = $("#list").children[i];
  const st = li && li.querySelector(".star");
  if (st) {
    st.classList.toggle("on", !!store.stars[w.id]);
    st.textContent = store.stars[w.id] ? "★" : "☆";
    st.setAttribute("aria-label", (store.stars[w.id] ? "取消星标 " : "星标 ") + w.word);
  }
  if (S.starOnly) li.classList.toggle("dim", !store.stars[w.id]);
  updateCount(); render();
}

/* ---------- settings UI ---------- */
function applySettingsUI() {
  document.querySelectorAll("#mode button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === S.mode)));
  $("#repeat").value = String(S.repeat); $("#rate").value = String(S.rate); $("#gap").value = String(S.gap);
  $("#hideZh").checked = S.hideZh; $("#starOnly").checked = S.starOnly;
  document.body.classList.toggle("hide-zh", S.hideZh);
}
document.querySelectorAll("#mode button").forEach((b) => { b.onclick = () => { S.mode = b.dataset.v; reps = 0; save(); applySettingsUI(); render(); }; });
$("#repeat").onchange = (e) => { S.repeat = +e.target.value; reps = 0; save(); render(); };
$("#rate").onchange = (e) => { S.rate = +e.target.value; audio.playbackRate = S.rate; if (segActive) scheduleEnd(); save(); };
$("#gap").onchange = (e) => { S.gap = +e.target.value; save(); };
$("#hideZh").onchange = (e) => { S.hideZh = e.target.checked; revealed.clear(); document.querySelectorAll(".zh.show").forEach((z) => z.classList.remove("show")); save(); applySettingsUI(); render(); };
$("#starOnly").onchange = (e) => { S.starOnly = e.target.checked; save(); renderList(); render(); };
$("#cZh").onclick = () => { if (revealed.has("card")) revealed.delete("card"); else revealed.add("card"); render(); };
$("#play").onclick = toggle;
$("#prev").onclick = () => step(-1);
$("#next").onclick = () => step(1);
$("#lesson").onchange = (e) => {
  openLesson(e.target.value).catch((err) => toast("课程加载失败：" + err.message));
};

document.addEventListener("keydown", (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const tag = e.target.tagName;
  const inField = tag === "SELECT" || tag === "INPUT" || tag === "TEXTAREA";
  switch (e.key) {
    case "ArrowRight": case "ArrowDown": if (inField) return; e.preventDefault(); step(1); break;
    case "ArrowLeft": case "ArrowUp": if (inField) return; e.preventDefault(); step(-1); break;
    case " ": case "Spacebar": if (inField || tag === "BUTTON") return; e.preventDefault(); toggle(); break;
    case "Enter": if (inField || tag === "BUTTON") return; e.preventDefault(); playWord(cur); setPlayState(); break;
    case "MediaTrackNext": e.preventDefault(); playing = true; step(1); setPlayState(); break;
    case "MediaTrackPrevious": e.preventDefault(); playing = true; step(-1); setPlayState(); break;
    case "MediaPlayPause": e.preventDefault(); toggle(); break;
    case "s": case "S": if (inField) return; toggleStar(cur); break;
    case "h": case "H": if (inField) return; $("#hideZh").click(); break;
    default: return;
  }
});

/* ---------- offline download ---------- */
async function isCached(l) {
  if (!("caches" in window)) return false;
  const a = await caches.match(lessonUrl(l, "json")); const b = await caches.match(lessonUrl(l, "mp3"));
  return !!(a && b);
}
async function markOffline() {
  if (!index) return;
  const sel = $("#lesson");
  for (const l of index.lessons) {
    const ok = await isCached(l);
    const o = [...sel.options].find((x) => x.value === l.file);
    if (o) o.textContent = `${ok ? "✓ " : ""}${l.title}（${l.count} 词）`;
    if (lesson && l.file === lesson.file) $("#offline").hidden = !ok;
  }
}
$("#dl").onclick = async () => {
  if (!index || !("caches" in window) || !navigator.serviceWorker || !navigator.serviceWorker.controller) {
    toast("离线功能需要先刷新一次页面"); return;
  }
  const btn = $("#dl"); btn.disabled = true;
  let done = 0, failed = 0;
  for (const l of index.lessons) {
    btn.textContent = `下载中 ${done}/${index.lessons.length}`;
    try {
      if (!(await isCached(l))) {
        const [a, b] = await Promise.all([fetch(lessonUrl(l, "json")), fetch(lessonUrl(l, "mp3"))]);
        if (!a.ok || !b.ok) throw new Error("http");
        await Promise.all([a.arrayBuffer(), b.arrayBuffer()]);
      }
    } catch (e) { failed++; }
    done++;
  }
  btn.disabled = false; btn.textContent = "离线下载";
  await markOffline();
  toast(failed ? `完成，${failed} 课下载失败，可稍后重试` : `全部 ${done} 课已可离线使用`);
};

/* ---------- service worker ---------- */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", async () => {
    try {
      const reg = await navigator.serviceWorker.register("sw.js");
      const offer = (w) => {
        if (!w || !navigator.serviceWorker.controller) return;
        $("#update").hidden = false;
        $("#reload").onclick = () => w.postMessage("skipWaiting");
      };
      offer(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const w = reg.installing;
        w && w.addEventListener("statechange", () => { if (w.state === "installed") offer(w); });
      });
      let reloaded = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => { if (!reloaded) { reloaded = true; location.reload(); } });
    } catch (e) { /* SW unavailable (e.g. file://) */ }
  });
}

/* ---------- boot ---------- */
applySettingsUI();
(async () => {
  try {
    await loadIndex();
    if (!index.lessons.length) { $("#cWord").textContent = "还没有课程"; return; }
    const want = store.last.lesson && index.lessons.some((l) => l.file === store.last.lesson) ? store.last.lesson : index.lessons[0].file;
    await openLesson(want, store.last.id);
  } catch (e) {
    $("#cWord").textContent = "加载失败";
    toast("加载失败：" + e.message + "（离线时请先在联网状态下打开一次）", 6000);
  }
})();
