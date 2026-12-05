/* Entry page: when "Click here to enter" is pressed, the site's icons spiral around ALL the content
   (logo, tagline, the three words and the enter link), in front and then behind it, and then
   the Home page opens. Skipped for people who prefer reduced motion. */
(function () {
  var link = document.querySelector(".enter-link");
  var logo = document.querySelector(".logo");
  if (!link || !logo) { return; }

  // every icon of the site (top bar, sidebar and account), each used once. The Whimzyy logo is not one of them.
  var ICONS = [
    "stickers/nav-home.png", "stickers/nav-work.png", "stickers/nav-about.png", "stickers/accounts.png",
    "stickers/side-myday.png", "stickers/side-focus.png", "stickers/side-detox.png", "stickers/side-wellness.png",
    "stickers/side-growth.png", "stickers/side-search.png", "stickers/side-vibe.png"
  ];
  var DURATION = 3400;                           // ms for the whole spiral
  var TURNS = 3;                                 // times it circles the logo
  var AXIS = "vertical";                         // "vertical" = the stars climb from bottom to top; "horizontal" = they travel left to right
  var busy = false;

  var css = document.createElement("style");
  css.textContent =
    ".enter-star{position:fixed;left:0;top:0;width:58px;height:58px;margin:-29px 0 0 -29px;pointer-events:none;will-change:transform,opacity;filter:drop-shadow(0 0 10px rgba(242,184,61,.75))}" +
    ".enter-trail{position:fixed;left:0;top:0;width:34px;height:34px;margin:-17px 0 0 -17px;pointer-events:none;will-change:transform,opacity}" +
    ".enter-fade{position:fixed;inset:0;background:#1a0408;opacity:0;pointer-events:none;z-index:100;transition:opacity .35s ease}" +
    ".enter-leaving .enter-link{pointer-events:none}";
  document.head.appendChild(css);

  function reduced() {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  link.addEventListener("click", function (e) {
    if (busy || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) { return; }
    if (reduced()) { return; }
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
    var horizontal = AXIS === "horizontal";
    // the loops are wide enough to go right round the content, but never off the screen
    var ry = Math.max(box.height * 0.62, 90);              // how high and low the stars swing (horizontal spiral)
    ry = Math.max(Math.min(ry, cy - 36, vh - cy - 36), 40);
    var rx = Math.max(box.width / 2 + 70, 120);            // how far left and right they swing (vertical spiral)
    rx = Math.max(Math.min(rx, cx - 36, vw - cx - 36), 60);
    var left = box.left - 60, right = box.right + 60;       // start and end of the horizontal spiral
    var topEdge = box.top - 50, bottomEdge = box.bottom + 50;  // start and end of the vertical spiral
    topEdge = Math.max(topEdge, 30); bottomEdge = Math.min(bottomEdge, vh - 30);

    var fade = document.createElement("div");
    fade.className = "enter-fade";
    document.body.appendChild(fade);

    // all the icons share the spiral: each one starts a little later and a little further round the content
    var COUNT = ICONS.length;
    var MAXLAG = 0.4;                                      // the last icon starts 40% of the way in
    var stars = [];
    for (var i = 0; i < COUNT; i++) {
      var size = 44 + (i % 3) * 6;
      var img = document.createElement("img");
      img.className = "enter-star";
      img.src = ICONS[i];
      img.alt = "";
      img.style.width = img.style.height = size + "px";
      img.style.margin = "-" + (size / 2) + "px 0 0 -" + (size / 2) + "px";
      document.body.appendChild(img);
      stars.push({ el: img, src: ICONS[i], phase: (i / COUNT) * Math.PI * 2, lag: (i / (COUNT - 1)) * MAXLAG, swing: 0.8 + (i % 3) * 0.18, lastTrail: 0 });
    }

    var start = null;

    function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

    function place(st, now, t) {
      var local = Math.min(Math.max((t - st.lag) / (1 - MAXLAG), 0), 1);
      var p = ease(local);
      var angle = Math.PI / 2 + st.phase + p * TURNS * Math.PI * 2;
      var depth = Math.sin(angle);
      var x, y;
      if (horizontal) { x = left + (right - left) * p; y = cy + Math.cos(angle) * ry * st.swing; }
      else { x = cx + Math.cos(angle) * rx * st.swing; y = bottomEdge + (topEdge - bottomEdge) * p; }
      var scale = 1 + depth * 0.3;
      st.el.style.zIndex = depth >= 0 ? "20" : "5";
      st.el.style.opacity = local <= 0 ? "0" : String(depth >= 0 ? 1 : 0.65);
      st.el.style.transform = "translate(" + x + "px," + y + "px) scale(" + scale + ") rotate(" + (p * 720) + "deg)";
      if (local > 0 && local < 1 && now - st.lastTrail > 90) {
        st.lastTrail = now;
        var dot = document.createElement("img");
        dot.className = "enter-trail";
        dot.src = st.src;
        dot.alt = "";
        dot.style.zIndex = st.el.style.zIndex;
        dot.style.transform = "translate(" + x + "px," + y + "px) scale(" + (scale * 0.6) + ")";
        document.body.appendChild(dot);
        dot.animate([{ opacity: 0.4 }, { opacity: 0 }], { duration: 480, easing: "ease-out" }).onfinish = function () { dot.remove(); };
      }
    }

    function frame(now) {
      if (start === null) { start = now; }
      var t = Math.min((now - start) / DURATION, 1);
      stars.forEach(function (st) { place(st, now, t); });
      if (t < 1) {
        requestAnimationFrame(frame);
      } else {
        // a last pop for every star, then the page fades out and Home opens
        stars.forEach(function (st, i) {
          st.el.animate(
            [{ transform: st.el.style.transform, opacity: 1 },
             { transform: (horizontal ? "translate(" + (right + 10) + "px," + (cy + (i - COUNT / 2) * 22) + "px)" : "translate(" + (cx + (i - COUNT / 2) * 22) + "px," + (topEdge - 10) + "px)") + " scale(2.2) rotate(900deg)", opacity: 0 }],
            { duration: 380, easing: "ease-out", fill: "forwards" }
          );
        });
        fade.style.opacity = "1";
        setTimeout(function () { window.location.href = dest; }, 380);
      }
    }
    requestAnimationFrame(frame);

    // safety net: never leave the visitor stuck on this page
    setTimeout(function () { window.location.href = dest; }, DURATION + 1500);
  });
})();
