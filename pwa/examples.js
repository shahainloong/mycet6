"use strict";
/* Example sentences and word motion (examples/lessonNN.json, made by tools/build_examples.py).
 *  - the word is drawn as syllables; while its recording plays they light up in turn and the stressed one swells
 *  - words with an `act` play a short motion of their meaning once, when the word comes up or is clicked
 *  - some sentences have a little animated scene (scenes.js), played with the word and replayed by a click
 *  - one example sentence per word: read aloud by the browser's English voice, or taken to 录音练习
 * app.js calls EX.load / EX.word / EX.beat; lessons without a file simply show the plain word. */
const EX = (() => {
  const HAVE = ["lesson01", "lesson02", "lesson03", "lesson04", "lesson05", "lesson06", "lesson07", "lesson08", "lesson09", "lesson10", "lesson11", "lesson12", "lesson13", "lesson14", "lesson15"];   // lessons with examples (examples/NAME.json and scenes/NAME.js)
  const V = (document.currentScript.src.match(/\?v=.*/) || [""])[0];   // same version as the page
  const LETTERS = new Set(["float", "wave", "flutter", "giggle", "pop"]);   // motions that move single letters
  const q = (s) => document.querySelector(s);
  let data = null, shown = null, entry = null, seq = 0, reading = false;
  const calm = () => !S.anim || matchMedia("(prefers-reduced-motion: reduce)").matches;

  const drawn = {};
  function loadScenes(file) {                      // once per lesson; without it the page just has no pictures
    return drawn[file] = drawn[file] || new Promise((res) => {
      const s = document.createElement("script"); s.src = `scenes/${file}.js${V}`;
      s.onload = res; s.onerror = () => { delete drawn[file]; res(); };
      document.head.append(s);
    });
  }

  async function load(file) {
    const my = ++seq; data = null; shown = null; hush();
    if (HAVE.includes(file)) {
      try {
        const [r] = await Promise.all([fetch(`examples/${file}.json`), loadScenes(file)]);
        if (my !== seq) return;
        if (r.ok) data = await r.json();
      } catch (e) { /* offline and never loaded: the page works without examples */ }
      if (my !== seq) return;
      shown = null; render();
    }
  }

  // Draw the word. True when drawn here, false: app.js writes the plain word.
  function word(w) {
    const e = data && data[w.id];
    q("#ex").hidden = !e;
    if (!e) { shown = null; entry = null; return false; }
    if (shown === w.id) return true;              // render() runs often: keep a running motion
    shown = w.id; entry = e; hush();
    draw(w.word); sentence(e); act(); scene(w);
    return true;
  }
  function draw(text) {
    const box = q("#cWord"); box.textContent = ""; box.className = "cword";
    const sr = document.createElement("span"); sr.className = "sr"; sr.textContent = text;
    const vis = document.createElement("span"); vis.className = "syls"; vis.setAttribute("aria-hidden", "true");
    let at = 0;
    entry.syl.forEach((s, i) => {
      const b = document.createElement("span"); b.className = "syl" + (i === entry.st ? " st" : "");
      b.textContent = text.slice(at, at + s.length); at += s.length;
      vis.append(b);
    });
    box.append(sr, vis);
  }

  /* ---------- motion of the meaning ---------- */
  let actTimer = 0;
  function act() {
    const box = q("#cWord"); clearTimeout(actTimer);
    if (!entry || !entry.act || calm()) return;
    box.className = "cword"; void box.offsetWidth;   // restart
    if (LETTERS.has(entry.act)) {
      let k = 0;
      box.querySelectorAll(".syl").forEach((s) => {
        const t = s.textContent; s.textContent = "";
        for (const c of t) { const l = document.createElement("span"); l.className = "ltr"; l.style.setProperty("--i", k++); l.textContent = c; s.append(l); }
      });
    }
    box.classList.add("act-" + entry.act);
    actTimer = setTimeout(() => {                    // back to whole syllables (keeps kerning and the fl ligature)
      box.className = "cword"; box.querySelectorAll(".syl").forEach((s) => { s.textContent = s.textContent; });
    }, 2600);
  }

  /* ---------- the scene ---------- */
  let pictured = null;
  function scene(w) {
    pictured = w;
    const box = q("#exScene"), svg = entry && (SCENES[w.id] || SCENES[w.word.toLowerCase()]);
    box.hidden = !svg || !S.anim;
    box.innerHTML = box.hidden ? "" : `<svg viewBox="0 0 320 150" aria-hidden="true">${svg}</svg>`;   // our own drawings only
  }
  q("#exScene").onclick = () => { if (pictured) scene(pictured); };

  /* ---------- the beat: p = how far the recording is (0..1), null = not playing ---------- */
  function beat(p) {
    const ss = document.querySelectorAll("#cWord .syl");
    if (!entry || !ss.length) return;
    let on = -1;
    if (p !== null && p >= 0 && p < 1 && ss.length > 1) {
      const w = entry.syl.map((s, i) => (i === entry.st ? 1.6 : 1) * (0.6 + s.length / 5)), sum = w.reduce((a, b) => a + b);
      let a = 0; on = w.findIndex((x) => (a += x / sum) > p);
    }
    ss.forEach((s, i) => s.classList.toggle("on", i === on && !!S.anim));
  }

  /* ---------- the sentence ---------- */
  const plain = (e) => e.en.replace(/\*/g, "");
  function sentence(e) {
    const p = q("#exEn"); p.textContent = "";
    let pos = 0, mark = false;
    for (const part of e.en.split(/(\*|\s+)/)) {
      if (part === "*") { mark = !mark; continue; }
      if (!part) continue;
      if (/^\s+$/.test(part)) { p.append(" "); pos += part.length; continue; }
      const s = document.createElement(mark ? "b" : "span"); s.dataset.at = pos; s.textContent = part;
      p.append(s); pos += part.length;
    }
    q("#exZh").textContent = e.zh; q("#exZh").classList.remove("show");
  }
  function hush() {
    if (reading && window.speechSynthesis) speechSynthesis.cancel();
    reading = false; setReading();
  }
  function setReading() {
    q("#exSay").textContent = reading ? "停止" : "听例句";
    if (!reading) document.querySelectorAll("#exEn .now").forEach((x) => x.classList.remove("now"));
  }
  function read() {
    if (reading) { hush(); return; }
    if (!entry || !window.speechSynthesis || recording) return;
    stopAll(); speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(plain(entry)), v = window.RP && RP.voice();
    u.lang = v ? v.lang : "en-US"; if (v) u.voice = v; u.rate = S.rate;
    const spans = [...document.querySelectorAll("#exEn [data-at]")];
    u.onboundary = (ev) => {
      if (ev.name && ev.name !== "word") return;
      let i = spans.findIndex((s) => +s.dataset.at > ev.charIndex); i = (i < 0 ? spans.length : i) - 1;
      spans.forEach((s, k) => s.classList.toggle("now", k === i));
    };
    const me = entry;
    u.onend = u.onerror = () => { if (me === entry) { reading = false; setReading(); } };
    reading = true; setReading(); speechSynthesis.speak(u);
  }
  q("#exSay").onclick = read;
  if (!window.speechSynthesis) q("#exSay").hidden = true;
  q("#exRec").onclick = () => { if (entry && window.RP) { hush(); RP.open(plain(entry)); } };
  q("#exZh").onclick = () => q("#exZh").classList.toggle("show");
  q("#cWord").addEventListener("click", act);
  return { load, word, beat, hush, read, scene, urls: () => HAVE.flatMap((f) => [`examples/${f}.json`, `scenes/${f}.js${V}`]) };
})();
window.EX_ready = true;
if (lesson) EX.load(lesson.file);     // app.js may have opened the lesson before this file ran
