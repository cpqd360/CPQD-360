// Browser integration check. Start the local site at :5500 and isolated Chrome
// with --remote-debugging-port=9228 before running this file.
const cdp = "http://127.0.0.1:9228";
const endpoint = "http://127.0.0.1:5500/mapa.html";
const response = await fetch(`${cdp}/json/new?${encodeURIComponent(endpoint)}`, { method: "PUT" });
if (!response.ok) throw new Error(`Chrome could not open the local map (${response.status})`);
const target = await response.json();
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener("open", resolve, { once: true });
  socket.addEventListener("error", reject, { once: true });
});
let commandId = 0;
const pending = new Map();
socket.addEventListener("message", event => {
  const message = JSON.parse(event.data);
  if (!message.id || !pending.has(message.id)) return;
  const { resolve, reject } = pending.get(message.id);
  pending.delete(message.id);
  if (message.error) reject(new Error(message.error.message)); else resolve(message.result);
});
function command(method, params = {}) {
  const id = ++commandId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await command("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
}
function assert(condition, message) { if (!condition) throw new Error(message); }
try {
  await command("Page.enable");
  await command("Runtime.enable");
  await command("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await new Promise(resolve => setTimeout(resolve, 300));
  for (let attempt = 0; attempt < 60; attempt++) {
    const ready = await evaluate(`document.readyState === 'complete' && !!document.querySelector('#map .leaflet-image-layer')`);
    if (ready) break;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  await evaluate(`document.querySelector('.map-section').scrollIntoView({block:'start'})`);
  await new Promise(resolve => setTimeout(resolve, 600));
  const initial = await evaluate(`({title:document.title, overlays:document.querySelectorAll('#map img.leaflet-image-layer.leaflet-interactive').length, map:document.querySelector('#map')?.classList.contains('leaflet-container'), errors:document.querySelector('#map')?.innerText||''})`);
  assert(initial.map && initial.overlays > 0, `Leaflet map/interactive overlays failed to load: ${JSON.stringify(initial)}`);
  const artwork = await evaluate(`(() => {const images=[...document.querySelectorAll('#map img.leaflet-image-layer')].map(image=>({name:decodeURIComponent(image.src).split('/').pop(),loaded:image.complete&&image.naturalWidth>0})); return ['Laranja lima.svg','Laranja lima hover.svg','VIllani.svg','VIllani hover.svg','Prédio 03.svg'].map(name=>({name,...images.find(image=>image.name===name)}));})()`);
  assert(artwork.every(image=>image.loaded), `Case-sensitive map artwork did not load: ${JSON.stringify(artwork)}`);
  const desktopControls = await evaluate(`({toolbar:getComputedStyle(document.querySelector('.mobile-map-controls')).display,sidebar:getComputedStyle(document.querySelector('.map-sidebar')).display,legend:getComputedStyle(document.querySelector('.map-legend')).display,legendTitle:getComputedStyle(document.querySelector('.map-legend > h3')).display})`);
  assert(desktopControls.toolbar === "none" && desktopControls.sidebar !== "none" && desktopControls.legend !== "none" && desktopControls.legendTitle !== "none", `Desktop map controls changed unexpectedly: ${JSON.stringify(desktopControls)}`);

  async function imageRect(fragment) {
    return evaluate(`(() => { const node=[...document.querySelectorAll('#map img.leaflet-image-layer.leaflet-interactive')].find(el=>decodeURIComponent(el.src).includes(${JSON.stringify(fragment)})); if(!node) return null; const r=node.getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height,cursor:getComputedStyle(node).cursor}; })()`);
  }
  async function clickAt(x, y) {
    const preHit = await evaluate(`(() => {const e=document.elementFromPoint(${x},${y});return {tag:e?.tagName,cls:e?.className,cursor:e?getComputedStyle(e).cursor:null};})()`);
    await command("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await new Promise(resolve => setTimeout(resolve, 40));
    const hit = await evaluate(`(() => {const e=document.elementFromPoint(${x},${y}); return {tag:e?.tagName, cls:e?.className, cursor:e?getComputedStyle(e).cursor:null,pointerEvents:e?getComputedStyle(e).pointerEvents:null,targets:[...document.querySelectorAll('#map img.leaflet-image-layer.leaflet-interactive')].filter(n=>{const r=n.getBoundingClientRect();return ${x}>=r.left&&${x}<=r.right&&${y}>=r.top&&${y}<=r.bottom}).map(n=>({src:n.src,rect:n.getBoundingClientRect().toJSON(),pointerEvents:getComputedStyle(n).pointerEvents,style:n.getAttribute('style')}))};})()`);
    await command("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
    await command("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
    await new Promise(resolve => setTimeout(resolve, 250));
    const details = await evaluate(`({text:document.querySelector('.leaflet-popup-content')?.innerText||document.querySelector('.mobile-map-sheet-content')?.innerText||'',popupCount:document.querySelectorAll('#map .leaflet-popup').length,sheetVisible:!!document.querySelector('#mobile-map-sheet:not([hidden])')})`);
    return { preHit, hit, popup: details.text, popupCount: details.popupCount, sheetVisible: details.sheetVisible };
  }
  async function clickOverlayAt(fragment, xRatio, yRatio) {
    await evaluate(`(() => {const image=[...document.querySelectorAll('#map img.leaflet-image-layer.leaflet-interactive')].find(el=>decodeURIComponent(el.src).includes(${JSON.stringify(fragment)})); if(!image)throw new Error('interactive map artwork missing: '+${JSON.stringify(fragment)}); const rect=image.getBoundingClientRect(); image.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:rect.left+rect.width*${xRatio},clientY:rect.top+rect.height*${yRatio}}));})()`);
    await new Promise(resolve => setTimeout(resolve, 250));
    return evaluate(`({text:document.querySelector('.leaflet-popup-content')?.innerText||document.querySelector('.mobile-map-sheet-content')?.innerText||'',popupCount:document.querySelectorAll('#map .leaflet-popup').length,sheetVisible:!!document.querySelector('#mobile-map-sheet:not([hidden])')})`);
  }

  const buildingClicks = [];
  for (const [rx, ry] of [[0.3, 0.35], [0.62, 0.62]]) {
    const rect = await imageRect("/Prédio 2.svg");
    assert(rect && rect.width > 15 && rect.height > 15, "Prédio 02 SVG hit area is missing");
    const result = await clickOverlayAt("/Prédio 2.svg", rx, ry);
    assert(rect.cursor === "pointer", `Building area did not expose pointer cursor at ${JSON.stringify(rect)}`);
    assert(result.text.includes("Administração") && result.popupCount === 1, `Building area did not open exactly one desktop popup: ${JSON.stringify(result)}`);
    buildingClicks.push({ xRatio: rx, yRatio: ry, popup: result.text });
    await evaluate(`document.querySelector('.leaflet-popup-close-button')?.click()`);
    await new Promise(resolve => setTimeout(resolve, 250));
  }

  const blankPoint = await evaluate(`(() => { const map=document.getElementById('map'),r=map.getBoundingClientRect(); for(let y=r.top+8;y<r.bottom-8;y+=24) for(let x=r.left+8;x<r.right-8;x+=24) { const el=document.elementFromPoint(x,y); if(map.contains(el)&&!el.closest('.leaflet-interactive')&&!el.closest('.leaflet-marker-icon')) return {x,y}; } return null; })()`);
  assert(blankPoint, "Could not find a non-building map point for the inert-background check");
  const backgroundClick = await clickAt(blankPoint.x, blankPoint.y);
  assert(!backgroundClick.popup, `Empty map background unexpectedly opened a popup: ${backgroundClick.popup}`);

  const ambulatory = await imageRect("/Ambulatório.svg");
  assert(ambulatory && ambulatory.cursor === "pointer", "Ambulatório SVG has no pointer hit area");
  const aClick = await clickOverlayAt("/Ambulatório.svg", 0.5, 0.5);
  assert(aClick.text.includes("Ambulatório (A)") && aClick.popupCount === 1, `Ambulatório area popup is incorrect: ${JSON.stringify(aClick)}`);
  await new Promise(resolve => setTimeout(resolve, 250));
  const ambulatoryPin = await evaluate(`[...document.querySelectorAll('#map img.leaflet-marker-icon')].some(el=>decodeURIComponent(el.src).includes('Pin ambulatório'))`);
  assert(ambulatoryPin, "Ambulatório A marker is not visible");

  const search = await evaluate(`(() => {const input=document.getElementById('search-input'); input.value='Ambulatório'; input.dispatchEvent(new Event('input',{bubbles:true})); return document.getElementById('search-results-list').innerText;})()`);
  assert(search.includes("Ambulatório"), "Ambulatório is missing from search");
  const ambulatoryList = await evaluate(`document.querySelector('li[data-location-id="ambulatorio"]')?.innerText||''`);
  assert(ambulatoryList.includes("A - Ambulatório"), "Ambulatório A is missing from the building list");
  const ambulanceFilterResult = await evaluate(`(() => {const buttons=[...document.querySelectorAll('.sector-filter-group .tag-btn')]; const admin=buttons.find(b=>b.innerText.trim()==='Admin'); const ambulatory=buttons.find(b=>b.innerText.trim()==='Ambulatório'); if(!admin||!ambulatory)return null; admin.click(); const hidden=![...document.querySelectorAll('#map img.leaflet-image-layer')].some(el=>decodeURIComponent(el.src).split('/').pop()==='Ambulatório.svg'); const markerHidden=![...document.querySelectorAll('#map img.leaflet-marker-icon')].some(el=>decodeURIComponent(el.src).split('/').pop()==='Pin ambulatório hover.svg'); ambulatory.click(); const visible=[...document.querySelectorAll('#map img.leaflet-image-layer')].some(el=>decodeURIComponent(el.src).split('/').pop()==='Ambulatório.svg'); const markerVisible=[...document.querySelectorAll('#map img.leaflet-marker-icon')].some(el=>decodeURIComponent(el.src).split('/').pop()==='Pin ambulatório hover.svg'); return {active:ambulatory.classList.contains('active'),hidden,markerHidden,visible,markerVisible};})()`);
  assert(ambulanceFilterResult?.active && ambulanceFilterResult?.hidden && ambulanceFilterResult?.markerHidden && ambulanceFilterResult?.visible && ambulanceFilterResult?.markerVisible, `Ambulatório sector filter failed to hide/restore its map geometry: ${JSON.stringify(ambulanceFilterResult)}`);
  const parkingLegend = await evaluate(`[...document.querySelectorAll('.map-legend li')].some(li=>li.innerText.includes('Estacionamento'))`);
  assert(parkingLegend, "Parking legend entry is missing");

  const parkingCountBefore = await evaluate(`[...document.querySelectorAll('#map img.leaflet-image-layer')].filter(el=>decodeURIComponent(el.src).includes('/Estacionamento ')).length`);
  await evaluate(`document.getElementById('parking-filter').click()`);
  const parkingCountHidden = await evaluate(`[...document.querySelectorAll('#map img.leaflet-image-layer')].filter(el=>decodeURIComponent(el.src).includes('/Estacionamento ')).length`);
  await evaluate(`document.getElementById('parking-filter').click()`);
  assert(parkingCountBefore === 23 && parkingCountHidden === 0, `Parking filter doesn't control the 23 mapped areas (${parkingCountBefore} -> ${parkingCountHidden})`);
  await evaluate(`(() => {const all=[...document.querySelectorAll('.sector-filter-group .tag-btn')].find(button=>button.innerText.trim()==='Todos');if(all&&!all.classList.contains('active'))all.click();})()`);

  await command("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await evaluate(`window.__mapTestGeneration = 'desktop'`);
  await command("Page.reload", { ignoreCache: true });
  for (let attempt = 0; attempt < 60; attempt++) {
    const ready = await evaluate(`!window.__mapTestGeneration && document.readyState === 'complete' && !!document.querySelector('#map img.leaflet-image-layer') && !!document.querySelector('.mobile-map-controls')`);
    if (ready) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  await new Promise(resolve => setTimeout(resolve, 350));
  const mobileSheet = await evaluate(`(() => {const marker=[...document.querySelectorAll('#map img.leaflet-marker-icon')].find(el=>decodeURIComponent(el.src).includes('Pin ambulat') ); marker?.click(); return {width:innerWidth,matches:matchMedia('(max-width: 768px)').matches,visible:!document.getElementById('mobile-map-sheet').hidden,content:document.querySelector('.mobile-map-sheet-content')?.innerText||'',popup:document.querySelector('.leaflet-popup-content')?.innerText||'',popupCount:document.querySelectorAll('#map .leaflet-popup').length};})()`);
  assert(mobileSheet.matches && mobileSheet.visible && mobileSheet.content.includes('Ambulat') && mobileSheet.popupCount === 0 && !mobileSheet.popup, `Mobile map should use only its details sheet: ${JSON.stringify(mobileSheet)}`);
  const sheetClosed = await evaluate(`(async () => { document.querySelector('.mobile-map-sheet-close').click(); await new Promise(resolve=>setTimeout(resolve,450)); return {hidden:document.getElementById('mobile-map-sheet').hidden,popup:!!document.querySelector('.leaflet-popup')}; })()`);
  assert(sheetClosed.hidden && !sheetClosed.popup, `Closing mobile details left a detail surface open: ${JSON.stringify(sheetClosed)}`);
  const mobileLayout = await evaluate(`({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,mapWidth:document.getElementById('map').getBoundingClientRect().width,mapHeight:document.getElementById('map').getBoundingClientRect().height,legend:!!document.querySelector('.map-legend'),sidebar:!!document.querySelector('.map-sidebar')})`);
  assert(mobileLayout.width === 390 && mobileLayout.scrollWidth <= mobileLayout.width && mobileLayout.mapWidth > 0 && mobileLayout.mapHeight > 0 && mobileLayout.legend && mobileLayout.sidebar, `Mobile layout failed: ${JSON.stringify(mobileLayout)}`);

  const filterButton = await evaluate(`document.querySelector('.mobile-map-control[aria-controls="map-sidebar-content"]')?.innerText`);
  assert(filterButton === "Filtros", "Mobile map filter control is missing");
  const panelsAfterFilterOpen = await evaluate(`(() => {document.querySelector('.mobile-map-control[aria-controls="map-sidebar-content"]').click(); return {filter:getComputedStyle(document.querySelector('.map-sidebar')).display!=='none',legend:getComputedStyle(document.querySelector('.map-legend')).display!=='none',expanded:document.querySelector('.mobile-map-control[aria-controls="map-sidebar-content"]').getAttribute('aria-expanded')};})()`);
  assert(panelsAfterFilterOpen.filter && !panelsAfterFilterOpen.legend && panelsAfterFilterOpen.expanded === "true", `Opening filters did not isolate the filter panel: ${JSON.stringify(panelsAfterFilterOpen)}`);
  const filterToggleClosed = await evaluate(`(() => {document.querySelector('.mobile-map-control[aria-controls="map-sidebar-content"]').click(); return getComputedStyle(document.querySelector('.map-sidebar')).display==='none';})()`);
  assert(filterToggleClosed, "Tapping Filters again did not close the filter panel");

  const closeButtonClosed = await evaluate(`(() => {const filter=document.querySelector('.mobile-map-control[aria-controls="map-sidebar-content"]'); filter.click(); document.querySelector('.map-sidebar .mobile-map-panel-close').click(); return getComputedStyle(document.querySelector('.map-sidebar')).display==='none';})()`);
  assert(closeButtonClosed, "The filter panel close button did not close the panel");
  const legendOpenClosesFilters = await evaluate(`(() => {document.querySelector('.mobile-map-control[aria-controls="map-sidebar-content"]').click(); document.querySelector('.mobile-map-control[aria-controls="mobile-map-legend"]').click(); return {filter:getComputedStyle(document.querySelector('.map-sidebar')).display!=='none',legend:getComputedStyle(document.querySelector('.map-legend')).display!=='none'};})()`);
  assert(!legendOpenClosesFilters.filter && legendOpenClosesFilters.legend, `Opening legend did not close filters first: ${JSON.stringify(legendOpenClosesFilters)}`);
  const legendToggleClosed = await evaluate(`(() => {document.querySelector('.mobile-map-control[aria-controls="mobile-map-legend"]').click(); return getComputedStyle(document.querySelector('.map-legend')).display==='none';})()`);
  assert(legendToggleClosed, "Tapping Legend again did not close the legend panel");
  const legendCloseButtonClosed = await evaluate(`(() => {document.querySelector('.mobile-map-control[aria-controls="mobile-map-legend"]').click(); document.querySelector('.map-legend .mobile-map-panel-close').click(); return getComputedStyle(document.querySelector('.map-legend')).display==='none';})()`);
  assert(legendCloseButtonClosed, "The legend close button did not close the panel");
  const outsideTapClosed = await evaluate(`(() => {document.querySelector('.mobile-map-control[aria-controls="map-sidebar-content"]').click(); document.getElementById('map').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true})); return {filter:getComputedStyle(document.querySelector('.map-sidebar')).display==='none',legend:getComputedStyle(document.querySelector('.map-legend')).display==='none'};})()`);
  assert(outsideTapClosed.filter && outsideTapClosed.legend, `Tapping outside did not close map panels: ${JSON.stringify(outsideTapClosed)}`);
  const mobileBuilding = await imageRect("/Prédio 2.svg");
  assert(mobileBuilding, `Building overlay was not found after closing mobile panels: ${JSON.stringify(await evaluate(`({map:document.getElementById('map').getBoundingClientRect().toJSON(),layers:[...document.querySelectorAll('#map img.leaflet-image-layer')].map(n=>decodeURIComponent(n.src)).slice(0,12),pointerEvents:[...document.querySelectorAll('#map img.leaflet-image-layer')].map(n=>getComputedStyle(n).pointerEvents).slice(0,6)})`))}`);
  const mobileBuildingClick = await clickOverlayAt("/Prédio 2.svg", 0.5, 0.5);
  assert(mobileBuildingClick.text.includes("Administração") && mobileBuildingClick.popupCount === 0 && mobileBuildingClick.sheetVisible, `Map stopped responding or duplicated mobile details: ${JSON.stringify(mobileBuildingClick)}`);
  await evaluate(`document.querySelector('.mobile-map-sheet-close').click()`);
  const mapViewports = [];
  for (const viewport of [{ width: 360, height: 844 }, { width: 375, height: 844 }, { width: 430, height: 844 }, { width: 667, height: 390 }]) {
    await command("Emulation.setDeviceMetricsOverride", { ...viewport, deviceScaleFactor: 1, mobile: true });
    await new Promise(resolve => setTimeout(resolve, 150));
    const layout = await evaluate(`(() => {const map=document.querySelector('.map-section').getBoundingClientRect(); const controls=document.querySelector('.mobile-map-controls').getBoundingClientRect(); return {width:innerWidth,scrollWidth:document.documentElement.scrollWidth,map:{top:map.top,bottom:map.bottom,height:map.height},controls:{left:controls.left,right:controls.right,bottom:controls.bottom},bar:!!document.querySelector('.mobile-tabbar'),hamburger:getComputedStyle(document.querySelector('.menu-toggle')).display};})()`);
    assert(layout.width === viewport.width && layout.scrollWidth <= viewport.width && layout.map.height > 0 && layout.controls.right <= viewport.width && layout.controls.bottom < layout.map.bottom && !layout.bar && layout.hamburger !== "none", `Map layout does not fit ${viewport.width}x${viewport.height}: ${JSON.stringify(layout)}`);
    const panelBounds = await evaluate(`(() => {const filters=document.querySelector('.mobile-map-control[aria-controls="map-sidebar-content"]'); filters.click(); const filterRect=document.querySelector('.map-sidebar').getBoundingClientRect(); const filterVisible=getComputedStyle(document.querySelector('.map-sidebar')).display!=='none'; document.querySelector('.map-sidebar .mobile-map-panel-close').click(); const legend=document.querySelector('.mobile-map-control[aria-controls="mobile-map-legend"]'); legend.click(); const legendRect=document.querySelector('.map-legend').getBoundingClientRect(); const legendVisible=getComputedStyle(document.querySelector('.map-legend')).display!=='none'; legend.click(); const bottom=document.querySelector('.map-section').getBoundingClientRect().bottom; return {filterVisible,filterFits:filterRect.bottom<=bottom,legendVisible,legendFits:legendRect.bottom<=bottom};})()`);
    assert(panelBounds.filterVisible && panelBounds.filterFits && panelBounds.legendVisible && panelBounds.legendFits, `Map controls are clipped at ${viewport.width}x${viewport.height}: ${JSON.stringify(panelBounds)}`);
    mapViewports.push(`${viewport.width}x${viewport.height}`);
  }

  console.log(JSON.stringify({
    desktopMap: "loaded",
    buildingAreaClicks: buildingClicks.map(({ xRatio, yRatio }) => `${Math.round(xRatio*100)}% x ${Math.round(yRatio*100)}% opened Administração popup`),
    pointerCursor: "confirmed on overlay image hit target",
    ambulatory: "A marker, search, filter and popup confirmed",
    parking: `${parkingCountBefore} mapped overlays visible; separate filter hides and restores all`,
    mobile: { ...mobileLayout, filterAndLegendToggles: "exclusive; repeat, close button, and outside tap passed", mapInteractionAfterPanels: "passed", controlsFit: mapViewports },
  }, null, 2));
} finally {
  try { await command("Target.closeTarget", { targetId: target.id }); } catch {}
}
