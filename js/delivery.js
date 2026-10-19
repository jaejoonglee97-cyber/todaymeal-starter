(function () {
  "use strict";

  const sb = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);

  let showFull = false;
  let drivers = [];
  let recipients = [];
  let dailyLog = {};      // 오늘 날짜 기준 배달완료 기록 (배달 배정·현황 탭)
  let kakaoKey = "";
  let originLatLng = null;
  let booted = false;

  function todayStr() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function escapeHtml(str) {
    return String(str || "").replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }
  function maskName(name) {
    const trimmed = (name || "").trim();
    if (!trimmed) return "";
    return trimmed[0] + "○○ 님";
  }
  function displayName(name) {
    return escapeHtml(showFull ? name + " 님" : maskName(name));
  }

  // ---------- 행 <-> 화면 데이터 변환 (Supabase는 snake_case) ----------
  function rowToRecipient(row) {
    return {
      id: row.id, name: row.name, area: row.area, address: row.address,
      phone: row.phone || "", service: row.service, note: row.note || "",
      driverId: row.driver_id || "", lat: row.lat, lng: row.lng
    };
  }

  // ---------- 서비스 구분 ----------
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
  function isDeliveryToday(r) {
    return SERVICES[serviceOf(r)].days.includes(new Date().getDay());
  }
  function servicesOnDate(dateStr) {
    const dow = new Date(dateStr + "T00:00:00").getDay();
    return Object.keys(SERVICES).filter(k => SERVICES[k].days.includes(dow));
  }
  function isScheduledOn(r, dateStr) {
    return servicesOnDate(dateStr).includes(serviceOf(r));
  }
  function dayLabel(dateStr) {
    const d = new Date(dateStr + "T00:00:00");
    const dow = DAY_NAMES[d.getDay()];
    return dateStr === todayStr() ? "오늘(" + dow + ")" : (d.getMonth() + 1) + "월 " + d.getDate() + "일(" + dow + ")";
  }
  function parseService(text) {
    const t = String(text || "").trim();
    return /반찬/.test(t) ? "side" : "lunch";
  }

  // ============================================================
  // 로그인
  // ============================================================
  const loginScreen = document.getElementById("loginScreen");
  const appRoot = document.getElementById("appRoot");
  const loginForm = document.getElementById("loginForm");
  const loginError = document.getElementById("loginError");
  const loadingBanner = document.getElementById("loadingBanner");

  loginForm.addEventListener("submit", async e => {
    e.preventDefault();
    loginError.textContent = "";
    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) loginError.textContent = "로그인에 실패했어요: " + error.message;
  });

  document.getElementById("logoutBtn").addEventListener("click", async () => {
    await sb.auth.signOut();
  });

  sb.auth.onAuthStateChange((_event, session) => {
    if (session) {
      loginScreen.hidden = true;
      appRoot.hidden = false;
      document.getElementById("accountEmail").textContent = session.user.email || "";
      boot();
    } else {
      loginScreen.hidden = false;
      appRoot.hidden = true;
      booted = false;
    }
  });

  // ============================================================
  // 데이터 불러오기 (Supabase)
  // ============================================================
  async function loadDrivers() {
    const { data, error } = await sb.from("drivers").select("*").order("name");
    if (error) { alert("배달원 목록을 불러오지 못했어요: " + error.message); return; }
    drivers = data || [];
  }
  async function loadRecipients() {
    const { data, error } = await sb.from("recipients").select("*").order("name");
    if (error) { alert("대상자 목록을 불러오지 못했어요: " + error.message); return; }
    recipients = (data || []).map(rowToRecipient);
  }
  async function loadSettings() {
    const { data } = await sb.from("settings").select("*");
    const map = {};
    (data || []).forEach(s => { map[s.key] = s.value; });
    kakaoKey = (map.kakao_key && map.kakao_key.key) || "";
    originLatLng = map.origin_latlng || null;
    document.getElementById("kakaoKeyInput").value = kakaoKey;
  }
  async function loadLogForDate(dateStr) {
    const { data } = await sb.from("delivery_logs").select("recipient_id, delivered, delivered_at").eq("delivery_date", dateStr);
    const map = {};
    (data || []).forEach(l => {
      map[l.recipient_id] = {
        delivered: l.delivered,
        time: l.delivered_at ? new Date(l.delivered_at).toTimeString().slice(0, 5) : ""
      };
    });
    return map;
  }

  async function boot() {
    if (booted) { renderAll(); return; }
    booted = true;
    loadingBanner.hidden = false;
    await Promise.all([loadDrivers(), loadRecipients(), loadSettings()]);
    loadingBanner.hidden = true;
    renderAll();
  }

  function renderAll() {
    fillDriverSelects();
    renderRecipients();
    renderDrivers();
    renderAssignment();
    renderCalendar();
    renderDashboard();
  }

  function driverName(id) {
    const d = drivers.find(x => x.id === id);
    return d ? d.name : "";
  }
  function assignedCount(driverId) {
    return recipients.filter(r => r.driverId === driverId).length;
  }

  // ---------- 샘플 데이터 (수동으로 눌러야만 들어갑니다) ----------
  function buildSampleDrivers() {
    const rows = [
      ["김영호", "충현동", "다마스"], ["이순자", "충현동", "도보"],
      ["박정민", "천연동", "도보"], ["최미경", "천연동", "자전거"],
      ["정동훈", "북아현동", "다마스"], ["강은숙", "북아현동", "도보"],
      ["조성철", "신촌동", "승용차"], ["윤혜진", "신촌동", "도보"],
      ["장기석", "연희동", "다마스"], ["임경희", "연희동", "승용차"],
      ["한상우", "홍제1동", "다마스"], ["오지영", "홍제1동", "도보"],
      ["서병철", "홍제2동", "오토바이"], ["신옥자", "홍제2동", "도보"],
      ["권태호", "홍제3동", "승용차"], ["황미란", "홍제3동", "도보"],
      ["안재민", "홍은1동", "다마스"], ["송정희", "홍은1동", "도보"],
      ["류성민", "홍은2동", "오토바이"], ["전명숙", "홍은2동", "도보"],
      ["홍준기", "남가좌1동", "다마스"], ["고영미", "남가좌1동", "자전거"],
      ["문상철", "남가좌2동", "승용차"], ["양선희", "남가좌2동", "도보"],
      ["배동수", "북가좌1동", "다마스"], ["백현숙", "북가좌1동", "도보"],
      ["허진우", "북가좌2동", "오토바이"], ["남궁희", "북가좌2동", "도보"],
      ["노승현", "충현동, 천연동", "승용차"], ["하은정", "연희동, 신촌동", "다마스"]
    ];
    return rows.map(r => ({ name: r[0], phone: "", area: r[1], vehicle: r[2] }));
  }
  function buildSampleRecipients(driverRows) {
    // [이름, 구역, 주소, 구분, 담당 배달원 순번(0=미배정), 특이사항]
    const rows = [
      ["김순례", "충현동", "충정로 23길 15", "lunch", 1, "계단 2층"],
      ["이옥분", "충현동", "충정로 25길 7", "side", 2, ""],
      ["박복순", "천연동", "통일로 29길 8", "lunch", 3, "귀가 어두우심, 문 두드리고 크게 불러주세요"],
      ["최말자", "천연동", "통일로 27길 11-3", "lunch", 4, ""],
      ["정영길", "북아현동", "북아현로 14길 22", "side", 5, "개 있음, 대문 밖 보관함 이용"],
      ["강금례", "북아현동", "북아현로 22길 5", "lunch", 6, "저염식"],
      ["조남순", "신촌동", "연세로 5다길 9", "lunch", 7, ""],
      ["윤기순", "신촌동", "신촌로 12길 30", "side", 8, "오전 11시 이후 방문"],
      ["장춘자", "연희동", "연희로 11길 18", "lunch", 9, "엘리베이터 없음, 4층"],
      ["임덕수", "연희동", "연희맛로 17-4", "lunch", 10, ""],
      ["한정순", "연희동", "연희로 25길 6", "side", 30, "지난번 반찬통 회수 필요"],
      ["오상례", "홍제1동", "홍제내길 41", "lunch", 11, ""],
      ["서막례", "홍제1동", "통일로 37길 12", "side", 12, "새우 알레르기"],
      ["신복동", "홍제2동", "홍제내2길 8", "lunch", 13, "대문 비밀번호 1357"],
      ["권순덕", "홍제2동", "통일로 40길 3", "lunch", 14, ""],
      ["황영자", "홍제3동", "세검정로 1길 25", "lunch", 15, "경사로 미끄러움 주의"],
      ["안봉순", "홍제3동", "세검정로 6길 14", "side", 16, ""],
      ["송길자", "홍은1동", "홍은중앙로 3길 19", "lunch", 17, "부재 시 옆집(102호)에 맡김"],
      ["류정애", "홍은1동", "홍은중앙로 7길 6", "side", 18, ""],
      ["전갑순", "홍은2동", "홍은중앙로 10길 11", "lunch", 19, "고양이 2마리"],
      ["홍귀남", "홍은2동", "홍은중앙로 12길 4", "side", 20, ""],
      ["고순임", "남가좌1동", "모래내로 15길 20", "side", 21, "전화 후 방문"],
      ["문영순", "남가좌1동", "모래내로 19길 8", "lunch", 22, ""],
      ["양만석", "남가좌2동", "가좌로 7길 13", "lunch", 23, "보청기 사용"],
      ["배점례", "남가좌2동", "가좌로 11길 2", "side", 24, ""],
      ["백순이", "북가좌1동", "증가로 10길 16", "lunch", 25, "저염식"],
      ["허정자", "북가좌1동", "증가로 14길 9", "side", 26, ""],
      ["남분이", "북가좌2동", "수색로 6길 21", "lunch", 0, "신규 대상자"],
      ["노금순", "충현동", "충정로 31길 4", "side", 0, "신규 대상자"],
      ["하성자", "홍제3동", "세검정로 4길 7", "lunch", 0, ""]
    ];
    return rows.map(r => ({
      name: r[0], area: r[1], address: r[2], service: r[3],
      driver_id: r[4] ? (driverRows[r[4] - 1] ? driverRows[r[4] - 1].id : null) : null,
      note: r[5], phone: ""
    }));
  }

  document.getElementById("sampleResetBtn").addEventListener("click", async () => {
    if (!confirm("샘플 배달원 30명 · 대상자 30명을 지금 목록에 추가로 넣을까요? (기존 데이터는 지우지 않아요)")) return;
    const { data: insertedDrivers, error: dErr } = await sb.from("drivers").insert(buildSampleDrivers()).select();
    if (dErr) { alert("배달원 샘플을 넣지 못했어요: " + dErr.message); return; }
    const { error: rErr } = await sb.from("recipients").insert(buildSampleRecipients(insertedDrivers));
    if (rErr) { alert("대상자 샘플을 넣지 못했어요: " + rErr.message); return; }
    await loadDrivers();
    await loadRecipients();
    renderAll();
    renderMap();
    alert("샘플 데이터를 추가했어요.");
  });

  // ---------- 길찾기(구글 지도) ----------
  const ORIGIN_ADDRESS = "서울특별시 서대문구 독립문로8길 57";
  function mapsDirectionsUrl(destination) {
    const params = new URLSearchParams({
      api: "1", origin: ORIGIN_ADDRESS, destination: destination, travelmode: "driving"
    });
    return "https://www.google.com/maps/dir/?" + params.toString();
  }

  // ---------- 지도 · 지오코딩 · 지도 기준 자동 배정 ----------
  const kakaoKeyInput = document.getElementById("kakaoKeyInput");
  document.getElementById("kakaoKeySave").addEventListener("click", async () => {
    kakaoKey = kakaoKeyInput.value.trim();
    const { error } = await sb.from("settings").upsert({ key: "kakao_key", value: { key: kakaoKey } });
    if (error) { alert("키를 저장하지 못했어요: " + error.message); return; }
    alert("카카오 API 키를 저장했어요. (로그인한 직원 모두가 같은 키를 씁니다)");
  });

  async function kakaoGeocode(address, key) {
    const res = await fetch("https://dapi.kakao.com/v2/local/search/address.json?query=" + encodeURIComponent(address), {
      headers: { Authorization: "KakaoAK " + key }
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    const doc = data.documents && data.documents[0];
    if (!doc) return null;
    return { lat: parseFloat(doc.y), lng: parseFloat(doc.x) };
  }

  function renderGeocodeFails(fails) {
    const box = document.getElementById("geocodeFails");
    if (!fails.length) { box.innerHTML = ""; return; }
    box.innerHTML = '<p class="caption-text" style="color:var(--danger-fg);margin:0 0 var(--space-2);">주소를 찾지 못했어요 (' + fails.length + '건) — 주소를 다듬은 뒤 다시 눌러주세요.</p>' +
      fails.map(f => '<div class="geo-fail-row"><div class="info"><strong>' + escapeHtml(f.name) + '</strong><div class="addr" style="color:var(--ink-muted);font-size:12px;">' + escapeHtml(f.area + " " + f.address) + '</div></div></div>').join("");
  }

  document.getElementById("geocodeBtn").addEventListener("click", async () => {
    const status = document.getElementById("geocodeStatus");
    if (!kakaoKey) { status.textContent = "먼저 카카오 API 키를 저장해주세요."; return; }

    if (!originLatLng) {
      try {
        const o = await kakaoGeocode(ORIGIN_ADDRESS, kakaoKey);
        if (o) {
          originLatLng = o;
          await sb.from("settings").upsert({ key: "origin_latlng", value: o });
        }
      } catch (e) { /* 출발지 변환 실패는 무시하고 계속 진행 */ }
    }

    const targets = recipients.filter(r => r.lat == null || r.lng == null);
    if (!targets.length) { status.textContent = "모든 대상자의 좌표가 이미 연결돼 있어요."; renderMap(); return; }

    const fails = [];
    let done = 0;
    for (const r of targets) {
      status.textContent = "좌표 연결 중… (" + (done + 1) + " / " + targets.length + ")";
      try {
        const point = await kakaoGeocode((r.area + " " + r.address).trim(), kakaoKey);
        if (point) {
          r.lat = point.lat; r.lng = point.lng;
          await sb.from("recipients").update({ lat: point.lat, lng: point.lng }).eq("id", r.id);
        } else {
          fails.push(r);
        }
      } catch (e) {
        fails.push(r);
      }
      done++;
    }
    status.textContent = "완료 — 성공 " + (targets.length - fails.length) + "건, 실패 " + fails.length + "건";
    renderGeocodeFails(fails);
    renderMap();
  });

  function haversine(lat1, lng1, lat2, lng2) {
    const R = 6371000;
    const toRad = d => d * Math.PI / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function kmeansClusters(points, k, iterations) {
    iterations = iterations || 8;
    if (k <= 0 || !points.length) return [];
    k = Math.min(k, points.length);
    const sorted = points.slice().sort((a, b) => a.lat - b.lat);
    let centroids = [];
    for (let i = 0; i < k; i++) {
      const idx = Math.round(i * (sorted.length - 1) / Math.max(1, k - 1));
      centroids.push({ lat: sorted[idx].lat, lng: sorted[idx].lng });
    }
    let assignment = new Array(points.length).fill(0);
    for (let iter = 0; iter < iterations; iter++) {
      for (let i = 0; i < points.length; i++) {
        let best = 0, bestD = Infinity;
        for (let c = 0; c < k; c++) {
          const d = haversine(points[i].lat, points[i].lng, centroids[c].lat, centroids[c].lng);
          if (d < bestD) { bestD = d; best = c; }
        }
        assignment[i] = best;
      }
      const sums = Array.from({ length: k }, () => ({ lat: 0, lng: 0, n: 0 }));
      points.forEach((p, i) => { const c = assignment[i]; sums[c].lat += p.lat; sums[c].lng += p.lng; sums[c].n++; });
      centroids = sums.map((s, c) => s.n ? { lat: s.lat / s.n, lng: s.lng / s.n } : centroids[c]);
    }
    const clusters = Array.from({ length: k }, () => []);
    points.forEach((p, i) => clusters[assignment[i]].push(p));
    return clusters;
  }

  async function persistDriverAssignments(pairs) {
    await Promise.all(pairs.map(p => sb.from("recipients").update({ driver_id: p.driverId || null }).eq("id", p.id)));
  }

  document.getElementById("mapAssignBtn").addEventListener("click", async () => {
    if (!drivers.length) { alert("배달원을 먼저 등록해주세요."); return; }
    const withCoords = recipients.filter(r => !r.driverId && r.lat != null && r.lng != null);
    const withoutCoords = recipients.filter(r => !r.driverId && (r.lat == null || r.lng == null)).length;
    if (!withCoords.length) { alert("좌표가 연결된 미배정 대상자가 없어요. 먼저 '주소 좌표 연결하기'를 눌러주세요."); return; }

    const clusters = kmeansClusters(withCoords.map(r => ({ id: r.id, lat: r.lat, lng: r.lng })), drivers.length);
    const loadBal = drivers.map(d => ({ id: d.id, count: assignedCount(d.id) }));
    const changes = [];
    clusters.sort((a, b) => b.length - a.length).forEach(cluster => {
      loadBal.sort((a, b) => a.count - b.count);
      const target = loadBal[0];
      cluster.forEach(p => {
        const r = recipients.find(x => x.id === p.id);
        if (r) { r.driverId = target.id; changes.push({ id: r.id, driverId: target.id }); }
      });
      target.count += cluster.length;
    });
    await persistDriverAssignments(changes);
    renderAssignment();
    renderRecipients();
    renderDashboard();
    renderMap();
    alert(withCoords.length + "명을 지도 기준으로 자동 배정했어요." + (withoutCoords ? " (좌표 없는 " + withoutCoords + "명은 제외)" : ""));
  });

  let leafletMap = null;
  let markerLayer = null;

  function addPin(lat, lng, label, cls, title) {
    const icon = L.divIcon({
      className: "",
      html: '<div class="map-pin ' + cls + '" title="' + escapeHtml(title) + '">' + escapeHtml(label) + "</div>",
      iconSize: [28, 28], iconAnchor: [14, 14]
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
        maxZoom: 19, attribution: "&copy; OpenStreetMap contributors"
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
    recipients.forEach(r => {
      if (r.lat == null || r.lng == null) return;
      const label = (r.name || "").slice(0, 1) || "?";
      const cls = r.driverId ? "is-assigned" : "is-unassigned";
      const title = (showFull ? r.name + " 님" : maskName(r.name)) + (r.driverId ? " · " + driverName(r.driverId) : " · 미배정");
      addPin(r.lat, r.lng, label, cls, title);
      points.push([r.lat, r.lng]);
    });

    if (points.length) leafletMap.fitBounds(points, { padding: [32, 32], maxZoom: 16 });
    else leafletMap.setView([37.5665, 126.9780], 11);
  }

  // ---------- 엑셀 업로드 ----------
  function downloadTemplate(headers, sampleRow, fileName) {
    const ws = XLSX.utils.aoa_to_sheet([headers, sampleRow]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "시트1");
    XLSX.writeFile(wb, fileName);
  }
  function readExcelRows(file, onRows) {
    const isCsv = /\.csv$/i.test(file.name);
    const reader = new FileReader();
    reader.onload = e => {
      const wb = isCsv
        ? XLSX.read(e.target.result, { type: "string" })
        : XLSX.read(new Uint8Array(e.target.result), { type: "array" });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      onRows(XLSX.utils.sheet_to_json(sheet, { defval: "" }));
    };
    if (isCsv) reader.readAsText(file, "utf-8");
    else reader.readAsArrayBuffer(file);
  }
  function cell(row, key) { return String(row[key] ?? "").trim(); }

  document.getElementById("recipientTemplateBtn").addEventListener("click", () => {
    downloadTemplate(["이름", "구역", "주소", "연락처", "구분", "특이사항"], ["김철수", "연희동", "연희로 11길 18", "010-0000-0000", "도시락", "계단 3층"], "대상자_양식.xlsx");
  });

  document.getElementById("recipientExcelInput").addEventListener("change", async e => {
    const file = e.target.files[0];
    if (!file) return;
    readExcelRows(file, async rows => {
      const toInsert = [];
      let skipped = 0;
      rows.forEach(row => {
        const name = cell(row, "이름");
        const area = cell(row, "구역");
        const address = cell(row, "주소");
        if (!name || !area || !address) { skipped++; return; }
        toInsert.push({
          name, area, address,
          phone: cell(row, "연락처"),
          service: parseService(cell(row, "구분")),
          note: cell(row, "특이사항")
        });
      });
      if (toInsert.length) {
        const { error } = await sb.from("recipients").insert(toInsert);
        if (error) { alert("추가하지 못했어요: " + error.message); return; }
        await loadRecipients();
      }
      renderRecipients();
      renderDashboard();
      alert("대상자 " + toInsert.length + "명을 추가했어요." + (skipped ? " (이름·구역·주소가 없는 " + skipped + "줄은 건너뜀)" : ""));
      e.target.value = "";
    });
  });

  document.getElementById("recipientClearBtn").addEventListener("click", async () => {
    if (!recipients.length) return;
    if (!confirm("대상자 목록 " + recipients.length + "건을 모두 삭제할까요? 되돌릴 수 없어요.")) return;
    const { error } = await sb.from("recipients").delete().not("id", "is", null);
    if (error) { alert("삭제하지 못했어요: " + error.message); return; }
    recipients = [];
    renderRecipients();
    renderDashboard();
  });

  document.getElementById("driverTemplateBtn").addEventListener("click", () => {
    downloadTemplate(["이름", "연락처", "담당구역", "이동수단"], ["김배달", "010-0000-0000", "연희동, 신촌동", "다마스"], "배달원_양식.xlsx");
  });

  document.getElementById("driverExcelInput").addEventListener("change", async e => {
    const file = e.target.files[0];
    if (!file) return;
    readExcelRows(file, async rows => {
      const toInsert = [];
      let skipped = 0;
      rows.forEach(row => {
        const name = cell(row, "이름");
        if (!name) { skipped++; return; }
        toInsert.push({
          name, phone: cell(row, "연락처"), area: cell(row, "담당구역"), vehicle: cell(row, "이동수단")
        });
      });
      if (toInsert.length) {
        const { error } = await sb.from("drivers").insert(toInsert);
        if (error) { alert("추가하지 못했어요: " + error.message); return; }
        await loadDrivers();
      }
      renderDrivers();
      renderRecipients();
      renderDashboard();
      alert("배달원 " + toInsert.length + "명을 추가했어요." + (skipped ? " (이름이 없는 " + skipped + "줄은 건너뜀)" : ""));
      e.target.value = "";
    });
  });

  document.getElementById("driverClearBtn").addEventListener("click", async () => {
    if (!drivers.length) return;
    if (!confirm("배달원 목록 " + drivers.length + "건을 모두 삭제할까요? 배정된 대상자는 미배정 상태가 돼요.")) return;
    const { error } = await sb.from("drivers").delete().not("id", "is", null);
    if (error) { alert("삭제하지 못했어요: " + error.message); return; }
    recipients.forEach(r => { r.driverId = ""; });
    drivers = [];
    renderDrivers();
    renderRecipients();
    renderDashboard();
  });

  // ---------- 이름 전체 보기 토글 ----------
  const revealToggle = document.getElementById("revealToggle");
  revealToggle.addEventListener("click", () => {
    showFull = !showFull;
    revealToggle.textContent = showFull ? "이름 가리기" : "이름 전체 보기";
    renderRecipients();
    renderAssignment();
    renderDashboard();
    renderMap();
  });

  // ---------- 화면 전환 ----------
  const tabButtons = document.querySelectorAll(".tab-btn");
  tabButtons.forEach(btn => {
    btn.addEventListener("click", () => {
      tabButtons.forEach(b => { b.classList.remove("btn-dark"); b.classList.add("btn-line"); });
      btn.classList.remove("btn-line");
      btn.classList.add("btn-dark");
      document.querySelectorAll(".tab-panel").forEach(p => p.classList.remove("active"));
      document.getElementById("tab-" + btn.dataset.tab).classList.add("active");
      if (btn.dataset.tab === "dashboard") renderDashboard();
      if (btn.dataset.tab === "assignment") { renderAssignment(); renderMap(); }
    });
  });
  tabButtons[0].classList.remove("btn-line");
  tabButtons[0].classList.add("btn-dark");

  // ---------- 대상자 관리 ----------
  const recipientForm = document.getElementById("recipientForm");
  const recipientFormCancel = document.getElementById("recipientFormCancel");

  function fillDriverSelects() {
    const selects = [document.getElementById("rDriver"), document.getElementById("recipientFilterDriver")];
    selects.forEach(sel => {
      const keepValue = sel.value;
      const isFilter = sel.id === "recipientFilterDriver";
      sel.innerHTML = isFilter ? '<option value="">전체 배달원</option>' : '<option value="">미배정</option>';
      drivers.forEach(d => {
        const opt = document.createElement("option");
        opt.value = d.id;
        opt.textContent = d.name;
        sel.appendChild(opt);
      });
      sel.value = keepValue;
    });
  }

  recipientForm.addEventListener("submit", async e => {
    e.preventDefault();
    const id = document.getElementById("recipientId").value;
    const form = {
      name: document.getElementById("rName").value.trim(),
      area: document.getElementById("rArea").value.trim(),
      address: document.getElementById("rAddress").value.trim(),
      phone: document.getElementById("rPhone").value.trim(),
      driverId: document.getElementById("rDriver").value,
      service: document.getElementById("rService").value,
      note: document.getElementById("rNote").value.trim()
    };
    if (!form.name || !form.area || !form.address) return;

    const row = {
      name: form.name, area: form.area, address: form.address, phone: form.phone,
      service: form.service, note: form.note, driver_id: form.driverId || null
    };

    if (id) {
      const { error } = await sb.from("recipients").update(row).eq("id", id);
      if (error) { alert("저장하지 못했어요: " + error.message); return; }
      const idx = recipients.findIndex(r => r.id === id);
      if (idx > -1) recipients[idx] = { ...recipients[idx], ...form };
    } else {
      const { data, error } = await sb.from("recipients").insert(row).select().single();
      if (error) { alert("저장하지 못했어요: " + error.message); return; }
      recipients.push(rowToRecipient(data));
    }
    resetRecipientForm();
    renderRecipients();
    renderDashboard();
  });

  recipientFormCancel.addEventListener("click", resetRecipientForm);

  function resetRecipientForm() {
    recipientForm.reset();
    document.getElementById("recipientId").value = "";
    document.getElementById("recipientFormTitle").textContent = "대상자 등록";
    recipientFormCancel.style.display = "none";
  }

  function editRecipient(id) {
    const r = recipients.find(x => x.id === id);
    if (!r) return;
    document.getElementById("recipientId").value = r.id;
    document.getElementById("rName").value = r.name;
    document.getElementById("rArea").value = r.area;
    document.getElementById("rAddress").value = r.address;
    document.getElementById("rPhone").value = r.phone;
    document.getElementById("rDriver").value = r.driverId || "";
    document.getElementById("rService").value = serviceOf(r);
    document.getElementById("rNote").value = r.note;
    document.getElementById("recipientFormTitle").textContent = "대상자 정보 수정";
    recipientFormCancel.style.display = "inline-flex";
    document.getElementById("tab-recipients").scrollIntoView({ behavior: "smooth" });
  }

  async function deleteRecipient(id) {
    if (!confirm("이 대상자를 삭제할까요?")) return;
    const { error } = await sb.from("recipients").delete().eq("id", id);
    if (error) { alert("삭제하지 못했어요: " + error.message); return; }
    recipients = recipients.filter(r => r.id !== id);
    renderRecipients();
    renderDashboard();
  }

  document.getElementById("recipientSearch").addEventListener("input", renderRecipients);
  document.getElementById("recipientFilterDriver").addEventListener("change", renderRecipients);
  document.getElementById("recipientFilterService").addEventListener("change", renderRecipients);

  function renderRecipients() {
    fillDriverSelects();
    const keyword = document.getElementById("recipientSearch").value.trim().toLowerCase();
    const filterDriver = document.getElementById("recipientFilterDriver").value;
    const filterService = document.getElementById("recipientFilterService").value;
    const tbody = document.getElementById("recipientTableBody");
    tbody.innerHTML = "";

    const filtered = recipients.filter(r => {
      const matchKeyword = !keyword || [r.name, r.area, r.address].some(v => (v || "").toLowerCase().includes(keyword));
      const matchDriver = !filterDriver || r.driverId === filterDriver;
      const matchService = !filterService || serviceOf(r) === filterService;
      return matchKeyword && matchDriver && matchService;
    });

    const lunchN = recipients.filter(r => serviceOf(r) === "lunch").length;
    document.getElementById("recipientCountSub").textContent =
      "전체 " + recipients.length + "명(도시락 " + lunchN + " · 밑반찬 " + (recipients.length - lunchN) + ") 중 " + filtered.length + "명 표시";

    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="8" class="caption-text" style="color:var(--ink-muted);padding:var(--space-4) 0;">등록된 대상자가 없습니다.</td></tr>';
      return;
    }

    filtered.forEach(r => {
      const chip = r.driverId
        ? '<span class="chip chip-ok">' + escapeHtml(driverName(r.driverId)) + '</span>'
        : '<span class="chip chip-none">미배정</span>';
      const tr = document.createElement("tr");
      tr.innerHTML =
        '<td>' + displayName(r.name) + '</td>' +
        '<td style="white-space:nowrap;">' + serviceChip(r) + '</td>' +
        '<td>' + escapeHtml(r.area) + '</td>' +
        '<td>' + escapeHtml(r.address) + '</td>' +
        '<td>' + escapeHtml(r.phone) + '</td>' +
        '<td>' + chip + '</td>' +
        '<td>' + escapeHtml(r.note) + '</td>' +
        '<td style="white-space:nowrap;">' +
          '<button type="button" class="btn btn-line" style="padding:0 12px;" data-edit="' + r.id + '">수정</button> ' +
          '<button type="button" class="btn btn-line" style="padding:0 12px;color:var(--danger-fg);" data-del="' + r.id + '">삭제</button>' +
        '</td>';
      tbody.appendChild(tr);
    });

    tbody.querySelectorAll("[data-edit]").forEach(b => b.addEventListener("click", () => editRecipient(b.dataset.edit)));
    tbody.querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", () => deleteRecipient(b.dataset.del)));
  }

  // ---------- 배달원 관리 ----------
  const driverForm = document.getElementById("driverForm");
  const driverFormCancel = document.getElementById("driverFormCancel");

  driverForm.addEventListener("submit", async e => {
    e.preventDefault();
    const id = document.getElementById("driverId").value;
    const row = {
      name: document.getElementById("dName").value.trim(),
      phone: document.getElementById("dPhone").value.trim(),
      area: document.getElementById("dArea").value.trim(),
      vehicle: document.getElementById("dVehicle").value.trim()
    };
    if (!row.name) return;

    if (id) {
      const { error } = await sb.from("drivers").update(row).eq("id", id);
      if (error) { alert("저장하지 못했어요: " + error.message); return; }
      const idx = drivers.findIndex(d => d.id === id);
      if (idx > -1) drivers[idx] = { ...drivers[idx], ...row };
    } else {
      const { data, error } = await sb.from("drivers").insert(row).select().single();
      if (error) { alert("저장하지 못했어요: " + error.message); return; }
      drivers.push(data);
    }
    resetDriverForm();
    renderDrivers();
    renderRecipients();
    renderDashboard();
  });

  driverFormCancel.addEventListener("click", resetDriverForm);

  function resetDriverForm() {
    driverForm.reset();
    document.getElementById("driverId").value = "";
    document.getElementById("driverFormTitle").textContent = "배달원 등록";
    driverFormCancel.style.display = "none";
  }

  function editDriver(id) {
    const d = drivers.find(x => x.id === id);
    if (!d) return;
    document.getElementById("driverId").value = d.id;
    document.getElementById("dName").value = d.name;
    document.getElementById("dPhone").value = d.phone;
    document.getElementById("dArea").value = d.area;
    document.getElementById("dVehicle").value = d.vehicle;
    document.getElementById("driverFormTitle").textContent = "배달원 정보 수정";
    driverFormCancel.style.display = "inline-flex";
    document.getElementById("tab-drivers").scrollIntoView({ behavior: "smooth" });
  }

  async function deleteDriver(id) {
    const count = assignedCount(id);
    if (count > 0 && !confirm("이 배달원에게 배정된 대상자가 " + count + "명 있습니다. 미배정 상태로 변경하고 삭제할까요?")) return;
    const { error } = await sb.from("drivers").delete().eq("id", id);
    if (error) { alert("삭제하지 못했어요: " + error.message); return; }
    // DB의 외래키(on delete set null)가 recipients.driver_id를 이미 비웠으므로 화면 쪽도 맞춰줍니다.
    recipients.forEach(r => { if (r.driverId === id) r.driverId = ""; });
    drivers = drivers.filter(d => d.id !== id);
    renderDrivers();
    renderRecipients();
    renderDashboard();
  }

  function renderDrivers() {
    const tbody = document.getElementById("driverTableBody");
    document.getElementById("driverCountSub").textContent = "총 " + drivers.length + "명";

    if (!drivers.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="caption-text" style="color:var(--ink-muted);padding:var(--space-4) 0;">등록된 배달원이 없습니다.</td></tr>';
      return;
    }

    tbody.innerHTML = "";
    drivers.forEach(d => {
      const tr = document.createElement("tr");
      tr.innerHTML =
        '<td>' + escapeHtml(d.name) + '</td>' +
        '<td>' + escapeHtml(d.phone) + '</td>' +
        '<td>' + escapeHtml(d.area) + '</td>' +
        '<td>' + escapeHtml(d.vehicle) + '</td>' +
        '<td>' + assignedCount(d.id) + '명 <span class="caption-text" style="color:var(--ink-muted);">(' +
          recipients.filter(r => r.driverId === d.id && serviceOf(r) === "lunch").length + '·' +
          recipients.filter(r => r.driverId === d.id && serviceOf(r) === "side").length + ')</span></td>' +
        '<td style="white-space:nowrap;">' +
          '<button type="button" class="btn btn-line" style="padding:0 12px;" data-edit="' + d.id + '">수정</button> ' +
          '<button type="button" class="btn btn-line" style="padding:0 12px;color:var(--danger-fg);" data-del="' + d.id + '">삭제</button>' +
        '</td>';
      tbody.appendChild(tr);
    });

    tbody.querySelectorAll("[data-edit]").forEach(b => b.addEventListener("click", () => editDriver(b.dataset.edit)));
    tbody.querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", () => deleteDriver(b.dataset.del)));
  }

  // ---------- 배달 배정 및 현황 ----------
  document.getElementById("autoAssignBtn").addEventListener("click", async () => {
    const changes = [];
    recipients.forEach(r => {
      if (r.driverId) return;
      const match = drivers.find(d => (d.area || "").split(",").map(s => s.trim()).includes(r.area));
      if (match) { r.driverId = match.id; changes.push({ id: r.id, driverId: match.id }); }
    });
    if (changes.length) await persistDriverAssignments(changes);
    renderAssignment();
    renderRecipients();
    renderDashboard();
    renderMap();
  });

  document.getElementById("assignView").addEventListener("change", renderAssignment);
  document.getElementById("assignService").addEventListener("change", renderAssignment);

  async function toggleDelivered(id, checked) {
    if (checked) {
      await sb.from("delivery_logs").upsert(
        { recipient_id: id, delivery_date: todayStr(), delivered: true, delivered_at: new Date().toISOString() },
        { onConflict: "recipient_id,delivery_date" }
      );
    } else {
      await sb.from("delivery_logs").delete().eq("recipient_id", id).eq("delivery_date", todayStr());
    }
    renderAssignment();
    renderDashboard();
  }

  async function assignFromRow(recipientId, driverId) {
    const r = recipients.find(x => x.id === recipientId);
    if (!r) return;
    r.driverId = driverId;
    await persistDriverAssignments([{ id: recipientId, driverId }]);
    renderAssignment();
    renderRecipients();
    renderDashboard();
    renderMap();
  }

  async function renderAssignment() {
    dailyLog = await loadLogForDate(todayStr());
    const body = document.getElementById("assignmentBody");
    body.innerHTML = "";

    const view = document.getElementById("assignView").value;
    const svcFilter = document.getElementById("assignService").value;
    const visible = r => (view === "all" || isDeliveryToday(r)) && (!svcFilter || serviceOf(r) === svcFilter);
    const todayDay = new Date().getDay();
    const todayKinds = Object.keys(SERVICES).filter(k => SERVICES[k].days.includes(todayDay)).map(k => SERVICES[k].label);
    document.getElementById("assignTodayNote").textContent =
      "오늘(" + DAY_NAMES[todayDay] + ") 배달: " + (todayKinds.length ? todayKinds.join(" · ") : "없음 (주말)") +
      " — 도시락은 월~금, 밑반찬은 월·목에 배달해요.";

    if (!drivers.length) {
      body.innerHTML = '<p class="caption-text" style="color:var(--ink-muted);">먼저 배달원 관리 화면에서 배달원을 등록해주세요.</p>';
      return;
    }

    drivers.forEach(d => {
      const list = recipients.filter(r => r.driverId === d.id && visible(r));
      const doneCount = list.filter(r => dailyLog[r.id] && dailyLog[r.id].delivered).length;

      const block = document.createElement("div");
      block.className = "driver-block";

      const head = document.createElement("div");
      head.className = "driver-block-head";
      head.innerHTML =
        '<div><strong>' + escapeHtml(d.name) + '</strong> <span class="caption-text" style="color:var(--ink-muted);">' +
        escapeHtml(d.vehicle || "") + (d.vehicle ? " · " : "") + escapeHtml(d.phone || "") + '</span></div>' +
        '<span class="chip ' + (list.length && doneCount === list.length ? "chip-ok" : "chip-none") + '">오늘 완료 ' + doneCount + ' / ' + list.length + '</span>';
      block.appendChild(head);

      if (!list.length) {
        const empty = document.createElement("p");
        empty.className = "caption-text";
        empty.style.color = "var(--ink-muted)";
        empty.textContent = view === "today" ? "오늘 배달할 대상자가 없습니다." : "배정된 대상자가 없습니다.";
        block.appendChild(empty);
      }

      list.forEach(r => {
        const done = dailyLog[r.id] && dailyLog[r.id].delivered;
        const row = document.createElement("div");
        row.className = "delivery-row";
        row.innerHTML =
          '<div class="info"><div><strong>' + displayName(r.name) + '</strong> ' + serviceChip(r) + '</div>' +
          '<div class="addr">' + escapeHtml(r.area) + ' · ' + escapeHtml(r.address) + '</div>' +
          (r.note ? '<div class="note">' + escapeHtml(r.note) + '</div>' : '') + '</div>' +
          '<span class="chip ' + (done ? "chip-ok" : "chip-none") + '">' + (done ? "완료 " + escapeHtml(dailyLog[r.id].time) : "대기") + '</span>' +
          '<a class="btn btn-line" style="padding:0 12px;" target="_blank" rel="noopener" href="' + mapsDirectionsUrl(r.area + " " + r.address) + '">길찾기</a>' +
          '<label class="check-label"><input type="checkbox" data-check="' + r.id + '" ' + (done ? "checked" : "") + '> 배달완료</label>';
        block.appendChild(row);
      });

      body.appendChild(block);
    });

    const unassigned = recipients.filter(r => !r.driverId && (!svcFilter || serviceOf(r) === svcFilter));
    const unassignedBlock = document.createElement("div");
    unassignedBlock.className = "driver-block";
    unassignedBlock.innerHTML = '<div class="driver-block-head"><strong>미배정</strong><span class="chip chip-warn">' + unassigned.length + '명</span></div>';
    if (!unassigned.length) {
      unassignedBlock.innerHTML += '<p class="caption-text" style="color:var(--ink-muted);">미배정 대상자가 없습니다.</p>';
    } else {
      unassigned.forEach(r => {
        const row = document.createElement("div");
        row.className = "delivery-row";
        const options = ['<option value="">배달원 선택</option>'].concat(
          drivers.map(d => '<option value="' + d.id + '">' + escapeHtml(d.name) + '</option>')
        ).join("");
        row.innerHTML =
          '<div class="info"><div><strong>' + displayName(r.name) + '</strong> ' + serviceChip(r) + '</div>' +
          '<div class="addr">' + escapeHtml(r.area) + ' · ' + escapeHtml(r.address) + '</div></div>' +
          '<select class="input" data-assign="' + r.id + '" style="max-width:180px;">' + options + '</select>';
        unassignedBlock.appendChild(row);
      });
    }
    body.appendChild(unassignedBlock);

    body.querySelectorAll("[data-check]").forEach(cb => {
      cb.addEventListener("change", () => toggleDelivered(cb.dataset.check, cb.checked));
    });
    body.querySelectorAll("[data-assign]").forEach(sel => {
      sel.addEventListener("change", () => { if (sel.value) assignFromRow(sel.dataset.assign, sel.value); });
    });
  }

  // ---------- 대시보드 ----------
  function statCard(label, value, variant) {
    const cls = variant === "yellow" ? "card-yellow" : variant === "purple" ? "card-purple" : "card";
    const capColor = (variant === "yellow" || variant === "purple") ? "inherit" : "var(--ink-muted)";
    return '<div class="' + cls + '">' +
      '<p style="margin:0 0 4px;font:600 12px/16px var(--font-sans);color:' + capColor + ';">' + label + '</p>' +
      '<p class="display-m" style="margin:0;">' + value + '</p>' +
      '</div>';
  }

  async function renderDashboard() {
    const total = recipients.length;
    const lunchTotal = recipients.filter(r => serviceOf(r) === "lunch").length;
    const sideTotal = total - lunchTotal;
    const driverTotal = drivers.length;
    const unassigned = recipients.filter(r => !r.driverId).length;

    const dateLog = await loadLogForDate(selectedDate);
    const dateTargets = recipients.filter(r => isScheduledOn(r, selectedDate));
    const delivered = dateTargets.filter(r => dateLog[r.id] && dateLog[r.id].delivered).length;
    const rate = dateTargets.length ? Math.round((delivered / dateTargets.length) * 100) : 0;
    const label = dayLabel(selectedDate);

    document.getElementById("statGrid").innerHTML =
      statCard("전체 대상자", total + "명") +
      statCard("도시락 (주5회, 월~금)", lunchTotal + "명") +
      statCard("밑반찬 (주2회, 월·목)", sideTotal + "명") +
      statCard(label + " 배달 대상", dateTargets.length + "명") +
      statCard("배달원", driverTotal + "명") +
      statCard("미배정 인원", unassigned + "명", "yellow") +
      statCard(label + " 배달 완료율", dateTargets.length ? rate + "%" : "배달 없음", "purple");

    document.getElementById("todayLabel").textContent = todayStr() + " 기준";
    document.getElementById("dashDriverTitle").textContent = "배달원별 " + label + " 진행 상황";

    const driverBody = document.getElementById("dashDriverBody");
    if (!drivers.length) {
      driverBody.innerHTML = '<tr><td colspan="3" class="caption-text" style="color:var(--ink-muted);padding:var(--space-4) 0;">등록된 배달원이 없습니다.</td></tr>';
    } else {
      driverBody.innerHTML = drivers.map(d => {
        const list = recipients.filter(r => r.driverId === d.id && isScheduledOn(r, selectedDate));
        const done = list.filter(r => dateLog[r.id] && dateLog[r.id].delivered).length;
        const chipClass = list.length && done === list.length ? "chip-ok" : (done > 0 ? "chip-warn" : "chip-none");
        return '<tr><td>' + escapeHtml(d.name) + '</td><td>' + escapeHtml(d.area) + '</td>' +
          '<td><span class="chip ' + chipClass + '">' + done + ' / ' + list.length + ' 완료</span></td></tr>';
      }).join("");
    }

    const unassignedList = recipients.filter(r => !r.driverId);
    const unassignedBox = document.getElementById("dashUnassigned");
    if (!unassignedList.length) {
      unassignedBox.innerHTML = '<p class="caption-text" style="color:var(--ink-muted);">미배정 대상자가 없습니다.</p>';
    } else {
      unassignedBox.innerHTML = '<ul class="list-plain">' +
        unassignedList.map(r => '<li>' + displayName(r.name) + ' · ' + escapeHtml(r.area) + ' ' + serviceChip(r) + '</li>').join("") +
        '</ul>';
    }
  }

  // ---------- 월간 달력 ----------
  let selectedDate = todayStr();
  let calYear = new Date().getFullYear();
  let calMonth = new Date().getMonth();

  function dateStrOf(y, m, d) {
    return y + "-" + String(m + 1).padStart(2, "0") + "-" + String(d).padStart(2, "0");
  }

  function renderCalendar() {
    document.getElementById("calLabel").textContent = calYear + "년 " + (calMonth + 1) + "월";
    const grid = document.getElementById("calendarGrid");
    grid.innerHTML = "";

    const firstWeekday = new Date(calYear, calMonth, 1).getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const today = todayStr();

    for (let i = 0; i < firstWeekday; i++) {
      const blank = document.createElement("div");
      blank.className = "cal-day is-blank";
      grid.appendChild(blank);
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = dateStrOf(calYear, calMonth, d);
      const dow = new Date(calYear, calMonth, d).getDay();
      const services = Object.keys(SERVICES).filter(k => SERVICES[k].days.includes(dow));
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cal-day" + (dateStr === today ? " is-today" : "") + (dateStr === selectedDate ? " is-selected" : "");
      btn.setAttribute("aria-label", calMonth + 1 + "월 " + d + "일");
      btn.innerHTML = '<span class="cal-day-num">' + d + '</span>' +
        '<span class="cal-dots">' + services.map(k => '<span class="cal-dot" style="background:' + (k === "lunch" ? "var(--brand-deep)" : "var(--purple)") + ';"></span>').join("") + '</span>';
      btn.addEventListener("click", () => {
        selectedDate = dateStr;
        renderCalendar();
        renderDashboard();
      });
      grid.appendChild(btn);
    }
  }

  document.getElementById("calPrevBtn").addEventListener("click", () => {
    calMonth--;
    if (calMonth < 0) { calMonth = 11; calYear--; }
    renderCalendar();
  });
  document.getElementById("calNextBtn").addEventListener("click", () => {
    calMonth++;
    if (calMonth > 11) { calMonth = 0; calYear++; }
    renderCalendar();
  });
  document.getElementById("calTodayBtn").addEventListener("click", () => {
    const t = new Date();
    calYear = t.getFullYear();
    calMonth = t.getMonth();
    selectedDate = todayStr();
    renderCalendar();
    renderDashboard();
  });

})();
