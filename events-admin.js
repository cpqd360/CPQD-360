import { addDateDays, dateInputValue, dateTimeInputValues, saoPauloInstant } from "./events-date-utils.mjs";
import { isEventManagerProfile } from "./events-access.mjs";

const EVENT_FIELDS = "id,record_type,title,description,starts_at,ends_at,all_day,location,image_path,published,published_at,created_at,updated_at,source";
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const RECORD_LABELS = {
  event: "Evento",
  bridge: "Emenda de feriado",
  institutional_date: "Feriado / data institucional",
};

let client = null;
let currentProfile = null;
let listenersBound = false;
let operationBusy = false;
let currentImagePath = null;

const form = document.getElementById("event-admin-form");
const editId = document.getElementById("event-edit-id");
const feedback = document.getElementById("event-admin-feedback");
const status = document.getElementById("event-list-status");
const list = document.getElementById("event-admin-list");
const formHeading = document.getElementById("event-form-heading");
const saveButton = document.getElementById("event-save-button");
const cancelEditButton = document.getElementById("event-cancel-edit");
const allDayToggle = document.getElementById("event-all-day");
const imageInput = document.getElementById("event-image");
const imageCurrent = document.getElementById("event-image-current");
const imageRemoveButton = document.getElementById("event-image-remove");

function setFeedback(message, kind = "success") {
  feedback.textContent = message;
  feedback.className = `event-admin-feedback is-${kind}`;
  feedback.hidden = false;
}

function errorMessage(error) {
  const code = typeof error === "string" ? error : error?.message;
  const messages = {
    invalid_input: "Confira os campos do evento e tente novamente.",
    invalid_action: "A operação solicitada não é reconhecida.",
    permission_denied: "Sua conta não tem permissão ativa para administrar Eventos.",
    unauthenticated: "Sua sessão expirou. Entre novamente no painel.",
    authorization_unavailable: "Não foi possível verificar sua permissão agora. Tente novamente.",
    event_not_found: "Este evento não está mais disponível. Atualize a lista.",
    event_image_exists: "Este evento já possui uma imagem. Use a substituição para enviar outra.",
    event_image_not_found: "Não há imagem vinculada a este evento.",
    event_image_conflict: "A imagem foi alterada por outra operação. Atualize a lista.",
    image_too_large: "A imagem ultrapassa o limite de 5 MiB.",
    invalid_image_type: "Envie uma imagem JPG, PNG ou WebP com extensão e formato correspondentes.",
    invalid_image_signature: "O conteúdo do arquivo não corresponde a uma imagem válida.",
    image_upload_failed: "O evento foi salvo, mas o envio da imagem falhou. Você pode tentar novamente ao editar.",
    storage_unavailable: "O armazenamento de imagens está indisponível no momento.",
    events_operation_failed: "Não foi possível salvar o evento. Tente novamente.",
    operation_outcome_unknown: "Não foi possível confirmar o resultado. Atualize a lista antes de repetir.",
    event_not_found_or_hidden: "O evento não foi encontrado ou você não tem acesso a ele.",
  };
  return messages[code] || "Não foi possível concluir a operação. Verifique sua conexão e tente novamente.";
}

async function invoke(name, body) {
  const { data, error } = await client.functions.invoke(name, { body });
  if (error) {
    let code = error.message || "request_failed";
    if (error.context instanceof Response) {
      try {
        const payload = await error.context.clone().json();
        if (typeof payload?.error === "string") code = payload.error;
      } catch { /* exibe uma mensagem genérica sem conteúdo técnico */ }
    }
    throw new Error(code);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

function append(parent, tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  parent.appendChild(element);
  return element;
}

function formatPeriod(event) {
  const formatDate = value => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "medium" }).format(new Date(value));
  if (event.all_day) {
    const lastDay = new Date(new Date(event.ends_at).getTime() - 1).toISOString();
    const start = formatDate(event.starts_at);
    const end = formatDate(lastDay);
    return start === end ? `${start} · dia inteiro` : `${start} a ${end} · dia inteiro`;
  }
  const start = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "medium", timeStyle: "short" }).format(new Date(event.starts_at));
  const end = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "medium", timeStyle: "short" }).format(new Date(event.ends_at));
  return `${start} a ${end}`;
}

function setBusy(value) {
  operationBusy = value;
  saveButton.disabled = value;
  document.getElementById("event-list-refresh").disabled = value;
  saveButton.textContent = value ? "Salvando..." : (editId.value ? "Salvar alterações" : "Cadastrar evento");
}

function updateAllDayControls() {
  const allDay = allDayToggle.checked;
  document.querySelectorAll(".event-time-field").forEach(field => {
    field.hidden = allDay;
    field.querySelector("input").disabled = allDay;
  });
  if (allDay) {
    document.getElementById("event-start-time").value = "00:00";
    document.getElementById("event-end-time").value = "00:00";
  }
}

function resetForm() {
  form.reset();
  editId.value = "";
  currentImagePath = null;
  formHeading.textContent = "Cadastrar evento";
  saveButton.textContent = "Cadastrar evento";
  cancelEditButton.hidden = true;
  imageCurrent.hidden = true;
  imageCurrent.textContent = "";
  imageRemoveButton.hidden = true;
  document.getElementById("event-start-time").value = "09:00";
  document.getElementById("event-end-time").value = "10:00";
  const today = dateInputValue(new Date());
  document.getElementById("event-start-date").value = today;
  document.getElementById("event-end-date").value = today;
  updateAllDayControls();
}

function showCurrentImage(path) {
  currentImagePath = path || null;
  imageCurrent.hidden = !path;
  imageRemoveButton.hidden = !path;
  imageCurrent.textContent = path ? "Há uma imagem vinculada. Selecione um arquivo para substituí-la." : "";
}

function renderEvent(event) {
  const card = document.createElement("article");
  card.className = "event-admin-item";
  if (event.image_path) {
    const image = document.createElement("img");
    image.className = "event-admin-thumbnail";
    image.alt = `Imagem de ${event.title}`;
    image.loading = "lazy";
    image.src = client.storage.from("event-images").getPublicUrl(event.image_path).data.publicUrl;
    card.appendChild(image);
  }

  const content = document.createElement("div");
  content.className = "event-admin-item-content";
  const header = document.createElement("div");
  header.className = "event-admin-item-title-row";
  append(header, "h5", "", event.title);
  append(header, "span", `event-admin-state ${event.published ? "is-published" : "is-draft"}`, event.published ? "Publicado" : "Rascunho");
  content.appendChild(header);
  append(content, "p", "event-admin-meta", `${RECORD_LABELS[event.record_type] || "Evento"} · ${formatPeriod(event)}`);
  if (event.location) append(content, "p", "event-admin-meta", `Local: ${event.location}`);
  if (event.description) append(content, "p", "event-admin-description", event.description);

  const actions = document.createElement("div");
  actions.className = "event-admin-item-actions";
  const edit = append(actions, "button", "btn-secondary", "Editar");
  edit.type = "button";
  edit.addEventListener("click", () => beginEdit(event));
  const publication = append(actions, "button", "btn-secondary", event.published ? "Despublicar" : "Publicar");
  publication.type = "button";
  publication.addEventListener("click", () => changePublication(event));
  const remove = append(actions, "button", "btn-danger", "Excluir");
  remove.type = "button";
  remove.addEventListener("click", () => deleteEvent(event));
  content.appendChild(actions);
  card.appendChild(content);
  return card;
}

async function loadEvents() {
  if (!isEventManagerProfile(currentProfile)) {
    status.textContent = "Seu perfil não tem acesso administrativo a Eventos.";
    list.replaceChildren();
    form.hidden = true;
    return;
  }
  status.textContent = "Carregando eventos...";
  list.setAttribute("aria-busy", "true");
  try {
    const { data, error } = await client.from("events").select(EVENT_FIELDS).order("starts_at", { ascending: true });
    if (error) throw error;
    const records = data || [];
    list.replaceChildren();
    if (!records.length) {
      status.textContent = "Ainda não há eventos cadastrados.";
      append(list, "p", "events-empty", "Use o formulário para cadastrar o primeiro evento ou data institucional.");
      return;
    }
    status.textContent = `${records.length} ${records.length === 1 ? "registro" : "registros"}.`;
    records.forEach(event => list.appendChild(renderEvent(event)));
  } catch (error) {
    console.error("Falha ao consultar Eventos no painel.", error?.code || "request_failed");
    status.textContent = "Não foi possível carregar os eventos. Tente novamente.";
    list.replaceChildren();
    const retry = append(list, "button", "btn-secondary", "Tentar novamente");
    retry.type = "button";
    retry.addEventListener("click", loadEvents);
  } finally {
    list.removeAttribute("aria-busy");
  }
}

function beginEdit(event) {
  editId.value = event.id;
  document.getElementById("event-record-type").value = event.record_type;
  document.getElementById("event-title").value = event.title;
  document.getElementById("event-location").value = event.location || "";
  document.getElementById("event-description").value = event.description || "";
  allDayToggle.checked = Boolean(event.all_day);
  if (event.all_day) {
    document.getElementById("event-start-date").value = dateInputValue(event.starts_at);
    const endLastDay = new Date(`${dateInputValue(new Date(new Date(event.ends_at).getTime() - 1).toISOString())}T12:00:00Z`);
    document.getElementById("event-end-date").value = addDateDays(endLastDay.toISOString().slice(0, 10), 0);
  } else {
    const start = dateTimeInputValues(event.starts_at);
    const end = dateTimeInputValues(event.ends_at);
    document.getElementById("event-start-date").value = start.date;
    document.getElementById("event-start-time").value = start.time;
    document.getElementById("event-end-date").value = end.date;
    document.getElementById("event-end-time").value = end.time;
  }
  updateAllDayControls();
  imageInput.value = "";
  showCurrentImage(event.image_path);
  formHeading.textContent = "Editar evento";
  saveButton.textContent = "Salvar alterações";
  cancelEditButton.hidden = false;
  form.scrollIntoView({ behavior: "smooth", block: "start" });
}

function collectValues() {
  const allDay = allDayToggle.checked;
  const startDate = document.getElementById("event-start-date").value;
  const endDate = document.getElementById("event-end-date").value;
  const startTime = document.getElementById("event-start-time").value || "00:00";
  const endTime = document.getElementById("event-end-time").value || "00:00";
  const startsAt = saoPauloInstant(startDate, allDay ? "00:00" : startTime);
  const endBoundary = allDay ? addDateDays(endDate, 1) : endDate;
  const endsAt = saoPauloInstant(endBoundary, allDay ? "00:00" : endTime);
  if (new Date(endsAt) <= new Date(startsAt)) throw new Error("invalid_input");
  return {
    record_type: document.getElementById("event-record-type").value,
    title: document.getElementById("event-title").value.trim(),
    description: document.getElementById("event-description").value.trim() || null,
    location: document.getElementById("event-location").value.trim() || null,
    starts_at: startsAt,
    ends_at: endsAt,
    all_day: allDay,
  };
}

async function uploadImage(eventId, action, file) {
  const body = new FormData();
  body.append("action", action);
  body.append("event_id", eventId);
  if (file) body.append("file", file);
  return invoke("manage-event-image", body);
}

async function saveEvent(submitEvent) {
  submitEvent.preventDefault();
  if (operationBusy || !isEventManagerProfile(currentProfile)) return;
  const file = imageInput.files?.[0] || null;
  if (file && file.size > MAX_IMAGE_BYTES) {
    setFeedback("A imagem ultrapassa o limite de 5 MiB.", "error");
    return;
  }
  setBusy(true);
  try {
    const values = collectValues();
    let result;
    let operationMessage;
    if (editId.value) {
      result = await invoke("manage-events", { action: "update", id: editId.value, ...values });
      operationMessage = "Alterações do evento salvas.";
    } else {
      result = await invoke("manage-events", { action: "create", ...values });
      operationMessage = "Evento cadastrado como rascunho.";
    }

    if (file) {
      const action = result.event.image_path ? "replace" : "upload";
      try {
        await uploadImage(result.event.id, action, file);
      } catch (error) {
        resetForm();
        await loadEvents();
        setFeedback(`${operationMessage} ${errorMessage(error)}`, "error");
        return;
      }
    }
    resetForm();
    await loadEvents();
    setFeedback(operationMessage, "success");
  } catch (error) {
    setFeedback(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

async function changePublication(event) {
  if (operationBusy) return;
  setBusy(true);
  try {
    const action = event.published ? "unpublish" : "publish";
    await invoke("manage-events", { action, id: event.id });
    await loadEvents();
    setFeedback(event.published ? "Evento despublicado." : "Evento publicado no calendário.", "success");
  } catch (error) {
    setFeedback(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

async function deleteEvent(event) {
  if (operationBusy || !window.confirm(`Excluir “${event.title}”? Essa ação não pode ser desfeita.`)) return;
  setBusy(true);
  try {
    const result = await invoke("manage-events", { action: "delete", id: event.id });
    if (editId.value === event.id) resetForm();
    await loadEvents();
    setFeedback(result.imageCleanupPending
      ? "Evento excluído. A limpeza da imagem ficou pendente e será necessário verificar o armazenamento."
      : "Evento e imagem vinculada excluídos.", result.imageCleanupPending ? "error" : "success");
  } catch (error) {
    setFeedback(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

async function removeImage() {
  if (!editId.value || !currentImagePath || operationBusy) return;
  if (!window.confirm("Remover a imagem deste evento?")) return;
  setBusy(true);
  try {
    const result = await uploadImage(editId.value, "delete", null);
    showCurrentImage(null);
    imageInput.value = "";
    await loadEvents();
    setFeedback(result.imageCleanupPending ? "Imagem desvinculada; a limpeza no armazenamento ficou pendente." : "Imagem removida.", result.imageCleanupPending ? "error" : "success");
  } catch (error) {
    setFeedback(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

function bindListeners() {
  if (listenersBound) return;
  listenersBound = true;
  form.addEventListener("submit", saveEvent);
  allDayToggle.addEventListener("change", updateAllDayControls);
  cancelEditButton.addEventListener("click", resetForm);
  imageRemoveButton.addEventListener("click", removeImage);
  document.getElementById("event-list-refresh").addEventListener("click", loadEvents);
  resetForm();
}

export function initializeEventsAdmin(supabaseClient, profile) {
  client = supabaseClient;
  currentProfile = profile;
  bindListeners();
  if (!isEventManagerProfile(currentProfile)) {
    form.hidden = true;
    setFeedback("Seu perfil não tem permissão administrativa para Eventos.", "error");
    loadEvents();
    return;
  }
  form.hidden = false;
  loadEvents();
}
