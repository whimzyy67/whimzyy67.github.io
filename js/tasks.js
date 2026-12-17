/* Shared to-do list.
   Every page with a to-do list calls setupTodo() with its own list, form and input.
   All pages read and write the same saved list, so the tasks are always the same.

   The 4th part, onChange, is optional. If a page gives one (like My Day does with
   updateProgress), it is called with the tasks every time the list is drawn. */

const TASKS_KEY = "whimzyy-tasks";

/* New day, fresh list: a task that was ticked off on an EARLIER day is no longer shown
   on the to-do lists. Tasks you have not finished stay until you do them.
   (Nothing is deleted, so Dayverse and Productivity still count the old ticks.) */
function startOfToday() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}
function isOldFinished(task) {
  return !!(task && task.done && (!task.doneAt || task.doneAt < startOfToday()));
}

function wzDailyMusts() {
  /* Habits you turned into a daily to-do ("Non-negotiables" card on the Habits page): add today's task once a day */
  try {
    var hd = JSON.parse(localStorage.getItem("whimzyy-habits")); if (!hd || !Array.isArray(hd.list)) { return; }
    var t = new Date(), dk = t.getFullYear() + "-" + ("0" + (t.getMonth() + 1)).slice(-2) + "-" + ("0" + t.getDate()).slice(-2), changed = false, ts = null;
    hd.list.forEach(function (h) {
      if (!h || !h.todo || h.todoLast === dk) { return; }
      if (ts === null) { try { ts = JSON.parse(localStorage.getItem("whimzyy-tasks")) || []; } catch (e) { ts = []; } if (!Array.isArray(ts)) { ts = []; } }
      if (!ts.some(function (x) { return x && x.habit === h.id && (!x.done || x.addedDay === dk); })) { ts.push({ text: h.todo, done: false, habit: h.id, addedDay: dk }); }
      h.todoLast = dk; changed = true;
    });
    if (changed) { localStorage.setItem("whimzyy-tasks", JSON.stringify(ts)); localStorage.setItem("whimzyy-habits", JSON.stringify({ v: 1, list: hd.list, log: hd.log || {} })); }
  } catch (e) { /* storage blocked */ }
}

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

function setupTodo(listEl, formEl, inputEl, onChange) {
  let tasks = [];
  wzDailyMusts();

  // read the saved tasks
  function loadTasks() {
    try {
      tasks = JSON.parse(localStorage.getItem(TASKS_KEY)) || [];
    } catch (error) {
      tasks = [];
    }
    if (!Array.isArray(tasks)) {
      tasks = [];
    }
  }

  // save the tasks
  function saveTasks() {
    localStorage.setItem(TASKS_KEY, JSON.stringify(tasks));
  }

  // draw the whole list from the tasks array
  function renderTasks() {
    listEl.textContent = "";

    tasks.forEach(function (task, index) {
      if (isOldFinished(task)) {
        return;   // finished on an earlier day: hidden from today's list
      }
      const li = document.createElement("li");
      li.className = "todo-item";

      // tick box
      const check = document.createElement("input");
      check.type = "checkbox";
      check.checked = task.done;
      check.setAttribute("aria-label", "Mark task as done");
      check.addEventListener("change", function () {
        task.done = check.checked;
        task.doneAt = check.checked ? Date.now() : null;   // remembers when it was ticked
        wzHabitTick(task, check.checked);                   // Non-negotiable tasks tick their habit too

        // STARS: 1 star the FIRST time a task is ticked (ticking it again gives nothing)
        if (check.checked && !task.rewarded && window.Rewards) {
          task.rewarded = Rewards.onTaskDone(task.text);
        }

        saveTasks();
        renderTasks();
      });

      // task text: click it to edit
      const text = document.createElement("input");
      text.type = "text";
      text.className = "task-text";
      text.value = task.text;
      text.title = "Click to edit";
      text.setAttribute("aria-label", "Task");
      if (task.done) {
        text.classList.add("done");
      }
      text.addEventListener("change", function () {
        const value = text.value.trim();
        if (value === "") {
          tasks.splice(index, 1);   // an empty task is removed
        } else {
          task.text = value;
        }
        saveTasks();
        renderTasks();
      });

      // delete button
      const del = document.createElement("button");
      del.type = "button";
      del.className = "task-delete";
      del.textContent = "✕";
      del.title = "Delete task";
      del.setAttribute("aria-label", "Delete task");
      del.addEventListener("click", function () {
        tasks.splice(index, 1);
        saveTasks();
        renderTasks();
      });

      li.append(check, text, del);
      listEl.appendChild(li);
    });

    // tell the page the list was drawn (My Day uses this for the % completed)
    if (typeof onChange === "function") {
      onChange(tasks.filter(function (task) { return !isOldFinished(task); }));
    }
  }

  // adding a new task
  formEl.addEventListener("submit", function (event) {
    event.preventDefault();

    const value = inputEl.value.trim();
    if (value === "") {
      return;
    }

    tasks.push({ text: value, done: false });
    inputEl.value = "";
    saveTasks();
    renderTasks();
  });

  // if the list is changed in another open tab, show the change here too
  window.addEventListener("storage", function (event) {
    if (event.key === TASKS_KEY) {
      loadTasks();
      renderTasks();
    }
  });

  loadTasks();
  renderTasks();

  // if the page stays open past midnight, start the new day's list by itself
  const msToMidnight = startOfToday() + 24 * 60 * 60 * 1000 - Date.now() + 1000;
  setTimeout(function () {
    loadTasks();
    renderTasks();
  }, msToMidnight);
}
