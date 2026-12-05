/* Entry page: when "Click here to enter" is pressed, the site's icons spiral around ALL the content
   (logo, tagline, the three words and the enter link), shoot straight up, come back and scatter to the
   left and right of the screen, shake, and then the Home page opens. Skipped for people who prefer reduced motion. */
(function () {
  var link = document.querySelector(".enter-link");
  var logo = document.querySelector(".logo");
  if (!link || !logo) { return; }

  // Only the icons of the top bar and the side bar (the Whimzyy logo is left out).
  var ICONS = [
    "stickers/nav-home.png", "stickers/nav-work.png", "stickers/nav-about.png", "stickers/accounts.png",
    "stickers/side-myday.png", "stickers/side-focus.png", "stickers/side-detox.png", "stickers/side-wellness.png",
    "stickers/side-growth.png", "stickers/side-search.png", "stickers/side-vibe.png", "stickers/side-dayverse.png",
    "stickers/side-productivity.png", "stickers/side-habits.png"
  ];
  var BIG = 88, MID = 58;                        // two sizes: large and medium (px), they alternate
  var ICON_SIZE = MID;
  var TURNS = 2.5;                               // times each icon circles the content
  var LAG = 150;                                  // ms between one icon starting and the next
  var SPIRAL_MS = 3400;                          // 1: the spiral round the content
  var UP_MS = 1000;                              // 2: shooting up off the top
  var BACK_MS = 1300;                            // 3: coming back and spreading left and right
  var SHAKE_MS = 1300;                           // 4: how long they stay on screen once settled
  var SHAKE_ONLY_MS = 650;                       // ...and only the first part of that is the shake (two wiggles), then they rest
  var busy = false;

  var css = document.createElement("style");
  css.textContent =
    ".enter-star{position:fixed;left:0;top:0;width:58px;height:58px;margin:-29px 0 0 -29px;pointer-events:none;will-change:transform,opacity;filter:drop-shadow(0 0 10px rgba(242,184,61,.75))}" +
    ".enter-trail{position:fixed;left:0;top:0;width:34px;height:34px;margin:-17px 0 0 -17px;pointer-events:none;will-change:transform,opacity}" +
    ".enter-fade{position:fixed;inset:0;background:#1a0408;opacity:0;pointer-events:none;z-index:100;transition:opacity .35s ease}" +
    ".enter-leaving .enter-link{pointer-events:none}";
  document.head.appendChild(css);

  // the animation is for desktop only: phones and tablets (small or touch screens) just open the page
  function desktopOnly() {
    if (!window.matchMedia) { return true; }
    return window.matchMedia("(min-width: 901px)").matches && !window.matchMedia("(hover: none) and (pointer: coarse)").matches;
  }

  function reduced() {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  link.addEventListener("click", function (e) {
    if (busy || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) { return; }
    if (reduced() || !desktopOnly()) { return; }
    e.preventDefault();
    busy = true;
    document.body.classList.add("enter-leaving");

    var dest = link.getAttribute("href");
    // the spiral goes around ALL the content (logo, tagline, the three words and the enter link), not only the logo
    var content = document.querySelector(".entry") || document.body;
    var l = Infinity, t = Infinity, r = -Infinity, bt = -Infinity;
    function grow(q) {
      if (!q || !q.width || !q.height) { return; }
      l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); bt = Math.max(bt, q.bottom);
    }
    Array.prototype.forEach.call(content.children, function (child) {
      // measure only the real text and pictures, so a full-width box does not stretch the spiral across the whole screen
      var walker = document.createTreeWalker(child, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, null);
      var node = child.nodeType === 1 && child.tagName === "IMG" ? child : walker.nextNode();
      while (node) {
        if (node.nodeType === 3) {
          if (node.nodeValue.trim()) { var rg = document.createRange(); rg.selectNodeContents(node); grow(rg.getBoundingClientRect()); }
        } else if (node.tagName === "IMG") {
          grow(node.getBoundingClientRect());
        }
        node = child === node ? walker.nextNode() : walker.nextNode();
      }
      if (window.getComputedStyle(child).position === "static") { child.style.position = "relative"; child.style.zIndex = "10"; }
    });
    if (!isFinite(l)) { var lb = logo.getBoundingClientRect(); l = lb.left; t = lb.top; r = lb.right; bt = lb.bottom; }
    var box = { left: l, right: r, top: t, bottom: bt, width: r - l, height: bt - t };
    var cx = box.left + box.width / 2;
    var cy = box.top + box.height / 2;
    var vw = window.innerWidth, vh = window.innerHeight;
    var rx = Math.max(box.width / 2 + 110, 170);            // how far left and right they swing round the content
    rx = Math.max(Math.min(rx, cx - 36, vw - cx - 36), 60);
    var topEdge = Math.max(box.top - 50, 30), bottomEdge = Math.min(box.bottom + 50, vh - 30);

    var fade = document.createElement("div");
    fade.className = "enter-fade";
    document.body.appendChild(fade);

    // THE STORY (each icon follows it, a little after the one before):
    //   1 spiral round the content, climbing   2 shoot straight up and off the top
    //   3 come back down and scatter to the LEFT and RIGHT of the screen   4 shake there, then the page opens
    var COUNT = ICONS.length;
    var stars = [];
    // the screen is split into a grid and every icon gets its own cell (with a little random shift),
    // so together they cover every part of the screen
    var cols = vw > vh ? 5 : 3, rowsN = Math.ceil(COUNT / cols);
    var cells = [];
    for (var cr = 0; cr < rowsN; cr++) { for (var cc = 0; cc < cols; cc++) { cells.push([cc, cr]); } }
    var order = [];   // fixed, mixed-up order so neighbours differ in size
    for (var oi = 0; oi < cells.length; oi++) { order.push((oi * 7 + 3) % cells.length); }
    for (var i = 0; i < COUNT; i++) {
      var size = i % 2 === 0 ? BIG : MID;
      var img = document.createElement("img");
      img.className = "enter-star";
      img.src = ICONS[i];
      img.alt = "";
      img.style.width = img.style.height = size + "px";
      img.style.margin = "-" + (size / 2) + "px 0 0 -" + (size / 2) + "px";
      document.body.appendChild(img);
      var cell = cells[order[i] % cells.length];
      var rnd = function (n) { return Math.sin((i + 1) * 12.9898 + n * 78.233) * 43758.5453 % 1; };   // fixed "random" so every visit looks alike
      var cw = vw / cols, ch = vh / rowsN;
      var tx = Math.min(Math.max((cell[0] + 0.5) * cw + rnd(1) * cw * 0.22, size / 2 + 8), vw - size / 2 - 8);
      var ty = Math.min(Math.max((cell[1] + 0.5) * ch + rnd(2) * ch * 0.22, size / 2 + 8), vh - size / 2 - 8);
      // never rest on top of the logo or the text: if the spot touches the content, slide it out sideways
      var padX = box.left - 30 - size / 2, padR = box.right + 30 + size / 2;
      var padT = box.top - 30 - size / 2, padB = box.bottom + 30 + size / 2;
      if (tx > padX && tx < padR && ty > padT && ty < padB) {
        var toLeft = tx < cx;
        var nx = toLeft ? padX : padR;
        if (nx > size / 2 + 8 && nx < vw - size / 2 - 8) { tx = nx; }
        else { ty = ty < cy ? Math.max(padT, size / 2 + 8) : Math.min(padB, vh - size / 2 - 8); }
      }
      stars.push({ el: img, src: ICONS[i], size: size, phase: (i / COUNT) * Math.PI * 2 - TURNS * Math.PI * 2 * (i * LAG) / SPIRAL_MS, delay: i * LAG, tx: tx, ty: ty, lastTrail: 0, shakeSeed: i * 1.7 });
    }

    // spread the resting spots out: no icon may sit on another icon, or on the logo / text
    var GAP = 16;
    for (var iter = 0; iter < 200; iter++) {
      var moved = false;
      for (var m = 0; m < stars.length; m++) {
        for (var n = m + 1; n < stars.length; n++) {
          var A = stars[m], B = stars[n];
          var dx = B.tx - A.tx, dy = B.ty - A.ty, d = Math.sqrt(dx * dx + dy * dy) || 0.01;
          var need = (A.size + B.size) / 2 + GAP;
          if (d < need) {
            var push = (need - d) / 2 + 0.5, ux = dx / d, uy = dy / d;
            A.tx -= ux * push; A.ty -= uy * push; B.tx += ux * push; B.ty += uy * push; moved = true;
          }
        }
      }
      stars.forEach(function (S) {
        var h = S.size / 2 + 22;                         // keep clear of the content box
        var cl = box.left - h, cr = box.right + h, ct = box.top - h, cb = box.bottom + h;
        if (S.tx > cl && S.tx < cr && S.ty > ct && S.ty < cb) {
          var dl = S.tx - cl, dr = cr - S.tx, dt = S.ty - ct, db = cb - S.ty, mn = Math.min(dl, dr, dt, db);
          if (mn === dl) { S.tx = cl; } else if (mn === dr) { S.tx = cr; } else if (mn === dt) { S.ty = ct; } else { S.ty = cb; }
          moved = true;
        }
        var nx = Math.min(Math.max(S.tx, S.size / 2 + 8), vw - S.size / 2 - 8);
        var ny = Math.min(Math.max(S.ty, S.size / 2 + 8), vh - S.size / 2 - 8);
        if (nx !== S.tx || ny !== S.ty) { S.tx = nx; S.ty = ny; moved = true; }
      });
      if (!moved) { break; }
    }

    var exitY = -BIG * 1.2;                          // just above the top of the screen
    var T_SPIRAL = SPIRAL_MS, T_UP = UP_MS, T_BACK = BACK_MS;
    var TOTAL = (COUNT - 1) * LAG + T_SPIRAL + T_UP + T_BACK + SHAKE_MS;
    var fading = false;
    var start = null;

    function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
    function easeIn(t) { return t * t; }
    function easeSine(t) { return Math.sin(t * Math.PI / 2); }
    function backOut(t) { var c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }   // lands with a little bounce

    function place(st, now, elapsed) {
      var e = elapsed - st.delay;
      var x, y, angle, depth = 1, rot = 0, scale = 1, op = 1, trail = false, grow = 1;
      if (e <= 0) {
        op = 0; x = cx; y = bottomEdge;
      } else if (e < T_SPIRAL) {
        // 1: circle the content while climbing through it
        var q = e / T_SPIRAL;
        angle = Math.PI / 2 + st.phase + q * TURNS * Math.PI * 2;   // steady turning; the phase keeps the icons evenly spread round the circle
        x = cx + Math.cos(angle) * rx;
        y = bottomEdge + (topEdge - bottomEdge) * q;
        depth = Math.sin(angle); scale = 1 + depth * 0.25; op = depth >= 0 ? 1 : 0.65; grow = 0.62;
        rot = q * 360; trail = true;
      } else if (e < T_SPIRAL + T_UP) {
        // 2: straight up and out of the top (the sideways swing closes in to the middle line)
        var u = (e - T_SPIRAL) / T_UP;
        var a0 = Math.PI / 2 + st.phase + TURNS * Math.PI * 2;
        x = cx + Math.cos(a0) * rx * (1 - easeOut(u));
        y = topEdge + (exitY - topEdge) * easeIn(u);
        depth = 1; scale = 1 + Math.sin(a0) * 0.25 * (1 - u); grow = 0.62 + 0.38 * u; rot = 360 + u * 360; trail = true;
      } else if (e < T_SPIRAL + T_UP + T_BACK) {
        // 3: back in from the top, flying out to its own spot on the left or right
        var b = (e - T_SPIRAL - T_UP) / T_BACK;
        var eb = backOut(b);
        x = cx + (st.tx - cx) * easeOut(b);
        y = exitY + (st.ty - exitY) * eb;
        rot = 720 + b * 360; trail = true;
      } else {
        // 4: settled at its spot, shaking
        // two wiggles (left-right-left-right), then perfectly still
        var k = e - T_SPIRAL - T_UP - T_BACK;
        var w = k < SHAKE_ONLY_MS ? Math.sin(k / SHAKE_ONLY_MS * Math.PI * 4) * (1 - k / SHAKE_ONLY_MS * 0.3) : 0;
        x = st.tx + w * 5; y = st.ty;
        rot = 1080 + w * 16;
      }
      st.el.style.zIndex = depth >= 0 ? "20" : "5";
      st.el.style.opacity = String(op);
      st.el.style.transform = "translate(" + x + "px," + y + "px) scale(" + (scale * grow) + ") rotate(" + rot + "deg)";
      if (trail && now - st.lastTrail > 150) {
        st.lastTrail = now;
        var dot = document.createElement("img");
        dot.className = "enter-trail";
        dot.src = st.src;
        dot.alt = "";
        dot.style.zIndex = st.el.style.zIndex;
        dot.style.transform = "translate(" + x + "px," + y + "px) scale(" + (scale * grow * 0.6) + ")";
        document.body.appendChild(dot);
        dot.animate([{ opacity: 0.4 }, { opacity: 0 }], { duration: 480, easing: "ease-out" }).onfinish = function () { dot.remove(); };
      }
    }

    function frame(now) {
      if (start === null) { start = now; }
      var elapsed = now - start;
      stars.forEach(function (st) { place(st, now, elapsed); });
      if (!fading && elapsed > TOTAL - 350) { fading = true; fade.style.opacity = "1"; }
      if (elapsed < TOTAL) {
        requestAnimationFrame(frame);
      } else {
        window.location.href = dest;
      }
    }
    requestAnimationFrame(frame);

    // safety net: never leave the visitor stuck on this page
    setTimeout(function () { window.location.href = dest; }, TOTAL + 2500);
  });
})();
