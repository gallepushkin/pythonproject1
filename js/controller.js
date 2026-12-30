// CONTROLLER: the logic that connects the Model (data) to the View (screens).
// It ranks tasks, builds reminders, measures weekly load, and handles every user action.

import { model, parseLocal } from "./model.js";
import { view } from "./view.js";

const DAY = 864e5;
const TYPE_FACTOR = { exam: 1.0, project: 0.9, assignment: 0.6, quiz: 0.4, reading: 0.2 };
const EXAM_BONUS = 20;        // exam period: extra priority points for exams
const ROUTINE_FACTOR = 0.5;   // exam period: routine tasks count half

const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const weekStart = d => { const s = new Date(d); s.setHours(0, 0, 0, 0); s.setDate(s.getDate() - s.getDay()); return s; }; // weeks start Sunday

// ---------- Personal pace ----------
// The student sets how many free hours a day they can give to tasks (default 2.5).
// Their weekly capacity = pace x 7. Over capacity = overloaded; over half of it = busy.
const pace = () => model.settings.pace;
export const limits = () => ({ overload: +(pace() * 7).toFixed(1), busy: +(pace() * 3.5).toFixed(1) });
export const level = h => (h > limits().overload ? "overloaded" : h >= limits().busy ? "busy" : "light");

// When to start: enough days before the due date to finish at the student's own pace.
export function startByOf(task) {
  const s = new Date(task.due); s.setHours(0, 0, 0, 0);
  s.setDate(s.getDate() - Math.ceil(task.hours / pace()));
  return s;
}

// ---------- Exams ----------
// An exam can't be studied for before the material is taught, so it joins the ranked list
// only from its start-by date. Until then it waits in "Upcoming exams".
const isWaitingExam = (t, t0 = today()) => t.type === "exam" && startByOf(t) > t0;
// Routine work: readings and small tasks worth under 5% of the grade.
export const isRoutine = t => t.type === "reading" || (t.weight < 5 && t.type !== "exam" && t.type !== "project");

// ---------- Core logic ----------

// How many hours a day the task needs from now until it's due.
export function dailyNeed(task, now = new Date()) {
  const daysLeft = Math.max(0.5, (task.due - now) / DAY);
  return task.hours / daysLeft;
}

// Importance as a percentile among all tasks (0-1): spreads the notebook's scores evenly,
// so two big projects don't squeeze every other task to the bottom of the scale.
function importanceRank(task) {
  const all = model.tasks;
  return all.filter(t => t.importance <= task.importance).length / all.length;
}

// Priority (0-100) = 40% urgency + 30% importance + 30% daily pressure.
// All three are smooth curves between 0 and 1, so the score changes gradually:
//   urgency  = 7 / (7 + days left): 1 when due now, 0.5 a week away, 0.2 a month away
//   pressure = need / (need + pace): 0.5 when the task needs exactly your free hours a day
// In exam period: exams get +20, routine tasks count half.
export function priority(task, now = new Date()) {
  const daysLeft = Math.max(0, (task.due - now) / DAY);
  const urgency = 7 / (7 + daysLeft);
  const need = dailyNeed(task, now);
  const pressure = need / (need + pace());
  let p = 100 * (0.4 * urgency + 0.3 * importanceRank(task) + 0.3 * pressure);
  if (model.settings.examMode) {
    if (task.type === "exam") p += EXAM_BONUS;
    else if (isRoutine(task)) p *= ROUTINE_FACTOR;
  }
  return Math.min(100, Math.round(p));
}

// The to-do list: open tasks (minus exams still waiting), highest priority first.
// Each task gets its place in line (rank 1 = most urgent) within the list being shown:
// all courses, or one course when filtered. Ticking one off moves the next one up to 1.
export function todoList(courseFilter = "all") {
  const now = new Date(), t0 = today();
  return model.tasks
    .filter(t => !model.isDone(t.id) && !isWaitingExam(t, t0))
    .filter(t => courseFilter === "all" || t.course === courseFilter)
    .map(t => ({ ...t, priority: priority(t, now), perDay: dailyNeed(t, now), routine: isRoutine(t), startBy: startByOf(t) }))
    .sort((a, b) => b.priority - a.priority || a.due - b.due)
    .map((t, i) => ({ ...t, rank: i + 1 }));
}

// Exams whose study window hasn't opened yet, nearest first.
export function upcomingExams(courseFilter = "all") {
  const t0 = today();
  return model.tasks
    .filter(t => !model.isDone(t.id) && isWaitingExam(t, t0))
    .filter(t => courseFilter === "all" || t.course === courseFilter)
    .map(t => ({ ...t, startBy: startByOf(t) }))
    .sort((a, b) => a.due - b.due);
}

// Reminders: overdue, due within 48 hours, and "time to start" (start-by date reached).
export function reminders() {
  const now = new Date(), t0 = today();
  const out = [];
  for (const t of model.tasks) {
    if (model.isDone(t.id)) continue;
    const hoursLeft = (t.due - now) / 36e5;
    if (hoursLeft < 0) out.push({ kind: "overdue", task: t, rank: 0 });
    else if (hoursLeft <= 48) out.push({ kind: "due", task: t, hoursLeft, rank: 1 });
    else if (startByOf(t) <= t0) out.push({ kind: "start", task: t, rank: 2 });
  }
  return out.sort((a, b) => a.rank - b.rank || a.task.due - b.task.due);
}

// Hours per week: spread each task's hours evenly from its start-by date
// to its due date, then sum per week (key = the week's Sunday).
function loadByWeek(tasks) {
  const weeks = new Map();
  for (const t of tasks) {
    const first = startByOf(t), last = new Date(t.due); last.setHours(0, 0, 0, 0);
    const days = Math.max(1, Math.round((last - first) / DAY) + 1);
    for (let i = 0; i < days; i++) {
      const d = new Date(first); d.setDate(first.getDate() + i);
      const key = weekStart(d).getTime();
      weeks.set(key, (weeks.get(key) || 0) + t.hours / days);
    }
  }
  return weeks;
}
const openTasks = () => model.tasks.filter(t => !model.isDone(t.id));
const round1 = x => Math.round(x * 10) / 10;

// Weekly load of the work still open, next to the notebook's original plan.
export function weeklyLoad() {
  const weeks = loadByWeek(openTasks());
  return model.plannedWeeks.map(p => {
    const open = Math.round((weeks.get(p.start.getTime()) || 0) * 10) / 10;
    return { start: p.start, planned: p.hours, open, level: level(open) };
  });
}

export function thisWeek() {
  const ws = weekStart(new Date()).getTime();
  return weeklyLoad().find(w => w.start.getTime() === ws) || { start: new Date(ws), planned: 0, open: 0, level: "light" };
}

// The next overloaded week, with the biggest open task in it: the one to start early.
export function nextOverload() {
  const ws = weekStart(new Date());
  const week = weeklyLoad().find(w => w.start >= ws && w.level === "overloaded");
  if (!week) return null;
  const end = new Date(week.start); end.setDate(end.getDate() + 7);
  const inWeek = model.tasks.filter(t => !model.isDone(t.id) && t.due >= week.start && t.due < end);
  const biggest = inWeek.sort((a, b) => b.hours - a.hours)[0];
  return { week, biggest };
}

// Live check while adding a task: the load of its due week before and after adding it,
// against the student's weekly capacity.
export function previewAdd(due, hours) {
  const extra = { due, hours, type: "assignment" };
  const key = weekStart(due).getTime();
  const before = round1(loadByWeek(openTasks()).get(key) || 0);
  const after = round1(loadByWeek([...openTasks(), extra]).get(key) || 0);
  const capacity = limits().overload;
  return { week: new Date(key), before, after, capacity, over: after > capacity };
}

// Same importance formula as the notebook, for tasks the student adds by hand.
function importanceOf(weight, hours, type) {
  const w = Math.min(1, weight / 60), h = Math.min(1, (hours - 1) / 26);
  return Math.round(100 * (0.5 * w + 0.3 * h + 0.2 * (TYPE_FACTOR[type] ?? 0.5)));
}

// ---------- Actions ----------

const state = { filter: "all", showRoutine: false };

// The Controller prepares everything a screen needs, then hands it to the View.
function render() {
  const route = ["today", "todo", "weeks", "add"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "today";
  const all = todoList();
  view.render(route, {
    filter: state.filter,
    showRoutine: state.showRoutine,
    examMode: model.settings.examMode,
    pace: pace(),
    courses: model.courses,
    course: id => model.course(id),
    todo: todoList(state.filter),
    upcoming: upcomingExams(state.filter),
    upcomingAll: upcomingExams(),
    top: (model.settings.examMode ? all.filter(t => !t.routine) : all).slice(0, 3),
    openCount: all.length,
    doneCount: Object.keys(model.store.done).length,
    reminders: reminders(),
    week: thisWeek(),
    weeks: weeklyLoad(),
    overload: nextOverload(),
    lastSync: model.lastSync,
    checkin: model.todaysCheckin(),
    logCount: model.log.rows.length,
    sharing: model.sharing,
    limits: limits(),
  });
}

// ---------- Data collection ----------
// Every check-in and action is saved with the context it happened in:
// this week's open hours, the load level, the student's pace and exam mode.
function track(action, task = null, value = "") {
  const w = thisWeek();
  model.record({
    action, value,
    task_id: task?.id ?? "", course_id: task?.course ?? "", task_type: task?.type ?? "", task_hours: task?.hours ?? "",
    week_hours: w.open, week_level: w.level, pace: pace(), exam_mode: model.settings.examMode ? 1 : 0,
  });
}

const actions = {
  // Daily check-in: "how overloaded do you feel this week?" 1 (calm) to 5 (about to collapse).
  checkin(value) {
    const v = Math.min(5, Math.max(1, Math.round(+value)));
    track("checkin", null, v);
    view.toast("תודה! התשובה נשמרה.");
    render();
  },

  exportData() {
    view.download("exhale_my_data.csv", model.logCSV());
  },

  toggleDone(id) {
    const task = model.tasks.find(t => t.id === id);
    model.setDone(id, !model.isDone(id));
    track(model.isDone(id) ? "task_done" : "task_undone", task);
    view.toast(model.isDone(id) ? "סומן כבוצע. יש לכם פחות עבודה השבוע." : "הוחזר לרשימה.");
    render();
  },
  filter(course) { state.filter = course; render(); },

  setPace(value) {
    const v = Math.min(12, Math.max(0.5, +value || 2.5));
    if (v === pace()) { render(); return; }
    model.saveSettings({ pace: v });
    track("pace_set", null, v);
    view.toast(`מתכננים לפי ${v} שעות פנויות ביום (${limits().overload} שעות בשבוע).`);
    render();
  },

  toggleExamMode() {
    model.saveSettings({ examMode: !model.settings.examMode });
    track("exam_mode", null, model.settings.examMode ? "on" : "off");
    state.showRoutine = false;
    view.toast(model.settings.examMode ? "תקופת מבחנים: המבחנים קודם, משימות שוטפות בצד." : "תקופת מבחנים כבויה.");
    render();
  },

  toggleRoutine() { state.showRoutine = !state.showRoutine; render(); },

  previewAdd(form) {
    const due = form.due.value, hours = +form.hours.value;
    if (!due || !(hours > 0)) { view.renderPreview(null); return; }
    view.renderPreview(previewAdd(parseLocal(due), hours));
  },

  addTask(form) {
    const f = Object.fromEntries(new FormData(form));
    const hours = Math.max(0.5, +f.hours || 1);
    if (!f.title.trim() || !f.due) { view.formError("צריך לתת למשימה שם ותאריך הגשה."); return; }
    const due = parseLocal(f.due);
    const task = {
      id: "U" + Date.now(), course: f.course, title: f.title.trim(), type: f.type,
      weight: +f.weight || 0, hours, importance: importanceOf(+f.weight || 0, hours, f.type),
      due, source: "manual",
    };
    task.startBy = startByOf(task);
    model.addTask(task);
    track("task_added", task);
    form.reset();
    view.toast("המשימה נוספה ודורגה.");
    location.hash = "todo";
  },

  async sync() {
    await model.load();
    view.toast("סונכרן עם Moodle: " + model.tasks.length + " משימות.");
    render();
  },

  reset() {
    model.reset();
    actions.sync();
  },
};

// ---------- Start ----------
async function start() {
  view.bind(actions);
  await model.load();
  window.addEventListener("hashchange", render);
  track("app_open");
  render();
  // the send finishes after the first draw: update the footer once it has
  model.onSharing = () => view.status(model.log.rows.length, model.sharing);
  view.status(model.log.rows.length, model.sharing);
}
start();
