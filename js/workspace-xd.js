/* ==========================================================
   workspace-xd.js  (loaded on html/work-space.html by auth.js)

   1) A switch at the top: Work Space  <->  Work Space XD
   2) XD = the "exam mode": a soft glowing aura on a colour of your choice, a big focus timer inside it,
      focus waves / white noise as the only music, and an optional clock "tick tock" (made in the browser, no file needed)
   3) After 3 seconds without moving the mouse or touching the screen, everything around fades away
      (sidebar, widgets, logo, buttons). Move the mouse or tap to bring it back.

   It borrows the timer from workspace.js (toggleTimer, resetTimer, the mode tabs), so stars and sessions still count.
   Audio files for the waves go in the audio/waves folder (names are in WAVES below).
   ========================================================== */
(function () {
  "use strict";
  if (window.__wzXd || !/work-space\.html$/.test(location.pathname)) { return; }
  window.__wzXd = true;

  var KEY = "whimzyy-xd";
  var IDLE_MS = 3000;

  /* the focus sounds: put these files in audio/waves/ */
  var WAVES = [
    { name: "Alpha waves · calm focus",         src: "../audio/waves/alpha-waves.mp3" },
    { name: "Beta waves · alert studying",      src: "../audio/waves/beta-waves.mp3" },
    { name: "Gamma waves · deep concentration", src: "../audio/waves/gamma-waves.mp3" },
    { name: "Theta waves · memory & calm",      src: "../audio/waves/theta-waves.mp3" },
    { name: "White noise",                      src: "../audio/waves/white-noise.mp3" },
    { name: "Pink noise",                       src: "../audio/waves/pink-noise.mp3" },
    { name: "Brown noise",                      src: "../audio/waves/brown-noise.mp3" }
  ];
  var BG_PRESETS = ["#14070b", "#000000", "#0b1020", "#0e1a14", "#1b1030", "#2a0a12"];
  var AURA_PRESETS = ["#F2B83D", "#ff6b8b", "#6ea8ff", "#9b7bff", "#5ee6b0", "#ffffff"];

  var st = { on: false, bg: "#14070b", aura: "#F2B83D", wave: -1, vol: 60, tick: false };
  try { var saved = JSON.parse(localStorage.getItem(KEY)); if (saved && typeof saved === "object") { Object.keys(st).forEach(function (k) { if (saved[k] !== undefined) { st[k] = saved[k]; } }); } } catch (e) { /* ignore */ }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* ignore */ } }

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) { n.className = cls; } if (text != null) { n.textContent = text; } return n; }
  function hexOk(h) { return /^#[0-9a-f]{6}$/i.test(h); }
  function rgba(hex, a) { var n = parseInt(hex.slice(1), 16); return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")"; }

  /* ---------- styles ---------- */
  var css = el("style");
  css.textContent = [
    /* the switch */
    ".xd-switch{all:unset;box-sizing:border-box;position:fixed;top:18px;left:50%;transform:translateX(-50%);z-index:60;display:flex;align-items:center;gap:10px;padding:8px 16px;border-radius:999px;cursor:pointer;",
    "  background:color-mix(in srgb,var(--bg,#1F0508) 60%,transparent);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);border:1px solid rgba(243,231,211,.25);color:var(--warm-beige,#F3E7D3);",
    "  font:700 14px \"DM Sans\",Arial,sans-serif;transition:opacity .6s}",
    ".xd-switch:focus-visible{outline:3px solid var(--gold,#F2B83D);outline-offset:2px}",
    ".xd-switch .xd-lab{opacity:.6;transition:opacity .2s,color .2s}",
    "body:not(.xd-on) .xd-switch .xd-l1,body.xd-on .xd-switch .xd-l2{opacity:1;color:var(--gold,#F2B83D)}",
    ".xd-track{position:relative;width:46px;height:26px;border-radius:999px;background:rgba(255,255,255,.2);flex:0 0 auto;transition:background .2s}",
    ".xd-track::after{content:\"\";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:transform .2s,background .2s}",
    "body.xd-on .xd-track{background:var(--gold,#F2B83D)}body.xd-on .xd-track::after{transform:translateX(20px);background:var(--bg,#1F0508)}",
    ".vibe-play{top:74px!important}",

    /* the XD scene */
    ".xd{position:fixed;inset:0;z-index:30;display:none;padding-bottom:96px;box-sizing:border-box;align-items:center;justify-content:center;overflow:hidden;background:var(--xd-bg,#14070b);transition:background .4s}",
    "body.xd-on .xd{display:flex}",
    "body.xd-on .ws-sidebar,body.xd-on .widgets,body.xd-on .vibe-play{display:none!important}",
    ".xd-aura{position:absolute;left:50%;top:calc(50% - 48px);width:min(104vh,104vw);height:min(104vh,104vw);transform:translate(-50%,-50%);border-radius:50%;pointer-events:none;",
    "  background:radial-gradient(circle,var(--xd-a90,rgba(242,184,61,.9)) 0%,var(--xd-a55,rgba(242,184,61,.55)) 28%,var(--xd-a22,rgba(242,184,61,.22)) 52%,transparent 72%);filter:blur(18px);animation:xdBreathe 9s ease-in-out infinite}",
    ".xd-aura.two{width:min(70vh,70vw);height:min(70vh,70vw);filter:blur(10px);animation-duration:7s;animation-delay:-3s;opacity:.85}",
    "@keyframes xdBreathe{0%,100%{transform:translate(-50%,-50%) scale(.94);opacity:.8}50%{transform:translate(-50%,-50%) scale(1.06);opacity:1}}",
    "@media (prefers-reduced-motion:reduce){.xd-aura{animation:none}}",
    ".xd-clock{position:relative;z-index:2;display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center;color:#fff;text-shadow:0 2px 24px rgba(0,0,0,.45)}",
    ".xd-phase{margin:0;font:700 clamp(14px,2vw,20px) \"DM Sans\",Arial,sans-serif;letter-spacing:.18em;text-transform:uppercase;opacity:.9}",
    ".xd-time{margin:0;font:800 clamp(64px,13vw,170px)/1 \"Bricolage Grotesque\",Arial,sans-serif;font-variant-numeric:tabular-nums;letter-spacing:.02em}",
    ".xd-btns{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:6px;transition:opacity .6s}",
    ".xd-b{all:unset;box-sizing:border-box;cursor:pointer;padding:10px 24px;border-radius:999px;font:800 15px \"DM Sans\",Arial,sans-serif;background:rgba(0,0,0,.35);color:#fff;border:2px solid rgba(255,255,255,.7);text-shadow:none}",
    ".xd-b.solid{background:#fff;color:#14070b}.xd-b:hover{filter:brightness(1.12)}",
    ".xd-b:focus-visible,.xd-pill:focus-visible,.xd-dockb:focus-visible,.xd-sw:focus-visible{outline:3px solid var(--gold,#F2B83D);outline-offset:2px}",
    ".xd-modes{display:flex;gap:6px;transition:opacity .6s}",
    ".xd-pill{all:unset;box-sizing:border-box;cursor:pointer;padding:6px 16px;border-radius:999px;font:700 13px \"DM Sans\",Arial,sans-serif;border:1px solid rgba(255,255,255,.5);color:#fff;background:rgba(0,0,0,.25)}",
    ".xd-pill.on{background:#fff;color:#14070b}",
    ".xd-mins{display:flex;gap:10px;font:600 13px \"DM Sans\",Arial,sans-serif;align-items:center;transition:opacity .6s}",
    ".xd-mins input{width:60px;padding:5px 8px;border-radius:10px;border:1px solid rgba(255,255,255,.5);background:rgba(0,0,0,.3);color:#fff;font:inherit;text-align:center}",

    /* the dock at the bottom */
    ".xd-dock{position:fixed;left:50%;bottom:calc(var(--tabbar-h,0px) + 2px);transform:translateX(-50%);z-index:50;display:none;gap:8px;padding:6px 8px;border-radius:999px;",
    "  background:color-mix(in srgb,var(--bg,#1F0508) 62%,transparent);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);border:1px solid rgba(243,231,211,.22);transition:opacity .6s}",
    "body.xd-on .xd-dock{display:flex}",
    ".xd-ico{width:38px;height:38px;object-fit:contain;flex:0 0 auto}",
    ".xd-dockb{all:unset;box-sizing:border-box;cursor:pointer;display:inline-flex;align-items:center;gap:8px;padding:6px 20px 6px 14px;border-radius:999px;font:700 17px \"DM Sans\",Arial,sans-serif;color:var(--warm-beige,#F3E7D3);white-space:nowrap}",
    ".xd-dockb:hover,.xd-dockb[aria-expanded=\"true\"],.xd-dockb[aria-pressed=\"true\"]{background:var(--gold,#F2B83D);color:var(--bg,#1F0508)}",
    ".xd-pop{position:fixed;left:50%;bottom:calc(var(--tabbar-h,0px) + 78px);transform:translateX(-50%);z-index:55;width:min(380px,calc(100vw - 24px));max-height:60vh;overflow:auto;box-sizing:border-box;padding:16px 18px;border-radius:20px;",
    "  background:color-mix(in srgb,var(--bg,#1F0508) 82%,transparent);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);border:1px solid rgba(243,231,211,.25);color:var(--warm-beige,#F3E7D3);font:500 14px \"DM Sans\",Arial,sans-serif;transition:opacity .6s}",
    ".xd-pop[hidden]{display:none}",
    ".xd-pop h2{margin:0 0 10px;font-size:17px;color:var(--gold,#F2B83D)}",
    ".xd-pop h3{margin:12px 0 6px;font-size:13px;opacity:.85;font-weight:700}",
    ".xd-sws{display:flex;gap:8px;align-items:center;flex-wrap:wrap}",
    ".xd-sw{all:unset;box-sizing:border-box;cursor:pointer;width:30px;height:30px;border-radius:50%;border:2px solid rgba(255,255,255,.5)}",
    ".xd-sw.on{border-color:#fff;box-shadow:0 0 0 3px var(--gold,#F2B83D)}",
    ".xd-pop input[type=color]{width:42px;height:34px;padding:0;border:2px solid rgba(255,255,255,.6);border-radius:10px;background:none;cursor:pointer}",
    ".xd-opt{display:flex;gap:10px;align-items:center;padding:7px 4px;cursor:pointer;border-radius:10px}.xd-opt:hover{background:rgba(255,255,255,.08)}",
    ".xd-opt input{accent-color:var(--gold,#F2B83D)}",
    ".xd-note{margin:8px 0 0;font-size:12px;opacity:.85;min-height:1em}",
    ".xd-pop label.xd-vol{display:flex;flex-direction:column;gap:4px;margin-top:10px}",

    /* idle: everything around fades away after 3 seconds */
    ".ws-sidebar,.widgets,.brand,.star-pill.floating,.vibe-play,.xd-switch,.xd-dock,.xd-pop,.xd-btns,.xd-modes,.xd-mins{transition:opacity .6s}",
    "body.ws-idle .ws-sidebar,body.ws-idle .widgets,body.ws-idle .brand,body.ws-idle .star-pill.floating,body.ws-idle .vibe-play,body.ws-idle .xd-switch,",
    "body.ws-idle .xd-dock,body.ws-idle .xd-pop,body.ws-idle .xd-btns,body.ws-idle .xd-modes,body.ws-idle .xd-mins,body.ws-idle .auth-btn.floating{opacity:0;pointer-events:none}",
    "body.ws-idle{cursor:none}",

    /* phones and tablets */
    "@media (max-width:820px),(hover:none) and (pointer:coarse) and (max-width:1100px){",
    "  .xd-switch{top:10px;padding:6px 12px;font-size:12px;gap:8px}",
    "  .vibe-play{top:58px!important}",
    "  .xd-dock{width:calc(100vw - 20px);justify-content:space-between;gap:2px;padding:6px}.xd-dockb{padding:6px 10px;font-size:13px;gap:6px}.xd-ico{width:30px;height:30px}",
    "  .xd-time{font-size:clamp(56px,22vw,110px)}",
    "}",
    /* short screens (a phone turned sideways) */
    "@media (max-height:520px){",
    "  .xd-clock{gap:5px}.xd-time{font-size:clamp(44px,26vh,110px)}.xd-phase{font-size:12px}",
    "  .xd-b{padding:7px 18px;font-size:13px}.xd-pill{padding:4px 12px;font-size:12px}.xd-mins{font-size:12px}.xd-mins input{width:50px;padding:3px 6px}",
    "  .xd-clock{margin-top:-30px}.xd-dock{bottom:calc(var(--tabbar-h,0px) + 6px)}.xd-pop{bottom:calc(var(--tabbar-h,0px) + 66px);max-height:50vh}.xd{padding-bottom:60px}.xd-aura{top:calc(50% - 30px)}",
    "}"
  ].join("\n");
  document.head.appendChild(css);

  /* ---------- build the XD scene ---------- */
  var body = document.body;
  var sw = el("button", "xd-switch"); sw.type = "button"; sw.setAttribute("role", "switch"); sw.setAttribute("aria-checked", "false"); sw.title = "Switch between Work Space and Work Space XD (exam mode)";
  sw.appendChild(el("span", "xd-lab xd-l1", "Work Space")); sw.appendChild(el("span", "xd-track")); sw.appendChild(el("span", "xd-lab xd-l2", "XD"));

  var scene = el("div", "xd"); scene.setAttribute("aria-label", "Work Space XD");
  scene.appendChild(el("div", "xd-aura")); scene.appendChild(el("div", "xd-aura two"));
  var clock = el("div", "xd-clock");
  var phaseP = el("p", "xd-phase", "Stopwatch"), timeP = el("p", "xd-time", "00:00");
  var modes = el("div", "xd-modes");
  var mSw = el("button", "xd-pill on", "Stopwatch"), mPo = el("button", "xd-pill", "Pomodoro");
  mSw.type = mPo.type = "button"; modes.appendChild(mSw); modes.appendChild(mPo);
  var mins = el("div", "xd-mins"); mins.hidden = true;
  var lS = el("label", "", "Study "), iS = el("input"), lB = el("label", "", "Break "), iB = el("input");
  iS.type = iB.type = "number"; iS.min = iB.min = "1"; iS.max = "180"; iB.max = "60";
  lS.appendChild(iS); lB.appendChild(iB); mins.appendChild(lS); mins.appendChild(lB);
  var btns = el("div", "xd-btns");
  var go = el("button", "xd-b solid", "Start"), rs = el("button", "xd-b", "Reset");
  go.type = rs.type = "button"; btns.appendChild(go); btns.appendChild(rs);
  clock.appendChild(phaseP); clock.appendChild(timeP); clock.appendChild(btns); clock.appendChild(modes); clock.appendChild(mins);
  scene.appendChild(clock);

  var dock = el("div", "xd-dock");
  function dockBtn(icon, label) {
    var b = el("button", "xd-dockb"), im = el("img", "xd-ico"); im.src = "../stickers/" + icon; im.alt = ""; im.setAttribute("aria-hidden", "true");
    b.appendChild(im); b.appendChild(el("span", "", label)); return b;
  }
  var bColors = dockBtn("metime-lights.png", "Colours"), bWaves = dockBtn("ws-music.png", "Waves"), bTick = dockBtn("ws-timer.png", "Tick");
  [bColors, bWaves].forEach(function (b) { b.type = "button"; b.setAttribute("aria-expanded", "false"); });
  bTick.type = "button"; bTick.setAttribute("aria-pressed", "false");
  dock.appendChild(bColors); dock.appendChild(bWaves); dock.appendChild(bTick);

  var popColors = el("div", "xd-pop"); popColors.hidden = true;
  var popWaves = el("div", "xd-pop"); popWaves.hidden = true;

  /* colours popover */
  popColors.appendChild(el("h2", "", "Colours"));
  function colorRow(title, presets, key) {
    popColors.appendChild(el("h3", "", title));
    var row = el("div", "xd-sws"), swatches = [];
    var pick = el("input"); pick.type = "color"; pick.setAttribute("aria-label", title + " (pick any colour)");
    presets.forEach(function (c) {
      var b = el("button", "xd-sw"); b.type = "button"; b.style.background = c; b.setAttribute("aria-label", title + " " + c);
      b.addEventListener("click", function () { set(c); });
      swatches.push(b); row.appendChild(b);
    });
    row.appendChild(pick);
    function set(c) { st[key] = c; save(); paintColors(); }
    pick.addEventListener("input", function () { if (hexOk(pick.value)) { set(pick.value); } });
    popColors.appendChild(row);
    return function () { pick.value = st[key]; swatches.forEach(function (b, i) { b.classList.toggle("on", presets[i].toLowerCase() === String(st[key]).toLowerCase()); }); };
  }
  var syncBg = colorRow("Background", BG_PRESETS, "bg"), syncAura = colorRow("Aura (the glowing circle)", AURA_PRESETS, "aura");
  function paintColors() {
    if (!hexOk(st.bg)) { st.bg = "#14070b"; } if (!hexOk(st.aura)) { st.aura = "#F2B83D"; }
    scene.style.setProperty("--xd-bg", st.bg);
    scene.style.setProperty("--xd-a90", rgba(st.aura, .9)); scene.style.setProperty("--xd-a55", rgba(st.aura, .55)); scene.style.setProperty("--xd-a22", rgba(st.aura, .22));
    syncBg(); syncAura();
  }

  /* waves popover */
  var wave = new Audio(); wave.loop = true; wave.preload = "none";
  popWaves.appendChild(el("h2", "", "Focus waves"));
  var radios = [];
  var noneLab = el("label", "xd-opt"), noneR = el("input"); noneR.type = "radio"; noneR.name = "xdwave"; noneLab.appendChild(noneR); noneLab.appendChild(el("span", "", "None (silence)"));
  popWaves.appendChild(noneLab);
  WAVES.forEach(function (w, i) {
    var lab = el("label", "xd-opt"), r = el("input"); r.type = "radio"; r.name = "xdwave";
    lab.appendChild(r); lab.appendChild(el("span", "", w.name)); popWaves.appendChild(lab); radios.push(r);
    r.addEventListener("change", function () { chooseWave(i); });
  });
  noneR.addEventListener("change", function () { chooseWave(-1); });
  var volL = el("label", "xd-vol", "Volume"), volI = el("input"); volI.type = "range"; volI.min = "0"; volI.max = "100"; volL.appendChild(volI); popWaves.appendChild(volL);
  var waveNote = el("p", "xd-note", ""); popWaves.appendChild(waveNote);
  popWaves.appendChild(el("p", "xd-note", "Alpha, beta and gamma waves work best with headphones."));

  function masterVol() { try { return (typeof loadVolumes === "function" ? loadVolumes().master : 100) / 100; } catch (e) { return 1; } }
  function applyVol() { wave.volume = Math.max(0, Math.min(1, (st.vol / 100) * masterVol())); }
  function chooseWave(i) {
    st.wave = i; save(); waveNote.textContent = "";
    if (i < 0) { wave.pause(); wave.removeAttribute("src"); wave.load(); return; }
    wave.src = WAVES[i].src; applyVol();
    wave.play().catch(function (e) { if (e && e.name !== "AbortError") { waveNote.textContent = "Couldn't play this one. Add the file " + WAVES[i].src.replace("../", "") + " to your site."; } });
  }
  volI.addEventListener("input", function () { st.vol = Number(volI.value); save(); applyVol(); });
  wave.addEventListener("error", function () { if (st.wave >= 0) { waveNote.textContent = "That file isn't added yet: " + WAVES[st.wave].src.replace("../", ""); } });

  /* the tick tock: a short click made with the browser's own audio, once a second while the timer runs */
  var actx = null, tickFlip = false, tickTimer = null;
  function ctx() {
    if (!actx) { var AC = window.AudioContext || window.webkitAudioContext; if (!AC) { return null; } try { actx = new AC(); } catch (e) { return null; } }
    if (actx.state === "suspended") { actx.resume().catch(function () {}); }
    return actx;
  }
  function tickSound() {
    var c = ctx(); if (!c) { return; }
    var len = Math.floor(c.sampleRate * 0.04), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) { d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 6); }
    var src = c.createBufferSource(); src.buffer = buf;
    var f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = tickFlip ? 1300 : 2000; f.Q.value = 3;
    var g = c.createGain(); g.gain.value = 1.6 * Math.max(.15, masterVol());
    src.connect(f); f.connect(g); g.connect(c.destination); src.start();
    tickFlip = !tickFlip;
  }
  function timerRunning() { try { return typeof running !== "undefined" && running; } catch (e) { return false; } }
  function syncTick() {
    clearInterval(tickTimer); tickTimer = null;
    if (st.on && st.tick) { tickTimer = setInterval(function () { if (timerRunning() && !document.hidden) { tickSound(); } }, 1000); }
  }

  /* ---------- timer: shows and drives the one from workspace.js ---------- */
  var mirror = null;
  function readTimer() {
    var d = document.getElementById("timerDisplay"), p = document.getElementById("timerPhase"), t = document.getElementById("timerToggle");
    if (d) { timeP.textContent = d.textContent; document.title = (st.on ? d.textContent + " · " : "") + "Whimzyy - Work Space"; }
    if (p) { phaseP.textContent = p.textContent; }
    if (t) { go.textContent = t.textContent; }
    var po = !document.getElementById("pomoSettings").hidden;
    mSw.classList.toggle("on", !po); mPo.classList.toggle("on", po); mins.hidden = !po;
  }
  function tabClick(mode) { var t = document.querySelector('.mode-tab[data-mode="' + mode + '"]'); if (t) { t.click(); } readTimer(); }
  go.addEventListener("click", function () { if (typeof toggleTimer === "function") { toggleTimer(); } readTimer(); ctx(); });
  rs.addEventListener("click", function () { if (typeof resetTimer === "function") { resetTimer(); } readTimer(); });
  mSw.addEventListener("click", function () { tabClick("stopwatch"); });
  mPo.addEventListener("click", function () { tabClick("pomodoro"); });
  function minsChange(input, id) { var real = document.getElementById(id); if (real && Number(input.value) >= 1) { real.value = input.value; real.dispatchEvent(new Event("change")); } }
  iS.addEventListener("change", function () { minsChange(iS, "studyMin"); });
  iB.addEventListener("change", function () { minsChange(iB, "breakMin"); });

  /* ---------- popovers ---------- */
  function closePops() {
    popColors.hidden = popWaves.hidden = true; bColors.setAttribute("aria-expanded", "false"); bWaves.setAttribute("aria-expanded", "false");
  }
  function togglePop(pop, btn) {
    var was = !pop.hidden; closePops();
    if (!was) { pop.hidden = false; btn.setAttribute("aria-expanded", "true"); }
  }
  bColors.addEventListener("click", function (e) { e.stopPropagation(); togglePop(popColors, bColors); });
  bWaves.addEventListener("click", function (e) { e.stopPropagation(); togglePop(popWaves, bWaves); });
  bTick.addEventListener("click", function () {
    st.tick = !st.tick; save(); bTick.setAttribute("aria-pressed", st.tick ? "true" : "false"); bTick.lastChild.textContent = st.tick ? "Tick on" : "Tick";
    if (st.tick) { ctx(); tickSound(); }
    syncTick();
  });
  document.addEventListener("click", function (e) { if (!e.target.closest(".xd-pop") && !e.target.closest(".xd-dock")) { closePops(); } });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") { closePops(); } });

  /* ---------- switch between Work Space and XD ---------- */
  var resumed = [];          // the normal ambience/music that was playing, so it comes back when you leave XD
  function radiosOf(id) { return Array.prototype.slice.call(document.querySelectorAll("#" + id + " input[type=radio]")); }
  function pauseNormalSound() {
    resumed = [];
    ["ambienceOptions", "musicOptions"].forEach(function (id) {
      var rs = radiosOf(id), cur = rs.findIndex(function (r) { return r.checked; });
      if (cur > 0) { resumed.push({ rs: rs, i: cur }); }
      if (rs[0]) { rs[0].checked = true; rs[0].dispatchEvent(new Event("change")); }   // "None" stops it
    });
  }
  function resumeNormalSound() {
    resumed.forEach(function (o) { o.rs[o.i].checked = true; o.rs[o.i].dispatchEvent(new Event("change")); });
    resumed = [];
  }
  function setMode(on, fromClick) {
    st.on = !!on; save();
    body.classList.toggle("xd-on", st.on);
    sw.setAttribute("aria-checked", st.on ? "true" : "false");
    var v = document.getElementById("bgVideo");
    closePops();
    if (st.on) {
      paintColors(); readTimer();
      if (v) { v.pause(); }
      pauseNormalSound();
      var d = document.getElementById("vibePlay"); if (d) { d.hidden = true; }
      if (fromClick && st.wave >= 0) { chooseWave(st.wave); }
      mirror = setInterval(readTimer, 250);
    } else {
      clearInterval(mirror); mirror = null; document.title = "Whimzyy - Work Space";
      wave.pause();
      if (v) { v.play().catch(function () {}); }
      if (fromClick) { resumeNormalSound(); }
    }
    syncTick();
  }
  sw.addEventListener("click", function () { setMode(!st.on, true); ctx(); });

  /* ---------- idle: hide everything around after 3 seconds ---------- */
  var idleTimer = null;
  function busy() {
    if (document.querySelector(".side-item.open") || document.querySelector("dialog[open]")) { return true; }
    var a = document.activeElement;
    return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== "range" && a.type !== "radio" && a.type !== "checkbox" && a.type !== "color" && (a.closest(".widgets") || a.closest(".xd-mins") || a.closest(".ws-sidebar")));
  }
  function wake() {
    body.classList.remove("ws-idle");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () {
      if (busy()) { wake(); return; }
      closePops(); body.classList.add("ws-idle");
    }, IDLE_MS);
  }
  ["mousemove", "mousedown", "keydown", "touchstart", "wheel", "pointerdown"].forEach(function (ev) { window.addEventListener(ev, wake, { passive: true }); });

  /* ---------- go ---------- */
  function init() {
    body.appendChild(scene); body.appendChild(dock); body.appendChild(popColors); body.appendChild(popWaves); body.appendChild(sw);
    var s = document.getElementById("studyMin"), b = document.getElementById("breakMin"); if (s) { iS.value = s.value; } if (b) { iB.value = b.value; }
    volI.value = st.vol; applyVol(); paintColors();
    if (st.wave >= 0 && radios[st.wave]) { radios[st.wave].checked = true; wave.src = WAVES[st.wave].src; } else { noneR.checked = true; }
    bTick.setAttribute("aria-pressed", st.tick ? "true" : "false"); bTick.lastChild.textContent = st.tick ? "Tick on" : "Tick";
    if (st.on) { setMode(true, false); }
    wake();
  }
  // workspace.js defines the timer; wait for it (it loads at the end of the page)
  var tries = 0;
  (function ready() {
    if (document.body && document.getElementById("timerDisplay") && typeof toggleTimer === "function") { init(); return; }
    if (++tries > 100) { if (document.body) { init(); } return; }
    setTimeout(ready, 100);
  })();
})();
