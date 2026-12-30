# Exhale

A student planner that gathers course tasks into one ranked list, warns about overloaded weeks,
and collects anonymous data from its users (a daily "how overloaded do you feel?" check-in and an action log).

* `index.html`, `css/` – the page
* `js/model.js` – Model: task data from `data/*.csv`, the student's state, and the collected data
* `js/view.js` – View: the four screens
* `js/controller.js` – Controller: priority, reminders, weekly load, actions, data collection
* `js/config.js` – where collected data is sent (Google Apps Script URL)
* `data/` – courses, tasks and planned weeks, exported from the Python notebook (Part 1)
* `sheet/Code.gs` – the Google Apps Script that saves collected data in a Google Sheet

## SETUP: connect the shared Google Sheet (once, about 5 minutes)

1. Create a new Google Sheet named **Exhale data**. Rename its first tab to **events**.
2. In the Sheet: **Extensions → Apps Script**. Delete what's there, paste all of `sheet/Code.gs`, save.
3. **Deploy → New deployment → ⚙ Web app**. Execute as: **Me**. Who has access: **Anyone**. Deploy, approve access.
4. Copy the **Web app URL** (ends with `/exec`) into `js/config.js`:
   `export const SHEET_URL = "https://script.google.com/macros/s/.../exec";`
5. In the Sheet: **Share → General access → Anyone with the link → Viewer**.
6. Copy the Sheet's id (the part between `/d/` and `/edit` in its link) into the notebook's `SHEET_ID`.
7. Re-deploy the app (push to GitHub; Vercel updates by itself).
