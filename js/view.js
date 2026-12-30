// VIEW: the screens, in Hebrew, right to left. It only draws what the Controller gives it
// and reports clicks back to the Controller. It holds no logic of its own.

const COLOR = { MICRO: "#e6261f", STATS: "#0a5cff", MATH: "#ffb400", PY: "#00a05a", RESEARCH: "#8a3ffc", ENTRE: "#0ab3c9" };
const COURSE_HE = { MICRO: "מיקרו כלכלה", STATS: "סטטיסטיקה לכלכלנים", MATH: "מתמטיקה לכלכלנים", PY: "חשיבה חישובית ופייתון", RESEARCH: "שיטות מחקר", ENTRE: "יזמות מאפס לאחת" };
const TYPE_HE = { assignment: "מטלה", quiz: "בוחן", reading: "קריאה", exam: "מבחן", project: "פרויקט" };
const LEVEL_HE = { light: "קל", busy: "עמוס", overloaded: "עומס יתר" };
// Moodle task titles -> Hebrew (titles the student typed stay as they are)
const TITLE_HE = [
  [/^Problem set (\d+)$/, "סט תרגילים $1"], [/^Quiz (\d+)$/, "בוחן $1"], [/^Midterm exam$/, "מבחן אמצע"],
  [/^Homework (\d+)$/, "שיעורי בית $1"], [/^Chapter (\d+) reading$/, "קריאה: פרק $1"], [/^Final exam$/, "מבחן מסכם"],
  [/^Exercise set (\d+)$/, "תרגיל $1"], [/^Online quiz (\d+)$/, "בוחן מקוון $1"], [/^Midterm$/, "מבחן אמצע"],
  [/^Lesson quiz (\d+)$/, "בוחן שיעור $1"], [/^Think Python ch\. (\d+)$/, "Think Python, פרק $1"], [/^Final MVP project$/, "פרויקט גמר MVP"],
  [/^Article (\d+) reading$/, "קריאת מאמר $1"], [/^Research proposal part (\d+)$/, "הצעת מחקר, חלק $1"],
  [/^Venture milestone (\d+)$/, "אבן דרך במיזם $1"], [/^Prototype demo$/, "הצגת אב טיפוס"],
];
const titleHe = t => { for (const [re, he] of TITLE_HE) if (re.test(t)) return t.replace(re, he); return t; };

const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const dayFmt = new Intl.DateTimeFormat("he-IL", { weekday: "short", day: "numeric", month: "short" });
const shortFmt = new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "short" });
const color = id => COLOR[id] || "#666";
const courseName = (d, id) => COURSE_HE[id] || d.course(id)?.name || id;
const h = n => (Math.round(n * 10) / 10).toString();

function when(task) {
  const days = Math.ceil((task.due - new Date()) / 864e5);
  const rel = days < 0 ? `באיחור של ${-days} ימים` : days === 0 ? "להיום" : days === 1 ? "למחר" : `בעוד ${days} ימים`;
  return `${rel} · ${dayFmt.format(task.due)}`;
}

function courseTag(d, id) {
  return `<span class="tag" style="--c:${color(id)}">${esc(courseName(d, id))}</span>`;
}

function taskRow(d, t, withCheck = true) {
  const examHi = d.examMode && t.type === "exam";
  return `<li class="task${examHi ? " is-exam" : ""}">
    ${withCheck ? `<button class="check" data-action="toggleDone" data-id="${esc(t.id)}" aria-label="סימון ${esc(titleHe(t.title))} כבוצע"></button>` : ""}
    <div class="tmain">
      <b>${examHi ? `<span class="badge">מבחן</span> ` : ""}${esc(titleHe(t.title))}</b>
      <span class="meta">${courseTag(d, t.course)} <span>${esc(TYPE_HE[t.type] || t.type)} · ~${esc(h(t.hours))} שעות${t.perDay != null ? ` · ${esc(h(t.perDay))} ש׳ ביום` : ""}</span> <span>${esc(when(t))}</span></span>
    </div>
    <span class="prio" title="מקום ${esc(t.rank)} בתור · ציון עדיפות ${esc(t.priority)}" aria-label="מקום ${esc(t.rank)} בתור">${esc(t.rank)}</span>
  </li>`;
}

function meter(hours, limits) {
  const max = Math.max(limits.overload * 1.5, hours + 2);
  const pct = v => (100 * v / max).toFixed(1) + "%";
  const lv = hours > limits.overload ? "overloaded" : hours >= limits.busy ? "busy" : "light";
  return `<div class="meter lv-${lv}">
    <i style="width:${pct(hours)}"></i>
    <s style="inset-inline-start:${pct(limits.busy)}"></s><s style="inset-inline-start:${pct(limits.overload)}"></s>
  </div>
  <div class="scale"><span>0</span><span style="inset-inline-start:${pct(limits.busy)}">${h(limits.busy)} עמוס</span><span style="inset-inline-start:${pct(limits.overload)}">${h(limits.overload)} הקיבולת שלכם</span></div>`;
}

function upcomingBlock(d, list, heading) {
  if (!list.length) return "";
  return `<div class="upcoming">
    <h3>${heading}</h3>
    <p class="sub">הם ייכנסו לרשימה ביום שבו כדאי להתחיל ללמוד, לפי קצב של ${esc(h(d.pace))} שעות ביום.</p>
    <ul class="list">${list.map(t => `<li class="task">
      <div class="tmain"><b>${esc(titleHe(t.title))}</b>
        <span class="meta">${courseTag(d, t.course)} <span>~${esc(h(t.hours))} שעות · ללמוד מ${esc(dayFmt.format(t.startBy))} · מבחן ${esc(dayFmt.format(t.due))}</span></span></div>
      <span class="cd">${Math.ceil((t.due - new Date()) / 864e5)}<small>ימים</small></span></li>`).join("")}</ul></div>`;
}

const STRESS = ["", "רגוע", "בסדר", "קצת לחוץ", "לחוץ", "על סף קריסה"];
function checkinBlock(d) {
  const done = d.checkin;
  const btns = [1, 2, 3, 4, 5].map(n =>
    `<button class="lvl${done && +done.value === n ? " on" : ""}" data-action="checkin" data-id="${n}" aria-pressed="${!!done && +done.value === n}"><b>${n}</b><span>${STRESS[n]}</span></button>`).join("");
  return `<h2>איך אתם מרגישים עם העומס השבוע?</h2>
    <p class="sub">${done ? `ענית היום: ${esc(STRESS[+done.value])}. אפשר לשנות.` : "שאלה אחת ביום. התשובות אנונימיות ועוזרות לנו לבדוק אם Exhale מוריד את הלחץ."}</p>
    <div class="scale5">${btns}</div>`;
}

const screens = {
  today(d) {
    const w = d.week, o = d.overload;
    const rem = d.reminders.slice(0, 8).map(r => {
      const label = r.kind === "overdue" ? "באיחור" : r.kind === "due" ? `נשארו ${Math.max(1, Math.round(r.hoursLeft))} שעות` : "הזמן להתחיל";
      const why = r.kind === "start" ? ` (צריך ~${h(r.task.hours)} שעות, הגשה ב-${shortFmt.format(r.task.due)})` : "";
      return `<li class="rem rem-${r.kind}"><span class="rk">${label}</span><span><b>${esc(titleHe(r.task.title))}</b>${esc(why)} ${courseTag(d, r.task.course)}</span>
        <button class="mini" data-action="toggleDone" data-id="${esc(r.task.id)}">בוצע</button></li>`;
    }).join("");
    return `
    <section class="hero">
      <div class="week">
        <p class="kicker">השבוע · מ-${esc(shortFmt.format(w.start))}${d.examMode ? ` · <span class="badge">תקופת מבחנים</span>` : ""}</p>
        <p class="big">${esc(h(w.open))} <span class="unit">שעות</span><small>של עבודה על משימות · ${LEVEL_HE[w.level]}</small></p>
        ${meter(w.open, d.limits)}
        <p class="sub">${d.openCount} משימות פתוחות · ${d.doneCount} בוצעו · הקיבולת שלכם: ${esc(h(d.limits.overload))} שעות בשבוע (${esc(h(d.pace))} ביום)</p>
      </div>
      <div class="top">
        <h2>קודם כל אלה</h2>
        <ol class="list">${d.top.map(t => taskRow(d, t)).join("") || `<li class="empty">אין משימות פתוחות. אפשר לנשום.</li>`}</ol>
      </div>
    </section>
    <section class="band checkin">${checkinBlock(d)}</section>
    ${o ? `<section class="alert" role="status"><b>שימו לב: השבוע של ${esc(shortFmt.format(o.week.start))} בעומס יתר (${esc(h(o.week.open))} שעות, מעל הקיבולת שלכם).</b>
      ${o.biggest ? `כדאי להתחיל את <b>${esc(titleHe(o.biggest.title))}</b> (${esc(courseName(d, o.biggest.course))}, ~${esc(h(o.biggest.hours))} שעות) לפני אותו שבוע.` : ""}</section>` : ""}
    ${d.upcomingAll.length ? `<section class="band">${upcomingBlock(d, d.upcomingAll.slice(0, 3), "מבחנים בדרך")}</section>` : ""}
    <section class="band">
      <h2>תזכורות</h2>
      <ul class="list">${rem || `<li class="empty">אין תזכורות כרגע.</li>`}</ul>
    </section>`;
  },

  todo(d) {
    const focus = d.examMode ? d.todo.filter(t => !t.routine) : d.todo;
    const routine = d.examMode ? d.todo.filter(t => t.routine) : [];
    const chips = [{ id: "all" }, ...d.courses].map(c =>
      `<button class="chip${d.filter === c.id ? " on" : ""}" data-action="filter" data-id="${esc(c.id)}" style="--c:${color(c.id)}">${esc(c.id === "all" ? "כל הקורסים" : courseName(d, c.id))}</button>`).join("");
    return `<section class="band">
      <h2>המשימות שלכם, לפי עדיפות</h2>
      <p class="sub">המספר בעיגול הוא המקום בתור: 1 = הכי דחוף. מסמנים משימה כבוצעה, והבאה בתור עולה למקום הראשון.<br>הסדר נקבע לפי ציון עדיפות = 40% כמה קרוב ההגשה + 30% כמה המשימה חשובה (משקל בציון, שעות, סוג) + 30% כמה שעות ביום היא דורשת ביחס לקצב שלכם. מבחנים נכנסים לרשימה ביום שבו כדאי להתחיל ללמוד.</p>
      <div class="chips">${chips}</div>
      ${d.examMode ? `<p class="mode">תקופת מבחנים פעילה: מבחנים מקבלים 20 נקודות עדיפות נוספות, ומשימות שוטפות (קריאות ומשימות ששוות פחות מ-5% מהציון) נספרות בחצי ומוסתרות.</p>` : ""}
      <ol class="list">${focus.map(t => taskRow(d, t)).join("") || `<li class="empty">אין כאן משימות פתוחות.</li>`}</ol>
      ${routine.length ? `<button class="ghost more" data-action="toggleRoutine">${d.showRoutine ? "להסתיר" : "להציג"} ${routine.length} משימות שוטפות</button>
        ${d.showRoutine ? `<ol class="list dim">${routine.map(t => taskRow(d, t)).join("")}</ol>` : ""}` : ""}
      ${upcomingBlock(d, d.upcoming, "מבחנים בדרך, עוד לא ברשימה")}
    </section>`;
  },

  weeks(d) {
    const max = Math.max(...d.weeks.map(w => Math.max(w.planned, w.open)), d.limits.overload) * 1.05;
    const pct = v => (100 * v / max).toFixed(1) + "%";
    const rows = d.weeks.map(w => `<li class="wk">
      <span class="wl">${esc(shortFmt.format(w.start))}</span>
      <span class="wbar"><i class="plan" style="width:${pct(w.planned)}"></i><i class="open lv-${w.level}" style="width:${pct(w.open)}"></i><s style="inset-inline-start:${pct(d.limits.overload)}"></s></span>
      <span class="wh">${esc(h(w.open))} ש׳ <em class="lv-t-${w.level}">${LEVEL_HE[w.level]}</em></span>
    </li>`).join("");
    return `<section class="band">
      <h2>הסמסטר שלכם, שבוע אחרי שבוע</h2>
      <p class="sub">עמודה צבעונית: עבודה שעוד פתוחה. עמודה בהירה: התכנון המקורי מהמחברת. קו מקווקו: הקיבולת שלכם, ${esc(h(d.limits.overload))} שעות בשבוע (${esc(h(d.pace))} ביום). כשמסמנים משימות כבוצעות, העמודות מתקצרות.</p>
      <div class="legend"><span><i class="lv-light"></i>קל</span><span><i class="lv-busy"></i>עמוס</span><span><i class="lv-overloaded"></i>עומס יתר</span></div>
      <ul class="weeks">${rows}</ul>
    </section>`;
  },

  add(d) {
    const opts = d.courses.map(c => `<option value="${esc(c.id)}">${esc(courseName(d, c.id))}</option>`).join("");
    return `<section class="band narrow">
      <h2>הוספת משימה</h2>
      <p class="sub">לדברים ש-Moodle לא יודע עליהם: קבוצת לימוד, קריאה שקבעתם לעצמכם.</p>
      <form id="addForm" class="form" novalidate>
        <label>שם המשימה<input id="f-title" name="title" required placeholder="למשל: חזרה על הרצאה 5"></label>
        <label>קורס<select id="f-course" name="course">${opts}</select></label>
        <label>סוג<select id="f-type" name="type">
          <option value="assignment">מטלה</option><option value="reading">קריאה</option><option value="quiz">בוחן</option>
          <option value="exam">מבחן</option><option value="project">פרויקט</option></select></label>
        <div class="two">
          <label>תאריך הגשה<input id="f-due" name="due" type="datetime-local" required></label>
          <label>שעות עבודה<input id="f-hours" name="hours" type="number" min="0.5" step="0.5" value="2"></label>
        </div>
        <div id="loadPreview" class="preview" role="status" aria-live="polite"></div>
        <label>משקל בציון (%)<input id="f-weight" name="weight" type="number" min="0" max="100" value="0"></label>
        <p id="formError" class="err" role="alert"></p>
        <button class="primary" type="submit">להוסיף ולדרג</button>
      </form>
    </section>`;
  },
};

export const view = {
  actions: null,

  bind(actions) {
    this.actions = actions;
    document.addEventListener("click", e => {
      const b = e.target.closest("[data-action]");
      if (b) actions[b.dataset.action](b.dataset.id);
    });
    document.addEventListener("change", e => {
      if (e.target.id === "pace") actions.setPace(e.target.value);
    });
    document.addEventListener("input", e => {
      if (e.target.id === "f-due" || e.target.id === "f-hours") actions.previewAdd(e.target.form);
    });
    document.addEventListener("submit", e => {
      if (e.target.id === "addForm") { e.preventDefault(); actions.addTask(e.target); }
    });
  },

  render(route, d) {
    document.getElementById("main").innerHTML = screens[route](d);
    document.querySelectorAll("nav a").forEach(a => a.classList.toggle("on", a.hash === "#" + route));
    document.getElementById("today").textContent = dayFmt.format(new Date());
    document.getElementById("sync").textContent = d.lastSync ? "סונכרן ב-" + d.lastSync.toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit" }) : "";
    const pace = document.getElementById("pace");
    if (document.activeElement !== pace) pace.value = d.pace;
    const exam = document.getElementById("examBtn");
    exam.setAttribute("aria-pressed", d.examMode);
    exam.textContent = d.examMode ? "תקופת מבחנים: פעיל" : "תקופת מבחנים: כבוי";
    document.body.classList.toggle("exam-mode", d.examMode);
    this.status(d.logCount, d.sharing);
  },

  // Live load check on the Add task screen.
  renderPreview(p) {
    const box = document.getElementById("loadPreview");
    if (!box) return;
    if (!p) { box.className = "preview"; box.textContent = ""; return; }
    const wk = shortFmt.format(p.week);
    box.className = "preview " + (p.over ? "over" : "ok");
    box.textContent = p.over
      ? `שימו לב: המשימה תעלה את העומס בשבוע של ${wk} ל-${h(p.after)} שעות, מעל הקיבולת האישית שלכם (${h(p.capacity)} שעות). אפשר להוסיף אותה בכל זאת.`
      : `כרגע יש ${h(p.before)} שעות בשבוע של ${wk}. אחרי ההוספה: ${h(p.after)} מתוך ${h(p.capacity)} שעות. עדיין בתוך הקצב שלכם.`;
  },

  // Footer line: how many entries were collected and whether they reached the shared Sheet.
  status(count, sharing) {
    const el = document.getElementById("dataStatus");
    if (!el) return;
    const where = { local: "נשמרו בדפדפן הזה", pending: "נשלחים…", sent: "נשלחו לטבלה המשותפת", failed: "יישלחו בפעם הבאה" }[sharing] || "";
    el.textContent = `${count} רשומות נאספו · ${where}`;
  },

  download(name, text) {
    const url = URL.createObjectURL(new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  },

  formError(msg) { document.getElementById("formError").textContent = msg; },

  toast(msg) {
    const t = document.getElementById("toast");
    t.textContent = msg; t.classList.add("show");
    clearTimeout(this._t); this._t = setTimeout(() => t.classList.remove("show"), 2600);
  },
};
