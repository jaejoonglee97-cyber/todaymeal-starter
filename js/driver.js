(function () {
  "use strict";

  const sb = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);
  const PIN_KEY = "smp08_driver_pin";

  function todayStr() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function escapeHtml(str) {
    return String(str || "").replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  // lunch: 도시락 주5회(월~금), side: 밑반찬 주2회(월·목)
  const SERVICES = {
    lunch: { label: "도시락", days: [1, 2, 3, 4, 5], dayText: "월~금", chip: "chip-lunch" },
    side:  { label: "밑반찬", days: [1, 4],          dayText: "월·목", chip: "chip-side" }
  };
  const DAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];
  function serviceOf(r) { return SERVICES[r.service] ? r.service : "lunch"; }
  function serviceChip(r) {
    const s = SERVICES[serviceOf(r)];
    return '<span class="chip ' + s.chip + '">' + s.label + ' · ' + s.dayText + '</span>';
  }
  function isDeliveryToday(r) { return SERVICES[serviceOf(r)].days.includes(new Date().getDay()); }

  const ORIGIN_ADDRESS = "서울특별시 서대문구 독립문로8길 57";
  function mapsDirectionsUrl(destination) {
    const params = new URLSearchParams({ api: "1", origin: ORIGIN_ADDRESS, destination: destination, travelmode: "driving" });
    return "https://www.google.com/maps/dir/?" + params.toString();
  }

  function rowToRecipient(row) {
    return {
      id: row.id, name: row.name, area: row.area, address: row.address,
      phone: row.phone || "", service: row.service, note: row.note || "",
      driverId: row.driver_id || "", lat: row.lat, lng: row.lng
    };
  }

  // ============================================================
  // PIN 로그인
  // ============================================================
  const pinScreen = document.getElementById("pinScreen");
  const appRoot = document.getElementById("appRoot");
  const pinForm = document.getElementById("pinForm");
  const pinError = document.getElementById("pinError");

  let drivers = [];
  let recipients = [];
  let dailyLog = {};
  let originLatLng = null;
  let currentPin = "";

  async function tryEnter(pin) {
    const { data, error } = await sb.rpc("driver_get_assignments", { p_pin: pin });
    if (error) {
      pinError.textContent = "PIN이 올바르지 않아요.";
      sessionStorage.removeItem(PIN_KEY);
      return false;
    }
    currentPin = pin;
    sessionStorage.setItem(PIN_KEY, pin);
    applyData(data);
    pinScreen.hidden = true;
    appRoot.hidden = false;
    return true;
  }

  function applyData(data) {
    drivers = data.drivers || [];
    recipients = (data.recipients || []).map(rowToRecipient);
    originLatLng = data.origin || null;
    dailyLog = {};
    (data.logs || []).forEach(l => {
      dailyLog[l.recipient_id] = {
        delivered: l.delivered,
        time: l.delivered_at ? new Date(l.delivered_at).toTimeString().slice(0, 5) : ""
      };
    });
  }

  pinForm.addEventListener("submit", async e => {
    e.preventDefault();
    pinError.textContent = "";
    const pin = document.getElementById("pinInput").value.trim();
    const ok = await tryEnter(pin);
    if (ok) boot();
  });

  document.getElementById("refreshBtn").addEventListener("click", async () => {
    const { data, error } = await sb.rpc("driver_get_assignments", { p_pin: currentPin });
    if (error) { alert("새로고침하지 못했어요: " + error.message); return; }
    applyData(data);
    renderAssignment();
    renderMap();
  });

  // ============================================================
  // 화면 구성
  // ============================================================
  const filterSel = document.getElementById("driverFilter");
  const viewSel = document.getElementById("viewFilter");

  function boot() {
    document.getElementById("todayLabel").textContent = todayStr() + " 기준";
    filterSel.innerHTML = '<option value="">전체 배달원 보기</option>' +
      drivers.map(d => '<option value="' + d.id + '">' + escapeHtml(d.name) + '</option>').join("");

    const todayDay = new Date().getDay();
    const todayKinds = Object.keys(SERVICES).filter(k => SERVICES[k].days.includes(todayDay)).map(k => SERVICES[k].label);
    document.getElementById("todayNote").textContent =
      "오늘(" + DAY_NAMES[todayDay] + ") 배달: " + (todayKinds.length ? todayKinds.join(" · ") : "없음 (주말)") +
      " — 도시락은 월~금, 밑반찬은 월·목에 배달해요.";

    renderAssignment();
    renderMap();
  }

  filterSel.addEventListener("change", () => { renderAssignment(); renderMap(); });
  viewSel.addEventListener("change", () => { renderAssignment(); renderMap(); });

  let leafletMap = null;
  let markerLayer = null;

  function addPin(lat, lng, label, cls, title) {
    const icon = L.divIcon({
      className: "",
      html: '<div class="map-pin ' + cls + '" title="' + escapeHtml(title) + '">' + escapeHtml(label) + "</div>",
      iconSize: [28, 28],
      iconAnchor: [14, 14]
    });
    L.marker([lat, lng], { icon, title }).addTo(markerLayer);
  }

  function renderMap() {
    if (typeof L === "undefined") return;
    const mapEl = document.getElementById("deliveryMap");
    if (!mapEl) return;
    if (!leafletMap) {
      leafletMap = L.map(mapEl, { attributionControl: true });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors"
      }).addTo(leafletMap);
    }
    leafletMap.invalidateSize();
    if (markerLayer) markerLayer.remove();
    markerLayer = L.layerGroup().addTo(leafletMap);

    const points = [];
    if (originLatLng) {
      addPin(originLatLng.lat, originLatLng.lng, "복지", "is-base", "서대문노인종합복지관(출발지)");
      points.push([originLatLng.lat, originLatLng.lng]);
    }

    const selected = filterSel.value;
    const targetList = recipients.filter(r => r.lat != null && r.lng != null &&
      (viewSel.value === "all" || isDeliveryToday(r)) && (!selected || r.driverId === selected));
    targetList.forEach(r => {
      const label = (r.name || "").slice(0, 1) || "?";
      addPin(r.lat, r.lng, label, "is-assigned", r.name + " 님");
      points.push([r.lat, r.lng]);
    });

    if (points.length) {
      leafletMap.fitBounds(points, { padding: [32, 32], maxZoom: 16 });
    } else {
      leafletMap.setView([37.5665, 126.9780], 11);
    }
  }

  async function toggleDelivered(id, checked) {
    const { error } = await sb.rpc("driver_mark_delivered", { p_pin: currentPin, p_recipient_id: id, p_delivered: checked });
    if (error) { alert("저장하지 못했어요: " + error.message); return; }
    if (checked) dailyLog[id] = { delivered: true, time: new Date().toTimeString().slice(0, 5) };
    else delete dailyLog[id];
    renderAssignment();
  }

  function renderAssignment() {
    const body = document.getElementById("assignmentBody");
    body.innerHTML = "";

    if (!drivers.length) {
      body.innerHTML = '<div class="card"><p class="caption-text" style="color:var(--ink-muted);">아직 등록된 배달원이 없어요. 관리자 화면(delivery.html)에서 먼저 등록해주세요.</p></div>';
      return;
    }

    const selected = filterSel.value;
    const targetDrivers = selected ? drivers.filter(d => d.id === selected) : drivers;

    targetDrivers.forEach(d => {
      const list = recipients.filter(r => r.driverId === d.id && (viewSel.value === "all" || isDeliveryToday(r)));
      const doneCount = list.filter(r => dailyLog[r.id] && dailyLog[r.id].delivered).length;

      const card = document.createElement("div");
      card.className = "card driver-block";

      const head = document.createElement("div");
      head.className = "driver-block-head";
      head.innerHTML =
        '<div><strong>' + escapeHtml(d.name) + '</strong> <span class="caption-text" style="color:var(--ink-muted);">' +
        escapeHtml(d.vehicle || "") + (d.vehicle ? " · " : "") + escapeHtml(d.phone || "") + '</span></div>' +
        '<span class="chip ' + (list.length && doneCount === list.length ? "chip-ok" : "chip-none") + '">오늘 완료 ' + doneCount + ' / ' + list.length + '</span>';
      card.appendChild(head);

      if (!list.length) {
        const empty = document.createElement("p");
        empty.className = "caption-text";
        empty.style.color = "var(--ink-muted)";
        empty.textContent = viewSel.value === "today" ? "오늘 배달할 곳이 없습니다." : "배정된 배달지가 없습니다.";
        card.appendChild(empty);
      }

      list.forEach(r => {
        const done = dailyLog[r.id] && dailyLog[r.id].delivered;
        const row = document.createElement("div");
        row.className = "delivery-row";
        row.innerHTML =
          '<div class="info"><div><strong>' + escapeHtml(r.name) + ' 님</strong> ' + serviceChip(r) + '</div>' +
          '<div class="addr">' + escapeHtml(r.area) + ' · ' + escapeHtml(r.address) + '</div>' +
          (r.phone ? '<div class="addr">' + escapeHtml(r.phone) + '</div>' : '') +
          (r.note ? '<div class="note">' + escapeHtml(r.note) + '</div>' : '') + '</div>' +
          '<span class="chip ' + (done ? "chip-ok" : "chip-none") + '">' + (done ? "완료 " + escapeHtml(dailyLog[r.id].time) : "대기") + '</span>' +
          '<a class="btn btn-line" style="padding:0 12px;" target="_blank" rel="noopener" href="' + mapsDirectionsUrl(r.area + " " + r.address) + '">길찾기</a>' +
          '<label class="check-label"><input type="checkbox" data-check="' + r.id + '" ' + (done ? "checked" : "") + '> 배달완료</label>';
        card.appendChild(row);
      });

      body.appendChild(card);
    });

    body.querySelectorAll("[data-check]").forEach(cb => {
      cb.addEventListener("change", () => toggleDelivered(cb.dataset.check, cb.checked));
    });
  }

  // 같은 탭에서 새로고침했을 때는 PIN을 다시 묻지 않습니다(세션당 한 번만).
  const savedPin = sessionStorage.getItem(PIN_KEY);
  if (savedPin) {
    tryEnter(savedPin).then(ok => { if (ok) boot(); });
  }

})();
