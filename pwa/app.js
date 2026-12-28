"use strict";
/* 六级单词跟读 PWA. Progress (stars, settings, position) is keyed by word id and kept in localStorage. */

const $ = (s) => document.querySelector(s);
const audio = $("#audio");
const KEY = "cet6pwa:v1";
const DICT_URL = "https://dictionary.cambridge.org/dictionary/english-chinese-simplified/";

// Play modes as on the old lesson pages: "all" 循环全部 (every word `repeat` times, then the next, from the top again
// at the end), "one" 重复单词 (the current word until paused), "rand" 随机顺序 (like "all", next word at random).
const defaults = { mode: "all", repeat: 2, rate: 1, gap: 1.5, hideZh: false, starOnly: false, theme: "auto", anim: true };
const store = (() => {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
})();
store.settings = Object.assign({}, defaults, store.settings);
// earlier versions had 单词 (one word N times, then stop) / 连播 / 循环
store.settings.mode = { one: "one", list: "all", loop: "all" }[store.settings.mode] || store.settings.mode;
if (!["all", "one", "rand"].includes(store.settings.mode)) store.settings.mode = "all";
store.stars = store.stars || {};
store.best = store.best || {};          // word id -> best 跟读 score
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
  lessonBlob = blob; refBuf = null;     // 跟读 decodes it on first use
  peaks = null; loadPeaks(blob, seq);
  if (window.EX_ready) EX.load(lesson.file);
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
  if (window.EX_ready) EX.hush();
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
  if (!words.length || recording) return;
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

/* ---------- the word's waveform ----------
 * Real peaks of the recording, BARS per word. While the word plays the bars fill up; after 跟读本词 the lower half
 * shows the learner's take, so the two can be compared at a glance. Decorative for assistive tech (aria-hidden). */
const BARS = 72;
let peaks = null;                 // per word of the open lesson: {bars: BARS values 0..1, from, to: seconds of the audible part}
const takePeaks = new Map();      // word id -> bars of the last take (this visit only)
function barsOf(pcm) {
  const out = new Float32Array(BARS), n = pcm.length / BARS;
  let top = 0;
  for (let b = 0; b < BARS; b++) {
    let s = 0; const a = Math.floor(b * n), e = Math.max(a + 1, Math.floor((b + 1) * n));
    for (let i = a; i < e && i < pcm.length; i++) s = Math.max(s, Math.abs(pcm[i]));
    out[b] = s; top = Math.max(top, s);
  }
  return out.map((v) => v / (top || 1));
}
// [first, last) sample of the audible part. The same rule for the model and the take, or the two halves would not line up:
// 10 ms frames within 32 dB of the loudest one.
function audible(pcm, sr) {
  const F = Math.max(1, Math.round(sr / 100)), e = []; let top = 0;
  for (let i = 0; i + F <= pcm.length; i += F) { let s = 0; for (let j = i; j < i + F; j++) s += pcm[j] * pcm[j]; e.push(s); top = Math.max(top, s); }
  let a = 0, b = e.length - 1; const th = top * Math.pow(10, -3.2);
  while (a < b && e[a] < th) a++;
  while (b > a && e[b] < th) b--;
  return [a * F, Math.min(pcm.length, (b + 1) * F)];
}
async function loadPeaks(blob, seq) {
  try {
    const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const sr = 8000, buf = await new Off(1, 1, sr).decodeAudioData(await blob.arrayBuffer());   // 8 kHz: a few MB, enough for a picture
    if (seq !== openSeq) return;
    const x = buf.getChannelData(0), r = buf.sampleRate;
    peaks = words.map((w) => {
      const p = x.subarray(Math.floor(w.start * r), Math.floor(w.end * r));
      const [a, b] = audible(p, r);                     // leave out the silence around the word
      return { bars: barsOf(p.subarray(a, b)), from: w.start + a / r, to: w.start + b / r };
    });
  } catch (e) { peaks = null; }   // no picture; everything else works
  $("#wave").hidden = !peaks;
  drawWave();
}
let waveRaf = 0;
function drawWave() {
  const c = $("#wave"), w = words[cur];
  if (!w || !peaks || !peaks[cur] || c.hidden) return;
  const dpr = window.devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight;
  if (!W) return;
  if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
  const g = c.getContext("2d"), cs = getComputedStyle(document.documentElement);
  const acc = cs.getPropertyValue("--acc").trim(), rest = cs.getPropertyValue("--rest").trim(), you = cs.getPropertyValue("--you").trim();
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const on = segActive && !audio.paused;
  const pk = peaks[cur], done = on ? (audio.currentTime - pk.from) / (pk.to - pk.from) : 1;
  if (window.EX_ready) EX.beat(on ? done : null);
  const mine = takePeaks.get(w.id), step_ = W / BARS, bw = Math.max(2, step_ * 0.56), half = H / 2;
  const bar = (x, y, h) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, bw, h, bw / 2); else g.rect(x, y, bw, h); g.fill(); };
  for (let b = 0; b < BARS; b++) {
    const x = b * step_ + (step_ - bw) / 2, v = pk.bars[b];
    g.fillStyle = b / BARS <= done ? acc : rest;
    if (mine) {
      const h = Math.max(bw, v * (half - 3)); bar(x, half - 1.5 - h, h);
      const m = Math.max(bw, mine[b] * (half - 3)); g.fillStyle = you; bar(x, half + 1.5, m);
    } else { const h = Math.max(bw, v * H); bar(x, (H - h) / 2, h); }
  }
  cancelAnimationFrame(waveRaf);
  if (on) waveRaf = requestAnimationFrame(drawWave);
}
audio.addEventListener("play", drawWave);
audio.addEventListener("pause", drawWave);
window.addEventListener("resize", drawWave);
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", drawWave);
$("#wave").onclick = () => { if (!recording) { playWord(cur); setPlayState(); } };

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
  if (!(window.EX_ready && EX.word(w))) $("#cWord").textContent = w.word;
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
  a.textContent = "查词典"; a.title = "在剑桥英汉词典中查看";
  ip.append(a);
  const zh = $("#cZh");
  zh.textContent = w.zh || "";
  zh.classList.toggle("show", revealed.has("card"));
  $("#cEn").textContent = w.en || "";
  drawWave();
  document.querySelectorAll("#list li").forEach((li, i) => {
    const on = i === cur;
    if (li.classList.contains("cur") !== on) li.classList.toggle("cur", on);
  });
  const li = $("#list").children[cur];
  if (li && render.lastScrolled !== cur) {
    render.lastScrolled = cur;
    const r = li.getBoundingClientRect();
    // one column (phones): the list is below the card, so following it would hide the word and its scene
    const card = $("#cWord").getBoundingClientRect(), atCard = matchMedia("(max-width:860px)").matches && card.bottom > 60 && card.top < window.innerHeight;
    if (!atCard && (r.top < 80 || r.bottom > window.innerHeight - 100)) li.scrollIntoView({ block: "center", behavior: "smooth" });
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
    if (store.best[w.id]) {
      const b = document.createElement("small"); b.className = "best"; b.textContent = "最高 " + store.best[w.id]; ww.append(b);
    }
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
  $("#count").textContent = `${lesson ? lesson.title : ""}　${words.length} 词${n ? `，${n} 个星标` : ""}`;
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
  // one-line summary shown while the settings are folded
  const opt = (id) => $(id).selectedOptions[0].textContent;
  const mode = $(`#mode button[data-v="${S.mode}"]`).textContent;
  const parts = [mode];
  if (S.mode !== "one") parts.push("每词 " + opt("#repeat"));
  parts.push(opt("#rate"), "间隔 " + opt("#gap"));
  if (S.hideZh) parts.push("隐藏中文");
  if (S.starOnly) parts.push("只练星标");
  $("#setSum").textContent = parts.join(" · ");
  $("#theme").value = S.theme; $("#anim").checked = S.anim;
  if (S.theme === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = S.theme;
  drawWave();
}
// remember whether the settings are open (folded by default)
$("#setBox").open = !!store.setOpen;
$("#setBox").addEventListener("toggle", () => { store.setOpen = $("#setBox").open; save(); });
$("#setBox").addEventListener("change", () => applySettingsUI());
document.querySelectorAll("#mode button").forEach((b) => { b.onclick = () => { S.mode = b.dataset.v; reps = 0; save(); applySettingsUI(); render(); }; });
$("#repeat").onchange = (e) => { S.repeat = +e.target.value; reps = 0; save(); render(); };
$("#rate").onchange = (e) => { S.rate = +e.target.value; audio.playbackRate = S.rate; if (segActive) scheduleEnd(); save(); };
$("#gap").onchange = (e) => { S.gap = +e.target.value; save(); };
$("#hideZh").onchange = (e) => { S.hideZh = e.target.checked; revealed.clear(); document.querySelectorAll(".zh.show").forEach((z) => z.classList.remove("show")); save(); applySettingsUI(); render(); };
$("#theme").onchange = (e) => { S.theme = e.target.value; save(); };   // applied by the change listener on #setBox
$("#anim").onchange = (e) => { S.anim = e.target.checked; save(); if (window.EX_ready && words[cur]) EX.scene(words[cur]); };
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
  if ((e.key === "r" || e.key === "R") && !inField) { e.preventDefault(); $("#rec").click(); return; }
  if (recording) return;                    // keep the model and the microphone undisturbed while recording
  switch (e.key) {
    case "ArrowRight": case "ArrowDown": if (inField) return; e.preventDefault(); step(1); break;
    case "ArrowLeft": case "ArrowUp": if (inField) return; e.preventDefault(); step(-1); break;
    case " ": case "Spacebar": if (inField || tag === "BUTTON") return; e.preventDefault(); toggle(); break;
    case "Enter": if (inField || tag === "BUTTON") return; e.preventDefault(); playWord(cur); setPlayState(); break;
    case "MediaTrackNext": e.preventDefault(); playing = true; step(1); setPlayState(); break;
    case "MediaTrackPrevious": e.preventDefault(); playing = true; step(-1); setPlayState(); break;
    case "MediaPlayPause": e.preventDefault(); toggle(); break;
    case "e": case "E": if (inField) return; if (window.EX_ready) EX.read(); break;
    case "s": case "S": if (inField) return; toggleStar(cur); break;
    case "h": case "H": if (inField) return; $("#hideZh").click(); break;
    default: return;
  }
});

/* ---------- 跟读本词 (shadowing): as on the old lesson pages ----------
 * Play the model clip, record the learner, compare in the browser with shadow.js (window.SHADOW), show the scores,
 * the pitch curves and per-part similarity, and keep each word's best score. */
let lessonBlob = null, actx = null, refBuf = null, refFor = null;
let stream = null, userBuf = null, lastW = null, recording = false, stopRec = null;
const rmsg = (t) => { $("#rmsg").textContent = t; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ensureRef() {
  if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
  if (actx.state === "suspended") await actx.resume();
  if (!refBuf || refFor !== lesson.file) {
    const file = lesson.file;
    const b = await actx.decodeAudioData(await lessonBlob.arrayBuffer());
    if (lesson.file === file) { refBuf = b; refFor = file; }
  }
}
function playBuf(b, off, dur) {
  return new Promise((res) => {
    const s = actx.createBufferSource(); s.buffer = b; s.connect(actx.destination); s.onended = res;
    if (off == null) s.start(); else s.start(0, off, dur);
  });
}
function refPCM(w) {
  const sr = refBuf.sampleRate;
  return SHADOW.resample(refBuf.getChannelData(0).subarray(Math.floor(w.start * sr), Math.floor(w.end * sr)), sr);
}

async function shadow() {
  const w = words[cur];
  if (!w || recording || !lessonBlob) return;
  if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    rmsg("当前浏览器不支持录音，请换用最新版 Chrome、Edge 或 Safari。"); return;
  }
  stopAll();
  recording = true; lastW = w;
  const btn = $("#rec"); btn.disabled = true;
  try {
    await ensureRef();
    if (!stream) stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (e) {
    rmsg(e && e.name === "NotAllowedError"
      ? "无法使用麦克风：请在地址栏左侧允许这个网页使用麦克风，然后再试。"
      : "无法使用麦克风：" + ((e && (e.message || e.name)) || "未知错误"));
    recording = false; btn.disabled = false; return;
  }
  rmsg("先听示范…");
  await playBuf(refBuf, w.start, w.end - w.start);
  await sleep(200);
  const chunks = [], mr = new MediaRecorder(stream);
  mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const done = new Promise((r) => { mr.onstop = r; });
  mr.start();
  btn.disabled = false; btn.classList.add("on"); btn.textContent = "读完了，点这里结束"; rmsg("请跟读…");
  const t = setTimeout(() => { if (mr.state !== "inactive") mr.stop(); }, Math.max(2.5, (w.end - w.start) * 2.5 + 1) * 1000);
  stopRec = () => { clearTimeout(t); if (mr.state !== "inactive") mr.stop(); };
  await done;
  stopRec = null; btn.disabled = true; btn.classList.remove("on"); btn.textContent = "跟读本词"; rmsg("分析中…");
  try {
    userBuf = await actx.decodeAudioData(await new Blob(chunks, { type: mr.mimeType }).arrayBuffer());
    const mine = userBuf.getChannelData(0); takePeaks.set(w.id, barsOf(mine.subarray(...audible(mine, userBuf.sampleRate)))); drawWave();
    const r = SHADOW.analyze(refPCM(w), SHADOW.resample(userBuf.getChannelData(0), userBuf.sampleRate));
    if (r) { showResult(w, r); rmsg(""); } else rmsg("没有录到清晰的声音，请靠近麦克风再试一次。");
  } catch (e) {
    rmsg("录音分析失败，请再试一次。");
  }
  recording = false; btn.disabled = false;
}

function showResult(w, r) {
  $("#res").hidden = false;
  $("#rWord").innerHTML = ""; const b = document.createElement("b"); b.textContent = w.word;
  $("#rWord").append(b, " 的跟读结果");
  $("#sT").textContent = r.total; $("#sP").textContent = r.pron;
  $("#sI").textContent = r.inton == null ? "-" : r.inton; $("#sD").textContent = r.dur;
  // the quarter of the word least like the model
  const n = r.cost.length, win = Math.max(3, Math.round(n * 0.25));
  let bi = 0, bv = -1;
  for (let i = 0; i + win <= n; i++) { let s = 0; for (let k = 0; k < win; k++) s += r.cost[i + k]; if (s > bv) { bv = s; bi = i; } }
  const f = (bi + win / 2) / n, part = f < 0.34 ? "前段" : f < 0.67 ? "中段" : "后段";
  const tips = [r.total >= 85 ? "非常接近示范。" : r.total >= 70 ? `不错，最不像的是单词的${part}。` : `差别比较大，建议先多听几遍示范，重点练单词的${part}。`];
  if (r.durRatio > 1.3) tips.push("你读得比示范慢。"); else if (r.durRatio < 0.77) tips.push("你读得比示范快。");
  if (r.inton != null && r.inton < 60) tips.push("语调起伏和示范不同，注意重音位置和升降调。");
  $("#tip").textContent = tips.join("");
  if (r.total > (store.best[w.id] || 0)) { store.best[w.id] = r.total; save(); renderList(); render(); }
  draw(r);
  $("#res").scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function draw(r) {
  const c = $("#cv"), g = c.getContext("2d"), W = c.width, H = c.height;
  const cs = getComputedStyle(document.documentElement), col = (v) => cs.getPropertyValue(v).trim();
  g.clearRect(0, 0, W, H); g.font = "13px system-ui,sans-serif"; g.fillStyle = col("--mute");
  g.fillText("音高曲线：实线为示范，虚线为你", 4, 14);
  const n = r.cost.length, vals = [...r.refC, ...r.usrC].filter((v) => v != null);
  const lo = Math.min(-3, ...vals), hi = Math.max(3, ...vals), top = 24, bot = 118;
  const X = (i) => 6 + (W - 12) * i / Math.max(1, n - 1), Y = (v) => bot - (bot - top) * (v - lo) / (hi - lo);
  const line = (arr, color, dash) => {
    g.strokeStyle = color; g.lineWidth = 3; g.setLineDash(dash); g.beginPath();
    let on = false;
    arr.forEach((v, i) => { if (v == null) { on = false; return; } if (on) g.lineTo(X(i), Y(v)); else g.moveTo(X(i), Y(v)); on = true; });
    g.stroke(); g.setLineDash([]);
  };
  line(r.refC, col("--acc"), []); line(r.usrC, col("--you"), [7, 5]);
  g.fillStyle = col("--mute"); g.fillText("各部分相似度：绿色接近，红色差别大", 4, H - 34);
  for (let i = 0; i < n; i++) {
    const q = Math.max(0, Math.min(1, (r.cost[i] - 1.5) / 2.5));
    g.fillStyle = `hsl(${Math.round(120 * (1 - q))},60%,45%)`;
    g.fillRect(6 + (W - 12) * i / n, H - 26, Math.ceil((W - 12) / n) + 1, 18);
  }
}

$("#rec").onclick = () => { if (stopRec) stopRec(); else shadow(); };
$("#hRef").onclick = () => { if (refBuf && lastW) playBuf(refBuf, lastW.start, lastW.end - lastW.start); };
$("#hMe").onclick = () => { if (userBuf) playBuf(userBuf); };
$("#hBoth").onclick = async () => {
  if (!refBuf || !lastW || !userBuf) return;
  await playBuf(refBuf, lastW.start, lastW.end - lastW.start); await sleep(300); await playBuf(userBuf);
};
$("#hAgain").onclick = () => shadow();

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
  // example sentences: small, always fetched again (the service worker keeps the latest copy)
  for (const u of window.EX_ready ? EX.urls() : []) {
    try { const r = await fetch(u); if (!r.ok) throw new Error("http"); await r.arrayBuffer(); } catch (e) { failed++; }
  }
  btn.disabled = false; btn.textContent = "离线下载";
  await markOffline();
  toast(failed ? `完成，${failed} 项下载失败，可稍后重试` : `全部 ${done} 课已可离线使用`);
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
