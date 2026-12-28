/* Whimzyy accounts + cloud sync (Supabase).
   ONE script tag, as the FIRST script in <head> of every page:
     root pages (index.html, home.html):  <script src="js/auth.js"></script>
     pages inside /html/:                 <script src="../js/auth.js"></script>
   It loads the config, the Supabase library and the styles by itself, adds an
   Account button beside "About Us", and keeps every "whimzyy-..." key in sync. */
(function () {
  "use strict";
  var me = document.currentScript && document.currentScript.src;
  if (!me) { return; }
  var JS = new URL("./", me).href;
  var ROOT = new URL("../", me).href;

  /* ================= 1. SYNC ENGINE (installs immediately so no write is missed) ================= */
  var LS = window.localStorage;
  var origSet = Storage.prototype.setItem;
  var origRemove = Storage.prototype.removeItem;
  var origGet = Storage.prototype.getItem;
  var PREFIX = "whimzyy-", META = "whimzyy-sync-meta", TABLE = "user_data";
  var scriptBase = (document.currentScript && document.currentScript.src) || "";
  var SKIP = { "whimzyy-trial-used": 1, "whimzyy-trial-start": 1, "whimzyy-backup": 1, "whimzyy-sync-meta": 1, "whimzyy-install-dismissed": 1 };
  var meta = loadMeta();
  var pendingOpen = false, client = null, uid = null, enabled = false, busy = false, timer = null, lastStatus = "off", lastError = "";

  function syncable(k) {
    return typeof k === "string" && k.indexOf(PREFIX) === 0 && !SKIP[k] && k.indexOf("whimzyy-ext") !== 0;
  }
  function loadMeta() {
    try { var m = JSON.parse(LS.getItem(META)); if (m && m.ts) { m.dirty = m.dirty || []; m.del = m.del || []; return m; } } catch (e) {}
    return { user: null, ts: {}, dirty: [], del: [] };
  }
  function saveMeta() { try { origSet.call(LS, META, JSON.stringify(meta)); } catch (e) {} }
  function without(list, k) { return list.filter(function (x) { return x !== k; }); }
  function status(state, err) {
    lastStatus = state;
    lastError = err ? (err.message || String(err)) : "";
    if (err) { console.warn("Whimzyy sync:", err.message || err); }
    window.dispatchEvent(new CustomEvent("whimzyy-sync-status", { detail: { state: state } }));
  }

  function touch(k, deleted) {
    meta.ts[k] = Date.now();
    if (deleted) { meta.del = without(meta.del, k).concat(k); meta.dirty = without(meta.dirty, k); }
    else { meta.dirty = without(meta.dirty, k).concat(k); meta.del = without(meta.del, k); }
    saveMeta();
    if (enabled) { clearTimeout(timer); timer = setTimeout(push, 1500); }
  }
  Storage.prototype.setItem = function (k, v) {
    origSet.call(this, k, v);
    if (this === LS && syncable(k)) { touch(k, false); }
  };
  Storage.prototype.removeItem = function (k) {
    origRemove.call(this, k);
    if (this === LS && syncable(k)) { touch(k, true); }
  };

  async function push() {
    if (!enabled || busy) { return; }
    var d = meta.dirty.slice(), x = meta.del.slice();
    if (!d.length && !x.length) { status("synced"); return; }
    busy = true; status("syncing");
    var stamp = {};
    d.concat(x).forEach(function (k) { stamp[k] = meta.ts[k]; });
    try {
      var rows = [];
      d.forEach(function (k) {
        var v = LS.getItem(k);
        if (v === null) { x.push(k); return; }
        rows.push({ user_id: uid, key: k, value: v, updated_at: new Date(meta.ts[k] || Date.now()).toISOString() });
      });
      if (rows.length) {
        var r = await client.from(TABLE).upsert(rows, { onConflict: "user_id,key" });
        if (r.error) { throw r.error; }
      }
      if (x.length) {
        var r2 = await client.from(TABLE).delete().eq("user_id", uid).in("key", x);
        if (r2.error) { throw r2.error; }
      }
      // forget only what did not change again while we were sending
      meta.dirty = meta.dirty.filter(function (k) { return !(k in stamp) || meta.ts[k] !== stamp[k]; });
      meta.del = meta.del.filter(function (k) { return !(k in stamp) || meta.ts[k] !== stamp[k]; });
      saveMeta();
      status("synced");
    } catch (e) {
      status("error", e);
      setTimeout(push, 30000);
    } finally {
      busy = false;
      if (enabled && (meta.dirty.length || meta.del.length) && lastStatus !== "error") { timer = setTimeout(push, 1500); }
    }
  }

  // Someone used Whimzyy before logging in, then logs into an account that already has saved data.
  // Instead of the cloud copy replacing what they did, the two are combined: lists are joined without
  // duplicates, objects are merged, numbers keep the higher value, anything else keeps the cloud copy.
  function mergeVal(l, r) {
    if (r === undefined || r === null) { return l; }
    if (l === undefined || l === null) { return r; }
    if (Array.isArray(l) && Array.isArray(r)) {
      var id = function (x) { return (x && typeof x === "object" && x.id != null) ? "id:" + x.id : JSON.stringify(x); };
      var seen = {}, out = r.slice();
      r.forEach(function (x) { seen[id(x)] = 1; });
      l.forEach(function (x) { if (!seen[id(x)]) { seen[id(x)] = 1; out.push(x); } });
      return out;
    }
    if (typeof l === "object" && typeof r === "object" && !Array.isArray(l) && !Array.isArray(r)) {
      var o = {};
      Object.keys(r).forEach(function (k) { o[k] = k in l ? mergeVal(l[k], r[k]) : r[k]; });
      Object.keys(l).forEach(function (k) { if (!(k in r)) { o[k] = l[k]; } });
      return o;
    }
    if (typeof l === "number" && typeof r === "number") { return Math.max(l, r); }
    return r;
  }
  function mergeJson(localStr, remoteStr) {
    try { var m = JSON.stringify(mergeVal(JSON.parse(localStr), JSON.parse(remoteStr))); return m === JSON.stringify(JSON.parse(remoteStr)) ? remoteStr : m; }
    catch (e) { return remoteStr; }
  }

  async function startSync(c, user) {
    if (enabled && uid === user.id) { return; }
    client = c; uid = user.id; enabled = true; status("syncing");
    var res = await client.from(TABLE).select("key,value,updated_at").eq("user_id", uid);
    if (res.error) { status("error", res.error); return; }
    var first = meta.user !== uid;          // first time THIS device meets THIS account: the cloud wins
    var remote = {}, changed = false;
    res.data.forEach(function (row) {
      if (!syncable(row.key)) { return; }
      remote[row.key] = true;
      if (meta.del.indexOf(row.key) !== -1) { return; }       // deleted here, delete will be pushed
      var rts = Date.parse(row.updated_at) || 0, lts = meta.ts[row.key] || 0;
      var has = LS.getItem(row.key) !== null;
      if (first || !has || rts > lts) {
        var val = row.value;
        if (first && has && meta.user === null) { val = mergeJson(LS.getItem(row.key), row.value); }   // what they did before logging in is kept
        if (LS.getItem(row.key) !== val) { origSet.call(LS, row.key, val); changed = true; }
        meta.ts[row.key] = rts; meta.dirty = without(meta.dirty, row.key);
        if (val !== row.value) { meta.ts[row.key] = Date.now(); meta.dirty.push(row.key); }   // the combined copy is newer than the cloud: upload it
      } else if (lts > rts && meta.dirty.indexOf(row.key) === -1) { meta.dirty.push(row.key); }
    });
    for (var i = 0; i < LS.length; i++) {                      // local-only keys go up
      var k = LS.key(i);
      if (syncable(k) && !remote[k] && meta.dirty.indexOf(k) === -1) {
        if (!meta.ts[k]) { meta.ts[k] = Date.now(); }
        meta.dirty.push(k);
      }
    }
    meta.user = uid; saveMeta();
    if (changed) {
      var last = +sessionStorage.getItem("whimzyy-sync-reload") || 0;
      if (Date.now() - last > 15000) { sessionStorage.setItem("whimzyy-sync-reload", String(Date.now())); location.reload(); return; }
    }
    push();
  }
  function stopSync() { enabled = false; uid = null; status("off"); }
  async function flush() {
    for (var i = 0; i < 5 && enabled && (meta.dirty.length || meta.del.length); i++) {
      busy = false; await push();
      if (lastStatus === "error") { break; }
    }
  }
  function clearLocal() {   // used on log out so the next person on a shared device sees nothing
    var drop = [];
    for (var i = 0; i < LS.length; i++) { var k = LS.key(i); if (k.indexOf(PREFIX) === 0 && k !== "whimzyy-install-dismissed") { drop.push(k); } }
    drop.forEach(function (k) { origRemove.call(LS, k); });
    try { origRemove.call(LS, AVKEY); } catch (e) { /* ignore */ }
  }
  window.WhimzyySync = { flush: flush, status: function () { return lastStatus; }, error: function () { return lastError; },
    api: { client: function () { return client; }, uid: function () { return uid; }, enabled: function () { return enabled; }, syncable: syncable } };
  function openBackup() {
    function go() { if (window.WhimzyyBackup) { window.WhimzyyBackup.open(); } }
    if (window.WhimzyyBackup) { go(); return; }
    var base = (document.currentScript && document.currentScript.src) || scriptBase;
    var sc = document.createElement("script"); sc.src = base.replace(/auth\.js.*$/, "backup.js"); sc.onload = go;
    sc.onerror = function () { window.alert("Could not load backup tools. Check your connection."); };
    document.head.appendChild(sc);
  }
  window.addEventListener("whimzyy-sync-status", function (e) {
    if (e.detail && e.detail.state === "synced" && !window.WhimzyyBackup && enabled) {
      var sc = document.createElement("script"); sc.src = scriptBase.replace(/auth\.js.*$/, "backup.js");
      sc.onload = function () { window.WhimzyyBackup.auto(); }; document.head.appendChild(sc);
    }
  }, { once: true });
  window.addEventListener("online", function () { push(); });
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") { push(); } });
  setInterval(function () { if (enabled && (meta.dirty.length || meta.del.length)) { push(); } }, 30000);

  /* ================= 2. ACCOUNT UI ================= */
  var cfg = window.WHIMZYY_SUPABASE;
  var modal = null, btnLabel = null, current = null, gate = false, askName = false;

  // Logging in is required everywhere (website and installed app). There are no guest accounts.
  // Only the entry page (index.html), the privacy policy and the offline page stay open without logging in.
  function needsGate() {
    var file = location.pathname.split("/").pop();
    return !(file === "" || file === "index.html" || file === "privacy.html" || file === "offline.html");
  }

  // Visitors can look around for 3 minutes of actual use (time on the site is added up across pages and visits),
  // then they must log in or sign up. Time only counts while the page is open and visible.
  var TRIAL_MS = 3 * 60 * 1000, trialTimer = null, TRIAL_KEY = "whimzyy-trial-used";
  function trialUsed() { try { return Number(origGet.call(LS, TRIAL_KEY)) || 0; } catch (e) { return 0; } }
  function startTrial() {
    var used = trialUsed();
    clearInterval(trialTimer);
    if (used >= TRIAL_MS) { lockNow(); return; }
    trialTimer = setInterval(function () {
      if (document.hidden) { return; }
      used += 1000;
      try { origSet.call(LS, TRIAL_KEY, String(used)); } catch (e) { /* storage blocked: this visit still counts */ }
      if (used >= TRIAL_MS) { clearInterval(trialTimer); lockNow(); }
    }, 1000);
  }
  function lockNow() {
    if (current || gate) { return; }
    Array.prototype.forEach.call(document.querySelectorAll(".wz-ov"), function (n) { n.remove(); });   // close the welcome tour so the login box is not hidden
    gate = true; openModal();
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text != null) { n.textContent = text; }
    return n;
  }
  function loadScript(src, ok, fail) {
    var s = document.createElement("script");
    s.src = src; s.onload = ok; s.onerror = fail || function () { console.warn("Whimzyy: could not load " + src); };
    document.head.appendChild(s);
  }
  function boot() {
    // Put the account button in the bar right away. Waiting for the sign-in library made it pop in late and shifted the whole top bar.
    var early = document.createElement("style");
    early.textContent = ".top-nav:not(:has(.acct-btn))::after{ content:''; flex:none; width:90px; }" +
      "@media (max-width:1100px){ .top-nav:not(:has(.acct-btn))::after{ width:74px; } }" +
      "@media (max-width:820px){ .top-nav:not(:has(.acct-btn))::after{ width:46px; } }";
    document.head.appendChild(early);
    if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", addButton); } else { addButton(); }
    var link = document.createElement("link");
    link.rel = "stylesheet"; link.href = new URL("../css/auth.css", me).href;
    document.head.appendChild(link);
    loadScript(JS + "extras.js");   // welcome tour, feedback button, streak toast
    loadScript(JS + "fx.js");   // sparks, glow, hover lift, tick bursts, focus aura, home dial and ticker
    if (/work-space\.html$/.test(location.pathname)) { loadScript(JS + "workspace-xd.js"); }   // Work Space XD + hide-after-3-seconds
    loadScript(JS + "supabase-config.js", function () {
      cfg = window.WHIMZYY_SUPABASE;
      if (!cfg || !cfg.url || cfg.url.indexOf("YOUR-") !== -1) {
        console.warn("Whimzyy: add your Supabase url + anon key in js/supabase-config.js");
        return;
      }
      if (window.supabase && window.supabase.createClient) { ready(); }
      else { loadScript("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.3/dist/umd/supabase.js", ready); }
    });
  }

  /* ---- shared with the Growth and Search Homies pages ---- */
  function readJson(k) { try { return JSON.parse(LS.getItem(k)); } catch (e) { return null; } }
  function dayKey(ms) { return new Date(ms).toLocaleDateString("en-CA"); }
  // Overall progress: for each day since you started (at most the last 30), the average of
  //   focus time / your daily goal   and   tasks finished / 3     (each capped at 100%),
  // then the average of those days. "today" is just today's score.
  function computeProgress() {
    var goal = (Number(LS.getItem("whimzyy-goal")) || 120) * 60;
    var sessions = readJson("whimzyy-sessions") || [], tasks = readJson("whimzyy-tasks") || [];
    var days = {};
    function day(k) { return days[k] || (days[k] = { sec: 0, done: 0 }); }
    sessions.forEach(function (x) { if (x && x.start) { day(dayKey(x.start)).sec += x.seconds || 0; } });
    tasks.forEach(function (t) { if (t && t.done && t.doneAt) { day(dayKey(t.doneAt)).done += 1; } });
    var keys = Object.keys(days).sort();
    var todayKey = dayKey(Date.now());
    if (!keys.length) { return { overall: 0, today: 0 }; }
    function score(k) { var d = days[k] || { sec: 0, done: 0 }; return (Math.min(1, d.sec / goal) + Math.min(1, d.done / 3)) / 2; }
    var first = new Date(keys[0] + "T00:00:00"), last30 = new Date(); last30.setDate(last30.getDate() - 29); last30.setHours(0, 0, 0, 0);
    var from = first > last30 ? first : last30, total = 0, n = 0;
    for (var d = new Date(from); dayKey(d.getTime()) <= todayKey; d.setDate(d.getDate() + 1)) { total += score(dayKey(d.getTime())); n += 1; }
    return { overall: Math.round(total / Math.max(1, n) * 100), today: Math.round(score(todayKey) * 100) };
  }
  // keeps your row in "profiles" fresh so friends see your latest percentage (only if you picked a @username)
  function publishProgress(force) {
    if (!client || !current || !uid) { return; }
    var last = Number(LS.getItem("whimzyy-ext-progress-at")) || 0;
    if (!force && Date.now() - last < 10 * 60 * 1000) { return; }
    var p = computeProgress();
    LS.setItem("whimzyy-ext-progress-at", String(Date.now()));
    client.from("profiles").update({ progress: p.overall, today: p.today, updated_at: new Date().toISOString() }).eq("user_id", uid).then(function () {}, function () {});
    publishShares();
  }
  // Small summaries (never your journal text or notes) of Habits, Productivity and Dayverse, uploaded only
  // for the sections you switched on in Search Homies. A switched-off section is uploaded as empty (null).
  // Who may read them is decided in the database (sql/progress-share.sql).
  function lastDays(n) { var a = []; for (var i = n - 1; i >= 0; i--) { var d = new Date(); d.setDate(d.getDate() - i); a.push(dayKey(d.getTime())); } return a; }
  function summarizeHabits() {
    var h = readJson("whimzyy-habits") || {}, list = Array.isArray(h.list) ? h.list : [], log = h.log || {}, days = lastDays(30), today = days[days.length - 1];
    return { habits: list.slice(0, 20).map(function (x) {
      var from = x.start || days[0], n = 0, done = 0, streak = 0, k;
      days.forEach(function (d) { if (d >= from && d <= today) { n += 1; if ((log[d] || []).indexOf(x.id) > -1) { done += 1; } } });
      for (var i = days.length - 1; i >= 0; i--) { k = days[i]; if (k < from) { break; } if ((log[k] || []).indexOf(x.id) > -1) { streak += 1; } else if (k !== today) { break; } }
      return { name: String(x.name || "").slice(0, 60), pct: n ? Math.round(done / n * 100) : 0, streak: streak };
    }) };
  }
  function summarizeProductivity() {
    var sessions = readJson("whimzyy-sessions") || [], tasks = readJson("whimzyy-tasks") || [], days = lastDays(7), min = {}, done = {}, total30 = 0, from30 = lastDays(30)[0];
    sessions.forEach(function (x) { if (x && x.start) { var k = dayKey(x.start); min[k] = (min[k] || 0) + (x.seconds || 0) / 60; if (k >= from30) { total30 += (x.seconds || 0) / 60; } } });
    tasks.forEach(function (t) { if (t && t.done && t.doneAt) { var k = dayKey(t.doneAt); done[k] = (done[k] || 0) + 1; } });
    var p = computeProgress();
    return { overall: p.overall, today: p.today, week: days.map(function (k) { return { d: k, min: Math.round(min[k] || 0), tasks: done[k] || 0 }; }), focus30: Math.round(total30), goal: Number(LS.getItem("whimzyy-goal")) || 120 };
  }
  function summarizeDayverse() {
    var moods = readJson("whimzyy-moods") || {}, from = lastDays(30)[0], counts = {}, n = 0;
    Object.keys(moods).forEach(function (k) { if (k >= from) { counts[moods[k]] = (counts[moods[k]] || 0) + 1; n += 1; } });
    var cnt = function (k) { var v = readJson(k); return Array.isArray(v) ? v.length : (v && typeof v === "object" ? Object.keys(v).length : 0); };
    return { moodDays: n, moods: counts, journal: cnt("whimzyy-journal"), manifest: cnt("whimzyy-manifest"), vision: cnt("whimzyy-vision-done") };
  }
  async function publishShares() {
    try {
      var r = await client.from("profiles").select("share_dayverse,share_habits,share_productivity").eq("user_id", uid).maybeSingle();
      if (!r || r.error || !r.data) { return; }
      await client.from("progress_shares").upsert({
        user_id: uid,
        habits: r.data.share_habits ? summarizeHabits() : null,
        productivity: r.data.share_productivity ? summarizeProductivity() : null,
        dayverse: r.data.share_dayverse ? summarizeDayverse() : null,
        updated_at: new Date().toISOString()
      });
    } catch (e) { /* not set up yet: sql/progress-share.sql */ }
  }
  window.WhimzyyAuth = { client: null, user: null, loaded: false, computeProgress: computeProgress, publishProgress: publishProgress, publishShares: publishShares };

  function ready() {
    client = window.supabase.createClient(cfg.url, cfg.anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
    window.WhimzyyAuth.client = client;
    var onDom = function () {
      addButton();
      client.auth.getSession().then(function (r) { setUser(r.data && r.data.session ? r.data.session.user : null); });
      if (pendingOpen) { pendingOpen = false; openModal(); }
      client.auth.onAuthStateChange(function (ev, session) { setUser(session ? session.user : null); });
    };
    if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", onDom); } else { onDom(); }
  }

  function who(u) {
    if (!u) { return "Account"; }
    if (u.is_anonymous) { return (u.user_metadata && u.user_metadata.display_name) || "Guest"; }
    var m = u.user_metadata || {};
    return (m.name_set && m.display_name) || (u.email || "Account").replace(/@.*$/, "");
  }
  // a person who logged in with an email but has not chosen a name yet
  function needsName(u) {
    return !!(u && !u.is_anonymous && !(u.user_metadata && u.user_metadata.name_set));
  }
  /* People who signed in with just a username (before PINs) are asked to set their 4-number PIN */
  var pinBox = null;
  function needsPin(u) {
    if (!u || u.is_anonymous || String(u.email || "").indexOf(FAKE) < 0) { return false; }
    if (u.user_metadata && u.user_metadata.pin_set) { return false; }
    try { if (sessionStorage.getItem("whimzyy-ext-pin-later")) { return false; } } catch (e) { /* ignore */ }
    return true;
  }
  function pinPrompt(u) {
    if (pinBox || !client || !document.body) { return; }
    var username = String(u.email || "").replace(FAKE, "");
    pinBox = el("div", "acct-overlay open"); pinBox.id = "wzPinPrompt";
    var card = el("div", "acct-card");
    card.appendChild(el("h2", "", "Set your PIN 🔐"));
    card.appendChild(el("p", "acct-sub", "Hey " + username + "! Right now your account is protected by your username only, so anyone who knows it could log in as you. Choose a 4-number PIN to lock it. You will use it every time you log in."));
    var form = el("form", "acct-form");
    var a = pinField("New 4-number PIN", "new-password"), b = pinField("Confirm PIN (write it again)", "new-password");
    var m = el("p", "acct-msg", "");
    var go = el("button", "acct-btn-main", "Save my PIN"); go.type = "submit";
    var later = el("button", "acct-link", "Remind me later"); later.type = "button";
    form.appendChild(a); form.appendChild(b); form.appendChild(m); form.appendChild(go); form.appendChild(later);
    card.appendChild(form); pinBox.appendChild(card); document.body.appendChild(pinBox);
    function done() { if (pinBox) { pinBox.remove(); pinBox = null; } }
    later.addEventListener("click", function () { try { sessionStorage.setItem("whimzyy-ext-pin-later", "1"); } catch (e) { /* ignore */ } done(); });
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var pin = a.input.value;
      if (!/^\d{4}$/.test(pin)) { m.textContent = "Your PIN must be exactly 4 numbers."; m.className = "acct-msg bad"; return; }
      if (pin !== b.input.value) { m.textContent = "The two PINs do not match. Write the same 4 numbers again."; m.className = "acct-msg bad"; return; }
      go.disabled = true; m.textContent = ""; m.className = "acct-msg";
      var r = await client.auth.updateUser({ password: "wz-" + username + "-" + pin, data: { pin_set: true } });
      if (r.error) { go.disabled = false; m.textContent = friendly(r.error); m.className = "acct-msg bad"; return; }
      if (r.data && r.data.user) { current = r.data.user; window.WhimzyyAuth.user = current; }
      m.textContent = "PIN saved ✓ Use it next time you log in.";
      setTimeout(done, 1200);
    });
    setTimeout(function () { a.input.focus(); }, 50);
  }

  /* ---- the welcome pop-up: "Welcome" after creating an account, "Welcome back" after logging in ---- */
  var pendingWelcome = null, welcomeBox = null, welcomeTimer = null;
  var WKEY = "whimzyy-welcome-pending";   // kept in sessionStorage, because logging in can reload the page once to pull saved data
  function dropBox() {
    if (welcomeBox) { var b = welcomeBox; welcomeBox = null; b.classList.remove("open"); setTimeout(function () { b.remove(); }, 250); }
  }
  function closeWelcome() { try { sessionStorage.removeItem(WKEY); } catch (e) { /* ignore */ } dropBox(); }
  function showWelcome(kind, name) {
    dropBox();
    var isNew = kind === "new";
    var box = el("div", "acct-overlay acct-welcome");
    box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", isNew ? "Welcome to Whimzyy" : "Welcome back");
    var card = el("div", "acct-card acct-welcome-card");
    card.appendChild(el("div", "acct-welcome-emoji", isNew ? "🎉" : "💛"));
    card.appendChild(el("h2", "", isNew ? "Welcome to Whimzyy, " + name + "!" : "Welcome back, " + name + "!"));
    card.appendChild(el("p", "acct-sub", isNew
      ? "Your account is ready. Your stars, tasks and journal will now be saved and synced on every device you log in on. Take a look around, and make it yours."
      : "So good to see you again. Your stars, tasks and journal are syncing, so you can pick up right where you left off."));
    var go = el("button", "acct-btn-main", isNew ? "Let's begin" : "Let's go");
    go.type = "button";
    go.addEventListener("click", closeWelcome);
    card.appendChild(go);
    box.appendChild(card);
    box.addEventListener("click", function (e) { if (e.target === box) { closeWelcome(); } });
    document.addEventListener("keydown", function esc(e) { if (e.key === "Escape") { document.removeEventListener("keydown", esc); closeWelcome(); } });
    document.body.appendChild(box);
    welcomeBox = box;
    requestAnimationFrame(function () { box.classList.add("open"); });
    go.focus({ preventScroll: true });
  }
  // shows the pending welcome as soon as the person has a name (people who still have to choose a name see it after that)
  function maybeWelcome(user) {
    var kind = pendingWelcome;
    if (!kind) { try { kind = sessionStorage.getItem(WKEY); } catch (e) { /* ignore */ } }
    if (!kind || !user || needsName(user) || welcomeBox) { return; }
    pendingWelcome = null;
    showWelcome(kind, who(user));
  }
  window.WhimzyyAuth = window.WhimzyyAuth || {};
  window.WhimzyyAuth.showWelcome = showWelcome;
  window.WhimzyyAuth.setAvatar = setAvatar;
  window.WhimzyyAuth.openBackup = function () { openBackup(); };
  window.WhimzyyAuth.setUser = function (u) { setUser(u); };
  window.WhimzyyAuth.logout = async function () { await flush(); await client.auth.signOut(); clearLocal(); location.reload(); };

  function setUser(u) {
    if (u && u.is_anonymous) {            // guest accounts no longer exist: an old guest session is ended and must log in
      if (client) { client.auth.signOut().then(function () { clearLocal(); location.reload(); }, function () {}); }
      u = null;
    }
    current = u;
    window.WhimzyyAuth.user = u; window.WhimzyyAuth.loaded = true;
    try { window.dispatchEvent(new CustomEvent("whimzyy-auth", { detail: { user: u } })); } catch (e) { /* ignore */ }
    if (u && client) { setTimeout(function () { publishProgress(false); }, 3000); }
    if (needsPin(u)) { setTimeout(function () { if (needsPin(current)) { pinPrompt(current); } }, 1200); }
    askName = needsName(u);
    if (u && !askName) { maybeWelcome(u); }
    if (u) { clearInterval(trialTimer); }
    if (u && gate) { gate = false; if (!askName) { closeModal(); } }
    if (askName) { openModal(); }
    if (!u && !gate && needsGate()) { startTrial(); }
    if (btnLabel) {
      btnLabel.textContent = who(u);
      var b = document.getElementById("acctBtn");
      if (b) { b.title = u ? who(u) : "Log in"; b.setAttribute("aria-label", b.title); }
    }
    if (u) { startSync(client, u); loadAvatar(u); } else { stopSync(); setAvatar(""); }
    if (modal && modal.classList.contains("open")) { render(); }
  }

  /* ---- the account button shows the person's own photo (from Search Homies / Account) instead of the icon ---- */
  var AVKEY = "wz-avatar";   // not a "whimzyy-" key, so it is never synced; it is only a cache of profiles.avatar for this device
  function cachedAvatar() {
    try { var o = JSON.parse(LS.getItem(AVKEY)); if (o && o.pic && (!uid || !o.uid || o.uid === uid)) { return o.pic; } } catch (e) { /* ignore */ }
    return "";
  }
  function paintTopAvatar(pic) {
    var b = document.getElementById("acctBtn"); if (!b) { return; }
    var img = b.querySelector("img"); if (!img) { return; }
    if (pic) { img.src = pic; img.classList.add("acct-photo"); }
    else { img.src = ROOT + "stickers/accounts.png"; img.classList.remove("acct-photo"); }
  }
  function setAvatar(pic) {
    try { if (pic) { origSet.call(LS, AVKEY, JSON.stringify({ uid: current && current.id, pic: pic })); } else { origRemove.call(LS, AVKEY); } } catch (e) { /* ignore */ }
    paintTopAvatar(pic || "");
  }
  function loadAvatar(u) {
    if (!u || !client) { return; }
    client.from("profiles").select("avatar").eq("user_id", u.id).maybeSingle().then(function (r) {
      if (r && !r.error) { setAvatar(r.data && r.data.avatar ? r.data.avatar : ""); }
    }, function () { /* offline: keep the cached one */ });
  }

  function addButton() {
    if (document.getElementById("acctBtn")) { return; }
    var nav = document.querySelector(".top-nav");
    if (!nav) { return; }
    var a = el("a", "tab acct-btn");
    a.id = "acctBtn"; a.href = "#"; a.title = "Your account";
    if (/account\.html$/.test(location.pathname)) { a.classList.add("active"); }   // same colour as the page, like Home and About Us
    var img = el("img", "icon"); img.src = ROOT + "stickers/accounts.png"; img.alt = "Account";
    btnLabel = el("span", "acct-sr", who(current));   // hidden text: icon only, but screen readers still get the name
    a.appendChild(img); a.appendChild(btnLabel);
    a.href = ROOT + "html/account.html";
    a.addEventListener("click", function (e) {
      e.preventDefault();
      if (!client) { pendingOpen = true; return; }
      // logged in: the Account page. Not logged in: the log in / sign up box.
      if (current && !current.is_anonymous && !needsName(current)) { if (location.href.split("#")[0].split("?")[0] !== a.href) { location.href = a.href; } return; }
      openModal();
    });
    var cached = cachedAvatar(); if (cached) { setTimeout(function () { paintTopAvatar(cached); }, 0); }
    nav.appendChild(a);
  }

  function openModal() {
    if (!modal) {
      modal = el("div", "acct-overlay");
      modal.addEventListener("click", function (e) { if (e.target === modal) { closeModal(); } });
      document.body.appendChild(modal);
      document.addEventListener("keydown", function (e) { if (e.key === "Escape") { closeModal(); } });
      window.addEventListener("whimzyy-sync-status", function () { if (modal.classList.contains("open")) { paintStatus(); } });
    }
    modal.classList.add("open");
    render();
  }
  function closeModal() { if (gate || needsName(current)) { return; } askName = false; if (modal) { modal.classList.remove("open"); } }

  var mode = "choose";          // choose | login | signup
  var msg = { text: "", bad: false };

  function field(type, label, ph, auto) {
    var wrap = el("label", "acct-field");
    wrap.appendChild(el("span", "", label));
    var i = el("input"); i.type = type; i.placeholder = ph; i.autocomplete = auto;
    wrap.appendChild(i); wrap.input = i;
    return wrap;
  }
  function pinField(label, auto) {
    var f = field("password", label, "4 numbers", auto);
    f.input.inputMode = "numeric"; f.input.maxLength = 4; f.input.pattern = "[0-9]*"; f.input.setAttribute("aria-label", label);
    f.input.addEventListener("input", function () { f.input.value = f.input.value.replace(/\D/g, "").slice(0, 4); });
    return f;
  }
  function paintStatus() {
    var s = modal.querySelector(".acct-sync");
    if (!s) { return; }
    var t = { syncing: "Syncing…", synced: "All saved to the cloud ✓", error: "Not saved yet: " + lastError, off: "" }[lastStatus] || "";
    s.textContent = t;
  }
  function say(t, bad) { msg = { text: t, bad: !!bad }; var m = modal && modal.querySelector(".acct-msg"); if (m) { m.textContent = t; m.className = "acct-msg" + (bad ? " bad" : ""); } }

  function render() {
    modal.textContent = "";
    var card = el("div", "acct-card");
    if (askName) {
      card.appendChild(el("h2", "", "What should we call you?"));
      card.appendChild(el("p", "acct-sub", "Pick any name you like. It shows on your account and goes with your saved stars, tasks and journal."));
      var nf = field("text", "Your name", "e.g. Ami", "nickname");
      nf.input.maxLength = 24;
      nf.input.value = ((current.user_metadata && current.user_metadata.display_name) || "").trim();
      var nm = el("p", "acct-msg", "");
      var nsave = el("button", "acct-btn-main", "Save my name"); nsave.type = "submit";
      var nform = el("form", "acct-form");
      nform.appendChild(nf); nform.appendChild(nm); nform.appendChild(nsave);
      nform.addEventListener("submit", async function (e) {
        e.preventDefault();
        var name = nf.input.value.replace(/\s+/g, " ").trim();
        if (name.length < 2) { nm.textContent = "Type a name with at least 2 letters."; nm.className = "acct-msg bad"; return; }
        nsave.disabled = true; nsave.textContent = "Saving…";
        var r = await client.auth.updateUser({ data: { display_name: name, name_set: true } });
        if (r.error) { nm.textContent = r.error.message; nm.className = "acct-msg bad"; nsave.disabled = false; nsave.textContent = "Save my name"; return; }
        askName = false;
        setUser(r.data.user);
        closeModal();
        maybeWelcome(r.data.user);
      });
      card.appendChild(nform);
      modal.appendChild(card);
      setTimeout(function () { nf.input.focus(); }, 50);
      return;
    }
    if (!gate) {
      var x = el("button", "acct-x", "✕"); x.type = "button"; x.setAttribute("aria-label", "Close");
      x.addEventListener("click", closeModal);
      card.appendChild(x);
    }
    var isGuest = current && current.is_anonymous;
    var isGuestBox = false;

    if (current && !isGuest) {
      card.appendChild(el("h2", "", "Hey, " + who(current)));
      card.appendChild(el("p", "acct-sub", "Username: " + String(current.email || "").replace(FAKE, "")));
      card.appendChild(el("p", "acct-sync", ""));
      var ren = el("button", "acct-link", "✏️ Change my name"); ren.type = "button";
      ren.addEventListener("click", function () { askName = true; render(); });
      card.appendChild(ren);
      var bk = el("button", "acct-btn-alt", "💾 Backup & restore"); bk.type = "button";
      bk.addEventListener("click", function () { closeModal(); openBackup(); });
      card.appendChild(bk);
      var out = el("button", "acct-btn-main", "Log out"); out.type = "button";
      out.addEventListener("click", async function () {
        out.disabled = true; out.textContent = "Saving…";
        await flush();
        await client.auth.signOut();
        clearLocal(); location.reload();
      });
      card.appendChild(out);
    } else {
      card.appendChild(el("h2", "", isGuest ? "Hey, " + who(current) : (gate ? "Welcome to Whimzyy" : "Join Whimzyy")));
      if (isGuest) {
        card.appendChild(el("p", "acct-sub", "You're a guest. Save your progress with an email so you never lose your stars, themes and streaks."));
        card.appendChild(el("p", "acct-sync", ""));
        isGuestBox = true;
      } else if (mode === "choose") {
        card.appendChild(el("p", "acct-sub", gate ? "Create an account or log in. Your stars and progress stay with you on every device." : "Log in to keep everything synced across your devices."));
      }
      if (!current && mode === "choose") {
        var s = el("button", "acct-btn-main", "Create account"); s.type = "button";
        s.addEventListener("click", function () { mode = "signup"; say(""); render(); });
        var lg = el("button", "acct-btn-alt", "Log in"); lg.type = "button";
        lg.addEventListener("click", function () { mode = "login"; say(""); render(); });
        card.appendChild(s); card.appendChild(lg);
      } else {
        var signup = isGuest ? mode !== "login" : mode === "signup";
        if (isGuest) { card.appendChild(el("h3", "", "Save my progress")); }
        var em = field("text", "Username", signup ? "pick a username" : "your username", "username");
        em.input.maxLength = 20; em.input.autocapitalize = "none"; em.input.spellcheck = false;
        var go = el("button", "acct-btn-main", signup ? (isGuest ? "Save my account" : "Create account") : "Log in"); go.type = "button";
        var form = el("form", "acct-form");
        form.appendChild(em);
        var pin1 = pinField(signup ? "Your 4-number PIN" : "Your PIN", signup ? "new-password" : "current-password"), pin2 = null;
        form.appendChild(pin1);
        if (signup) { pin2 = pinField("Confirm PIN (write it again)", "new-password"); form.appendChild(pin2); }
        var m = el("p", "acct-msg" + (msg.bad ? " bad" : ""), msg.text);
        form.appendChild(m); form.appendChild(go);
        form.addEventListener("submit", function (e) { e.preventDefault(); submit(signup, em.input.value.trim(), pin1.input.value, pin2 ? pin2.input.value : null, go); });
        go.type = "submit";
        card.appendChild(form);
        var sw = el("button", "acct-link", signup ? "I already have an account" : (isGuest ? "Save as a new account instead" : "I need an account")); sw.type = "button";
        sw.addEventListener("click", function () { mode = signup ? "login" : "signup"; say(""); render(); });
        card.appendChild(sw);
        if (isGuest && !signup) { card.appendChild(el("p", "acct-sub small", "Logging in switches to that account. Anything new you did as a guest is merged into it.")); }
        if (!current) {
          var back = el("button", "acct-link", "← Back"); back.type = "button";
          back.addEventListener("click", function () { mode = "choose"; say(""); render(); });
          card.appendChild(back);
        }
      }
    }
    modal.appendChild(card);
    paintStatus();
  }

  // turns Supabase's technical messages into something a person can act on
  function friendly(err) {
    var m = (err && err.message) || "";
    if (/rate limit|too many|over_email_send_rate_limit|security purposes/i.test(m + " " + ((err && err.code) || ""))) {
      return "Too many sign-up emails were sent just now. Please wait a few minutes and try again.";
    }
    return m || "Something went wrong. Please try again.";
  }

  // Login is by username. Supabase needs an email-shaped id, so the username becomes a private, never-mailed address.
  var FAKE = "@users.whimzyy.app";
  function cleanName(v) { return String(v || "").trim().toLowerCase(); }
  function nameOk(v) { return /^[a-z0-9][a-z0-9_.]{2,19}$/.test(v); }
  async function submit(signup, username, pin, pin2, btn) {
    username = cleanName(username);
    if (!nameOk(username)) { say("Username: 3 to 20 letters, numbers, _ or . (no spaces).", true); return; }
    if (!/^\d{4}$/.test(pin || "")) { say("Your PIN must be exactly 4 numbers.", true); return; }
    if (signup && pin !== pin2) { say("The two PINs do not match. Write the same 4 numbers again.", true); return; }
    var password = "wz-" + username + "-" + pin;   // Supabase needs 6+ characters, so the 4-number PIN is wrapped with the username
    var email = username + FAKE;
    btn.disabled = true; say("");
    var isGuest = current && current.is_anonymous, r;
    try {
      if (signup && isGuest) {
        r = await client.auth.updateUser({ email: email, password: password, data: { display_name: username, name_set: true } });
        if (!r.error) { say("Saved! If asked, confirm the link we emailed you."); setUser(r.data.user); btn.disabled = false; return; }
      } else if (signup) {
        r = await client.auth.signUp({ email: email, password: password, options: { data: { display_name: username, name_set: true, pin_set: true } } });
        if (!r.error && !r.data.session) { say("That username may be taken, or sign-up needs one setting changed (turn off Confirm email in Supabase). Try another username.", true); btn.disabled = false; return; }
      } else {
        r = await client.auth.signInWithPassword({ email: email, password: password });
        if (r.error && /invalid login|credentials/i.test((r.error.message || "") + " " + (r.error.code || ""))) {
          // accounts made before PINs existed have no PIN yet: let them in once, then they must set one
          var old = await client.auth.signInWithPassword({ email: email, password: "wz-" + username + "-login-v1" });
          if (!old.error) { r = old; try { sessionStorage.removeItem("whimzyy-ext-pin-later"); } catch (e2) { /* ignore */ } }
        }
      }
      if (r.error) {
        var em = (r.error.message || "") + " " + (r.error.code || "");
        if (signup && /already|registered|exists|taken/i.test(em)) { say("Sorry, \"" + username + "\" is already taken. Please pick another username.", true); }
        else if (!signup && /invalid login|credentials/i.test(em)) { say("Wrong username or PIN. Check them and try again, or create an account.", true); }
        else { say(friendly(r.error), true); }
        btn.disabled = false; return;
      }
      closeModal();
      pendingWelcome = signup ? "new" : "back";
      try { sessionStorage.setItem(WKEY, pendingWelcome); } catch (e3) { /* ignore */ }
      maybeWelcome(r.data && r.data.user);
    } catch (e) { say("Something went wrong. Check your connection.", true); btn.disabled = false; }
  }

  boot();
})();
