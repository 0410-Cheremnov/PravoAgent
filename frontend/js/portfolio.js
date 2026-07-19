async function loadPortfolio() {
  try {
    const res = await fetch("/api/portfolio", { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    const ui = data.ui || {};
    if (Array.isArray(ui.docs) && ui.docs.length) docs = ui.docs;
    if (Array.isArray(ui.actions) && ui.actions.length) actions = ui.actions;
    if (Array.isArray(ui.events) && ui.events.length) events = ui.events;
    if (Array.isArray(ui.upcoming) && ui.upcoming.length) upcoming = ui.upcoming;
    if (ui.doc_details && typeof ui.doc_details === "object") docDetailsMap = ui.doc_details;
    if (ui.calendar && typeof ui.calendar === "object") calendarConfig = ui.calendar;
    const evTab = document.querySelector('.tab[data-stab="events"] .cnt');
    if (evTab) evTab.textContent = String(events.length);
    return true;
  } catch (err) {
    console.warn("portfolio fallback:", err);
    return false;
  }
}
