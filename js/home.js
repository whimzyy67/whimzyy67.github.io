/* ===== 1. Live clock ===== */

// find the two text elements in the time box
const clock = document.querySelector(".clock");
const dateText = document.querySelector(".today-date");

// write the current time and date into them
function updateClock() {
  const now = new Date();

  clock.textContent = now.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit"
  });

  dateText.textContent = now.toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long"
  });
}

// run it once now, then again every second
updateClock();
setInterval(updateClock, 1000);

/* ===== 2. Quote slider ===== */

// find everything the slider needs
const slider = document.querySelector(".slider");
const slides = document.querySelectorAll(".slide");
const dots = document.querySelectorAll(".dot");
const prevBtn = document.querySelector(".slider-arrow.prev");
const nextBtn = document.querySelector(".slider-arrow.next");

/* All quotes live in this pool. Every day 5 of them are picked
   (the same 5 for the whole day, a fresh 5 tomorrow) and put into
   the 5 slides. Add a new quote by adding a line to the pool. */
const QUOTE_POOL = [
  // the originals
  "Romanticize the grind, then actually do it.",
  "Delulu is the solulu, but only with a plan.",
  "The grind doesn\u2019t sleep, and neither do YOU. Allegedly.",
  "Main character energy, villain work ethic.",
  "Touch grass later. Touch greatness first.",
  // focus
  "Phone down. Main character mode on.",
  "Lock in now, scroll later.",
  "One task at a time. We\u2019re not multitasking, we\u2019re manifesting.",
  "Your attention is expensive. Spend it like it is.",
  "25 minutes of focus beats 3 hours of \u2018almost starting\u2019.",
  "Be so locked in that the notifications give up.",
  // hustle
  "Little steps still count as the glow-up.",
  "Discipline is just self-love with a schedule.",
  "Not behind. Just building in my own timeline.",
  "Do it tired. Do it scared. Do it anyway.",
  "Your future self is watching. Make them proud.",
  "Procrastination is a vibe, but progress is a lifestyle.",
  // heal
  "Rest is productive. Say it louder for the back.",
  "You don\u2019t have to earn a break.",
  "Soft heart, strong boundaries.",
  "Drink water. Touch grass. Then conquer.",
  "It\u2019s okay to restart. Even your phone does it.",
  "Healing isn\u2019t linear, and neither is the to-do list.",
  // gothic and cozy
  "Light a candle, close the tabs, begin.",
  "Dark mode on, distractions off.",
  "Be the calm in your own chaos.",
  "Romanticize your routine."
];

// small seeded random generator, so "today" always gives the same result
function seededRandom(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// one shuffled copy of the pool for each "round" (a round = every quote once)
function shuffledRound(round) {
  const rand = seededRandom(round * 7919 + 13);
  const list = QUOTE_POOL.slice();
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = list[i]; list[i] = list[j]; list[j] = tmp;
  }
  return list;
}

// today's 5 quotes: walk through the shuffled rounds 5 quotes per day,
// so quotes do not repeat until all of them have been shown
function quotesForToday(count) {
  const now = new Date();
  const dayNumber = Math.floor(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000
  );
  const picked = [];
  for (let n = 0; n < count; n++) {
    const index = dayNumber * count + n;
    const quote = shuffledRound(Math.floor(index / QUOTE_POOL.length))[index % QUOTE_POOL.length];
    if (picked.indexOf(quote) === -1) {
      picked.push(quote);
    } else {
      // a round boundary gave a repeat: use the next unused quote instead
      picked.push(QUOTE_POOL.find(function (q) { return picked.indexOf(q) === -1; }));
    }
  }
  return picked;
}

// write today's quotes into the slides
const todaysQuotes = quotesForToday(slides.length);
slides.forEach(function (slide, i) {
  slide.querySelector("p").textContent = todaysQuotes[i];
});

let current = 0;   // which quote is showing (0 is the first)
let timer;         // will hold the auto-change timer

// show one quote: give "active" to it, take it away from the rest
function showSlide(index) {
  current = (index + slides.length) % slides.length;

  slides.forEach(function (slide, i) {
    slide.classList.toggle("active", i === current);
  });

  dots.forEach(function (dot, i) {
    dot.classList.toggle("active", i === current);
  });
}

// move to the next quote every 6 seconds
function startTimer() {
  clearInterval(timer);
  timer = setInterval(function () {
    showSlide(current + 1);
  }, 6000);
}

// arrows
prevBtn.addEventListener("click", function () {
  showSlide(current - 1);
});

nextBtn.addEventListener("click", function () {
  showSlide(current + 1);
});

// dots: clicking dot number i shows quote number i
dots.forEach(function (dot, i) {
  dot.addEventListener("click", function () {
    showSlide(i);
  });
});

// pause while the mouse is over the slider
slider.addEventListener("mouseenter", function () {
  clearInterval(timer);
});
slider.addEventListener("mouseleave", startTimer);

// start
showSlide(0);
startTimer();

/* ===== 3. To-do list ===== */

setupTodo(
  document.getElementById("todoList"),
  document.getElementById("todoForm"),
  document.getElementById("todoInput")
);

/* ===== 4. How was your day (remembered for each day) ===== */

const dayForm = document.getElementById("dayForm");
const dayAnswer = document.getElementById("dayAnswer");
const saveNote = document.getElementById("saveNote");

// today's date as YYYY-MM-DD, used in the saved name
const todayKey = new Date().toLocaleDateString("en-CA");
const answerKey = "whimzyy-answer-" + todayKey;

// when the page opens, show today's saved answer (if there is one)
const savedAnswer = localStorage.getItem(answerKey);
if (savedAnswer) {
  dayAnswer.value = savedAnswer;
  saveNote.textContent = "Saved for today.";
}

// when Save is pressed
dayForm.addEventListener("submit", function (event) {
  event.preventDefault();

  const text = dayAnswer.value.trim();
  if (text === "") {
    saveNote.textContent = "Write a little something first.";
    return;
  }

  localStorage.setItem(answerKey, text);
  saveNote.textContent = "Saved. See you tomorrow.";
});

/* ===== 5. Stars ===== */

Rewards.bindStrip(document.getElementById("starStrip"));