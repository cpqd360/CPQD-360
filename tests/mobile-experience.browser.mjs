// Integration check. Serve the checkout at :5500 and start isolated Chrome
// with --remote-debugging-port=9228.
const cdp = "http://127.0.0.1:9228";
const widths = [360, 375, 390, 430, 768];
const pages = [
  ["index.html", ".mobile-home-dashboard"], ["eventos.html", ".events-calendar"],
  ["servicos.html", ".services-container"], ["cardapios.html", ".menus-container"],
  ["formulario.html", "#feedbackForm"], ["admin.html", ".login-card"],
  ["painel-admin.html", ".login-card"], ["set-password.html", "body"],
];
const targetResponse = await fetch(`${cdp}/json/new?${encodeURIComponent("http://127.0.0.1:5500/index.html")}`, { method: "PUT" });
if (!targetResponse.ok) throw new Error(`Chrome could not open the local app (${targetResponse.status})`);
const target = await targetResponse.json();
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener("open", resolve, { once: true });
  socket.addEventListener("error", reject, { once: true });
});
let nextId = 0;
const pending = new Map();
socket.addEventListener("message", event => {
  const message = JSON.parse(event.data);
  if (!message.id || !pending.has(message.id)) return;
  const { resolve, reject } = pending.get(message.id);
  pending.delete(message.id);
  message.error ? reject(new Error(message.error.message)) : resolve(message.result);
});
function command(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => { pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
}
async function evaluate(expression) {
  const result = await command("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
}
function assert(ok, message) { if (!ok) throw new Error(message); }
try {
  await command("Page.enable");
  await command("Runtime.enable");
  for (const width of [...widths, 1440]) {
    await command("Emulation.setDeviceMetricsOverride", { width, height: width === 1440 ? 1000 : 1024, deviceScaleFactor: 1, mobile: width !== 1440 });
    for (const [page, selector] of pages) {
      await command("Page.navigate", { url: `http://127.0.0.1:5500/${page}` });
      let ready = false;
      for (let attempt = 0; attempt < 80; attempt++) {
        ready = await evaluate(`document.readyState==='complete' && !!document.querySelector(${JSON.stringify(selector)})`);
        if (ready) break;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      const diagnostic = ready ? null : await evaluate(`({title:document.title,ready:document.readyState,shell:!!document.querySelector('.mobile-tabbar'),main:document.querySelector('main')?.className,body:document.body?.innerText.slice(0,120),scripts:[...document.scripts].map(s=>s.src).filter(Boolean)})`);
      assert(ready, `${page} did not render ${selector} at ${width}px: ${JSON.stringify(diagnostic)}`);
      const state = await evaluate(`({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,nav:getComputedStyle(document.querySelector('.mobile-tabbar')).display,navItems:document.querySelectorAll('.mobile-tabbar a,.mobile-tabbar button').length,mainBottom:document.querySelector('main')?.getBoundingClientRect().bottom||0,viewportBottom:innerHeight})`);
      assert(state.scrollWidth <= state.width, `${page} overflows horizontally at ${width}px (${state.scrollWidth}px)`);
      if (width < 769) {
        assert(state.nav !== "none" && state.navItems === 5, `${page} has no complete fixed five-area navigation at ${width}px`);
        const more = await evaluate(`(() => {const button=document.querySelector('.mobile-more'); button.click(); const menu=document.getElementById('mobile-more-menu'); return {expanded:button.getAttribute('aria-expanded'),visible:!menu.hidden,links:[...menu.querySelectorAll('a')].map(a=>a.getAttribute('href'))};})()`);
        assert(more.expanded === "true" && more.visible && more.links.includes("formulario.html") && more.links.includes("cardapios.html"), `${page} More menu is incomplete at ${width}px`);
      } else {
        assert(state.nav === "none", `${page} desktop navigation was changed by mobile shell`);
      }
      if (page === "index.html" && width < 769) {
        const identity = await evaluate(`({title:document.querySelector('.home-intro h1')?.innerText.trim(),subtitle:document.querySelector('.home-subtitle')?.innerText.trim(),hero:getComputedStyle(document.querySelector('.home-hero')).display,dashboard:!!document.querySelector('.mobile-home-dashboard'),replacementWelcome:!!document.querySelector('.mobile-welcome')})`);
        assert(identity.title === "Bússola da Jornada - CPQD 360" && identity.subtitle === "Sua jornada interativa pelo campus." && identity.hero !== "none" && identity.dashboard && !identity.replacementWelcome, `Home identity/composition was not restored: ${JSON.stringify(identity)}`);
        const shortcuts = await evaluate(`[...document.querySelectorAll('.mobile-shortcuts a')].map(a=>a.getAttribute('href'))`);
        assert(["mapa.html", "eventos.html", "servicos.html", "cardapios.html"].every(href=>shortcuts.includes(href)), "Home dashboard is missing a core shortcut");
      }
      if (page === "eventos.html" && width < 769) {
        const calendar = await evaluate(`(() => {const cell=document.querySelector('#monthly-calendar .month-day:not(.month-day-empty)'); const button=cell?.querySelector('.month-day-number'); if(!button)return {ready:false}; button.click(); const selected=document.querySelector('#monthly-calendar .month-day.is-selected'); return {ready:document.querySelector('#calendar-view-month')?.getAttribute('aria-pressed')==='true',selected:!!selected,heading:document.getElementById('event-month-title').innerText};})()`);
        assert(calendar.ready && calendar.selected && calendar.heading.startsWith("Eventos de "), `Mobile Events calendar did not select a date and refresh its list: ${JSON.stringify(calendar)}`);
        const grid = await evaluate(`(() => {const rects=selector=>[...document.querySelectorAll(selector)].map(el=>el.getBoundingClientRect()); const same=values=>values.length>0&&Math.max(...values)-Math.min(...values)<=1; const weekdays=rects('#monthly-calendar .month-weekdays .month-weekday'); const days=rects('#monthly-calendar .month-day'); const numbers=[...document.querySelectorAll('#monthly-calendar .month-day-number')].map(el=>{const r=el.getBoundingClientRect();return {centered:Math.abs((r.left+r.width/2)-(el.parentElement.getBoundingClientRect().left+el.parentElement.getBoundingClientRect().width/2))<=2,size:r.width};}); const calendar=document.querySelector('#monthly-calendar').getBoundingClientRect(); const eventSection=document.querySelector('.event-month-section').getBoundingClientRect(); return {weekdayWidths:same(weekdays.map(r=>r.width)),weekdayAlignment:weekdays.every((r,i)=>Math.abs((r.left+r.width/2)-(days[i].left+days[i].width/2))<=1),cellWidths:same(days.slice(0,7).map(r=>r.width)),cellHeights:same(days.map(r=>r.height)),calendarFits:calendar.width<=innerWidth,listBelow:eventSection.top>=document.querySelector('.events-calendar').getBoundingClientRect().bottom,numberSize:numbers.every(n=>n.size>=26),numbersCentered:numbers.every(n=>n.centered)};})()`);
        assert(Object.values(grid).every(Boolean), `Mobile calendar grid is uneven or overflows at ${width}px: ${JSON.stringify(grid)}`);
      }
      if (page === "servicos.html" && width < 769) {
        const searchWorks = await evaluate(`(() => {document.getElementById('searchBtn').click(); const input=document.getElementById('searchInput'); input.value='zzzz-no-match'; input.dispatchEvent(new KeyboardEvent('keyup',{bubbles:true})); const hidden=[...document.querySelectorAll('.searchable-item')].every(item=>getComputedStyle(item).display==='none'); input.value=''; input.dispatchEvent(new KeyboardEvent('keyup',{bubbles:true})); return hidden;})()`);
        assert(searchWorks, "Services mobile search did not filter its existing service cards");
      }
    }
  }
  await command("Emulation.setDeviceMetricsOverride", { width: 667, height: 390, deviceScaleFactor: 1, mobile: true });
  await command("Page.navigate", { url: "http://127.0.0.1:5500/eventos.html" });
  for (let attempt = 0; attempt < 80; attempt++) {
    if (await evaluate("document.readyState==='complete' && !!document.querySelector('.mobile-tabbar')")) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const landscape = await evaluate(`({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,nav:getComputedStyle(document.querySelector('.mobile-tabbar')).display})`);
  assert(landscape.scrollWidth <= landscape.width, `Landscape viewport overflows horizontally (${landscape.scrollWidth}px)`);
  assert(landscape.nav !== "none", "Landscape viewport has no mobile navigation");
  console.log(JSON.stringify({ widths: [...widths, 1440], landscape: "667x390 passed", pages: pages.map(([page]) => page), nav: "five areas and More menu passed", horizontalOverflow: "none", desktopTabBar: "hidden" }, null, 2));
} finally {
  try { await command("Target.closeTarget", { targetId: target.id }); } catch {}
}
