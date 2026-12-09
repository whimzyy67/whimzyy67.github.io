/* pagefx.js
   Slide effect between pages. Works for the top-bar buttons on a laptop (Work Space, Home, About Us)
   and for the footer bar and the "More" sheet on a phone.
   The page content slides out, the next page slides in. The top bar, sidebar and footer bar stay put.
   The Account button is a popup, not a page, so it never slides.

   rewards.js loads this file on every page (Dayverse, Focus ... all of them), so you do not have to
   add it to each page. If a page also has its own <script src="...pagefx.js"> tag that is fine, it only runs once. */
(function () {
  "use strict";
  if (window.__wzFx) { return; }
  window.__wzFx = true;

  var root = document.documentElement;

  var NAV_ORDER = ["work-space", "home", "about-us"];                     // top bar, left to right
  var TAB_ORDER = ["home", "detox", "focus", "work-space",                // footer bar, then the More sheet
                   "my-day", "wellness", "growth", "productivity", "dayverse", "habits", "search-homies", "vibe", "about-us"];
  var KEY = "wz-slide-dir";

  // Things that must NOT slide.
  var SKIP = ":not(.topbar):not(.sidebar):not(script):not(dialog):not(.star-toast):not(.star-pill)" +
             ":not(.acct-overlay):not(#pwaPill):not(.bg-video):not(.bg-shade):not(.wz-tabbar):not(.wz-more):not(#wz-remind):not(.wz-fly)";

  function rule(cls, css) { return "html." + cls + " body > *" + SKIP + "{" + css + "}"; }

  var style = document.createElement("style");
  style.textContent =
    "html.wz-fx body > *" + SKIP + "{ transition: transform .12s ease, opacity .12s ease; }" +
    rule("wz-out-left",  "transform: translateX(-60px); opacity: 0;") +
    rule("wz-out-right", "transform: translateX(60px);  opacity: 0;") +
    "@keyframes wz-slide-in-left{ from{ transform: translateX(-60px); opacity: 0; } to{ transform: none; opacity: 1; } }" +
    "@keyframes wz-slide-in-right{ from{ transform: translateX(60px); opacity: 0; } to{ transform: none; opacity: 1; } }" +
    rule("wz-in-left",   "animation: wz-slide-in-left .18s ease-out both; transition: none;") +
    rule("wz-in-right",  "animation: wz-slide-in-right .18s ease-out both; transition: none;") +
    "@media (prefers-reduced-motion: reduce){ html.wz-fx body > *{ transition: none !important; } }";
  (document.head || root).appendChild(style);
  root.classList.add("wz-fx");

  function nameOf(path) {
    return (path.split("?")[0].split("#")[0].split("/").pop() || "home").replace(/\.html$/, "") || "home";
  }

  // slide IN on arrival
  var dir = null;
  try { dir = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY); } catch (e) { /* ignore */ }
  if (dir === "left" || dir === "right") {
    // a keyframe animation (not a transition), so it plays even when the page is slow to paint
    root.classList.add("wz-in-" + dir);
    setTimeout(function () { root.classList.remove("wz-in-" + dir); }, 350);
  }

  // On click (desktop only): the tab icon shakes, then flies to the middle of the screen while it grows,
  // and then the page slides out and the next page opens. (Other tabs only shake; see below.)
  var busy = false;
  var flyers = [];
  function shakeAndGrow(link, done) {
    var el = link.querySelector("img, svg, .icon") || link;   // it is the ICON that shakes and grows
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // desktop only: phones and tablets (small or touch screens) skip the effect and go straight to the slide
    var small = window.matchMedia && window.matchMedia("(max-width: 900px), (hover: none) and (pointer: coarse)").matches;
    if (reduce || small || !el.animate) { done(); return; }

    // the Whimzyy logo does not shake: it lights up with a gold glow and swells a little, then the page leaves
    if (link.matches("a.brand")) {
      var logo = link.querySelector("img, svg") || link;
      var glow = logo.animate([
        { filter: "drop-shadow(0 0 0 rgba(242,184,61,0)) brightness(1)",    transform: "scale(1)" },
        { filter: "drop-shadow(0 0 14px rgba(242,184,61,.9)) brightness(1.25)", transform: "scale(1.07)", offset: 0.5 },
        { filter: "drop-shadow(0 0 26px rgba(242,184,61,1)) brightness(1.5)",   transform: "scale(1.12)" }
      ], { duration: 520, easing: "ease-in-out", fill: "forwards" });
      var gone = false;
      function after() { if (gone) { return; } gone = true; done(); }
      glow.onfinish = after;
      setTimeout(after, 700);
      return;
    }

    // only the Work Space tab flies to the middle; every other tab (Home and About Us included) just shakes in place
    if (nameOf(link.getAttribute("href") || "") !== "work-space" || !link.closest(".top-nav")) {
      var shake = el.animate([
        { rotate: "0deg",   scale: 1 },
        { rotate: "-10deg", scale: 1.06 },
        { rotate: "10deg",  scale: 1.12 },
        { rotate: "-6deg",  scale: 1.18 },
        { rotate: "6deg",   scale: 1.22 },
        { rotate: "0deg",   scale: 1.3 }
      ], { duration: 420, easing: "ease-in-out", fill: "forwards" });
      var shook = false;
      function after2() { if (shook) { return; } shook = true; done(); }
      shake.onfinish = after2;
      setTimeout(after2, 560);
      return;
    }

    // the page is zoomed on big screens, so work out where the icon really is on screen
    var z = parseFloat(getComputedStyle(root).zoom) || 1;
    var r = el.getBoundingClientRect();
    var w = r.width / z, h = r.height / z;
    if (!w || !h) { done(); return; }
    var left = r.left / z, top = r.top / z;
    var vw = root.clientWidth / z, vh = root.clientHeight / z;
    var dx = vw / 2 - (left + w / 2), dy = vh / 2 - (top + h / 2);
    var target = Math.min(vh * 0.42, vw * 0.3, 360);               // final size in the middle of the screen
    var big = Math.min(Math.max(target / Math.max(w, h), 2.5), 10);

    var fly = el.tagName === "IMG" ? el.cloneNode(false) : document.createElement("span");
    fly.className = "wz-fly";
    fly.removeAttribute("id");
    fly.style.cssText = "position:fixed;left:" + left + "px;top:" + top + "px;width:" + w + "px;height:" + h +
      "px;margin:0;z-index:2147483000;pointer-events:none;will-change:transform;filter:drop-shadow(0 0 14px rgba(242,184,61,.8))";
    document.body.appendChild(fly);
    flyers.push(fly);
    el.style.visibility = "hidden";

    function pose(x, y, rot, sc) { return "translate(" + x + "px," + y + "px) rotate(" + rot + "deg) scale(" + sc + ")"; }
    var anim = fly.animate([
      { transform: pose(0, 0, 0, 1),     offset: 0 },
      { transform: pose(0, 0, -10, 1.08), offset: 0.1 },
      { transform: pose(0, 0, 10, 1.14),  offset: 0.2 },
      { transform: pose(0, 0, -7, 1.2),   offset: 0.3 },
      { transform: pose(0, 0, 7, 1.24),   offset: 0.4 },
      { transform: pose(0, 0, 0, 1.28),   offset: 0.45, easing: "cubic-bezier(.5,0,.2,1)" },
      { transform: pose(dx, dy, 0, big),  offset: 1 }
    ], { duration: 950, fill: "forwards" });
    var called = false;
    function finish() { if (called) { return; } called = true; setTimeout(done, 90); }
    anim.onfinish = finish;
    setTimeout(finish, 1200);                                // safety net
  }

  document.addEventListener("click", function (event) {
    var link = event.target.closest && event.target.closest(".top-nav a, .sidebar a, a.brand, .wz-tabbar a, .wz-more a, a.gw-card, a.back-growth");
    if (!link || link.classList.contains("acct-btn") || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) { return; }
    var href = link.getAttribute("href");
    if (!href || href.charAt(0) === "#" || link.target === "_blank") { return; }

    var here = nameOf(location.pathname), target = nameOf(href);
    if (target === here) { return; }                        // already on this page: nothing to do
    event.preventDefault();
    if (busy) { return; }
    busy = true;

    var fromBar = !!link.closest(".top-nav, a.brand");
    var order = fromBar ? NAV_ORDER : TAB_ORDER;
    var from = order.indexOf(here), to = order.indexOf(target);
    var fired = false;

    function go() {
      if (fired) { return; }
      fired = true;
      if (to !== -1 && from !== -1) {
        var goingRight = to > from;
        root.classList.add(goingRight ? "wz-out-left" : "wz-out-right");
        root.classList.remove("wz-sheet-open");
        try { sessionStorage.setItem(KEY, goingRight ? "right" : "left"); } catch (e) { /* ignore */ }
        setTimeout(function () { location.href = link.href; }, 120);
      } else {
        location.href = link.href;
      }
    }
    if (link.classList.contains("back-growth")) { go(); } else { shakeAndGrow(link, go); }   // the "‹ Growth" button just goes back, no shaking
  });

  // back button: never leave the page stuck half-slid
  window.addEventListener("pageshow", function () {
    busy = false;
    flyers.forEach(function (f) { f.remove(); });
    flyers = [];
    document.querySelectorAll(".top-nav a *, .sidebar a *").forEach(function (n) { if (n.style && n.style.visibility === "hidden") { n.style.visibility = ""; } });
    root.classList.remove("wz-out-left", "wz-out-right");
  });
})();
