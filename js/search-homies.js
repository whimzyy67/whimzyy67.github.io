/* search-homies.js: pick a @username, find friends, follow them and see their progress %.
   Tables come from sql/growth.sql (profiles, follows, and the public_profiles view). */
(function () {
  "use strict";

  var searchForm = document.getElementById("shSearchForm");
  var searchInput = document.getElementById("shSearch");
  var resultsBox = document.getElementById("shResults");
  var accountBox = document.getElementById("shAccount");
  var listBox = document.getElementById("shList");
  var tabFollowing = document.getElementById("shTabFollowing");
  var tabFollowers = document.getElementById("shTabFollowers");

  var auth = null, me = null, profile = null, tab = "following", following = {}, timer = null;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text != null) { n.textContent = text; }
    return n;
  }
  function whenAuth(cb) {
    var t = setTimeout(function () { cb(null); }, 6000);
    function ok() { clearTimeout(t); cb(window.WhimzyyAuth); }
    if (window.WhimzyyAuth && window.WhimzyyAuth.loaded) { ok(); return; }
    window.addEventListener("whimzyy-auth", function h() {
      if (window.WhimzyyAuth && window.WhimzyyAuth.loaded) { window.removeEventListener("whimzyy-auth", h); ok(); }
    });
  }
  function note(box, text) { box.textContent = ""; box.appendChild(el("p", box === resultsBox ? "sh-hint" : "sh-empty", text)); }
  function db() { return auth.client; }
  function firstName(u) {
    var m = (u && u.user_metadata) || {};
    return (m.name_set && m.display_name) || ((u && u.email) || "Homie").split("@")[0];
  }

  /* ---------- profile pictures ----------
     The picture is squeezed to a small square (256 px) and saved as text in profiles.avatar (see sql/profile-picture.sql).
     Everyone who can see your profile sees it; without a picture the first letter of the name is shown. */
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

  /* one person as a row: avatar, name, @username, and progress (or a lock) */
  function personRow(p, extra) {
    var row = el("li", "sh-row");
    row.title = "Tap to see their Day Dump";
    row.style.cursor = "pointer";
    row.addEventListener("click", function (e) {
      if (e.target.closest("button")) { return; }
      if (window.WzDump) { window.WzDump.openGallery({ userId: p.user_id, name: p.display_name || p.username, isMe: false }); }
    });
    row.appendChild(paintAvatar(el("div", "sh-avatar small", (p.display_name || p.username || "?").charAt(0)), p));
    var id = el("div", "sh-id");
    id.appendChild(el("h2", "", p.display_name || p.username));
    id.appendChild(el("p", "", "@" + p.username));
    row.appendChild(id);
    if (extra && window.WzStudy && following[p.user_id] === "accepted") {
      // homies you follow get a "Study" button beside Follow: it rings them for a 1-to-1 study session
      var acts = el("div", "sh-actions");
      var sb = el("button", "wz-study-btn", "📚 Study"); sb.type = "button"; sb.title = "Study together with " + (p.display_name || p.username);
      sb.addEventListener("click", function () { window.WzStudy.invite(p); });
      acts.appendChild(sb); acts.appendChild(extra);
      row.appendChild(acts);
    } else if (extra) { row.appendChild(extra); } else { row.appendChild(el("span")); }
    var bar = el("div", "sh-bar");
    if (p.progress == null) {
      bar.appendChild(el("span", "", "🔒 Progress is private"));
    } else {
      var track = el("i"), fill = el("b"); fill.style.width = Math.max(0, Math.min(100, p.progress)) + "%"; track.appendChild(fill);
      bar.appendChild(track);
      bar.appendChild(el("span", "", p.progress + "% overall" + (p.today != null ? " · " + p.today + "% today" : "")));
    }
    row.appendChild(bar);
    return row;
  }

  /* Follow / Requested / Following. Private accounts get a request first; public ones accept straight away. */
  function followLabel(id, fromFollowers) {
    var st = following[id];
    if (st === "accepted") { return "Following"; }
    if (st === "pending") { return "Requested"; }
    return fromFollowers ? "Follow back" : "Follow";
  }
  function followButton(p, onChange, fromFollowers) {
    var b = el("button", "sh-follow" + (following[p.user_id] ? " on" : ""), followLabel(p.user_id, fromFollowers));
    b.type = "button";
    b.addEventListener("click", async function () {
      b.disabled = true;
      if (following[p.user_id]) {                      // Following or Requested: tap again to undo it
        var d = await db().from("follows").delete().eq("follower_id", me.id).eq("followee_id", p.user_id);
        if (!d.error) { delete following[p.user_id]; }
      } else {
        var r = await db().from("follows").insert({ follower_id: me.id, followee_id: p.user_id }).select("status").maybeSingle();
        if (!r.error) { following[p.user_id] = (r.data && r.data.status) || "pending"; }
      }
      b.disabled = false;
      b.textContent = followLabel(p.user_id, fromFollowers);
      b.classList.toggle("on", !!following[p.user_id]);
      if (onChange) { onChange(); }
    });
    return b;
  }

  /* ---------- your account (bottom of the left side) ---------- */
  async function loadProfile() {
    var r = await db().from("profiles").select("*").eq("user_id", me.id).maybeSingle();
    if (r.error) {
      console.warn("Whimzyy profiles error:", r.error);
      note(accountBox, "Could not load your account. Run sql/growth.sql in Supabase first. (Supabase says: " + (r.error.message || r.error.code || "unknown error") + ")");
      return false;
    }
    profile = r.data || null;
    return true;
  }

  function usernameForm() {
    accountBox.textContent = "";
    var form = el("form", "sh-form");
    form.appendChild(el("h2", "", "Choose your @username"));
    form.appendChild(el("p", "", "Friends find you with it. 3 to 20 letters, numbers, dots or underscores."));
    var row = el("div", "row");
    var input = el("input"); input.placeholder = "e.g. cool.homie"; input.maxLength = 20; input.autocapitalize = "none"; input.spellcheck = false;
    input.setAttribute("aria-label", "Username");
    var go = el("button", "sh-follow", "Save"); go.type = "submit";
    row.appendChild(input); row.appendChild(go);
    var msg = el("p", "sh-msg", "");
    form.appendChild(row); form.appendChild(msg);
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var name = input.value.trim().toLowerCase();
      if (!/^[a-z0-9_.]{3,20}$/.test(name)) { msg.textContent = "Use 3 to 20 letters, numbers, dots or underscores."; msg.className = "sh-msg bad"; return; }
      go.disabled = true;
      var p = auth.computeProgress();
      var r = await db().from("profiles").insert({ user_id: me.id, username: name, display_name: firstName(me), progress: p.overall, today: p.today, progress_public: false, dump_public: false });
      go.disabled = false;
      if (r.error) {
        msg.textContent = (r.error.code === "23505" || /duplicate|unique/i.test(r.error.message || "")) ? "That username is taken. Try another." : r.error.message;
        msg.className = "sh-msg bad"; return;
      }
      await boot();
    });
    accountBox.appendChild(form);
    setTimeout(function () { input.focus(); }, 50);
  }

  async function counts() {
    var a = await db().from("follows").select("*", { count: "exact", head: true }).eq("followee_id", me.id).eq("status", "accepted");
    var b = await db().from("follows").select("*", { count: "exact", head: true }).eq("follower_id", me.id).eq("status", "accepted");
    return { followers: a.count || 0, following: b.count || 0 };
  }

  async function paintAccount() {
    var c = await counts();
    var p = auth.computeProgress();
    accountBox.textContent = "";
    var av = paintAvatar(el("div", "sh-avatar", (profile.display_name || profile.username).charAt(0)), profile);
    av.classList.add("sh-avatar-edit"); av.title = "Change your profile picture"; av.setAttribute("role", "button"); av.tabIndex = 0;
    accountBox.appendChild(av);
    var id = el("div", "sh-id");
    id.appendChild(el("h2", "", profile.display_name || profile.username));
    id.appendChild(el("p", "", "@" + profile.username));
    // change / remove the profile picture
    var picRow = el("p", "sh-pic-row");
    var file = el("input"); file.type = "file"; file.accept = "image/*"; file.hidden = true;
    var chg = el("button", "sh-pic-btn", profile.avatar ? "📷 Change photo" : "📷 Add photo"); chg.type = "button";
    var msg = el("span", "sh-pic-msg", "");
    picRow.appendChild(chg);
    if (profile.avatar) { var rem = el("button", "sh-pic-btn", "Remove"); rem.type = "button"; picRow.appendChild(rem); rem.addEventListener("click", function () { savePicture(null); }); }
    picRow.appendChild(msg); picRow.appendChild(file);
    id.appendChild(picRow);
    async function savePicture(dataUrl) {
      msg.textContent = "Saving...";
      var r = await db().from("profiles").update({ avatar: dataUrl }).eq("user_id", me.id);
      if (r.error) { msg.textContent = "Could not save the picture (" + (r.error.message || "try again") + ")"; return; }
      profile.avatar = dataUrl; paintAccount();
    }
    chg.addEventListener("click", function () { file.click(); });
    av.addEventListener("click", function () { file.click(); });
    av.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); file.click(); } });
    file.addEventListener("change", async function () {
      var f = file.files && file.files[0]; if (!f) { return; }
      try { msg.textContent = "Preparing..."; await savePicture(await squarePicture(f)); } catch (err) { msg.textContent = err.message; }
    });
    accountBox.appendChild(id);
    var ring = el("div", "sh-ring"); ring.style.setProperty("--p", p.overall);
    ring.setAttribute("role", "img"); ring.setAttribute("aria-label", "Overall progress " + p.overall + " percent");
    ring.appendChild(el("b", "", p.overall + "%"));
    accountBox.appendChild(ring);

    var stats = el("div", "sh-stats");
    var s1 = el("button", "sh-stat"); s1.type = "button"; s1.appendChild(el("b", "", String(c.followers))); s1.appendChild(el("span", "", "followers"));
    var s2 = el("button", "sh-stat"); s2.type = "button"; s2.appendChild(el("b", "", String(c.following))); s2.appendChild(el("span", "", "following"));
    var s3 = el("div", "sh-stat"); s3.appendChild(el("b", "", p.today + "%")); s3.appendChild(el("span", "", "today"));
    s1.addEventListener("click", function () { setTab("followers"); });
    s2.addEventListener("click", function () { setTab("following"); });
    stats.appendChild(s1); stats.appendChild(s2); stats.appendChild(s3);
    var s4 = el("button", "sh-stat sh-dump"); s4.type = "button"; s4.appendChild(el("b", "", "📸")); s4.appendChild(el("span", "", "my day dump"));
    s4.addEventListener("click", function () { if (window.WzDump) { window.WzDump.openGallery({ userId: me.id, isMe: true }); } });
    stats.appendChild(s4);
    accountBox.appendChild(stats);

    if (window.WzStudy) {
      var st = el("button", "wz-study-btn", "📚 Study together · create or join a group room"); st.type = "button";
      st.style.alignSelf = "center"; st.style.margin = "8px 0 2px";
      st.addEventListener("click", function () { location.href = window.WzStudy.lobbyUrl; });
      accountBox.appendChild(st);
      var gb = el("button", "wz-study-btn", "🌍 Global study room · up to 100 students"); gb.type = "button";
      gb.style.alignSelf = "center"; gb.style.margin = "2px 0 2px";
      gb.addEventListener("click", function () { location.href = window.WzStudy.lobbyUrl + "?room=GLOBAL1&mode=global"; });
      accountBox.appendChild(gb);
    }

    var priv = el("div", "sh-privacy");
    var sw = el("button", "sh-switch"); sw.type = "button"; sw.setAttribute("role", "switch");
    // ONE switch for everything (progress + day dump). Public only if both are on, so mixed old settings count as private.
    var isPub = !!profile.progress_public && !!profile.dump_public;
    var ON = "Public account: anyone can follow you right away", OFF = "Private account: people send a request and you accept or deny";
    if (!isPub && (profile.progress_public || profile.dump_public)) {   // mixed old settings: make both private so the switch tells the truth
      profile.progress_public = false; profile.dump_public = false;
      db().from("profiles").update({ progress_public: false, dump_public: false }).eq("user_id", me.id).then(function () {}, function () {});
    }
    sw.setAttribute("aria-checked", isPub ? "true" : "false");
    var label = el("span", "", isPub ? ON : OFF);
    sw.addEventListener("click", async function () {
      var next = !isPub;
      sw.disabled = true;
      var r = await db().from("profiles").update({ progress_public: next, dump_public: next }).eq("user_id", me.id);
      sw.disabled = false;
      if (r.error) { label.textContent = "Could not save: " + (r.error.message || "try again"); return; }
      isPub = next; profile.progress_public = next; profile.dump_public = next;
      sw.setAttribute("aria-checked", next ? "true" : "false");
      label.textContent = next ? ON : OFF;
    });
    priv.appendChild(sw); priv.appendChild(label);
    accountBox.appendChild(priv);

    // keep the saved percentage fresh
    db().from("profiles").update({ progress: p.overall, today: p.today, updated_at: new Date().toISOString() }).eq("user_id", me.id).then(function () {}, function () {});
  }

  /* ---------- right side: following / followers ---------- */
  function setTab(name) {
    tab = name;
    tabFollowing.classList.toggle("active", name === "following"); tabFollowing.setAttribute("aria-selected", name === "following");
    tabFollowers.classList.toggle("active", name === "followers"); tabFollowers.setAttribute("aria-selected", name === "followers");
    paintList();
  }
  async function loadFollowing() {
    var r = await db().from("follows").select("followee_id,status").eq("follower_id", me.id);
    following = {};
    (r.data || []).forEach(function (x) { following[x.followee_id] = x.status || "accepted"; });
  }
  async function paintList() {
    listBox.textContent = "";
    var col = tab === "following" ? "follower_id" : "followee_id", other = tab === "following" ? "followee_id" : "follower_id";
    var r = await db().from("follows").select("follower_id,followee_id").eq(col, me.id).eq("status", "accepted");
    var ids = (r.data || []).map(function (x) { return x[other]; });
    if (!ids.length) {
      listBox.appendChild(el("li", "sh-empty", tab === "following" ? "You are not following anyone yet. Search a username above." : "No followers yet. Share your @username with friends."));
      return;
    }
    var pr = await db().from("public_profiles").select("*").in("user_id", ids);
    var rows = (pr.data || []).sort(function (a, b) { return (b.progress == null ? -1 : b.progress) - (a.progress == null ? -1 : a.progress); });
    listBox.textContent = "";
    rows.forEach(function (p) {
      listBox.appendChild(personRow(p, followButton(p, function () { if (tab === "following") { paintList(); } paintAccount(); }, tab === "followers")));
    });
  }

  /* ---------- search ---------- */
  async function runSearch() {
    var q = searchInput.value.trim().toLowerCase().replace(/^@/, "").replace(/[^a-z0-9_.]/g, "");
    if (!q) { note(resultsBox, "Type a username above to find your friends and follow them."); return; }
    note(resultsBox, "Searching…");
    var r = await db().from("public_profiles").select("*").ilike("username", q + "%").neq("user_id", me.id).limit(10);
    if (r.error) { note(resultsBox, "Search failed. Did you run sql/growth.sql in Supabase?"); return; }
    var rows = r.data || [];
    if (!rows.length) { note(resultsBox, "No one found with “" + q + "”."); return; }
    resultsBox.textContent = "";
    var ul = el("ul", "sh-list");
    rows.forEach(function (p) {
      ul.appendChild(personRow(p, followButton(p, function () { paintList(); paintAccount(); })));
    });
    resultsBox.appendChild(ul);
  }

  /* ---------- notifications: the bell in the corner (needs sql/follow-requests.sql) ---------- */
  var bell = null, bellDot = null, panel = null, notes = [], people = {}, panelOpen = false, shown = [], noteTimer = null, notesOk = true;
  var INFO = { followed: 1, accepted: 1, denied: 1 };                 // these disappear once you have seen them; requests stay until you answer

  function addNoteStyles() {
    if (document.getElementById("shNoteCss")) { return; }
    var st = el("style"); st.id = "shNoteCss";
    st.textContent = ".sh-right{position:relative}.sh-tabs{padding-right:52px}"
      + ".sh-bell{all:unset;position:absolute;top:12px;right:12px;z-index:5;width:40px;height:40px;border-radius:50%;display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:20px;background:rgba(128,128,128,.18);touch-action:manipulation;-webkit-tap-highlight-color:transparent}"
      + ".sh-bell:hover,.sh-bell:focus-visible{background:rgba(128,128,128,.32)}"
      + ".sh-bell i{position:absolute;top:-3px;right:-3px;min-width:18px;height:18px;padding:0 4px;border-radius:9px;background:#e5484d;color:#fff;font:700 11px/18px \"DM Sans\",Arial,sans-serif;text-align:center;font-style:normal}"
      + ".sh-bell i[hidden]{display:none}"
      + ".sh-notif{box-sizing:border-box;position:absolute;top:60px;right:10px;z-index:30;width:min(380px,calc(100% - 20px));max-height:min(70vh,520px);overflow-y:auto;border-radius:18px;padding:12px;background:var(--wine,#4a0f1c);color:var(--text,#fff);border:1.5px solid var(--gold,#f2b93b);box-shadow:0 12px 40px rgba(0,0,0,.5)}"
      + ".sh-notif[hidden]{display:none}.sh-notif h3{margin:0 0 8px;font-size:1.05rem}"
      + ".sh-note{display:flex;flex-direction:column;gap:8px;padding:10px 4px;border-top:1px solid rgba(255,255,255,.12)}.sh-note:first-of-type{border-top:0}"
      + ".sh-note p{margin:0;font-size:.92rem;line-height:1.35}.sh-note-btns{display:flex;gap:8px;flex-wrap:wrap}"
      + ".sh-note button{all:unset;cursor:pointer;padding:7px 16px;border-radius:999px;font:700 .85rem \"DM Sans\",Arial,sans-serif;background:var(--gold,#f2b93b);color:#2b0a12;touch-action:manipulation}"
      + ".sh-note button.alt{background:transparent;color:inherit;border:1.5px solid var(--gold,#f2b93b)}.sh-note button[disabled]{opacity:.6;cursor:default}"
      + ".sh-note-empty{margin:6px 2px;opacity:.8;font-size:.9rem}"
      + "@media (max-width:820px){.sh-notif{left:8px;right:8px;width:auto;max-height:60vh}}";
    document.head.appendChild(st);
  }
  function ago(iso) {
    var m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
    return m < 1 ? "just now" : m < 60 ? m + "m ago" : m < 1440 ? Math.round(m / 60) + "h ago" : Math.round(m / 1440) + "d ago";
  }
  function who(id) { var p = people[id]; return p ? (p.display_name && p.display_name !== p.username ? p.display_name + " (@" + p.username + ")" : "@" + p.username) : "Someone"; }
  function noteText(n) {
    var w = who(n.actor_id);
    if (n.kind === "followed") { return w + " started following you 👀"; }
    if (n.kind === "request") { return w + " wants to follow you. Accept?"; }
    if (n.kind === "accepted") { return w + " accepted your follow request. You're in 🎉"; }
    return w + " isn't accepting follow requests from you right now. No stress, it's not you, it's their vibe 💛";
  }
  function badgeCount() {
    return notes.filter(function (n) { return n.kind === "request" || !n.seen_at; }).length;
  }
  function paintBell() { var c = badgeCount(); bellDot.hidden = !c; bellDot.textContent = c > 9 ? "9+" : String(c); bell.setAttribute("aria-label", "Notifications" + (c ? ", " + c + " new" : "")); }

  async function loadNotes() {
    if (!me || !profile || !notesOk) { return; }
    var r = await db().from("notifications").select("id,actor_id,kind,created_at,seen_at").eq("user_id", me.id).order("created_at", { ascending: false }).limit(50);
    if (r.error) { notesOk = false; return; }                         // table not there yet: the bell just stays quiet
    var rows = r.data || [], gone = [];
    if (!panelOpen) {                                                  // things you already looked at last time are gone now
      gone = rows.filter(function (n) { return INFO[n.kind] && n.seen_at; }).map(function (n) { return n.id; });
      if (gone.length) { db().from("notifications").delete().in("id", gone).then(function () {}, function () {}); }
      rows = rows.filter(function (n) { return gone.indexOf(n.id) < 0; });
      notes = rows;
    } else {
      var have = {}; notes.forEach(function (n) { have[n.id] = 1; });   // while the panel is open only add new ones at the top
      rows.forEach(function (n) { if (!have[n.id]) { notes.unshift(n); } });
      notes = notes.filter(function (n) { return n.kind === "request" ? rows.some(function (x) { return x.id === n.id; }) || n.local : true; });
    }
    var need = notes.map(function (n) { return n.actor_id; }).filter(function (id) { return !people[id]; });
    if (need.length) {
      var pr = await db().from("public_profiles").select("user_id,username,display_name").in("user_id", need);
      (pr.data || []).forEach(function (p) { people[p.user_id] = p; });
    }
    paintBell();
    if (panelOpen) { paintPanel(); }
  }

  function noteRow(n) {
    var row = el("div", "sh-note");
    var line = el("p", "", n.text || noteText(n)); row.appendChild(line);
    row.appendChild(el("p", "sh-note-empty", ago(n.created_at)));
    var btns = el("div", "sh-note-btns");
    var other = n.actor_id;
    function followBack() {
      var fb = el("button", following[other] ? "alt" : "", followLabel(other, true)); fb.type = "button";
      fb.addEventListener("click", async function () {
        fb.disabled = true;
        if (following[other]) {
          var d = await db().from("follows").delete().eq("follower_id", me.id).eq("followee_id", other);
          if (!d.error) { delete following[other]; }
        } else {
          var r = await db().from("follows").insert({ follower_id: me.id, followee_id: other }).select("status").maybeSingle();
          if (!r.error) { following[other] = (r.data && r.data.status) || "pending"; }
        }
        fb.disabled = false; fb.textContent = followLabel(other, true); fb.className = following[other] ? "alt" : "";
        paintAccount(); if (tab === "following") { paintList(); }
      });
      return fb;
    }
    if (n.kind === "followed" || n.kind === "acceptedByMe") { btns.appendChild(followBack()); }
    if (n.kind === "request") {
      var yes = el("button", "", "Accept"), no = el("button", "alt", "Deny"); yes.type = "button"; no.type = "button";
      yes.addEventListener("click", async function () {
        yes.disabled = true; no.disabled = true;
        var r = await db().from("follows").update({ status: "accepted" }).eq("follower_id", other).eq("followee_id", me.id);
        if (r.error) { yes.disabled = false; no.disabled = false; line.textContent = "Could not accept. Try again."; return; }
        n.kind = "acceptedByMe"; n.seen_at = new Date().toISOString(); n.text = who(other) + " is now following you ✓";
        paintBell(); paintPanel(); paintAccount(); if (tab === "followers") { paintList(); }
      });
      no.addEventListener("click", async function () {
        yes.disabled = true; no.disabled = true;
        var r = await db().from("follows").delete().eq("follower_id", other).eq("followee_id", me.id);
        if (r.error) { yes.disabled = false; no.disabled = false; line.textContent = "Could not deny. Try again."; return; }
        notes = notes.filter(function (x) { return x !== n; });
        paintBell(); paintPanel();
      });
      btns.appendChild(yes); btns.appendChild(no);
    }
    if (btns.children.length) { row.appendChild(btns); }
    return row;
  }
  function paintPanel() {
    panel.textContent = "";
    panel.appendChild(el("h3", "", "Notifications"));
    if (!notes.length) { panel.appendChild(el("p", "sh-note-empty", "Nothing new. Go touch some grass 🌱")); return; }
    notes.forEach(function (n) { panel.appendChild(noteRow(n)); });
  }
  function openPanel() {
    panelOpen = true; panel.hidden = false; bell.setAttribute("aria-expanded", "true");
    paintPanel();
    var now = new Date().toISOString();
    shown = notes.filter(function (n) { return INFO[n.kind] && !n.seen_at; }).map(function (n) { return n.id; });
    notes.forEach(function (n) { if (INFO[n.kind]) { n.seen_at = n.seen_at || now; } });
    if (shown.length) { db().from("notifications").update({ seen_at: now }).in("id", shown).then(function () {}, function () {}); }
    paintBell();
  }
  function closePanel() {
    if (!panelOpen) { return; }
    panelOpen = false; panel.hidden = true; bell.setAttribute("aria-expanded", "false");
    clearSeen();
  }
  function clearSeen() {                                   // seen "followed / accepted / denied" notes vanish when you close the bell or leave the screen
    var ids = notes.filter(function (n) { return INFO[n.kind] && n.seen_at && !n.local; }).map(function (n) { return n.id; });
    notes = notes.filter(function (n) { return !(INFO[n.kind] && n.seen_at) && n.kind !== "acceptedByMe"; });
    if (ids.length && me) { db().from("notifications").delete().in("id", ids).then(function () {}, function () {}); }
    if (bell) { paintBell(); }
  }
  function setupBell() {
    if (bell) { return; }
    var host = document.querySelector(".sh-right"); if (!host) { return; }
    addNoteStyles();
    bell = el("button", "sh-bell", "🔔"); bell.type = "button"; bell.title = "Notifications"; bell.setAttribute("aria-haspopup", "true"); bell.setAttribute("aria-expanded", "false");
    bellDot = el("i", "", "0"); bellDot.hidden = true; bell.appendChild(bellDot);
    panel = el("div", "sh-notif"); panel.hidden = true; panel.setAttribute("role", "region"); panel.setAttribute("aria-label", "Notifications");
    host.appendChild(bell); host.appendChild(panel);
    bell.addEventListener("click", function (e) { e.stopPropagation(); if (panelOpen) { closePanel(); } else { loadNotes().then(openPanel); } });
    document.addEventListener("click", function (e) { if (!e.target.isConnected) { return; } if (panelOpen && !panel.contains(e.target) && e.target !== bell) { closePanel(); } });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") { closePanel(); } });
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") { if (panelOpen) { panelOpen = false; panel.hidden = true; } clearSeen(); } });
    window.addEventListener("pagehide", function () { clearSeen(); });
    clearInterval(noteTimer);
    noteTimer = setInterval(function () { if (document.visibilityState === "visible") { loadNotes(); } }, 20000);
    loadNotes();
  }

  /* ---------- start ---------- */
  async function boot() {
    if (!(await loadProfile())) { return; }
    if (!profile) {
      // your login username IS your homie @username, so there is nothing to choose
      var login = String((me && me.email) || "").replace(/@.*$/, "").toLowerCase();
      if (/^[a-z0-9_.]{3,20}$/.test(login)) {
        var pr = auth.computeProgress();
        var ins = await db().from("profiles").insert({ user_id: me.id, username: login, display_name: login, progress: pr.overall, today: pr.today, progress_public: false, dump_public: false });
        if (!ins.error) { await loadProfile(); }
      }
    }
    if (!profile) { usernameForm(); listBox.textContent = ""; return; }
    await loadFollowing();
    await paintAccount();
    await paintList();
    setupBell();
  }

  tabFollowing.addEventListener("click", function () { setTab("following"); });
  tabFollowers.addEventListener("click", function () { setTab("followers"); });
  searchForm.addEventListener("submit", function (e) { e.preventDefault(); if (me && profile) { runSearch(); } });
  searchInput.addEventListener("input", function () {
    clearTimeout(timer);
    timer = setTimeout(function () { if (me && profile) { runSearch(); } }, 350);
  });

  whenAuth(function (a) {
    auth = a;
    if (!a || !a.client) { note(accountBox, "Cloud is not connected yet. Check js/supabase-config.js."); return; }
    me = a.user;
    if (!me) { note(accountBox, "Log in (account button) to find and follow homies."); return; }
    boot();
  });
  window.addEventListener("whimzyy-auth", function () {
    if (!auth || !auth.client) { return; }
    var u = window.WhimzyyAuth.user;
    if (u && (!me || me.id !== u.id)) { me = u; boot(); }
  });
})();
