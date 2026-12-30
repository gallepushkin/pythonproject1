// MODEL: the app's data and nothing else.
// 1. Reference data: the CSV files produced by the Python notebook (courses, tasks, weeks).
// 2. The student's own state: tasks marked done, tasks added by hand, settings (localStorage).
// 3. Data collected from users: an anonymous event log (check-ins and actions). Every entry is kept
//    in the browser and sent to the shared Google Sheet, which the analysis notebook reads.

import { SHEET_URL } from "./config.js";

const STORE_KEY = "exhale.v1";
const LOG_KEY = "exhale.log.v1";
// The columns of the collected data, in this order (the Sheet and the CSV export use the same ones).
export const LOG_FIELDS = ["event_id", "user_id", "timestamp", "action", "task_id", "course_id",
  "task_type", "task_hours", "value", "week_hours", "week_level", "pace", "exam_mode"];

// Parse a simple CSV (no quoted commas in our data) into an array of objects.
function parseCSV(text) {
  const lines = text.trim().split(/\r?\n/);
  const header = lines[0].split(",");
  return lines.slice(1).map(line => {
    const cells = line.split(",");
    const row = {};
    header.forEach((h, i) => { row[h] = cells[i]; });
    return row;
  });
}

// "2027-01-09T23:59" or "2027-01-09" -> local Date (never UTC)
export function parseLocal(s) {
  const [d, t = "00:00"] = s.split("T");
  const [y, m, day] = d.split("-").map(Number);
  const [h, mi] = t.split(":").map(Number);
  return new Date(y, m - 1, day, h, mi);
}

const DEFAULT_SETTINGS = { pace: 2.5, examMode: false }; // pace = free hours a day for tasks

function readStore() {
  let s;
  try { s = JSON.parse(localStorage.getItem(STORE_KEY)); } catch { s = null; }
  s = s || { done: {}, added: [] };
  s.settings = { ...DEFAULT_SETTINGS, ...(s.settings || {}) };
  return s;
}
function writeStore(store) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch { /* private mode: keep in memory */ }
}

// An anonymous, random id per browser: no name, no email.
function newId(prefix) { return prefix + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); }
function readLog() {
  try {
    const l = JSON.parse(localStorage.getItem(LOG_KEY));
    if (l && l.userId && Array.isArray(l.rows)) return l;
  } catch { /* fall through */ }
  return { userId: newId("u_"), rows: [] };
}
function writeLog(log) {
  try { localStorage.setItem(LOG_KEY, JSON.stringify(log)); } catch { /* keep in memory */ }
}

export const model = {
  courses: [],
  tasks: [],          // tasks from Moodle (the notebook's tasks.csv) + tasks added by hand
  plannedWeeks: [],   // the notebook's weeks.csv: planned load per week
  store: readStore(),
  log: readLog(),          // collected data: { userId, rows: [ {...LOG_FIELDS, sent} ] }
  lastSync: null,
  sharing: SHEET_URL ? "pending" : "local",   // local | pending | sent | failed

  // "Sync with Moodle": in this MVP, Moodle is simulated by the notebook's export.
  async load() {
    const [c, t, w] = await Promise.all(
      ["data/courses.csv", "data/tasks.csv", "data/weeks.csv"].map(f => fetch(f).then(r => r.text()))
    );
    this.courses = parseCSV(c).map(r => ({ id: r.course_id, name: r.course_name, credits: +r.credits }));
    const moodle = parseCSV(t).map(r => ({
      id: r.task_id, course: r.course_id, title: r.title, type: r.type,
      weight: +r.weight_pct, hours: +r.est_hours, importance: +r.importance,
      due: parseLocal(r.due), startBy: parseLocal(r.start_by), source: "moodle",
    }));
    const added = this.store.added.map(a => ({ ...a, due: parseLocal(a.due), startBy: parseLocal(a.startBy) }));
    this.tasks = [...moodle, ...added];
    this.plannedWeeks = parseCSV(w).map(r => ({ start: parseLocal(r.week_start), hours: +r.hours, level: r.level }));
    this.lastSync = new Date();
  },

  get settings() { return this.store.settings; },

  saveSettings(changes) {
    this.store.settings = { ...this.store.settings, ...changes };
    writeStore(this.store);
  },

  isDone(id) { return !!this.store.done[id]; },

  setDone(id, value) {
    if (value) this.store.done[id] = true; else delete this.store.done[id];
    writeStore(this.store);
  },

  addTask(task) {
    const saved = { ...task, due: fmt(task.due, true), startBy: fmt(task.startBy, false) };
    this.store.added.push(saved);
    writeStore(this.store);
    this.tasks.push(task);
  },

  reset() {
    this.store = { done: {}, added: [], settings: { ...DEFAULT_SETTINGS } };
    writeStore(this.store);
  },

  course(id) { return this.courses.find(c => c.id === id); },

  // ---------- Collected data ----------
  get userId() { return this.log.userId; },

  // Save one entry (a check-in or an action) and send it to the shared Sheet.
  record(row) {
    const entry = { event_id: newId("e_"), user_id: this.log.userId, timestamp: new Date().toISOString(), ...row, sent: false };
    this.log.rows.push(entry);
    writeLog(this.log);
    this.flush();
    return entry;
  },

  // Today's check-in, if the student already answered today.
  todaysCheckin() {
    const today = new Date().toDateString();
    return [...this.log.rows].reverse().find(r => r.action === "checkin" && new Date(r.timestamp).toDateString() === today);
  },

  // Send every entry not yet sent. The Sheet ignores an event_id it already has, so retrying is safe.
  async flush() {
    if (!SHEET_URL) { this.sharing = "local"; return; }
    const unsent = this.log.rows.filter(r => !r.sent);
    if (!unsent.length) { this.sharing = "sent"; return; }
    try {
      const body = JSON.stringify(unsent.map(r => Object.fromEntries(LOG_FIELDS.map(f => [f, r[f] ?? ""]))));
      await fetch(SHEET_URL, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain;charset=utf-8" }, body });
      unsent.forEach(r => { r.sent = true; });
      writeLog(this.log);
      this.sharing = "sent";
    } catch {
      this.sharing = "failed";   // kept in the browser; sent again next time
    }
    if (this.onSharing) this.onSharing();
  },

  // The collected data as CSV text, for the "export" button.
  logCSV() {
    const q = v => { const s = String(v ?? ""); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return [LOG_FIELDS.join(","), ...this.log.rows.map(r => LOG_FIELDS.map(f => q(r[f])).join(","))].join("\n");
  },
};

function fmt(d, withTime) {
  const p = n => String(n).padStart(2, "0");
  const day = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  return withTime ? `${day}T${p(d.getHours())}:${p(d.getMinutes())}` : day;
}
