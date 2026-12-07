/* ==========================================================
   metime.js  (loaded by html/wellness.html, after wellness.js)

   "Me Time": a full-screen room the user makes their own.
   - a background (video, soft colours or their own photo)
   - music: paste a Spotify / YouTube / SoundCloud link (or any other link)
   - as many sticky notes as they want (double-click anywhere to add one)
   - ambience sounds, a time-for-me timer, lighting (dim, warm, vignette, fireflies)

   Everything is saved in this browser (localStorage), nothing is sent anywhere.
   All the pieces of the room are built here, so wellness.html only needs the card with id="metimeOpen".
   ========================================================== */
(function () {
  var openBtn = document.getElementById("metimeOpen");
  if (!openBtn) { return; }

  var KEY = "whimzyy-metime-v1";
  var PHOTO_KEY = "whimzyy-metime-photo";
  var LOG_KEY = "whimzyy-metime-log";

  /* ---------- the lists (same files as the Vibe and Work Space pages) ---------- */
  // dark and gothic colours (each one clearly different from the others)
  var GRADIENTS = [
    { title: "Velvet Wine",       css: "linear-gradient(160deg, #5A0F1E, #1a0408)" },
    { title: "Raven's Nest",      css: "linear-gradient(160deg, #2b2b33, #08080b)" },
    { title: "Midnight Ink",      css: "linear-gradient(160deg, #1c2748, #070a18)" },
    { title: "Dark Academia",     css: "linear-gradient(160deg, #46322a, #100a08)" },
    { title: "Blackcurrant Noir", css: "linear-gradient(160deg, #3d1b4f, #0d0615)" },
    { title: "Dusk Orchid",       css: "linear-gradient(160deg, #6a2f66, #1d0b20)" }
  ];
  // soothing effects in the room (the user switches each one on or off in the Lights panel)
  var FX = [
    { id: "flies",   icon: "✨", name: "Fireflies" },
    { id: "stars",   icon: "⭐", name: "Twinkling stars" },
    { id: "petals",  icon: "🌸", name: "Falling petals" },
    { id: "snow",    icon: "❄️", name: "Soft snow" },
    { id: "bubbles", icon: "🫧", name: "Floating bubbles" },
    { id: "fog",     icon: "🌫️", name: "Drifting mist" },
    { id: "aurora",  icon: "🌌", name: "Aurora glow" },
    { id: "candle",  icon: "🕯️", name: "Candle flicker" }
  ];
  var SOUNDS = [
    { id: "rain", name: "Rain", src: "../audio/ambience/rain.mp3" },
    { id: "fire", name: "Fireplace", src: "../audio/ambience/fireplace.mp3" },
    { id: "birds", name: "Birds", src: "../audio/ambience/birds.mp3" },
    { id: "bells", name: "Church bells", src: "../audio/ambience/church bells.mp3" },
    { id: "keys", name: "Keyboard", src: "../audio/ambience/keyboard sounds.mp3" }
  ];
  var NOTE_COLORS = [
    { bg: "#F7E7A9", ink: "#3a2a00" },   // butter
    { bg: "#F6C6A8", ink: "#4a2410" },   // peach
    { bg: "#F4B8C6", ink: "#4a1424" },   // rose
    { bg: "#BFE3C8", ink: "#143a24" },   // mint
    { bg: "#BCD6F2", ink: "#14284a" }    // sky
  ];

  /* ---------- saved state ---------- */
  var defaults = {
    bg: { type: "gradient", i: 0 },
    dim: 0.1, warm: 0.2, vignette: true, fx: { flies: true },
    amb: {}, myColors: [], notes: [], players: [], hideNotes: false, z: 10, seenHint: false
  };
  var state = load();

  function load() {
    var s = {};
    try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { s = {}; }
    var out = {};
    Object.keys(defaults).forEach(function (k) { out[k] = s[k] !== undefined ? s[k] : defaults[k]; });
    if (s.flies === false && !s.fx) { out.fx = {}; }                 // first version had one on/off switch for fireflies
    if (!out.fx || typeof out.fx !== "object") { out.fx = { flies: true }; }
    if (!Array.isArray(out.myColors)) { out.myColors = []; }
    if (!Array.isArray(out.notes)) { out.notes = []; }
    if (!Array.isArray(out.players)) { out.players = []; }
    return out;
  }
  var saveTimer = null;
  function save(now) {
    clearTimeout(saveTimer);
    function write() {
      try { localStorage.setItem(KEY, JSON.stringify(state)); }
      catch (e) { toast("Could not save: this browser's storage is full."); }
    }
    if (now) { write(); } else { saveTimer = setTimeout(write, 300); }
  }

  /* ---------- little helpers ---------- */
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text !== undefined) { n.textContent = text; }
    return n;
  }
  // an icon from the stickers folder (stickers/<file>.png); until the picture exists, the emoji shows instead
  function ico(file, emoji, cls) {
    var span = el("span", cls || "mt-ico");
    var img = document.createElement("img");
    img.alt = ""; img.className = "mt-ico-img"; img.src = "../stickers/" + file + ".png";
    img.addEventListener("error", function () { span.textContent = emoji; });
    span.appendChild(img);
    return span;
  }
  function uid() { return "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function clamp(v, a, b) { return Math.min(Math.max(v, a), b); }
  function todayKey() { var d = new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function hms(sec) { return pad(Math.floor(sec / 3600)) + ":" + pad(Math.floor(sec % 3600 / 60)) + ":" + pad(Math.floor(sec % 60)); }
  function nice(sec) {
    var m = Math.round(sec / 60);
    if (m < 1) { return "less than a minute"; }
    if (m < 60) { return m + " min"; }
    return Math.floor(m / 60) + "h " + (m % 60) + "m";
  }
  function masterVolume() {
    try { var v = JSON.parse(localStorage.getItem("whimzyy-volumes")); return v && typeof v.master === "number" ? v.master / 100 : 1; }
    catch (e) { return 1; }
  }
  function readLog() { try { return JSON.parse(localStorage.getItem(LOG_KEY)) || {}; } catch (e) { return {}; } }

  /* ---------- the room (built the first time it opens) ---------- */
  var room, bgLayer, warmLayer, vignetteLayer, dimLayer, fliesLayer, widgetLayer;
  var fxLayers = {};
  var topbar, dock, panelBox, toastEl, timerText, timerBtn, todayText;
  var built = false, isOpen = false, openPanel = null, lastFocus = null;
  var idleTimer = null, tick = null, sessionSecs = 0, paused = false;
  var audios = {};

  function build() {
    built = true;
    room = el("div", "mt-room");
    room.id = "metimeRoom";
    room.setAttribute("role", "dialog");
    room.setAttribute("aria-modal", "true");
    room.setAttribute("aria-label", "Me Time room");
    room.hidden = true;

    bgLayer = el("div", "mt-bg");
    warmLayer = el("div", "mt-warm");
    vignetteLayer = el("div", "mt-vignette");
    dimLayer = el("div", "mt-dim");
    fliesLayer = el("div", "mt-flies");
    widgetLayer = el("div", "mt-widgets");

    /* top bar */
    topbar = el("div", "mt-top");
    var exit = el("button", "mt-btn mt-exit", "✕ Leave");
    exit.type = "button";
    exit.addEventListener("click", close);
    var title = el("div", "mt-title", "Me Time");
    var right = el("div", "mt-top-right");
    var timerBox = el("div", "mt-timer");
    timerText = el("span", "mt-timer-text", "00:00:00");
    timerBtn = el("button", "mt-mini", "Pause");
    timerBtn.type = "button";
    timerBtn.addEventListener("click", function () {
      paused = !paused;
      timerBtn.textContent = paused ? "Resume" : "Pause";
    });
    todayText = el("span", "mt-today", "");
    timerBox.append(timerText, timerBtn, todayText);
    var fs = el("button", "mt-btn mt-icon", "⛶");
    fs.type = "button"; fs.title = "Full screen"; fs.setAttribute("aria-label", "Full screen");
    fs.addEventListener("click", function () {
      if (document.fullscreenElement) { document.exitFullscreen(); }
      else if (room.requestFullscreen) { room.requestFullscreen().catch(function () {}); }
    });
    right.append(timerBox, fs);
    topbar.append(exit, title, right);

    /* dock */
    dock = el("div", "mt-dock");
    [
      ["music", "🎵", "Music", "metime-music"],
      ["sounds", "🌧️", "Sounds", "metime-sounds"],
      ["notes", "📝", "Notes", "metime-notes"],
      ["bg", "🖼️", "Background", "metime-bg"],
      ["lights", "💡", "Lights", "metime-lights"]
    ].forEach(function (d) {
      var b = el("button", "mt-dock-btn");
      b.type = "button";
      b.setAttribute("data-panel", d[0]);
      b.title = d[2]; b.setAttribute("aria-label", d[2]);
      b.append(ico(d[3], d[1], "mt-dock-ico"), el("span", "mt-dock-lbl", d[2]));
      b.addEventListener("click", function (e) { e.stopPropagation(); togglePanel(d[0]); });
      dock.appendChild(b);
    });
    panelBox = el("div", "mt-panel");
    panelBox.hidden = true;
    panelBox.addEventListener("click", function (e) { e.stopPropagation(); });
    toastEl = el("div", "mt-toast");
    toastEl.setAttribute("aria-live", "polite");

    room.append(bgLayer, warmLayer, vignetteLayer, dimLayer, fliesLayer, widgetLayer, topbar, panelBox, dock, toastEl);
    document.body.appendChild(room);

    /* double-click on the empty room = a new sticky note right there */
    room.addEventListener("dblclick", function (e) {
      if (e.target !== room && e.target !== widgetLayer && e.target !== bgLayer && e.target !== fliesLayer) { return; }
      var r = room.getBoundingClientRect(), z = scale();
      addNote((e.clientX - r.left) / z - 90, (e.clientY - r.top) / z - 20);
    });
    room.addEventListener("click", function () { closePanel(); });

    /* the controls fade away when the mouse rests (so the room feels like a room) */
    ["pointermove", "pointerdown", "keydown", "touchstart"].forEach(function (ev) {
      room.addEventListener(ev, wake, { passive: true });
    });

    document.addEventListener("keydown", function (e) {
      if (!isOpen) { return; }
      if (e.key === "Escape") {
        if (document.fullscreenElement) { return; }
        var a = document.activeElement;
        if (a && (a.tagName === "TEXTAREA" || a.tagName === "INPUT")) { a.blur(); return; }
        if (openPanel) { closePanel(); } else { close(); }
      }
    });

    makeFx();
  }

  /* how much bigger than normal the page is drawn (the site zooms itself on very big screens) */
  function scale() {
    var w = room.offsetWidth;
    return w ? (room.getBoundingClientRect().width / w) || 1 : 1;
  }

  function wake() {
    room.classList.remove("mt-idle");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () {
      var a = document.activeElement;
      if (openPanel || (a && (a.tagName === "TEXTAREA" || a.tagName === "INPUT"))) { wake(); return; }
      room.classList.add("mt-idle");
    }, 3500);
  }

  /* ---------- open and close ---------- */
  function open() {
    if (!built) { build(); }
    lastFocus = document.activeElement;
    room.hidden = false;
    isOpen = true;
    document.documentElement.classList.add("mt-lock");
    applyAll();
    renderWidgets();
    startSounds();
    sessionSecs = 0; paused = false;
    timerBtn.textContent = "Pause";
    updateTimer();
    tick = setInterval(function () { if (!paused) { sessionSecs++; updateTimer(); } }, 1000);
    wake();
    requestAnimationFrame(function () { room.classList.add("mt-in"); });
    var exit = room.querySelector(".mt-exit");
    if (exit) { exit.focus({ preventScroll: true }); }
    if (!state.seenHint) {
      state.seenHint = true; save();
      setTimeout(function () { toast("Tip: double-click anywhere to add a sticky note."); }, 700);
    }
  }

  function close() {
    if (!isOpen) { return; }
    isOpen = false;
    closePanel();
    clearInterval(tick);
    if (document.fullscreenElement && document.exitFullscreen) { document.exitFullscreen().catch(function () {}); }
    // add this visit to today's total
    if (sessionSecs >= 5) {
      var log = readLog(), k = todayKey();
      log[k] = (log[k] || 0) + sessionSecs;
      try { localStorage.setItem(LOG_KEY, JSON.stringify(log)); } catch (e) {}
    }
    var spent = sessionSecs;
    room.classList.remove("mt-in");
    fadeOutSounds();
    save(true);
    setTimeout(function () {
      room.hidden = true;
      widgetLayer.textContent = "";                // this also stops any music players
      document.documentElement.classList.remove("mt-lock");
      if (lastFocus && lastFocus.focus) { lastFocus.focus({ preventScroll: true }); }
      showSummary(spent);
    }, 380);
  }

  // the little "you spent X on you" line on the Wellness page
  function showSummary(spent) {
    if (spent < 60) { return; }
    var n = document.getElementById("mtSummary");
    if (!n) {
      n = el("div", "mt-summary");
      n.id = "mtSummary";
      n.setAttribute("role", "status");
      document.body.appendChild(n);
    }
    n.textContent = "You spent " + nice(spent) + " on you. 💛";
    n.classList.add("show");
    setTimeout(function () { n.classList.remove("show"); }, 4200);
  }

  function updateTimer() {
    timerText.textContent = hms(sessionSecs);
    var t = (readLog()[todayKey()] || 0) + sessionSecs;
    todayText.textContent = "today " + nice(t);
  }

  function toast(msg) {
    if (!toastEl) { return; }
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toast.t);
    toast.t = setTimeout(function () { toastEl.classList.remove("show"); }, 2600);
  }

  /* ---------- background and lighting ---------- */
  function applyAll() { applyBg(); applyLights(); }

  // a colour the user picked: a gradient from their colour to a darker shade of it (or the plain colour)
  function rgb(hex) { return [parseInt(hex.substr(1, 2), 16), parseInt(hex.substr(3, 2), 16), parseInt(hex.substr(5, 2), 16)]; }
  function luminance(hex) { var c = rgb(hex); return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; }
  function shade(hex, k) {
    var c = rgb(hex).map(function (v) { return Math.round(v * k); });
    return "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")";
  }
  function customCss(hex, plain) {
    return plain ? hex : "linear-gradient(160deg, " + hex + ", " + shade(hex, 0.45) + ")";
  }

  function applyBg() {
    var b = state.bg || defaults.bg;
    var g = GRADIENTS[0];
    bgLayer.style.background = "";
    if (b.type === "photo") {
      var data = null;
      try { data = localStorage.getItem(PHOTO_KEY); } catch (e) {}
      if (data) {
        bgLayer.style.background = "center / cover no-repeat url(" + data + ")";
        room.classList.remove("mt-light");
        return;
      }
    } else if (b.type === "gradient" && GRADIENTS[b.i]) {
      g = GRADIENTS[b.i];
    } else if (b.type === "custom" && /^#[0-9a-f]{6}$/i.test(b.color || "")) {
      g = { css: customCss(b.color, b.plain), light: luminance(b.color) > 0.62 };
    }
    bgLayer.style.background = g.css;
    room.classList.toggle("mt-light", !!g.light);
  }

  function applyLights() {
    dimLayer.style.opacity = String(state.dim);
    warmLayer.style.opacity = String(state.warm * 0.5);
    vignetteLayer.style.display = state.vignette ? "block" : "none";
    FX.forEach(function (f) { if (fxLayers[f.id]) { fxLayers[f.id].style.display = state.fx[f.id] ? "block" : "none"; } });
  }

  // builds the little pieces of every effect once; the Lights panel only shows or hides each group
  function makeFx() {
    function layer(id) { var d = el("div", "mt-fx mt-fx-" + id); fliesLayer.appendChild(d); fxLayers[id] = d; return d; }
    function r(a, b) { return a + Math.random() * (b - a); }
    var i, n, d;

    d = layer("flies");
    for (i = 0; i < 22; i++) {
      n = el("span", "mt-fly");
      n.style.left = r(0, 100) + "%"; n.style.top = r(0, 100) + "%";
      n.style.animationDuration = r(9, 21) + "s, " + r(2.5, 5.5) + "s";
      n.style.animationDelay = (-r(0, 14)) + "s, " + (-r(0, 4)) + "s";
      n.style.transform = "scale(" + r(0.6, 1.7) + ")";
      d.appendChild(n);
    }
    d = layer("stars");
    for (i = 0; i < 46; i++) {
      n = el("span", "mt-star");
      n.style.left = r(0, 100) + "%"; n.style.top = r(0, 100) + "%";
      var sz = r(1.5, 3.6); n.style.width = n.style.height = sz + "px";
      n.style.animationDuration = r(2.2, 5.5) + "s"; n.style.animationDelay = (-r(0, 5)) + "s";
      d.appendChild(n);
    }
    d = layer("petals");
    for (i = 0; i < 16; i++) {
      n = el("span", "mt-petal");
      n.style.left = r(-5, 100) + "%";
      var ps = r(10, 20); n.style.width = ps + "px"; n.style.height = ps * 0.72 + "px";
      n.style.animationDuration = r(14, 26) + "s"; n.style.animationDelay = (-r(0, 26)) + "s";
      n.style.opacity = String(r(0.55, 0.9));
      d.appendChild(n);
    }
    d = layer("snow");
    for (i = 0; i < 44; i++) {
      n = el("span", "mt-flake");
      n.style.left = r(0, 100) + "%";
      var fs = r(3, 8); n.style.width = n.style.height = fs + "px";
      n.style.animationDuration = r(12, 24) + "s"; n.style.animationDelay = (-r(0, 24)) + "s";
      n.style.opacity = String(r(0.45, 0.9));
      d.appendChild(n);
    }
    d = layer("bubbles");
    for (i = 0; i < 14; i++) {
      n = el("span", "mt-bubble");
      n.style.left = r(2, 96) + "%";
      var bs = r(18, 64); n.style.width = n.style.height = bs + "px";
      n.style.animationDuration = r(16, 30) + "s"; n.style.animationDelay = (-r(0, 30)) + "s";
      d.appendChild(n);
    }
    d = layer("fog");
    for (i = 0; i < 3; i++) {
      n = el("span", "mt-mist");
      n.style.top = (15 + i * 28) + "%";
      n.style.animationDuration = (60 + i * 25) + "s"; n.style.animationDelay = (-i * 20) + "s";
      d.appendChild(n);
    }
    d = layer("aurora");
    for (i = 0; i < 3; i++) { d.appendChild(el("span", "mt-aur mt-aur-" + i)); }
    d = layer("candle");
    d.appendChild(el("span", "mt-candle"));
  }

  /* ---------- ambience sounds ---------- */
  function startSounds() {
    SOUNDS.forEach(function (s) {
      var a = audios[s.id];
      if (!a) { a = audios[s.id] = new Audio(s.src); a.loop = true; }
      setSoundVolume(s.id, state.amb[s.id] || 0);
    });
  }
  function setSoundVolume(id, v) {
    var a = audios[id]; if (!a) { return; }
    a.volume = clamp((v / 100) * masterVolume(), 0, 1);
    if (v > 0 && a.paused) { a.play().catch(function () {}); }
    if (v <= 0 && !a.paused) { a.pause(); }
  }
  function fadeOutSounds() {
    var steps = 0, start = {};
    SOUNDS.forEach(function (s) { if (audios[s.id]) { start[s.id] = audios[s.id].volume; } });
    var t = setInterval(function () {
      steps++;
      SOUNDS.forEach(function (s) {
        var a = audios[s.id]; if (!a) { return; }
        a.volume = Math.max(0, start[s.id] * (1 - steps / 8));
        if (steps >= 8) { a.pause(); }
      });
      if (steps >= 8) { clearInterval(t); }
    }, 60);
  }

  /* ---------- the panels above the dock ---------- */
  function togglePanel(name) {
    if (openPanel === name) { closePanel(); return; }
    openPanel = name;
    panelBox.textContent = "";
    panelBox.hidden = false;
    panelBox.className = "mt-panel mt-panel-" + name;
    var builders = { music: panelMusic, sounds: panelSounds, notes: panelNotes, bg: panelBg, lights: panelLights };
    builders[name](panelBox);
    Array.prototype.forEach.call(dock.children, function (b) {
      b.classList.toggle("on", b.getAttribute("data-panel") === name);
    });
    wake();
  }
  function closePanel() {
    openPanel = null;
    if (!panelBox) { return; }
    panelBox.hidden = true;
    Array.prototype.forEach.call(dock.children, function (b) { b.classList.remove("on"); });
  }

  function panelTitle(box, text, sub) {
    box.appendChild(el("h3", "mt-panel-h", text));
    if (sub) { box.appendChild(el("p", "mt-panel-sub", sub)); }
  }
  function slider(label, value, onInput, icon) {
    var row = el("label", "mt-slider");
    var name = el("span", "mt-slider-name");
    if (icon && typeof icon === "object") { name.append(ico(icon.file, icon.emoji, "mt-ico mt-ico-s"), document.createTextNode(" " + label)); }
    else { name.textContent = (icon ? icon + " " : "") + label; }
    var input = document.createElement("input");
    input.type = "range"; input.min = "0"; input.max = "100"; input.value = String(Math.round(value));
    input.addEventListener("input", function () { onInput(Number(input.value)); });
    row.append(name, input);
    return row;
  }
  function toggle(label, on, onChange) {
    var row = el("label", "mt-toggle");
    var input = document.createElement("input");
    input.type = "checkbox"; input.checked = !!on;
    input.addEventListener("change", function () { onChange(input.checked); });
    row.append(input, el("span", "", label));
    return row;
  }

  /* Music */
  function panelMusic(box) {
    panelTitle(box, "Music", "Paste a Spotify, YouTube or SoundCloud link. A profile or any other link becomes a shortcut card.");
    var form = el("form", "mt-form");
    var input = document.createElement("input");
    input.type = "text"; input.placeholder = "https://open.spotify.com/playlist/…";
    input.setAttribute("aria-label", "Music link");
    input.autocomplete = "off";
    var add = el("button", "mt-add", "Add");
    add.type = "submit";
    form.append(input, add);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var info = parseLink(input.value);
      if (!info) { toast("That doesn't look like a link. Try copying it from the address bar or the Share button."); return; }
      addPlayer(info);
      input.value = "";
      closePanel();
    });
    box.appendChild(form);
    box.appendChild(el("p", "mt-note", "Spotify: log in to Spotify in this browser to hear full songs (otherwise it plays 30-second previews)."));
    setTimeout(function () { input.focus(); }, 30);
  }

  /* Sounds */
  function panelSounds(box) {
    panelTitle(box, "Sounds", "Layer them under your music.");
    SOUNDS.forEach(function (s) {
      box.appendChild(slider(s.name, state.amb[s.id] || 0, function (v) {
        state.amb[s.id] = v; setSoundVolume(s.id, v); save();
      }));
    });
  }

  /* Notes */
  function panelNotes(box) {
    panelTitle(box, "Sticky notes", "As many as you like. Drag by the top strip, resize from the corner.");
    var add = el("button", "mt-big", "＋ New note");
    add.type = "button";
    add.addEventListener("click", function () { addNote(); closePanel(); });
    box.appendChild(add);
    box.appendChild(toggle("Show my notes", !state.hideNotes, function (on) { state.hideNotes = !on; widgetLayer.classList.toggle("mt-notes-hidden", !on); save(); }));
    var count = el("p", "mt-note", state.notes.length + (state.notes.length === 1 ? " note" : " notes") + " in this room.");
    box.appendChild(count);
    if (state.notes.length) {
      var clear = el("button", "mt-danger", "Clear all notes");
      clear.type = "button";
      var armed = false;
      clear.addEventListener("click", function () {
        if (!armed) { armed = true; clear.textContent = "Tap again to delete them all"; setTimeout(function () { armed = false; clear.textContent = "Clear all notes"; }, 3000); return; }
        state.notes = [];
        widgetLayer.querySelectorAll(".mt-note-w").forEach(function (n) { n.remove(); });
        save(true); closePanel();
      });
      box.appendChild(clear);
    }
  }

  /* Background */
  function panelBg(box) {
    panelTitle(box, "Background");
    box.appendChild(el("p", "mt-label", "Dark & gothic"));
    var dark = el("div", "mt-tiles");
    GRADIENTS.forEach(function (gr, i) {
      var t = el("button", "mt-tile");
      t.type = "button"; t.setAttribute("aria-label", gr.title);
      var sw = el("span", "mt-swatch"); sw.style.background = gr.css;
      t.append(sw, el("span", "mt-tile-name", gr.title));
      if (state.bg.type === "gradient" && state.bg.i === i) { t.classList.add("on"); }
      t.addEventListener("click", function () { state.bg = { type: "gradient", i: i }; save(); applyBg(); togglePanel("bg"); togglePanel("bg"); });
      dark.appendChild(t);
    });
    box.appendChild(dark);

    // the user's own colour
    box.appendChild(el("p", "mt-label", "Your own colour"));
    var own = el("div", "mt-own");
    var cur = state.bg.type === "custom" && /^#[0-9a-f]{6}$/i.test(state.bg.color || "") ? state.bg.color : (state.lastColor || "#7a3b5e");
    var colorPick = document.createElement("input");
    colorPick.type = "color"; colorPick.value = cur; colorPick.className = "mt-colorpick";
    colorPick.setAttribute("aria-label", "Pick your own background colour");
    var hint = el("span", "mt-own-hint", "Tap the circle and choose any colour");
    var plainRow = toggle("Plain colour (no fade)", state.bg.type === "custom" && state.bg.plain, function (on) {
      if (state.bg.type !== "custom") { state.bg = { type: "custom", color: colorPick.value, plain: on }; } else { state.bg.plain = on; }
      state.lastColor = colorPick.value; save(); applyBg();
    });
    colorPick.addEventListener("input", function () {
      state.bg = { type: "custom", color: colorPick.value, plain: !!(state.bg && state.bg.plain && state.bg.type === "custom") };
      state.lastColor = colorPick.value; save(); applyBg();
    });
    own.append(colorPick, hint);
    box.append(own, plainRow);

    // save the colour with a name of their own
    var saveForm = el("form", "mt-form mt-save");
    var nameIn = document.createElement("input");
    nameIn.type = "text"; nameIn.maxLength = 24; nameIn.placeholder = "Name this colour…";
    nameIn.setAttribute("aria-label", "Name for your colour"); nameIn.autocomplete = "off";
    var saveBtn = el("button", "mt-add", "Save");
    saveBtn.type = "submit";
    saveForm.append(nameIn, saveBtn);
    saveForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var name = nameIn.value.trim() || ("My colour " + (state.myColors.length + 1));
      var plain = state.bg.type === "custom" ? !!state.bg.plain : false;
      state.myColors.push({ id: uid(), name: name, color: colorPick.value, plain: plain });
      state.bg = { type: "custom", color: colorPick.value, plain: plain, id: state.myColors[state.myColors.length - 1].id };
      save(true); applyBg();
      toast("Saved “" + name + "”");
      togglePanel("bg"); togglePanel("bg");
    });
    box.appendChild(saveForm);

    if (state.myColors.length) {
      box.appendChild(el("p", "mt-label", "My colours"));
      var mine = el("div", "mt-tiles");
      state.myColors.forEach(function (mc) {
        var wrap = el("div", "mt-mytile");
        var t = el("button", "mt-tile");
        t.type = "button"; t.setAttribute("aria-label", mc.name);
        var sw = el("span", "mt-swatch"); sw.style.background = customCss(mc.color, mc.plain);
        t.append(sw, el("span", "mt-tile-name", mc.name));
        if (state.bg.type === "custom" && state.bg.id === mc.id) { t.classList.add("on"); }
        t.addEventListener("click", function () {
          state.bg = { type: "custom", color: mc.color, plain: !!mc.plain, id: mc.id };
          state.lastColor = mc.color; save(); applyBg(); togglePanel("bg"); togglePanel("bg");
        });
        var del = el("button", "mt-tile-x", "×");
        del.type = "button"; del.title = "Delete this colour"; del.setAttribute("aria-label", "Delete " + mc.name);
        del.addEventListener("click", function (e) {
          e.stopPropagation();
          state.myColors = state.myColors.filter(function (c) { return c.id !== mc.id; });
          save(true); togglePanel("bg"); togglePanel("bg");
        });
        wrap.append(t, del);
        mine.appendChild(wrap);
      });
      box.appendChild(mine);
    }

    box.appendChild(el("p", "mt-label", "Your own picture"));
    var file = document.createElement("input");
    file.type = "file"; file.accept = "image/*"; file.hidden = true;
    var pick = el("button", "mt-big", "Choose a photo…");
    pick.type = "button";
    pick.addEventListener("click", function () { file.click(); });
    file.addEventListener("change", function () {
      var f = file.files && file.files[0];
      if (!f) { return; }
      shrinkPhoto(f, function (data) {
        if (!data) { toast("Couldn't use that picture."); return; }
        try { localStorage.setItem(PHOTO_KEY, data); }
        catch (e) { toast("That picture is too big to save here. Try a smaller one."); return; }
        state.bg = { type: "photo" }; save(); applyBg(); togglePanel("bg"); togglePanel("bg");
      });
    });
    box.append(pick, file);
  }

  function shrinkPhoto(f, done) {
    var url = URL.createObjectURL(f);
    var img = new Image();
    img.onload = function () {
      var max = 1600, s = Math.min(1, max / Math.max(img.width, img.height));
      var c = document.createElement("canvas");
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      var data = null;
      try { data = c.toDataURL("image/jpeg", 0.8); } catch (e) {}
      done(data);
    };
    img.onerror = function () { URL.revokeObjectURL(url); done(null); };
    img.src = url;
  }

  /* Lights */
  function panelLights(box) {
    panelTitle(box, "Lights", "Make it feel like your own lamp-lit corner.");
    box.appendChild(slider("Dim", state.dim * 100 / 0.8, function (v) { state.dim = v / 100 * 0.8; applyLights(); save(); }, "🌙"));
    box.appendChild(slider("Warm glow", state.warm * 100, function (v) { state.warm = v / 100; applyLights(); save(); }, "🕯️"));
    box.appendChild(toggle("Soft dark edges", state.vignette, function (on) { state.vignette = on; applyLights(); save(); }));
    box.appendChild(el("p", "mt-label", "Atmosphere"));
    var chips = el("div", "mt-chips");
    FX.forEach(function (f) {
      var c = el("button", "mt-chip mt-fxchip", f.icon + " " + f.name);
      c.type = "button";
      c.setAttribute("aria-pressed", state.fx[f.id] ? "true" : "false");
      if (state.fx[f.id]) { c.classList.add("on"); }
      c.addEventListener("click", function () {
        state.fx[f.id] = !state.fx[f.id];
        c.classList.toggle("on", !!state.fx[f.id]);
        c.setAttribute("aria-pressed", state.fx[f.id] ? "true" : "false");
        applyLights(); save();
      });
      chips.appendChild(c);
    });
    box.appendChild(chips);
  }

  /* ---------- turning a pasted link into a player ---------- */
  function parseLink(text) {
    var t = (text || "").trim();
    if (!t) { return null; }
    if (!/^https?:\/\//i.test(t)) { t = "https://" + t; }
    var u;
    try { u = new URL(t); } catch (e) { return null; }
    if (u.protocol !== "https:" && u.protocol !== "http:") { return null; }
    var host = u.hostname.replace(/^www\./, "").toLowerCase();
    var parts = u.pathname.split("/").filter(Boolean);

    if (host === "open.spotify.com") {
      if (parts[0] && /^intl-/.test(parts[0])) { parts.shift(); }
      var type = parts[0], id = parts[1];
      if (/^(track|album|playlist|episode|show|artist)$/.test(type || "") && /^[A-Za-z0-9]+$/.test(id || "")) {
        return { kind: "spotify", label: "Spotify", embed: "https://open.spotify.com/embed/" + type + "/" + id + "?utm_source=generator",
          w: 360, h: (type === "track" || type === "episode") ? 152 : 352, url: u.href };
      }
      return { kind: "link", label: "Spotify", url: u.href, text: "Open on Spotify" };
    }
    if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com" || host === "youtu.be") {
      var vid = "", list = u.searchParams.get("list");
      if (host === "youtu.be") { vid = parts[0] || ""; }
      else if (u.pathname === "/watch") { vid = u.searchParams.get("v") || ""; }
      else if (parts[0] === "shorts" || parts[0] === "embed" || parts[0] === "live") { vid = parts[1] || ""; }
      var label = host === "music.youtube.com" ? "YouTube Music" : "YouTube";
      if (/^[A-Za-z0-9_-]{6,}$/.test(vid)) {
        return { kind: "youtube", label: label, embed: "https://www.youtube.com/embed/" + vid + (list && /^[A-Za-z0-9_-]+$/.test(list) ? "?list=" + list : ""), w: 380, h: 214, url: u.href };
      }
      if (list && /^[A-Za-z0-9_-]+$/.test(list)) {
        return { kind: "youtube", label: label, embed: "https://www.youtube.com/embed/videoseries?list=" + list, w: 380, h: 214, url: u.href };
      }
      return { kind: "link", label: label, url: u.href, text: "Open on " + label };
    }
    if (host === "soundcloud.com" && parts.length >= 2) {
      var set = parts[1] === "sets" || parts[0] === "playlists";
      return { kind: "soundcloud", label: "SoundCloud", embed: "https://w.soundcloud.com/player/?url=" + encodeURIComponent(u.origin + u.pathname) + "&color=%23c9973a&auto_play=false&show_teaser=false&visual=false",
        w: 360, h: set ? 300 : 166, url: u.href };
    }
    return { kind: "link", label: host, url: u.href, text: "Open " + host };
  }

  /* ---------- widgets (sticky notes and players) ---------- */
  function widgetBox(item, cls, label) {
    var w = el("div", "mt-w " + cls);
    w.setAttribute("data-id", item.id);
    var W = room.offsetWidth || 1200, H = room.offsetHeight || 700;
    var width = item.w || 240, height = item.h || 200;
    w.style.width = width + "px";
    w.style.height = height + "px";
    w.style.left = clamp((item.x || 0.3) * W, 0, Math.max(0, W - 90)) + "px";
    w.style.top = clamp((item.y || 0.3) * H, 50, Math.max(50, H - 90)) + "px";
    w.style.zIndex = String(item.z || 10);
    if (item.rot) { w.style.setProperty("--rot", item.rot + "deg"); }
    w.addEventListener("pointerdown", function () { raise(item, w); });
    // remember its size when the user drags the corner
    if (window.ResizeObserver) {
      var first = true;
      new ResizeObserver(function () {
        if (first) { first = false; return; }
        if (!w.isConnected || w.offsetWidth < 40) { return; }
        item.w = Math.round(w.offsetWidth); item.h = Math.round(w.offsetHeight); save();
      }).observe(w);
    }
    return w;
  }

  function raise(item, w) {
    state.z = (state.z || 10) + 1;
    item.z = state.z;
    w.style.zIndex = String(item.z);
    save();
  }

  function makeDraggable(handle, w, item) {
    handle.addEventListener("pointerdown", function (e) {
      if (e.button > 0 || e.target.closest("button, input, textarea, a")) { return; }
      e.preventDefault();
      var z = scale(), sx = e.clientX, sy = e.clientY;
      var left0 = parseFloat(w.style.left) || 0, top0 = parseFloat(w.style.top) || 0;
      var W = room.offsetWidth, H = room.offsetHeight;
      handle.setPointerCapture(e.pointerId);
      w.classList.add("dragging");
      function move(ev) {
        w.style.left = clamp(left0 + (ev.clientX - sx) / z, -w.offsetWidth + 80, W - 80) + "px";
        w.style.top = clamp(top0 + (ev.clientY - sy) / z, 48, H - 60) + "px";
      }
      function up() {
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", up);
        handle.removeEventListener("pointercancel", up);
        w.classList.remove("dragging");
        item.x = (parseFloat(w.style.left) || 0) / W;
        item.y = (parseFloat(w.style.top) || 0) / H;
        save();
      }
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", up);
      handle.addEventListener("pointercancel", up);
    });
  }

  // finds an empty place on the screen (scanning from the top-left) so new things never land on top of each other
  function freeSpot(w, h) {
    var W = room.offsetWidth, H = room.offsetHeight;
    var rects = Array.prototype.map.call(widgetLayer.querySelectorAll(".mt-w"), function (n) {
      return { l: n.offsetLeft, t: n.offsetTop, r: n.offsetLeft + n.offsetWidth, b: n.offsetTop + n.offsetHeight };
    });
    for (var x = 24; x + w <= W - 24; x += 36) {
      for (var y = 70; y + h <= H - 130; y += 36) {
        var hit = rects.some(function (r) { return x < r.r + 10 && x + w + 10 > r.l && y < r.b + 10 && y + h + 10 > r.t; });
        if (!hit) { return { x: x / W, y: y / H }; }
      }
    }
    return null;
  }

  /* sticky notes */
  function addNote(x, y) {
    var W = room.offsetWidth, H = room.offsetHeight;
    var item = {
      id: uid(),
      x: x !== undefined ? clamp(x, 0, W - 200) / W : 0.3 + Math.random() * 0.4,
      y: y !== undefined ? clamp(y, 60, H - 180) / H : 0.2 + Math.random() * 0.35,
      w: 220, h: 200, text: "", c: Math.floor(Math.random() * NOTE_COLORS.length),
      rot: Math.round((Math.random() * 4 - 2) * 10) / 10, z: ++state.z
    };
    if (x === undefined) { var spot = freeSpot(item.w, item.h); if (spot) { item.x = spot.x; item.y = spot.y; } }
    state.notes.push(item);
    save(true);
    var w = renderNote(item);
    var ta = w.querySelector("textarea");
    if (ta) { ta.focus(); }
    return item;
  }

  function renderNote(item) {
    var w = widgetBox(item, "mt-note-w", "Sticky note");
    var col = NOTE_COLORS[item.c] || NOTE_COLORS[0];
    w.style.setProperty("--note-bg", col.bg);
    w.style.setProperty("--note-ink", col.ink);

    var strip = el("div", "mt-strip");
    var dots = el("div", "mt-dots");
    NOTE_COLORS.forEach(function (c, i) {
      var d = el("button", "mt-dot");
      d.type = "button"; d.style.background = c.bg; d.setAttribute("aria-label", "Note colour " + (i + 1));
      d.addEventListener("click", function () {
        item.c = i; w.style.setProperty("--note-bg", c.bg); w.style.setProperty("--note-ink", c.ink); save();
      });
      dots.appendChild(d);
    });
    var del = el("button", "mt-x", "×");
    del.type = "button"; del.title = "Delete note"; del.setAttribute("aria-label", "Delete note");
    del.addEventListener("click", function () {
      state.notes = state.notes.filter(function (n) { return n.id !== item.id; });
      w.remove(); save(true);
    });
    // A- / A+ : make the writing smaller or bigger (the corner of the note resizes the paper itself)
    var sizer = el("div", "mt-sizer");
    var smaller = el("button", "mt-sz", "A−"), bigger = el("button", "mt-sz mt-sz-big", "A+");
    smaller.type = bigger.type = "button";
    smaller.title = "Smaller writing"; bigger.title = "Bigger writing";
    smaller.setAttribute("aria-label", "Smaller writing"); bigger.setAttribute("aria-label", "Bigger writing");
    function setSize(px) {
      item.fs = clamp(px, 12, 60);
      ta.style.fontSize = item.fs + "px";
      save();
    }
    smaller.addEventListener("click", function () { setSize((item.fs || 24) - 3); });
    bigger.addEventListener("click", function () { setSize((item.fs || 24) + 3); });
    var right = el("div", "mt-strip-right");
    sizer.append(smaller, bigger);
    right.append(sizer, del);
    strip.append(dots, right);

    var ta = document.createElement("textarea");
    ta.style.fontSize = (item.fs || 24) + "px";
    ta.value = item.text || "";
    ta.placeholder = "Write something…";
    ta.setAttribute("aria-label", "Note text");
    ta.spellcheck = true;
    ta.addEventListener("input", function () { item.text = ta.value; save(); });
    ta.addEventListener("focus", function () { raise(item, w); });

    w.append(strip, ta);
    makeDraggable(strip, w, item);
    widgetLayer.appendChild(w);
    return w;
  }

  /* players and link cards */
  function addPlayer(info) {
    var W = room.offsetWidth, H = room.offsetHeight;
    var item = {
      id: uid(), kind: info.kind, label: info.label, embed: info.embed || "", url: info.url, text: info.text || "",
      x: 0.04 + Math.random() * 0.06, y: 0.14 + Math.random() * 0.1,
      w: info.w || 280, h: (info.h || 70) + 30, z: ++state.z, v: 2
    };
    var spot = freeSpot(item.w, item.h);
    if (spot) { item.x = spot.x; item.y = spot.y; }
    state.players.push(item);
    save(true);
    renderPlayer(item);
  }

  function renderPlayer(item) {
    // players saved by the first version were a little too short for Spotify: fix them once
    if (!item.v) {
      item.v = 2;
      if (item.kind === "spotify" && /\/embed\/(playlist|album|show|artist)\//.test(item.embed || "") && item.h < 382) { item.h = 382; }
      if (item.kind === "spotify" && /\/embed\/(track|episode)\//.test(item.embed || "") && item.h < 182) { item.h = 182; }
      save();
    }
    var w = widgetBox(item, "mt-player-w mt-k-" + item.kind, item.label);
    var strip = el("div", "mt-strip mt-strip-p");
    strip.appendChild(el("span", "mt-strip-title", "♪ " + (item.label || "Link")));
    var del = el("button", "mt-x", "×");
    del.type = "button"; del.title = "Remove"; del.setAttribute("aria-label", "Remove");
    del.addEventListener("click", function () {
      state.players = state.players.filter(function (p) { return p.id !== item.id; });
      w.remove(); save(true);
    });
    strip.appendChild(del);
    w.appendChild(strip);

    if (item.embed) {
      var f = document.createElement("iframe");
      f.src = item.embed;
      f.title = item.label + " player";
      f.setAttribute("allow", "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture");
      f.setAttribute("loading", "lazy");
      f.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
      f.className = "mt-frame";
      w.appendChild(f);
    } else {
      var a = el("a", "mt-linkcard");
      a.href = item.url; a.target = "_blank"; a.rel = "noopener noreferrer";
      a.append(el("span", "mt-link-ico", "↗"), el("span", "mt-link-text", item.text || item.url));
      w.appendChild(a);
    }
    makeDraggable(strip, w, item);
    widgetLayer.appendChild(w);
  }

  function renderWidgets() {
    widgetLayer.textContent = "";
    widgetLayer.classList.toggle("mt-notes-hidden", !!state.hideNotes);
    state.players.forEach(renderPlayer);
    state.notes.forEach(renderNote);
  }

  /* keep everything on screen if the window changes size */
  window.addEventListener("resize", function () {
    if (!isOpen) { return; }
    var W = room.offsetWidth, H = room.offsetHeight;
    widgetLayer.querySelectorAll(".mt-w").forEach(function (w) {
      w.style.left = clamp(parseFloat(w.style.left) || 0, 0, Math.max(0, W - 90)) + "px";
      w.style.top = clamp(parseFloat(w.style.top) || 0, 48, Math.max(48, H - 90)) + "px";
    });
  });

  // the little picture on the card is optional: if stickers/metime.png is not there, it simply disappears
  var cardIco = document.querySelector(".mt-card-ico");
  if (cardIco) {
    cardIco.addEventListener("error", function () { cardIco.remove(); });
    if (cardIco.complete && cardIco.naturalWidth === 0) { cardIco.remove(); }
  }

  // clicking "Enter my room": the Me Time picture shakes, flies to the middle of the screen while it grows
  // (the same effect as the Work Space tab), and then the room opens. Phones and tablets hide this card.
  openBtn.addEventListener("click", function () {
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var img = document.querySelector(".mt-card-ico");
    if (reduce || openBtn.classList.contains("mt-shaking")) { open(); return; }
    if (!(img && img.isConnected && img.animate && img.getBoundingClientRect().width)) {   // no picture: just open
      open(); return;
    }
    openBtn.classList.add("mt-shaking");
    var root = document.documentElement;
    var z = parseFloat(getComputedStyle(root).zoom) || 1;            // the page is zoomed on big screens
    var r = img.getBoundingClientRect();
    var w = r.width / z, h = r.height / z, left = r.left / z, top = r.top / z;
    var vw = root.clientWidth / z, vh = root.clientHeight / z;
    var dx = vw / 2 - (left + w / 2), dy = vh / 2 - (top + h / 2);
    var target = Math.min(vh * 0.42, vw * 0.3, 360);
    var big = Math.min(Math.max(target / Math.max(w, h), 2.5), 10);

    var fly = img.cloneNode(false);
    fly.removeAttribute("id"); fly.className = "wz-fly";
    fly.style.cssText = "position:fixed;left:" + left + "px;top:" + top + "px;width:" + w + "px;height:" + h +
      "px;margin:0;z-index:2147483000;pointer-events:none;will-change:transform;filter:drop-shadow(0 0 14px rgba(242,184,61,.8))";
    document.body.appendChild(fly);
    img.style.visibility = "hidden";
    function pose(x, y, rot, sc) { return "translate(" + x + "px," + y + "px) rotate(" + rot + "deg) scale(" + sc + ")"; }
    var anim = fly.animate([
      { transform: pose(0, 0, 0, 1),      offset: 0 },
      { transform: pose(0, 0, -10, 1.08), offset: 0.1 },
      { transform: pose(0, 0, 10, 1.14),  offset: 0.2 },
      { transform: pose(0, 0, -7, 1.2),   offset: 0.3 },
      { transform: pose(0, 0, 7, 1.24),   offset: 0.4 },
      { transform: pose(0, 0, 0, 1.28),   offset: 0.45, easing: "cubic-bezier(.5,0,.2,1)" },
      { transform: pose(dx, dy, 0, big),  offset: 1 }
    ], { duration: 950, fill: "forwards" });
    var done = false;
    function finish() {
      if (done) { return; } done = true;
      setTimeout(function () {
        open();
        var out = fly.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: "forwards" });   // the picture melts into the room
        out.onfinish = function () { fly.remove(); img.style.visibility = ""; openBtn.classList.remove("mt-shaking"); };
        setTimeout(function () { fly.remove(); img.style.visibility = ""; openBtn.classList.remove("mt-shaking"); }, 700);
      }, 90);
    }
    anim.onfinish = finish;
    setTimeout(finish, 1200);                                       // safety net
  });
})();
