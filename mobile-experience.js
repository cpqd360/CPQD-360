(() => {
  const path = location.pathname.split("/").pop() || "index.html";
  const active = path === "mapa.html" ? "mapa"
    : path === "eventos.html" ? "eventos"
      : path === "servicos.html" ? "servicos"
        : path === "index.html" ? "inicio" : "mais";
  const icon = (name) => ({
    inicio: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
    mapa: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15m6-12v15"/>',
    eventos: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
    servicos: '<path d="M4 7h16l-1 13H5L4 7Z"/><path d="M9 8V5a3 3 0 0 1 6 0v3M8 12h8"/>',
    mais: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  })[name];
  const links = [
    ["inicio", "Início", "index.html"], ["mapa", "Mapa", "mapa.html"],
    ["eventos", "Eventos", "eventos.html"], ["servicos", "Serviços", "servicos.html"],
  ];
  const nav = document.createElement("nav");
  nav.className = "mobile-tabbar";
  nav.setAttribute("aria-label", "Navegação mobile");
  nav.innerHTML = links.map(([key, label, href]) => `
    <a class="mobile-tab${active === key ? " is-active" : ""}" href="${href}"${active === key ? ' aria-current="page"' : ""}>
      <svg viewBox="0 0 24 24" aria-hidden="true">${icon(key)}</svg><span>${label}</span>
    </a>`).join("") + `
    <button type="button" class="mobile-tab mobile-more${active === "mais" ? " is-active" : ""}" aria-expanded="false" aria-controls="mobile-more-menu">
      <svg viewBox="0 0 24 24" aria-hidden="true">${icon("mais")}</svg><span>Mais</span>
    </button>`;
  const more = document.createElement("div");
  more.id = "mobile-more-menu";
  more.className = "mobile-more-menu";
  more.hidden = true;
  more.setAttribute("aria-label", "Mais opções");
  more.innerHTML = `
    <a href="cardapios.html"><span class="mobile-more-icon">☰</span><span>Cardápios</span></a>
    <a href="formulario.html"><span class="mobile-more-icon">✎</span><span>Compartilhar ideias</span></a>
    <a href="admin.html"><span class="mobile-more-icon">♙</span><span>Área administrativa</span></a>
    <a href="index.html#home-purpose"><span class="mobile-more-icon">ⓘ</span><span>Sobre o CPQD 360</span></a>`;
  document.body.append(nav, more);
  const moreButton = nav.querySelector(".mobile-more");
  moreButton.addEventListener("click", () => {
    const open = more.hidden;
    more.hidden = !open;
    moreButton.setAttribute("aria-expanded", String(open));
  });
  document.addEventListener("click", event => {
    if (!nav.contains(event.target) && !more.contains(event.target)) {
      more.hidden = true;
      moreButton.setAttribute("aria-expanded", "false");
    }
  });

  if (path === "index.html") {
    const main = document.querySelector(".home-main");
    const purpose = document.querySelector(".home-purpose");
    if (main && purpose) {
      purpose.id = "home-purpose";
      const welcome = document.createElement("section");
      welcome.className = "mobile-home-dashboard";
      welcome.setAttribute("aria-label", "Atalhos e próximos eventos");
      welcome.innerHTML = `
        <div class="mobile-shortcuts">
          <a class="mobile-shortcut shortcut-map" href="mapa.html"><span class="shortcut-icon">⌖</span><span><strong>Mapa do campus</strong><small>Prédios e localizações</small></span><b aria-hidden="true">›</b></a>
          <a class="mobile-shortcut shortcut-events" href="eventos.html"><span class="shortcut-icon">▦</span><span><strong>Eventos</strong><small>Agenda e datas institucionais</small></span><b aria-hidden="true">›</b></a>
          <a class="mobile-shortcut shortcut-services" href="servicos.html"><span class="shortcut-icon">▤</span><span><strong>Serviços</strong><small>Comodidades do campus</small></span><b aria-hidden="true">›</b></a>
          <a class="mobile-shortcut shortcut-menu" href="cardapios.html"><span class="shortcut-icon">☰</span><span><strong>Cardápios</strong><small>Consulte as opções publicadas</small></span><b aria-hidden="true">›</b></a>
        </div>
        <section class="mobile-upcoming" aria-labelledby="mobile-upcoming-title"><div class="mobile-section-heading"><div><span class="mobile-eyebrow">Fique por dentro</span><h2 id="mobile-upcoming-title">Próximos eventos</h2></div><a href="eventos.html">Ver agenda</a></div><p class="mobile-upcoming-status" role="status">Carregando eventos publicados…</p><div class="mobile-upcoming-list"></div></section>`;
      purpose.before(welcome);
    }
  }

  if (path === "mapa.html") {
    const sidebar = document.querySelector(".map-sidebar");
    const sidebarContent = document.getElementById("map-sidebar-content");
    const sidebarToggle = document.getElementById("sidebar-toggle");
    const legend = document.querySelector(".map-legend");
    const sheet = document.getElementById("mobile-map-sheet");
    if (sidebar && sidebarContent && sidebarToggle && legend) {
      document.body.classList.add("mobile-map-ui-ready");
      const controls = document.createElement("nav");
      controls.className = "mobile-map-controls";
      controls.setAttribute("aria-label", "Controles do mapa");
      controls.innerHTML = `
        <button type="button" class="mobile-map-control" aria-controls="map-sidebar-content" aria-expanded="false">Filtros</button>
        <button type="button" class="mobile-map-control" aria-controls="mobile-map-legend" aria-expanded="false">Legenda</button>`;
      const [filtersButton, legendButton] = controls.querySelectorAll(".mobile-map-control");
      document.querySelector(".map-section")?.append(controls);

      const filterHeader = document.createElement("div");
      filterHeader.className = "mobile-map-panel-head";
      filterHeader.innerHTML = `<strong>Filtros do mapa</strong><button type="button" class="mobile-map-panel-close" aria-label="Fechar filtros">Fechar</button>`;
      sidebarContent.prepend(filterHeader);

      legend.id = "mobile-map-legend";
      const legendHeader = document.createElement("div");
      legendHeader.className = "mobile-map-panel-head mobile-map-legend-head";
      legendHeader.innerHTML = `<strong>Legenda</strong><button type="button" class="mobile-map-panel-close" aria-label="Fechar legenda">Fechar</button>`;
      legend.prepend(legendHeader);

      const filtersOpen = () => !sidebar.classList.contains("collapsed");
      const legendOpen = () => legend.classList.contains("mobile-panel-open");
      const closeFilters = () => {
        if (filtersOpen()) sidebarToggle.click();
        sidebar.classList.remove("mobile-panel-open");
        filtersButton.setAttribute("aria-expanded", "false");
      };
      const closeLegend = () => {
        legend.classList.remove("mobile-panel-open");
        legendButton.setAttribute("aria-expanded", "false");
      };
      const openFilters = () => {
        closeLegend();
        if (!filtersOpen()) sidebarToggle.click();
        sidebar.classList.add("mobile-panel-open");
        filtersButton.setAttribute("aria-expanded", "true");
      };
      const openLegend = () => {
        closeFilters();
        legend.classList.add("mobile-panel-open");
        legendButton.setAttribute("aria-expanded", "true");
      };

      filtersButton.addEventListener("click", () => filtersOpen() ? closeFilters() : openFilters());
      legendButton.addEventListener("click", () => legendOpen() ? closeLegend() : openLegend());
      filterHeader.querySelector(".mobile-map-panel-close").addEventListener("click", closeFilters);
      legendHeader.querySelector(".mobile-map-panel-close").addEventListener("click", closeLegend);
      document.addEventListener("pointerdown", event => {
        if (!window.matchMedia("(max-width: 768px)").matches) return;
        if (controls.contains(event.target) || sidebar.contains(event.target) || legend.contains(event.target)) return;
        closeFilters();
        closeLegend();
      });
    }
    if (sheet) {
      const content = sheet.querySelector(".mobile-map-sheet-content");
      const close = sheet.querySelector(".mobile-map-sheet-close");
      const toggle = sheet.querySelector(".mobile-map-sheet-toggle");
      const closeSheet = () => {
        sheet.hidden = true;
        sheet.classList.remove("is-expanded");
        document.dispatchEvent(new CustomEvent("cpqd-mobile-map-close"));
      };
      close.addEventListener("click", closeSheet);
      toggle.addEventListener("click", () => sheet.classList.toggle("is-expanded"));
      document.addEventListener("cpqd-map-popup", event => {
        content.innerHTML = event.detail || "";
        sheet.hidden = false;
        sheet.classList.remove("is-expanded");
      });
    }
  }
})();
