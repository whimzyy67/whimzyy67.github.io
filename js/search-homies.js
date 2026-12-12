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
  var tabRequests = document.getElementById("shTabRequests");
  var activityBox = document.getElementById("shActivity");
  var studyBox = document.getElementById("shStudy");
  var PHONE_Q = "(max-width: 820px), (hover: none) and (pointer: coarse) and (max-width: 1100px)";
  function isPhone() { return !!(window.matchMedia && window.matchMedia(PHONE_Q).matches); }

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
  function note(box, text) { box.textContent = ""; if (box === resultsBox) { box.hidden = false; } box.appendChild(el("p", box === resultsBox ? "sh-hint" : "sh-empty", text)); }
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
    row.title = "Tap to open their profile";
    row.style.cursor = "pointer";
    row.addEventListener("click", function (e) {
      if (e.target.closest("button")) { return; }
      if (e.target.closest(".sh-avatar") && stories[p.user_id] && stories[p.user_id].length) { openStory(p.user_id); return; }   // tap the picture: their story
      location.href = "profile.html?u=" + encodeURIComponent(p.username);                                                       // tap the row: their profile
    });
    row.dataset.uid = p.user_id;
    row.appendChild(paintAvatar(el("div", "sh-avatar small", (p.display_name || p.username || "?").charAt(0)), p));
    var id = el("div", "sh-id");
    id.appendChild(el("h2", "", p.display_name || p.username));
    id.appendChild(el("p", "", "@" + p.username));
    id.appendChild(el("p", "sh-live", "studying now"));
    row.appendChild(id);
    if (extra && window.WzStudy && following[p.user_id] === "accepted") {
      // homies you follow get a "Study" button beside Follow: it rings them for a 1-to-1 study session
      var acts = el("div", "sh-actions");
      var sb = el("button", "wz-study-btn", "📚 Study"); sb.type = "button"; sb.title = "Study together with " + (p.display_name || p.username);
      sb.addEventListener("click", function () { window.WzStudy.invite(p); });
      acts.appendChild(sb); acts.appendChild(extra);
      row.appendChild(acts);
    } else if (extra) { row.appendChild(extra); } else { row.appendChild(el("span")); }
    markLiveRow(row);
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
    if (st === "pending") { return "Requested ⏳"; }
    return fromFollowers ? "Follow back" : "Follow";
  }
  function flash(text) {
    var t = document.getElementById("shFlash");
    if (!t) { t = el("div", "sh-flash"); t.id = "shFlash"; t.setAttribute("role", "status"); document.body.appendChild(t);
      var st = el("style"); st.textContent = ".sh-flash{position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:9999;background:var(--gold,#F2B83D);color:#2b0a12;font:700 14px \"DM Sans\",Arial,sans-serif;padding:10px 18px;border-radius:999px;box-shadow:0 8px 24px rgba(0,0,0,.5);max-width:90vw;text-align:center}.sh-flash[hidden]{display:none}"; document.head.appendChild(st); }
    t.textContent = text; t.hidden = false; clearTimeout(t._t); t._t = setTimeout(function () { t.hidden = true; }, 3200);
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
        if (!r.error) {
          var stt = r.data && r.data.status;
          if (!stt) { var q = await db().from("follows").select("status").eq("follower_id", me.id).eq("followee_id", p.user_id).maybeSingle(); stt = q && q.data && q.data.status; }
          following[p.user_id] = stt === "accepted" ? "accepted" : "pending";
          flash(stt === "accepted" ? "You are now following " + (p.display_name || p.username) + " ✅" : "Request sent. Waiting for " + (p.display_name || p.username) + " to approve ⏳");
        } else { flash("Could not do that right now. Try again in a moment."); }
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

    addStudyButtons();                      // Global study room + Create / join a room: they sit beside the search box

    var priv = el("div", "sh-privacy");
    var sw = el("button", "sh-switch"); sw.type = "button"; sw.setAttribute("role", "switch");
    // ONE switch for everything (progress + day dump). Public only if both are on, so mixed old settings count as private.
    var isPub = !!profile.progress_public && !!profile.dump_public;
    var ON = "Public account: anyone can follow you and see your Day Dump story", OFF = "Private account: you approve requests, and only your followers see your Day Dump story";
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

    // what people who can see your profile may see of your progress (each one on or off, public or private)
    var shares = el("div", "sh-shares");
    shares.appendChild(el("p", "sh-shares-t", "Share my progress with people who can see me"));
    [["share_dayverse", "Dayverse"], ["share_habits", "Habits"], ["share_productivity", "Productivity"]].forEach(function (c) {
      var rowS = el("div", "sh-share");
      var b = el("button", "sh-switch small"); b.type = "button"; b.setAttribute("role", "switch");
      b.setAttribute("aria-label", "Share my " + c[1]); b.setAttribute("aria-checked", profile[c[0]] ? "true" : "false");
      var t = el("span", "", c[1]);
      b.addEventListener("click", async function () {
        var next = !profile[c[0]], patch = {}; patch[c[0]] = next;
        b.disabled = true;
        var r = await db().from("profiles").update(patch).eq("user_id", me.id);
        b.disabled = false;
        if (r.error) { t.textContent = c[1] + " (could not save, run sql/stories.sql)"; return; }
        profile[c[0]] = next; b.setAttribute("aria-checked", next ? "true" : "false"); t.textContent = c[1];
        if (window.WhimzyyAuth && window.WhimzyyAuth.publishShares) { window.WhimzyyAuth.publishShares(); }   // upload (or clear) that section now
      });
      rowS.appendChild(b); rowS.appendChild(t); shares.appendChild(rowS);
    });
    accountBox.appendChild(shares);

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
    if (!q) { resultsBox.hidden = true; resultsBox.textContent = ""; return; }
    note(resultsBox, "Searching…");
    var r = await db().from("public_profiles").select("*").ilike("username", q + "%").neq("user_id", me.id).limit(10);
    if (r.error) { note(resultsBox, "Search failed. Did you run sql/growth.sql in Supabase?"); return; }
    var rows = r.data || [];
    if (!rows.length) { note(resultsBox, "No one found with “" + q + "”."); return; }
    resultsBox.textContent = ""; resultsBox.hidden = false;
    var ul = el("ul", "sh-list");
    rows.forEach(function (p) {
      ul.appendChild(personRow(p, followButton(p, function () { paintList(); paintAccount(); })));
    });
    resultsBox.appendChild(ul);
  }

  /* ---------- notifications: the bell in the corner (needs sql/follow-requests.sql) ---------- */
  var notes = [], people = {}, panelOpen = false, shown = [], noteTimer = null, notesOk = true, notesStarted = false;
  var INFO = { followed: 1, accepted: 1, denied: 1 };                 // these disappear once you have seen them; requests stay until you answer

  /* Study buttons beside the "Search by @username" box: the Global study room and Create / join a room */
  function addStudyButtons() {
    var form = document.getElementById("shSearchForm");
    if (!form || !window.WzStudy || document.getElementById("shStudyBtns")) { return; }
    if (!document.getElementById("shStudyCss")) {
      var css = el("style"); css.id = "shStudyCss";
      css.textContent = ".sh-study-btns{display:flex;gap:8px;flex:0 0 auto;align-items:center}"
        + ".sh-study-btns .wz-study-btn{padding:10px 16px;font-size:14px;min-height:44px;box-sizing:border-box;display:inline-flex;align-items:center}"
        + "@media (max-width:900px){.sh-search{flex-wrap:wrap}.sh-study-btns{width:100%}.sh-study-btns .wz-study-btn{flex:1;justify-content:center}}";
      document.head.appendChild(css);
    }
    var box = el("div", "sh-study-btns"); box.id = "shStudyBtns";
    var gb = el("button", "wz-study-btn", "Global study room"); gb.type = "button"; gb.title = "Study quietly with up to 100 students, camera only";
    gb.addEventListener("click", function () { location.href = window.WzStudy.lobbyUrl + "?room=GLOBAL1&mode=global"; });
    var cb = el("button", "wz-study-btn", "Create / join room"); cb.type = "button"; cb.title = "Make your own group study room, or join one with a code";
    cb.addEventListener("click", function () { location.href = window.WzStudy.lobbyUrl; });
    box.appendChild(gb); box.appendChild(cb); form.appendChild(box);
  }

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
  function paintBell() {                                    // the number on the Requests tab
    var c = notes.length;
    tabRequests.textContent = "";
    var ic = el("img", "sh-flame"); ic.src = "../stickers/notification-flame.png"; ic.alt = ""; ic.addEventListener("error", function () { ic.replaceWith(document.createTextNode("🔔")); });
    tabRequests.appendChild(ic);
    if (c) { tabRequests.appendChild(el("i", "sh-nbtn-n", c > 9 ? "9+" : String(c))); }
    tabRequests.setAttribute("aria-label", "Notifications" + (c ? ", " + c : ""));
  }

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
    if (panelOpen) { markSeen(); paintPanel(); }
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
          if (!r.error) {
            var s2 = r.data && r.data.status;
            if (!s2) { var q2 = await db().from("follows").select("status").eq("follower_id", me.id).eq("followee_id", other).maybeSingle(); s2 = q2 && q2.data && q2.data.status; }
            following[other] = s2 === "accepted" ? "accepted" : "pending";
            flash(s2 === "accepted" ? "You are now following them ✅" : "Request sent. Waiting for their approval ⏳");
          } else { flash("Could not do that right now. Try again in a moment."); }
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
  var notifCard = null;
  function ensureCard() {
    if (notifCard) { return notifCard; }
    notifCard = el("div", "sh-nbtn-card"); notifCard.hidden = true; notifCard.setAttribute("role", "dialog"); notifCard.setAttribute("aria-label", "Notifications");
    var host = listBox.closest(".sh-right") || listBox.parentNode; host.style.position = "relative"; host.appendChild(notifCard);
    return notifCard;
  }
  function paintPanel() {                                   // the Notifications card: opens from the flame icon
    var card = ensureCard();
    card.textContent = "";
    var head = el("div", "sh-nbtn-head");
    head.appendChild(el("h3", "", "Notifications"));
    var x = el("button", "sh-nbtn-x", "✕"); x.type = "button"; x.setAttribute("aria-label", "Close notifications");
    x.addEventListener("click", function () { card.hidden = true; tabRequests.setAttribute("aria-expanded", "false"); });
    head.appendChild(x); card.appendChild(head);
    if (!notes.length) { card.appendChild(el("p", "sh-note-empty", "Nothing new. Go touch some grass 🌱")); }
    notes.forEach(function (n) { var w = el("div", "sh-nbtn-item"); w.appendChild(noteRow(n)); card.appendChild(w); });
  }
  function markSeen() {                                     // things you have looked at are removed the next time you come back
    var now = new Date().toISOString();
    shown = notes.filter(function (n) { return INFO[n.kind] && !n.seen_at; }).map(function (n) { return n.id; });
    notes.forEach(function (n) { if (INFO[n.kind]) { n.seen_at = n.seen_at || now; } });
    if (shown.length) { db().from("notifications").update({ seen_at: now }).in("id", shown).then(function () {}, function () {}); }
  }
  function clearSeen() {                                   // seen "followed / accepted / denied" notes vanish when you leave the screen
    var ids = notes.filter(function (n) { return INFO[n.kind] && n.seen_at && !n.local; }).map(function (n) { return n.id; });
    notes = notes.filter(function (n) { return !(INFO[n.kind] && n.seen_at) && n.kind !== "acceptedByMe"; });
    if (ids.length && me) { db().from("notifications").delete().in("id", ids).then(function () {}, function () {}); }
    paintBell();
  }
  async function setupBell() {                              // (kept name) starts the Activity card + Requests tab
    if (notesStarted) { return; }
    notesStarted = true;
    addNoteStyles();
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") { clearSeen(); } });
    window.addEventListener("pagehide", function () { clearSeen(); });
    await loadNotes();                                       // first load tidies up what you already saw last time
    panelOpen = true; markSeen(); paintBell(); paintPanel();
    clearInterval(noteTimer);
    noteTimer = setInterval(function () { if (document.visibilityState === "visible") { loadNotes(); } }, 20000);
  }

  /* ---------- the study strip: Global study room (live count) + your own room ---------- */
  var liveUids = {}, liveCount = 0, liveNames = [], liveChs = [], countEl = null, stackEl = null;
  function markLiveRow(row) {
    var on = !!liveUids[row.dataset.uid];
    row.classList.toggle("is-live", on);
    var av = row.querySelector(".sh-avatar"); if (av) { av.classList.toggle("live", on); }
  }
  function markLive() { Array.prototype.forEach.call(document.querySelectorAll(".sh-row[data-uid]"), markLiveRow); }
  function paintLive() {
    if (countEl) { countEl.textContent = liveCount === 0 ? "Be the first to study here" : liveCount + (liveCount === 1 ? " student" : " students") + " studying now"; }
    if (stackEl) {
      stackEl.textContent = "";
      liveNames.slice(0, 3).forEach(function (n, i) { var a = el("span", "sh-mini-av", (n || "?").charAt(0)); a.style.marginLeft = i ? "-8px" : "0"; stackEl.appendChild(a); });
      if (liveCount > 3) { var more = el("span", "sh-mini-av more", "+" + (liveCount - 3)); more.style.marginLeft = "-8px"; stackEl.appendChild(more); }
    }
    markLive();
  }
  /* we only LISTEN to the global rooms (we do not join them), then count who is in there */
  function watchGlobal() {
    if (!window.WhimzyyAuth || !auth || !auth.client) { return; }
    var states = {};
    function recount() {
      var uids = {}, names = [], n = 0;
      Object.keys(states).forEach(function (room) {
        var st = states[room]; if (!st) { return; }
        Object.keys(st).forEach(function (k) {
          var m = st[k] && st[k][0]; if (!m) { return; }
          n += 1; if (m.uid) { uids[m.uid] = true; } if (m.name) { names.push(m.name); }
        });
      });
      liveUids = uids; liveCount = n; liveNames = names; paintLive();
    }
    ["GLOBAL1", "GLOBAL2"].forEach(function (room) {
      var ch = db().channel("wz-study-" + room, { config: { presence: { key: "watch-" + Math.random().toString(36).slice(2, 8) } } });
      ch.on("presence", { event: "sync" }, function () { states[room] = ch.presenceState(); recount(); });
      ch.subscribe();
      liveChs.push(ch);
    });
    window.addEventListener("pagehide", function () { liveChs.forEach(function (c) { try { db().removeChannel(c); } catch (e) { /* ignore */ } }); });
  }
  function buildStudyStrip() {
    if (!studyBox || !window.WzStudy || studyBox.children.length) { return; }
    var g = el("div", "sh-sc sh-sc-global");
    g.appendChild(el("p", "sh-sc-label", "Global study room"));
    countEl = el("p", "sh-sc-big", "Study quietly with students everywhere");
    g.appendChild(countEl);
    var line = el("div", "sh-sc-line");
    stackEl = el("span", "sh-stack"); line.appendChild(stackEl);
    var go = el("button", "sh-sc-btn solid", "Join"); go.type = "button";
    go.addEventListener("click", function () { location.href = window.WzStudy.lobbyUrl + "?room=GLOBAL1&mode=global"; });
    line.appendChild(go); g.appendChild(line);
    var y = el("div", "sh-sc");
    y.appendChild(el("p", "sh-sc-label", "Your room"));
    y.appendChild(el("p", "sh-sc-text", "Study with homies, up to 8, with a room code."));
    var cj = el("button", "sh-sc-btn", "Create / join"); cj.type = "button";
    cj.addEventListener("click", function () { location.href = window.WzStudy.lobbyUrl; });
    y.appendChild(cj);
    studyBox.appendChild(g); studyBox.appendChild(y);
    var sideCol = document.querySelector(".sh-side");            // sits under your account card, where there is room
    if (sideCol && studyBox.parentNode !== sideCol) { sideCol.appendChild(studyBox); }
    watchGlobal();
  }

  /* ---------- stories: Day Dump photos from the last 24 hours, as circles ---------- */
  var stories = {}, storyPeople = {}, trayEl = null;
  var SEEN_KEY = "whimzyy-stories-seen";
  function seenMap() { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || "{}") || {}; } catch (e) { return {}; } }
  function markSeenStory(uid, ts) { var m = seenMap(); m[uid] = ts; try { localStorage.setItem(SEEN_KEY, JSON.stringify(m)); } catch (e) { /* ignore */ } }
  function lastOf(uid) { var a = stories[uid]; return a && a.length ? a[a.length - 1].created_at : ""; }

  async function loadStories() {
    if (!me) { return; }
    var ids = Object.keys(following).filter(function (k) { return following[k] === "accepted"; });
    ids.push(me.id);
    var since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    var r = await db().from("day_photos").select("user_id,path,created_at").in("user_id", ids).gte("created_at", since).order("created_at", { ascending: true });
    stories = {};
    (r.data || []).forEach(function (x) { (stories[x.user_id] = stories[x.user_id] || []).push(x); });
    var who = Object.keys(stories);
    storyPeople = {};
    if (who.length) {
      var pr = await db().from("public_profiles").select("user_id,username,display_name,avatar").in("user_id", who);
      (pr.data || []).forEach(function (x) { storyPeople[x.user_id] = x; });
    }
    paintTray();
    markLive();
  }

  function paintTray() {
    if (!trayEl) {
      var left = document.querySelector(".sh-left");
      if (!left) { return; }
      trayEl = el("div", "sh-stories"); trayEl.setAttribute("aria-label", "Stories");
      left.insertBefore(trayEl, left.firstChild);
    }
    trayEl.textContent = "";
    var who = Object.keys(stories).filter(function (u) { return storyPeople[u]; });
    trayEl.hidden = !who.length;
    var seen = seenMap();
    who.sort(function (a, b) { return (a === me.id ? -1 : b === me.id ? 1 : 0) || (lastOf(b) > lastOf(a) ? 1 : -1); });
    who.forEach(function (uid) {
      var p = storyPeople[uid], fresh = !seen[uid] || seen[uid] < lastOf(uid);
      var b = el("button", "sh-story" + (fresh ? " new" : "")); b.type = "button";
      b.setAttribute("aria-label", (uid === me.id ? "Your story" : (p.display_name || p.username) + "'s story") + (fresh ? ", new" : ""));
      var ringEl = el("span", "sh-story-ring");
      ringEl.appendChild(paintAvatar(el("span", "sh-avatar small", (p.display_name || p.username || "?").charAt(0)), p));
      b.appendChild(ringEl);
      b.appendChild(el("span", "sh-story-name", uid === me.id ? "Your story" : (p.display_name || p.username)));
      b.addEventListener("click", function () { openStory(uid); });
      trayEl.appendChild(b);
    });
  }

  async function openStory(uid) {
    var list = stories[uid]; if (!list || !list.length) { return; }
    var p = storyPeople[uid] || { display_name: "Story", username: "" };
    var urls = {};
    var sg = await db().storage.from("daydump").createSignedUrls(list.map(function (x) { return x.path; }), 3600);
    (sg.data || []).forEach(function (o) { if (o && o.path && o.signedUrl) { urls[o.path] = o.signedUrl; } });
    var i = 0, timer = null;
    var ov = el("div", "sh-sv"); ov.setAttribute("role", "dialog"); ov.setAttribute("aria-label", (p.display_name || p.username) + "'s story");
    var bars = el("div", "sh-sv-bars");
    list.forEach(function () { var b = el("span"); b.appendChild(el("i")); bars.appendChild(b); });
    var top = el("div", "sh-sv-top");
    var nm = el("span", "sh-sv-name", (uid === me.id ? "Your story" : (p.display_name || p.username)));
    var x = el("button", "sh-sv-x", "✕"); x.type = "button"; x.setAttribute("aria-label", "Close story");
    top.appendChild(nm); top.appendChild(x);
    var img = el("img", "sh-sv-img"); img.alt = "Day Dump photo";
    var time = el("span", "sh-sv-time");
    ov.appendChild(bars); ov.appendChild(top); ov.appendChild(img); ov.appendChild(time);
    document.body.appendChild(ov);
    function ago(ts) { var m = Math.max(1, Math.round((Date.now() - new Date(ts).getTime()) / 60000)); return m < 60 ? m + " min ago" : Math.round(m / 60) + " h ago"; }
    function show(n) {
      clearTimeout(timer);
      if (n >= list.length) { close(); return; }
      if (n < 0) { n = 0; }
      i = n;
      Array.prototype.forEach.call(bars.children, function (b, k) { var f = b.firstChild; f.style.transition = "none"; f.style.width = k < i ? "100%" : "0"; });
      img.src = urls[list[i].path] || "";
      time.textContent = ago(list[i].created_at);
      var f = bars.children[i].firstChild; void f.offsetWidth; f.style.transition = "width 5s linear"; f.style.width = "100%";
      markSeenStory(uid, list[list.length - 1].created_at);
      timer = setTimeout(function () { show(i + 1); }, 5000);
    }
    function close() { clearTimeout(timer); ov.remove(); document.removeEventListener("keydown", onKey); paintTray(); }
    function onKey(e) { if (e.key === "Escape") { close(); } else if (e.key === "ArrowRight") { show(i + 1); } else if (e.key === "ArrowLeft") { show(i - 1); } }
    document.addEventListener("keydown", onKey);
    x.addEventListener("click", function (e) { e.stopPropagation(); close(); });
    ov.addEventListener("click", function (e) { var r = ov.getBoundingClientRect(); show(e.clientX - r.left > r.width / 2 ? i + 1 : i - 1); });
    show(0);
  }

  /* ---------- the new layout: styles (kept here so only this file changes) ---------- */
  function addLayoutStyles() {
    if (document.getElementById("shLayoutCss")) { return; }
    var st = el("style"); st.id = "shLayoutCss";
    var PHONE = "(max-width: 820px), (hover: none) and (pointer: coarse) and (max-width: 1100px)";
    st.textContent = [
      ".sidebar{z-index:60}",
      ".sh-page{grid-template-columns:minmax(0,1.7fr) minmax(0,1fr);grid-template-rows:auto minmax(0,1fr)}",
      ".sh-page .sh-search{grid-column:1/-1;grid-row:1;position:relative;z-index:20}",
      ".sh-page .sh-left{grid-column:1;grid-row:2;display:flex;flex-direction:column;gap:var(--card-gap,16px);min-height:0}",
      ".sh-page .sh-side{grid-column:2;grid-row:2;display:flex;flex-direction:column;gap:var(--card-gap,16px);min-height:0}",
      ".sh-page .sh-right{flex:1;min-height:0;grid-column:auto}",
      ".sh-side .sh-account{flex:0 0 auto}",
      ".sh-side .sh-activity{flex:1;min-height:0;overflow-y:auto}",
      ".sh-act-title{margin:0 0 6px;font-size:13px;letter-spacing:.04em;color:var(--soft-gold,#D4A24C);text-transform:uppercase}",
      ".sh-activity .sh-note{background:rgba(0,0,0,.2);border-radius:14px;padding:8px 12px;margin:0 0 8px}",
      ".sh-activity .sh-note p{margin:0 0 4px}",
      ".sh-tab{padding:0 10px}",
      ".sh-page .sh-tabs{display:flex;align-items:center;gap:8px;padding-right:0}",
      ".sh-tabs .sh-tab{flex:1 1 0}",
      ".sh-page .sh-tabs .sh-tab{min-height:56px;font-size:16px}",
      ".sh-nbtn{all:unset;box-sizing:border-box;position:relative;flex:0 0 auto;width:64px;height:56px;border-radius:999px;display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:24px;border:1px solid rgba(243,231,211,.35);touch-action:manipulation;-webkit-tap-highlight-color:transparent}",
      ".sh-nbtn:hover,.sh-nbtn:focus-visible,.sh-nbtn[aria-expanded=true]{background:rgba(242,184,61,.22);border-color:var(--gold,#F2B83D)}",
      ".sh-nbtn .sh-flame{width:42px;height:42px;object-fit:contain;filter:drop-shadow(0 0 4px rgba(255,255,255,.35))}",
      ".sh-nbtn-n{position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;padding:0 5px;box-sizing:border-box;border-radius:10px;background:#e5484d;color:#fff;font:700 11px/20px \"DM Sans\",Arial,sans-serif;text-align:center;font-style:normal}",
      ".sh-nbtn-card{position:absolute;top:84px;right:14px;z-index:15;width:min(400px,calc(100% - 28px));max-height:calc(100% - 84px);overflow-y:auto;box-sizing:border-box;padding:14px;border-radius:18px;background:var(--dark-red,#6B1520);border:2px solid var(--gold,#F2B83D);box-shadow:0 16px 40px rgba(0,0,0,.6)}",
      ".sh-nbtn-card[hidden]{display:none}",
      ".sh-nbtn-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px}",
      ".sh-nbtn-head h3{margin:0;font-size:17px;color:var(--gold,#F2B83D)}",
      ".sh-nbtn-x{all:unset;cursor:pointer;width:30px;height:30px;border-radius:50%;text-align:center;line-height:30px;background:rgba(128,128,128,.25)}",
      ".sh-nbtn-item{margin:0 0 8px}",
      ".sh-nbtn-item .sh-note{background:rgba(0,0,0,.25);border-radius:14px;padding:8px 12px}",
      ".sh-page .sh-activity{display:none}",
      ".sh-side .sh-account{flex:0 0 auto}",
      ".sh-req .sh-note{background:rgba(0,0,0,.2);border-radius:14px;padding:8px 12px}",
      /* results drop down under the search bar */
      ".sh-page .sh-search .sh-results.sh-drop{position:absolute;top:calc(100% + 6px);left:0;right:0;z-index:30;max-height:min(55vh,420px);overflow-y:auto;flex:none;box-shadow:0 14px 40px rgba(0,0,0,.55)}",
      ".sh-page .sh-search .sh-results.sh-drop[hidden]{display:none}",
      /* study strip */
      ".sh-study{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:var(--card-gap,16px);flex:0 0 auto}",
      ".sh-sc{border-radius:20px;padding:12px 16px;display:flex;flex-direction:column;gap:6px;background:linear-gradient(145deg,var(--wine-soft,#8A2A3A),var(--dark-red,#6B1520) 80%);border:2px solid color-mix(in srgb,var(--gold,#F2B83D) 55%,transparent)}",
      ".sh-sc-global{border-color:var(--gold,#F2B83D);box-shadow:0 0 18px color-mix(in srgb,var(--gold,#F2B83D) 25%,transparent)}",
      ".sh-sc-label{margin:0;font-size:12px;letter-spacing:.05em;text-transform:uppercase;color:var(--soft-gold,#D4A24C);font-weight:700}",
      ".sh-sc-big{margin:0;font:800 18px/1.25 \"DM Sans\",Arial,sans-serif}",
      ".sh-sc-text{margin:0;font-size:14px;opacity:.9}",
      ".sh-sc-line{display:flex;align-items:center;gap:10px;margin-top:2px}",
      ".sh-stack{display:flex;align-items:center;min-height:30px}",
      ".sh-mini-av{width:30px;height:30px;border-radius:50%;background:var(--gold,#F2B83D);color:var(--bg,#1F0508);display:inline-flex;align-items:center;justify-content:center;font:800 13px \"DM Sans\",Arial,sans-serif;border:2px solid var(--dark-red,#6B1520);text-transform:uppercase}",
      ".sh-mini-av.more{background:var(--dark-red,#6B1520);color:var(--gold,#F2B83D);border-color:var(--gold,#F2B83D);font-size:11px}",
      ".sh-sc-btn{all:unset;box-sizing:border-box;cursor:pointer;align-self:flex-start;white-space:nowrap;padding:7px 14px;border-radius:999px;border:2px solid var(--gold,#F2B83D);color:var(--gold,#F2B83D);font:800 14px \"DM Sans\",Arial,sans-serif;touch-action:manipulation}",
      ".sh-sc-btn.solid{background:var(--gold,#F2B83D);color:var(--bg,#1F0508);margin-left:auto}",
      ".sh-sc-btn:focus-visible{outline:2px solid var(--warm-beige,#F3E7D3);outline-offset:2px}",
      /* who is studying right now */
      ".sh-stories{display:flex;gap:14px;overflow-x:auto;padding:4px 2px 8px;flex:0 0 auto}",
      ".sh-stories[hidden]{display:none}",
      ".sh-story{all:unset;box-sizing:border-box;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:4px;width:72px;flex:0 0 auto;touch-action:manipulation}",
      ".sh-story:focus-visible{outline:2px solid var(--candle,#E8B86D);outline-offset:3px;border-radius:12px}",
      ".sh-story-ring{display:flex;align-items:center;justify-content:center;width:64px;height:64px;border-radius:50%;padding:3px;box-sizing:border-box;background:rgba(243,231,211,.35)}",
      ".sh-story.new .sh-story-ring{background:conic-gradient(var(--gold,#F2B83D),var(--candle,#E8B86D),#ff7a59,var(--gold,#F2B83D))}",
      ".sh-story-ring .sh-avatar{width:100%;height:100%;border:3px solid var(--bg,#1F0508);box-sizing:border-box}",
      ".sh-story-name{font-size:12px;max-width:72px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".sh-sv{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.92);display:flex;align-items:center;justify-content:center;cursor:pointer}",
      ".sh-sv-img{max-width:min(94vw,520px);max-height:84vh;border-radius:16px;object-fit:contain;background:#000}",
      ".sh-sv-bars{position:absolute;top:12px;left:50%;transform:translateX(-50%);width:min(94vw,520px);display:flex;gap:4px}",
      ".sh-sv-bars span{flex:1;height:3px;border-radius:2px;background:rgba(255,255,255,.3);overflow:hidden}",
      ".sh-sv-bars i{display:block;height:100%;width:0;background:#fff}",
      ".sh-sv-top{position:absolute;top:22px;left:50%;transform:translateX(-50%);width:min(94vw,520px);display:flex;justify-content:space-between;align-items:center;color:#fff;font-weight:700}",
      ".sh-sv-x{all:unset;cursor:pointer;width:36px;height:36px;line-height:36px;text-align:center;border-radius:50%;background:rgba(255,255,255,.18);color:#fff}",
      ".sh-sv-time{position:absolute;bottom:18px;color:rgba(255,255,255,.85);font-size:13px}",
      ".sh-shares{grid-column:1/-1;display:flex;flex-direction:column;gap:6px;margin-top:8px}",
      ".sh-shares-t{margin:0;font-size:13px;opacity:.85}",
      ".sh-share{display:flex;align-items:center;gap:10px;font-size:14px}",
      ".sh-switch.small{transform:scale(.8);transform-origin:left center;margin-right:-6px}",
      ".sh-live{display:none!important;font-size:12px;color:#4ade80;font-weight:700}",
      ".sh-row.is-live .sh-live{display:block!important}",
      ".sh-avatar.live{position:relative}",
      ".sh-avatar.live::after{content:\"\";position:absolute;right:-1px;bottom:-1px;width:12px;height:12px;border-radius:50%;background:#4ade80;border:2px solid var(--dark-red,#6B1520)}",
      /* phones and tablets: search, profile, then the list (the study strip is replaced by the two buttons beside the search box) */
      "@media " + PHONE + "{",
      "  .sh-page .sh-study,.sh-page .sh-activity{display:none}",
      "  html.has-tabbar .sh-page{grid-template-rows:auto auto minmax(0,1fr)}",
      "  html.has-tabbar .sh-page .sh-side{grid-column:1;grid-row:2;display:block}",
      "  html.has-tabbar .sh-page .sh-left{grid-column:1;grid-row:3;display:flex;min-height:0}",
      "  html.has-tabbar .sh-page .sh-right{flex:1;min-height:0}",
      "  .sh-tab{font-size:12px;padding:0 6px}",
      "  html.has-tabbar .sh-page .sh-tabs .sh-tab{min-height:32px;font-size:12px}",
      "  .sh-nbtn{width:48px;height:40px}.sh-nbtn .sh-flame{width:32px;height:32px}",
      "}"
    ].join("\n");
    document.head.appendChild(st);
  }
  addLayoutStyles();
  document.addEventListener("click", function (e) { if (!resultsBox.hidden && !searchForm.contains(e.target)) { resultsBox.hidden = true; } });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !resultsBox.hidden) { resultsBox.hidden = true; } });
  searchInput.addEventListener("focus", function () { if (searchInput.value.trim() && resultsBox.children.length) { resultsBox.hidden = false; } });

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
    buildStudyStrip();
    setupBell();
    loadStories();
    setInterval(function () { if (document.visibilityState === "visible") { loadStories(); } }, 120000);
  }

  tabFollowing.addEventListener("click", function () { setTab("following"); });
  tabFollowers.addEventListener("click", function () { setTab("followers"); });
  tabRequests.className = "sh-nbtn"; tabRequests.removeAttribute("role"); tabRequests.setAttribute("aria-expanded", "false"); tabRequests.title = "Notifications";
  tabRequests.addEventListener("click", function (e) {
    e.stopPropagation();
    var card = ensureCard();
    if (card.hidden) { paintPanel(); card.hidden = false; tabRequests.setAttribute("aria-expanded", "true"); } else { card.hidden = true; tabRequests.setAttribute("aria-expanded", "false"); }
  });
  document.addEventListener("click", function (e) { if (notifCard && !notifCard.hidden && !notifCard.contains(e.target)) { notifCard.hidden = true; tabRequests.setAttribute("aria-expanded", "false"); } });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && notifCard && !notifCard.hidden) { notifCard.hidden = true; tabRequests.setAttribute("aria-expanded", "false"); } });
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
