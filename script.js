/* SolarSmart v10 — Full script.js (copy-paste) */

/* -------------------------
   CONSTANTS & GLOBALS
   ------------------------- */
const CO2_PER_KWH = 0.82;
const DEFAULT_TARIFF = 6;
const CITY_TARIFFS = {
  Delhi: 11.1, Mumbai: 8.5, Bengaluru: 13.9, Kolkata: 9.8, Hyderabad: 6.7, generic: DEFAULT_TARIFF
};

let map = null;
let drawingManager = null;
let currentPolygon = null;
let charts = {};
let OPENAI_API_KEY = null;   // Enter at runtime when using chatbot
let GOOGLE_API_KEY = null;   // Enter at runtime when loading map
const LOGO_DATA_URL = "";    // Optional base64 PNG for PDF (leave empty if none)

/* Cached DOM elements (filled on DOMContentLoaded) */
let el = {};

/* -------------------------
   INITIALIZATION
   ------------------------- */
document.addEventListener("DOMContentLoaded", () => {
  // cache elements
  el = {
    year: document.getElementById("year"),
    loadMapBtn: document.getElementById("loadMapBtn"),
    resetBtn: document.getElementById("resetBtn"),
    exportBtn: document.getElementById("exportBtn"),
    pdfBtn: document.getElementById("pdfBtn"),
    toggle3DBtn: document.getElementById("toggle3DBtn"),
    themeToggle: document.getElementById("themeToggle"),
    tiltInput: document.getElementById("tiltInput"),
    azimuthInput: document.getElementById("azimuthInput"),
    citySelect: document.getElementById("citySelect"),
    mapAreaInner: document.getElementById("mapAreaInner"),
    showIntro: document.getElementById("showIntro"),
    startTour: document.getElementById("startTour"),
    introModal: document.getElementById("introModal"),
    modalClose: document.getElementById("modalClose"),
    modalTour: document.getElementById("modalTour"),
    demo3D: document.getElementById("demo3D"),
    chatBotButton: document.getElementById("chatBotButton"),
    chatBotWindow: document.getElementById("chatBotWindow"),
    closeChat: document.getElementById("closeChat"),
    chatMessages: document.getElementById("chatMessages"),
    chatInput: document.getElementById("chatInput"),
    sendChat: document.getElementById("sendChat"),
    kpiArea: document.getElementById("kpiArea"),
    kpiPanels: document.getElementById("kpiPanels"),
    kpiMonthly: document.getElementById("kpiMonthly"),
    kpiCost: document.getElementById("kpiCost"),
    kpiCO2: document.getElementById("kpiCO2"),
    kpiPayback: document.getElementById("kpiPayback"),
    monthlyChart: document.getElementById("monthlyChart"),
    savingsChart: document.getElementById("savingsChart"),
    co2Chart: document.getElementById("co2Chart"),
    paybackChart: document.getElementById("paybackChart")
  };

  if (el.year) el.year.textContent = new Date().getFullYear();

  // attach listeners
  if (el.loadMapBtn) el.loadMapBtn.addEventListener("click", handleLoadMap);
  if (el.resetBtn) el.resetBtn.addEventListener("click", clearPolygon);
  if (el.exportBtn) el.exportBtn.addEventListener("click", exportCSV);
  if (el.pdfBtn) el.pdfBtn.addEventListener("click", exportPDF);
  if (el.toggle3DBtn) el.toggle3DBtn.addEventListener("click", toggle3DPreview);
  if (el.themeToggle) el.themeToggle.addEventListener("click", toggleTheme);
  if (el.showIntro) el.showIntro.addEventListener("click", () => toggleModal(true));
  if (el.modalClose) el.modalClose.addEventListener("click", () => toggleModal(false));
  if (el.modalTour) el.modalTour.addEventListener("click", startQuickTour);
  if (el.startTour) el.startTour.addEventListener("click", startQuickTour);

  // chat
  initChat();

  // charts & theme
  initCharts();
  applySavedTheme();

  // recompute when inputs change
  ["tiltInput", "azimuthInput", "citySelect"].forEach(id => {
    const dom = document.getElementById(id);
    if (dom) dom.addEventListener("change", () => { if (currentPolygon) computeAndUpdate(currentPolygon); });
  });

  // auto show intro briefly
  setTimeout(() => toggleModal(true), 700);
});

/* -------------------------
   THEME
   ------------------------- */
function toggleTheme() {
  document.body.classList.toggle("light");
  if (document.body.classList.contains("light")) {
    el.themeToggle.textContent = "☀️";
    localStorage.setItem("theme", "light");
  } else {
    el.themeToggle.textContent = "🌙";
    localStorage.setItem("theme", "dark");
  }
}
function applySavedTheme() {
  const s = localStorage.getItem("theme");
  if (s === "light") {
    document.body.classList.add("light");
    if (el.themeToggle) el.themeToggle.textContent = "☀️";
  }
}

/* -------------------------
   INTRO MODAL & QUICK TOUR
   ------------------------- */
function toggleModal(show = true) {
  if (!el.introModal) return;
  if (show) el.introModal.classList.add("show");
  else el.introModal.classList.remove("show");
}

/* Robust quick tour: sequential highlights + tooltip */
function startQuickTour() {
  toggleModal(false);
  const steps = [
    { sel: "#mapAreaInner", title: "Step 1 — Draw your rooftop here" },
    { sel: ".summary-grid", title: "Step 2 — Dashboard: KPIs update automatically" },
    { sel: "#chatBotButton", title: "Step 3 — Use the chat assistant for help" }
  ];

  let i = 0;
  const runStep = () => {
    if (i > 0) clearStep(steps[i - 1].sel);
    if (i >= steps.length) {
      removeTourTooltip();
      return;
    }
    showStep(steps[i].sel, steps[i].title);
    const index = i;
    i++;
    setTimeout(() => {
      clearStep(steps[index].sel);
      setTimeout(runStep, 200); // small gap between steps
    }, 1500);
  };
  runStep();
}

/* Updated showStep: scrolls to element, then highlights and positions tooltip */
function showStep(selector, tooltipText) {
  const elTarget = document.querySelector(selector);
  if (!elTarget) return;

  // Scroll so the element is centered in the viewport
  elTarget.scrollIntoView({
    behavior: "smooth",
    block: "center",
    inline: "nearest"
  });

  // Add highlight
  elTarget.classList.add("tour-highlight");

  // Create tooltip if needed
  let tip = document.getElementById("tourTooltip");
  if (!tip) {
    tip = document.createElement("div");
    tip.id = "tourTooltip";
    tip.className = "tour-tooltip";
    document.body.appendChild(tip);
  }
  tip.textContent = tooltipText;
  tip.style.opacity = "0"; // hide until positioned

  // Position tooltip after a short delay so scroll finishes
  const DELAY = 450; // ms
  setTimeout(() => {
    const rect = elTarget.getBoundingClientRect();
    const tooltipWidth = 280;
    const left = Math.min(Math.max(rect.left + rect.width / 2 - tooltipWidth / 2, 8), window.innerWidth - tooltipWidth - 8);
    // Prefer placing above the element; if not enough space, place below
    let top = rect.top - 12 - 48; // above
    if (top < 8) top = rect.bottom + 12; // below
    tip.style.left = `${left}px`;
    tip.style.top = `${Math.max(top, 8)}px`;
    tip.style.opacity = "1";
  }, DELAY);
}

function clearStep(selector) {
  const elTarget = document.querySelector(selector);
  if (elTarget) elTarget.classList.remove("tour-highlight");
}

function removeTourTooltip() {
  const tip = document.getElementById("tourTooltip");
  if (tip) tip.style.opacity = "0";
  setTimeout(() => { const t = document.getElementById("tourTooltip"); if (t) t.remove(); }, 300);
}

/* -------------------------
   GOOGLE MAPS LOADER & DRAWING
   ------------------------- */
function handleLoadMap() {
  if (!GOOGLE_API_KEY) {
    const key = prompt("Paste your Google Maps API key:");
    if (!key) return alert("No key provided — map not loaded.");
    GOOGLE_API_KEY = key.trim();
  }
  loadGoogleMaps(GOOGLE_API_KEY);
}

function loadGoogleMaps(apiKey) {
  if (window.google && window.google.maps && typeof window.initMap === "function") return initMap();
  if (document.getElementById("gmaps-script")) return;

  const s = document.createElement("script");
  s.id = "gmaps-script";
  s.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=drawing,geometry&callback=initMap`;
  s.async = true;
  s.onerror = () => alert("Failed to load Google Maps. Check your API key and network.");
  document.head.appendChild(s);
}

window.initMap = function () {
  if (!el.mapAreaInner) return;
  el.mapAreaInner.innerHTML = '<div id="map" style="width:100%;height:100%"></div>';
  map = new google.maps.Map(document.getElementById("map"), {
    center: { lat: 20.5937, lng: 78.9629 },
    zoom: 5,
    streetViewControl: false,
    mapTypeControl: false
  });

  drawingManager = new google.maps.drawing.DrawingManager({
    drawingMode: google.maps.drawing.OverlayType.POLYGON,
    drawingControl: true,
    drawingControlOptions: { position: google.maps.ControlPosition.TOP_CENTER, drawingModes: ["polygon"] },
    polygonOptions: { fillColor: "#f7b731", fillOpacity: 0.18, strokeWeight: 2, strokeColor: "#f7b731", editable: true }
  });

  drawingManager.setMap(map);

  google.maps.event.addListener(drawingManager, "overlaycomplete", (e) => {
    if (e.type === google.maps.drawing.OverlayType.POLYGON) {
      if (currentPolygon) currentPolygon.setMap(null);
      currentPolygon = e.overlay;
      attachPolygonListeners(currentPolygon);
      computeAndUpdate(currentPolygon);
      drawingManager.setDrawingMode(null);

      const bounds = new google.maps.LatLngBounds();
      currentPolygon.getPath().forEach((p) => bounds.extend(p));
      map.fitBounds(bounds, 60);
    }
  });
};

function attachPolygonListeners(poly) {
  google.maps.event.addListener(poly.getPath(), "set_at", () => computeAndUpdate(poly));
  google.maps.event.addListener(poly.getPath(), "insert_at", () => computeAndUpdate(poly));
  google.maps.event.addListener(poly, "click", () => { if (confirm("Remove this rooftop polygon?")) clearPolygon(); });
}

function toggle3DPreview() {
  if (!map) return alert("Load map first.");
  const btn = el.toggle3DBtn;
  try {
    if (map.getTilt && map.getTilt() === 0) {
      map.setTilt(45);
      map.setMapTypeId("satellite");
      if (btn) btn.textContent = "Exit 3D";
    } else {
      map.setTilt(0);
      map.setMapTypeId("roadmap");
      if (btn) btn.textContent = "3D Preview";
    }
  } catch (e) {
    alert("3D preview not supported in this browser or map instance.");
  }
}

/* -------------------------
   CLEAR
   ------------------------- */
function clearPolygon() {
  if (currentPolygon) currentPolygon.setMap(null);
  currentPolygon = null;
  updateKpisAnimated(0, 0, 0, 0, 0, 0);
  updateCharts([], [], [], []);
}

/* -------------------------
   COMPUTE & MODELS
   ------------------------- */
function computeAndUpdate(polygon) {
  try {
    const area = google.maps.geometry.spherical.computeArea(polygon.getPath()); // m^2
    const panels = Math.floor(area / 1.7); // rough footprint per panel
    const panelKw = 0.4; // 400 W typical
    const tilt = Number(el.tiltInput.value) || 15;
    const az = Number(el.azimuthInput.value) || 180;
    const orientationFactor = orientationFactorFromAzimuth(az);
    const tiltFactor = tiltFactorFromTilt(tilt);
    const systemKw = panels * panelKw * orientationFactor * tiltFactor;
    const dailyProduction = systemKw * 4.5; // effective sun-hours
    const monthly = dailyProduction * 30;
    const cost = panels * 25000; // ₹ per panel installed (example)
    const city = el.citySelect.value || "generic";
    const tariff = CITY_TARIFFS[city] || DEFAULT_TARIFF;
    const annualSavings = monthly * 12 * tariff;
    const paybackYears = annualSavings > 0 ? (cost / annualSavings) : Infinity;
    const annualKwh = monthly * 12;
    const annualCO2 = Math.round(annualKwh * CO2_PER_KWH);

    updateKpisAnimated(area.toFixed(1), panels, monthly.toFixed(1), cost, annualCO2, (isFinite(paybackYears) ? paybackYears.toFixed(1) : "—"));

    const monthlySeries = Array.from({ length: 12 }, (_, i) => +(dailyProduction * (0.9 + Math.sin(i) * 0.1) * 30).toFixed(1));
    const cumulativeSavings = monthlySeries.map((v, i) => Math.round(v * tariff * (i + 1)));
    const co2Series = monthlySeries.map(v => +(v * CO2_PER_KWH).toFixed(1));
    const paybackSeries = computePaybackSeries(cost, monthlySeries, tariff);

    updateCharts(monthlySeries, cumulativeSavings, co2Series, paybackSeries);
  } catch (err) {
    console.error("computeAndUpdate error:", err);
    alert("Computation failed. Make sure Google Maps geometry library is available.");
  }
}

function orientationFactorFromAzimuth(az) {
  const diff = Math.min(Math.abs(az - 180), 360 - Math.abs(az - 180));
  if (diff <= 30) return 1.0;
  if (diff <= 60) return 0.92;
  if (diff <= 90) return 0.85;
  return 0.75;
}
function tiltFactorFromTilt(tilt) {
  if (tilt <= 10) return 0.95;
  if (tilt <= 20) return 1.0;
  if (tilt <= 30) return 0.98;
  return 0.94;
}
function computePaybackSeries(cost, monthlySeries, tariff) {
  let accum = 0;
  const arr = [];
  for (let i = 0; i < 60; i++) {
    const monthIndex = i % 12;
    accum += monthlySeries[monthIndex] * tariff;
    arr.push(Math.min(accum, cost));
  }
  return arr;
}

/* -------------------------
   KPI ANIMATIONS
   ------------------------- */
function animateValue(id, start, end, duration = 900) {
  const obj = document.getElementById(id);
  if (!obj) return;
  const s = Number(start) || 0;
  const e = (end === "—") ? end : Number(end);
  let startTime = null;
  function step(timestamp) {
    if (!startTime) startTime = timestamp;
    const progress = Math.min((timestamp - startTime) / duration, 1);
    const current = (typeof e === "number") ? s + (e - s) * progress : e;
    if (typeof current === "number") obj.textContent = formatDisplay(current);
    else obj.textContent = current;
    if (progress < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}
function formatDisplay(v) {
  if (v === Infinity || !isFinite(v)) return "—";
  if (Math.abs(v) >= 1000) return Math.round(v).toLocaleString();
  return Math.round(v);
}
function updateKpisAnimated(area, panels, monthly, cost, annualCO2, payback) {
  animateValue("kpiArea", el.kpiArea.textContent || 0, Number(area));
  animateValue("kpiPanels", el.kpiPanels.textContent || 0, Number(panels));
  animateValue("kpiMonthly", el.kpiMonthly.textContent || 0, Number(monthly));
  animateValue("kpiCost", (el.kpiCost.textContent || "0").replace(/,/g, ""), Number(cost));
  if (el.kpiCO2) el.kpiCO2.textContent = annualCO2 ? Number(annualCO2).toLocaleString() : "—";
  if (el.kpiPayback) el.kpiPayback.textContent = (payback && isFinite(Number(payback))) ? Number(payback).toFixed(1) : "—";
}

/* -------------------------
   CHARTS
   ------------------------- */
function initCharts() {
  try {
    charts.monthly = new Chart(el.monthlyChart.getContext("2d"), {
      type: "bar",
      data: { labels: ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"], datasets: [{ data: [], borderRadius: 8 }] },
      options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } }
    });

    charts.savings = new Chart(el.savingsChart.getContext("2d"), {
      type: "line",
      data: { labels: Array.from({ length: 60 }, (_, i) => `M${i+1}`), datasets: [{ data: [], fill: true, tension: 0.35, pointRadius: 0 }] },
      options: { responsive: true, plugins: { legend: { display: false } } }
    });

    charts.co2 = new Chart(el.co2Chart.getContext("2d"), {
      type: "bar",
      data: { labels: ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"], datasets: [{ data: [], borderRadius: 6 }] },
      options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } }
    });

    charts.payback = new Chart(el.paybackChart.getContext("2d"), {
      type: "line",
      data: { labels: Array.from({ length: 60 }, (_, i) => i+1), datasets: [{ data: [], fill: true, tension: 0.2, pointRadius: 0 }] },
      options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } }
    });
  } catch (err) {
    console.warn("Chart init failed:", err);
  }
}
function updateCharts(m = [], s = [], co2 = [], payback = []) {
  if (charts.monthly) { charts.monthly.data.datasets[0].data = m; charts.monthly.update(); }
  if (charts.savings) { charts.savings.data.datasets[0].data = s; charts.savings.update(); }
  if (charts.co2) { charts.co2.data.datasets[0].data = co2; charts.co2.update(); }
  if (charts.payback) { charts.payback.data.datasets[0].data = payback; charts.payback.update(); }
}

/* -------------------------
   EXPORTS (CSV & PDF)
   ------------------------- */
function exportCSV() {
  const city = el.citySelect.value || "generic";
  const tilt = el.tiltInput.value;
  const az = el.azimuthInput.value;
  const csv = `Generated,${new Date().toLocaleString()}\nCity,${city}\nTilt,${tilt}\nAzimuth,${az}\nArea (m²),Panels,Monthly Energy (kWh),Annual CO2 (kg),Annual Savings (₹),Payback (yrs),Cost (₹)\n${el.kpiArea.textContent},${el.kpiPanels.textContent},${el.kpiMonthly.textContent},${el.kpiCO2.textContent},${calculateAnnualSavings()},${el.kpiPayback.textContent},${el.kpiCost.textContent}`;
  const blob = new Blob([csv], { type: "text/csv" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "SolarSmart_Summary.csv"; a.click();
}
function calculateAnnualSavings() {
  const monthly = Number(el.kpiMonthly.textContent) || 0;
  const city = el.citySelect.value || "generic";
  const tariff = CITY_TARIFFS[city] || DEFAULT_TARIFF;
  return Math.round(monthly * 12 * tariff).toLocaleString();
}

async function exportPDF() {
  if (!window.jspdf) { alert("PDF library not loaded."); return; }
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF("p", "mm", "a4");
  const padding = 14;
  pdf.setFontSize(16); pdf.text("SolarSmart — Rooftop Report", padding, 20);
  pdf.setFontSize(10); pdf.text(`Generated: ${new Date().toLocaleString()}`, padding, 28);
  const city = el.citySelect.value || "generic";
  pdf.text(`City: ${city}    Tilt: ${el.tiltInput.value}°    Azimuth: ${el.azimuthInput.value}°`, padding, 34);
  pdf.setFontSize(11);
  pdf.text(`Area: ${el.kpiArea.textContent} m²`, padding, 44);
  pdf.text(`Panels: ${el.kpiPanels.textContent}`, padding + 90, 44);
  pdf.text(`Monthly Energy: ${el.kpiMonthly.textContent} kWh`, padding, 52);
  pdf.text(`Annual CO2 Saved: ${el.kpiCO2.textContent} kg`, padding + 90, 52);
  pdf.text(`Cost: ₹${el.kpiCost.textContent}`, padding, 60);
  pdf.text(`Estimated Payback: ${el.kpiPayback.textContent} years`, padding + 90, 60);

  if (LOGO_DATA_URL) {
    try { pdf.addImage(LOGO_DATA_URL, "PNG", 160, 10, 36, 18); } catch (e) { console.warn("Logo add failed", e); }
  }

  try { const monthlyImg = charts.monthly.toBase64Image(); pdf.addImage(monthlyImg, "PNG", padding, 72, 180, 50); } catch (e) { console.warn("monthly chart add failed", e); }
  pdf.addPage();
  try { const savingsImg = charts.savings.toBase64Image(); pdf.addImage(savingsImg, "PNG", padding, 20, 180, 60); } catch (e) { console.warn("savings chart add failed", e); }
  try { const co2Img = charts.co2.toBase64Image(); pdf.addImage(co2Img, "PNG", padding, 90, 180, 50); } catch (e) { console.warn("co2 chart add failed", e); }

  pdf.setFontSize(9); pdf.text("Generated via SolarSmart — estimates only", padding, 280);
  pdf.save("SolarSmart_Report.pdf");
}

/* -------------------------
   CHATBOT (runtime-key)
   ------------------------- */
function initChat() {
  if (!el.chatBotButton || !el.chatBotWindow) return;
  el.chatBotButton.onclick = () => el.chatBotWindow.style.display = "flex";
  el.closeChat.onclick = () => el.chatBotWindow.style.display = "none";
  el.sendChat.onclick = () => sendMessageImproved();
  el.chatInput.addEventListener("keydown", (e) => { if (e.key === "Enter") sendMessageImproved(); });
  appendMsg("Hello! I’m your Solar Assistant. Ask me anything ☀️", "bot");
}

function appendMsg(text, who = "bot") {
  const msg = document.createElement("div");
  msg.className = `chatMsg ${who}`;
  msg.textContent = text;
  el.chatMessages.appendChild(msg);
  el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
}

async function sendMessageImproved() {
  const text = el.chatInput.value.trim();
  if (!text) return;
  appendMsg(text, "user");
  el.chatInput.value = "";

  const typing = document.createElement("div");
  typing.className = "chatMsg bot";
  typing.textContent = "Typing…";
  el.chatMessages.appendChild(typing);
  el.chatMessages.scrollTop = el.chatMessages.scrollHeight;

  if (!OPENAI_API_KEY) {
    const key = prompt("Paste your OpenAI API key to enable assistant (won't be saved to disk):");
    if (!key) { typing.remove(); appendMsg("Assistant disabled: API key not provided.", "bot"); return; }
    OPENAI_API_KEY = key.trim();
  }

  const payload = {
    model: "gpt-4o-mini",
    messages: [
      { role: "system", content: "You are a helpful solar assistant. Keep answers concise and practical." },
      { role: "user", content: text }
    ]
  };

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Authorization": `Bearer ${OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`API error ${res.status}: ${errText.substring(0, 200)}`);
    }

    const data = await res.json();
    typing.remove();
    const reply = (data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) ? data.choices[0].message.content : "Sorry, no response.";
    appendMsg(reply, "bot");
  } catch (err) {
    typing.remove();
    appendMsg("Assistant error: " + err.message, "bot");
    // if authentication error, force key re-entry next time
    if (err.message && err.message.toLowerCase().includes("401")) OPENAI_API_KEY = null;
  }
}

/* -------------------------
   END OF FILE
   ------------------------- */
