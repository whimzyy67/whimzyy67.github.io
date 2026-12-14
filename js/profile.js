/* ==========================================================
   profile.js  (html/profile.html?u=username)
   Someone's profile: picture, name, follow button, counts, their followers / following lists,
   their story (Day Dump photos from the last 24 hours) and which progress sections they share.
   What you may see is decided in the database (sql/profile-page.sql), this page only asks.
   ========================================================== */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var msg = $("pfMsg"), head = $("pfHead"), sections = $("pfSections"), listsCard = $("pfLists"), listBox = $("pfList");
  var tabA = $("pfTabFollowers"), tabB = $("pfTabFollowing");
  var auth = null, me = null, target = null, status = null, canSee = false, kindShown = "followers", stories = [];

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) { n.className = cls; } if (text != null) { n.textContent = text; } return n; }
  function db() { return auth.client; }
  function whenAuth(cb) {
    var t = setTimeout(function () { cb(null); }, 6000);
    function ok() { clearTimeout(t); cb(window.WhimzyyAuth); }
    if (window.WhimzyyAuth && window.WhimzyyAuth.loaded) { ok(); return; }
    window.addEventListener("whimzyy-auth", function h() { if (window.WhimzyyAuth && window.WhimzyyAuth.loaded) { window.removeEventListener("whimzyy-auth", h); ok(); } });
  }
  function paintAvatar(div, p) {
    var a = p && p.avatar;
    if (a) { div.style.backgroundImage = 'url("' + a + '")'; div.style.backgroundSize = "cover"; div.style.backgroundPosition = "center"; div.textContent = ""; }
    return div;
  }
  function flash(text) {
    var t = $("pfFlash");
    if (!t) { t = el("div", "pf-flash"); t.id = "pfFlash"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.textContent = text; t.hidden = false; clearTimeout(t._t); t._t = setTimeout(function () { t.hidden = true; }, 3200);
  }

  var css = el("style");
  css.textContent = [
    ".pf-page{width:100%;max-width:820px;margin:0 auto;box-sizing:border-box;padding:8px 12px 32px;display:flex;flex-direction:column;gap:16px}",
    ".pf-back{margin:0}.pf-back a{color:var(--gold,#F2B83D);font-weight:700;text-decoration:none}",
    ".pf-msg{margin:0;padding:0 4px}.pf-msg:empty{display:none}",
    ".pf-card{padding:18px 20px;border-radius:20px}",
    ".pf-top{display:flex;align-items:center;gap:18px;flex-wrap:wrap}",
    ".pf-ring{all:unset;box-sizing:border-box;width:104px;height:104px;border-radius:50%;padding:4px;background:rgba(243,231,211,.3);flex:0 0 auto;display:block}",
    ".pf-ring.new{background:conic-gradient(var(--gold,#F2B83D),var(--candle,#E8B86D),#ff7a59,var(--gold,#F2B83D));cursor:pointer}",
    ".pf-av{width:100%;height:100%;border-radius:50%;background:var(--gold,#F2B83D);color:var(--bg,#1F0508);display:flex;align-items:center;justify-content:center;font:800 38px/1 \"DM Sans\",Arial,sans-serif;border:4px solid var(--bg,#1F0508);box-sizing:border-box;text-transform:uppercase}",
    ".pf-id{flex:1 1 200px;min-width:0}",
    ".pf-id h1{margin:0;font-size:26px;overflow-wrap:anywhere}.pf-id p{margin:2px 0 0;opacity:.85}",
    ".pf-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}",
    ".pf-btn{all:unset;box-sizing:border-box;cursor:pointer;padding:8px 18px;border-radius:999px;border:2px solid var(--gold,#F2B83D);color:var(--gold,#F2B83D);font:800 14px \"DM Sans\",Arial,sans-serif}",
    ".pf-btn.solid{background:var(--gold,#F2B83D);color:var(--bg,#1F0508)}",
    ".pf-btn:focus-visible,.pf-tab:focus-visible,.pf-stat:focus-visible{outline:2px solid var(--candle,#E8B86D);outline-offset:2px}",
    ".pf-stats{display:flex;gap:26px;margin-top:16px;flex-wrap:wrap}",
    ".pf-stat{all:unset;cursor:pointer;display:flex;flex-direction:column}",
    ".pf-stat b{font-size:22px;color:var(--gold,#F2B83D)}.pf-stat span{font-size:13px;opacity:.85}",
    ".pf-sections{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}",
    ".pf-sec{padding:16px;border-radius:18px;display:flex;flex-direction:column;gap:4px;min-height:96px}",
    ".pf-sec h3{margin:0;font-size:16px;color:var(--gold,#F2B83D)}.pf-sec p{margin:0;font-size:13px;opacity:.88}",
    ".pf-tabs{display:flex;gap:8px;margin-bottom:10px}",
    ".pf-tab{all:unset;box-sizing:border-box;cursor:pointer;flex:1;text-align:center;padding:10px;border-radius:999px;border:1px solid rgba(243,231,211,.35);font-weight:700}",
    ".pf-tab.active{background:var(--gold,#F2B83D);color:var(--bg,#1F0508);border-color:var(--gold,#F2B83D)}",
    ".pf-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}",
    ".pf-row{display:flex;align-items:center;gap:12px;padding:8px 10px;border-radius:14px;background:rgba(0,0,0,.2);cursor:pointer}",
    ".pf-row .pf-av{width:42px;height:42px;font-size:18px;border-width:2px;flex:0 0 auto}",
    ".pf-row b{display:block}.pf-row small{opacity:.8}",
    ".pf-empty{opacity:.85;padding:10px 4px}",
    ".pf-sub{opacity:.8;font-size:12px!important}.pf-big{font-size:34px!important;font-weight:800;color:var(--gold,#F2B83D);opacity:1!important}",
    ".pf-bar{height:6px;border-radius:9px;background:rgba(243,231,211,.18);overflow:hidden;margin:3px 0 6px}.pf-bar span{display:block;height:100%;background:var(--gold,#F2B83D);border-radius:9px}",
    ".pf-h{display:flex;justify-content:space-between;gap:8px;font-size:13px}.pf-hn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".pf-week{display:flex;gap:6px;align-items:flex-end;height:64px;margin-top:6px}.pf-col{flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:2px}.pf-col i{display:block;width:100%;background:var(--gold,#F2B83D);border-radius:4px 4px 0 0;opacity:.9}.pf-col small{font-size:10px;opacity:.7}",
    ".pf-flash{position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:9999;background:var(--gold,#F2B83D);color:#2b0a12;font:700 14px \"DM Sans\",Arial,sans-serif;padding:10px 18px;border-radius:999px;box-shadow:0 8px 24px rgba(0,0,0,.5);max-width:90vw;text-align:center}",
    ".pf-flash[hidden]{display:none}",
    ".pf-page{max-width:1280px;height:calc(100vh - 118px);min-height:560px;display:grid;grid-template-columns:380px 1fr;grid-template-rows:auto auto minmax(0,auto) minmax(0,1fr);grid-template-areas:'back back' 'msg msg' 'head sections' 'lists sections';gap:14px 16px;padding:8px 20px 14px;box-sizing:border-box}",
    ".pf-back{grid-area:back}.pf-msg{grid-area:msg}#pfHead{grid-area:head}#pfSections{grid-area:sections}#pfLists{grid-area:lists;min-height:0;display:flex;flex-direction:column}",
    ".pf-back a{display:inline-block;padding:8px 18px;border-radius:999px;background:var(--gold,#F2B83D);color:var(--bg,#1F0508);box-shadow:0 4px 14px rgba(0,0,0,.35)}",
    ".pf-card{background-image:linear-gradient(160deg,color-mix(in srgb,var(--gold,#F2B83D) 20%,transparent),transparent 55%)}",
    ".pf-top{flex-direction:column;text-align:center;gap:10px}.pf-id{flex:none;width:100%}.pf-actions{justify-content:center}.pf-stats{justify-content:center;gap:40px;margin-top:12px}.pf-stat{align-items:center}",
    ".pf-ring{width:112px;height:112px}",
    "#pfSections{grid-template-columns:repeat(3,minmax(0,1fr));min-height:0}",
    ".pf-sec{--ac:var(--gold,#F2B83D);min-height:0;overflow:auto;border-top:4px solid var(--ac);background-image:linear-gradient(180deg,color-mix(in srgb,var(--ac) 24%,transparent),transparent 65%)}",
    ".pf-sec:nth-child(1){--ac:var(--candle,#E8B86D)}.pf-sec:nth-child(2){--ac:var(--gold,#F2B83D)}.pf-sec:nth-child(3){--ac:var(--butter,#F3E7D3)}",
    ".pf-sec h3{color:var(--ac);font-size:18px}.pf-big{color:var(--ac)!important}.pf-bar span,.pf-col i{background:var(--ac)}",
    "#pfList{overflow:auto;min-height:0;flex:1}",
    "#pfSections{display:block}.pf-tabcard{--ac:var(--candle,#E8B86D);height:100%;box-sizing:border-box;display:flex;flex-direction:column;gap:14px;padding:18px;border-radius:22px;border-top:4px solid var(--ac);background-image:linear-gradient(180deg,color-mix(in srgb,var(--ac) 22%,transparent),transparent 60%);overflow:hidden}",
    ".pf-tabcard.ac1{--ac:var(--gold,#F2B83D)}.pf-tabcard.ac2{--ac:var(--butter,#F3E7D3)}",
    ".pf-stabs{display:flex;gap:8px}.pf-stab{all:unset;box-sizing:border-box;cursor:pointer;flex:1;text-align:center;padding:11px 8px;border-radius:999px;border:1px solid rgba(243,231,211,.35);font:800 15px \"DM Sans\",Arial,sans-serif}",
    ".pf-stab.active{background:var(--ac);color:var(--bg,#1F0508);border-color:var(--ac)}.pf-stab:focus-visible{outline:2px solid var(--candle,#E8B86D);outline-offset:2px}",
    ".pf-sbody{flex:1;min-height:0;overflow:auto}.pf-tabcard .pf-sec{border-top:0;background-image:none;padding:4px;overflow:visible;font-size:16px}.pf-tabcard .pf-sec h3{display:none}.pf-tabcard .pf-sec p{font-size:15px}.pf-tabcard .pf-big{font-size:52px!important}.pf-tabcard .pf-week{height:130px;gap:14px;max-width:560px}.pf-tabcard .pf-h{font-size:16px}.pf-tabcard .pf-bar{height:9px}",
    "@media (max-width:900px){.pf-page{display:flex;flex-direction:column;flex:none;height:auto;min-height:auto;padding:8px 12px 28px;gap:14px}.pf-page>*{flex:none}#pfSections{display:block}.pf-tabcard{height:auto;overflow:visible;padding:14px}.pf-sbody{flex:none;overflow:visible}#pfLists{display:block;min-height:0}#pfList{overflow:visible;min-height:0}.pf-top{gap:8px}.pf-ring{width:96px;height:96px}.pf-id h1{font-size:24px}.pf-stab{font-size:13px;padding:10px 4px}.pf-tabcard .pf-big{font-size:40px!important}.pf-tabcard .pf-week{height:96px;gap:8px;max-width:none}.pf-stats{gap:32px}.pf-back a{font-size:15px;padding:7px 16px}}",
    ".pf-sv{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.92);display:flex;align-items:center;justify-content:center;cursor:pointer}",
    ".pf-sv img{max-width:min(94vw,520px);max-height:84vh;border-radius:16px;object-fit:contain}",
    ".pf-sv-x{all:unset;position:absolute;top:16px;right:16px;cursor:pointer;width:36px;height:36px;line-height:36px;text-align:center;border-radius:50%;background:rgba(255,255,255,.18);color:#fff}",
    ".pf-sv-n{position:absolute;bottom:18px;color:rgba(255,255,255,.85);font-size:13px}"
  ].join("\n");
  document.head.appendChild(css);

  function say(t) { msg.textContent = t || ""; }

  function followLabel() { return status === "accepted" ? "Following ✓" : status === "pending" ? "Requested ⏳" : "Follow"; }

  async function toggleFollow(btn) {
    if (btn.disabled) { return; }
    btn.disabled = true; var was = btn.textContent; btn.textContent = "…";
    function fail() { btn.disabled = false; btn.textContent = was; flash("Could not do that right now. Try again in a moment."); }
    try {
      if (status) {
        var d = await db().from("follows").delete().eq("follower_id", me.id).eq("followee_id", target.user_id);
        if (d.error) { fail(); return; }
        flash(status === "accepted" ? "You unfollowed " + (target.display_name || target.username) + "." : "Request cancelled.");
        status = null;
      } else {
        var r = await db().from("follows").insert({ follower_id: me.id, followee_id: target.user_id }).select("status").maybeSingle();
        if (r.error) { fail(); return; }
        var st = r.data && r.data.status;
        if (!st) { var q = await db().from("follows").select("status").eq("follower_id", me.id).eq("followee_id", target.user_id).maybeSingle(); st = q && q.data && q.data.status; }
        status = st === "accepted" ? "accepted" : "pending";
        flash(status === "accepted" ? "You are now following " + (target.display_name || target.username) + " ✅" : "Request sent. Waiting for their approval ⏳");
      }
    } catch (e) { fail(); return; }
    await refresh();                           // what you can see may have changed
  }

  async function openStory() {
    if (!stories.length) { return; }
    var sg = await db().storage.from("daydump").createSignedUrls(stories.map(function (x) { return x.path; }), 3600);
    var urls = {}; (sg.data || []).forEach(function (o) { if (o && o.path && o.signedUrl) { urls[o.path] = o.signedUrl; } });
    var i = 0, ov = el("div", "pf-sv"), img = el("img"), n = el("span", "pf-sv-n"), x = el("button", "pf-sv-x", "✕");
    x.type = "button"; x.setAttribute("aria-label", "Close story"); img.alt = "Day Dump photo";
    ov.appendChild(img); ov.appendChild(n); ov.appendChild(x); document.body.appendChild(ov);
    function show() { img.src = urls[stories[i].path] || ""; n.textContent = (i + 1) + " / " + stories.length; }
    function close() { ov.remove(); document.removeEventListener("keydown", key); }
    function key(e) { if (e.key === "Escape") { close(); } else if (e.key === "ArrowRight") { next(); } }
    function next() { i += 1; if (i >= stories.length) { close(); } else { show(); } }
    document.addEventListener("keydown", key);
    x.addEventListener("click", function (e) { e.stopPropagation(); close(); });
    ov.addEventListener("click", next);
    show();
  }

  var shared = null, secTab = 0;
  function bar(pct) { var b = el("div", "pf-bar"), f = el("span"); f.style.width = Math.max(0, Math.min(100, pct)) + "%"; b.appendChild(f); return b; }
  function sectionCard(title, flag, mine, data, fill) {
    var c = el("div", "pf-sec");
    c.appendChild(el("h3", "", title));
    if (mine && !data) { c.appendChild(el("p", "", flag ? "You share this. It updates in a few minutes." : "You are not sharing this. Switch it on in Search Homies.")); return c; }
    if (!canSee) { c.appendChild(el("p", "", "🔒 Follow to see what they share.")); return c; }
    if (!flag || !data) { c.appendChild(el("p", "", flag ? "Nothing to show yet." : "They have not shared this.")); return c; }
    fill(c, data); return c;
  }
  function fillHabits(c, d) {
    var list = d.habits || [];
    if (!list.length) { c.appendChild(el("p", "", "No habits yet.")); return; }
    c.appendChild(el("p", "pf-sub", "Last 30 days"));
    list.forEach(function (h) {
      var r = el("div", "pf-h"); r.appendChild(el("span", "pf-hn", h.name || "Habit"));
      r.appendChild(el("b", "", h.pct + "%" + (h.streak > 1 ? " · 🔥" + h.streak : ""))); c.appendChild(r); c.appendChild(bar(h.pct));
    });
  }
  function fillProd(c, d) {
    c.appendChild(el("p", "pf-big", d.overall + "%")); c.appendChild(el("p", "pf-sub", "overall · today " + d.today + "%"));
    c.appendChild(bar(d.overall));
    var week = d.week || [], max = Math.max(30, d.goal || 120), chart = el("div", "pf-week");
    week.forEach(function (w) { var col = el("div", "pf-col"), b = el("i"); b.style.height = Math.max(3, Math.min(100, w.min / max * 100)) + "%"; b.title = w.min + " min, " + w.tasks + " tasks"; col.appendChild(b); col.appendChild(el("small", "", ["S","M","T","W","T","F","S"][new Date(w.d + "T00:00:00").getDay()])); chart.appendChild(col); });
    c.appendChild(chart);
    c.appendChild(el("p", "pf-sub", Math.round((d.focus30 || 0) / 60 * 10) / 10 + " h focused in 30 days"));
  }
  var MOJI = { slay: "💅", butterflies: "🦋", lowkey: "🤏", mid: "😐", complicated: "🥴", dead: "💀" };
  function fillDay(c, d) {
    c.appendChild(el("p", "pf-big", d.moodDays + ""));
    c.appendChild(el("p", "pf-sub", "mood days logged this month"));
    var m = Object.keys(d.moods || {}).sort(function (a, b) { return d.moods[b] - d.moods[a]; }).slice(0, 4);
    if (m.length) { c.appendChild(el("p", "", m.map(function (k) { return (MOJI[k] || "•") + " " + k + " ×" + d.moods[k]; }).join("   "))); }
    c.appendChild(el("p", "pf-sub", d.journal + " journal entries · " + d.manifest + " manifestations · " + d.vision + " vision goals done"));
  }

  function paintHead(counts) {
    var isMe = me.id === target.user_id;
    head.textContent = ""; head.hidden = false;
    var top = el("div", "pf-top");
    var ring = el("button", "pf-ring" + (stories.length ? " new" : "")); ring.type = "button";
    ring.setAttribute("aria-label", stories.length ? "Watch their story" : "Profile picture");
    ring.appendChild(paintAvatar(el("div", "pf-av", (target.display_name || target.username || "?").charAt(0)), target));
    ring.addEventListener("click", openStory);
    top.appendChild(ring);
    var id = el("div", "pf-id");
    id.appendChild(el("h1", "", target.display_name || target.username));
    id.appendChild(el("p", "", "@" + target.username + (target.progress_public && target.dump_public ? " · Public account" : " · Private account")));
    if (!isMe) {
      var act = el("div", "pf-actions");
      var fb = el("button", "pf-btn" + (status ? "" : " solid"), followLabel()); fb.type = "button";
      fb.addEventListener("click", function () { toggleFollow(fb); });
      act.appendChild(fb);
      if (status === "accepted" && window.WzStudy) {
        var sb = el("button", "pf-btn", "📚 Study together"); sb.type = "button";
        sb.addEventListener("click", function () { window.WzStudy.invite({ user_id: target.user_id, display_name: target.display_name || target.username }); });
        act.appendChild(sb);
      }
      id.appendChild(act);
    }
    top.appendChild(id); head.appendChild(top);
    var stats = el("div", "pf-stats");
    [["followers", counts.followers], ["following", counts.following]].forEach(function (c) {
      var b = el("button", "pf-stat"); b.type = "button";
      b.appendChild(el("b", "", String(c[1]))); b.appendChild(el("span", "", c[0]));
      b.addEventListener("click", function () { if (canSee) { showList(c[0]); listsCard.scrollIntoView({ behavior: "smooth", block: "nearest" }); } else { flash("This account is private. Follow to see their lists."); } });
      stats.appendChild(b);
    });
    head.appendChild(stats);
    if (!canSee) { head.appendChild(el("p", "pf-empty", "🔒 This account is private. Follow them, and once they accept you can see their story, lists and what they share.")); }

    sections.textContent = ""; sections.hidden = false;
    var sh = shared || {}, tabs = [
      ["Productivity", target.share_productivity, sh.productivity, fillProd],
      ["Dayverse", target.share_dayverse, sh.dayverse, fillDay],
      ["Habits", target.share_habits, sh.habits, fillHabits]
    ];
    var wrap = el("div", "pf-tabcard card"), bar = el("div", "pf-stabs"), body = el("div", "pf-sbody");
    bar.setAttribute("role", "tablist");
    function pick(i) {
      secTab = i; body.textContent = "";
      Array.prototype.forEach.call(bar.children, function (b, k) { b.classList.toggle("active", k === i); b.setAttribute("aria-selected", k === i ? "true" : "false"); });
      var t = tabs[i], card = sectionCard(t[0], t[1], isMe, t[2], t[3]);
      wrap.className = "pf-tabcard card ac" + i; body.appendChild(card);
    }
    tabs.forEach(function (t, i) {
      var b = el("button", "pf-stab", t[0]); b.type = "button"; b.setAttribute("role", "tab");
      b.addEventListener("click", function () { pick(i); }); bar.appendChild(b);
    });
    wrap.appendChild(bar); wrap.appendChild(body); sections.appendChild(wrap); pick(secTab);
  }

  async function showList(kind) {
    kindShown = kind;
    tabA.classList.toggle("active", kind === "followers"); tabA.setAttribute("aria-selected", kind === "followers");
    tabB.classList.toggle("active", kind === "following"); tabB.setAttribute("aria-selected", kind === "following");
    listBox.textContent = "";
    var r = await db().rpc("profile_list", { target: target.user_id, kind: kind });
    var rows = r.data || [];
    if (r.error) { listBox.appendChild(el("li", "pf-empty", "Could not load the list. Run sql/profile-page.sql in Supabase.")); return; }
    if (!rows.length) { listBox.appendChild(el("li", "pf-empty", kind === "followers" ? "No followers yet." : "Not following anyone yet.")); return; }
    rows.forEach(function (p) {
      var li = el("li", "pf-row"); li.tabIndex = 0;
      li.appendChild(paintAvatar(el("div", "pf-av", (p.display_name || p.username || "?").charAt(0)), p));
      var t = el("div"); t.appendChild(el("b", "", p.display_name || p.username)); t.appendChild(el("small", "", "@" + p.username));
      li.appendChild(t);
      function go() { location.href = "profile.html?u=" + encodeURIComponent(p.username); }
      li.addEventListener("click", go); li.addEventListener("keydown", function (e) { if (e.key === "Enter") { go(); } });
      listBox.appendChild(li);
    });
  }

  async function refresh() {
    var f = await db().from("follows").select("status").eq("follower_id", me.id).eq("followee_id", target.user_id).maybeSingle();
    status = f && f.data ? (f.data.status || "accepted") : null;
    var isMe = me.id === target.user_id;
    canSee = isMe || (!!target.progress_public && !!target.dump_public) || status === "accepted";
    var since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    stories = [];
    if (canSee) {
      var s = await db().from("day_photos").select("path,created_at").eq("user_id", target.user_id).gte("created_at", since).order("created_at", { ascending: true });
      stories = s.data || [];
    }
    shared = null;
    if (canSee) { var g = await db().rpc("get_shared", { target: target.user_id }); shared = (g.data && g.data[0]) || null; }
    var c = await db().rpc("profile_counts", { target: target.user_id });
    var row = (c.data && c.data[0]) || { followers: 0, following: 0 };
    paintHead({ followers: row.followers || 0, following: row.following || 0 });
    listsCard.hidden = !canSee;
    if (canSee) { showList(kindShown); }
  }

  async function start(a) {
    auth = a;
    var u = new URLSearchParams(location.search).get("u");
    if (!auth || !auth.client) { say("Could not reach the cloud right now."); return; }
    me = auth.user;
    if (!me) { say("Log in to see profiles."); var b = document.getElementById("acctBtn"); if (b) { b.click(); } return; }
    if (!u) { say("Which profile? Open one from Search Homies."); return; }
    var r = await db().from("public_profiles").select("*").eq("username", u.toLowerCase()).maybeSingle();
    if (r.error || !r.data) { say("We could not find @" + u + "."); return; }
    target = r.data; say("");
    document.title = "Whimzyy - " + (target.display_name || target.username);
    await refresh();
  }

  tabA.addEventListener("click", function () { showList("followers"); });
  tabB.addEventListener("click", function () { showList("following"); });
  whenAuth(start);
  window.addEventListener("whimzyy-auth", function () { if (!target && window.WhimzyyAuth && window.WhimzyyAuth.user) { start(window.WhimzyyAuth); } });
})();
