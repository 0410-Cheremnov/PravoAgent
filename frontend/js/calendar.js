let calView = "week";
let calSelectedDate = null;

const CAL_MONTHS_RU = [
  "янв",
  "фев",
  "мар",
  "апр",
  "май",
  "июн",
  "июл",
  "авг",
  "сен",
  "окт",
  "ноя",
  "дек",
];

function calAsOf() {
  const now = new Date();
  return {
    year: (calendarConfig && calendarConfig.year) || now.getFullYear(),
    month: (calendarConfig && calendarConfig.month) || now.getMonth() + 1,
    today: (calendarConfig && calendarConfig.today) || now.getDate(),
  };
}

function calPad2(n) {
  return String(n).padStart(2, "0");
}

function calToIso(year, month, day) {
  return year + "-" + calPad2(month) + "-" + calPad2(day);
}

function upcomingDate(item) {
  if (item && item.date && /^\d{4}-\d{2}-\d{2}$/.test(item.date)) {
    return item.date;
  }
  const asOf = calAsOf();
  return calToIso(asOf.year, asOf.month, Number(item && item.dd));
}

function calWeekDays() {
  const asOf = calAsOf();
  const base = new Date(asOf.year, asOf.month - 1, asOf.today);
  const mondayOffset = (base.getDay() + 6) % 7;
  const monday = new Date(asOf.year, asOf.month - 1, asOf.today - mondayOffset);
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(
      monday.getFullYear(),
      monday.getMonth(),
      monday.getDate() + i
    );
    days.push({
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      day: d.getDate(),
      iso: calToIso(d.getFullYear(), d.getMonth() + 1, d.getDate()),
    });
  }
  return days;
}

function calMarksMap() {
  const marks = Object.assign({}, (calendarConfig && calendarConfig.marks) || {});
  if (!Array.isArray(upcoming)) return marks;
  for (const item of upcoming) {
    const iso = upcomingDate(item);
    const day = String(Number(iso.slice(8, 10)));
    if (!marks[day] && item.lev) marks[day] = item.lev;
  }
  return marks;
}

function selectCalDay(iso) {
  if (!iso) return;
  calSelectedDate = calSelectedDate === iso ? null : iso;
  renderCalendar();
  if (typeof renderSuggestChips === "function") renderSuggestChips();
}

function openCalDeadline(index) {
  const item = Array.isArray(upcoming) ? upcoming[index] : null;
  if (!item) return;
  const card = typeof item.card === "number" ? item.card : -1;
  if (card >= 0) {
    setMode("actions");
    gotoCard(card);
    return;
  }
  const iso = upcomingDate(item);
  const parts = iso.split("-");
  const label = parts[2] + "." + parts[1] + "." + parts[0];
  const prompt =
    "Что по сроку «" + (item.t || "дедлайн") + "» на " + label + "?";
  if (typeof askLive === "function") askLive(prompt);
  else if (typeof toast === "function") toast(item.t || "Срок", "event_note");
}

function calSeg(el) {
  const view = el && el.dataset ? el.dataset.view : "";
  if (!view) return;
  calView = view;
  if (view === "list") calSelectedDate = null;
  document.querySelectorAll(".calhead .seg").forEach((seg) => {
    seg.classList.toggle("on", seg.dataset.view === view);
  });
  renderCalendar();
  if (typeof renderSuggestChips === "function") renderSuggestChips();
}

function filteredUpcoming() {
  const items = Array.isArray(upcoming) ? upcoming.slice() : [];
  items.sort((a, b) => upcomingDate(a).localeCompare(upcomingDate(b)));
  if (calSelectedDate) {
    return items.filter((item) => upcomingDate(item) === calSelectedDate);
  }
  if (calView === "week") {
    const week = new Set(calWeekDays().map((d) => d.iso));
    return items.filter((item) => week.has(upcomingDate(item)));
  }
  return items;
}

function calListTitle() {
  if (calView === "list") return "Все сроки";
  if (calSelectedDate) {
    const parts = calSelectedDate.split("-");
    const day = Number(parts[2]);
    const month = Number(parts[1]);
    return "Сроки на " + day + " " + (CAL_MONTHS_RU[month - 1] || "");
  }
  if (calView === "week") return "Сроки на этой неделе";
  return "Ближайшие сроки";
}

function renderCalUpcoming() {
  const host = document.getElementById("calUpcoming");
  const title = document.getElementById("calListTitle");
  if (title) title.textContent = calListTitle();
  if (!host) return;

  const items = filteredUpcoming();
  if (!items.length) {
    const empty =
      calSelectedDate != null
        ? "Нет сроков на эту дату"
        : calView === "week"
          ? "Нет сроков на этой неделе"
          : "Нет сроков в портфеле";
    host.innerHTML = '<div class="cal-empty">' + empty + "</div>";
    return;
  }

  const all = Array.isArray(upcoming) ? upcoming : [];
  host.innerHTML = items
    .map((u) => {
      const globalIndex = all.indexOf(u);
      return (
        '<div class="uprow" role="button" tabindex="0" onclick="openCalDeadline(' +
        globalIndex +
        ')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();openCalDeadline(' +
        globalIndex +
        ')}">' +
        '<div class="dl"><div class="dd">' +
        u.dd +
        '</div><div class="mm">' +
        u.mm +
        "</div></div>" +
        '<div class="ub"><div class="ut">' +
        u.t +
        '</div><div class="us">' +
        u.s +
        '</div></div><span class="lev ' +
        u.lev +
        '">' +
        String(u.lev || "").toUpperCase() +
        "</span></div>"
      );
    })
    .join("");
}

function renderMonthGrid() {
  const weekdays = document.getElementById("calWeekdays");
  const daysHost = document.getElementById("calDays");
  if (!weekdays || !daysHost) return;

  const asOf = calAsOf();
  const marks = calMarksMap();
  const todayIso = calToIso(asOf.year, asOf.month, asOf.today);
  let first = new Date(asOf.year, asOf.month - 1, 1).getDay();
  first = (first + 6) % 7;
  const dim = new Date(asOf.year, asOf.month, 0).getDate();

  weekdays.innerHTML = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"]
    .map((w) => '<div class="cwd">' + w + "</div>")
    .join("");

  let cells = "";
  for (let i = 0; i < first; i++) cells += '<div class="cday out"></div>';
  for (let d = 1; d <= dim; d++) {
    const iso = calToIso(asOf.year, asOf.month, d);
    const mark = marks[String(d)] || marks[d];
    const cls = [
      "cday",
      iso === todayIso ? "today" : "",
      iso === calSelectedDate ? "sel" : "",
      mark ? "marked" : "",
    ]
      .filter(Boolean)
      .join(" ");
    const dots = mark ? '<div class="cd"><i class="' + mark + '"></i></div>' : "";
    cells +=
      '<button type="button" class="' +
      cls +
      '" onclick="selectCalDay(\'' +
      iso +
      "')\">" +
      d +
      dots +
      "</button>";
  }
  daysHost.className = "calgrid";
  daysHost.innerHTML = cells;
}

function renderWeekGrid() {
  const weekdays = document.getElementById("calWeekdays");
  const daysHost = document.getElementById("calDays");
  if (!weekdays || !daysHost) return;

  const asOf = calAsOf();
  const todayIso = calToIso(asOf.year, asOf.month, asOf.today);
  const marksByIso = {};
  if (Array.isArray(upcoming)) {
    for (const item of upcoming) {
      const iso = upcomingDate(item);
      if (!marksByIso[iso] && item.lev) marksByIso[iso] = item.lev;
    }
  }

  weekdays.innerHTML = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"]
    .map((w) => '<div class="cwd">' + w + "</div>")
    .join("");

  daysHost.className = "calgrid calgrid-week";
  daysHost.innerHTML = calWeekDays()
    .map((day) => {
      const mark = marksByIso[day.iso];
      const cls = [
        "cday",
        day.iso === todayIso ? "today" : "",
        day.iso === calSelectedDate ? "sel" : "",
        mark ? "marked" : "",
      ]
        .filter(Boolean)
        .join(" ");
      const dots = mark ? '<div class="cd"><i class="' + mark + '"></i></div>' : "";
      return (
        '<button type="button" class="' +
        cls +
        '" onclick="selectCalDay(\'' +
        day.iso +
        "')\">" +
        day.day +
        dots +
        "</button>"
      );
    })
    .join("");
}

function renderCalendar() {
  const wrap = document.getElementById("calGridWrap");
  if (wrap) wrap.style.display = calView === "list" ? "none" : "";

  document.querySelectorAll(".calhead .seg").forEach((seg) => {
    seg.classList.toggle("on", seg.dataset.view === calView);
  });

  if (calView === "month") renderMonthGrid();
  else if (calView === "week") renderWeekGrid();

  renderCalUpcoming();
}
