/* viewmore.js: fixed-size cards with a "View more" button.
   A card keeps its size. When its list is longer than the card, a "View more" line appears at the bottom.
   Clicking it opens ONLY that card in a big pop-up (everything still works inside it), and "Close" puts it back.
   Used for: the to-do list (Home, My Day, Work Space widget) and "My vision boards" (Growth).
   rewards.js loads this file on every page, so you do not add it to the pages yourself. */
(function () {
  "use strict";
  if (window.__wzViewMore) { return; }
  window.__wzViewMore = true;

  // phones and tablets have their own cards with View buttons
  var PHONE = "(max-width: 820px), (hover: none) and (pointer: coarse) and (max-width: 1100px)";

  // card = the box, list = the part that can get too long, wide = the list scrolls sideways
  var TARGETS = [
    { card: ".todo-card",   list: ".todo-list" },
    { card: ".widget-todo", list: ".w-todo-list" },
    { card: ".history-card", list: ".entry-list, .session-list" },   // My Day "Previous entries" and Focus "History"
    { card: ".stretch-card", list: ".stretch-list" },                // Wellness stretches
    { card: ".gw-boards",   list: ".gw-strip", wide: true }
  ];

  var css = [
    ".vm-has-more{position:relative}",
    ".vm-has-more > .vm-more{position:absolute;left:0;right:0;bottom:0;z-index:5;border:0;cursor:pointer;padding:18px 12px 8px;border-radius:0 0 24px 24px;",
    "background:linear-gradient(to bottom,transparent,color-mix(in srgb,var(--bg,#1F0508) 82%,transparent) 70%);color:var(--gold,#F2B83D);font:800 13px 'DM Sans',Arial,sans-serif;text-align:center}",
    ".vm-has-more > .vm-more:hover{text-decoration:underline}",
    ".vm-has-more > .vm-more[hidden]{display:none}",
    ".vm-has-more:not(.vm-expanded) .vm-list{overflow:hidden !important}",
    ".vm-has-more:not(.vm-expanded){padding-bottom:34px;outline:2px solid color-mix(in srgb,var(--gold,#F2B83D) 75%,transparent);outline-offset:-2px}",
    ".vm-backdrop{position:fixed;inset:0;z-index:900;background:rgba(0,0,0,.62)}",
    ".vm-expanded{position:fixed !important;z-index:901;left:max(4vw,calc(50vw - 380px)) !important;right:max(4vw,calc(50vw - 380px)) !important;top:8vh !important;bottom:8vh !important;",
    "width:auto !important;height:auto !important;max-height:none !important;transform:none !important;margin:0 !important;overflow:hidden !important;display:flex !important;flex-direction:column;",
    "padding:22px 26px 24px !important;box-shadow:0 0 40px rgba(0,0,0,.6),0 0 0 3px var(--gold,#F2B83D) !important;animation:none !important}",
    ".vm-expanded .vm-list{flex:1 1 auto !important;min-height:0 !important;max-height:none !important;overflow-y:auto !important}",
    ".vm-expanded .vm-list.vm-wide{flex-wrap:wrap !important;overflow-x:hidden !important;align-content:flex-start}",
    ".vm-close{align-self:flex-end;flex:0 0 auto;margin:-6px -8px 8px 8px;border:0;cursor:pointer;padding:7px 16px;border-radius:999px;background:var(--gold,#F2B83D);color:var(--bg,#1F0508);font:800 14px 'DM Sans',Arial,sans-serif}",
    ".vm-holder{visibility:hidden}",
    ".vm-expanded .vm-more{display:none}"
  ].join("\n");
  var style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  var open = null;   // { card, holder, back, close }

  function overflowing(list, wide) {
    return wide ? list.scrollWidth > list.clientWidth + 4 : list.scrollHeight > list.clientHeight + 4;
  }

  function refresh(card, t) {
    if (card.classList.contains("vm-expanded")) { return; }
    var list = card.querySelector(t.list);
    if (!list || card.hidden || card.offsetParent === null && getComputedStyle(card).position !== "fixed") { return; }
    list.classList.add("vm-list");
    if (t.wide) { list.classList.add("vm-wide"); }
    var btn = card.querySelector(":scope > .vm-more");
    // measure with the "has more" padding on, so the button itself never counts as overflow
    var need = overflowing(list, t.wide);
    if (need && !btn) {
      btn = document.createElement("button");
      btn.type = "button"; btn.className = "vm-more"; btn.textContent = "▾ View more";
      btn.addEventListener("click", function () { expand(card); });
      card.appendChild(btn); card.classList.add("vm-has-more");
    } else if (!need && btn) {
      // only remove once the list clearly fits again (the padding we added can make it look tight)
      if (list.scrollHeight <= list.clientHeight - 2 || t.wide) { btn.remove(); card.classList.remove("vm-has-more"); }
    }
  }

  function expand(card) {
    if (open) { collapse(); }
    var pos = getComputedStyle(card).position;
    var holder = null;
    if (pos !== "fixed" && pos !== "absolute") {                  // keeps the card's spot so nothing else jumps
      holder = document.createElement("div");
      holder.className = "vm-holder";
      var cs = getComputedStyle(card);
      holder.style.flex = cs.flex; holder.style.gridColumn = cs.gridColumn; holder.style.gridRow = cs.gridRow;
      holder.style.height = card.offsetHeight + "px"; holder.style.width = card.offsetWidth + "px";
      card.parentNode.insertBefore(holder, card);
    }
    var back = document.createElement("div"); back.className = "vm-backdrop";
    back.addEventListener("click", collapse);
    card.parentNode.insertBefore(back, card);   // same layer as the card, so the card always sits above it
    card.classList.add("vm-expanded");
    var close = document.createElement("button");
    close.type = "button"; close.className = "vm-close"; close.textContent = "✕ Close";
    close.addEventListener("click", collapse);
    card.insertBefore(close, card.firstChild);
    open = { card: card, holder: holder, back: back, close: close };
  }

  function collapse() {
    if (!open) { return; }
    var c = open.card;
    c.classList.remove("vm-expanded");
    if (open.holder) { open.holder.remove(); }
    open.back.remove(); open.close.remove();
    open = null;
    setTimeout(scan, 30);
  }
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") { collapse(); } });

  function scan() {
    if (window.matchMedia(PHONE).matches) { return; }
    TARGETS.forEach(function (t) {
      Array.prototype.forEach.call(document.querySelectorAll(t.card), function (card) { refresh(card, t); });
    });
  }

  var queued = false;
  function soon() {
    if (queued) { return; }
    queued = true;
    requestAnimationFrame(function () { queued = false; scan(); });
  }

  function start() {
    scan();
    window.addEventListener("resize", soon);
    window.addEventListener("storage", soon);
    new MutationObserver(function (list) {
      var ours = list.every(function (m) {
        var n = m.target;
        return n.classList && (n.classList.contains("vm-more") || n.classList.contains("vm-close") || n.classList.contains("vm-backdrop"));
      });
      if (!ours) { soon(); }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    [300, 1000, 2500].forEach(function (ms) { setTimeout(scan, ms); });
  }
  if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", start); } else { start(); }
})();
