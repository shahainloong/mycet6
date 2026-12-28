"use strict";
/* 录音练习: record yourself saying any sentence and play it back.
 * Listen to a model (the browser's own English voice), record, play the takes back, compare model and take one
 * after the other, and (where the browser offers speech recognition) see which words were heard.
 * Takes live only in memory for this visit; the sentence, the saved sentences and the options are kept in
 * localStorage under "cet6pwa:rec". Separate from app.js: only the keydown guard and stopAll() touch it. */
(() => {
  const q = (s) => document.querySelector(s);
  const KEY = "cet6pwa:rec";
  const PRESETS = [
    "I'm running a bit late. I'll be there in five minutes.",
    "Let me look into it and get back to you.",
    "Sorry for the late reply. I was tied up in meetings all morning.",
    "Could we set up a quick call to go over the details?",
    "Let's take this offline and discuss it after the meeting.",
    "Just a heads-up, the server will be down for maintenance tonight.",
    "I'm not sure I follow. Could you give me an example?",
  ];
  const MAX_TAKES = 10, MAX_SEC = 60;

  const st = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } })();
  st.mine = st.mine || [];
  if (st.asr === undefined) st.asr = true;
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* storage off */ } };

  const dlg = q("#rp"), txt = q("#rpText"), recBtn = q("#rpRec"), msg = q("#rpMsg");
  const say = (t) => { msg.textContent = t; };
  txt.value = st.text || PRESETS[0];
  q("#rpRate").value = String(st.rate || 1);
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  q("#rpAsrRow").hidden = !SR;
  q("#rpAsr").checked = !!SR && st.asr;

  /* ---------- open / close ---------- */
  q("#recOpen").onclick = () => {
    if (typeof recording !== "undefined" && recording) { toast("请先结束“跟读本词”"); return; }   // app.js has the microphone
    if (typeof stopAll === "function") { stopAll(); if (typeof setPlayState === "function") setPlayState(); }
    renderChips(); renderChain();
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
  };
  // for examples.js: the chosen English voice, and "practise this sentence"
  window.RP = {
    voice: () => voice,
    open: (s) => { txt.value = s; st.text = s; save(); q("#recOpen").click(); },
  };
  q("#rpX").onclick = () => dlg.close ? dlg.close() : dlg.removeAttribute("open");
  dlg.addEventListener("close", () => { if (rec) stopRecording(); hush(); });
  // stop every sound of this panel: the model voice and any take being played
  function hush() {
    if (window.speechSynthesis) speechSynthesis.cancel();
    document.querySelectorAll("#rpTakes audio").forEach((a) => a.pause());
  }
  // the word page's shortcuts (space, R, arrows…) must not fire while this panel is open
  dlg.addEventListener("keydown", (e) => { if (e.key !== "Escape") e.stopPropagation(); });

  /* ---------- the sentence ---------- */
  const sentence = () => txt.value.replace(/\s+/g, " ").trim();
  txt.addEventListener("input", () => { st.text = txt.value; save(); renderChain(); });
  q("#rpRate").onchange = (e) => { st.rate = +e.target.value; save(); };
  q("#rpAsr").onchange = (e) => { st.asr = e.target.checked; save(); };

  function renderChips() {
    const box = q("#rpChips"); box.textContent = "";
    const add = (s, mine) => {
      const b = document.createElement("span"); b.className = "rpchip" + (mine ? " mine" : "");
      const use = document.createElement("button"); use.type = "button"; use.textContent = s;
      use.onclick = () => { txt.value = s; st.text = s; save(); renderChain(); clearHeard(); };
      b.append(use);
      if (mine) {
        const x = document.createElement("button"); x.type = "button"; x.className = "rpdel"; x.textContent = "×";
        x.setAttribute("aria-label", "删除这句：" + s);
        x.onclick = () => { st.mine = st.mine.filter((m) => m !== s); save(); renderChips(); };
        b.append(x);
      }
      box.append(b);
    };
    st.mine.forEach((s) => add(s, true));
    PRESETS.forEach((s) => add(s, false));
  }
  q("#rpKeep").onclick = () => {
    const s = sentence();
    if (!s) return;
    if (!st.mine.includes(s) && !PRESETS.includes(s)) { st.mine.unshift(s); save(); renderChips(); say("已收藏这句"); }
    else say("这句已经在列表里了");
  };

  /* ---------- model voice (speechSynthesis) ---------- */
  let voice = null;
  function pickVoice() {
    if (!window.speechSynthesis) return;
    const vs = speechSynthesis.getVoices().filter((v) => /^en[-_]/i.test(v.lang));
    const rank = (v) => (/natural|neural|online/i.test(v.name) ? 0 : /google|microsoft|samantha|daniel/i.test(v.name) ? 1 : 2)
      + (/en[-_](us|gb)/i.test(v.lang) ? 0 : 0.5);
    voice = vs.sort((a, b) => rank(a) - rank(b))[0] || null;
  }
  if (window.speechSynthesis) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
  else q("#rpListen").hidden = true;

  let spoken = 0;
  // resolves true when read to the end, false when cancelled (another sentence, recording, panel closed) or failed
  function speak(text) {
    const my = ++spoken;
    return new Promise((res) => {
      if (!window.speechSynthesis || !text) return res(false);
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = voice ? voice.lang : "en-US"; if (voice) u.voice = voice;
      u.rate = +q("#rpRate").value || 1;
      u.onend = () => res(my === spoken && dlg.open && !rec && !starting);
      u.onerror = () => res(false);
      speechSynthesis.speak(u);
    });
  }
  q("#rpListen").onclick = () => { if (!rec && !starting) { hush(); speak(sentence()); } };

  /* ---------- recording ---------- */
  let starting = false;   // waiting for the microphone (permission prompt)
  let rec = null;   // {mr, stream, chunks, t0, timer, actx, raf, asr, heard, interim}
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

  recBtn.onclick = () => { if (rec) stopRecording(); else startRecording(); };

  async function startRecording() {
    if (starting) return;                       // a second click would open a second microphone nobody closes
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      say("当前浏览器不支持录音，请换用最新版 Chrome、Edge 或 Safari。"); return;
    }
    hush();                                     // or the model voice / an old take ends up in the recording
    let stream;
    starting = true;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      say(e && e.name === "NotAllowedError"
        ? "无法使用麦克风：请在地址栏左侧允许这个网页使用麦克风，然后再试。"
        : "无法使用麦克风：" + ((e && (e.message || e.name)) || "未知错误"));
      return;
    } finally { starting = false; }
    if (!dlg.open) { stream.getTracks().forEach((t) => t.stop()); return; }   // closed while the browser was asking
    const mr = new MediaRecorder(stream), chunks = [];
    mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec = { mr, stream, chunks, t0: Date.now(), text: sentence(), heard: "", interim: "" };
    mr.onstop = () => finish(rec && rec.mr === mr ? rec : null, mr, chunks);
    mr.start();
    recBtn.classList.add("on"); recBtn.textContent = "■ 说完了，停止"; say("正在录音…");
    q("#rpLive").hidden = false; clearHeard();
    rec.timer = setInterval(() => {
      const s = (Date.now() - rec.t0) / 1000;
      q("#rpTime").textContent = fmt(s);
      if (s >= MAX_SEC) stopRecording();
    }, 200);
    meter(rec);
    if (SR && q("#rpAsr").checked) listen(rec);
  }

  function meter(r) {
    try {
      r.actx = new (window.AudioContext || window.webkitAudioContext)();
      const an = r.actx.createAnalyser(); an.fftSize = 512;
      r.actx.createMediaStreamSource(r.stream).connect(an);
      const buf = new Uint8Array(an.fftSize), bar = q("#rpLvl");
      const tick = () => {
        an.getByteTimeDomainData(buf);
        let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v - 128));
        bar.style.width = Math.min(100, m / 1.1) + "%";
        r.raf = requestAnimationFrame(tick);
      };
      tick();
    } catch (e) { /* no meter, recording still works */ }
  }

  function listen(r) {
    try {
      const a = new SR(); a.lang = "en-US"; a.continuous = true; a.interimResults = true;
      a.onresult = (e) => {
        let fin = "", mid = "";
        for (let i = 0; i < e.results.length; i++) (e.results[i].isFinal ? (fin += e.results[i][0].transcript + " ") : (mid += e.results[i][0].transcript));
        r.heard = fin.trim(); r.interim = mid.trim();
        q("#rpHeard").hidden = false; q("#rpHeard").textContent = "听到：" + (r.heard + " " + r.interim).trim();
      };
      a.onerror = () => {};
      r.asr = a; r.asrDone = new Promise((res) => { a.onend = res; });
      a.start();
    } catch (e) { r.asr = null; }
  }

  function stopRecording() {
    const r = rec; if (!r) return;
    clearInterval(r.timer); cancelAnimationFrame(r.raf);
    if (r.mr.state !== "inactive") r.mr.stop();
    if (r.asr) try { r.asr.stop(); } catch (e) { /* already stopped */ }
  }

  async function finish(r, mr, chunks) {
    if (!r) return;
    r.stream.getTracks().forEach((t) => t.stop());
    if (r.actx) r.actx.close().catch(() => {});
    rec = null;
    recBtn.classList.remove("on"); recBtn.textContent = "● 开始录音"; q("#rpLive").hidden = true; q("#rpLvl").style.width = "0";
    const dur = (Date.now() - r.t0) / 1000;
    if (!chunks.length || dur < 0.4) { say("没有录到声音，请再试一次。"); return; }
    if (r.asr) await Promise.race([r.asrDone, new Promise((res) => setTimeout(res, 1500))]);
    const heard = (r.heard + " " + r.interim).trim();
    const type = mr.mimeType || chunks[0].type || "audio/webm";
    takes.unshift({ url: URL.createObjectURL(new Blob(chunks, { type })), type, dur, text: r.text, heard, asr: !!r.asr, at: new Date() });
    while (takes.length > MAX_TAKES) URL.revokeObjectURL(takes.pop().url);
    if (!rec) say("");
    renderTakes();
    const a = q("#rpTakes audio"); if (a && dlg.open && !rec && !starting) a.play().catch(() => {});   // hear yourself straight away
  }

  /* ---------- what was heard vs the sentence ---------- */
  const NUM = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
    "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
  const norm = (w) => {
    w = w.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9']/g, "");
    return /^\d+$/.test(w) && +w <= 20 ? NUM[+w] : w;
  };
  // which words of the sentence were heard: longest common subsequence over normalised words
  function compare(target, heard) {
    const words = target.split(/\s+/).filter(Boolean), own = [], t = [];
    words.forEach((w, i) => w.split(/[-–—]/).forEach((p) => { own.push(i); t.push(norm(p)); }));   // "heads-up" is heard as "heads up"
    const H = heard.split(/[\s–—-]+/).map(norm).filter(Boolean);
    const L = Array.from({ length: t.length + 1 }, () => new Array(H.length + 1).fill(0));
    for (let i = t.length - 1; i >= 0; i--) for (let j = H.length - 1; j >= 0; j--)
      L[i][j] = t[i] && t[i] === H[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const ok = new Array(t.length).fill(false);
    for (let i = 0, j = 0; i < t.length && j < H.length;) {
      if (t[i] && t[i] === H[j]) { ok[i] = true; i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
    }
    return words.map((w, i) => ({ w, ok: t.every((p, k) => own[k] !== i || ok[k] || !p) }));
  }
  function clearHeard() { q("#rpHeard").hidden = true; q("#rpHeard").textContent = ""; }

  /* ---------- takes ---------- */
  const takes = [];
  function renderTakes() {
    const ol = q("#rpTakes"); ol.textContent = "";
    q("#rpNone").hidden = takes.length > 0;
    clearHeard();
    takes.forEach((k, i) => {
      const li = document.createElement("li");
      const head = document.createElement("div"); head.className = "rphd";
      const n = document.createElement("b"); n.textContent = `第 ${takes.length - i} 次`;
      const meta = document.createElement("span");
      meta.textContent = `${fmt(k.dur)} · ${k.at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
      head.append(n, meta);
      const said = document.createElement("p"); said.className = "rpsaid";
      if (k.heard) {
        compare(k.text, k.heard).forEach((x) => {
          const s = document.createElement("span"); s.textContent = x.w; if (!x.ok) s.className = "miss";
          said.append(s, " ");
        });
        const h = document.createElement("small"); h.textContent = "识别到：" + k.heard; said.append(h);
      } else {
        said.textContent = k.text;
        if (k.asr) { const h = document.createElement("small"); h.textContent = "没有识别到文字，可以只听录音自己对比。"; said.append(h); }
      }
      const au = document.createElement("audio"); au.controls = true; au.preload = "metadata"; au.src = k.url;
      const bar = document.createElement("div"); bar.className = "rpact";
      const btn = (label, fn) => { const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.onclick = fn; bar.append(b); return b; };
      if (window.speechSynthesis) btn("对比播放", async () => { if (rec || starting) return; hush(); au.currentTime = 0; if (await speak(k.text)) au.play().catch(() => {}); });
      const dl = document.createElement("a"); dl.textContent = "保存"; dl.href = k.url;
      dl.download = `录音练习-${k.at.getHours()}${String(k.at.getMinutes()).padStart(2, "0")}-${takes.length - i}.${/mp4|aac/.test(k.type) ? "m4a" : /ogg/.test(k.type) ? "ogg" : "webm"}`;
      bar.append(dl);
      btn("删除", () => { URL.revokeObjectURL(k.url); takes.splice(takes.indexOf(k), 1); renderTakes(); });
      li.append(head, said, au, bar);
      ol.append(li);
    });
  }

  /* ---------- back-chaining: build the sentence up from its last word ---------- */
  function renderChain() {
    const ol = q("#rpChain"); ol.textContent = "";
    const parts = (sentence().match(/[^.!?]+[.!?]*/g) || []).map((x) => x.trim()).filter(Boolean);   // one chain per sentence
    parts.forEach((p) => {
      const w = p.split(" ");
      for (let k = Math.max(0, w.length - 1); k >= 0; k--) {
        const li = document.createElement("li"), b = document.createElement("button");
        b.type = "button"; b.textContent = w.slice(k).join(" ");
        b.onclick = () => { if (!rec && !starting) { hush(); speak(b.textContent); } };
        li.append(b); ol.append(li);
      }
    });
  }
  renderTakes();
})();
