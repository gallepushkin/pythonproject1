/** @OnlyCurrentDoc */
// Exhale: receives the app's collected data and appends it to the "events" sheet.
// Setup: Extensions → Apps Script → paste this → Deploy → New deployment → Web app,
// Execute as: Me, Who has access: Anyone → copy the Web app URL into js/config.js.

const HEADERS = ["event_id", "user_id", "timestamp", "action", "task_id", "course_id",
  "task_type", "task_hours", "value", "week_hours", "week_level", "pace", "exam_mode"];

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = SpreadsheetApp.getActive().getSheetByName("events")
      || SpreadsheetApp.getActive().insertSheet("events");
    if (sheet.getLastRow() === 0) sheet.appendRow(HEADERS);

    // event_ids already saved, so a retried send never creates duplicates
    const last = sheet.getLastRow();
    const saved = new Set(last > 1 ? sheet.getRange(2, 1, last - 1, 1).getValues().flat() : []);

    const rows = JSON.parse(e.postData.contents)
      .filter(r => r.event_id && !saved.has(r.event_id))
      .map(r => HEADERS.map(h => r[h] === undefined ? "" : r[h]));
    if (rows.length) sheet.getRange(last + 1, 1, rows.length, HEADERS.length).setValues(rows);
    return ContentService.createTextOutput("ok " + rows.length);
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return ContentService.createTextOutput("Exhale data endpoint is running.");
}
