(() => {
  const path = location.pathname.split("/").pop() || "index.html";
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
      document.addEventListener("cpqd-mobile-map-hide", () => {
        sheet.hidden = true;
        sheet.classList.remove("is-expanded");
      });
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
