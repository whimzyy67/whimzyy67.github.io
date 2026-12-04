const feedbackForm = document.getElementById("feedbackForm");
const feedbackText = document.getElementById("feedbackText");
const feedbackNote = document.getElementById("feedbackNote");


const feedbackEmail = "whimzyy67@gmail.com";

feedbackForm.addEventListener("submit", function (event) {
  event.preventDefault();

  const message = feedbackText.value.trim();
  if (message === "") {
    feedbackNote.textContent = "Write a few words first.";
    return;
  }

  const subject = encodeURIComponent("Whimzyy feedback");
  const body = encodeURIComponent(message);

  window.location.href =
    "mailto:" + feedbackEmail + "?subject=" + subject + "&body=" + body;

  feedbackNote.textContent = "Opening your email app. Press send there to finish.";
});

/* View more buttons on About Us: each opens its full text in a popup you can scroll */
(function () {
  function wire(btnId, moreId, heading, wide) {
    var btn = document.getElementById(btnId);
    var more = document.getElementById(moreId);
    if (!btn || !more) { return; }

    btn.addEventListener("click", function () {
      var pop = document.createElement("div");
      pop.className = "story-pop";
      var card = document.createElement("div");
      card.className = "story-pop-card" + (wide ? " wide howto-pop" : "");
      card.setAttribute("role", "dialog");
      card.setAttribute("aria-label", heading);

      var close = document.createElement("button");
      close.type = "button"; close.className = "story-pop-close"; close.textContent = "\u00d7"; close.setAttribute("aria-label", "Close");
      var title = document.createElement("h2");
      title.textContent = heading;
      card.appendChild(close); card.appendChild(title);
      card.appendChild(more.cloneNode(true)).hidden = false;
      pop.appendChild(card);
      document.body.appendChild(pop);
      document.body.style.overflow = "hidden";
      close.focus();

      function shut() {
        document.removeEventListener("keydown", onKey);
        document.body.style.overflow = "";
        pop.remove();
        btn.focus();
      }
      function onKey(e) { if (e.key === "Escape") { shut(); } }
      close.addEventListener("click", shut);
      pop.addEventListener("click", function (e) { if (e.target === pop) { shut(); } });
      document.addEventListener("keydown", onKey);
    });
  }

  wire("storyBtn", "storyMore", "How Whimzyy came alive", false);
  wire("howtoBtn", "howtoMore", "How to use Whimzyy", true);
})();


/* Desktop: scale the text in the left cards to the biggest size that still fits the screen, so no gap is left between them */
(function () {
  var grid = document.querySelector(".about-grid");
  if (!grid) { return; }
  var desktop = window.matchMedia("(min-width: 901px) and (not ((hover: none) and (pointer: coarse) and (max-width: 1100px)))");
  var timer = null;

  function fits() {
    var doc = document.documentElement;
    return doc.scrollHeight <= window.innerHeight + 1;
  }

  function fit() {
    if (!desktop.matches) { grid.style.removeProperty("--lk"); return; }
    var lo = 0.55, hi = window.innerHeight >= 1000 ? 1.15 : 2.4, best = 0.55;   // big full-screen windows: keep the text modest, the cards get padding instead
    grid.style.setProperty("--lk", String(lo));
    if (!fits()) { return; }                       // window too short: keep the smallest size, the page scrolls a little
    for (var i = 0; i < 9; i++) {
      var mid = (lo + hi) / 2;
      grid.style.setProperty("--lk", mid.toFixed(3));
      if (fits()) { best = mid; lo = mid; } else { hi = mid; }
    }
    grid.style.setProperty("--lk", best.toFixed(3));
  }

  function later() { clearTimeout(timer); timer = setTimeout(fit, 120); }

  window.addEventListener("resize", later);
  window.addEventListener("load", fit);
  if (document.fonts && document.fonts.ready) { document.fonts.ready.then(fit); }
  fit();
})();
