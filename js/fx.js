/* ==========================================================
   fx.js  (loaded on every page by auth.js)
   Extra life for the whole site, in Whimzyy's own wine and gold:
     1. floating gold sparks in the background
     2. a soft glow that follows the mouse (computers only)
     3. cards that lift and tilt a little on hover (computers only)
     4. a burst of sparks when you tick a task or a habit
     5. a breathing aura behind the Focus timer
     6. a live 24-hour dial in the Home time box
     7. a slow Focus / Hustle / Heal ticker in the Home top bar (wide screens only)
   Nothing here changes a layout: every piece is positioned on top of, or behind, what is already there.
   To switch one off, set it to false in FEATURES below. Reduced-motion users get stills, not movement.
   ========================================================== */
(function () {
  "use strict";
  if (window.__wzFxExtras) { return; }
  window.__wzFxExtras = true;

  var FEATURES = { sparks: true, glow: true, lift: true, burst: true, aura: true, dial: true, ticker: true };

  var path = location.pathname;
  var heavy = /work-space|study-room/.test(path);                 // video and calls: keep these pages calm
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var canHover = window.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches;
  var isHome = /(^|\/)home\.html$/.test(path);
  var isFocus = /focus\.html$/.test(path);

  function cssVar(n, fb) { var v = getComputedStyle(document.documentElement).getPropertyValue(n).trim(); return v || fb; }
  function el(tag, cls) { var n = document.createElement(tag); if (cls) { n.className = cls; } return n; }

  /* ---------- styles ---------- */
  var st = document.createElement("style");
  st.id = "wz-fx-css";
  st.textContent = [
    ".fx-sky{position:fixed;inset:0;width:100%;height:100%;z-index:2;pointer-events:none}",
    ".fx-glow{position:fixed;left:0;top:0;width:460px;height:460px;margin:-230px 0 0 -230px;border-radius:50%;pointer-events:none;z-index:3;mix-blend-mode:screen;opacity:.42;",
    "  background:radial-gradient(circle,rgba(242,184,61,.34),rgba(232,184,109,.12) 40%,transparent 68%);transform:translate3d(-999px,-999px,0);transition:opacity .3s}",
    ".fx-spark{position:fixed;width:8px;height:8px;border-radius:50%;pointer-events:none;z-index:9999;animation:fxFly .9s ease-out forwards}",
    "@keyframes fxFly{to{transform:translate(var(--dx),var(--dy)) scale(.2);opacity:0}}",
    /* aura behind the focus timer */
    ".fx-aura-host{position:relative;isolation:isolate}",
    ".fx-aura{position:absolute;left:50%;top:50%;width:min(130%,620px);aspect-ratio:1;translate:-50% -50%;border-radius:50%;pointer-events:none;z-index:-1;filter:blur(16px);",
    "  background:radial-gradient(circle,rgba(242,184,61,.62) 0%,rgba(232,184,109,.28) 30%,rgba(242,184,61,.1) 52%,transparent 70%);animation:fxBreathe 9s ease-in-out infinite}",
    ".fx-aura.two{width:min(80%,400px);filter:blur(8px);animation-duration:6.5s;animation-delay:-2s;opacity:.8}",
    "@keyframes fxBreathe{0%,100%{transform:scale(.93);opacity:.75}50%{transform:scale(1.07);opacity:1}}",
    /* dial in the home time box */
    ".fx-dial{position:absolute;top:6px;right:6px;width:32px;height:32px;pointer-events:auto}",
    ".fx-dial svg{width:100%;height:100%;overflow:visible}",
    /* ticker in the home top bar */
    ".fx-ticker{flex:1 1 auto;min-width:0;max-width:430px;margin:0 28px;overflow:hidden;white-space:nowrap;pointer-events:none;",
    "  -webkit-mask-image:linear-gradient(90deg,transparent,#000 18%,#000 82%,transparent);mask-image:linear-gradient(90deg,transparent,#000 18%,#000 82%,transparent)}",
    ".fx-ticker div{display:inline-block;animation:fxSlide 26s linear infinite;font-weight:800;font-size:18px;letter-spacing:.04em;color:var(--candle,#E8B86D);opacity:.9}",
    ".fx-ticker span{margin:0 16px}.fx-ticker span:nth-child(3n+1){color:var(--gold,#F2B83D)}.fx-ticker span:nth-child(3n+2){color:var(--peach,#f8c9a0)}",
    "@keyframes fxSlide{to{transform:translateX(-50%)}}",
    "@media (max-width:1099px){.fx-ticker{display:none}}",
    "",
    "@media (prefers-reduced-motion:reduce){.fx-aura,.fx-ticker div{animation:none!important}.fx-glow{display:none}}"
  ].join("\n");
  if (FEATURES.lift && canHover && !heavy && !reduce) {
    /* translate and rotate (not transform), because the page's rise-in animation already owns transform */
    st.textContent += "\n.card{transition:translate .28s cubic-bezier(.2,.8,.2,1),rotate .28s cubic-bezier(.2,.8,.2,1),box-shadow .3s}.card:hover{translate:0 -4px;rotate:-.35deg}.card:nth-child(even):hover{rotate:.35deg}";
  }
  document.head.appendChild(st);

  /* ---------- 1. sparks ---------- */
  function sparks() {
    var cv = el("canvas", "fx-sky"); cv.setAttribute("aria-hidden", "true"); document.body.appendChild(cv);
    var cx = cv.getContext("2d"), W = 0, H = 0, list = [], gold = cssVar("--gold", "#F2B83D"), peach = cssVar("--peach", "#f8c9a0");
    function size() {
      var r = Math.min(window.devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight; cv.width = W * r; cv.height = H * r; cx.setTransform(r, 0, 0, r, 0, 0);
      var n = Math.round(W * H / (canHover ? 26000 : 42000)); list = [];
      for (var i = 0; i < n; i++) { list.push({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.4 + .4, s: Math.random() * .22 + .05, p: Math.random() * 6.28, c: i % 3 ? gold : peach }); }
    }
    function draw(t) {
      cx.clearRect(0, 0, W, H);
      for (var i = 0; i < list.length; i++) {
        var s = list[i];
        if (!reduce) { s.y -= s.s; s.x += Math.sin(t / 2800 + s.p) * .1; if (s.y < -6) { s.y = H + 6; s.x = Math.random() * W; } }
        cx.globalAlpha = .12 + .4 * Math.abs(Math.sin(t / 1700 + s.p));
        cx.fillStyle = s.c; cx.beginPath(); cx.arc(s.x, s.y, s.r, 0, 6.283); cx.fill();
      }
      cx.globalAlpha = 1;
      if (!reduce && !document.hidden) { requestAnimationFrame(draw); } else if (!reduce) { setTimeout(function () { requestAnimationFrame(draw); }, 500); }
    }
    size(); requestAnimationFrame(draw);
    addEventListener("resize", function () { size(); if (reduce) { draw(0); } });
  }

  /* ---------- 2. mouse glow ---------- */
  function glow() {
    var g = el("div", "fx-glow"); g.setAttribute("aria-hidden", "true"); document.body.appendChild(g);
    var x = -999, y = -999, queued = false;
    addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse") { return; }
      x = e.clientX; y = e.clientY;
      if (!queued) { queued = true; requestAnimationFrame(function () { g.style.transform = "translate3d(" + x + "px," + y + "px,0)"; queued = false; }); }
    }, { passive: true });
    document.documentElement.addEventListener("mouseleave", function () { g.style.opacity = "0"; });
    document.documentElement.addEventListener("mouseenter", function () { g.style.opacity = ""; });
  }

  /* ---------- 4. burst when something is ticked ---------- */
  function burst(x, y) {
    if (reduce) { return; }
    var cs = [cssVar("--gold", "#F2B83D"), cssVar("--candle", "#E8B86D"), cssVar("--peach", "#f8c9a0"), "#fff3c4"];
    for (var i = 0; i < 14; i++) {
      var p = el("span", "fx-spark"), a = Math.random() * 6.283, d = 36 + Math.random() * 56;
      p.style.left = x + "px"; p.style.top = y + "px"; p.style.background = cs[i % 4];
      p.style.setProperty("--dx", Math.cos(a) * d + "px"); p.style.setProperty("--dy", Math.sin(a) * d + "px");
      document.body.appendChild(p); setTimeout((function (n) { return function () { n.remove(); }; })(p), 950);
    }
  }
  function bursts() {
    document.addEventListener("change", function (e) {
      var t = e.target;
      if (!t || t.type !== "checkbox" || !t.checked) { return; }
      var r = t.getBoundingClientRect(); if (!r.width) { return; }
      burst(r.left + r.width / 2, r.top + r.height / 2);
    }, true);
  }

  /* ---------- 5. aura behind the focus timer ---------- */
  function aura() {
    var host = document.querySelector(".timer-card"); if (!host || host.querySelector(".fx-aura")) { return; }
    host.classList.add("fx-aura-host");
    var a = el("div", "fx-aura"), b = el("div", "fx-aura two"); a.setAttribute("aria-hidden", "true"); b.setAttribute("aria-hidden", "true");
    host.insertBefore(b, host.firstChild); host.insertBefore(a, host.firstChild);
  }

  /* ---------- 6. 24-hour dial in the home time box ---------- */
  function dial() {
    var card = document.querySelector(".time-card"); if (!card || card.querySelector(".fx-dial")) { return; }
    if (getComputedStyle(card).position === "static") { card.style.position = "relative"; }
    var NS = "http://www.w3.org/2000/svg", box = el("div", "fx-dial"), R = 18, C = 2 * Math.PI * R;
    box.innerHTML = '<svg viewBox="0 0 46 46" role="img"><circle cx="23" cy="23" r="' + R + '" fill="none" stroke="rgba(90,15,30,.18)" stroke-width="4"/>' +
      '<circle id="fxArc" cx="23" cy="23" r="' + R + '" fill="none" stroke="#8A2A3A" stroke-width="4" stroke-linecap="round" transform="rotate(-90 23 23)" stroke-dasharray="0 ' + C.toFixed(1) + '"/>' +
      '<circle id="fxSun" r="3.6" fill="#F2B83D" stroke="#5A0F1E" stroke-width="1.2"/></svg>';
    card.appendChild(box);
    var arc = box.querySelector("#fxArc"), sun = box.querySelector("#fxSun"), svg = box.querySelector("svg");
    function tick() {
      var d = new Date(), f = (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86400, a = f * 6.2832 - 1.5708;
      arc.setAttribute("stroke-dasharray", (C * f).toFixed(1) + " " + C.toFixed(1));
      sun.setAttribute("cx", (23 + Math.cos(a) * R).toFixed(1)); sun.setAttribute("cy", (23 + Math.sin(a) * R).toFixed(1));
      var pct = Math.round(f * 100); box.title = pct + "% of today is gone"; svg.setAttribute("aria-label", pct + " percent of today is gone");
    }
    tick(); setInterval(tick, 30000);
  }

  /* ---------- 7. ticker in the home top bar ---------- */
  function ticker() {
    var bar = document.querySelector(".topbar"), nav = bar && bar.querySelector(".top-nav"); if (!bar || !nav || bar.querySelector(".fx-ticker")) { return; }
    var t = el("div", "fx-ticker"); t.setAttribute("aria-hidden", "true");
    var w = ["Focus", "Hustle", "Heal", "Glow", "Rest", "Repeat"], h = "";
    for (var r = 0; r < 2; r++) { w.forEach(function (x) { h += "<span>" + x + " ✦</span>"; }); }
    t.innerHTML = "<div>" + h + h + "</div>";
    bar.insertBefore(t, nav);
  }

  function go() {
    if (FEATURES.sparks && !heavy) { sparks(); }
    if (FEATURES.glow && canHover && !heavy) { glow(); }
    if (FEATURES.burst) { bursts(); }
    if (FEATURES.aura && isFocus) { aura(); }
    if (FEATURES.dial && isHome) { dial(); }
    if (FEATURES.ticker && isHome) { ticker(); }
  }
  if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", go); } else { go(); }
})();
