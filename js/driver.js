(function () {
  "use strict";

  // 기관 DB(Supabase)를 연결하지 않았으면(체험·우리 기관 시험) PIN 화면 대신 안내를 보여 줘요.
  if (!window.TodayMeal || TodayMeal.mode() !== "live") {
    document.getElementById("pinScreen").hidden = true;
    document.getElementById("dbGuide").hidden = false;
    return;
  }

  // Supabase 연결 정보는 다른 화면과 같이 config.js(window.ONUL_CONFIG)에서 읽습니다.
  const cfg = (window.ONUL_CONFIG && window.ONUL_CONFIG.supabase) || {};
  const sb = window.supabase.createClient(cfg.url, cfg.anonKey);
  const PIN_KEY = "todaymeal.driverPin";
  // 이용자 이름은 기본으로 "김○○ 님"처럼 가리고, "이름 전체 보기"를 누를 때만 다 보여 줍니다.
  let showFull = false;

  function todayStr() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function escapeHtml(str) {
    return String(str || "").replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function displayName(name) {
    const trimmed = (name || "").trim();
    return showFull ? trimmed + " 님" : (trimmed ? trimmed[0] + "○○ 님" : "");
  }

  // lunch: 도시락, side: 밑반찬. 배달 요일은 기관 설정 → 사업의 운영 요일을 읽어(delivery-days.js) applyServiceDays()로 채웁니다.
  const SERVICES = {
    lunch: { label: "도시락", days: [], dayText: "", chip: "chip-lunch" },
    side:  { label: "밑반찬", days: [], dayText: "", chip: "chip-side" }
  };
  function applyServiceDays(days) {
    Object.keys(SERVICES).forEach(k => {
      SERVICES[k].days = days[k];
      SERVICES[k].dayText = window.DeliveryDays.text(days[k]);
    });
  }
  applyServiceDays(window.DeliveryDays.DEFAULT);
  function serviceDaysNote() {
    return "도시락은 " + SERVICES.lunch.dayText + ", 밑반찬은 " + SERVICES.side.dayText + "에 배달해요.";
  }
  const DAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];
  function serviceOf(r) { return SERVICES[r.service] ? r.service : "lunch"; }
  function serviceChip(r) {
    const s = SERVICES[serviceOf(r)];
    return '<span class="chip ' + s.chip + '">' + s.label + ' · ' + s.dayText + '</span>';
  }
  const Shift = window.DeliveryShift;
  // 근무표에서 휴일로 정한 날은 배달이 없습니다.
  function isDeliveryToday(r) { return SERVICES[serviceOf(r)].days.includes(new Date().getDay()) && Shift.teamOn() !== "off"; }
  function compareByPlace(a, b) {
    const pa = Shift.parseAddress(a.address), pb = Shift.parseAddress(b.address);
    return String(a.area).localeCompare(String(b.area), "ko") || pa.road.localeCompare(pb.road, "ko") || pa.num - pb.num;
  }

  // 출발지(복지관)는 배달 관리 화면이 기관 설정의 기관명·주소를 settings 표에 저장해 둔 값을 씁니다.
  // 출발지가 없으면 구글 지도가 휴대폰의 지금 위치에서 출발합니다.
  function mapsDirectionsUrl(destination) {
    const params = new URLSearchParams({ api: "1", destination: destination, travelmode: "driving" });
    if (originLatLng && originLatLng.address) params.set("origin", originLatLng.address);
    return "https://www.google.com/maps/dir/?" + params.toString();
  }

  function rowToRecipient(row) {
    return {
      id: row.id, name: row.name, area: row.area, address: row.address,
      phone: row.phone || "", service: row.service, note: row.note || "",
      crewId: row.crew_id || "", lat: row.lat, lng: row.lng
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
  let crews = [];         // { id, name, partnerId, memberIds }
  let recipients = [];
  let shifts = {};        // 근무표 (settings의 "shift_..." 값). 배달원 화면에서는 읽기만 합니다.
  Shift.useStore({ get: name => shifts[name], set: () => {} });
  let dailyLog = {};
  let originLatLng = null;
  let currentPin = "";

  async function tryEnter(pin) {
    const [{ data, error }, days] = await Promise.all([
      sb.rpc("driver_get_assignments", { p_pin: pin }),
      window.DeliveryDays.load(sb, false)
    ]);
    applyServiceDays(days);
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
    crews = (data.crews || []).map(c => ({
      id: c.id, name: c.name, partnerId: c.partner_id || "",
      memberIds: drivers.filter(d => d.crew_id === c.id).map(d => d.id)
    }));
    shifts = data.shifts || {};
    recipients = (data.recipients || []).map(rowToRecipient);
    originLatLng = data.origin || null;
    const originName = (originLatLng && originLatLng.name) || "복지관";
    document.querySelectorAll(".origin-name").forEach(el => { el.textContent = originName; });
    document.querySelectorAll(".origin-text").forEach(el => {
      el.textContent = originLatLng && originLatLng.address ? originName + " (" + originLatLng.address + ")" : "휴대폰의 지금 위치";
    });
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

  const revealToggle = document.getElementById("revealToggle");
  revealToggle.addEventListener("click", () => {
    showFull = !showFull;
    revealToggle.textContent = showFull ? "이름 가리기" : "이름 전체 보기";
    renderAssignment();
    renderMap();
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

  // 오늘 출근하는 근무 조의 2인 1조. 근무 조가 정해지지 않은 날은 모두 보입니다.
  function todayTeam() { return Shift.teamOn(); }
  function onDutyCrews() {
    const team = todayTeam();
    return team === "A" || team === "B"
      ? crews.filter(c => !Shift.crewTeam(c, drivers) || Shift.crewTeam(c, drivers) === team)
      : crews;
  }
  function memberNames(c) {
    return (c.memberIds || []).map(id => drivers.find(d => d.id === id)).filter(Boolean).map(d => d.name).join(" · ");
  }
  // 오늘 보기: 우리 조 대상자 + 오늘 쉬는 교대 짝 조의 대상자 / 전체 보기: 우리 조 담당 대상자
  function listFor(c) {
    const today = viewSel.value !== "all";
    return recipients
      .filter(r => today ? (Shift.onDutyCrew(r, crews, drivers, todayTeam()) === c && isDeliveryToday(r)) : r.crewId === c.id)
      .sort(compareByPlace);
  }
  function targetCrews() {
    const selected = filterSel.value;
    const duty = onDutyCrews();
    return selected ? duty.filter(c => c.id === selected) : duty;
  }

  function boot() {
    document.getElementById("todayLabel").textContent = todayStr() + " 기준";
    const team = todayTeam();
    const duty = onDutyCrews();
    filterSel.innerHTML = '<option value="">' + (duty.length === crews.length ? "전체 2인 1조 보기" : "오늘 출근한 " + team + "조 전체 보기") + '</option>' +
      duty.map(c => '<option value="' + c.id + '">' + escapeHtml(c.name + " · " + memberNames(c)) + '</option>').join("");

    const todayDay = new Date().getDay();
    const todayKinds = Object.keys(SERVICES).filter(k => SERVICES[k].days.includes(todayDay)).map(k => SERVICES[k].label);
    document.getElementById("todayNote").textContent =
      "오늘(" + DAY_NAMES[todayDay] + ") 배달: " + (team === "off" ? "없음 (근무표상 휴일)" : todayKinds.length ? todayKinds.join(" · ") : "없음 (주말)") +
      (team === "A" || team === "B" ? " · " + team + "조 출근" : team === "" ? " · 근무 조 미정" : "") +
      " — " + serviceDaysNote();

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
    if (originLatLng && originLatLng.lat != null && originLatLng.lng != null) {
      addPin(originLatLng.lat, originLatLng.lng, "복지", "is-base", (originLatLng.name || "복지관") + "(출발지)");
      points.push([originLatLng.lat, originLatLng.lng]);
    }

    const targetList = [].concat(...targetCrews().map(listFor)).filter(r => r.lat != null && r.lng != null);
    targetList.forEach(r => {
      const label = (r.name || "").slice(0, 1) || "?";
      addPin(r.lat, r.lng, label, "is-assigned", displayName(r.name));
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

    if (!crews.length) {
      body.innerHTML = '<div class="card"><p class="caption-text" style="color:var(--ink-muted);">아직 2인 1조가 없어요. 관리자 화면(delivery.html)의 근무 조 편성에서 먼저 만들어 주세요.</p></div>';
      return;
    }

    targetCrews().forEach(d => {
      const list = listFor(d);
      const doneCount = list.filter(r => dailyLog[r.id] && dailyLog[r.id].delivered).length;

      const card = document.createElement("div");
      card.className = "card driver-block";

      const head = document.createElement("div");
      head.className = "driver-block-head";
      head.innerHTML =
        '<div><strong>' + escapeHtml(d.name) + '</strong> <span class="caption-text" style="color:var(--ink-muted);">' +
        escapeHtml(memberNames(d)) + '</span></div>' +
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
          '<div class="info"><div><strong>' + escapeHtml(displayName(r.name)) + '</strong> ' + serviceChip(r) + '</div>' +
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
