/* ==========================================================
   account.js  (html/account.html)
   Your own page: profile picture, name, @username, progress, followers and following,
   public / private, what you share, and your settings (name, PIN, backup, log out).
   Requests, search and study rooms stay on Search Homies.
   ========================================================== */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var FAKE = "@users.whimzyy.app";
  var msg = $("acMsg"), meBox = $("acMe"), homiesBox = $("acHomies"), setBox = $("acSettings"), listBox = $("acList");
  var tabA = $("acTabFollowers"), tabB = $("acTabFollowing");
  var auth = null, me = null, profile = null, tab = "followers";

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) { n.className = cls; } if (text != null) { n.textContent = text; } return n; }
  function db() { return auth.client; }
  function say(t, bad) { msg.textContent = t || ""; msg.hidden = !t; msg.style.color = bad ? "#ffb4b4" : ""; }
  function whenAuth(cb) {
    var t = setTimeout(function () { cb(null); }, 6000);
    function ok() { clearTimeout(t); cb(window.WhimzyyAuth); }
    if (window.WhimzyyAuth && window.WhimzyyAuth.loaded) { ok(); return; }
    window.addEventListener("whimzyy-auth", function h() {
      if (window.WhimzyyAuth && window.WhimzyyAuth.loaded) { window.removeEventListener("whimzyy-auth", h); ok(); }
    });
  }
  function shownName(u, p) {
    var m = (u && u.user_metadata) || {};
    return (p && p.display_name) || (m.name_set && m.display_name) || String((u && u.email) || "Homie").replace(/@.*$/, "");
  }
  function username(u) { return String((u && u.email) || "").replace(FAKE, ""); }

  /* ---------- pictures ---------- */
  function paintAvatar(div, p) {
    var a = p && p.avatar;
    if (a) { div.style.backgroundImage = 'url("' + a + '")'; div.style.backgroundSize = "cover"; div.style.backgroundPosition = "center"; div.textContent = ""; div.classList.add("has-pic"); }
    return div;
  }
  function squarePicture(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var side = Math.min(img.naturalWidth, img.naturalHeight), sx = (img.naturalWidth - side) / 2, sy = (img.naturalHeight - side) / 2;
        var c = document.createElement("canvas"); c.width = c.height = 256;
        c.getContext("2d").drawImage(img, sx, sy, side, side, 0, 0, 256, 256);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("That file is not a picture.")); };
      img.src = url;
    });
  }

  /* ---------- no @username yet: pick one (same rules as Search Homies) ---------- */
  function usernameForm() {
    meBox.hidden = false; meBox.textContent = "";
    meBox.appendChild(el("h2", "", "Choose your @username"));
    meBox.appendChild(el("p", "", "Friends find you with it. 3 to 20 letters, numbers, dots or underscores."));
    var form = el("form", "ac-block");
    var input = el("input"); input.placeholder = "e.g. cool.homie"; input.maxLength = 20; input.autocapitalize = "none"; input.spellcheck = false;
    input.setAttribute("aria-label", "Username");
    var go = el("button", "ac-btn", "Save"); go.type = "submit";
    var note = el("p", "ac-note", "");
    form.appendChild(input); form.appendChild(go); form.appendChild(note);
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var name = input.value.trim().toLowerCase();
      if (!/^[a-z0-9_.]{3,20}$/.test(name)) { note.textContent = "Use 3 to 20 letters, numbers, dots or underscores."; note.className = "ac-note bad"; return; }
      go.disabled = true;
      var p = auth.computeProgress();
      var r = await db().from("profiles").insert({ user_id: me.id, username: name, display_name: shownName(me, null), progress: p.overall, today: p.today, progress_public: false, dump_public: false });
      go.disabled = false;
      if (r.error) {
        note.textContent = (r.error.code === "23505" || /duplicate|unique/i.test(r.error.message || "")) ? "That username is taken. Try another." : r.error.message;
        note.className = "ac-note bad"; return;
      }
      boot();
    });
    meBox.appendChild(form);
  }

  /* ---------- you ---------- */
  async function counts() {
    var a = await db().from("follows").select("*", { count: "exact", head: true }).eq("followee_id", me.id).eq("status", "accepted");
    var b = await db().from("follows").select("*", { count: "exact", head: true }).eq("follower_id", me.id).eq("status", "accepted");
    return { followers: a.count || 0, following: b.count || 0 };
  }
  function stat(value, label, onClick) {
    var s = el(onClick ? "button" : "div", "sh-stat"); if (onClick) { s.type = "button"; s.addEventListener("click", onClick); }
    s.appendChild(el("b", "", String(value))); s.appendChild(el("span", "", label));
    return s;
  }
  function switchRow(on, label, onToggle) {
    var row = el("div", "ac-switchrow");
    var b = el("button", "sh-switch"); b.type = "button"; b.setAttribute("role", "switch"); b.setAttribute("aria-checked", on ? "true" : "false");
    b.setAttribute("aria-label", typeof label === "string" ? label : "switch");
    var t = el("span", "", typeof label === "string" ? label : "");
    b.addEventListener("click", async function () { b.disabled = true; await onToggle(b, t); b.disabled = false; });
    row.appendChild(b); row.appendChild(t);
    row._t = t; row._b = b;
    return row;
  }

  async function paintMe() {
    var c = await counts();
    var p = auth.computeProgress();
    meBox.hidden = false; meBox.textContent = "";

    var top = el("div", "ac-top");
    var av = paintAvatar(el("div", "sh-avatar sh-avatar-edit", (profile.display_name || profile.username).charAt(0)), profile);
    av.title = "Change your profile picture"; av.setAttribute("role", "button"); av.tabIndex = 0;
    top.appendChild(av);
    var id = el("div", "ac-id");
    id.appendChild(el("h2", "", profile.display_name || profile.username));
    id.appendChild(el("p", "", "@" + profile.username));
    var picRow = el("p", "sh-pic-row");
    var file = el("input"); file.type = "file"; file.accept = "image/*"; file.hidden = true;
    var chg = el("button", "sh-pic-btn", profile.avatar ? "📷 Change photo" : "📷 Add photo"); chg.type = "button";
    var pmsg = el("span", "sh-pic-msg", "");
    picRow.appendChild(chg);
    if (profile.avatar) { var rem = el("button", "sh-pic-btn", "Remove"); rem.type = "button"; picRow.appendChild(rem); rem.addEventListener("click", function () { savePicture(null); }); }
    picRow.appendChild(pmsg); picRow.appendChild(file);
    id.appendChild(picRow);
    top.appendChild(id);
    var ring = el("div", "sh-ring"); ring.style.setProperty("--p", p.overall);
    ring.setAttribute("role", "img"); ring.setAttribute("aria-label", "Overall progress " + p.overall + " percent");
    ring.appendChild(el("b", "", p.overall + "%"));
    top.appendChild(ring);
    meBox.appendChild(top);

    async function savePicture(dataUrl) {
      pmsg.textContent = "Saving...";
      var r = await db().from("profiles").update({ avatar: dataUrl }).eq("user_id", me.id);
      if (r.error) { pmsg.textContent = "Could not save the picture (" + (r.error.message || "try again") + ")"; return; }
      profile.avatar = dataUrl;
      if (auth.setAvatar) { auth.setAvatar(dataUrl || ""); }       // the account button in the top bar changes too
      paintMe();
    }
    chg.addEventListener("click", function () { file.click(); });
    av.addEventListener("click", function () { file.click(); });
    av.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); file.click(); } });
    file.addEventListener("change", async function () {
      var f = file.files && file.files[0]; if (!f) { return; }
      try { pmsg.textContent = "Preparing..."; await savePicture(await squarePicture(f)); } catch (err) { pmsg.textContent = err.message; }
    });

    var stats = el("div", "ac-stats");
    stats.appendChild(stat(c.followers, "followers", function () { setTab("followers"); }));
    stats.appendChild(stat(c.following, "following", function () { setTab("following"); }));
    stats.appendChild(stat(p.today + "%", "today"));
    var dump = stat("📸", "my day dump", function () { if (window.WzDump) { window.WzDump.openGallery({ userId: me.id, isMe: true }); } });
    stats.appendChild(dump);
    meBox.appendChild(stats);

    // ONE switch for everything (progress + day dump); public only when both are on
    var isPub = !!profile.progress_public && !!profile.dump_public;
    var ON = "Public account: anyone can follow you and see your Day Dump story";
    var OFF = "Private account: you approve requests, and only your followers see your Day Dump story";
    var priv = switchRow(isPub, isPub ? ON : OFF, async function (b, t) {
      var next = !isPub;
      var r = await db().from("profiles").update({ progress_public: next, dump_public: next }).eq("user_id", me.id);
      if (r.error) { t.textContent = "Could not save: " + (r.error.message || "try again"); return; }
      isPub = next; profile.progress_public = next; profile.dump_public = next;
      b.setAttribute("aria-checked", next ? "true" : "false"); t.textContent = next ? ON : OFF;
    });
    meBox.appendChild(priv);

    var shares = el("div", "ac-shares");
    shares.appendChild(el("h3", "", "Share my progress with people who can see me"));
    [["share_dayverse", "Dayverse"], ["share_habits", "Habits"], ["share_productivity", "Productivity"]].forEach(function (cfg) {
      shares.appendChild(switchRow(!!profile[cfg[0]], cfg[1], async function (b, t) {
        var next = !profile[cfg[0]], patch = {}; patch[cfg[0]] = next;
        var r = await db().from("profiles").update(patch).eq("user_id", me.id);
        if (r.error) { t.textContent = cfg[1] + " (could not save, run sql/stories.sql)"; return; }
        profile[cfg[0]] = next; b.setAttribute("aria-checked", next ? "true" : "false"); t.textContent = cfg[1];
        if (auth.publishShares) { auth.publishShares(); }
      }));
    });
    meBox.appendChild(shares);

    db().from("profiles").update({ progress: p.overall, today: p.today, updated_at: new Date().toISOString() }).eq("user_id", me.id).then(function () {}, function () {});
  }

  /* ---------- your homies ---------- */
  function setTab(name) {
    tab = name;
    tabA.classList.toggle("active", name === "followers"); tabA.setAttribute("aria-selected", name === "followers");
    tabB.classList.toggle("active", name === "following"); tabB.setAttribute("aria-selected", name === "following");
    paintList();
  }
  async function paintList() {
    listBox.textContent = "";
    var col = tab === "following" ? "follower_id" : "followee_id", other = tab === "following" ? "followee_id" : "follower_id";
    var r = await db().from("follows").select("follower_id,followee_id").eq(col, me.id).eq("status", "accepted");
    var ids = (r.data || []).map(function (x) { return x[other]; });
    if (!ids.length) {
      var li = el("li", "ac-empty", tab === "following" ? "You are not following anyone yet. Find homies on Search Homies." : "No followers yet. Share your @username with friends.");
      listBox.appendChild(li); return;
    }
    var pr = await db().from("public_profiles").select("*").in("user_id", ids);
    listBox.textContent = "";
    (pr.data || []).forEach(function (p) {
      var li = el("li", "ac-row"); li.tabIndex = 0;
      li.appendChild(paintAvatar(el("div", "sh-avatar", (p.display_name || p.username || "?").charAt(0)), p));
      var t = el("div", "");
      t.appendChild(el("b", "", p.display_name || p.username)); t.appendChild(el("small", "", "@" + p.username));
      li.appendChild(t);
      function open() { location.href = "profile.html?u=" + encodeURIComponent(p.username); }
      li.addEventListener("click", open);
      li.addEventListener("keydown", function (e) { if (e.key === "Enter") { open(); } });
      listBox.appendChild(li);
    });
  }

  /* ---------- settings ---------- */
  function block(title) { var b = el("div", "ac-block"); if (title) { b.appendChild(el("h3", "", title)); } return b; }
  function pinInput(label) {
    var l = el("label", "", label), i = el("input");
    i.type = "password"; i.inputMode = "numeric"; i.maxLength = 4; i.placeholder = "4 numbers"; i.autocomplete = "new-password";
    i.addEventListener("input", function () { i.value = i.value.replace(/\D/g, "").slice(0, 4); });
    l.appendChild(i); l.input = i; return l;
  }

  function paintSettings() {
    setBox.hidden = false; setBox.textContent = "";
    setBox.appendChild(el("h2", "", "Settings"));

    // name
    var nb = block("Your name");
    var nl = el("label", "", "Shown on your account and to your homies"), ni = el("input");
    ni.type = "text"; ni.maxLength = 24; ni.value = profile ? (profile.display_name || "") : shownName(me, null); ni.autocomplete = "nickname";
    nl.appendChild(ni);
    var nbtn = el("button", "ac-btn", "Save name"); nbtn.type = "button";
    var nnote = el("p", "ac-note", "");
    nbtn.addEventListener("click", async function () {
      var name = ni.value.replace(/\s+/g, " ").trim();
      if (name.length < 2) { nnote.textContent = "Type a name with at least 2 letters."; nnote.className = "ac-note bad"; return; }
      nbtn.disabled = true;
      var r = await db().auth.updateUser({ data: { display_name: name, name_set: true } });
      if (r.error) { nbtn.disabled = false; nnote.textContent = r.error.message; nnote.className = "ac-note bad"; return; }
      if (profile) { await db().from("profiles").update({ display_name: name }).eq("user_id", me.id); profile.display_name = name; }
      if (auth.setUser && r.data && r.data.user) { me = r.data.user; auth.setUser(me); }
      nbtn.disabled = false; nnote.textContent = "Saved ✓"; nnote.className = "ac-note good";
      if (profile) { paintMe(); }
    });
    nb.appendChild(nl); nb.appendChild(nbtn); nb.appendChild(nnote);
    setBox.appendChild(nb);

    // PIN
    var pb = block("Change your PIN 🔐");
    var p1 = pinInput("New 4-number PIN"), p2 = pinInput("Write it again");
    var pbtn = el("button", "ac-btn", "Save PIN"); pbtn.type = "button";
    var pnote = el("p", "ac-note", "");
    pbtn.addEventListener("click", async function () {
      var a = p1.input.value;
      if (!/^\d{4}$/.test(a)) { pnote.textContent = "Your PIN must be exactly 4 numbers."; pnote.className = "ac-note bad"; return; }
      if (a !== p2.input.value) { pnote.textContent = "The two PINs do not match."; pnote.className = "ac-note bad"; return; }
      pbtn.disabled = true;
      var r = await db().auth.updateUser({ password: "wz-" + username(me) + "-" + a, data: { pin_set: true } });
      pbtn.disabled = false;
      if (r.error) { pnote.textContent = r.error.message; pnote.className = "ac-note bad"; return; }
      p1.input.value = ""; p2.input.value = "";
      pnote.textContent = "PIN saved ✓ Use it next time you log in."; pnote.className = "ac-note good";
    });
    pb.appendChild(p1); pb.appendChild(p2); pb.appendChild(pbtn); pb.appendChild(pnote);
    setBox.appendChild(pb);

    // shortcuts
    var sb = block("Your stuff");
    var links = el("div", "ac-links");
    var bk = el("button", "ac-btn alt", "💾 Backup & restore"); bk.type = "button";
    bk.addEventListener("click", function () { if (auth.openBackup) { auth.openBackup(); } });
    var vb = el("a", "ac-btn alt", "🎨 Themes & sounds"); vb.href = "vibe.html";
    links.appendChild(bk); links.appendChild(vb);
    sb.appendChild(links);
    var sync = el("p", "ac-note", ""); sync.id = "acSync";
    sb.appendChild(sync);
    setBox.appendChild(sb);

    // log out
    var lb = block("");
    var out = el("button", "ac-btn", "Log out"); out.type = "button";
    out.addEventListener("click", async function () {
      out.disabled = true; out.textContent = "Saving…";
      try { await auth.logout(); } catch (e) { out.disabled = false; out.textContent = "Log out"; }
    });
    lb.appendChild(out);
    setBox.appendChild(lb);
    paintSync();
  }
  function paintSync() {
    var s = $("acSync"); if (!s) { return; }
    var st = window.WhimzyySync && window.WhimzyySync.status ? window.WhimzyySync.status() : "off";
    s.textContent = { syncing: "Syncing…", synced: "All saved to the cloud ✓", error: "Not saved yet: " + (window.WhimzyySync && window.WhimzyySync.error ? window.WhimzyySync.error() : ""), off: "" }[st] || "";
  }
  window.addEventListener("whimzyy-sync-status", paintSync);

  /* ---------- start ---------- */
  async function boot() {
    me = auth && auth.user;
    if (!me || me.is_anonymous) { say("Log in to see your account 🔐"); meBox.hidden = homiesBox.hidden = setBox.hidden = true; return; }
    say("");
    var r = await db().from("profiles").select("*").eq("user_id", me.id).maybeSingle();
    if (r.error) { say("Could not load your account (" + (r.error.message || "try again") + "). Did you run sql/growth.sql in Supabase?", true); paintSettings(); return; }
    profile = r.data || null;
    paintSettings();
    if (!profile) { usernameForm(); return; }
    if (profile.avatar && auth.setAvatar) { auth.setAvatar(profile.avatar); }
    homiesBox.hidden = false;
    await paintMe();
    setTab("followers");
  }

  tabA.addEventListener("click", function () { setTab("followers"); });
  tabB.addEventListener("click", function () { setTab("following"); });

  whenAuth(function (a) {
    auth = a;
    if (!auth || !auth.client) { say("Could not reach your account right now. Check your connection and refresh.", true); return; }
    boot();
    window.addEventListener("whimzyy-auth", function () { if (auth.user && !profile && !me) { boot(); } });
  });
})();
