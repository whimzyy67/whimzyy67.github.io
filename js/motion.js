/* motion.js
   Gentle animations for the whole site: cards rise in when a page opens or when you scroll to them,
   new list items pop in, popups (View more, menus) open with a soft zoom, buttons dip when pressed.
   Loaded on every page by rewards.js. Uses the Web Animations API, so nothing is left behind on the elements
   (no stuck styles, nothing breaks the layout). Switched off for people who ask their device for less motion. */
(function () {
  "use strict";
  if (window.__wzMotion) { return; }
  window.__wzMotion = true;
  if (!document.documentElement.animate) { return; }
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) { return; }

  var started = Date.now();
  var RISE = [{ opacity: 0, transform: "translateY(18px) scale(.985)" }, { opacity: 1, transform: "none" }];
  var POP  = [{ opacity: 0, transform: "scale(.94)" }, { opacity: 1, transform: "none" }];
  var FADE = [{ opacity: 0 }, { opacity: 1 }];

  function play(el, frames, ms, delay) {
    try { el.animate(frames, { duration: ms, delay: delay || 0, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" }); }
    catch (e) { /* ignore */ }
  }

  /* 1. cards rise in (once each) */
  var CARDS = "main [class*='card'], main .about-card, main .dx-banner, main .hb-side, main .hb-main, main .prod-wrap > section, main .dv-page > section";
  var SKIP_IN = ".vm-expanded, .vm-holder, .dv-expanded, [class*='st-'], dialog, .acct-overlay, .wz-more";
  var seen = new WeakSet();

  function eligible(el) {
    if (seen.has(el) || el.closest(SKIP_IN)) { return false; }
    var p = el.parentElement && el.parentElement.closest("[class*='card']");   // only outer cards, not cards inside cards
    return !p;
  }

  var io = "IntersectionObserver" in window ? new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (en.isIntersecting) { io.unobserve(en.target); play(en.target, RISE, 520, 0); }
    });
  }, { threshold: 0.08 }) : null;

  function revealAll() {
    var list = Array.prototype.filter.call(document.querySelectorAll(CARDS), eligible);
    var n = 0;
    list.forEach(function (el) {
      seen.add(el);
      var r = el.getBoundingClientRect();
      if (r.top < innerHeight && r.bottom > 0) { play(el, RISE, 560, Math.min(n++, 8) * 70); }
      else if (io) { io.observe(el); }
    });
  }

  /* 2. things added later: list items pop in, popups zoom in */
  var ITEMS = "li, .task, .task-item, .entry, .note, .msg, .chip, [class*='-item'], [class*='row']";
  var POPUPS = ".vm-backdrop, .acct-overlay, .wz-more, .star-toast, #wz-remind, .pwa-pill";

  var mo = new MutationObserver(function (list) {
    var late = Date.now() - started > 900;       // do not pop everything while the page is still drawing itself
    list.forEach(function (m) {
      if (m.type === "attributes") {
        var t = m.target;
        if (t.classList && (t.classList.contains("vm-expanded") || t.classList.contains("dv-expanded")) && !t.__wzOpen) {
          t.__wzOpen = true; play(t, POP, 260, 0);
        } else if (t.classList && !t.classList.contains("vm-expanded") && !t.classList.contains("dv-expanded")) {
          t.__wzOpen = false;
        }
        return;
      }
      Array.prototype.forEach.call(m.addedNodes, function (node) {
        if (node.nodeType !== 1) { return; }
        if (node.matches && node.matches(POPUPS)) { play(node, node.matches(".vm-backdrop") ? FADE : POP, 240, 0); return; }
        if (!late) { return; }
        if (node.matches && node.matches(ITEMS) && !node.closest(".topbar, .sidebar, .wz-tabbar, select, .vm-expanded")) {
          play(node, [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], 280, 0);
        } else if (node.matches && node.matches("[class*='card']") && eligible(node)) {
          seen.add(node); play(node, RISE, 420, 0);
        }
      });
    });
  });

  /* 3. buttons dip when pressed (uses the separate "scale" property, so existing hover effects keep working) */
  var style = document.createElement("style");
  style.textContent =
    "@media (hover:hover){ :where(button, .btn, .dx-btn, .soft-btn, .round-btn):not(:disabled):active{ scale: .96; } }" +
    ":where(button, .btn, .dx-btn){ transition-property: scale, background-color, box-shadow, opacity, border-color, color, filter, transform; transition-duration: .15s; }";
  (document.head || document.documentElement).appendChild(style);

  function start() {
    revealAll();
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    setTimeout(revealAll, 700);                    // cards the page scripts build a moment after load
  }
  if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", start); } else { start(); }
})();
