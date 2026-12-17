/* ==========================================================
   extras.js: loaded by auth.js on every page.
   1) Welcome tour for new visitors (once; saved as "whimzyy-tour-done" so it follows your account)
   2) Feedback button (bottom corner) that sends a message to you through sql/extras.sql
   3) Daily streak toast: "5 days in a row" once per day
   ========================================================== */
(function () {
  "use strict";
  if (window.__wzExtras) { return; }
  window.__wzExtras = true;
  var LS = window.localStorage;
  function get(k) { try { return LS.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { LS.setItem(k, v); } catch (e) { /* blocked */ } }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) { n.className = cls; } if (text != null) { n.textContent = text; } return n; }
  function json(k) { try { return JSON.parse(get(k)); } catch (e) { return null; } }
  function dkey(ms) { return new Date(ms).toLocaleDateString("en-CA"); }

  var css = el("style");
  css.textContent = [
    ".wz-fb{all:unset;position:fixed;right:16px;bottom:16px;z-index:900;width:44px;height:44px;border-radius:50%;background:var(--gold,#F2B83D);color:var(--bg,#1F0508);display:flex;align-items:center;justify-content:center;font-size:20px;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.45)}",
    "html.has-tabbar .wz-fb{bottom:84px}",
    ".wz-fb:hover{transform:translateY(-2px)}.wz-fb:focus-visible,.wz-b:focus-visible{outline:3px solid var(--candle,#E8B86D);outline-offset:2px}",
    ".wz-ov{position:fixed;inset:0;z-index:2147482000;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;padding:16px}",
    ".wz-box{width:min(440px,100%);box-sizing:border-box;background:var(--wine-soft,#3a0c14);color:var(--butter,#F3E7D3);border:1px solid var(--gold,#F2B83D);border-radius:22px;padding:24px;font-family:\"DM Sans\",Arial,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,.6)}",
    ".wz-box h2{margin:0 0 8px;color:var(--gold,#F2B83D);font-size:22px}.wz-box p{margin:0 0 14px;line-height:1.5;color:#F3E7D3!important}",
    ".wz-box textarea{width:100%;box-sizing:border-box;min-height:120px;border-radius:14px;border:1px solid rgba(243,231,211,.4);background:rgba(0,0,0,.3);color:inherit;padding:10px;font:inherit;resize:vertical}",
    ".wz-row{display:flex;gap:10px;justify-content:space-between;align-items:center;margin-top:14px}",
    ".wz-b{all:unset;box-sizing:border-box;cursor:pointer;padding:9px 20px;border-radius:999px;border:2px solid var(--gold,#F2B83D);color:var(--gold,#F2B83D);font-weight:800;font-size:14px}",
    ".wz-b.solid{background:var(--gold,#F2B83D);color:var(--bg,#1F0508)}",
    ".wz-dots{display:flex;gap:6px}.wz-dots i{width:8px;height:8px;border-radius:50%;background:rgba(243,231,211,.3)}.wz-dots i.on{background:var(--gold,#F2B83D)}",
    ".wz-big{font-size:44px;line-height:1;margin-bottom:8px}",
    ".wz-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147481000;background:var(--gold,#F2B83D);color:#2b0a12;font:800 15px \"DM Sans\",Arial,sans-serif;padding:11px 20px;border-radius:999px;box-shadow:0 8px 24px rgba(0,0,0,.5)}"
  ].join("\n");
  document.head.appendChild(css);

  function toast(t, ms) { var n = el("div", "wz-toast", t); n.setAttribute("role", "status"); document.body.appendChild(n); setTimeout(function () { n.remove(); }, ms || 3500); }
  function overlay(box) {
    var ov = el("div", "wz-ov"); ov.appendChild(box); document.body.appendChild(ov);
    function key(e) { if (e.key === "Escape") { close(); } }
    function close() { ov.remove(); document.removeEventListener("keydown", key); }
    document.addEventListener("keydown", key);
    return { close: close, ov: ov };
  }

  /* ---------- 1. welcome tour ---------- */
  var STEPS = [
    ["✨", "Welcome to Whimzyy", "Your cozy corner for focus, habits and feeling good. Here is a 30 second look around."],
    ["⏳", "Focus and tasks", "Use the Work Space to run focus sessions and tick off tasks. Every session earns you stars."],
    ["🌱", "Growth", "Track your Productivity, Dayverse and Habits, and see how far you have come."],
    ["🔎", "Search Homies", "Find friends, follow them, study together in a room and share your Day Dump as a story."],
    ["🎨", "Make it yours", "Pick themes and backgrounds in Vibe. Save your progress with an account so nothing is ever lost."]
  ];
  function tour() {
    var i = 0, box = el("div", "wz-box"); box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "Welcome tour");
    var h = overlay(box);
    function done() { set("whimzyy-tour-done", "1"); h.close(); }
    function paint() {
      box.textContent = "";
      var s = STEPS[i];
      box.appendChild(el("div", "wz-big", s[0])); box.appendChild(el("h2", "", s[1])); box.appendChild(el("p", "", s[2]));
      var row = el("div", "wz-row"), dots = el("div", "wz-dots");
      STEPS.forEach(function (_, k) { dots.appendChild(el("i", k === i ? "on" : "")); });
      var skip = el("button", "wz-b", "Skip"); skip.type = "button"; skip.addEventListener("click", done);
      var next = el("button", "wz-b solid", i === STEPS.length - 1 ? "Let's go" : "Next"); next.type = "button";
      next.addEventListener("click", function () { if (i === STEPS.length - 1) { done(); } else { i += 1; paint(); } });
      row.appendChild(skip); row.appendChild(dots); row.appendChild(next); box.appendChild(row); next.focus();
    }
    h.ov.addEventListener("click", function (e) { if (e.target === h.ov) { done(); } });
    paint();
  }

  /* ---------- 2. feedback ---------- */
  function feedback() {
    var box = el("div", "wz-box"); box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "Send feedback");
    var h = overlay(box);
    box.appendChild(el("h2", "", "Tell us what you think")); box.appendChild(el("p", "", "A bug, an idea, or just hi. We read everything."));
    var ta = el("textarea"); ta.maxLength = 1000; ta.setAttribute("aria-label", "Your message"); ta.placeholder = "Type here…"; box.appendChild(ta);
    var note = el("p", "", ""); note.style.margin = "8px 0 0"; note.style.fontSize = "13px"; box.appendChild(note);
    var row = el("div", "wz-row");
    var cancel = el("button", "wz-b", "Close"); cancel.type = "button"; cancel.addEventListener("click", h.close);
    var send = el("button", "wz-b solid", "Send"); send.type = "button";
    send.addEventListener("click", async function () {
      var text = ta.value.trim();
      if (!text) { note.textContent = "Write something first."; return; }
      var A = window.WhimzyyAuth;
      if (!A || !A.client || !A.user) { note.textContent = "Please log in first so we can receive it."; return; }
      send.disabled = true; send.textContent = "Sending…";
      var r = await A.client.from("feedback").insert({ message: text, page: location.pathname.split("/").pop() || "home" });
      send.disabled = false; send.textContent = "Send";
      if (r.error) { note.textContent = "Could not send right now. Try again in a bit."; return; }
      h.close(); toast("Thank you! Sent 💛");
    });
    row.appendChild(cancel); row.appendChild(send); box.appendChild(row); ta.focus();
  }
  function addFeedbackButton() {
    var b = el("button", "wz-fb", "💬"); b.type = "button"; b.title = "Send feedback"; b.setAttribute("aria-label", "Send feedback");
    b.addEventListener("click", feedback); document.body.appendChild(b);
  }

  /* ---------- 3. daily streak ---------- */
  function streak() {
    var days = {};
    (json("whimzyy-sessions") || []).forEach(function (s) { if (s && s.start) { days[dkey(s.start)] = 1; } });
    (json("whimzyy-tasks") || []).forEach(function (t) { if (t && t.done && t.doneAt) { days[dkey(t.doneAt)] = 1; } });
    var h = json("whimzyy-habits"); if (h && h.log) { Object.keys(h.log).forEach(function (k) { if (h.log[k] && h.log[k].length) { days[k] = 1; } }); }
    var n = 0, d = new Date();
    if (!days[dkey(d.getTime())]) { d.setDate(d.getDate() - 1); }            // today may not be done yet
    while (days[dkey(d.getTime())]) { n += 1; d.setDate(d.getDate() - 1); }
    return n;
  }
  function streakToast() {
    var today = dkey(Date.now());
    if (get("whimzyy-streak-seen") === today) { return; }
    var n = streak(); set("whimzyy-streak-seen", today);
    if (n >= 2) { toast("🔥 " + n + " days in a row. Keep going!", 4000); }
  }

  function wzDailyMusts() {
    /* Habits you turned into a daily to-do ("Non-negotiables" card on the Habits page): add today's task once a day */
    try {
      var hd = JSON.parse(localStorage.getItem("whimzyy-habits")); if (!hd || !Array.isArray(hd.list)) { return; }
      var t = new Date(), dk = t.getFullYear() + "-" + ("0" + (t.getMonth() + 1)).slice(-2) + "-" + ("0" + t.getDate()).slice(-2), changed = false, ts = null;
      hd.list.forEach(function (h) {
        if (!h || !h.todo || h.todoLast === dk) { return; }
        if (ts === null) { try { ts = JSON.parse(localStorage.getItem("whimzyy-tasks")) || []; } catch (e) { ts = []; } if (!Array.isArray(ts)) { ts = []; } }
        if (!ts.some(function (x) { return x && x.habit === h.id && (!x.done || x.addedDay === dk); })) { ts.push({ text: h.todo, done: false, habit: h.id, addedDay: dk }); }
        h.todoLast = dk; changed = true;
      });
      if (changed) { localStorage.setItem("whimzyy-tasks", JSON.stringify(ts)); localStorage.setItem("whimzyy-habits", JSON.stringify({ v: 1, list: hd.list, log: hd.log || {} })); }
    } catch (e) { /* storage blocked */ }
  }

  function start() {
    wzDailyMusts();
    if (!get("whimzyy-tour-done") && !json("whimzyy-sessions") && !json("whimzyy-tasks")) { setTimeout(tour, 1200); }
    else { set("whimzyy-tour-done", "1"); setTimeout(streakToast, 1500); }
  }
  if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", start); } else { start(); }
})();
