import { supabase, supabaseReady } from "./supabase/client.js";

const status = document.querySelector(".mobile-upcoming-status");
const list = document.querySelector(".mobile-upcoming-list");
if (status && list) {
  if (!supabaseReady) {
    status.textContent = "A agenda estará disponível quando a conexão do campus estiver configurada.";
  } else {
    const now = new Date().toISOString();
    const { data, error } = await supabase.from("events")
      .select("id,title,record_type,starts_at,ends_at,all_day,location")
      .eq("published", true).gte("ends_at", now).order("starts_at", { ascending: true }).limit(3);
    if (error) {
      status.textContent = "Não foi possível carregar a agenda agora.";
    } else if (!data?.length) {
      status.textContent = "Não há próximos eventos publicados.";
    } else {
      status.remove();
      const formatDate = value => new Intl.DateTimeFormat("pt-BR", {
        day: "numeric", month: "short", ...(value.all_day ? {} : { hour: "2-digit", minute: "2-digit" }),
        timeZone: "America/Sao_Paulo",
      }).format(new Date(value.starts_at));
      for (const event of data) {
        const card = document.createElement("a");
        card.className = "mobile-upcoming-card";
        card.href = "eventos.html";
        const date = document.createElement("span");
        date.className = `mobile-event-date event-kind-${event.record_type}`;
        date.textContent = formatDate(event);
        const details = document.createElement("span");
        details.className = "mobile-event-details";
        const title = document.createElement("strong");
        title.textContent = event.title;
        const meta = document.createElement("small");
        meta.textContent = [event.location, event.all_day ? "Dia inteiro" : ""].filter(Boolean).join(" · ");
        details.append(title, meta);
        card.append(date, details);
        list.append(card);
      }
    }
  }
}
