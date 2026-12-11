(function () {
  "use strict";

  // 기관 DB(Supabase)를 연결하지 않았으면(체험·우리 기관 시험) 배달 화면 대신 안내를 보여 줘요.
  // 배달 기록은 배달원 휴대폰과 사무실 화면이 같이 봐야 해서 기관 DB에만 저장해요.
  if (!window.TodayMeal || TodayMeal.mode() !== "live") {
    document.getElementById("deliveryApp").hidden = true;
    document.getElementById("dbGuideMode").textContent = window.TodayMeal && TodayMeal.mode() === "trial" ? "우리 기관 시험" : "체험";
    document.getElementById("dbGuide").hidden = false;
    return;
  }

  // Supabase 연결 정보는 다른 화면과 같이 config.js(window.ONUL_CONFIG)에서 읽습니다.
  const cfg = (window.ONUL_CONFIG && window.ONUL_CONFIG.supabase) || {};
  const sb = window.supabase.createClient(cfg.url, cfg.anonKey);
  // 이용자 표(member_users)의 기관 id — users-db.js와 같은 방식으로 정합니다.
  const ORG = (() => { try { return (window.TodayMeal && TodayMeal.org().id) || "default"; } catch (e) { return "default"; } })();
  const Shift = window.DeliveryShift;

  let showFull = false;
  let drivers = [];       // { id, name, phone, area, vehicle, team, crew_id }
  let crews = [];         // { id, name, partnerId, memberIds }  (memberIds는 drivers.crew_id로 계산)
  let recipients = [];
  let dailyLog = {};      // 오늘 날짜 기준 배달완료 기록 (배달 배정·현황 탭)
  let settingsMap = {};   // settings 표 (근무표 "shift_2026-10", "shift_target", "crew_capacity" 등)
  let kakaoKey = "";
  let originLatLng = null;

  const DEFAULT_CAPACITY = 6;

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
      crewId: row.crew_id || "", lat: row.lat, lng: row.lng, memberNo: row.member_no || ""
    };
  }
  function rowToCrew(row) {
    return { id: row.id, name: row.name, partnerId: row.partner_id || "", memberIds: [] };
  }
  // 2인 1조 구성원은 drivers.crew_id로 정해집니다. 배달원이나 조가 바뀌면 다시 계산합니다.
  function rebuildMembers() {
    crews.forEach(c => { c.memberIds = drivers.filter(d => d.crew_id === c.id).map(d => d.id); });
  }

  // ---------- 서비스 구분 ----------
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
  // 서비스 구분 고르기 칸의 요일 글자도 맞춥니다.
  function fillServiceOptions() {
    ["recipientFilterService", "assignService"].forEach(id => {
      document.querySelectorAll("#" + id + " option[value]").forEach(o => {
        const s = SERVICES[o.value];
        if (s) o.textContent = s.label + " (" + s.dayText + ")";
      });
    });
  }
  const DAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];
  function serviceOf(r) { return SERVICES[r.service] ? r.service : "lunch"; }
  function serviceChip(r) {
    const s = SERVICES[serviceOf(r)];
    return '<span class="chip ' + s.chip + '">' + s.label + ' · ' + s.dayText + '</span>';
  }
  // 근무표에서 휴일로 정한 날은 배달이 없습니다.
  function servicesOnDate(dateStr) {
    if (Shift.teamOnDate(dateStr) === "off") return [];
    const dow = new Date(dateStr + "T00:00:00").getDay();
    return Object.keys(SERVICES).filter(k => SERVICES[k].days.includes(dow));
  }
  function isScheduledOn(r, dateStr) {
    return servicesOnDate(dateStr).includes(serviceOf(r));
  }
  function isDeliveryToday(r) {
    return isScheduledOn(r, todayStr());
  }
  function dayLabel(dateStr) {
    const d = new Date(dateStr + "T00:00:00");
    const dow = DAY_NAMES[d.getDay()];
    return dateStr === todayStr() ? "오늘(" + dow + ")" : (d.getMonth() + 1) + "월 " + d.getDate() + "일(" + dow + ")";
  }
  function teamTag(team) {
    return team === "A" || team === "B"
      ? '<span class="chip team-' + team + '">' + team + '조</span>'
      : '<span class="chip chip-none">조 없음</span>';
  }
  function teamText(dateStr) {
    const team = Shift.teamOnDate(dateStr);
    if (team === null) return "주말이라 근무 조가 없어요";
    if (team === "off") return "근무표상 휴일이라 배달이 없어요";
    if (!team) return "근무 조가 아직 미정이에요";
    return team + "조 근무 · " + Shift.otherTeam(team) + "조는 쉬는 날";
  }
  function teamFromText(text) {
    const t = String(text || "").toUpperCase();
    if (t.startsWith("A")) return "A";
    if (t.startsWith("B")) return "B";
    return "";
  }

  // ---------- 설정값 저장 (근무표는 settings 표에 둡니다) ----------
  async function saveSetting(key, value) {
    settingsMap[key] = value;
    const { error } = await sb.from("settings").upsert({ key, value });
    if (error) alert("설정을 저장하지 못했어요: " + error.message);
  }
  Shift.useStore({
    get: name => settingsMap[name],
    set: (name, value) => { saveSetting(name, value); }
  });
  function getCapacity() {
    const n = parseInt(settingsMap.crew_capacity, 10);
    return n > 0 ? n : DEFAULT_CAPACITY;
  }

  // ============================================================
  // 데이터 불러오기 (Supabase)
  // ============================================================
  async function loadDrivers() {
    const { data, error } = await sb.from("drivers").select("*").order("name");
    if (error) { alert("배달원 목록을 불러오지 못했어요: " + error.message); return; }
    drivers = data || [];
  }
  async function loadCrews() {
    const { data, error } = await sb.from("crews").select("*").order("created_at");
    if (error) { alert("2인 1조 목록을 불러오지 못했어요: " + error.message); return; }
    crews = (data || []).map(rowToCrew);
  }
  // ---------- 이용자 화면 → 배달 대상자 맞추기 ----------
  // 이용자 표에서 서비스가 도시락·밑반찬이고 상태가 '이용'인 분이 배달 대상자입니다.
  // 이름·주소·연락처·서비스·구역(관할동)은 이용자 표를 따르고, 담당 2인 1조·특이사항·좌표는 배달 화면 것을 지킵니다.
  // 이용자 화면에서 종결되거나 경로식당으로 바뀐 분은 배달 대상자에서 빠집니다.
  const MEMBER_SERVICE = { lunchbox: "lunch", sidedish: "side" };
  async function syncFromMembers() {
    const { data: members, error } = await sb.from("member_users")
      .select("member_no, name, address, phone, dong, service")
      .eq("org_id", ORG).eq("status", "이용").in("service", Object.keys(MEMBER_SERVICE));
    if (error) { alert("이용자 화면의 대상자를 불러오지 못했어요: " + error.message); return; }
    const { data: current, error: cErr } = await sb.from("recipients").select("id, member_no, name, area, address, phone, service");
    if (cErr) return;

    const byNo = {};
    (current || []).forEach(r => { if (r.member_no) byNo[r.member_no] = r; });
    const activeNos = new Set();
    const inserts = [];
    const updates = [];
    (members || []).forEach(m => {
      activeNos.add(m.member_no);
      const row = {
        name: m.name, area: m.dong || "", address: m.address || "",
        phone: m.phone || "", service: MEMBER_SERVICE[m.service]
      };
      const r = byNo[m.member_no];
      if (!r) { inserts.push({ ...row, member_no: m.member_no }); return; }
      if (Object.keys(row).every(k => (r[k] || "") === row[k])) return;
      // 주소가 바뀌면 지도 좌표를 다시 연결해야 해요.
      if (r.area !== row.area || r.address !== row.address) { row.lat = null; row.lng = null; }
      updates.push({ id: r.id, row });
    });
    const removeIds = (current || []).filter(r => r.member_no && !activeNos.has(r.member_no)).map(r => r.id);

    const results = [];
    if (inserts.length) results.push(await sb.from("recipients").insert(inserts));
    results.push(...await Promise.all(updates.map(u => sb.from("recipients").update(u.row).eq("id", u.id))));
    if (removeIds.length) results.push(await sb.from("recipients").delete().in("id", removeIds));
    const failed = results.find(r => r.error);
    if (failed) alert("배달 대상자를 이용자 화면과 맞추지 못했어요: " + failed.error.message);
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
    settingsMap = map;
    kakaoKey = (map.kakao_key && map.kakao_key.key) || "";
    originLatLng = map.origin_latlng || null;
    await syncOrigin();
    renderOriginText();
    document.getElementById("kakaoKeyInput").value = kakaoKey;
    document.getElementById("shiftTarget").value = Shift.getTarget();
    document.getElementById("crewCapacity").value = getCapacity();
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
  async function reloadAll() {
    await syncFromMembers();
    await Promise.all([loadDrivers(), loadCrews(), loadRecipients()]);
    rebuildMembers();
    renderAll();
    renderMap();
  }

  async function boot() {
    const loadingBanner = document.getElementById("loadingBanner");
    loadingBanner.hidden = false;
    const [days] = await Promise.all([window.DeliveryDays.load(sb, true), syncFromMembers()]);
    applyServiceDays(days);
    fillServiceOptions();
    await Promise.all([loadDrivers(), loadCrews(), loadRecipients(), loadSettings()]);
    rebuildMembers();
    loadingBanner.hidden = true;
    renderAll();
  }

  function renderAll() {
    renderRecipients();
    renderDrivers();
    renderShift();
    renderRoster();
    renderAssignment();
    renderCalendar();
    renderDashboard();
  }

  // ---------- 2인 1조 도우미 ----------
  function driverById(id) { return drivers.find(d => d.id === id); }
  function crewById(id) { return crews.find(c => c.id === id); }
  function crewOfDriver(driverId) {
    const d = driverById(driverId);
    return d && d.crew_id ? crewById(d.crew_id) : undefined;
  }
  function crewMembers(c) { return (c.memberIds || []).map(driverById).filter(Boolean); }
  function crewTeamOf(c) { return Shift.crewTeam(c, drivers); }
  function crewAreas(c) {
    const set = [];
    crewMembers(c).forEach(d => String(d.area || "").split(",").map(s => s.trim()).filter(Boolean).forEach(a => { if (!set.includes(a)) set.push(a); }));
    return set;
  }
  function crewName(id) {
    const c = crewById(id);
    return c ? c.name : "";
  }
  function crewMemberText(c) {
    const names = crewMembers(c).map(d => d.name);
    return names.length ? names.join(" · ") : "구성원 없음";
  }
  function crewLoad(crewId) {
    return recipients.filter(r => r.crewId === crewId).length;
  }
  // 그날 이 대상자에게 가는 2인 1조 (근무 조와 교대 짝을 반영)
  function crewOnDate(r, dateStr) {
    return Shift.onDutyCrew(r, crews, drivers, Shift.teamOnDate(dateStr));
  }
  function crewsOnDate(dateStr) {
    const team = Shift.teamOnDate(dateStr);
    return team === "A" || team === "B" ? crews.filter(c => !crewTeamOf(c) || crewTeamOf(c) === team) : crews;
  }
  function nextCrewName(team) {
    const prefix = team || "새";
    let n = 1;
    while (crews.some(c => c.name === prefix + n + "조")) n++;
    return prefix + n + "조";
  }
  // 같은 구역 → 같은 길 → 가까운 번지 순서 (배달 목록을 동선 순서로 보여 줄 때 씁니다)
  function compareByPlace(a, b) {
    const pa = Shift.parseAddress(a.address), pb = Shift.parseAddress(b.address);
    return String(a.area).localeCompare(String(b.area), "ko") || pa.road.localeCompare(pb.road, "ko") || pa.num - pb.num;
  }

  // ---------- 2인 1조 저장 ----------
  // 교대 짝은 서로 가리키도록 맞춥니다. 예전 짝은 풀어 줍니다. 바뀐 조의 id 목록을 돌려줍니다.
  function linkPartners(crewId, partnerId) {
    const changed = new Set();
    const c = crewById(crewId);
    if (!c) return changed;
    if (c.partnerId && c.partnerId !== partnerId) {
      const old = crewById(c.partnerId);
      if (old && old.partnerId === c.id) { old.partnerId = ""; changed.add(old.id); }
    }
    c.partnerId = partnerId || "";
    changed.add(c.id);
    const p = crewById(partnerId);
    if (p) {
      if (p.partnerId && p.partnerId !== c.id) {
        const pOld = crewById(p.partnerId);
        if (pOld && pOld.partnerId === p.id) { pOld.partnerId = ""; changed.add(pOld.id); }
      }
      p.partnerId = c.id;
      changed.add(p.id);
    }
    return changed;
  }
  // 근무 조가 맞지 않게 된 짝(같은 근무 조이거나 구성원이 없음)은 풀어 줍니다.
  function unlinkMismatchedPartners() {
    const changed = new Set();
    crews.forEach(c => {
      const p = crewById(c.partnerId);
      if (p && (!crewTeamOf(c) || crewTeamOf(p) === crewTeamOf(c))) linkPartners(c.id, "").forEach(id => changed.add(id));
    });
    return changed;
  }
  async function saveCrewPartners(ids) {
    const rows = [...ids].map(crewById).filter(Boolean).map(c => ({ id: c.id, name: c.name, partner_id: c.partnerId || null }));
    if (!rows.length) return true;
    const { error } = await sb.from("crews").upsert(rows);
    if (error) { alert("교대 짝을 저장하지 못했어요: " + error.message); await reloadAll(); return false; }
    return true;
  }
  async function saveDriverCrews(changes) {
    const results = await Promise.all(changes.map(ch => sb.from("drivers").update({ crew_id: ch.crewId || null }).eq("id", ch.id)));
    const failed = results.find(r => r.error);
    if (failed) { alert("2인 1조 구성원을 저장하지 못했어요: " + failed.error.message); await reloadAll(); return false; }
    return true;
  }
  async function persistCrewAssignments(pairs) {
    const results = await Promise.all(pairs.map(p => sb.from("recipients").update({ crew_id: p.crewId || null }).eq("id", p.id)));
    const failed = results.find(r => r.error);
    if (failed) { alert("배정을 저장하지 못했어요: " + failed.error.message); await reloadAll(); return false; }
    return true;
  }

  // ---------- 출발지(복지관) ----------
  // 출발지는 기관 설정 → 기관 정보의 기관명·주소를 씁니다. 기관 설정은 그 브라우저에만 저장되므로,
  // 배달원 휴대폰에서도 쓰도록 settings 표의 origin_latlng({ address, name, lat, lng })에 함께 저장합니다.
  let originAddress = "";
  let originName = "";
  function orgOrigin() {
    let saved = null;
    try { saved = TodayMeal.savedSettings(); } catch (e) { /* 기관 설정 없음 */ }
    const addr = ((saved && saved.org && saved.org.addr) || "").trim();
    let name = "";
    try { name = TodayMeal.org().name || ""; } catch (e) { /* 기관 설정 없음 */ }
    // 기관 설정 화면의 견본 주소("서울특별시 ○○구 ○○로 00")는 아직 안 넣은 것으로 봅니다.
    return { address: /○○/.test(addr) ? "" : addr, name };
  }
  async function syncOrigin() {
    const mine = orgOrigin();
    const stored = originLatLng || {};
    originAddress = mine.address || stored.address || "";
    originName = (mine.address ? mine.name : stored.name) || "복지관";
    if (!mine.address || (stored.address === mine.address && stored.name === mine.name)) return;
    // 주소가 바뀌면 좌표는 '주소 좌표 연결하기'를 누를 때 다시 구합니다.
    originLatLng = stored.address === mine.address ? { ...stored, name: mine.name } : { address: mine.address, name: mine.name };
    await sb.from("settings").upsert({ key: "origin_latlng", value: originLatLng });
  }
  function renderOriginText() {
    document.querySelectorAll(".origin-name").forEach(el => { el.textContent = originName; });
    document.querySelectorAll(".origin-text").forEach(el => {
      el.textContent = originAddress ? originName + " (" + originAddress + ")" : "휴대폰의 지금 위치 (기관 설정 → 기관 정보에 주소를 넣으면 복지관에서 출발해요)";
    });
  }
  function hasOriginPoint() { return !!(originLatLng && originLatLng.lat != null && originLatLng.lng != null); }

  // ---------- 길찾기(구글 지도) ----------
  // 출발지가 없으면 구글 지도가 휴대폰의 지금 위치에서 출발합니다.
  function mapsDirectionsUrl(destination) {
    const params = new URLSearchParams({ api: "1", destination: destination, travelmode: "driving" });
    if (originAddress) params.set("origin", originAddress);
    return "https://www.google.com/maps/dir/?" + params.toString();
  }

  // ---------- 지도 · 지오코딩 · 지도 기준 자동 배정 ----------
  const kakaoKeyInput = document.getElementById("kakaoKeyInput");
  document.getElementById("kakaoKeySave").addEventListener("click", async () => {
    kakaoKey = kakaoKeyInput.value.trim();
    const { error } = await sb.from("settings").upsert({ key: "kakao_key", value: { key: kakaoKey } });
    if (error) { alert("키를 저장하지 못했어요: " + error.message); return; }
    alert("카카오 API 키를 저장했어요. (이 화면을 여는 직원 모두가 같은 키를 씁니다)");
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
      fails.map(f => '<div class="geo-fail-row"><div class="info"><strong>' + displayName(f.name) + '</strong><div class="addr" style="color:var(--ink-muted);font-size:13px;">' + escapeHtml(f.area + " " + f.address) + '</div></div></div>').join("");
  }

  document.getElementById("geocodeBtn").addEventListener("click", async () => {
    const status = document.getElementById("geocodeStatus");
    if (!kakaoKey) { status.textContent = "먼저 카카오 API 키를 저장해주세요."; return; }

    if (originAddress && !hasOriginPoint()) {
      try {
        const o = await kakaoGeocode(originAddress, kakaoKey);
        if (o) {
          originLatLng = { ...o, address: originAddress, name: originName };
          await sb.from("settings").upsert({ key: "origin_latlng", value: originLatLng });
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

  function showAssignResult(assigned, note) {
    const left = recipients.filter(r => !crewById(r.crewId)).length;
    document.getElementById("autoAssignResult").innerHTML =
      '<span class="chip ' + (left ? "chip-warn" : "chip-ok") + '">' +
      (assigned ? assigned + "명을 배정했어요" : "새로 배정한 대상자가 없어요") +
      (left ? " · " + left + "명 남음" : " · 미배정 없음") + '</span>' +
      (note ? ' <span class="chip chip-warn">' + escapeHtml(note) + '</span>' : "");
  }

  // 가까운 무리(2인 1조 수만큼)로 나눈 뒤, 큰 무리부터 가장 덜 찬 2인 1조에 담당 인원까지 넣습니다.
  document.getElementById("mapAssignBtn").addEventListener("click", async () => {
    const usable = crews.filter(c => crewMembers(c).length);
    if (!usable.length) { showAssignResult(0, "먼저 근무 조 편성에서 2인 1조를 만들어 주세요."); return; }
    const pending = recipients.filter(r => !crewById(r.crewId));
    const withCoords = pending.filter(r => r.lat != null && r.lng != null);
    if (!withCoords.length) { showAssignResult(0, "좌표가 연결된 미배정 대상자가 없어요. 먼저 '주소 좌표 연결하기'를 눌러주세요."); return; }

    const cap = getCapacity();
    const clusters = kmeansClusters(withCoords.map(r => ({ id: r.id, lat: r.lat, lng: r.lng })), usable.length);
    const loads = usable.map(c => ({ id: c.id, count: crewLoad(c.id) }));
    const changes = [];
    clusters.sort((a, b) => b.length - a.length).forEach(cluster => {
      cluster.forEach(p => {
        loads.sort((a, b) => a.count - b.count);
        const target = loads.find(x => x.count < cap);
        if (!target) return;
        const r = recipients.find(x => x.id === p.id);
        if (r) { r.crewId = target.id; target.count++; changes.push({ id: r.id, crewId: target.id }); }
      });
    });
    if (changes.length && !(await persistCrewAssignments(changes))) return;
    const skipped = pending.length - withCoords.length;
    showAssignResult(changes.length, skipped ? skipped + "명은 좌표가 없어 제외했어요" : "");
    renderAll();
    renderMap();
  });

  document.getElementById("unassignAllBtn").addEventListener("click", async () => {
    const assigned = recipients.filter(r => r.crewId);
    if (!assigned.length) return;
    if (!confirm("배정된 대상자 " + assigned.length + "명을 모두 미배정으로 돌릴까요?")) return;
    const { error } = await sb.from("recipients").update({ crew_id: null }).not("crew_id", "is", null);
    if (error) { alert("배정을 풀지 못했어요: " + error.message); return; }
    recipients.forEach(r => { r.crewId = ""; });
    document.getElementById("autoAssignResult").textContent = "";
    renderAll();
    renderMap();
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
    if (!mapEl || !mapEl.offsetParent) return;   // 지도 탭이 보일 때만 그립니다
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
    if (hasOriginPoint()) {
      addPin(originLatLng.lat, originLatLng.lng, "복지", "is-base", originName + "(출발지)");
      points.push([originLatLng.lat, originLatLng.lng]);
    }
    recipients.forEach(r => {
      if (r.lat == null || r.lng == null) return;
      const label = (r.name || "").slice(0, 1) || "?";
      const c = crewById(r.crewId);
      const cls = c ? "is-assigned" : "is-unassigned";
      const title = (showFull ? r.name + " 님" : maskName(r.name)) + (c ? " · " + c.name : " · 미배정");
      addPin(r.lat, r.lng, label, cls, title);
      points.push([r.lat, r.lng]);
    });

    if (points.length) leafletMap.fitBounds(points, { padding: [32, 32], maxZoom: 16 });
    else leafletMap.setView([37.5791, 126.9368], 13);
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

  document.getElementById("driverTemplateBtn").addEventListener("click", () => {
    downloadTemplate(["이름", "연락처", "담당구역", "이동수단", "조"], ["김배달", "010-0000-0000", "연희동, 신촌동", "다마스", "A"], "배달원_양식.xlsx");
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
          name, phone: cell(row, "연락처"), area: cell(row, "담당구역"), vehicle: cell(row, "이동수단"), team: teamFromText(cell(row, "조"))
        });
      });
      if (toInsert.length) {
        const { error } = await sb.from("drivers").insert(toInsert);
        if (error) { alert("추가하지 못했어요: " + error.message); return; }
        await loadDrivers();
        rebuildMembers();
      }
      renderAll();
      alert("배달원 " + toInsert.length + "명을 추가했어요." + (skipped ? " (이름이 없는 " + skipped + "줄은 건너뜀)" : "") + " 근무 조 편성에서 2인 1조로 묶어 주세요.");
      e.target.value = "";
    });
  });

  document.getElementById("driverClearBtn").addEventListener("click", async () => {
    if (!drivers.length) return;
    if (!confirm("배달원 목록 " + drivers.length + "건을 모두 삭제할까요? 2인 1조도 모두 지워지고 대상자는 미배정 상태가 돼요.")) return;
    const { error } = await sb.from("drivers").delete().not("id", "is", null);
    if (error) { alert("삭제하지 못했어요: " + error.message); return; }
    // 2인 1조를 지우면 DB의 외래키(on delete set null)가 recipients.crew_id를 비웁니다.
    const { error: cErr } = await sb.from("crews").delete().not("id", "is", null);
    if (cErr) { alert("2인 1조를 지우지 못했어요: " + cErr.message); }
    await reloadAll();
  });

  // ---------- 이름 전체 보기 토글 ----------
  const revealToggle = document.getElementById("revealToggle");
  revealToggle.addEventListener("click", () => {
    showFull = !showFull;
    revealToggle.textContent = showFull ? "이름 가리기" : "이름 전체 보기";
    if (!printPreview.hidden) renderPrintPreview();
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
      if (btn.dataset.tab === "dashboard") { renderCalendar(); renderDashboard(); }
      if (btn.dataset.tab === "assignment") { renderAssignment(); renderMap(); }
      if (btn.dataset.tab === "shift") { renderShift(); renderRoster(); }
    });
  });
  tabButtons[0].classList.remove("btn-line");
  tabButtons[0].classList.add("btn-dark");

  // ---------- 대상자 관리 ----------
  const recipientForm = document.getElementById("recipientForm");
  const recipientFormCancel = document.getElementById("recipientFormCancel");

  function crewOptionText(c) {
    const team = crewTeamOf(c);
    return c.name + (team ? " (" + team + "조)" : "") + " · " + crewLoad(c.id) + "/" + getCapacity() + "명";
  }
  function fillCrewSelects() {
    [document.getElementById("rCrew"), document.getElementById("recipientFilterCrew")].forEach(sel => {
      const keepValue = sel.value;
      const isFilter = sel.id === "recipientFilterCrew";
      sel.innerHTML = (isFilter ? '<option value="">전체 조</option><option value="none">미배정</option>' : '<option value="">미배정</option>') +
        crews.map(c => '<option value="' + c.id + '">' + escapeHtml(isFilter ? c.name : crewOptionText(c)) + '</option>').join("");
      sel.value = keepValue;
    });
  }

  const recipientFormCard = document.getElementById("recipientFormCard");

  recipientForm.addEventListener("submit", async e => {
    e.preventDefault();
    const id = document.getElementById("recipientId").value;
    const idx = recipients.findIndex(r => r.id === id);
    if (idx < 0) return;
    const form = {
      crewId: document.getElementById("rCrew").value,
      note: document.getElementById("rNote").value.trim()
    };
    const { error } = await sb.from("recipients").update({ crew_id: form.crewId || null, note: form.note }).eq("id", id);
    if (error) { alert("저장하지 못했어요: " + error.message); return; }
    recipients[idx] = { ...recipients[idx], ...form };
    resetRecipientForm();
    renderAll();
  });

  recipientFormCancel.addEventListener("click", resetRecipientForm);

  function resetRecipientForm() {
    recipientForm.reset();
    document.getElementById("recipientId").value = "";
    recipientFormCard.hidden = true;
  }

  function editRecipient(id) {
    const r = recipients.find(x => x.id === id);
    if (!r) return;
    document.getElementById("recipientId").value = r.id;
    document.getElementById("rCrew").value = r.crewId || "";
    document.getElementById("rNote").value = r.note;
    document.getElementById("recipientFormTitle").textContent = "배달 정보 수정 · " + (showFull ? r.name + " 님" : maskName(r.name));
    document.getElementById("recipientFormInfo").textContent =
      SERVICES[serviceOf(r)].label + " · " + r.area + " · " + r.address + " (이름·주소·연락처·서비스는 이용자 화면에서 고쳐 주세요)";
    recipientFormCard.hidden = false;
    recipientFormCard.scrollIntoView({ behavior: "smooth" });
  }

  async function deleteRecipient(id) {
    if (!confirm("이 대상자를 삭제할까요?")) return;
    const { error } = await sb.from("recipients").delete().eq("id", id);
    if (error) { alert("삭제하지 못했어요: " + error.message); return; }
    recipients = recipients.filter(r => r.id !== id);
    renderAll();
  }

  document.getElementById("recipientSearch").addEventListener("input", renderRecipients);
  document.getElementById("recipientFilterCrew").addEventListener("change", renderRecipients);
  document.getElementById("recipientFilterService").addEventListener("change", renderRecipients);

  function renderRecipients() {
    fillCrewSelects();
    const keyword = document.getElementById("recipientSearch").value.trim().toLowerCase();
    const filterCrew = document.getElementById("recipientFilterCrew").value;
    const filterService = document.getElementById("recipientFilterService").value;
    const tbody = document.getElementById("recipientTableBody");

    const filtered = recipients.filter(r => {
      const matchKeyword = !keyword || [r.name, r.area, r.address].some(v => (v || "").toLowerCase().includes(keyword));
      const matchCrew = !filterCrew || (filterCrew === "none" ? !crewById(r.crewId) : r.crewId === filterCrew);
      const matchService = !filterService || serviceOf(r) === filterService;
      return matchKeyword && matchCrew && matchService;
    });

    const lunchN = recipients.filter(r => serviceOf(r) === "lunch").length;
    document.getElementById("recipientCountSub").textContent =
      "전체 " + recipients.length + "명(도시락 " + lunchN + " · 밑반찬 " + (recipients.length - lunchN) + ") 중 " + filtered.length + "명 표시";

    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="8" class="caption-text" style="color:var(--ink-muted);padding:var(--space-4) 0;">등록된 대상자가 없습니다.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(r => {
      const c = crewById(r.crewId);
      const partner = c && crewById(c.partnerId);
      const chip = c
        ? '<span class="chip chip-ok">' + escapeHtml(c.name) + '</span>' +
          (partner ? ' <span class="caption-text" style="color:var(--ink-muted);">짝 ' + escapeHtml(partner.name) + '</span>' : (crewTeamOf(c) ? ' <span class="chip chip-warn">짝 없음</span>' : ''))
        : '<span class="chip chip-none">미배정</span>';
      return '<tr>' +
        '<td>' + displayName(r.name) + (r.memberNo ? '' : ' <span class="chip chip-warn">이용자 화면에 없음</span>') + '</td>' +
        '<td style="white-space:nowrap;">' + serviceChip(r) + '</td>' +
        '<td>' + escapeHtml(r.area) + '</td>' +
        '<td>' + escapeHtml(r.address) + '</td>' +
        '<td>' + escapeHtml(r.phone) + '</td>' +
        '<td style="white-space:nowrap;">' + chip + '</td>' +
        '<td>' + escapeHtml(r.note) + '</td>' +
        '<td style="white-space:nowrap;">' +
          '<button type="button" class="btn btn-line" style="padding:0 12px;" data-edit="' + r.id + '">수정</button> ' +
          (r.memberNo ? '' : '<button type="button" class="btn btn-line" style="padding:0 12px;color:var(--danger-fg);" data-del="' + r.id + '">삭제</button>') +
        '</td></tr>';
    }).join("");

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
      vehicle: document.getElementById("dVehicle").value.trim(),
      team: document.getElementById("dTeam").value
    };
    if (!row.name) return;

    if (id) {
      // 근무 조를 바꾸면 다른 근무 조 사람과 같은 2인 1조에 있을 수 없으니 조에서 뺍니다.
      const c = crewOfDriver(id);
      if (c && crewMembers(c).some(m => m.id !== id && m.team && m.team !== row.team)) row.crew_id = null;
      const { error } = await sb.from("drivers").update(row).eq("id", id);
      if (error) { alert("저장하지 못했어요: " + error.message); return; }
      const idx = drivers.findIndex(d => d.id === id);
      if (idx > -1) drivers[idx] = { ...drivers[idx], ...row };
    } else {
      const { data, error } = await sb.from("drivers").insert(row).select().single();
      if (error) { alert("저장하지 못했어요: " + error.message); return; }
      drivers.push(data);
    }
    rebuildMembers();
    await saveCrewPartners(unlinkMismatchedPartners());
    resetDriverForm();
    renderAll();
  });

  driverFormCancel.addEventListener("click", resetDriverForm);

  function resetDriverForm() {
    driverForm.reset();
    document.getElementById("driverId").value = "";
    document.getElementById("driverFormTitle").textContent = "배달원 등록";
    driverFormCancel.style.display = "none";
  }

  function editDriver(id) {
    const d = driverById(id);
    if (!d) return;
    document.getElementById("driverId").value = d.id;
    document.getElementById("dName").value = d.name;
    document.getElementById("dPhone").value = d.phone;
    document.getElementById("dArea").value = d.area;
    document.getElementById("dVehicle").value = d.vehicle;
    document.getElementById("dTeam").value = d.team || "";
    document.getElementById("driverFormTitle").textContent = "배달원 정보 수정";
    driverFormCancel.style.display = "inline-flex";
    document.getElementById("tab-drivers").scrollIntoView({ behavior: "smooth" });
  }

  async function deleteDriver(id) {
    const c = crewOfDriver(id);
    if (!confirm((c ? c.name + "에서 빠지게 돼요. " : "") + "이 배달원을 삭제할까요?")) return;
    const { error } = await sb.from("drivers").delete().eq("id", id);
    if (error) { alert("삭제하지 못했어요: " + error.message); return; }
    drivers = drivers.filter(d => d.id !== id);
    rebuildMembers();
    await saveCrewPartners(unlinkMismatchedPartners());
    renderAll();
  }

  function renderDrivers() {
    const tbody = document.getElementById("driverTableBody");
    const teamA = drivers.filter(d => d.team === "A").length;
    const teamB = drivers.filter(d => d.team === "B").length;
    const none = drivers.length - teamA - teamB;
    document.getElementById("driverCountSub").textContent =
      "총 " + drivers.length + "명 (A조 " + teamA + "명 · B조 " + teamB + "명" + (none ? " · 조 없음 " + none + "명" : "") + ")";

    if (!drivers.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="caption-text" style="color:var(--ink-muted);padding:var(--space-4) 0;">등록된 배달원이 없습니다.</td></tr>';
      return;
    }

    tbody.innerHTML = drivers.map(d => {
      const c = crewOfDriver(d.id);
      return '<tr>' +
        '<td>' + escapeHtml(d.name) + '</td>' +
        '<td>' + teamTag(d.team) + '</td>' +
        '<td>' + (c ? escapeHtml(c.name) : '<span class="chip chip-warn">조 없음</span>') + '</td>' +
        '<td>' + escapeHtml(d.phone) + '</td>' +
        '<td>' + escapeHtml(d.area) + '</td>' +
        '<td>' + escapeHtml(d.vehicle) + '</td>' +
        '<td style="white-space:nowrap;">' +
          '<button type="button" class="btn btn-line" style="padding:0 12px;" data-edit="' + d.id + '">수정</button> ' +
          '<button type="button" class="btn btn-line" style="padding:0 12px;color:var(--danger-fg);" data-del="' + d.id + '">삭제</button>' +
        '</td></tr>';
    }).join("");

    tbody.querySelectorAll("[data-edit]").forEach(b => b.addEventListener("click", () => editDriver(b.dataset.edit)));
    tbody.querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", () => deleteDriver(b.dataset.del)));
  }

  // ---------- 근무 조 편성: 근무표 ----------
  const shiftView = { year: new Date().getFullYear(), month: new Date().getMonth() };
  const shiftTargetInput = document.getElementById("shiftTarget");
  shiftTargetInput.addEventListener("change", () => {
    const n = parseInt(shiftTargetInput.value, 10);
    if (n > 0) Shift.setTarget(n);
    shiftTargetInput.value = Shift.getTarget();
    renderShift();
  });

  function moveMonth(step) {
    const d = new Date(shiftView.year, shiftView.month + step, 1);
    shiftView.year = d.getFullYear();
    shiftView.month = d.getMonth();
    renderShift();
  }
  document.getElementById("shiftPrev").addEventListener("click", () => moveMonth(-1));
  document.getElementById("shiftNext").addEventListener("click", () => moveMonth(1));

  // 휴일로 정한 날은 그대로 두고 나머지 평일을 A·B 번갈아 다시 채웁니다.
  document.getElementById("shiftAutoBtn").addEventListener("click", () => {
    const current = Shift.loadMonth(shiftView.year, shiftView.month).days;
    const days = Shift.autoMonth(shiftView.year, shiftView.month, document.getElementById("shiftStart").value, current);
    Shift.saveMonth(shiftView.year, shiftView.month, days);
    renderAll();
  });

  const SHIFT_CYCLE = ["A", "B", "off", ""];
  function cycleShiftDay(key) {
    const days = { ...Shift.loadMonth(shiftView.year, shiftView.month).days };
    const now = SHIFT_CYCLE.indexOf(days[key] || "");
    days[key] = SHIFT_CYCLE[(now + 1) % SHIFT_CYCLE.length];
    Shift.saveMonth(shiftView.year, shiftView.month, days);
    renderShift();
    renderAssignment();
    renderCalendar();
    renderDashboard();
    const again = document.querySelector('[data-shift-day="' + key + '"]');
    if (again) again.focus();
  }

  // 기본 근무일을 채웠으면 완료, 남은 날은 따로 적어 줍니다.
  function tallyChip(team, count, target) {
    const extra = count - target;
    const cls = count >= target ? "chip-ok" : "chip-warn";
    const text = extra > 0 ? "기본 " + target + "일 + 남은 날 " + extra + "일" : extra === 0 ? "기본 " + target + "일" : "기본 " + target + "일보다 " + (-extra) + "일 적음";
    return '<span class="chip ' + cls + '">' + team + '조 ' + count + '일 · ' + text + '</span>';
  }

  function renderShift() {
    const { year, month } = shiftView;
    const loaded = Shift.loadMonth(year, month);
    const days = loaded.days;
    const target = Shift.getTarget();
    const c = Shift.countDays(days);
    const todayKey = Shift.dateKey(new Date());

    document.getElementById("shiftMonthLabel").textContent = year + "년 " + (month + 1) + "월";
    document.getElementById("shiftTally").innerHTML =
      tallyChip("A", c.A, target) + tallyChip("B", c.B, target) +
      '<span class="chip chip-none">휴일 ' + c.off + '일</span>' +
      (c.none ? '<span class="chip chip-warn">미정 ' + c.none + '일 · 날짜를 눌러 정해 주세요</span>' : '<span class="chip chip-ok">미정 없음</span>');
    document.getElementById("shiftSavedNote").textContent = loaded.saved
      ? "이 달 근무표는 저장돼 있어요. 대시보드 달력, 배달 배정·현황, 배달원용 화면이 이 근무표를 따라요."
      : "아직 손대지 않은 달이라 A조부터 번갈아 자동으로 보여 주고 있어요. 날짜를 누르거나 번갈아 채우면 저장돼요.";

    let html = DAY_NAMES.map(w => '<div class="dow">' + w + '</div>').join("");
    const first = new Date(year, month, 1);
    for (let i = 0; i < first.getDay(); i++) html += "<div></div>";
    const d = new Date(year, month, 1);
    while (d.getMonth() === month) {
      const key = Shift.dateKey(d);
      const isToday = key === todayKey ? " is-today" : "";
      if (Object.prototype.hasOwnProperty.call(days, key)) {
        const v = days[key] || "";
        const cls = v === "A" || v === "B" ? "is-" + v : v === "off" ? "is-off" : "is-none";
        html += '<button type="button" class="shift-day ' + cls + isToday + '" data-shift-day="' + key + '" aria-label="' +
          (month + 1) + '월 ' + d.getDate() + '일 ' + Shift.teamLabel(v) + ', 눌러서 바꾸기">' +
          d.getDate() + '<small>' + Shift.teamLabel(v) + '</small></button>';
      } else {
        html += '<div class="shift-day weekend' + isToday + '" aria-hidden="true">' + d.getDate() + '<small>주말</small></div>';
      }
      d.setDate(d.getDate() + 1);
    }
    const cal = document.getElementById("shiftCalendar");
    cal.innerHTML = html;
    cal.querySelectorAll("[data-shift-day]").forEach(b => b.addEventListener("click", () => cycleShiftDay(b.dataset.shiftDay)));
  }

  // ---------- 근무 조 편성: 2인 1조 ----------
  let rosterFilter = "";
  document.querySelectorAll(".roster-tab").forEach(btn => {
    btn.addEventListener("click", () => {
      rosterFilter = btn.dataset.team;
      document.querySelectorAll(".roster-tab").forEach(b => {
        b.classList.toggle("btn-dark", b === btn);
        b.classList.toggle("btn-line", b !== btn);
      });
      renderRoster();
    });
  });

  document.getElementById("crewAddBtn").addEventListener("click", async () => {
    const { data, error } = await sb.from("crews").insert({ name: nextCrewName("") }).select().single();
    if (error) { alert("2인 1조를 추가하지 못했어요: " + error.message); return; }
    crews.push(rowToCrew(data));
    renderAll();
  });

  // 조에 안 든 배달원을 같은 근무 조·같은 구역끼리 먼저 둘씩 묶고, 짝 없는 A·B 2인 1조를 같은 구역끼리 잇습니다.
  document.getElementById("crewAutoBtn").addEventListener("click", async () => {
    const memberChanges = [];
    let made = 0, linked = 0;
    for (const team of ["A", "B"]) {
      const free = drivers.filter(d => d.team === team && !crewOfDriver(d.id));
      // 반쯤 찬 조(구성원 1명)부터 채웁니다.
      crews.filter(c => crewMembers(c).length === 1 && crewTeamOf(c) === team).forEach(c => {
        if (!free.length) return;
        const area = crewAreas(c)[0];
        let idx = free.findIndex(d => d.area === area);
        if (idx < 0) idx = 0;
        const d = free.splice(idx, 1)[0];
        d.crew_id = c.id;
        memberChanges.push({ id: d.id, crewId: c.id });
      });
      const pairs = [];
      while (free.length >= 2) {
        const a = free.shift();
        let idx = free.findIndex(d => d.area === a.area);
        if (idx < 0) idx = 0;
        pairs.push([a, free.splice(idx, 1)[0]]);
      }
      if (pairs.length) {
        const names = [];
        pairs.forEach(() => {
          let n = 1;
          while (crews.some(c => c.name === team + n + "조") || names.includes(team + n + "조")) n++;
          names.push(team + n + "조");
        });
        const { data, error } = await sb.from("crews").insert(names.map(name => ({ name }))).select();
        if (error) { alert("2인 1조를 만들지 못했어요: " + error.message); await reloadAll(); return; }
        data.forEach(row => crews.push(rowToCrew(row)));
        pairs.forEach((pair, i) => {
          const crew = data.find(row => row.name === names[i]);
          pair.forEach(d => { d.crew_id = crew.id; memberChanges.push({ id: d.id, crewId: crew.id }); });
        });
        made += pairs.length;
      }
    }
    if (memberChanges.length && !(await saveDriverCrews(memberChanges))) return;
    rebuildMembers();

    const partnerChanges = new Set();
    const freeA = crews.filter(c => crewTeamOf(c) === "A" && !crewById(c.partnerId));
    const freeB = crews.filter(c => crewTeamOf(c) === "B" && !crewById(c.partnerId));
    freeA.forEach(a => {
      if (!freeB.length) return;
      const area = crewAreas(a)[0];
      let idx = freeB.findIndex(b => crewAreas(b).includes(area));
      if (idx < 0) idx = 0;
      linkPartners(a.id, freeB.splice(idx, 1)[0].id).forEach(id => partnerChanges.add(id));
      linked++;
    });
    if (!(await saveCrewPartners(partnerChanges))) return;
    renderAll();
    document.getElementById("crewlessNote").textContent = "새 2인 1조 " + made + "개를 만들고 교대 짝 " + linked + "쌍을 이었어요. " + crewlessText();
  });

  // 받침이 있으면 "을", 없으면 "를" (예: "A1조를", "홍제반을")
  function withObjectParticle(word) {
    const code = String(word).charCodeAt(String(word).length - 1) - 0xAC00;
    return code >= 0 && code <= 11171 && code % 28 ? "을" : "를";
  }

  function crewlessText() {
    const free = drivers.filter(d => !crewOfDriver(d.id));
    return free.length ? "아직 2인 1조에 안 든 배달원 " + free.length + "명: " + free.map(d => d.name + (d.team ? "(" + d.team + ")" : "")).join(", ") : "모든 배달원이 2인 1조에 들어 있어요.";
  }

  async function deleteCrew(id) {
    const c = crewById(id);
    if (!c) return;
    const n = crewLoad(id);
    if (!confirm(c.name + withObjectParticle(c.name) + " 지울까요?" + (n ? " 담당 대상자 " + n + "명은 미배정이 돼요." : ""))) return;
    // DB의 외래키(on delete set null)가 구성원·담당 대상자·교대 짝 칸을 비웁니다.
    const { error } = await sb.from("crews").delete().eq("id", id);
    if (error) { alert("지우지 못했어요: " + error.message); return; }
    crews = crews.filter(x => x.id !== id);
    crews.forEach(x => { if (x.partnerId === id) x.partnerId = ""; });
    drivers.forEach(d => { if (d.crew_id === id) d.crew_id = null; });
    recipients.forEach(r => { if (r.crewId === id) r.crewId = ""; });
    rebuildMembers();
    renderAll();
  }

  // 구성원 자리(slot 0·1)에 배달원을 넣거나 뺍니다. 다른 조에 있던 사람이면 그 조에서 옮겨 옵니다.
  async function setCrewMember(crewId, slot, driverId) {
    const c = crewById(crewId);
    if (!c) return;
    const changes = [];
    const current = (c.memberIds || [])[slot];
    if (current && current !== driverId) changes.push({ id: current, crewId: null });
    if (driverId) changes.push({ id: driverId, crewId: c.id });
    if (!(await saveDriverCrews(changes))) return;
    changes.forEach(ch => { const d = driverById(ch.id); if (d) d.crew_id = ch.crewId; });
    rebuildMembers();
    await saveCrewPartners(unlinkMismatchedPartners());
    renderAll();
  }

  function renderRoster() {
    const body = document.getElementById("rosterBody");
    const cap = getCapacity();
    const a = crews.filter(c => crewTeamOf(c) === "A").length;
    const b = crews.filter(c => crewTeamOf(c) === "B").length;
    const unpaired = crews.filter(c => crewTeamOf(c) && !crewById(c.partnerId)).length;
    document.getElementById("rosterCountSub").textContent =
      "A조 " + a + "개 · B조 " + b + "개 · 교대 짝 없음 " + unpaired + "개";
    document.getElementById("crewlessNote").textContent = crewlessText();

    const list = crews.filter(c => !rosterFilter || crewTeamOf(c) === rosterFilter);
    if (!list.length) {
      body.innerHTML = '<tr><td colspan="8" class="caption-text" style="color:var(--ink-muted);padding:var(--space-4) 0;">해당하는 2인 1조가 없습니다.</td></tr>';
      return;
    }
    body.innerHTML = list.map(c => {
      const team = crewTeamOf(c);
      const memberSel = slot => {
        const current = (c.memberIds || [])[slot] || "";
        const other = (c.memberIds || [])[1 - slot];
        const otherTeam = other && driverById(other) ? driverById(other).team : "";
        // 조에 안 든 사람 + 지금 이 자리 사람. 다른 구성원이 있으면 같은 근무 조만.
        const options = drivers.filter(d => d.id === current || (!crewOfDriver(d.id) && (!otherTeam || d.team === otherTeam)));
        return '<select class="input roster-select" data-member="' + c.id + '" data-slot="' + slot + '" aria-label="' + escapeHtml(c.name) + ' 구성원 ' + (slot + 1) + '">' +
          '<option value="">비어 있음</option>' +
          options.map(d => '<option value="' + d.id + '"' + (d.id === current ? " selected" : "") + '>' + escapeHtml(d.name) + (d.team ? " (" + d.team + ")" : "") + '</option>').join("") +
          '</select>';
      };
      const partnerSel = team
        ? '<select class="input roster-select" data-partner="' + c.id + '" aria-label="' + escapeHtml(c.name) + ' 교대 짝 조">' +
            '<option value="">짝 없음</option>' +
            crews.filter(p => p.id !== c.id && crewTeamOf(p) === Shift.otherTeam(team))
              .map(p => '<option value="' + p.id + '"' + (p.id === c.partnerId ? " selected" : "") + '>' + escapeHtml(p.name) + '</option>').join("") +
          '</select>'
        : '<span class="caption-text" style="color:var(--ink-muted);">구성원을 먼저 넣으세요</span>';
      const mine = recipients.filter(r => r.crewId === c.id);
      const n = mine.length;
      const lunchN = mine.filter(r => serviceOf(r) === "lunch").length;
      const loadChip = '<span class="chip ' + (n === cap ? "chip-ok" : n > cap ? "chip-danger" : "chip-warn") + '">' + n + ' / ' + cap + '명</span>' +
        ' <span class="caption-text" style="color:var(--ink-muted);">(' + lunchN + '·' + (n - lunchN) + ')</span>';
      return '<tr><td><strong>' + escapeHtml(c.name) + '</strong></td><td>' + teamTag(team) + '</td>' +
        '<td>' + memberSel(0) + '</td><td>' + memberSel(1) + '</td>' +
        '<td>' + escapeHtml(crewAreas(c).join(", ")) + '</td><td>' + partnerSel + '</td><td style="white-space:nowrap;">' + loadChip + '</td>' +
        '<td><button type="button" class="btn btn-line" style="padding:0 12px;color:var(--danger-fg);" data-crew-del="' + c.id + '">지우기</button></td></tr>';
    }).join("");

    body.querySelectorAll("[data-member]").forEach(sel => sel.addEventListener("change", () => {
      setCrewMember(sel.dataset.member, parseInt(sel.dataset.slot, 10), sel.value);
    }));
    body.querySelectorAll("[data-partner]").forEach(sel => sel.addEventListener("change", async () => {
      if (await saveCrewPartners(linkPartners(sel.dataset.partner, sel.value))) renderAll();
    }));
    body.querySelectorAll("[data-crew-del]").forEach(b => b.addEventListener("click", () => deleteCrew(b.dataset.crewDel)));
  }

  // ---------- 배달 배정 및 현황 ----------
  const capacityInput = document.getElementById("crewCapacity");
  capacityInput.addEventListener("change", async () => {
    const n = parseInt(capacityInput.value, 10);
    if (n > 0) await saveSetting("crew_capacity", n);
    capacityInput.value = getCapacity();
    renderAll();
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

  // ---------- 배정표 인쇄 미리보기 ----------
  // 고른 날짜에 출근하는 2인 1조별로, 그날 배달 요일에 해당하는 대상자를 동선 순서로 한 장에 모읍니다.
  const printDate = document.getElementById("printDate");
  const printPreview = document.getElementById("printPreview");
  printDate.value = todayStr();

  function buildPrintHtml(date) {
    const d = new Date(date + "T00:00:00");
    const dateText = d.getFullYear() + "년 " + (d.getMonth() + 1) + "월 " + d.getDate() + "일(" + DAY_NAMES[d.getDay()] + ")";
    let orgName = "";
    try { orgName = TodayMeal.org().name || ""; } catch (e) { /* 기관 설정 없음 */ }
    const kinds = servicesOnDate(date).map(k => SERVICES[k].label);
    const scheduled = recipients.filter(r => isScheduledOn(r, date));

    const head = '<thead><tr><th style="width:8mm;">번호</th><th style="width:20mm;">이름</th><th style="width:13mm;">구분</th><th style="width:18mm;">구역</th>' +
      '<th>주소</th><th style="width:24mm;">연락처</th><th style="width:36mm;">특이사항</th><th style="width:14mm;">완료 확인</th></tr></thead>';
    const table = list => '<table>' + head + '<tbody>' + list.map((r, i) => {
      const covering = r.crewId && crewOnDate(r, date) && crewOnDate(r, date).id !== r.crewId ? "[" + crewName(r.crewId) + " 대신] " : "";
      return '<tr><td>' + (i + 1) + '</td><td>' + escapeHtml(showFull ? r.name + " 님" : maskName(r.name)) + '</td>' +
        '<td>' + SERVICES[serviceOf(r)].label + '</td><td>' + escapeHtml(r.area) + '</td><td class="l">' + escapeHtml(r.address) + '</td>' +
        '<td>' + escapeHtml(r.phone) + '</td><td class="l">' + escapeHtml(covering + r.note) + '</td><td></td></tr>';
    }).join("") + '</tbody></table>';

    let html = '<div class="doc"><h1>배달 배정표</h1>' +
      '<div class="doc-top"><span>' + escapeHtml([orgName, dateText, teamText(date)].filter(Boolean).join(" · ")) + '</span>' +
      '<span>배달 ' + escapeHtml(kinds.length ? kinds.join("·") : "없음") + ' · 총 ' + scheduled.length + '명 · 출력 ' + todayStr().replace(/-/g, ".") + '</span></div>';

    if (!scheduled.length) {
      html += '<p class="empty">' + (kinds.length ? "이 날 배달할 대상자가 없어요." : "이 날은 배달이 없어요. (" + escapeHtml(teamText(date)) + ")") + '</p></div>';
    } else {
      const placed = new Set();
      crewsOnDate(date).forEach(c => {
        const list = scheduled.filter(r => crewOnDate(r, date) === c).sort(compareByPlace);
        if (!list.length) return;
        list.forEach(r => placed.add(r.id));
        const team = crewTeamOf(c);
        html += '<h2>' + escapeHtml(c.name) + (team ? " (" + team + "조)" : "") + ' · ' + escapeHtml(crewMemberText(c)) + ' · ' + list.length + '명</h2>' + table(list);
      });
      const rest = scheduled.filter(r => !placed.has(r.id)).sort(compareByPlace);
      if (rest.length) html += '<h2>담당 조 없음 (미배정·교대 짝 없음) · ' + rest.length + '명</h2>' + table(rest);
      html += '</div>';
    }
    return html;
  }
  function renderPrintPreview() {
    document.getElementById("printPaper").innerHTML = buildPrintHtml(printDate.value || todayStr());
  }
  function printList(date) {
    document.getElementById("printSheet").innerHTML = buildPrintHtml(date);
    window.print();
  }

  document.getElementById("printPreviewBtn").addEventListener("click", () => {
    renderPrintPreview();
    printPreview.hidden = false;
    printPreview.scrollIntoView({ behavior: "smooth" });
  });
  printDate.addEventListener("change", () => { if (!printPreview.hidden) renderPrintPreview(); });
  document.getElementById("printCloseBtn").addEventListener("click", () => { printPreview.hidden = true; });
  document.getElementById("printBtn").addEventListener("click", () => printList(printDate.value || todayStr()));
  // 대시보드: 달력에서 고른 날짜의 배달 목록을 바로 인쇄합니다.
  document.getElementById("dashPrintBtn").addEventListener("click", () => printList(selectedDate));

  async function assignFromRow(recipientId, crewId) {
    const r = recipients.find(x => x.id === recipientId);
    if (!r) return;
    r.crewId = crewId;
    if (!(await persistCrewAssignments([{ id: recipientId, crewId }]))) return;
    renderAll();
    renderMap();
  }

  function deliveryRow(r) {
    const done = dailyLog[r.id] && dailyLog[r.id].delivered;
    return '<div class="delivery-row">' +
      '<div class="info"><div><strong>' + displayName(r.name) + '</strong> ' + serviceChip(r) + '</div>' +
      '<div class="addr">' + escapeHtml(r.area) + ' · ' + escapeHtml(r.address) + '</div>' +
      (r.note ? '<div class="note">' + escapeHtml(r.note) + '</div>' : '') + '</div>' +
      '<span class="chip ' + (done ? "chip-ok" : "chip-none") + '">' + (done ? "완료 " + escapeHtml(dailyLog[r.id].time) : "대기") + '</span>' +
      '<a class="btn btn-line" style="padding:0 12px;" target="_blank" rel="noopener" href="' + mapsDirectionsUrl(r.area + " " + r.address) + '">길찾기</a>' +
      '<label class="check-label"><input type="checkbox" data-check="' + r.id + '" ' + (done ? "checked" : "") + '> 배달완료</label>' +
      '</div>';
  }

  async function renderAssignment() {
    dailyLog = await loadLogForDate(todayStr());
    const body = document.getElementById("assignmentBody");
    const today = todayStr();
    const team = Shift.teamOnDate(today);

    const view = document.getElementById("assignView").value;
    const svcFilter = document.getElementById("assignService").value;
    const svcOk = r => !svcFilter || serviceOf(r) === svcFilter;
    const todayKinds = servicesOnDate(today).map(k => SERVICES[k].label);
    document.getElementById("assignTodayNote").innerHTML =
      "오늘(" + DAY_NAMES[new Date().getDay()] + ") 배달: " + escapeHtml(todayKinds.length ? todayKinds.join(" · ") : "없음") +
      " " + (team === "A" || team === "B" ? teamTag(team) : "") + " " + escapeHtml(teamText(today)) +
      " — " + serviceDaysNote();

    if (!crews.length) {
      body.innerHTML = '<p class="caption-text" style="color:var(--ink-muted);">먼저 근무 조 편성 화면에서 2인 1조를 만들어 주세요.</p>';
      return;
    }

    let html = "";
    // 오늘 보기: 오늘 출근하는 2인 1조가 자기 대상자 + 쉬는 교대 짝 조의 대상자를 배달합니다.
    // 전체 보기: 2인 1조마다 자기 담당 대상자를 모두 보여 줍니다.
    const shown = view === "all" ? crews : crewsOnDate(today);
    const offCount = crews.length - shown.length;
    if (offCount) {
      html += '<p class="caption-text" style="color:var(--ink-muted);margin:0 0 var(--space-4);">오늘 쉬는 ' + Shift.otherTeam(team) + '조의 2인 1조 ' + offCount + '개는 목록에서 뺐어요. 쉬는 조의 대상자는 교대 짝 조가 배달해요.</p>';
    }

    if (view !== "all") {
      const uncovered = recipients.filter(r => crewById(r.crewId) && svcOk(r) && isDeliveryToday(r) && !crewOnDate(r, today));
      if (uncovered.length) {
        html += '<div class="driver-block"><div class="driver-block-head"><strong>오늘 갈 조가 없어요</strong><span class="chip chip-danger">' + uncovered.length + '명 · 교대 짝 없음</span></div>' +
          '<p class="caption-text" style="color:var(--ink-muted);margin:0;">담당 2인 1조가 쉬는 날인데 교대 짝 조가 없어요. 근무 조 편성에서 짝을 정해 주세요.</p>' +
          '<ul class="list-plain" style="margin-top:var(--space-2);">' +
          uncovered.map(r => '<li>' + displayName(r.name) + ' ' + serviceChip(r) + ' · 담당 ' + escapeHtml(crewName(r.crewId)) + '</li>').join("") + '</ul></div>';
      }
    }

    shown.forEach(c => {
      const list = (view === "all"
        ? recipients.filter(r => r.crewId === c.id && svcOk(r))
        : recipients.filter(r => crewOnDate(r, today) === c && svcOk(r) && isDeliveryToday(r))).sort(compareByPlace);
      const doneCount = list.filter(r => dailyLog[r.id] && dailyLog[r.id].delivered).length;
      const covering = view === "all" ? 0 : list.filter(r => r.crewId !== c.id).length;
      html += '<div class="driver-block"><div class="driver-block-head">' +
        '<div><strong>' + escapeHtml(c.name) + '</strong> ' + teamTag(crewTeamOf(c)) + ' <span class="crew-members">' + escapeHtml(crewMemberText(c)) + ' · ' + escapeHtml(crewAreas(c).join(", ")) + '</span></div>' +
        '<span class="chip ' + (list.length && doneCount === list.length ? "chip-ok" : "chip-none") + '">오늘 완료 ' + doneCount + ' / ' + list.length + '</span></div>' +
        (covering ? '<p class="caption-text" style="color:var(--ink-muted);margin:0;">교대 짝 ' + escapeHtml(crewName(c.partnerId)) + ' 대신 ' + covering + '명 배달</p>' : '') +
        (list.length ? list.map(deliveryRow).join("")
          : '<p class="caption-text" style="color:var(--ink-muted);">' + (view === "today" ? "오늘 배달할 대상자가 없습니다." : "배정된 대상자가 없습니다.") + '</p>') +
        '</div>';
    });

    const unassigned = recipients.filter(r => !crewById(r.crewId) && svcOk(r)).sort(compareByPlace);
    const options = '<option value="">2인 1조 선택</option>' + crews.map(c => '<option value="' + c.id + '">' + escapeHtml(crewOptionText(c)) + '</option>').join("");
    html += '<div class="driver-block"><div class="driver-block-head"><strong>미배정</strong><span class="chip ' + (unassigned.length ? "chip-warn" : "chip-ok") + '">' + unassigned.length + '명</span></div>' +
      (unassigned.length
        ? unassigned.map(r => '<div class="delivery-row"><div class="info"><div><strong>' + displayName(r.name) + '</strong> ' + serviceChip(r) + '</div>' +
            '<div class="addr">' + escapeHtml(r.area) + ' · ' + escapeHtml(r.address) + '</div></div>' +
            '<select class="input" data-assign="' + r.id + '" style="max-width:240px;" aria-label="담당 2인 1조 고르기">' + options + '</select></div>').join("")
        : '<p class="caption-text" style="color:var(--ink-muted);">미배정 대상자가 없습니다.</p>') +
      '</div>';

    body.innerHTML = html;
    body.querySelectorAll("[data-check]").forEach(cb => cb.addEventListener("change", () => toggleDelivered(cb.dataset.check, cb.checked)));
    body.querySelectorAll("[data-assign]").forEach(sel => sel.addEventListener("change", () => { if (sel.value) assignFromRow(sel.dataset.assign, sel.value); }));
  }

  // ---------- 대시보드 ----------
  function statCard(label, value, sub) {
    return '<div class="card">' +
      '<p style="margin:0 0 4px;font:600 12px/16px var(--font-sans);color:var(--ink-muted);">' + label + '</p>' +
      '<p class="display-m" style="margin:0;">' + value + '</p>' +
      (sub ? '<p class="caption-text" style="margin:4px 0 0;color:var(--ink-muted);">' + sub + '</p>' : '') +
      '</div>';
  }

  async function renderDashboard() {
    const total = recipients.length;
    const lunchTotal = recipients.filter(r => serviceOf(r) === "lunch").length;
    const sideTotal = total - lunchTotal;

    const dateLog = await loadLogForDate(selectedDate);
    const dateTargets = recipients.filter(r => isScheduledOn(r, selectedDate));
    const label = dayLabel(selectedDate);
    const team = Shift.teamOnDate(selectedDate);

    const dateLunch = dateTargets.filter(r => serviceOf(r) === "lunch").length;
    const working = team === "A" || team === "B" ? drivers.filter(d => d.team === team) : [];
    document.getElementById("dashPrintNote").textContent = label + " 배달 목록";
    const workingCrews = team === "A" || team === "B" ? crewsOnDate(selectedDate).length : 0;

    document.getElementById("statGrid").innerHTML =
      statCard("배달 대상 인원", total + "명",
        "도시락 " + lunchTotal + "명 (" + SERVICES.lunch.dayText + ") · 밑반찬 " + sideTotal + "명 (" + SERVICES.side.dayText + ")") +
      statCard(label + " 배달 대상", dateTargets.length + "명",
        dateTargets.length ? "도시락 " + dateLunch + "명 · 밑반찬 " + (dateTargets.length - dateLunch) + "명" : escapeHtml(teamText(selectedDate))) +
      // 배달 중단 인원은 나중에 상담 탭 자료와 연결합니다. 지금은 칸만 둡니다.
      statCard("배달 중단 인원", "-", "상담 탭과 연결 예정") +
      statCard(label + " 근무 조 · 인원", team === null ? "주말" : working.length ? team + "조 · " + working.length + "명" : Shift.teamLabel(team),
        working.length ? "2인 1조 " + workingCrews + "개 · 배달원 전체 " + drivers.length + "명" : "배달원 전체 " + drivers.length + "명");

    document.getElementById("todayLabel").textContent = todayStr() + " 기준";
    document.getElementById("dashDriverTitle").textContent = "2인 1조별 " + label + " 진행 상황";

    const crewBody = document.getElementById("dashDriverBody");
    if (!crews.length) {
      crewBody.innerHTML = '<tr><td colspan="4" class="caption-text" style="color:var(--ink-muted);padding:var(--space-4) 0;">등록된 2인 1조가 없습니다.</td></tr>';
    } else if (!dateTargets.length) {
      crewBody.innerHTML = '<tr><td colspan="4" class="caption-text" style="color:var(--ink-muted);padding:var(--space-4) 0;">' + escapeHtml(label + "은 " + (team === "off" ? "근무표상 휴일" : "배달 없는 날") + "이에요.") + '</td></tr>';
    } else {
      crewBody.innerHTML = crewsOnDate(selectedDate).map(c => {
        const list = recipients.filter(r => crewOnDate(r, selectedDate) === c && isScheduledOn(r, selectedDate));
        const done = list.filter(r => dateLog[r.id] && dateLog[r.id].delivered).length;
        const chipClass = list.length && done === list.length ? "chip-ok" : (done > 0 ? "chip-warn" : "chip-none");
        return '<tr><td><strong>' + escapeHtml(c.name) + '</strong> ' + teamTag(crewTeamOf(c)) + '</td><td>' + escapeHtml(crewMemberText(c)) + '</td>' +
          '<td>' + escapeHtml(crewAreas(c).join(", ")) + '</td>' +
          '<td><span class="chip ' + chipClass + '">' + done + ' / ' + list.length + ' 완료</span></td></tr>';
      }).join("");
    }

    const unassignedList = recipients.filter(r => !crewById(r.crewId));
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
      const services = servicesOnDate(dateStr);
      const team = Shift.teamOnDate(dateStr);
      const teamLabel = team === "A" || team === "B" ? team + "조" : team === "off" ? "휴일" : team === "" ? "미정" : "";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cal-day" + (dateStr === today ? " is-today" : "") + (dateStr === selectedDate ? " is-selected" : "");
      btn.setAttribute("aria-label", calMonth + 1 + "월 " + d + "일" + (teamLabel ? " " + teamLabel : ""));
      btn.innerHTML = '<span class="cal-day-num">' + d + '</span>' +
        (teamLabel ? '<span class="cal-team">' + teamLabel + '</span>' : '') +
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

  boot();

})();
