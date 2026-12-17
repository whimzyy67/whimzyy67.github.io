/* study-room.js - the Study Together room: video (no voice) + text chat + a shared study timer.

   How it works (no database, no SQL):
   - Everyone in a room joins one Supabase Realtime channel called "wz-study-<CODE>".
   - The channel carries the list of people (presence), chat messages, the shared timer, and the
     little "signal" messages that two browsers use to set up a direct video link (WebRTC).
   - Video goes straight between the browsers. Only the camera is used: the microphone is never asked for.

   Rooms: ?room=CODE&mode=group  (up to 8 people)   or   ?room=CODE&mode=duo  (1-to-1, up to 2 people)
          or   ?room=GLOBAL1&mode=global  (the Global study room: up to 100 students per room, camera only, no chat;
          you see a wall of up to 6 live cameras that slowly rotates, plus a list of everyone with Follow / Mute / Report).
   No ?room=  shows the lobby (create a room, or join with a code). */
(function () {
  "use strict";

  var MAX = { group: 8, duo: 2, global: 100 };
  var ICE = window.WHIMZYY_ICE || [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun1.l.google.com:19302" }];

  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text != null) { n.textContent = text; }
    return n;
  }

  /* ---------- the page address ---------- */
  var q = new URLSearchParams(location.search);
  var roomCode = (q.get("room") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  var mode = q.get("mode") === "duo" ? "duo" : (q.get("mode") === "global" ? "global" : "group");
  var isGlobal = mode === "global";
  if (isGlobal && !/^GLOBAL\d{1,2}$/.test(roomCode)) { roomCode = "GLOBAL1"; }        // global rooms are GLOBAL1, GLOBAL2 ... (next one opens when one is full)
  var globalNo = isGlobal ? (parseInt(roomCode.slice(6), 10) || 1) : 0;

  /* ---------- who am I ---------- */
  var auth = null, client = null, account = false, me = { id: "", name: "" };
  var peerId = Math.random().toString(36).slice(2, 8);      // my id inside the room (one per tab)

  function whenAuth(cb) {
    var done = false, t = setTimeout(function () { if (!done) { done = true; cb(window.WhimzyyAuth || null); } }, 6000);
    function ok() { if (done) { return; } done = true; clearTimeout(t); cb(window.WhimzyyAuth); }
    if (window.WhimzyyAuth && window.WhimzyyAuth.loaded) { ok(); return; }
    window.addEventListener("whimzyy-auth", function h() {
      if (window.WhimzyyAuth && window.WhimzyyAuth.loaded) { window.removeEventListener("whimzyy-auth", h); ok(); }
    });
  }
  function guestId() {
    try {
      var g = sessionStorage.getItem("wz-study-gid");
      if (!g) { g = "g" + Math.random().toString(36).slice(2, 10); sessionStorage.setItem("wz-study-gid", g); }
      return g;
    } catch (e) { return "g" + Math.random().toString(36).slice(2, 10); }
  }
  function show(id) {
    ["stLobby", "stJoin", "stRoom"].forEach(function (x) { $(x).hidden = (x !== id); });
    if (typeof needLandscape === "function") { needLandscape(id !== "stLobby"); }
    scene(id !== "stLobby");
  }
  var toastTimer = null;
  function toast(text) {
    var t = $("stToast"); t.textContent = text; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 4500);
  }
  function copy(text, okMsg) {
    function fallback() {
      var a = el("textarea"); a.value = text; a.setAttribute("readonly", ""); a.style.position = "fixed"; a.style.opacity = "0";
      document.body.appendChild(a); a.select();
      try { document.execCommand("copy"); toast(okMsg); } catch (e) { toast("Could not copy. Select and copy it by hand: " + text); }
      a.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(function () { toast(okMsg); }, fallback); }
    else { fallback(); }
  }
  function linkFor(code) {
    var u = new URL(location.href); u.search = "?room=" + code + "&mode=group"; u.hash = "";
    return u.toString();
  }

  /* ---------- camera (video only, never audio) ---------- */
  var localStream = null, camWanted = true;

  function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { return Promise.resolve(null); }
    return navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 }, facingMode: "user" },
      audio: false
    }).then(function (s) { localStream = s; return s; }, function () { localStream = null; return null; });
  }
  function stopCamera() {
    if (localStream) { localStream.getTracks().forEach(function (t) { t.stop(); }); }
    localStream = null;
  }
  function localTrack() { return localStream ? localStream.getVideoTracks()[0] || null : null; }

  /* ---------- 1. LOBBY ---------- */
  function lobby() {
    show("stLobby");
    $("stCreate").addEventListener("click", function () {
      var code = window.WzStudy ? window.WzStudy.makeCode() : Math.random().toString(36).slice(2, 8).toUpperCase();
      location.href = "study.html?room=" + code + "&mode=group";
    });
    if ($("stGlobal")) { $("stGlobal").addEventListener("click", function () { location.href = "study.html?room=GLOBAL1&mode=global"; }); }
    $("stJoinForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var c = $("stCodeIn").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (c.length < 4) { $("stLobbyMsg").textContent = "Type the room code your homie sent you."; return; }
      location.href = "study.html?room=" + c + "&mode=group";
    });
  }

  /* ---------- 2. JOIN SCREEN (name + camera check) ---------- */
  function joinScreen() {
    show("stJoin");
    $("stJoinTitle").textContent = isGlobal ? "Join the global study room" : (mode === "duo" ? "Study with your homie" : "Join the study room");
    $("stJoinSub").textContent = isGlobal ? "Study quietly with students from everywhere. Camera only: no voice and no chat. Room " + globalNo + " (up to 100 students)."
      : (mode === "duo" ? "A quiet 1-to-1 study session." : "Room code: " + roomCode);
    $("stName").value = me.name || "";
    var video = $("stPreview"), off = $("stPreviewOff"), tog = $("stCamToggle"), msg = $("stJoinMsg");

    function paint() {
      var on = !!localStream;
      video.srcObject = on ? localStream : null;
      off.hidden = on; video.hidden = !on;
      tog.textContent = on ? "Turn camera off" : "Turn camera on";
    }
    function tryCam() {
      msg.textContent = "";
      startCamera().then(function (s) {
        if (!s) { msg.textContent = isGlobal ? "No camera access. You can still join and study with your camera off, or allow the camera in your browser and try again." : "No camera access. You can still join and chat, or allow the camera in your browser and try again."; }
        paint();
      });
    }
    tog.addEventListener("click", function () {
      if (localStream) { stopCamera(); camWanted = false; paint(); } else { camWanted = true; tryCam(); }
    });
    $("stJoinBtn").addEventListener("click", function () {
      var n = $("stName").value.replace(/\s+/g, " ").trim().slice(0, 24);
      if (!n) { msg.textContent = "Please type your name so others know who you are."; $("stName").focus(); return; }
      me.name = n;
      enterRoom();
    });
    $("stJoinBack").addEventListener("click", function () { stopCamera(); location.href = account ? "search-homies.html" : "study.html"; });
    paint();
    tryCam();
  }

  /* ---------- 3. THE ROOM ---------- */
  var ch = null, peers = {}, joinedAt = Date.now(), checkUntil = 0, left = false;
  /* Global room only */
  var WALL = 6, VCAP = 8, ROTATE_MS = 90000;           // cameras I watch at once / people who may watch my camera at once / how often one tile changes
  var viewers = {}, roster = [], muted = {}, busyUntil = {}, following = {}, rotateTimer = null;
  var timerEnd = 0, timerShared = false, tmode = "group", timerTick = null, chatOpen = false, unread = 0, lastSend = 0;

  function makeTile(id, name, isMe) {
    var t = el("div", "st-tile" + (isMe ? " me" : "")), v = el("video");
    v.autoplay = true; v.playsInline = true; v.muted = true; v.setAttribute("playsinline", ""); v.setAttribute("muted", "");
    t.appendChild(v);
    t.appendChild(el("div", "st-off", "Camera off"));
    t.appendChild(el("div", "st-conn", "Connecting…"));
    t.appendChild(el("div", "st-name", name));
    t.dataset.id = id;
    var mv = el("button", "st-mv", "✥"); mv.type = "button"; mv.title = "Move or resize the friends panel"; mv.setAttribute("aria-label", "Move or resize the friends panel");
    mv.addEventListener("click", function () { startAlign(); });
    t.appendChild(mv);
    $("stVideos").appendChild(t);
    return t;
  }
  function paintTiles() {
    var all = $("stVideos"), n = all.querySelectorAll(".st-tile").length;
    all.dataset.count = String(n);
    all.classList.toggle("duo", mode === "duo");
    var w = $("stWait");
    if (n <= 1) {
      if (!w) { w = el("p", "st-wait", isGlobal ? "Nobody has their camera on yet. Turn yours on and others will see you." : (mode === "duo" ? "Waiting for your homie to join…" : "You are the first one here. Share the code or link so others can join.")); w.id = "stWait"; all.appendChild(w); }
    } else if (w) { w.remove(); }
  }
  function setTileCam(tile, on) { tile.classList.toggle("cam-off", !on); }

  var myTile = null;
  function paintMine() {
    if (!myTile) { return; }
    var v = myTile.querySelector("video");
    v.srcObject = localStream || null;
    setTileCam(myTile, !!localStream);
    myTile.querySelector(".st-conn").hidden = true;
    $("stCamLbl").textContent = localStream ? "Camera on" : "Camera off";
    $("stCam").classList.toggle("off", !localStream);
  }
  function publish() {
    if (ch) { ch.track({ name: me.name, cam: !!localStream, at: joinedAt, uid: me.id }); }
  }
  function sendTo(to, kind, data) {
    ch.send({ type: "broadcast", event: "sig", payload: { to: to, from: peerId, kind: kind, data: data } });
  }

  function getPeer(id, name) {
    var p = peers[id];
    if (!p) {
      p = peers[id] = { id: id, name: name || "Homie", pc: null, queue: [], tile: makeTile(id, name || "Homie", false), cam: true };
      p.tile.classList.add("cam-off");
      paintTiles();
    }
    if (name) { p.name = name; p.tile.querySelector(".st-name").textContent = name; }
    return p;
  }
  function makePc(p) {
    if (p.pc) { return p.pc; }
    var pc = p.pc = new RTCPeerConnection({ iceServers: ICE });
    pc.onicecandidate = function (e) {
      if (!e.candidate) { return; }
      var c = e.candidate.toJSON ? e.candidate.toJSON() : e.candidate;
      sendTo(p.id, "ice", isGlobal ? { r: "v", c: c } : c);               // global: "v" = sent by the person WATCHING
    };
    pc.ontrack = function (e) {
      var v = p.tile.querySelector("video");
      v.srcObject = (e.streams && e.streams[0]) || new MediaStream([e.track]);
      p.tile.querySelector(".st-conn").hidden = true; p.got = true;
      if (isGlobal) { setTileCam(p.tile, true); }
      var play = v.play(); if (play && play.catch) { play.catch(function () { /* autoplay can wait for a tap */ }); }
    };
    pc.onconnectionstatechange = function () {
      var s = pc.connectionState;
      if (s === "connected") { p.tile.querySelector(".st-conn").hidden = true; }
      if (s === "failed" || s === "disconnected") {
        p.tile.querySelector(".st-conn").hidden = false;
        p.tile.querySelector(".st-conn").textContent = s === "failed" ? "Connection problem" : "Reconnecting…";
        if (isGlobal) { if (s === "failed") { busyUntil[p.id] = Date.now() + 60000; dropPeer(p.id); gFill(); } return; }
        if (s === "failed" && peerId < p.id) { offer(p, true); }
      }
    };
    return pc;
  }
  function videoSenders(pc) {
    return pc.getTransceivers().filter(function (t) { return t.receiver && t.receiver.track && t.receiver.track.kind === "video"; });
  }
  function offer(p, restart) {
    var pc = makePc(p);
    if (!videoSenders(pc).length) { pc.addTransceiver("video", { direction: "sendrecv" }); }
    videoSenders(pc).forEach(function (t) { t.sender.replaceTrack(localTrack()).catch(function () {}); });
    return pc.createOffer(restart ? { iceRestart: true } : undefined)
      .then(function (o) { return pc.setLocalDescription(o); })
      .then(function () { sendTo(p.id, "offer", { type: pc.localDescription.type, sdp: pc.localDescription.sdp }); })
      .catch(function (e) { console.warn("study offer failed", e); });
  }
  function flush(p) {
    var list = p.queue; p.queue = [];
    list.forEach(function (c) { p.pc.addIceCandidate(c).catch(function () {}); });
  }
  function onSig(m) {
    var s = m && m.payload; if (!s || s.to !== peerId || !s.from) { return; }
    if (isGlobal) { gOnSig(s); return; }
    var p = getPeer(s.from), pc;
    if (s.kind === "offer") {
      pc = makePc(p);
      pc.setRemoteDescription(s.data).then(function () {
        videoSenders(pc).forEach(function (t) { t.direction = "sendrecv"; t.sender.replaceTrack(localTrack()).catch(function () {}); });
        flush(p);
        return pc.createAnswer();
      }).then(function (a) { return pc.setLocalDescription(a); })
        .then(function () { sendTo(p.id, "answer", { type: pc.localDescription.type, sdp: pc.localDescription.sdp }); })
        .catch(function (e) { console.warn("study answer failed", e); });
    } else if (s.kind === "answer" && p.pc) {
      p.pc.setRemoteDescription(s.data).then(function () { flush(p); }).catch(function (e) { console.warn("study answer apply failed", e); });
    } else if (s.kind === "ice") {
      if (p.pc && p.pc.remoteDescription) { p.pc.addIceCandidate(s.data).catch(function () {}); } else { p.queue.push(s.data); }
    }
  }
  function dropPeer(id) {
    var p = peers[id]; if (!p) { return; }
    if (p.timeout) { clearTimeout(p.timeout); }
    try { if (p.pc) { p.pc.close(); } } catch (e) { /* ignore */ }
    p.tile.remove(); delete peers[id];
    paintTiles();
  }

  /* who is in the room right now (called when the list changes) */
  function onSync() {
    var state = ch.presenceState(), list = [];
    Object.keys(state).forEach(function (k) {
      var m = state[k] && state[k][0]; if (m) { list.push({ id: k, name: m.name, cam: m.cam, at: m.at || 0, uid: m.uid || "" }); }
    });
    list.sort(function (a, b) { return (a.at - b.at) || (a.id < b.id ? -1 : 1); });

    if (isGlobal) { gSync(list); return; }
    // Room size: in my first moments here, if the room already has the maximum number of OTHER people, I step out.
    if (Date.now() < checkUntil && list.filter(function (x) { return x.id !== peerId; }).length >= MAX[mode]) {
      leave("This room is full (" + MAX[mode] + " people at most)."); return;
    }
    var present = {};
    list.forEach(function (x) {
      if (x.id === peerId) { return; }
      present[x.id] = true;
      var p = getPeer(x.id, x.name);
      setTileCam(p.tile, !!x.cam);
      if (!p.pc && peerId < x.id) { offer(p); }          // the smaller id always starts the call, so two people never both start
    });
    Object.keys(peers).forEach(function (id) { if (!present[id]) { dropPeer(id); } });
  }



  /* ---------- GLOBAL ROOM: your own colour (a colour wheel instead of a background) ---------- */
  var GCOL = "whimzyy-study-color", gcol = null;            // gcol = { h: 0-360, s: 0-100, l: 35-80 } or null = the normal Whimzyy colours
  try { gcol = JSON.parse(localStorage.getItem(GCOL) || "null"); } catch (e) { gcol = null; }
  if (gcol && !(isFinite(gcol.h) && isFinite(gcol.s) && isFinite(gcol.l))) { gcol = null; }
  function gClamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function hsl(h, sat, l) { return "hsl(" + Math.round(h) + "," + Math.round(sat) + "%," + Math.round(l) + "%)"; }
  function hslRgb(h, sat, l) {
    sat /= 100; l /= 100;
    var k = function (n) { return (n + h / 30) % 12; }, a = sat * Math.min(l, 1 - l);
    var f = function (n) { return l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))); };
    return [Math.round(255 * f(0)), Math.round(255 * f(8)), Math.round(255 * f(4))];
  }
  function gApplyColor() {
    if (!isGlobal) { return; }
    var st = document.body.style, names = ["--st-bg", "--st-panel", "--st-wine", "--st-gold", "--st-text"];
    document.body.classList.add("st-global");
    if (!gcol) { names.forEach(function (n) { st.removeProperty(n); }); if ($("stSwatch")) { $("stSwatch").style.background = ""; } return; }
    var h = gcol.h, s = gClamp(gcol.s, 25, 100), l = gClamp(gcol.l, 35, 80);
    st.setProperty("--st-gold", hsl(h, s, gClamp(l, 52, 78)));          // the colour you picked (kept readable)
    st.setProperty("--st-bg", hsl(h, s * 0.55, 7));
    st.setProperty("--st-panel", hsl(h, s * 0.5, 12));
    st.setProperty("--st-wine", hsl(h, s * 0.5, 22));
    st.setProperty("--st-text", hsl(h, Math.min(s, 40) * 0.5, 93));
    if ($("stSwatch")) { $("stSwatch").style.background = hsl(h, s, gClamp(l, 52, 78)); }
  }
  function gSaveColor() { try { if (gcol) { localStorage.setItem(GCOL, JSON.stringify(gcol)); } else { localStorage.removeItem(GCOL); } } catch (e) { /* ignore */ } }
  function gWheelSetup() {
    var cv = $("stWheel"), dot = $("stWheelDot"), wrap = $("stWheelWrap"), light = $("stLight"), N = cv.width, R = N / 2;
    function draw() {
      var ctx = cv.getContext("2d"), img = ctx.createImageData(N, N), l = Number(light.value), x, y, i = 0;
      for (y = 0; y < N; y++) {
        for (x = 0; x < N; x++, i += 4) {
          var dx = x - R + 0.5, dy = y - R + 0.5, d = Math.sqrt(dx * dx + dy * dy);
          if (d > R) { img.data[i + 3] = 0; continue; }
          var rgb = hslRgb((Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, d / R * 100, l);
          img.data[i] = rgb[0]; img.data[i + 1] = rgb[1]; img.data[i + 2] = rgb[2]; img.data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    }
    function place() {
      if (!gcol) { dot.style.display = "none"; return; }
      var a = gcol.h * Math.PI / 180, d = gClamp(gcol.s, 0, 100) / 100 * R * 0.98;
      dot.style.display = ""; dot.style.left = (R + Math.cos(a) * d) + "px"; dot.style.top = (R + Math.sin(a) * d) + "px";
    }
    function pick(e) {
      var r = cv.getBoundingClientRect(), z = r.width / N;
      var dx = (e.clientX - r.left) / z - R, dy = (e.clientY - r.top) / z - R, d = Math.sqrt(dx * dx + dy * dy);
      var h = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, s = gClamp(d / R * 100, 0, 100);
      gcol = { h: h, s: s, l: Number(light.value) };
      gApplyColor(); place(); gSaveColor();
    }
    wrap.addEventListener("pointerdown", function (e) {
      e.preventDefault(); wrap.setPointerCapture(e.pointerId); pick(e);
      function mv(ev) { pick(ev); }
      function up() { wrap.removeEventListener("pointermove", mv); wrap.removeEventListener("pointerup", up); }
      wrap.addEventListener("pointermove", mv); wrap.addEventListener("pointerup", up);
    });
    light.addEventListener("input", function () { draw(); if (gcol) { gcol.l = Number(light.value); gApplyColor(); gSaveColor(); } });
    $("stColorReset").addEventListener("click", function () { gcol = null; gApplyColor(); gSaveColor(); place(); });
    if (gcol) { light.value = String(gClamp(gcol.l, 35, 80)); }
    draw(); place(); gApplyColor();
  }
  /* little pictures instead of emojis in the Global room: the Study Together icons (People falls back to your account icon if study-homies.png is missing) */
  function gIcon(file) {
    var wrap = el("span", "st-ico-w"), img = el("img", "st-ico"); img.src = "../stickers/" + file; img.alt = "";
    img.addEventListener("error", function () { img.remove(); });
    wrap.appendChild(img); return wrap;
  }
  function gIcons() {
    Array.prototype.forEach.call(document.querySelectorAll(".st-people-ico"), function (img) {
      img.addEventListener("error", function () {
        if (img.getAttribute("data-fb")) { img.remove(); return; }
        img.setAttribute("data-fb", "1"); img.src = "../stickers/accounts.png";
      });
      if (img.complete && img.naturalWidth === 0) { img.dispatchEvent(new Event("error")); }
    });
    var vb = $("stVibesBtn"); if (vb && vb.firstElementChild && !vb.querySelector("img")) { vb.replaceChild(gIcon("study-vibes.png"), vb.firstElementChild); }
    if ($("stVibesTitle")) { $("stVibesTitle").textContent = "Vibes"; }
  }

  /* ---------- GLOBAL ROOM: up to 100 students, a rotating wall of up to 6 live cameras, a people list ---------- */
  function byId(id) { for (var i = 0; i < roster.length; i++) { if (roster[i].id === id) { return roster[i]; } } return null; }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  /* the next room opens when this one is full (100 students) */
  function gHop() {
    if (left) { return; } left = true;
    window.__wzInStudyRoom = false;
    stopSounds(); Object.keys(peers).forEach(dropPeer); gCloseViewers(); stopCamera();
    try { if (ch) { ch.untrack(); client.removeChannel(ch); } } catch (e) { /* ignore */ }
    if (globalNo >= 20) { try { sessionStorage.setItem("wz-study-msg", "All global study rooms are full right now. Please try again in a little while."); } catch (e) { /* ignore */ } location.href = "search-homies.html"; return; }
    location.replace("study.html?room=GLOBAL" + (globalNo + 1) + "&mode=global");
  }

  function gSync(list) {
    roster = list;
    var others = list.filter(function (x) { return x.id !== peerId; });
    if (Date.now() < checkUntil && others.length >= MAX.global) { gHop(); return; }
    var present = {};
    list.forEach(function (x) { present[x.id] = true; });
    Object.keys(viewers).forEach(function (id) { if (!present[id]) { gDropViewer(id); } });
    Object.keys(peers).forEach(function (id) { if (!present[id]) { dropPeer(id); } });
    if ($("stCount")) { $("stCount").textContent = String(list.length); }
    if ($("stPeopleSub")) { $("stPeopleSub").textContent = list.length + " of " + MAX.global + " students are studying here right now."; }
    gFill();
    if (!$("stPeople").hidden) { gPaintPeople(); }
  }

  /* choose who to watch: up to WALL people who have their camera on (not muted) */
  function gFill() {
    if (!isGlobal || !ch || left) { return; }
    Object.keys(peers).forEach(function (id) { var x = byId(id); if (!x || !x.cam || muted[id]) { dropPeer(id); } });
    var have = Object.keys(peers).length;
    if (have >= WALL) { return; }
    var pool = roster.filter(function (x) { return x.id !== peerId && x.cam && !muted[x.id] && !peers[x.id] && (busyUntil[x.id] || 0) < Date.now(); });
    shuffle(pool).slice(0, WALL - have).forEach(gWatch);
  }
  function gWatch(x) {
    var p = getPeer(x.id, x.name);
    gTileActions(p.tile, x.id);
    var pc = makePc(p);
    pc.addTransceiver("video", { direction: "recvonly" });
    pc.createOffer()
      .then(function (o) { return pc.setLocalDescription(o); })
      .then(function () { sendTo(x.id, "offer", { type: pc.localDescription.type, sdp: pc.localDescription.sdp }); })
      .catch(function (e) { console.warn("global offer failed", e); });
    p.timeout = setTimeout(function () {                       // nobody answered (busy or gone): try someone else
      if (peers[x.id] && !peers[x.id].got) { busyUntil[x.id] = Date.now() + 60000; dropPeer(x.id); gFill(); }
    }, 15000);
  }
  function gRotate() {
    if (document.hidden || !isGlobal || left) { return; }
    var ids = Object.keys(peers), pool = roster.filter(function (x) { return x.id !== peerId && x.cam && !muted[x.id] && !peers[x.id]; });
    if (ids.length < WALL || !pool.length) { return; }          // nothing new to show
    var out = ids[Math.floor(Math.random() * ids.length)];
    busyUntil[out] = Date.now() + 30000; dropPeer(out); gFill();
  }

  /* when someone asks to watch MY camera */
  function gOnSig(s) {
    var from = s.from, v = viewers[from], pc;
    if (s.kind === "offer") {
      if (!localTrack() || (!v && Object.keys(viewers).length >= VCAP)) { sendTo(from, "busy", {}); return; }
      if (v && v.pc) { try { v.pc.close(); } catch (e) { /* ignore */ } }
      v = viewers[from] = { pc: null, queue: [] };
      pc = v.pc = new RTCPeerConnection({ iceServers: ICE });
      pc.onicecandidate = function (e) { if (e.candidate) { sendTo(from, "ice", { r: "p", c: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate }); } };   // "p" = sent by the person being watched
      pc.onconnectionstatechange = function () { if (pc.connectionState === "failed" || pc.connectionState === "closed") { if (viewers[from] && viewers[from].pc === pc) { gDropViewer(from); } } };
      pc.setRemoteDescription(s.data).then(function () {
        videoSenders(pc).forEach(function (t) { t.direction = "sendonly"; t.sender.replaceTrack(localTrack()).catch(function () {}); });
        var list = v.queue; v.queue = []; list.forEach(function (c) { pc.addIceCandidate(c).catch(function () {}); });
        return pc.createAnswer();
      }).then(function (a) { return pc.setLocalDescription(a); })
        .then(function () {
          sendTo(from, "answer", { type: pc.localDescription.type, sdp: pc.localDescription.sdp });
          videoSenders(pc).forEach(function (t) {                 // keep it light: many people may watch one camera, so each stream stays small (about 250 kbps)
            try {
              var pr = t.sender.getParameters(); if (!pr.encodings || !pr.encodings.length) { pr.encodings = [{}]; }
              pr.encodings[0].maxBitrate = 250000; pr.encodings[0].scaleResolutionDownBy = 1.5;
              t.sender.setParameters(pr).catch(function () {});
            } catch (e) { /* ignore */ }
          });
        })
        .catch(function (e) { console.warn("global answer failed", e); gDropViewer(from); });
    } else if (s.kind === "answer" && peers[from] && peers[from].pc) {
      peers[from].pc.setRemoteDescription(s.data).then(function () { flush(peers[from]); }).catch(function (e) { console.warn("global answer apply failed", e); });
    } else if (s.kind === "ice" && s.data && s.data.c) {
      var cand = s.data.c;
      if (s.data.r === "v") {                                   // from someone watching me: it belongs to my "being watched" connection
        if (v && v.pc) { if (v.pc.remoteDescription) { v.pc.addIceCandidate(cand).catch(function () {}); } else { v.queue.push(cand); } }
      } else if (peers[from] && peers[from].pc) {               // from someone I am watching
        if (peers[from].pc.remoteDescription) { peers[from].pc.addIceCandidate(cand).catch(function () {}); } else { peers[from].queue.push(cand); }
      }
    } else if (s.kind === "busy" && peers[from]) {
      busyUntil[from] = Date.now() + 20000; dropPeer(from); gFill();
      setTimeout(gFill, 21000);                                  // try them again a little later
    }
  }
  function gDropViewer(id) {
    var v = viewers[id]; if (!v) { return; }
    try { if (v.pc) { v.pc.close(); } } catch (e) { /* ignore */ }
    delete viewers[id];
  }
  function gCloseViewers() { Object.keys(viewers).forEach(gDropViewer); }

  /* Mute (hide their video just for me), Follow and Report */
  function gMute(id, on) {
    if (on) { muted[id] = true; dropPeer(id); } else { delete muted[id]; }
    gFill(); gPaintPeople();
  }
  function gTileActions(tile, id) {
    if (tile.querySelector(".st-tact")) { return; }
    var box = el("div", "st-tact");
    var m = el("button", "st-chip", "Mute"); m.type = "button"; m.title = "Hide this person's video (only for you)"; m.addEventListener("click", function () { gMute(id, true); toast("Video hidden. You can show it again in the people list."); });
    var r = el("button", "st-chip", "Report"); r.type = "button"; r.title = "Report this video"; r.addEventListener("click", function () { gReport(id); });
    box.appendChild(m); box.appendChild(r); tile.appendChild(box);
  }
  function gFollow(x, btn) {
    if (!x.uid || x.uid === me.id) { return; }
    if (btn.disabled) { return; }
    btn.disabled = true; var was = btn.textContent; btn.textContent = "…";
    var st = following[x.uid];
    function fail(why) { btn.disabled = false; btn.textContent = was; console.warn("Whimzyy follow:", why); toast("Could not do that right now. Try again in a moment."); }
    if (st) {
      client.from("follows").delete().eq("follower_id", me.id).eq("followee_id", x.uid).then(function (r) {
        if (r && r.error) { fail(r.error); return; }
        delete following[x.uid]; btn.disabled = false; gPaintPeople(); toast(st === "accepted" ? "You unfollowed " + x.name + "." : "Request to " + x.name + " cancelled.");
      }, fail);
      return;
    }
    client.from("follows").insert({ follower_id: me.id, followee_id: x.uid }).select("status").maybeSingle().then(function (r) {
      if (r && r.error) { fail(r.error); return; }
      var status = r && r.data && r.data.status;
      function done(stt) {
        following[x.uid] = stt === "accepted" ? "accepted" : "pending"; btn.disabled = false; gPaintPeople();
        toast(stt === "accepted" ? "You are now following " + x.name + " ✅" : "Request sent to " + x.name + ". Waiting for their approval ⏳");
      }
      if (status) { done(status); return; }
      client.from("follows").select("status").eq("follower_id", me.id).eq("followee_id", x.uid).maybeSingle().then(function (q) { done(q && q.data && q.data.status); }, function () { done("pending"); });
    }, fail);
  }
  var reportFor = null;
  function gReport(id) {
    var x = byId(id); if (!x || !x.uid) { return; }
    reportFor = x; $("stReportWho").textContent = x.name; $("stReport").hidden = false; $("stReportMsg").textContent = "";
  }
  function gSendReport(reason) {
    var x = reportFor; if (!x) { return; }
    $("stReportMsg").textContent = "Sending…";
    client.from("study_reports").insert({ reporter_id: me.id, reported_id: x.uid, room: roomCode, reason: reason }).then(function (r) {
      if (r && r.error) { $("stReportMsg").textContent = "Could not send the report right now. Their video is hidden for you."; }
      else { $("stReport").hidden = true; toast("Thank you. Your report was sent and their video is hidden for you."); }
      gMute(x.id, true); reportFor = null;
    }, function () { $("stReportMsg").textContent = "Could not send the report right now. Their video is hidden for you."; gMute(x.id, true); });
  }
  function gPaintPeople() {
    var box = $("stPeopleList"); if (!box) { return; }
    box.textContent = "";
    var list = roster.slice().sort(function (a, b) { return (a.id === peerId ? -1 : b.id === peerId ? 1 : 0) || String(a.name).toLowerCase().localeCompare(String(b.name).toLowerCase()); });
    list.forEach(function (x) {
      var li = el("li", "st-person"), who = el("div", "st-who");
      who.appendChild(el("b", "", x.name + (x.id === peerId ? " (you)" : "")));
      var cs = el("span", "");
      if (x.cam) { var ci = el("img", "st-mini"); ci.src = "../stickers/study-camera.png"; ci.alt = ""; ci.addEventListener("error", function () { ci.remove(); }); cs.appendChild(ci); }
      cs.appendChild(document.createTextNode(x.cam ? "camera on" : "camera off")); who.appendChild(cs);
      li.appendChild(who);
      if (x.id !== peerId && x.uid) {
        var row = el("div", "st-prow");
        var f = el("button", "st-chip", following[x.uid] === "accepted" ? "Following ✓" : following[x.uid] ? "Requested ⏳" : "Follow"); f.type = "button";
        f.addEventListener("click", function () { gFollow(x, f); });
        var m = el("button", "st-chip", muted[x.id] ? "Show" : "Mute"); m.type = "button"; m.title = muted[x.id] ? "Show this person's video again" : "Hide this person's video (only for you)";
        m.addEventListener("click", function () { gMute(x.id, !muted[x.id]); });
        var r = el("button", "st-chip", "Report"); r.type = "button"; r.addEventListener("click", function () { gReport(x.id); });
        row.appendChild(f); row.appendChild(m); row.appendChild(r); li.appendChild(row);
      }
      box.appendChild(li);
    });
  }
  function gOpenPeople(open) {
    $("stPeople").hidden = !open;
    if (open) { setChat(false); $("stVibes").hidden = true; gPaintPeople(); }
  }

  /* ---------- chat ---------- */
  function addMsg(name, text, mine, sys) {
    var li = el("li", "st-msg" + (mine ? " mine" : "") + (sys ? " sys" : ""));
    if (!sys) { li.appendChild(el("b", "", name)); }
    li.appendChild(el("span", "", text));
    var box = $("stMsgs"); box.appendChild(li);
    while (box.children.length > 120) { box.removeChild(box.firstChild); }
    box.scrollTop = box.scrollHeight;
    if (!mine && !sys && !chatOpen) { unread += 1; $("stDot").hidden = false; if ($("stSideDot")) { $("stSideDot").hidden = false; } }
  }
  function setChat(open) {
    chatOpen = open;
    $("stChat").classList.toggle("open", open);
    if ($("stSideChat")) { $("stSideChat").classList.toggle("on", open); }
    if (open) { unread = 0; $("stDot").hidden = true; if ($("stSideDot")) { $("stSideDot").hidden = true; } $("stVibes").hidden = true; setTimeout(function () { $("stText").focus(); }, 50); }
  }

  /* ---------- the room sidebar and the movable friends panel ---------- */
  var sideReady = false, FPOS = "whimzyy-study-friends", SIDE = "whimzyy-study-side";
  var fpos = null;                       // { x, y, w, h }  shares of the window (so it fits other screens)
  try { fpos = JSON.parse(localStorage.getItem(FPOS) || "null"); } catch (e) { fpos = null; }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  var target = null;                     // what is being moved: { node, key, kind: "f" (friends panel) or "w" (a widget) }
  function friends() { return $("stVideos"); }
  function applyFriends() {
    var f = friends();
    if (!fpos) { f.classList.remove("floating"); f.style.cssText = ""; return; }
    var vw = window.innerWidth, vh = window.innerHeight;
    var w = clamp(fpos.w * vw, 160, vw), h = clamp(fpos.h * vh, 110, vh);
    f.classList.add("floating");
    f.style.width = w + "px"; f.style.height = h + "px";
    f.style.left = clamp(fpos.x * (vw - w), 0, Math.max(0, vw - w)) + "px";
    f.style.top = clamp(fpos.y * (vh - h), 0, Math.max(0, vh - h)) + "px";
    placeBar();
  }
  function saveFriends() {
    var f = friends(), vw = window.innerWidth, vh = window.innerHeight, w = f.offsetWidth, h = f.offsetHeight;
    fpos = { x: vw > w ? f.offsetLeft / (vw - w) : 0, y: vh > h ? f.offsetTop / (vh - h) : 0, w: w / vw, h: h / vh };
    try { localStorage.setItem(FPOS, JSON.stringify(fpos)); } catch (e) { /* ignore */ }
  }
  function placeBar() {
    var b = $("stAlignBar"); if (b.hidden || !target) { return; }
    var r = target.node.getBoundingClientRect();
    b.style.left = clamp(r.left, 4, Math.max(4, window.innerWidth - b.offsetWidth - 4)) + "px";
    b.style.top = (r.top > 44 ? r.top - 40 : r.bottom + 6) + "px";
  }
  function startAlign() {
    var f = friends(), r = f.getBoundingClientRect();
    if (!fpos) {                      // lift it out of the page exactly where it is now
      var vw = window.innerWidth, vh = window.innerHeight, w = Math.max(240, r.width), h = Math.max(160, Math.min(r.height || 240, vh * 0.6));
      fpos = { x: vw > w ? clamp(r.left, 0, vw - w) / (vw - w) : 0, y: vh > h ? clamp(r.top, 0, vh - h) / (vh - h) : 0, w: w / vw, h: h / vh };
    }
    endAlign();
    target = { node: f, key: "friends", kind: "f" };
    applyFriends(); f.classList.add("aligning"); showBar(true);
    setChat(false); $("stVibes").hidden = true;
  }
  function showBar(sizing) {
    $("stAlignBar").hidden = false; $("stSizeUp").hidden = !sizing; $("stSizeDown").hidden = !sizing; placeBar();
  }
  function endAlign() {
    var t = target; target = null; $("stAlignBar").hidden = true;
    if (!t) { return; }
    t.node.classList.remove("aligning");
    if (t.kind === "f") { saveFriends(); } else { saveWidget(t.node); }
  }

  /* widgets (clock, message, to-do, focus timer) float anywhere too; each remembers its spot */
  var WPOS = "whimzyy-study-wpos", wpos = {};
  try { wpos = JSON.parse(localStorage.getItem(WPOS) || "{}") || {}; } catch (e) { wpos = {}; }
  function widgetNodes() { return Array.prototype.slice.call(document.querySelectorAll("#stWidgets .st-w:not([hidden])")); }
  function placeWidgets() {
    var vw = window.innerWidth, vh = window.innerHeight, y = 84;           // widgets without a saved spot stack down the left side
    widgetNodes().forEach(function (n) {
      var w = n.offsetWidth, h = n.offsetHeight, sv = wpos[n.dataset.wkey], l, t;
      if (sv) { l = sv.x * Math.max(0, vw - w); t = sv.y * Math.max(0, vh - h); }
      else { l = 24; t = y; y += h + 10; }
      n.style.left = clamp(l, 0, Math.max(0, vw - w)) + "px"; n.style.top = clamp(t, 0, Math.max(0, vh - h)) + "px";
    });
    placeBar();
  }
  function saveWidget(n) {
    var vw = window.innerWidth, vh = window.innerHeight, w = n.offsetWidth, h = n.offsetHeight;
    wpos[n.dataset.wkey] = { x: vw > w ? n.offsetLeft / (vw - w) : 0, y: vh > h ? n.offsetTop / (vh - h) : 0 };
    try { localStorage.setItem(WPOS, JSON.stringify(wpos)); } catch (e) { /* ignore */ }
  }
  function moveButton(n) {
    if (n.querySelector(".st-mv")) { return; }
    var mv = el("button", "st-mv", "✥"); mv.type = "button"; mv.title = "Move this widget"; mv.setAttribute("aria-label", "Move this widget");
    mv.addEventListener("click", function () {
      endAlign(); target = { node: n, key: n.dataset.wkey, kind: "w" };
      n.classList.add("aligning"); showBar(false); setChat(false); $("stVibes").hidden = true;
    });
    n.appendChild(mv);
  }
  function setSide(open) {
    document.body.classList.toggle("st-side-closed", !open);
    $("stSideOpen").hidden = open;
    if (!open) { setChat(false); $("stVibes").hidden = true; $("stHomies").hidden = true; }
    try { localStorage.setItem(SIDE, open ? "1" : "0"); } catch (e) { /* ignore */ }
  }
  function sideSetup() {
    $("stSideVibes").hidden = false;
    $("stSideHomies").hidden = mode !== "group";
    $("stSideInfo").hidden = !isGlobal;
    if (sideReady) { return; } sideReady = true;
    var closed = false; try { closed = localStorage.getItem(SIDE) === "0"; } catch (e) { /* ignore */ }
    setSide(!closed);
    $("stSideChat").addEventListener("click", function () { setChat(!chatOpen); });
    $("stSideHomies").addEventListener("click", function () {
      if (!$("stHomies").hidden) { $("stHomies").hidden = true; return; }
      setChat(false); $("stVibes").hidden = true; $("stHomies").hidden = false;
    });
    $("stHomiesClose").addEventListener("click", function () { $("stHomies").hidden = true; });
    $("stSideInfo").addEventListener("click", function () { gOpenPeople($("stPeople").hidden); });
    $("stSideVibes").addEventListener("click", function () {
      if (!$("stVibes").hidden) { $("stVibes").hidden = true; return; }
      setChat(false); $("stHomies").hidden = true; $("stVibesBtn").click();
    });
    $("stSideClose").addEventListener("click", function () { setSide(false); });
    $("stSideOpen").addEventListener("click", function () { setSide(true); });
    $("stAlignDone").addEventListener("click", endAlign);
    $("stAlignReset").addEventListener("click", function () {
      var t = target; if (!t) { return; }
      if (t.kind === "f") { fpos = null; try { localStorage.removeItem(FPOS); } catch (e) { /* ignore */ } t.node.classList.remove("aligning"); target = null; $("stAlignBar").hidden = true; applyFriends(); }
      else { delete wpos[t.key]; try { localStorage.setItem(WPOS, JSON.stringify(wpos)); } catch (e) { /* ignore */ } t.node.classList.remove("aligning"); target = null; $("stAlignBar").hidden = true; placeWidgets(); }
    });
    function scale(k) {
      var vw = window.innerWidth, vh = window.innerHeight; if (!fpos || !target || target.kind !== "f") { return; }
      var w = clamp(fpos.w * k, 160 / vw, 1), h = clamp(fpos.h * k, 110 / vh, 1);
      fpos.w = w; fpos.h = h; applyFriends();
    }
    $("stSizeUp").addEventListener("click", function () { scale(1.15); });
    $("stSizeDown").addEventListener("click", function () { scale(0.87); });
    var grab = $("stAlignGrab");
    grab.addEventListener("pointerdown", function (e) {
      e.preventDefault();
      if (!target) { return; }
      var f = target.node, box = f.getBoundingClientRect(), ox = e.clientX - box.left, oy = e.clientY - box.top;
      grab.setPointerCapture(e.pointerId);
      function move(ev) {
        f.style.left = clamp(ev.clientX - ox, 0, Math.max(0, window.innerWidth - f.offsetWidth)) + "px";
        f.style.top = clamp(ev.clientY - oy, 0, Math.max(0, window.innerHeight - f.offsetHeight)) + "px";
        placeBar();
      }
      function stop() { grab.removeEventListener("pointermove", move); grab.removeEventListener("pointerup", stop); if (target) { if (target.kind === "f") { saveFriends(); } else { saveWidget(target.node); } } }
      grab.addEventListener("pointermove", move); grab.addEventListener("pointerup", stop);
    });
    window.addEventListener("resize", function () { if (fpos) { applyFriends(); } placeWidgets(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") { setChat(false); } });
    applyFriends();
  }

  /* ---------- the shared timer ---------- */
  function fmt(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000)), m = Math.floor(s / 60); s = s % 60;
    return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
  }
  function paintTimer() {
    var left = timerEnd - Date.now();
    if (!timerEnd) { $("stTime").textContent = "--:--"; $("stTimerStop").hidden = true; return; }
    if (left <= 0) {
      timerEnd = 0; clearInterval(timerTick); timerTick = null;
      $("stTime").textContent = "--:--"; $("stTimerStop").hidden = true;
      addMsg("", "Study session finished 🎉 Take a little break.", false, true);
      return;
    }
    $("stTime").textContent = fmt(left); $("stTimerStop").hidden = false;
  }
  function setTimer(leftMs) {
    clearInterval(timerTick); timerTick = null;
    timerEnd = leftMs > 0 ? Date.now() + leftMs : 0;
    paintTimer();
    if (timerEnd) { timerTick = setInterval(paintTimer, 500); }
  }
  function startTimer(min, by) {
    setTimer(min * 60000);
    timerShared = tmode === "group";
    if (timerShared) { ch.send({ type: "broadcast", event: "timer", payload: { left: min * 60000, by: me.name } }); }
    addMsg("", (by || "You") + " started a " + min + " minute " + (timerShared ? "group" : "personal") + " study timer.", true, true);
  }

  /* ---------- enter / leave ---------- */
  function enterRoom() {
    show("stRoom");
    window.__wzInStudyRoom = true;
    $("stCodeShow").textContent = isGlobal ? "Global room " + globalNo : (mode === "duo" ? "1-to-1 study" : "Room " + roomCode);
    $("stInfo").classList.toggle("duo", mode === "duo");
    $("stCopyCode").hidden = mode === "duo"; $("stCopyLink").hidden = mode === "duo";
    $("stInviteBtn").hidden = !(mode === "group" && account && window.WzStudy);
    if (isGlobal) {              // Global room: camera only. No chat, and the timer is always just yours.
      $("stChatBtn").hidden = true; $("stSideChat").hidden = true; $("stChat").hidden = true;
      tmode = "individual"; $("stTmode").hidden = true; $("stTmode").style.display = "none"; $("stTimerW").querySelector(".st-w-title").textContent = "Focus timer (just you)";
      $("stPeopleBtn").hidden = false; $("stSideInfo").hidden = false;
      client.from("follows").select("followee_id,status").eq("follower_id", me.id).then(function (r) {
        (r && r.data || []).forEach(function (x) { following[x.followee_id] = x.status || "accepted"; });
        if (!$("stPeople").hidden) { gPaintPeople(); }
      }, function () {});
      rotateTimer = setInterval(gRotate, ROTATE_MS);
    }
    if (isGlobal) { gIcons(); }
    initVibes();                 // ambience, music and widgets: everyone sets their own, in 1-to-1 and group rooms
    sideSetup();

    myTile = makeTile("me", me.name + " (you)", true);
    paintMine(); paintTiles();

    ch = client.channel("wz-study-" + roomCode, { config: { broadcast: { self: false }, presence: { key: peerId } } });
    ch.on("presence", { event: "sync" }, onSync);
    ch.on("presence", { event: "join" }, function (e) {
      if (e && e.key !== peerId && timerShared && timerEnd > Date.now()) {                // tell the newcomer about the running timer
        ch.send({ type: "broadcast", event: "timer", payload: { left: timerEnd - Date.now(), by: "" } });
      }
    });
    ch.on("broadcast", { event: "sig" }, onSig);
    ch.on("broadcast", { event: "chat" }, function (m) {
      var p = m && m.payload; if (!p || typeof p.text !== "string") { return; }
      addMsg(String(p.name || "Homie").slice(0, 24), p.text.slice(0, 500), false, false);
    });
    ch.on("broadcast", { event: "timer" }, function (m) {
      var p = m && m.payload; if (!p || typeof p.left !== "number") { return; }
      if (tmode !== "group") { return; }                                   // you chose "Just me": ignore the room's timer
      if (p.left <= 0 && !timerShared) { return; }                         // a stop must not kill your personal timer
      var wasOff = !timerEnd;
      timerShared = true;
      setTimer(p.left);
      if (p.by && wasOff && p.left > 0) { addMsg("", p.by + " started a " + Math.round(p.left / 60000) + " minute study timer.", false, true); }
      if (p.left <= 0 && !wasOff) { addMsg("", "The timer was stopped.", false, true); }
    });
    ch.subscribe(function (status) {
      if (status === "SUBSCRIBED") { joinedAt = Date.now(); checkUntil = joinedAt + 2500; publish(); }
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") { toast("Could not connect. Check your internet and try again."); }
    });
  }

  function leave(message) {
    if (left) { return; } left = true;
    window.__wzInStudyRoom = false;
    clearInterval(timerTick); clearInterval(rotateTimer);
    stopSounds();
    Object.keys(peers).forEach(dropPeer); gCloseViewers();
    stopCamera();
    try { if (ch) { ch.untrack(); client.removeChannel(ch); } } catch (e) { /* ignore */ }
    if (message) { try { sessionStorage.setItem("wz-study-msg", message); } catch (e) { /* ignore */ } }
    location.href = account ? "search-homies.html" : "study.html";
  }

  /* ---------- the buttons ---------- */
  function wireRoom() {
    $("stCam").addEventListener("click", function () {
      if (localStream) {
        stopCamera();
      } else {
        startCamera().then(function (s) { if (!s) { toast("No camera access. Allow the camera in your browser settings."); } afterCam(); });
        return;
      }
      afterCam();
    });
    function afterCam() {
      var t = localTrack();
      if (isGlobal && !t) { gCloseViewers(); }                 // camera off: nobody can be watching me any more
      Object.keys(peers).forEach(function (id) {
        var p = peers[id]; if (!p.pc) { return; }
        videoSenders(p.pc).forEach(function (x) { x.sender.replaceTrack(t).catch(function () {}); });
      });
      paintMine(); publish();
    }
    $("stChatBtn").addEventListener("click", function () { setChat(!chatOpen); });
    $("stPeopleBtn").addEventListener("click", function () { gOpenPeople($("stPeople").hidden); });
    $("stPeopleClose").addEventListener("click", function () { gOpenPeople(false); });
    $("stPeople").addEventListener("click", function (e) { if (e.target === $("stPeople")) { gOpenPeople(false); } });
    $("stReportClose").addEventListener("click", function () { $("stReport").hidden = true; });
    $("stReport").addEventListener("click", function (e) { if (e.target === $("stReport")) { $("stReport").hidden = true; } });
    Array.prototype.forEach.call($("stReport").querySelectorAll("[data-reason]"), function (b) { b.addEventListener("click", function () { gSendReport(b.getAttribute("data-reason")); }); });
    $("stChatClose").addEventListener("click", function () { setChat(false); });
    $("stLeave").addEventListener("click", function () { leave(); });
    if (document.documentElement.requestFullscreen) {
      $("stFull").hidden = false;
      $("stFull").addEventListener("click", function () {
        if (document.fullscreenElement) { document.exitFullscreen(); } else { document.documentElement.requestFullscreen().catch(function () { toast("Full screen is not available here."); }); }
      });
      document.addEventListener("fullscreenchange", function () { $("stFullLbl").textContent = document.fullscreenElement ? "Exit full screen" : "Full screen"; });
    }
    $("stCopyCode").addEventListener("click", function () { copy(roomCode, "Room code copied"); });
    $("stCopyLink").addEventListener("click", function () { copy(linkFor(roomCode), "Link copied. Send it to anyone, they do not need an account."); });
    $("stSend").addEventListener("submit", function (e) {
      e.preventDefault();
      var t = $("stText").value.replace(/\s+/g, " ").trim().slice(0, 500);
      if (!t || Date.now() - lastSend < 400) { return; }
      lastSend = Date.now();
      ch.send({ type: "broadcast", event: "chat", payload: { name: me.name, text: t } });
      addMsg(me.name, t, true, false);
      $("stText").value = "";
    });
    try { if (localStorage.getItem("whimzyy-study-tmode") === "individual") { tmode = "individual"; } } catch (e) { /* ignore */ }
    function paintTmode() { Array.prototype.forEach.call($("stTmode").querySelectorAll(".st-tm"), function (b) { b.classList.toggle("on", b.getAttribute("data-tm") === tmode); }); }
    paintTmode();
    $("stTmode").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest(".st-tm") : null; if (!b) { return; }
      tmode = b.getAttribute("data-tm"); paintTmode();
      try { localStorage.setItem("whimzyy-study-tmode", tmode); } catch (x) { /* ignore */ }
      toast(tmode === "group" ? "Group timer: you start and see timers with everyone." : "Just me: your timer is private to you.");
    });
    $("stTimerBtns").addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) { return; }
      if (b.id === "stTimerStop") { var wasShared = timerShared; setTimer(0); timerShared = false; if (wasShared) { ch.send({ type: "broadcast", event: "timer", payload: { left: 0, by: "" } }); } addMsg("", "You stopped the timer.", true, true); return; }
      var min = Number(b.getAttribute("data-min")); if (min) { startTimer(min); }
    });
    window.addEventListener("pagehide", function () { if (!left) { try { if (ch) { ch.untrack(); } } catch (e) { /* ignore */ } stopCamera(); } });

    /* invite homies (group rooms, logged-in people) */
    $("stInviteBtn").addEventListener("click", openInvite);
    $("stInviteClose").addEventListener("click", function () { $("stInvite").hidden = true; });
    $("stInvite").addEventListener("click", function (e) { if (e.target === $("stInvite")) { $("stInvite").hidden = true; } });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") { $("stInvite").hidden = true; $("stHomies").hidden = true; $("stPeople").hidden = true; $("stReport").hidden = true; setChat(false); } });
  }

  function openInvite() {
    var box = $("stInviteList"); box.textContent = ""; $("stInvite").hidden = false;
    box.appendChild(el("li", "st-empty", "Loading…"));
    client.from("follows").select("followee_id").eq("follower_id", me.id).eq("status", "accepted").then(function (r) {
      var ids = ((r && r.data) || []).map(function (x) { return x.followee_id; });
      if (!ids.length) { box.textContent = ""; box.appendChild(el("li", "st-empty", "You are not following anyone yet. Find homies in Search Homies first.")); return null; }
      return client.from("public_profiles").select("user_id,username,display_name").in("user_id", ids);
    }).then(function (r) {
      if (!r) { return; }
      var rows = r.data || []; box.textContent = "";
      if (!rows.length) { box.appendChild(el("li", "st-empty", "No homies found.")); return; }
      rows.forEach(function (p) {
        var li = el("li", "st-person");
        var who = el("div", "st-who"); who.appendChild(el("b", "", p.display_name || p.username)); who.appendChild(el("span", "", "@" + p.username));
        var b = el("button", "st-btn small", "Invite"); b.type = "button";
        b.addEventListener("click", function () { window.WzStudy.invite(p, { code: roomCode, mode: "group" }); b.textContent = "Invited"; b.disabled = true; setTimeout(function () { b.textContent = "Invite"; b.disabled = false; }, 30000); });
        li.appendChild(who); li.appendChild(b); box.appendChild(li);
      });
    }, function () { box.textContent = ""; box.appendChild(el("li", "st-empty", "Could not load your homies.")); });
  }


  /* ---------- Vibes (1-to-1 and group rooms): ambience, music and widgets, just like Work Space ---------- */
  var sounds = [];
  function makeSound(list, group, optsBox, volEl, noteEl) {
    var audio = new Audio(); audio.loop = true;
    function apply() { audio.volume = (Number(volEl.value) / 100) * (loadVolumes().master / 100); }
    volEl.value = loadVolumes()[group]; apply();
    volEl.addEventListener("input", function () { apply(); saveVolume(group, Number(volEl.value)); });
    [{ name: "None", src: "" }].concat(list).forEach(function (c, i) {
      var label = el("label", "st-opt"), r = el("input"); r.type = "radio"; r.name = "st-" + group; r.checked = (i === 0);
      r.addEventListener("change", function () {
        noteEl.textContent = "";
        if (!c.src) { audio.pause(); audio.removeAttribute("src"); audio.load(); return; }
        audio.src = c.src;
        var pr = audio.play();
        if (pr && pr.catch) { pr.catch(function (e) { if (e.name !== "AbortError") { noteEl.textContent = "Couldn't play this one."; } }); }
      });
      label.appendChild(r); label.appendChild(el("span", "", c.name)); optsBox.appendChild(label);
    });
    sounds.push(audio);
  }
  function stopSounds() { sounds.forEach(function (a) { try { a.pause(); a.removeAttribute("src"); a.load(); } catch (e) { /* ignore */ } }); }

  var WID_KEY = "whimzyy-study-widgets", widOn = { timer: true, clock: false, message: false, todo: false };
  function startOfToday() { var d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }
  function wzHabitTick(task, on) {
    /* a to-do that came from a Non-negotiable habit also ticks (or unticks) that habit for today */
    try {
      if (!task || !task.habit) { return; }
      var hd = JSON.parse(localStorage.getItem("whimzyy-habits")); if (!hd || !Array.isArray(hd.list)) { return; }
      if (!hd.list.some(function (h) { return h && h.id === task.habit; })) { return; }
      var t = new Date(), dk = t.getFullYear() + "-" + ("0" + (t.getMonth() + 1)).slice(-2) + "-" + ("0" + t.getDate()).slice(-2);
      var log = hd.log || {}, a = log[dk] || [], i = a.indexOf(task.habit);
      if (on && i < 0) { a.push(task.habit); }
      if (!on && i > -1) { a.splice(i, 1); }
      if (a.length) { log[dk] = a; } else { delete log[dk]; }
      localStorage.setItem("whimzyy-habits", JSON.stringify({ v: 1, list: hd.list, log: log }));
    } catch (e) { /* storage blocked */ }
  }
  function readTasks() { try { return JSON.parse(localStorage.getItem("whimzyy-tasks")) || []; } catch (e) { return []; } }
  function writeTasks(t) { try { localStorage.setItem("whimzyy-tasks", JSON.stringify(t)); } catch (e) { /* ignore */ } }

  function paintWidgets() {
    var box = $("stWidgets");
    Array.prototype.slice.call(box.children).forEach(function (n) { if (n.id !== "stTimerW") { n.remove(); } });
    var tw = $("stTimerW"); tw.hidden = !widOn.timer; moveButton(tw);
    var any = widOn.timer || widOn.clock || widOn.message || widOn.todo; box.hidden = !any;
    if (widOn.clock) {
      var c = el("div", "st-w"), t = el("p", "st-w-time"), d = el("p", "st-w-date");
      function tick() { var n = new Date(); t.textContent = n.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); d.textContent = n.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" }); }
      tick(); c.dataset.wkey = "clock"; c.appendChild(t); c.appendChild(d); box.appendChild(c);
    }
    if (widOn.message) {
      var m = el("div", "st-w"), saved = ""; try { saved = localStorage.getItem("whimzyy-message") || ""; } catch (e) { /* ignore */ }
      var ta = el("textarea", "st-w-msg"); ta.rows = 2; ta.maxLength = 140; ta.value = saved; ta.placeholder = "Write something that keeps you motivated…"; ta.setAttribute("aria-label", "Your personal message");
      ta.addEventListener("change", function () { try { localStorage.setItem("whimzyy-message", ta.value.trim()); } catch (e) { /* ignore */ } });
      m.dataset.wkey = "message"; m.appendChild(ta); box.appendChild(m);
    }
    if (widOn.todo) {
      var w = el("div", "st-w"), ul = el("ul", "st-w-list"), f = el("form", "st-w-form"), inp = el("input", "st-w-in");
      inp.maxLength = 80; inp.placeholder = "Add a task…"; inp.setAttribute("aria-label", "New task");
      var go = el("button", "st-chip", "Add"); go.type = "submit"; f.appendChild(inp); f.appendChild(go);
      function draw() {
        ul.textContent = "";
        readTasks().forEach(function (task, i) {
          if (task && task.done && (!task.doneAt || task.doneAt < startOfToday())) { return; }   // yesterday's finished tasks stay hidden, like on My Day
          var li = el("li"), lab = el("label"), cb = el("input"); cb.type = "checkbox"; cb.checked = !!task.done;
          cb.addEventListener("change", function () { var all = readTasks(); if (all[i]) { all[i].done = cb.checked; all[i].doneAt = cb.checked ? Date.now() : null; wzHabitTick(all[i], cb.checked); writeTasks(all); draw(); } });
          lab.appendChild(cb); lab.appendChild(el("span", task.done ? "done" : "", String(task.text || ""))); li.appendChild(lab); ul.appendChild(li);
        });
        if (!ul.children.length) { ul.appendChild(el("li", "st-w-empty", "No tasks yet.")); }
      }
      f.addEventListener("submit", function (e) { e.preventDefault(); var v = inp.value.trim(); if (!v) { return; } var all = readTasks(); all.push({ text: v, done: false }); writeTasks(all); inp.value = ""; draw(); });
      draw(); w.dataset.wkey = "todo"; w.appendChild(el("p", "st-w-title", "To-do")); w.appendChild(ul); w.appendChild(f); box.appendChild(w);
    }
    Array.prototype.slice.call(box.querySelectorAll(".st-w")).forEach(moveButton);
    placeWidgets();
  }
  function initVibes() {
    if (typeof ambienceList === "undefined" || typeof loadVolumes === "undefined") { paintWidgets(); return; }       // media.js did not load: no vibes, but the timer still shows
    $("stVibesBtn").hidden = false;
    if (isGlobal) { $("stBgH").style.display = "none"; $("stBgRow").style.display = "none"; $("stColorSec").hidden = false; gWheelSetup(); }
    else {
      $("stBgPrev").addEventListener("click", function () { stepScene(-1); });
      $("stBgNext").addEventListener("click", function () { stepScene(1); });
      paintScene();
    }
    makeSound(ambienceList, "ambience", $("stAmbOpts"), $("stAmbVol"), $("stAmbNote"));
    makeSound(musicList, "music", $("stMusOpts"), $("stMusVol"), $("stMusNote"));
    try { widOn = Object.assign(widOn, JSON.parse(localStorage.getItem(WID_KEY)) || {}); } catch (e) { /* ignore */ }
    [["timer", "Focus timer"], ["clock", "Date and time"], ["message", "Personal message"], ["todo", "To-do list"]].forEach(function (x) {
      var label = el("label", "st-opt"), cb = el("input"); cb.type = "checkbox"; cb.checked = !!widOn[x[0]];
      cb.addEventListener("change", function () { widOn[x[0]] = cb.checked; try { localStorage.setItem(WID_KEY, JSON.stringify(widOn)); } catch (e) { /* ignore */ } paintWidgets(); });
      label.appendChild(cb); label.appendChild(el("span", "", x[1])); $("stWidOpts").appendChild(label);
    });
    paintWidgets();
    $("stVibesBtn").addEventListener("click", function () { $("stVibes").hidden = false; });
    $("stVibesClose").addEventListener("click", function () { $("stVibes").hidden = true; });
    $("stVibes").addEventListener("click", function (e) { if (e.target === $("stVibes")) { $("stVibes").hidden = true; } });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") { $("stVibes").hidden = true; } });
  }

  /* ---------- the scene: full-screen background video like Work Space (same video you chose there) ---------- */
  var sceneIndex = 0;
  function dataSaver() { return !!(navigator.connection && navigator.connection.saveData) || window.matchMedia("(prefers-reduced-motion: reduce)").matches; }
  function paintScene() {
    var bg = $("stBg");
    if (isGlobal) { bg.hidden = true; return; }                  // Global room: your own colour instead of a background video
    if (typeof videos === "undefined" || !videos.length || dataSaver()) { bg.hidden = true; return; }
    var v = videos[sceneIndex];
    if (bg.getAttribute("data-i") !== String(sceneIndex)) { bg.setAttribute("data-i", String(sceneIndex)); bg.src = v.src; }
    bg.hidden = false;
    var p = bg.play(); if (p && p.catch) { p.catch(function () { /* some phones wait for a tap */ }); }
    if ($("stBgName")) { $("stBgName").textContent = v.title; }
  }
  /* backgrounds are unlocked in the star shop, exactly like Work Space: locked ones are skipped */
  var BG_COST = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];             // every background is free now
  function bgOwned(i) {
    if (!BG_COST[i]) { return true; }                       // free (or not in the shop list)
    try { var st = JSON.parse(localStorage.getItem("whimzyy-rewards") || "null"); return !!(st && st.owned && st.owned["bg:" + i]); } catch (e) { return false; }
  }
  function scene(on) {
    document.body.classList.toggle("st-immersive", !!on);
    if (isGlobal) { $("stShade").hidden = true; $("stBg").hidden = true; try { $("stBg").pause(); } catch (e) { /* ignore */ } return; }
    $("stShade").hidden = !on;
    if (!on) { $("stBg").hidden = true; $("stBg").pause(); return; }
    if (typeof videos !== "undefined" && videos.length) {
      var saved = 0; try { saved = Number(localStorage.getItem("whimzyy-video")) || 0; } catch (e) { /* ignore */ }
      sceneIndex = ((saved % videos.length) + videos.length) % videos.length;
      if (!bgOwned(sceneIndex)) { sceneIndex = 0; }
    }
    paintScene();
  }
  function stepScene(d) {
    if (typeof videos === "undefined" || !videos.length) { return; }
    for (var i = 1; i <= videos.length; i++) {
      var n = (((sceneIndex + d * i) % videos.length) + videos.length) % videos.length;
      if (bgOwned(n)) {
        sceneIndex = n;
        try { localStorage.setItem("whimzyy-video", String(sceneIndex)); } catch (e) { /* ignore */ }
        paintScene(); return;
      }
    }
  }
  document.addEventListener("visibilitychange", function () {
    var bg = $("stBg"); if (!bg || bg.hidden) { return; }
    if (document.hidden) { bg.pause(); } else { var p = bg.play(); if (p && p.catch) { p.catch(function () {}); } }
  });

  /* ---------- phones: hold it sideways ---------- */
  function isPhone() {
    return window.matchMedia("(hover: none) and (pointer: coarse)").matches && Math.min(screen.width, screen.height) < 600;
  }
  function needLandscape(on) {
    document.body.classList.toggle("st-need-land", !!on && isPhone());
    if (on && isPhone() && screen.orientation && screen.orientation.lock) { screen.orientation.lock("landscape").catch(function () { /* only works in some browsers: the rotate message covers the rest */ }); }
  }

  /* ---------- start ---------- */
  whenAuth(function (a) {
    auth = a; client = a && a.client;
    var u = a && a.user;
    account = !!u && !u.is_anonymous;
    if (!account) {
      // Study Together needs a login (the login window opens by itself). Once they log in, start again.
      window.addEventListener("whimzyy-auth", function () {
        var nu = window.WhimzyyAuth && window.WhimzyyAuth.user;
        if (nu && !nu.is_anonymous) { location.reload(); }
      });
      return;
    }
    me.id = u ? u.id : guestId();
    me.name = u ? (window.WzStudy ? window.WzStudy.nameOf(u) : "Homie") : "";
    $("stBack").setAttribute("href", account ? "search-homies.html" : "study.html");
    if (!account) { $("stBack").hidden = true; }        // people with only a link have nowhere to go "back" to

    if (!client) {
      show("stLobby"); $("stLobbyMsg").textContent = "Study rooms need the cloud connection. Check js/supabase-config.js.";
      return;
    }
    if (isGlobal && !($("stPeople") && $("stPeopleBtn") && $("stReport") && $("stSideInfo"))) {     // study.html is older than study-room.js: say so instead of showing an empty page
      show("stLobby"); $("stLobbyMsg").textContent = "The Global study room needs the newest html/study.html. Copy it into your html folder (next to js/study-room.js), then refresh this page.";
      return;
    }
    gApplyColor();                                  // Global room: your own colour from the very first screen
    try { wireRoom(); } catch (err) {
      console.error(err); show("stLobby"); $("stLobbyMsg").textContent = "Something is out of date in the study page files. Copy the newest html/study.html, js/study-room.js and css/study.css, then refresh. (" + (err && err.message) + ")";
      return;
    }
    var m = ""; try { m = sessionStorage.getItem("wz-study-msg") || ""; sessionStorage.removeItem("wz-study-msg"); } catch (e) { /* ignore */ }
    if (!roomCode) { lobby(); if (m) { $("stLobbyMsg").textContent = m; } else if (!window.RTCPeerConnection) { $("stLobbyMsg").textContent = "This browser cannot do video calls. Try Chrome, Edge, Safari or Firefox."; } return; }
    if (!window.RTCPeerConnection) { lobby(); $("stLobbyMsg").textContent = "This browser cannot do video calls. Try Chrome, Edge, Safari or Firefox."; return; }
    joinScreen();
  });
})();
