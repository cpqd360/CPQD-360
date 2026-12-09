import { supabase, supabaseReady } from "./supabase/client.js";
import {
  addDateDays,
  eventCoversDate,
  eventDateRange,
  localDateKey,
  saoPauloInstant,
  shiftCalendarMonth,
} from "./events-date-utils.mjs";

const EVENT_FIELDS = "id,record_type,title,description,starts_at,ends_at,all_day,location,image_path,published,published_at,source";
const SP_TIME_ZONE = "America/Sao_Paulo";
const currentUtcYear = new Date().getUTCFullYear();
const monthNames = Array.from({ length: 12 }, (_, month) =>
  new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: SP_TIME_ZONE }).format(new Date(Date.UTC(currentUtcYear, month, 1, 12)))
);
const weekdays = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];
const typeLabels = {
  event: "Evento",
  bridge: "Emenda / ponte",
  institutional_date: "Feriado / data institucional",
};
const typeClasses = {
  event: "event-kind-event",
  bridge: "event-kind-bridge",
  institutional_date: "event-kind-holiday",
};

const status = document.getElementById("events-public-status");
const monthlyCalendar = document.getElementById("monthly-calendar");
const monthlyScroll = document.getElementById("monthly-calendar-scroll");
const annualCalendar = document.getElementById("annual-calendar");
const yearLabel = document.getElementById("calendar-year");
const periodLabel = document.getElementById("calendar-period");
const monthTitle = document.getElementById("event-month-title");
const monthNote = document.getElementById("event-month-note");
const eventList = document.getElementById("public-event-list");
const typeFilter = document.getElementById("event-type-filter");
const monthViewButton = document.getElementById("calendar-view-month");
const yearViewButton = document.getElementById("calendar-view-year");
const detailsDialog = document.getElementById("event-details-dialog");
const detailsContent = document.getElementById("event-details-content");

let events = [];
const initialToday = localDateKey(new Date());
const [initialYear, initialMonth] = initialToday.split("-").map(Number);
let selectedYear = initialYear;
let selectedMonth = initialMonth - 1;
let selectedDate = initialToday;
let viewMode = "month";
let loadRequestId = 0;

function monthStartKey(year, month) {
  return `${year}-${String(month + 1).padStart(2, "0")}-01`;
}

function monthEndKey(year, month) {
  const next = new Date(Date.UTC(year, month + 1, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

function monthEvents(month) {
  const start = monthStartKey(selectedYear, month);
  const end = monthEndKey(selectedYear, month);
  return events.filter(event => {
    const range = eventDateRange(event);
    return range.start < end && range.last >= start;
  });
}

function dateText(value, options = {}) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: SP_TIME_ZONE, ...options }).format(new Date(value));
}

function eventPeriodText(event) {
  if (event.all_day) {
    const start = dateText(event.starts_at, { dateStyle: "long" });
    const lastInstant = new Date(new Date(event.ends_at).getTime() - 1).toISOString();
    const last = dateText(lastInstant, { dateStyle: "long" });
    return start === last ? `${start} · dia inteiro` : `${start} a ${last} · dia inteiro`;
  }
  const startDate = dateText(event.starts_at, { dateStyle: "long" });
  const endDate = dateText(event.ends_at, { dateStyle: "long" });
  const startTime = dateText(event.starts_at, { hour: "2-digit", minute: "2-digit" });
  const endTime = dateText(event.ends_at, { hour: "2-digit", minute: "2-digit" });
  return startDate === endDate
    ? `${startDate} · ${startTime}–${endTime}`
    : `${startDate} ${startTime} a ${endDate} ${endTime}`;
}

function eventChipText(event) {
  if (event.all_day) return `Dia inteiro · ${event.title}`;
  const time = dateText(event.starts_at, { hour: "2-digit", minute: "2-digit" });
  return `${time} · ${event.title}`;
}

function eventStatus(event) {
  return new Date(event.ends_at).getTime() < Date.now() ? "Encerrado" : "Próximo";
}

function appendText(parent, tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = value;
  parent.appendChild(element);
  return element;
}

function filteredEvents(source) {
  const type = typeFilter.value;
  return source.filter(event => type === "all" || event.record_type === type);
}

function openEventDetails(event) {
  detailsContent.replaceChildren();
  const labels = document.createElement("div");
  labels.className = "public-event-labels";
  appendText(labels, "span", `event-type-pill ${typeClasses[event.record_type] || ""}`, typeLabels[event.record_type] || "Evento");
  appendText(labels, "span", `event-status-pill ${eventStatus(event) === "Encerrado" ? "is-past" : "is-upcoming"}`, eventStatus(event));
  if (event.published === false) appendText(labels, "span", "event-draft-pill", "Rascunho");
  detailsContent.appendChild(labels);
  appendText(detailsContent, "p", "event-details-period", eventPeriodText(event));
  if (event.location) appendText(detailsContent, "p", "event-details-location", `Local: ${event.location}`);
  if (event.description) appendText(detailsContent, "p", "event-details-description", event.description);
  if (event.image_path) {
    const image = document.createElement("img");
    image.className = "event-details-image";
    image.alt = `Imagem de ${event.title}`;
    image.src = supabase.storage.from("event-images").getPublicUrl(event.image_path).data.publicUrl;
    detailsContent.appendChild(image);
  }
  document.getElementById("event-details-title").textContent = event.title;
  if (typeof detailsDialog.showModal === "function") detailsDialog.showModal();
  else detailsDialog.setAttribute("open", "");
}

function renderEventCard(event) {
  const card = document.createElement("article");
  card.className = `public-event-card ${typeClasses[event.record_type] || ""}`;
  const content = document.createElement("div");
  content.className = "public-event-content";
  const labels = document.createElement("div");
  labels.className = "public-event-labels";
  appendText(labels, "span", `event-type-pill ${typeClasses[event.record_type] || ""}`, typeLabels[event.record_type] || "Evento");
  appendText(labels, "span", `event-status-pill ${eventStatus(event) === "Encerrado" ? "is-past" : "is-upcoming"}`, eventStatus(event));
  if (event.published === false) appendText(labels, "span", "event-draft-pill", "Rascunho");
  content.appendChild(labels);
  appendText(content, "h3", "public-event-title", event.title);
  appendText(content, "p", "public-event-period", eventPeriodText(event));
  if (event.location) appendText(content, "p", "public-event-location", `Local: ${event.location}`);
  if (event.description) appendText(content, "p", "public-event-description", event.description);
  const details = appendText(content, "button", "event-details-button", "Ver detalhes");
  details.type = "button";
  details.addEventListener("click", () => openEventDetails(event));
  if (event.image_path) {
    const image = document.createElement("img");
    image.className = "public-event-image";
    image.loading = "lazy";
    image.alt = `Imagem do evento ${event.title}`;
    image.src = supabase.storage.from("event-images").getPublicUrl(event.image_path).data.publicUrl;
    card.appendChild(image);
  }
  card.appendChild(content);
  return card;
}

function chooseDay(dateKey) {
  selectedDate = dateKey;
  const [year, month] = dateKey.split("-").map(Number);
  if (year !== selectedYear) {
    selectedYear = year;
    selectedMonth = month - 1;
    loadYear();
    return;
  }
  selectedMonth = month - 1;
  renderCalendar();
  updateMonthHeading();
  renderEventList();
}

function renderMonthCalendar() {
  monthlyCalendar.replaceChildren();
  const today = localDateKey(new Date());
  const weekdaysRow = document.createElement("div");
  weekdaysRow.className = "month-weekdays";
  weekdaysRow.setAttribute("role", "row");
  weekdays.forEach(day => {
    const heading = appendText(weekdaysRow, "div", "month-weekday", day);
    heading.setAttribute("role", "columnheader");
  });
  monthlyCalendar.appendChild(weekdaysRow);

  const monthItems = monthEvents(selectedMonth);
  const firstWeekday = (new Date(Date.UTC(selectedYear, selectedMonth, 1)).getUTCDay() + 6) % 7;
  for (let blank = 0; blank < firstWeekday; blank += 1) {
    const empty = document.createElement("div");
    empty.className = "month-day month-day-empty";
    empty.setAttribute("role", "gridcell");
    monthlyCalendar.appendChild(empty);
  }

  const daysInMonth = new Date(Date.UTC(selectedYear, selectedMonth + 1, 0)).getUTCDate();
  for (let day = 1; day <= daysInMonth; day += 1) {
    const key = `${selectedYear}-${String(selectedMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const dayEvents = filteredEvents(monthItems.filter(event => eventCoversDate(event, key)));
    const cell = document.createElement("section");
    cell.className = `month-day${today === key ? " is-today" : ""}${selectedDate === key ? " is-selected" : ""}${dayEvents.length ? " has-events" : ""}`;
    cell.setAttribute("role", "gridcell");
    cell.setAttribute("aria-label", `${day} de ${monthNames[selectedMonth]} de ${selectedYear}${today === key ? ", hoje" : ""}, ${dayEvents.length} ${dayEvents.length === 1 ? "evento" : "eventos"}`);

    const dayHeading = document.createElement("div");
    dayHeading.className = "month-day-heading";
    const dayButton = appendText(dayHeading, "button", "month-day-number", String(day));
    dayButton.type = "button";
    dayButton.setAttribute("aria-label", `Consultar ${day} de ${monthNames[selectedMonth]} de ${selectedYear}`);
    if (today === key) appendText(dayHeading, "span", "today-label", "Hoje");
    dayButton.addEventListener("click", () => chooseDay(key));
    cell.appendChild(dayHeading);

    const itemList = document.createElement("div");
    itemList.className = "month-day-events";
    dayEvents.forEach(event => {
      const chip = appendText(itemList, "button", `month-event-chip ${typeClasses[event.record_type] || "event-kind-event"}`, eventChipText(event));
      chip.type = "button";
      chip.title = `${typeLabels[event.record_type] || "Evento"}: ${event.title} · ${eventPeriodText(event)}`;
      chip.setAttribute("aria-label", `${typeLabels[event.record_type] || "Evento"}: ${event.title}, ${eventPeriodText(event)}. Abrir detalhes.`);
      chip.addEventListener("click", () => openEventDetails(event));
    });
    if (dayEvents.length > 3) {
      const more = appendText(itemList, "button", "month-day-more", `+ ${dayEvents.length - 3} eventos`);
      more.type = "button";
      more.addEventListener("click", () => chooseDay(key));
    }
    cell.appendChild(itemList);
    cell.addEventListener("click", event => {
      if (event.target.closest("button")) return;
      chooseDay(key);
    });
    monthlyCalendar.appendChild(cell);
  }
}

function renderAnnualCalendar() {
  annualCalendar.replaceChildren();
  const today = localDateKey(new Date());
  for (let month = 0; month < 12; month += 1) {
    const monthCard = document.createElement("section");
    monthCard.className = `calendar-month${selectedMonth === month && !selectedDate ? " is-selected" : ""}`;
    monthCard.setAttribute("aria-label", `${monthNames[month]} de ${selectedYear}`);
    const monthButton = document.createElement("button");
    monthButton.type = "button";
    monthButton.className = "calendar-month-select";
    monthButton.setAttribute("aria-label", `Consultar ${monthNames[month]} de ${selectedYear}`);
    monthButton.addEventListener("click", () => {
      selectedMonth = month;
      selectedDate = null;
      renderCalendar();
      updateMonthHeading();
      renderEventList();
    });
    const monthItems = monthEvents(month);
    appendText(monthButton, "span", "calendar-month-name", monthNames[month]);
    appendText(monthButton, "span", "calendar-month-count", `${monthItems.length} ${monthItems.length === 1 ? "evento" : "eventos"}`);
    monthCard.appendChild(monthButton);

    const grid = document.createElement("div");
    grid.className = "calendar-day-grid";
    weekdays.forEach(day => appendText(grid, "span", "calendar-weekday", day));
    const firstWeekday = (new Date(Date.UTC(selectedYear, month, 1)).getUTCDay() + 6) % 7;
    for (let blank = 0; blank < firstWeekday; blank += 1) appendText(grid, "span", "calendar-day calendar-day-empty", "");
    const daysInMonth = new Date(Date.UTC(selectedYear, month + 1, 0)).getUTCDate();
    for (let day = 1; day <= daysInMonth; day += 1) {
      const key = `${selectedYear}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const dayEvents = filteredEvents(monthItems.filter(event => eventCoversDate(event, key)));
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = `calendar-day${dayEvents.length ? " has-events" : ""}${today === key ? " is-today" : ""}${selectedDate === key ? " is-selected" : ""}`;
      cell.textContent = String(day);
      cell.setAttribute("aria-label", `${day} de ${monthNames[month]}, ${dayEvents.length} eventos${today === key ? ", hoje" : ""}`);
      if (dayEvents.length) {
        const types = [...new Set(dayEvents.map(event => typeClasses[event.record_type] || "event-kind-event"))];
        const dots = document.createElement("span");
        dots.className = "calendar-day-dots";
        types.forEach(type => appendText(dots, "span", `calendar-day-dot ${type}`, ""));
        dots.setAttribute("aria-hidden", "true");
        cell.appendChild(dots);
      }
      cell.addEventListener("click", () => {
        selectedMonth = month;
        chooseDay(key);
      });
      grid.appendChild(cell);
    }
    monthCard.appendChild(grid);
    calendarAppend(monthCard);
  }
}

function calendarAppend(monthCard) {
  annualCalendar.appendChild(monthCard);
}

function renderCalendar() {
  yearLabel.textContent = String(selectedYear);
  periodLabel.textContent = `${monthNames[selectedMonth]} ${selectedYear}`;
  const annualMode = viewMode === "year";
  monthlyScroll.hidden = annualMode;
  annualCalendar.hidden = !annualMode;
  monthViewButton.setAttribute("aria-pressed", String(!annualMode));
  yearViewButton.setAttribute("aria-pressed", String(annualMode));
  if (annualMode) renderAnnualCalendar();
  else renderMonthCalendar();
}

function updateMonthHeading() {
  monthTitle.textContent = selectedDate
    ? `Eventos de ${dateText(`${selectedDate}T12:00:00`, { dateStyle: "long" })}`
    : `Eventos de ${monthNames[selectedMonth]} de ${selectedYear}`;
  monthNote.textContent = selectedDate
    ? "Eventos programados para a data selecionada. Selecione um item para ver todos os detalhes."
    : "Todos os eventos visíveis deste mês. Selecione uma data para filtrar.";
}

function renderEventList() {
  eventList.replaceChildren();
  const source = selectedDate
    ? events.filter(event => eventCoversDate(event, selectedDate))
    : monthEvents(selectedMonth);
  const visible = filteredEvents(source);
  if (!visible.length) {
    appendText(eventList, "p", "events-empty", selectedDate
      ? "Não há eventos nesta data com a categoria selecionada."
      : "Não há eventos neste mês com a categoria selecionada.");
    return;
  }
  visible.forEach(event => eventList.appendChild(renderEventCard(event)));
}

function navigateMonth(offset) {
  const next = shiftCalendarMonth(selectedYear, selectedMonth, offset);
  const yearChanged = next.year !== selectedYear;
  selectedYear = next.year;
  selectedMonth = next.month;
  selectedDate = null;
  if (yearChanged) {
    loadYear();
    return;
  }
  renderCalendar();
  updateMonthHeading();
  renderEventList();
}

function goToToday() {
  const today = localDateKey(new Date());
  const [year, month] = today.split("-").map(Number);
  const yearChanged = year !== selectedYear;
  selectedYear = year;
  selectedMonth = month - 1;
  selectedDate = today;
  if (yearChanged) {
    loadYear();
    return;
  }
  renderCalendar();
  updateMonthHeading();
  renderEventList();
}

async function loadYear() {
  const requestId = ++loadRequestId;
  status.textContent = "Carregando eventos...";
  status.className = "events-feedback";
  monthlyCalendar.setAttribute("aria-busy", "true");
  try {
    if (!supabaseReady) throw new Error("supabase_not_configured");
    const start = saoPauloInstant(`${selectedYear}-01-01`);
    const end = saoPauloInstant(`${selectedYear + 1}-01-01`);
    const { data, error } = await supabase.from("events").select(EVENT_FIELDS)
      .lt("starts_at", end).gt("ends_at", start).order("starts_at", { ascending: true });
    if (error) throw error;
    if (requestId !== loadRequestId) return;
    events = data || [];
    renderCalendar();
    updateMonthHeading();
    renderEventList();
    status.textContent = events.length
      ? `${events.length} ${events.length === 1 ? "registro disponível" : "registros disponíveis"} em ${selectedYear}.`
      : `Nenhum evento disponível para ${selectedYear}.`;
    status.className = "events-feedback is-success";
  } catch (error) {
    if (requestId !== loadRequestId) return;
    console.error("Não foi possível carregar o calendário de Eventos.", error?.code || "request_failed");
    events = [];
    monthlyCalendar.replaceChildren();
    annualCalendar.replaceChildren();
    eventList.replaceChildren();
    appendText(eventList, "p", "events-empty", "Não foi possível carregar os eventos. Verifique a conexão e tente novamente.");
    status.textContent = !supabaseReady
      ? "Calendário indisponível: a configuração compartilhada do Supabase não está carregada."
      : "Falha ao consultar o calendário. Verifique a conexão e tente novamente.";
    status.className = "events-feedback is-error";
  } finally {
    if (requestId === loadRequestId) monthlyCalendar.removeAttribute("aria-busy");
  }
}

function scheduleTodayRefresh() {
  const nextDay = addDateDays(localDateKey(new Date()), 1);
  const nextMidnight = Date.parse(saoPauloInstant(nextDay));
  const wait = Math.max(1000, nextMidnight - Date.now() + 250);
  window.setTimeout(() => {
    renderCalendar();
    scheduleTodayRefresh();
  }, wait);
}

document.getElementById("calendar-previous-year").addEventListener("click", () => {
  selectedYear -= 1;
  selectedDate = null;
  loadYear();
});
document.getElementById("calendar-next-year").addEventListener("click", () => {
  selectedYear += 1;
  selectedDate = null;
  loadYear();
});
document.getElementById("calendar-previous-month").addEventListener("click", () => navigateMonth(-1));
document.getElementById("calendar-next-month").addEventListener("click", () => navigateMonth(1));
document.getElementById("calendar-today").addEventListener("click", goToToday);
monthViewButton.addEventListener("click", () => { viewMode = "month"; renderCalendar(); });
yearViewButton.addEventListener("click", () => { viewMode = "year"; renderCalendar(); });
typeFilter.addEventListener("change", () => {
  renderCalendar();
  renderEventList();
});
document.getElementById("event-details-close").addEventListener("click", () => {
  if (typeof detailsDialog.close === "function") detailsDialog.close();
  else detailsDialog.removeAttribute("open");
});
detailsDialog.addEventListener("click", event => {
  if (event.target === detailsDialog) {
    if (typeof detailsDialog.close === "function") detailsDialog.close();
    else detailsDialog.removeAttribute("open");
  }
});

renderCalendar();
updateMonthHeading();
loadYear();
scheduleTodayRefresh();
