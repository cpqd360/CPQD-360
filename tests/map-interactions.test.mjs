import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const script = readFileSync(path.join(root, "script.js"), "utf8");
const html = readFileSync(path.join(root, "mapa.html"), "utf8");
const css = readFileSync(path.join(root, "style.css"), "utf8");
const mobileScript = readFileSync(path.join(root, "mobile-experience.js"), "utf8");
const arraySource = script.match(/const prediosData = (\[[\s\S]*?\n    \]);/)?.[1];
assert.ok(arraySource, "map location registry exists");
const locations = vm.runInNewContext(`(${arraySource})`);

test("each existing building SVG is its own interactive hit area", () => {
  assert.match(script, /interactive:\s*p\.tipo\s*===\s*'predio'/);
  assert.match(script, /predioNormal\.on\('click',[\s\S]*?showMapDetails\(popupHtml, event\.latlng, sectorLayer\)/);
  assert.match(script, /predioNormal\.on\('mouseover'/);
  assert.match(script, /predioHover\.setOpacity\(1\)/);
  assert.doesNotMatch(script, /predioNormal\.setOpacity\(0\)/);
  assert.match(css, /\.leaflet-image-layer\.leaflet-interactive\s*\{\s*cursor:\s*pointer;/);
  assert.match(script, /interactive:\s*false\s*\}\)\.addTo\(map\)/);
});

test("Ambulatório A reuses its single purple map geometry and is searchable/filterable", () => {
  const entries = locations.filter((location) => location.id === "ambulatorio");
  assert.equal(entries.length, 1);
  const [ambulatory] = entries;
  assert.equal(ambulatory.numero, "A");
  assert.equal(ambulatory.nome, "Ambulatório");
  assert.deepEqual(Array.from(ambulatory.predioBounds, (corner) => Array.from(corner)), [[858, 1082], [728, 1106]]);
  assert.equal(ambulatory.predioUrl, "./img/Ambulatório.svg");
  assert.equal(ambulatory.setor, "Ambulatório");
  assert.match(ambulatory.popup, /Ambulatório \(A\)/);
  assert.doesNotMatch(ambulatory.popup, /Não há outras informações cadastradas/);
  assert.equal(existsSync(path.join(root, "img", "Ambulatório.svg")), true);
  assert.match(html, /data-location-id="ambulatorio"[^>]*>[\s\S]*?A - Ambulatório/);
  assert.match(html, /<button class="tag-btn">Ambulatório<\/button>/);
  assert.match(html, /color-ambul[\s\S]*Ambulatório \(A\)/);
  assert.match(css, /\.status-dot\.p-ambul\s*\{\s*background-color:\s*#AD4AED/);
});

test("all five corrected map artwork paths match SVG filename casing", () => {
  const trackedNames = new Set(readdirSync(path.join(root, "img")));
  const expected = [
    ["./img/Laranja lima.svg", "Laranja lima.svg"],
    ["./img/Laranja lima hover.svg", "Laranja lima hover.svg"],
    ["./img/VIllani.svg", "VIllani.svg"],
    ["./img/VIllani hover.svg", "VIllani hover.svg"],
    ["./img/Prédio 03.svg", "Prédio 03.svg"],
  ];
  for (const [reference, filename] of expected) {
    assert.ok(script.includes(`'${reference}'`), `map should reference ${reference}`);
    assert.ok(trackedNames.has(filename), `tracked image ${filename} must match case exactly`);
  }
});

test("map detail click selects only one viewport interface", () => {
  assert.match(script, /if \(mobileDetailsQuery\.matches\)\s*\{\s*document\.dispatchEvent\(new CustomEvent\('cpqd-map-popup'/);
  assert.match(script, /map\.openPopup\(mapDetailsPopup\.setLatLng\(latlng\)\.setContent\(content\)\)/);
  assert.doesNotMatch(script, /marker\.bindPopup|predioNormal\.bindPopup/);
  assert.match(mobileScript, /cpqd-mobile-map-hide/);
});

test("parking overlays retain their existing geometry and have a separate filter and legend", () => {
  const parking = locations.filter((location) => location.id.startsWith("estacionamento-"));
  assert.equal(parking.length, 23);
  for (const location of parking) {
    assert.ok(location.predioUrl && location.predioBounds, `${location.id} has mapped geometry`);
    assert.ok(existsSync(path.join(root, location.predioUrl.replace(/^\.\//, ""))), `${location.id} SVG exists`);
  }
  assert.match(script, /p\.tipo\s*=\s*p\.id\.startsWith\('estacionamento-'\)\s*\?\s*'estacionamento'/);
  assert.match(script, /sectorLayers\.filter\(layer\s*=>\s*layer\.tipo\s*===\s*'estacionamento'\)/);
  assert.match(html, /id="parking-filter"[^>]*>Estacionamento/);
  assert.match(html, /color-parking[^>]*><\/span> Estacionamento/);
  assert.match(css, /\.legend-color\.color-parking[\s\S]*#F1978D/);
});

test("sidebar search selectors match the map page", () => {
  assert.match(html, /id="search-input"/);
  assert.match(html, /id="search-results-list"/);
  assert.match(script, /getElementById\('search-input'\)/);
  assert.match(script, /getElementById\('search-results-list'\)/);
});

test("mobile map panels are exclusive and have multiple close paths", () => {
  const mobile = readFileSync(path.join(root, "mobile-experience.js"), "utf8");
  const mobileCss = readFileSync(path.join(root, "mobile-experience.css"), "utf8");
  assert.match(mobile, /openFilters\s*=\s*\(\)\s*=>\s*\{\s*closeLegend\(\)/);
  assert.match(mobile, /openLegend\s*=\s*\(\)\s*=>\s*\{\s*closeFilters\(\)/);
  assert.match(mobile, /filtersButton\.addEventListener\("click"/);
  assert.match(mobile, /legendButton\.addEventListener\("click"/);
  assert.match(mobile, /mobile-map-panel-close/);
  assert.match(mobile, /document\.addEventListener\("pointerdown"/);
  assert.match(mobileCss, /\.mobile-map-ui-ready \.map-sidebar\.mobile-panel-open\s*\{\s*display:\s*flex\s*!important/);
  assert.match(mobileCss, /\.mobile-map-ui-ready \.map-legend\.mobile-panel-open\s*\{\s*display:\s*block\s*!important/);
});

test("mobile calendar uses equal columns and fixed-height day cells", () => {
  const mobileCss = readFileSync(path.join(root, "mobile-experience.css"), "utf8");
  assert.match(mobileCss, /\.events-container \.monthly-calendar\s*\{[^}]*grid-template-columns:\s*repeat\(7,\s*minmax\(0,\s*1fr\)\)/s);
  assert.match(mobileCss, /\.events-container \.month-day\s*\{[^}]*height:\s*clamp\(/s);
  assert.match(mobileCss, /\.events-container \.month-day-number\s*\{[^}]*margin:\s*0 auto/s);
});

test("mobile home retains the original identity and composition", () => {
  const home = readFileSync(path.join(root, "index.html"), "utf8");
  const mobile = readFileSync(path.join(root, "mobile-experience.js"), "utf8");
  assert.match(home, /<h1>Bússola da Jornada - CPQD 360<\/h1>/);
  assert.match(home, /<p class="home-subtitle">Sua jornada interativa pelo campus\.<\/p>/);
  assert.match(home, /class="home-hero"/);
  assert.match(home, /id="menu-toggle"/);
  assert.match(home, /id="main-nav"/);
  assert.doesNotMatch(mobile, /mobile-shortcut|mobile-upcoming|mobile-home-dashboard/);
  assert.doesNotMatch(mobile, /mobile-tabbar|mobile-more-menu/);
  assert.doesNotMatch(readFileSync(path.join(root, "mobile-experience.css"), "utf8"), /mobile-tabbar|mobile-more-menu|mobile-tabbar-height/);
  assert.doesNotMatch(mobile, /index\.html#home-purpose/);
  assert.doesNotMatch(home, /mobile-home-events\.js/);
  assert.doesNotMatch(mobile, /Boas-vindas ao campus/);
});

test("We Mover animation remains while its trigger, modal, and links stay removed", () => {
  const home = readFileSync(path.join(root, "index.html"), "utf8");
  const styles = readFileSync(path.join(root, "style.css"), "utf8");
  const wemover = readFileSync(path.join(root, "wemover.js"), "utf8");
  assert.match(home, /id="weMoverAnimation"/);
  assert.doesNotMatch(home, /weMoverTrigger|weMoverModal|wemover-form-link|link\.youtube\.com\.br/);
  assert.doesNotMatch(styles, /wemover-modal|wemover-form-link|home-mascot-trigger/);
  assert.doesNotMatch(wemover, /weMoverTrigger|weMoverModal|openModal|closeModal/);
  assert.match(wemover, /animationContainer/);
});
