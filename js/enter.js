/* Entry page: when "Click here to enter" is pressed, the Home star spirals
   sideways around the Whimzyy logo, left to right (in front, then behind, then
   in front again) and then the Home page opens. Skipped for people who prefer reduced motion. */
(function () {
  var link = document.querySelector(".enter-link");
  var logo = document.querySelector(".logo");
  if (!link || !logo) { return; }

  var STAR_SRC = "stickers/nav-home.png";       // the same star used for Home
  var DURATION = 2300;                           // ms for the whole spiral
  var TURNS = 3;                                 // times it circles the logo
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
    var box = logo.getBoundingClientRect();
    var cx = box.left + box.width / 2;
    var cy = box.top + box.height / 2;
    var ry = Math.max(box.height * 0.7, 70);               // how high and low the star swings
    var left = box.left - 40;                              // starts just left of the logo
    var right = box.right + 40;                            // ends just right of it

    logo.style.position = "relative";
    logo.style.zIndex = "10";

    var fade = document.createElement("div");
    fade.className = "enter-fade";
    document.body.appendChild(fade);

    // several stars share the spiral: each one starts a little later and a little further round the logo
    var COUNT = 5;
    var stars = [];
    for (var i = 0; i < COUNT; i++) {
      var img = document.createElement("img");
      img.className = "enter-star";
      img.src = STAR_SRC;
      img.alt = "";
      img.style.width = img.style.height = (i === 0 ? 58 : 40 + (i % 3) * 6) + "px";
      img.style.margin = "-" + ((i === 0 ? 58 : 40 + (i % 3) * 6) / 2) + "px 0 0 -" + ((i === 0 ? 58 : 40 + (i % 3) * 6) / 2) + "px";
      document.body.appendChild(img);
      stars.push({ el: img, phase: (i / COUNT) * Math.PI * 2, lag: i * 0.07, swing: 0.8 + (i % 3) * 0.18, lastTrail: 0 });
    }

    var start = null;

    function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

    function place(st, now, t) {
      var local = Math.min(Math.max((t - st.lag) / (1 - st.lag * (COUNT - 1) / 1.5), 0), 1);
      var p = ease(local);
      var angle = Math.PI / 2 + st.phase + p * TURNS * Math.PI * 2;
      var depth = Math.sin(angle);
      var x = left + (right - left) * p;
      var y = cy + Math.cos(angle) * ry * st.swing;
      var scale = 1 + depth * 0.3;
      st.el.style.zIndex = depth >= 0 ? "20" : "5";
      st.el.style.opacity = local <= 0 ? "0" : String(depth >= 0 ? 1 : 0.65);
      st.el.style.transform = "translate(" + x + "px," + y + "px) scale(" + scale + ") rotate(" + (p * 720) + "deg)";
      if (local > 0 && local < 1 && now - st.lastTrail > 90) {
        st.lastTrail = now;
        var dot = document.createElement("img");
        dot.className = "enter-trail";
        dot.src = STAR_SRC;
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
             { transform: "translate(" + (right + 10) + "px," + (cy + (i - 2) * 22) + "px) scale(2.2) rotate(900deg)", opacity: 0 }],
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
