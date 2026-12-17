/* habits.js: the Habits page (Growth > Habits).
   Sidebar: add habits, your list, and a donut report for the month on screen.
   Main page: the month split into week tabs, with a checkbox for every habit on every day.
   Saved in localStorage as "whimzyy-habits" ({ list:[{id,name,start}], log:{ "YYYY-MM-DD":[habitId,...] } }),
   so it syncs to your account like everything else that starts with "whimzyy-". */
(function () {
  "use strict";

  var KEY = "whimzyy-habits", MAX_HABITS = 20;
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) { n.className = cls; } if (text != null) { n.textContent = text; } return n; }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function keyOf(y, m, d) { return y + "-" + pad(m + 1) + "-" + pad(d); }
  function todayKey() { var t = new Date(); return keyOf(t.getFullYear(), t.getMonth(), t.getDate()); }
  function daysIn(y, m) { return new Date(y, m + 1, 0).getDate(); }

  /* ---------- saved data ---------- */
  function load() {
    var d = null;
    try { d = JSON.parse(localStorage.getItem(KEY)); } catch (e) { d = null; }
    if (!d || typeof d !== "object") { d = {}; }
    if (!Array.isArray(d.list)) { d.list = []; }
    if (!d.log || typeof d.log !== "object") { d.log = {}; }
    return d;
  }
  var data = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify({ v: 1, list: data.list, log: data.log })); } catch (e) { /* storage blocked */ } }
  /* ---------- "Non-negotiables": a habit that is added to your to-do list every day ---------- */
  function putTask(h) {
    var ts = []; try { ts = JSON.parse(localStorage.getItem("whimzyy-tasks")) || []; } catch (e) { ts = []; } if (!Array.isArray(ts)) { ts = []; }
    var dk = todayKey();
    if (!ts.some(function (x) { return x && x.habit === h.id && (!x.done || x.addedDay === dk); })) {
      ts.push({ text: h.todo, done: false, habit: h.id, addedDay: dk });
      try { localStorage.setItem("whimzyy-tasks", JSON.stringify(ts)); } catch (e) { /* storage blocked */ }
    }
    h.todoLast = dk;
  }
  function dailyCatchUp() { var ch = false; data.list.forEach(function (h) { if (h.todo && h.todoLast !== todayKey()) { putTask(h); ch = true; } }); if (ch) { save(); } }
  function isDone(day, id) { return !!(data.log[day] && data.log[day].indexOf(id) > -1); }
  function setDone(day, id, on) {
    var a = data.log[day] || [];
    var i = a.indexOf(id);
    if (on && i < 0) { a.push(id); }
    if (!on && i > -1) { a.splice(i, 1); }
    if (a.length) { data.log[day] = a; } else { delete data.log[day]; }
    save();
  }

  /* ---------- what is on screen ---------- */
  var now = new Date();
  var view = { y: now.getFullYear(), m: now.getMonth(), week: 0 };

  function weeksOf(y, m) {
    var n = daysIn(y, m), out = [];
    for (var s = 1; s <= n; s += 7) { out.push({ from: s, to: Math.min(n, s + 6) }); }
    return out;
  }
  function currentWeekIndex() {
    var t = new Date();
    if (t.getFullYear() !== view.y || t.getMonth() !== view.m) { return 0; }
    return Math.floor((t.getDate() - 1) / 7);
  }

  /* one habit on one day: "na" (before you added it), "up" (still to come), "done" or "miss" */
  function state(h, key) {
    if (key < h.start) { return "na"; }
    if (isDone(key, h.id)) { return "done"; }
    return key > todayKey() ? "up" : "miss";
  }

  function stats(y, m, onlyHabit) {
    var s = { done: 0, miss: 0, up: 0 }, n = daysIn(y, m);
    data.list.forEach(function (h) {
      if (onlyHabit && h.id !== onlyHabit) { return; }
      for (var d = 1; d <= n; d++) {
        var st = state(h, keyOf(y, m, d));
        if (st !== "na") { s[st]++; }
      }
    });
    return s;
  }
  function pct(s) { var t = s.done + s.miss; return t ? Math.round((s.done / t) * 100) : 0; }

  /* ---------- sidebar: list ---------- */
  var armed = null, armedTimer = null;

  function renderList() {
    var ul = $("hbList");
    ul.textContent = "";
    if (!data.list.length) { ul.appendChild(el("li", "hb-none", "No habits yet.")); return; }
    data.list.forEach(function (h) {
      var li = el("li", "hb-item");
      li.appendChild(el("span", "hb-name", h.name));
      var p = el("span", "hb-pct", pct(stats(view.y, view.m, h.id)) + "%");
      p.title = "This month";
      li.appendChild(p);
      if (!h.todo) {
        var td = el("button", "hb-todo", "＋ To-do"); td.type = "button";
        td.title = "Add this habit to your to-do list every day"; td.setAttribute("aria-label", "Add " + h.name + " to your to-do list every day");
        td.addEventListener("click", function () { askTodo(h); });
        li.appendChild(td);
      }
      var x = el("button", "hb-del", armed === h.id ? "Sure?" : "✕");
      x.type = "button"; x.setAttribute("aria-label", "Remove " + h.name);
      if (armed === h.id) { x.classList.add("armed"); }
      x.addEventListener("click", function () {
        if (armed === h.id) { removeHabit(h.id); return; }
        armed = h.id; clearTimeout(armedTimer);
        armedTimer = setTimeout(function () { armed = null; renderList(); }, 3000);
        renderList();
      });
      li.appendChild(x);
      ul.appendChild(li);
    });
  }

  function say(t) { $("hbMsg").textContent = t || ""; }

  function addHabit(name) {
    name = name.replace(/\s+/g, " ").trim();
    if (!name) { say("Type a habit first."); return false; }
    if (data.list.length >= MAX_HABITS) { say("That's " + MAX_HABITS + " habits. Remove one to add another."); return false; }
    var lower = name.toLowerCase();
    for (var i = 0; i < data.list.length; i++) { if (data.list[i].name.toLowerCase() === lower) { say("You already have that one."); return false; } }
    data.list.push({ id: "h" + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36), name: name, start: todayKey() });
    save(); say("");
    return true;
  }
  function removeHabit(id) {
    armed = null;
    data.list = data.list.filter(function (h) { return h.id !== id; });
    Object.keys(data.log).forEach(function (k) {
      data.log[k] = data.log[k].filter(function (x) { return x !== id; });
      if (!data.log[k].length) { delete data.log[k]; }
    });
    save(); renderAll();
  }


  /* ---------- naming the daily task ---------- */
  function askTodo(h) {
    var ov = el("div", "hbm-ov"), box = el("div", "hbm-box");
    box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "Name your daily task");
    box.appendChild(el("h3", "", "Add to your to-do list daily"));
    box.appendChild(el("p", "", "Name the task. It lands on your to-do list every day until you switch it off in Non-negotiables."));
    var inp = el("input"); inp.type = "text"; inp.maxLength = 60; inp.value = h.name; inp.setAttribute("aria-label", "Task name");
    box.appendChild(inp);
    var row = el("div", "hbm-row"), no = el("button", "hbm-b", "Cancel"), ok = el("button", "hbm-b solid", "Save");
    no.type = "button"; ok.type = "button"; row.appendChild(no); row.appendChild(ok); box.appendChild(row);
    ov.appendChild(box); document.body.appendChild(ov);
    function close() { ov.remove(); document.removeEventListener("keydown", key); }
    function key(e) { if (e.key === "Escape") { close(); } }
    function save1() {
      var name = inp.value.replace(/\s+/g, " ").trim();
      if (!name) { inp.focus(); return; }
      h.todo = name; putTask(h); save(); close(); renderAll();
    }
    document.addEventListener("keydown", key);
    ov.addEventListener("click", function (e) { if (e.target === ov) { close(); } });
    no.addEventListener("click", close); ok.addEventListener("click", save1);
    inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); save1(); } });
    inp.focus(); inp.select();
  }

  /* ---------- the Non-negotiables card (under your habit list) ---------- */
  var musts = el("section", "hb-musts"); musts.setAttribute("aria-label", "Non-negotiables");
  var rep = document.querySelector(".hb-report");
  if (rep && rep.parentNode) { rep.parentNode.insertBefore(musts, rep); }
  function renderMusts() {
    musts.textContent = "";
    musts.appendChild(el("h3", "", "Non-negotiables 🔒"));
    var items = data.list.filter(function (h) { return !!h.todo; });
    if (!items.length) { musts.appendChild(el("p", "hb-musts-empty", "Tap ＋ To-do on a habit to put it on your to-do list every day.")); return; }
    musts.appendChild(el("p", "hb-musts-sub", "Added to your to-do list every day. Switch off to stop."));
    var ul = el("ul", "hb-musts-list");
    items.forEach(function (h) {
      var li = el("li", "hb-must"), t = el("span", "hb-must-name", h.todo);
      if (h.todo !== h.name) { t.title = "Habit: " + h.name; }
      var sw = el("button", "hb-switch on"); sw.type = "button"; sw.setAttribute("role", "switch"); sw.setAttribute("aria-checked", "true");
      sw.setAttribute("aria-label", "Daily to-do for " + h.name + ": on. Tap to turn off");
      sw.addEventListener("click", function () { delete h.todo; delete h.todoLast; save(); renderAll(); });
      li.appendChild(t); li.appendChild(sw); ul.appendChild(li);
    });
    musts.appendChild(ul);
  }

  var css = el("style");
  css.textContent = [
    ".hb-todo{border:1px solid var(--gold,#F2B83D);background:none;color:var(--gold,#F2B83D);font:800 11px \"DM Sans\",Arial,sans-serif;padding:3px 9px;border-radius:99px;cursor:pointer;white-space:nowrap}",
    ".hb-todo:hover{background:var(--gold,#F2B83D);color:var(--bg,#1F0508)}.hb-todo:focus-visible,.hb-switch:focus-visible{outline:2px solid var(--candle,#E8B86D);outline-offset:2px}",
    ".hb-musts{border-top:1px solid rgba(243,231,211,.2);padding-top:10px;display:flex;flex-direction:column;gap:6px}",
    ".hb-musts h3{margin:0;font-size:16px;color:var(--gold,#F2B83D)}.hb-musts p{margin:0;font-size:12px;opacity:.85}",
    ".hb-musts-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;max-height:140px;overflow-y:auto}",
    ".hb-must{display:flex;align-items:center;gap:8px;padding:7px 10px 7px 14px;border-radius:14px;background:linear-gradient(90deg,color-mix(in srgb,var(--gold,#F2B83D) 22%,transparent),rgba(0,0,0,.22))}",
    ".hb-must-name{flex:1;min-width:0;font-weight:700;overflow-wrap:anywhere}",
    ".hb-switch{all:unset;box-sizing:border-box;cursor:pointer;width:42px;height:24px;border-radius:99px;background:rgba(243,231,211,.25);position:relative;flex:none}",
    ".hb-switch::after{content:\"\";position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:transform .15s}",
    ".hb-switch.on{background:var(--gold,#F2B83D)}.hb-switch.on::after{transform:translateX(18px);background:var(--bg,#1F0508)}",
    ".hbm-ov{position:fixed;inset:0;z-index:2147482000;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;padding:16px}",
    ".hbm-box{width:min(420px,100%);box-sizing:border-box;background:var(--wine-soft,#3a0c14);color:#F3E7D3;border:1px solid var(--gold,#F2B83D);border-radius:20px;padding:20px;font-family:\"DM Sans\",Arial,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,.6)}",
    ".hbm-box h3{margin:0 0 6px;color:var(--gold,#F2B83D)}.hbm-box p{margin:0 0 12px;font-size:14px;line-height:1.4}",
    ".hbm-box input{width:100%;box-sizing:border-box;padding:11px 12px;border-radius:12px;border:1px solid rgba(243,231,211,.4);background:rgba(0,0,0,.3);color:inherit;font:inherit}",
    ".hbm-row{display:flex;gap:10px;justify-content:flex-end;margin-top:14px}",
    ".hbm-b{all:unset;box-sizing:border-box;cursor:pointer;padding:9px 20px;border-radius:99px;border:2px solid var(--gold,#F2B83D);color:var(--gold,#F2B83D);font-weight:800;font-size:14px}",
    ".hbm-b.solid{background:var(--gold,#F2B83D);color:var(--bg,#1F0508)}.hbm-b:focus-visible{outline:3px solid var(--candle,#E8B86D);outline-offset:2px}",
    "html.has-tabbar .hb-musts{padding-top:6px;gap:4px}html.has-tabbar .hb-musts h3{font-size:14px}html.has-tabbar .hb-musts-sub{display:none}html.has-tabbar .hb-musts-list{max-height:76px;flex-direction:row;flex-wrap:wrap}html.has-tabbar .hb-must{padding:3px 6px 3px 10px;border-radius:999px;font-size:13px}html.has-tabbar .hb-todo{font-size:10px;padding:2px 7px}"
  ].join("\n");
  document.head.appendChild(css);

  /* ---------- sidebar: donut report ---------- */
  function renderReport() {
    var s = stats(view.y, view.m), total = s.done + s.miss + s.up;
    var donut = $("hbDonut");
    donut.textContent = "";
    $("hbReportTitle").textContent = MONTHS[view.m] + " report";
    var R = 15.9155, parts = [["done", "var(--gold, #F2B83D)"], ["miss", "var(--wine-soft, #8A2A3A)"], ["up", "rgba(243,231,211,.22)"]];
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 42 42"); svg.setAttribute("class", "hb-donut-svg");
    var ring = document.createElementNS(svg.namespaceURI, "circle");
    ring.setAttribute("cx", "21"); ring.setAttribute("cy", "21"); ring.setAttribute("r", String(R));
    ring.setAttribute("fill", "none"); ring.setAttribute("stroke", "rgba(0,0,0,.25)"); ring.setAttribute("stroke-width", "5.5");
    svg.appendChild(ring);
    var offset = 25;                                   // start at the top
    if (total) {
      parts.forEach(function (p) {
        var share = (s[p[0]] / total) * 100;
        if (share <= 0) { return; }
        var c = document.createElementNS(svg.namespaceURI, "circle");
        c.setAttribute("cx", "21"); c.setAttribute("cy", "21"); c.setAttribute("r", String(R));
        c.setAttribute("fill", "none"); c.setAttribute("stroke", p[1]); c.setAttribute("stroke-width", "5.5");
        c.setAttribute("stroke-dasharray", share + " " + (100 - share));
        c.setAttribute("stroke-dashoffset", String(offset));
        svg.appendChild(c);
        offset -= share;
      });
    }
    donut.appendChild(svg);
    var mid = el("div", "hb-donut-mid");
    mid.appendChild(el("b", "", total ? pct(s) + "%" : "–"));
    mid.appendChild(el("span", "", total ? "done" : "no habits"));
    donut.appendChild(mid);
    donut.setAttribute("aria-label", total ? (pct(s) + " percent of habits done in " + MONTHS[view.m]) : "No habits yet");

    var lg = $("hbLegend");
    lg.textContent = "";
    [["done", "Done", s.done], ["miss", "Missed", s.miss], ["up", "To go", s.up]].forEach(function (r) {
      var li = el("li", "hb-lg-" + r[0]);
      li.appendChild(el("i"));
      li.appendChild(el("span", "", r[1]));
      li.appendChild(el("b", "", String(r[2])));
      lg.appendChild(li);
    });
  }

  /* ---------- main page: tabs and the checkbox grid ---------- */
  function renderTabs() {
    var weeks = weeksOf(view.y, view.m), box = $("hbTabs");
    if (view.week >= weeks.length) { view.week = weeks.length - 1; }
    box.textContent = "";
    weeks.forEach(function (w, i) {
      var b = el("button", "hb-tab"); b.type = "button"; b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", i === view.week ? "true" : "false");
      b.appendChild(el("b", "", "Week " + (i + 1)));
      b.appendChild(el("span", "", w.from === w.to ? String(w.from) : w.from + "–" + w.to));
      b.addEventListener("click", function () { view.week = i; renderTabs(); renderTable(); });
      box.appendChild(b);
    });
  }

  function renderTable() {
    var t = $("hbTable"), weeks = weeksOf(view.y, view.m), w = weeks[Math.min(view.week, weeks.length - 1)];
    t.textContent = "";
    $("hbEmpty").hidden = data.list.length > 0;
    t.hidden = !data.list.length;
    if (!data.list.length) { return; }
    var tk = todayKey();

    var thead = el("thead"), hr = el("tr");
    hr.appendChild(el("th", "hb-th-name", "Habit"));
    for (var d = w.from; d <= w.to; d++) {
      var key = keyOf(view.y, view.m, d), wd = WEEKDAYS[new Date(view.y, view.m, d).getDay()];
      var th = el("th", "hb-th-day" + (key === tk ? " today" : ""));
      th.appendChild(el("span", "", wd)); th.appendChild(el("b", "", String(d)));
      hr.appendChild(th);
    }
    hr.appendChild(el("th", "hb-th-sum", "Week"));
    thead.appendChild(hr); t.appendChild(thead);

    var tbody = el("tbody");
    data.list.forEach(function (h) {
      var tr = el("tr");
      tr.appendChild(el("th", "hb-td-name", h.name));
      var done = 0, possible = 0, sumCell = el("td", "hb-td-sum");
      for (var d2 = w.from; d2 <= w.to; d2++) {
        (function (day) {
          var key2 = keyOf(view.y, view.m, day), st = state(h, key2);
          var td = el("td", "hb-td" + (key2 === tk ? " today" : "")), lab = el("label", "hb-check");
          var cb = el("input"); cb.type = "checkbox"; cb.checked = (st === "done");
          cb.disabled = (st === "na" || st === "up");
          cb.setAttribute("aria-label", h.name + ", " + MONTHS[view.m] + " " + day);
          lab.appendChild(cb); lab.appendChild(el("span", "hb-box"));
          if (st === "na") { td.classList.add("na"); lab.title = "Added later"; }
          if (st === "up") { td.classList.add("up"); lab.title = "Not yet"; }
          if (st === "done") { done++; possible++; } else if (st === "miss") { possible++; }
          cb.addEventListener("change", function () {
            setDone(key2, h.id, cb.checked);
            renderWeekSums(); renderReport(); renderList();
          });
          td.appendChild(lab); tr.appendChild(td);
        })(d2);
      }
      sumCell.dataset.hid = h.id;
      tr.appendChild(sumCell);
      tbody.appendChild(tr);
    });
    t.appendChild(tbody);
    renderWeekSums();
  }

  function renderWeekSums() {
    var weeks = weeksOf(view.y, view.m), w = weeks[Math.min(view.week, weeks.length - 1)];
    Array.prototype.forEach.call(document.querySelectorAll(".hb-td-sum"), function (cell) {
      var h = data.list.filter(function (x) { return x.id === cell.dataset.hid; })[0];
      if (!h) { return; }
      var done = 0, possible = 0;
      for (var d = w.from; d <= w.to; d++) {
        var st = state(h, keyOf(view.y, view.m, d));
        if (st === "done") { done++; possible++; } else if (st === "miss") { possible++; }
      }
      cell.textContent = possible ? done + "/" + possible : "–";
    });
  }

  function renderTitle() { $("hbTitle").textContent = MONTHS[view.m] + " " + view.y; }
  function renderAll() { renderTitle(); renderTabs(); renderTable(); renderList(); renderMusts(); renderReport(); }

  /* ---------- buttons ---------- */
  $("hbForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var input = $("hbInput");
    if (addHabit(input.value)) { input.value = ""; renderAll(); }
    input.focus();
  });
  function goMonth(delta) {
    var d = new Date(view.y, view.m + delta, 1);
    view.y = d.getFullYear(); view.m = d.getMonth(); view.week = currentWeekIndex();
    renderAll();
  }
  $("hbPrev").addEventListener("click", function () { goMonth(-1); });
  $("hbNext").addEventListener("click", function () { goMonth(1); });
  $("hbToday").addEventListener("click", function () {
    var t = new Date(); view.y = t.getFullYear(); view.m = t.getMonth(); view.week = currentWeekIndex(); renderAll();
  });

  // the sidebar is open by default; this only hides and shows it
  function setSide(open) {
    $("hbPage").classList.toggle("closed", !open);
    $("hbHide").setAttribute("aria-expanded", open ? "true" : "false");
    $("hbShow").hidden = open;
  }
  $("hbHide").addEventListener("click", function () { setSide(false); });
  $("hbShow").addEventListener("click", function () { setSide(true); });

  view.week = currentWeekIndex();
  setSide(true);
  dailyCatchUp();
  renderAll();
})();
