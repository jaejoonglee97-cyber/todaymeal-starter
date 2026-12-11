/* meal/receiving.js — 입고·검수 화면 (receiving.html)
 *
 * 탭 3개 (주소 ?tab=)
 *   photos   입고 사진        사업·날짜마다 입고 물품 사진을 올리고 메모를 적어요. 이번 주 사진 등록 여부를 보여 줘요.
 *   invoice  거래내역서 검수   엑셀·CSV·PDF·사진을 올려 품목 줄을 만들고, 품목마다 날짜·온도·상태를 적어 저장해요.
 *                            지난 검수에서 제조일자·소비기한을 적었던 품목은 날짜를 적을 때까지 노랗게 강조해요.
 *   history  검수 기록        지난 검수를 열어서 고치거나 지워요. 날짜마다 검수 기록표를 인쇄해요.
 *
 * 검수 품목 상태 값: "ok" 적합 · "warn" 확인 필요 · "bad" 부적합
 * 인쇄 양식은 meal/forms-receiving.js (입고 물품 사진, 식재료 검수 기록)
 */
(function (global) {
  "use strict";

  var U = global.MealUI, S = global.MealStore, P = global.InvoiceParse;
  var h = U.h, D = U.date, icon = U.icon;
  var TABS = [["photos", "입고 사진"], ["invoice", "거래내역서 검수"], ["history", "검수 기록"]];
  var STATUS = [["ok", "적합", "chip-ok"], ["warn", "확인 필요", "chip-warn"], ["bad", "부적합", "chip-danger"]];
  var STORAGE = [["", "보관 방법"], ["chilled", "냉장"], ["meat", "냉장(생선·육류)"], ["frozen", "냉동"], ["room", "실온"]];
  var OKBAD = [["", "-"], ["ok", "적합"], ["bad", "부적합"]];           // 포장·품질 상태 (업체 검수서 칸)
  var GRADE = [["good", "양호"], ["fair", "미흡"], ["bad", "불량"]];   // 검수시설·배송차량 청소 상태
  var VEHICLE = { chilled: 10, frozen: -18 };                           // 양식에 차량 기준이 없을 때
  var PER_PAGE = 6;           // 입고 사진 인쇄: A4 한 장에 6장
  var TODAY = U.today();      // 주소의 ?date= 는 고른 날짜로도 쓰여서, 처음 연 날을 '오늘'로 기억해요

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var st = {
    tab: "photos",
    program: "",
    date: TODAY,
    upload: { busy: 0, msg: "", errors: [] },
    form: null,                  // 검수 중인 기록 { id, date, program, vendor, inspector, fileName, items, savedAt }
    dirty: false,
    parse: { state: "idle" },    // idle | busy | done | error
    pending: null,               // 표가 있을 때 새로 읽은 거래내역서 (바꾸기·더하기 고르기)
    ocr: { state: "idle", pct: 0, msg: "" },
    alertSig: null,
    hist: { month: TODAY.slice(0, 7), program: "" }
  };

  /* ───────── 도우미 ───────── */
  function str(v) { return v === undefined || v === null ? "" : String(v); }
  function chip(cls, text) { return "<span class='chip " + cls + "'>" + h(text) + "</span>"; }
  function link(href) {
    var org = U.query("org");
    return org ? href + (href.indexOf("?") >= 0 ? "&" : "?") + "org=" + encodeURIComponent(org) : href;
  }
  function statusOf(v) {
    var k = v === "danger" || v === "fail" ? "bad" : v;
    for (var i = 0; i < STATUS.length; i++) if (STATUS[i][0] === k) return STATUS[i];
    return STATUS[0];
  }
  function isBad(v) { return statusOf(v)[0] === "bad"; }
  function timeOf(at) { return /T\d{2}:\d{2}/.test(str(at)) ? str(at).slice(11, 16) : ""; }
  function setSaveState(text) { var el = $("#save-state"); if (el) el.textContent = text; }
  function exclude() { var n = U.orgName(); return n ? [n] : []; }
  function cssEsc(s) { return global.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/["\\]/g, "\\$&"); }
  function firstProgram() { var l = U.programs(); return l.length ? l[0].key : ""; }
  function noPrograms(box) { U.programTabs(box, "", function () {}); }

  /* ───────── 탭 ───────── */
  function renderTabs() {
    $("#recv-tabs").innerHTML = TABS.map(function (t) {
      var on = t[0] === st.tab;
      return "<button type='button' role='tab' class='sub-tab' id='tab-" + t[0] + "' data-tab='" + t[0] + "' aria-controls='panel-" + t[0] + "' aria-selected='" + on + "'" +
        (on ? "" : " tabindex='-1'") + ">" + h(t[1]) + "</button>";
    }).join("");
  }
  function showTab(tab, focus) {
    if (tab === "photos") flushNotes();
    st.tab = tab;
    U.setQuery({ tab: tab, id: tab === "invoice" && st.form && st.form.id ? st.form.id : "" });
    renderTabs();
    TABS.forEach(function (t) { $("#panel-" + t[0]).hidden = t[0] !== tab; });
    if (tab === "photos") renderPhotos();
    else if (tab === "invoice") {
      // 아직 아무것도 적지 않은 새 검수는 사진 탭에서 고른 사업·날짜를 따라가요
      if (st.form && !st.form.id && !st.dirty && !hasRows()) { st.form.program = st.program || st.form.program; st.form.date = st.date; }
      renderInvoice();
    } else renderHistory();
    renderHero();
    if (focus) $("#tab-" + tab).focus();
  }
  function renderHero() {
    var box = $("#hero-buttons");
    if (st.tab === "invoice") {
      box.innerHTML = "<button type='button' class='btn btn-primary' data-act='save-insp'>" + icon("check", 20) + "검수 저장</button>";
      setSaveState(st.dirty ? "저장하지 않은 내용이 있어요" : st.form && st.form.savedAt ? "저장했어요 · " + D.slash(st.form.savedAt.slice(0, 10)) + " " + timeOf(st.form.savedAt) : "거래내역서를 올리거나 줄을 추가해 검수해요");
    } else if (st.tab === "history") {
      box.innerHTML = "<button type='button' class='btn btn-dark' data-act='new-insp'>" + icon("plus", 20) + "새 검수 시작</button>";
      setSaveState("");
    } else {
      box.innerHTML = "";
      setSaveState("사진과 메모는 올리는 즉시 저장돼요");
    }
  }

  /* ═════════ 1. 입고 사진 ═════════ */
  function photosOf(date) { return S.photos({ kind: "receiving", program: st.program, date: date }); }
  // 그날 사진 상태: 등록 / 없음(지난 운영일) / 예정(앞으로 올 운영일) / 운영 안 함
  function dayState(d, count, prog) {
    var op = !prog || prog.days.indexOf(D.dow(d)) >= 0;
    if (count) return { op: op, cls: "chip-ok", text: "등록" };
    if (!op) return { op: op, cls: "chip-none", text: "운영 안 함" };
    if (d > TODAY) return { op: op, cls: "chip-none", text: "예정" };
    return { op: op, cls: "chip-warn", text: "없음" };
  }
  function photoAlt(p, no) {
    var note = str(p.note).trim();
    return note ? "입고 물품 사진: " + note : "입고 물품 사진 " + no + (p.name ? " (" + p.name + ")" : "");
  }

  function renderPhotos() {
    var panel = $("#panel-photos");
    if (!U.programs().length) { panel.innerHTML = "<div id='photo-programs'></div>"; noPrograms($("#photo-programs")); return; }
    if (!U.program(st.program)) st.program = firstProgram();
    panel.innerHTML =
      "<div class='recv-bar'>" +
        "<div id='photo-programs'></div>" +
        "<div class='date-nav'>" +
          "<button type='button' class='icon-btn' data-act='day' data-step='-1' aria-label='전날 보기'>" + icon("left") + "</button>" +
          "<label class='visually-hidden' for='photo-date'>입고일</label>" +
          "<input class='input' type='date' id='photo-date' value='" + h(st.date) + "'>" +
          "<button type='button' class='icon-btn' data-act='day' data-step='1' aria-label='다음 날 보기'>" + icon("right") + "</button>" +
          "<button type='button' class='btn btn-line' data-act='today'>오늘로 가기</button>" +
          "<p class='date-nav-label card-title' id='photo-date-label'></p>" +
        "</div>" +
      "</div>" +
      "<div class='photo-layout'>" +
        "<section class='card photo-main' aria-labelledby='photo-main-title'>" +
          "<div class='card-head'><div><h2 class='card-title' id='photo-main-title'>입고 물품 사진</h2>" +
          "<p class='help'>물품이 들어오면 바로 찍어 올려요. 사진마다 품목명을 적어 두면 인쇄할 때 사진 아래에 나와요.</p></div></div>" +
          "<div id='photo-picker'></div>" +
          "<p class='upload-state' id='upload-state' role='status' aria-live='polite'></p>" +
          "<ul class='error-list' id='upload-errors'></ul>" +
          "<div id='photo-list'></div>" +
        "</section>" +
        "<section class='card photo-status' id='photo-status' aria-labelledby='photo-status-title'></section>" +
      "</div>";
    U.photoPicker($("#photo-picker"), {
      title: "입고 물품 사진을 여기로 끌어다 놓아요",
      help: "여러 장을 한꺼번에 올릴 수 있어요. 큰 사진은 줄여서 저장해요.",
      onFiles: uploadPhotos
    });
    refreshPhotos();
  }
  function refreshPhotos() {
    if (!$("#photo-status")) return;
    U.programTabs($("#photo-programs"), st.program, pickProgram, "사업");
    var inp = $("#photo-date");
    if (inp && inp.value !== st.date) inp.value = st.date;
    $("#photo-date-label").textContent = D.mdw(st.date) + (st.date === TODAY ? " · 오늘" : "");
    renderPhotoStatus();
    renderPhotoList();
    renderUploadState();
  }
  function pickProgram(key) {
    var focused = document.activeElement && document.activeElement.classList.contains("program-tab");
    flushNotes();
    st.program = key;
    U.setQuery({ program: key });
    refreshPhotos();
    if (focused) { var t = $("#ptab-" + cssEsc(key)); if (t) t.focus(); }
  }
  function setPhotoDate(d) {
    if (!D.isDate(d)) return;
    flushNotes();
    st.date = d;
    U.setQuery({ date: d });
    refreshPhotos();
  }

  function renderPhotoStatus() {
    var box = $("#photo-status");
    if (!box) return;
    var prog = U.program(st.program), n = photosOf(st.date).length, pages = Math.ceil(n / PER_PAGE);
    var day = dayState(st.date, n, prog), mon = D.weekStart(st.date), opDays = 0, okDays = 0, strip = "";
    for (var i = 0; i < 7; i++) {
      var d = D.addDays(mon, i), c = photosOf(d).length, s = dayState(d, c, prog);
      if (s.op && d <= TODAY) { opDays++; if (c) okDays++; }
      strip += "<li><button type='button' class='week-day' data-act='pick-date' data-date='" + d + "'" + (d === st.date ? " aria-current='date'" : "") + ">" +
        "<span class='week-day-name'>" + h(D.slash(d) + " (" + D.weekday(d) + ")") + (d === TODAY ? " <span class='label'>오늘</span>" : "") + "</span>" +
        "<span class='week-day-state'>" + (c ? "<span class='help'>" + c + "장</span>" : "") + chip(s.cls, s.text) + "</span></button></li>";
    }
    var thisWeek = mon === D.weekStart(TODAY);
    var help = n ? "A4 한 장에 6장씩 인쇄돼요." : !day.op ? "이 날은 " + (prog ? prog.name : "") + " 운영일이 아니에요." :
      st.date > TODAY ? "아직 오지 않은 날이에요." : "이 날 입고 사진이 아직 없어요.";
    box.innerHTML =
      "<div class='card-head'><div><h2 class='card-title' id='photo-status-title'>사진 등록 현황</h2>" +
      "<p class='help'>" + h((prog ? prog.name : "") + " · " + D.mdw(st.date)) + "</p></div></div>" +
      "<p class='photo-count'>" + chip(day.cls, day.text) + "<strong>" + (n ? "사진 " + n + "장 · 인쇄 " + pages + "쪽" : "사진 0장") + "</strong></p>" +
      "<p class='help'>" + h(help) + "</p>" +
      "<h3 class='label week-title'>" + (thisWeek ? "이번 주" : "그 주") + " 입고 사진 · " + h(D.slash(mon) + "~" + D.slash(D.addDays(mon, 6))) + "</h3>" +
      "<ul class='week-strip'>" + strip + "</ul>" +
      "<p class='help'>" + (opDays ? "지난 운영일 " + opDays + "일 중 " + okDays + "일 사진을 올렸어요." : "이 주는 아직 지난 운영일이 없어요.") + "</p>" +
      "<a class='btn btn-dark' href='" + h(link("print.html?doc=receiving-photos&program=" + encodeURIComponent(st.program) + "&date=" + st.date)) + "'>" +
      icon("print", 20) + "사진 인쇄</a>";
  }

  function renderPhotoList() {
    var box = $("#photo-list");
    if (!box) return;
    var list = photosOf(st.date);
    if (!list.length) { box.innerHTML = "<p class='empty'>아직 올린 사진이 없어요. 위에서 사진을 올려 주세요.</p>"; return; }
    box.innerHTML = "<ul class='photo-grid' aria-label='올린 사진 " + list.length + "장'>" + list.map(function (p, i) {
      var no = i + 1;
      return "<li class='photo-item'>" +
        "<img data-photo='" + h(p.id) + "' alt='" + h(photoAlt(p, no)) + "'>" +
        "<div class='row'><p class='help photo-meta'>사진 " + no + (timeOf(p.at) ? " · " + timeOf(p.at) : "") + "</p>" +
        "<button type='button' class='icon-btn' data-act='del-photo' data-id='" + h(p.id) + "' aria-label='사진 " + no + " 지우기'>" + icon("trash", 20) + "</button></div>" +
        "<label class='visually-hidden' for='note-" + h(p.id) + "'>사진 " + no + " 메모 (품목명 등)</label>" +
        "<input class='input' id='note-" + h(p.id) + "' data-note='" + h(p.id) + "' value='" + h(p.note || "") + "' placeholder='품목명 (예: 두부)' autocomplete='off'>" +
        "</li>";
    }).join("") + "</ul>";
    list.forEach(function (p) {
      S.photoUrl(p.id).then(function (url) {
        var img = box.querySelector("img[data-photo='" + cssEsc(p.id) + "']");
        if (!img) return;
        if (url) img.src = url;
        else img.alt = "사진을 불러오지 못했어요";
      });
    });
  }
  function renderUploadState() {
    var s = $("#upload-state"), e = $("#upload-errors");
    if (s) s.textContent = st.upload.msg;
    if (e) e.innerHTML = st.upload.errors.map(function (x) {
      return "<li>" + (x.warn ? chip("chip-warn", "안내") : chip("chip-danger", "실패")) + "<span>" + h(x.text) + "</span></li>";
    }).join("");
  }
  // 적던 메모가 다시 그릴 때 사라지지 않게 먼저 저장해요
  function flushNotes() {
    $$("#panel-photos input[data-note]").forEach(function (inp) {
      var id = inp.getAttribute("data-note"), p = S.photos({}).filter(function (x) { return x.id === id; })[0];
      if (p && str(p.note) !== inp.value.trim()) saveNote(id, inp.value);
    });
  }
  function saveNote(id, value) {
    return S.updatePhoto(id, { note: str(value).trim() }).then(function (p) {
      if (!p) return;
      var img = $("img[data-photo='" + cssEsc(id) + "']");
      if (img) img.alt = photoAlt(p, $$("#photo-list img").indexOf(img) + 1);
      setSaveState("메모를 저장했어요 · " + S.now().slice(11, 16));
    }).catch(function (e) { U.toast(e && e.message || "메모를 저장하지 못했어요"); });
  }

  var uploadChain = Promise.resolve();
  function isImage(f) { return /^image\//.test(f.type || "") || /\.(jpe?g|png|gif|webp|bmp|heic|heif)$/i.test(f.name || ""); }
  function uploadPhotos(files) {
    var imgs = files.filter(isImage), skipped = files.length - imgs.length;
    if (!imgs.length) {
      st.upload.msg = "";
      st.upload.errors = [{ text: "사진 파일이 아니에요. JPG·PNG 같은 사진을 골라 주세요." }];
      renderUploadState();
      U.toast("사진 파일이 아니에요");
      return;
    }
    var program = st.program, date = st.date, total = imgs.length, done = 0, errors = [];
    if (skipped) errors.push({ warn: true, text: "사진이 아닌 파일 " + skipped + "개는 빼고 올렸어요." });
    st.upload.busy++;
    st.upload.msg = "사진 " + total + "장을 올리는 중이에요…";
    st.upload.errors = [];
    renderUploadState();
    imgs.forEach(function (f) {
      uploadChain = uploadChain.then(function () {
        return U.resizeImage(f).then(function (r) {
          return S.addPhoto(r.blob, { kind: "receiving", program: program, date: date, name: f.name, width: r.width, height: r.height, note: "" });
        }).then(function () {
          done++;
          st.upload.msg = "사진 " + total + "장 중 " + done + "장을 올렸어요…";
          renderUploadState();
        }, function (e) {
          errors.push({ text: (f.name || "사진") + ": " + (e && e.message || "올리지 못했어요.") + (/hei[cf]$/i.test(f.name || "") ? " JPG로 바꿔 올려 주세요." : "") });
        });
      });
    });
    uploadChain = uploadChain.then(function () {
      st.upload.busy--;
      var fail = total - done;
      st.upload.msg = done ? "사진 " + done + "장을 올렸어요" + (fail ? " · " + fail + "장은 올리지 못했어요" : "") : "사진을 올리지 못했어요";
      st.upload.errors = errors;
      U.toast(st.upload.msg);
      if (st.tab === "photos") { flushNotes(); renderPhotoStatus(); renderPhotoList(); renderUploadState(); }
    });
  }

  /* ═════════ 2. 거래내역서 검수 ═════════ */
  function newForm() {
    // 검수자는 기관 설정(입고·검수 → 기본 검수자, 없으면 식단표 영양사), 업체는 기관 설정 업체 목록의 첫 줄로 먼저 채워요
    var v = U.vendors()[0];
    return { id: null, date: st.date, program: st.program || firstProgram(), vendor: v ? v.name : "", format: v ? v.format : "auto", site: "",
      inspector: U.inspector(), fileName: "", items: [], checks: blankChecks(), savedAt: "" };
  }
  function blankChecks() { return { facility: "", vehicle: "", vehicleChilled: "", vehicleFrozen: "" }; }
  function fmtOf(key) { var VF = global.VendorFormats; return (VF && (VF.get(key) || VF.get("auto"))) || { key: "auto", name: "자동으로 찾기", accept: ".xlsx,.xls,.csv,.pdf,image/*", guide: [], columns: [] }; }
  // 특이성 글자 → 칩 (A 금지식재는 빨강, B 주의식재는 노랑, 나머지는 회색)
  function markChip(mark) {
    if (!mark) return "";
    var marks = fmtOf(st.form && st.form.format).marks || {}, label = marks[mark] ? mark + " " + marks[mark] : "특이성 " + mark;
    return chip(mark === "A" ? "chip-danger" : mark === "B" ? "chip-warn" : "chip-none", label);
  }
  function metaNeeds(name) { var m = str(name).trim() ? S.itemMeta(name) : null; return !!(m && m.needsDate); }
  // 검수 줄: 지난 검수에서 날짜를 적었던 품목이면 '날짜 필요'가 저절로 켜져요 (_auto). 사람이 바꾸면 _touched.
  function newRow(src) {
    var s = src || {}, need = metaNeeds(s.name), meta = str(s.name).trim() ? S.itemMeta(s.name) : null;
    var val = function (v) { return v === 0 || v ? v : ""; };
    return {
      name: str(s.name), spec: str(s.spec), qty: val(s.qty), unit: str(s.unit), price: val(s.price), amount: val(s.amount),
      origin: str(s.origin), mfgDate: D.isDate(s.mfgDate) ? s.mfgDate : "", expDate: D.isDate(s.expDate) ? s.expDate : "",
      temp: str(s.temp), storage: str(s.storage) || (meta && meta.storage) || U.guessStorage(s.name), status: statusOf(s.status || "ok")[0], note: str(s.note),
      mark: str(s.mark), pack: s.pack === "ok" || s.pack === "bad" ? s.pack : "", quality: s.quality === "ok" || s.quality === "bad" ? s.quality : "",
      needsDate: !!s.needsDate || need, _auto: !s.needsDate && need, _touched: false
    };
  }
  function hasRows() { return !!(st.form && st.form.items.some(function (r) { return str(r.name).trim(); })); }
  function missingDate(r) { return !!(str(r.name).trim() && r.needsDate && !r.mfgDate && !r.expDate); }
  function dateChip(r) {
    if (!str(r.name).trim()) return "";
    if (r.mfgDate || r.expDate) return chip("chip-ok", "날짜 확인됨");
    if (r.needsDate) return chip("chip-warn", "날짜 확인 필요");
    return "";
  }
  // 지난 기록 알림: "지난 검수 10/13 · 소비기한 10/23"
  function hintText(r) {
    var m = str(r.name).trim() ? S.itemMeta(r.name) : null;
    if (!m || !m.lastDate || !(m.needsDate || m.lastMfg || m.lastExp)) return "";
    // 고르는 날짜보다 앞선 기록만 '지난 검수'로 보여요 (새 검수는 같은 날 앞서 한 검수도 보여요)
    if (st.form.id ? m.lastDate >= st.form.date : m.lastDate > st.form.date) return "";
    var parts = ["지난 검수 " + D.slash(m.lastDate)];
    if (m.lastMfg) parts.push("제조 " + D.slash(m.lastMfg));
    if (m.lastExp) parts.push("소비기한 " + D.slash(m.lastExp));
    return parts.join(" · ");
  }
  function markDirty() {
    st.dirty = true;
    setSaveState("저장하지 않은 내용이 있어요");
  }

  function renderInvoice() {
    var panel = $("#panel-invoice");
    if (!st.form) st.form = newForm();
    if (!U.programs().length) { panel.innerHTML = "<div id='inv-programs'></div>"; noPrograms($("#inv-programs")); return; }
    var vendors = {};   // 업체명 → 설명 (기관 설정 업체 목록을 먼저, 검수한 적 있는 업체를 뒤에)
    U.vendors().forEach(function (v) { vendors[v.name] = v.items || "기관 설정 업체"; });
    S.inspections().forEach(function (x) { var v = str(x.vendor).trim(); if (v && vendors[v] === undefined) vendors[v] = "검수한 적 있는 업체"; });
    panel.innerHTML =
      "<div id='inv-alert' aria-live='polite'></div>" +
      "<section class='card vendor-card' aria-labelledby='inv-vendor-title'>" +
        "<div class='card-head'><div><h2 class='card-title' id='inv-vendor-title'>식자재 업체 · 첨부 안내</h2>" +
        "<p class='help'>업체를 고르면 그 업체 검수서 파일을 어떻게 올리는지 알려 드려요. 업체와 양식은 <a href='" + h(link("settings.html")) + "'>기관 설정 → 입고·검수</a>에서 바꿔요.</p></div></div>" +
        "<div class='vendor-body'><label class='field vendor-pick'>식자재 업체<select class='input' id='inv-vendor-pick'></select></label>" +
        "<div class='vendor-guide' id='inv-guide' aria-live='polite'></div></div>" +
      "</section>" +
      "<div class='inv-top'>" +
        "<section class='card inv-upload' aria-labelledby='inv-upload-title'>" +
          "<div class='card-head'><div><h2 class='card-title' id='inv-upload-title'>거래내역서 올리기</h2>" +
          "<p class='help' id='inv-upload-help'>엑셀(.xlsx·.xls)·CSV·PDF·사진을 올리면 품목·규격·수량 칸을 찾아 아래 표를 채워요.</p></div></div>" +
          "<div id='inv-picker'></div>" +
          "<div class='parse-state' id='inv-parse' aria-live='polite'></div>" +
        "</section>" +
        "<section class='card inv-info' aria-labelledby='inv-info-title'>" +
          "<div class='card-head'><div><h2 class='card-title' id='inv-info-title'>검수 정보</h2><p class='help' id='inv-mode'></p></div></div>" +
          "<div class='form-grid'>" +
            "<label class='field'>검수일<input class='input' type='date' data-form='date'></label>" +
            "<label class='field'>사업<select class='input' data-form='program'>" + U.programs().map(function (p) {
              return "<option value='" + h(p.key) + "'>" + h(p.name) + "</option>";
            }).join("") + "</select></label>" +
            "<label class='field'>업체명<input class='input' data-form='vendor' list='vendor-list' autocomplete='off' placeholder='예) ○○식자재'></label>" +
            "<label class='field'>검수자<input class='input' data-form='inspector' list='staff-list' autocomplete='off' placeholder='예) 김○○'></label>" +
          "</div>" +
          "<datalist id='vendor-list'>" + Object.keys(vendors).map(function (v) { return "<option value='" + h(v) + "'>" + h(vendors[v]) + "</option>"; }).join("") + "</datalist>" +
          "<datalist id='staff-list'>" + U.staff().map(function (p) { return "<option value='" + h(p.name) + "'>" + h(p.role) + "</option>"; }).join("") + "</datalist>" +
          "<p class='form-error' id='inv-error' role='alert'></p>" +
        "</section>" +
      "</div>" +
      "<div id='inv-pending'></div>" +
      "<section class='card table-card insp-card' aria-labelledby='inv-items-title'>" +
        "<div class='card-head'><div><h2 class='card-title' id='inv-items-title'>검수 품목</h2><p class='chip-row' id='inv-counts'></p></div></div>" +
        "<p class='help insp-help'>날짜를 확인할 품목은 노란 줄로 보여요. 제조일자나 소비기한을 적으면 ‘날짜 확인됨’으로 바뀌어요.</p>" +
        "<div class='table-wrap insp-wrap'><table class='data-table insp-table'>" +
          "<colgroup><col class='w-name'><col class='w-spec'><col class='w-qty'><col class='w-check'><col class='w-check'><col class='w-origin'><col class='w-date'><col class='w-date'><col class='w-temp'><col class='w-status'><col class='w-note'><col class='w-del'></colgroup>" +
          "<thead><tr><th scope='col'>품목</th><th scope='col'>규격</th><th scope='col'>수량·단위</th><th scope='col'>포장 상태</th><th scope='col'>품질 상태</th><th scope='col'>원산지</th><th scope='col'>제조일자</th>" +
          "<th scope='col'>소비기한</th><th scope='col'>온도</th><th scope='col'>상태</th><th scope='col'>조치사항·비고</th><th scope='col'><span class='visually-hidden'>줄 지우기</span></th></tr></thead>" +
          "<tbody id='inv-rows'></tbody></table></div>" +
        "<p class='empty' id='inv-empty' hidden>아직 품목이 없어요. 거래내역서를 올리거나 ‘줄 추가’를 눌러 직접 적어 주세요.</p>" +
        "<div class='table-foot'>" +
          "<button type='button' class='btn btn-line' data-act='add-row'>" + icon("plus", 20) + "줄 추가</button>" +
          "<button type='button' class='btn btn-line' data-act='new-insp'>새 검수 시작</button>" +
        "</div>" +
      "</section>" +
      "<section class='card checks-card' aria-labelledby='inv-checks-title'>" +
        "<div class='card-head'><div><h2 class='card-title' id='inv-checks-title'>검수 시설 · 배송 차량</h2>" +
        "<p class='help'>업체 검수서 아래쪽 칸이에요. 인쇄할 때 함께 나와요.</p></div></div>" +
        "<div class='checks-grid'>" +
          gradeField("facility", "검수시설 청소·소독 상태", "파렛트·검수대·검수장·중심온도계") +
          gradeField("vehicle", "배송차량 내부 청소 상태", "") +
          "<div class='field-wrap'><p class='label'>배송차량 온도</p><div class='vehicle-temps'>" +
            "<label class='field'>냉장<span class='unit'><input class='input' data-check='vehicleChilled' inputmode='decimal' autocomplete='off'><span>℃</span></span><span class='vt-chip' data-chip='vehicleChilled'></span></label>" +
            "<label class='field'>냉동<span class='unit'><input class='input' data-check='vehicleFrozen' inputmode='decimal' autocomplete='off'><span>℃</span></span><span class='vt-chip' data-chip='vehicleFrozen'></span></label>" +
          "</div><p class='help' id='vehicle-rule'></p></div>" +
        "</div>" +
      "</section>";
    renderVendor();
    updateInvoice();
  }
  function gradeField(k, label, sub) {
    return "<fieldset class='fs'><legend class='label'>" + h(label) + (sub ? " <span class='help'>(" + h(sub) + ")</span>" : "") + "</legend><div class='check-row'>" +
      GRADE.map(function (g) {
        return "<label class='radio'><input type='radio' name='chk-" + k + "' value='" + g[0] + "' data-check='" + k + "'><span>" + g[1] + "</span></label>";
      }).join("") + "</div></fieldset>";
  }
  // 업체 고르기 · 첨부 안내 · 올리기 상자 (고른 업체의 검수서 양식에 맞춰요)
  function renderVendor() {
    var sel = $("#inv-vendor-pick");
    if (!sel) return;
    var list = U.vendors(), f = st.form, at = -1;
    list.forEach(function (v, i) { if (at < 0 && v.name === str(f.vendor).trim()) at = i; });
    sel.innerHTML = list.map(function (v, i) {
      return "<option value='" + i + "'" + (i === at ? " selected" : "") + ">" + h(v.name) + " · " + h(fmtOf(v.format).name) + "</option>";
    }).join("") + "<option value='other'" + (at < 0 ? " selected" : "") + ">목록에 없는 업체 (자동으로 찾기)</option>";
    var fmt = fmtOf(f.format);
    var steps = (fmt.guide || []).map(function (t) { return "<li>" + h(t) + "</li>"; }).join("");
    var cols = (fmt.columns || []).map(function (c) { return chip("chip-none", c); }).join(" ");
    var marks = fmt.marks ? Object.keys(fmt.marks).map(function (k) { return k + " " + fmt.marks[k]; }).join(" · ") : "";
    $("#inv-guide").innerHTML =
      "<p class='guide-file'>" + icon("file", 20) + "<span>첨부할 파일: <b>" + h(fmt.fileLabel || "거래명세서 파일") + "</b></span></p>" +
      (steps ? "<ol class='guide-steps'>" + steps + "</ol>" : "") +
      (cols ? "<p class='help'>이런 칸이 있는 파일이에요</p><p class='chip-row'>" + cols + "</p>" : "") +
      (marks ? "<p class='help'>특이성 표시: " + h(marks) + "</p>" : "") +
      (list.length ? "" : "<p class='help'>기관 설정에 식자재 업체가 없어요. 올해 계약한 업체를 넣어 주세요.</p>");
    var hasImage = /image/.test(fmt.accept || "");
    $("#inv-upload-help").textContent = fmt.key === "auto" ? "엑셀(.xlsx·.xls)·CSV·PDF·사진을 올리면 품목·규격·수량 칸을 찾아 아래 표를 채워요."
      : (f.vendor || fmt.vendor) + "에서 받은 " + fmt.fileLabel + "을 올리면 그 양식대로 아래 표를 채워요.";
    U.photoPicker($("#inv-picker"), {
      title: fmt.key === "auto" ? "거래내역서를 여기로 끌어다 놓아요" : (f.vendor || fmt.vendor) + " 검수서 파일을 여기로 끌어다 놓아요",
      help: hasImage ? "종이 거래내역서는 ‘카메라로 찍기’로 찍어 올릴 수 있어요." : "받은 파일을 고치지 말고 그대로 올려요.",
      accept: fmt.accept || ".xlsx,.xls,.csv,.pdf,image/*",
      camera: hasImage,
      multiple: false,
      onFiles: onInvoiceFiles
    });
    var vl = vehicleLimits();
    $("#vehicle-rule").textContent = "기준: 냉장차량 " + vl.chilled + "℃ 이하, 냉동차량 " + vl.frozen + "℃ 이하";
  }
  function vehicleLimits() { return fmtOf(st.form.format).vehicle || VEHICLE; }
  // 시설·차량 확인 칸에 값 채우기
  function updateChecks() {
    var ck = st.form.checks || (st.form.checks = blankChecks());
    $$("[data-check]").forEach(function (el) {
      var k = el.getAttribute("data-check");
      if (el.type === "radio") el.checked = ck[k] === el.value;
      else if (el.value !== str(ck[k])) el.value = str(ck[k]);
    });
    refreshVehicleChips();
  }
  function refreshVehicleChips() {
    var ck = st.form.checks || {}, vl = vehicleLimits();
    [["vehicleChilled", vl.chilled], ["vehicleFrozen", vl.frozen]].forEach(function (x) {
      var el = $("[data-chip='" + x[0] + "']"), m = /-?\d+(\.\d+)?/.exec(str(ck[x[0]]));
      if (!el) return;
      el.innerHTML = !m ? "" : Number(m[0]) > x[1] ? chip("chip-warn", "기준 " + x[1] + "℃ 넘음") : chip("chip-ok", "기준 " + x[1] + "℃ 이하");
    });
  }
  // 값만 다시 채워요 (탭 뼈대는 그대로)
  function updateInvoice() {
    if (!$("#inv-rows")) return;
    var f = st.form;
    $$("[data-form]").forEach(function (el) {
      var k = el.getAttribute("data-form");
      if (el.value !== str(f[k])) el.value = str(f[k]);
    });
    var prog = U.program(f.program);
    if (!prog) { f.program = firstProgram(); $("[data-form=program]").value = f.program; }
    var mode = f.id ? "저장한 검수를 고치는 중이에요 (" + D.mdw(f.date) + ")." : "새 검수예요.";
    $("#inv-mode").textContent = mode + (f.fileName ? " 파일: " + f.fileName : "");
    $("#inv-error").textContent = "";
    renderParse();
    renderPending();
    renderRows();
    updateChecks();
  }
  function renderRows(focusSel) {
    var body = $("#inv-rows");
    if (!body) return;
    body.innerHTML = st.form.items.map(rowHtml).join("");
    $("#inv-empty").hidden = st.form.items.length > 0;
    refreshCounts();
    refreshAlert(true);
    if (focusSel) { var el = $(focusSel); if (el) el.focus(); }
  }
  function rowHtml(r, i) {
    var no = i + 1, hint = hintText(r), s = statusOf(r.status);
    var inp = function (f, label, extra) {
      return "<input class='input' data-f='" + f + "' value='" + h(r[f]) + "' aria-label='" + h(no + "번 " + label) + "' autocomplete='off'" + (extra || "") + ">";
    };
    return "<tr data-i='" + i + "'" + (missingDate(r) ? " class='is-warn'" : "") + ">" +
      "<td class='c-name' data-label='품목'>" + (r.mark ? "<span class='mark-chip'>" + markChip(r.mark) + "</span>" : "") + inp("name", "품목 이름", " placeholder='품목 이름'") +
        "<div class='date-flag'><span class='date-chip'>" + dateChip(r) + "</span>" +
        "<label class='check'><input type='checkbox' data-f='needsDate'" + (r.needsDate ? " checked" : "") + "><span class='visually-hidden'>" + no + "번 </span>날짜 필요</label></div>" +
        "<p class='help date-hint'" + (hint ? "" : " hidden") + ">" + h(hint) + "</p></td>" +
      "<td data-label='규격'>" + inp("spec", "규격") + "</td>" +
      "<td data-label='수량·단위'><div class='qty-unit'>" + inp("qty", "수량", " inputmode='decimal'") + inp("unit", "단위", " placeholder='단위'") + "</div></td>" +
      okBadCell("pack", "포장 상태", r.pack, no) + okBadCell("quality", "품질 상태", r.quality, no) +
      "<td data-label='원산지'>" + inp("origin", "원산지") + "</td>" +
      "<td data-label='제조일자'><input class='input' type='date' data-f='mfgDate' value='" + h(r.mfgDate) + "' aria-label='" + no + "번 제조일자'></td>" +
      "<td data-label='소비기한'><input class='input' type='date' data-f='expDate' value='" + h(r.expDate) + "' aria-label='" + no + "번 소비기한'></td>" +
      "<td data-label='온도'><div class='temp-cell'>" + inp("temp", "온도", " placeholder='4℃'") +
        "<select class='input' data-f='storage' aria-label='" + no + "번 보관 방법'>" + STORAGE.map(function (o) {
          return "<option value='" + o[0] + "'" + (o[0] === (r.storage || "") ? " selected" : "") + ">" + o[1] + "</option>";
        }).join("") + "</select><span class='temp-chip'>" + tempChip(r) + "</span></div></td>" +
      "<td class='c-status' data-label='상태'><select class='input status-select is-" + s[0] + "' data-f='status' aria-label='" + no + "번 상태'>" +
        STATUS.map(function (o) { return "<option value='" + o[0] + "'" + (o[0] === s[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></td>" +
      "<td class='c-note' data-label='조치사항·비고'>" + inp("note", "조치사항·비고") + "</td>" +
      "<td class='c-del'><button type='button' class='icon-btn' data-act='del-row' aria-label='" + no + "번 줄 지우기'>" + icon("trash", 20) + "</button></td>" +
      "</tr>";
  }
  // 포장·품질 상태 칸 (업체 검수서의 '포장상태'·'품질상태')
  function okBadCell(f, label, v, no) {
    return "<td data-label='" + label + "'><select class='input status-select is-" + (v || "none") + "' data-f='" + f + "' aria-label='" + no + "번 " + label + "'>" +
      OKBAD.map(function (o) { return "<option value='" + o[0] + "'" + (o[0] === (v || "") ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></td>";
  }
  // 배송 온도 칩: 냉장·냉동을 고르고 온도를 적으면 기관 설정 기준과 견줘요
  function tempChip(r) {
    var c = U.tempCheck(r.storage, r.temp);
    return c.level === "warn" ? chip("chip-warn", c.text) : c.level === "ok" ? chip("chip-ok", c.text) : "";
  }
  function refreshRow(tr, r) {
    tr.classList.toggle("is-warn", missingDate(r));
    tr.querySelector(".temp-chip").innerHTML = tempChip(r);
    tr.querySelector(".date-chip").innerHTML = dateChip(r);
    var hint = hintText(r), p = tr.querySelector(".date-hint");
    p.textContent = hint; p.hidden = !hint;
    var cb = tr.querySelector("[data-f=needsDate]");
    if (cb.checked !== !!r.needsDate) cb.checked = !!r.needsDate;
  }
  function refreshCounts() {
    var box = $("#inv-counts");
    if (!box) return;
    var rows = st.form.items.filter(function (r) { return str(r.name).trim(); }), n = { ok: 0, warn: 0, bad: 0 };
    rows.forEach(function (r) { n[statusOf(r.status)[0]]++; });
    box.innerHTML = "<span class='label'>품목 " + rows.length + "개</span>" +
      (n.ok ? chip("chip-ok", "적합 " + n.ok + "개") : "") + (n.warn ? chip("chip-warn", "확인 필요 " + n.warn + "개") : "") + (n.bad ? chip("chip-danger", "부적합 " + n.bad + "개") : "");
  }
  // 노란 카드: 날짜를 확인할 품목 (누락 알림)
  function refreshAlert(force) {
    var box = $("#inv-alert");
    if (!box) return;
    var miss = st.form.items.filter(missingDate);
    var sig = miss.map(function (r) { return str(r.name).trim(); }).join("\n");
    if (!force && sig === st.alertSig) return;
    st.alertSig = sig;
    if (!miss.length) { box.innerHTML = ""; return; }
    var names = miss.slice(0, 6).map(function (r) { return str(r.name).trim(); }).join(", ") + (miss.length > 6 ? " 외 " + (miss.length - 6) + "개" : "");
    box.innerHTML = "<div class='card-yellow date-alert'><div class='date-alert-text'>" +
      "<p class='label'>" + icon("alert", 18) + "날짜 확인</p>" +
      "<h2 class='display-m'>날짜를 확인할 품목이 " + miss.length + "개 있어요</h2>" +
      "<p class='date-alert-names'>" + h(names) + "</p>" +
      "<p class='date-alert-help'>지난 검수에서 제조일자·소비기한을 적었던 품목이에요. 노란 줄에 날짜를 적어 주세요.</p></div>" +
      "<button type='button' class='btn btn-dark' data-act='goto-date'>날짜 적으러 가기</button></div>";
  }

  function renderParse() {
    var box = $("#inv-parse"), p = st.parse;
    if (!box) return;
    if (p.state === "idle") { box.innerHTML = ""; return; }
    var name = "‘" + h(p.fileName) + "’";
    if (p.state === "busy") { box.innerHTML = "<p class='parse-line'>" + chip("chip-none", "읽는 중") + "<span>" + name + "을 읽고 있어요…</span></p>"; return; }
    if (p.state === "error") {
      box.innerHTML = "<p class='parse-line'>" + chip("chip-danger", "읽기 실패") + "<span>" + h(p.message) + "</span></p>" +
        "<p class='help'>표는 ‘줄 추가’로 직접 적을 수 있어요.</p>";
      return;
    }
    var r = p.result, n = r.items.length, used = r.format && r.format !== "auto" ? fmtOf(r.format) : null, html = "<p class='parse-line'>" +
      (n ? chip("chip-ok", "읽기 완료") + "<span>" + name + "에서 품목 " + n + "개를 읽었어요." + (used ? " (" + h(used.name) + " 양식)" : "") + "</span>"
        : chip("chip-warn", "확인 필요") + "<span>" + name + "에서 아직 품목을 찾지 못했어요.</span>") + "</p>";
    if (r.warnings && r.warnings.length) {
      html += "<ul class='warn-list'>" + r.warnings.map(function (w) { return "<li>" + chip("chip-warn", "안내") + "<span>" + h(w) + "</span></li>"; }).join("") + "</ul>";
    }
    if (r.needsOcr) {
      var o = st.ocr, busy = o.state === "busy";
      html += "<div class='ocr-box'>" +
        "<p class='help'>사진 글자 읽기는 시험 기능이에요. 인터넷이 있어야 해요. 처음 한 번 글자 사전을 내려받아서 시간이 걸려요. 읽은 결과는 꼭 확인해 주세요.</p>" +
        "<button type='button' class='btn btn-dark' data-act='ocr'" + (busy ? " disabled" : "") + ">" + icon("search", 20) + "사진 글자 읽기 (시험 기능)</button>" +
        "<p class='parse-line' role='status'>" + (o.state === "busy" ? chip("chip-none", "읽는 중") + "<span>" + h(o.msg) + " " + o.pct + "%</span>" :
          o.state === "error" ? chip("chip-danger", "읽기 실패") + "<span>" + h(o.msg) + "</span>" :
          o.state === "done" ? chip("chip-ok", "읽기 완료") + "<span>" + h(o.msg) + "</span>" : "") + "</p></div>";
    }
    box.innerHTML = html;
  }
  function renderPending() {
    var box = $("#inv-pending");
    if (!box) return;
    var r = st.pending;
    if (!r) { box.innerHTML = ""; return; }
    var now = st.form.items.filter(function (x) { return str(x.name).trim(); }).length;
    box.innerHTML = "<div class='card pending-card' role='group' aria-labelledby='pending-title'><div>" +
      "<p class='card-title' id='pending-title'>새 거래내역서에서 품목 " + r.items.length + "개를 읽었어요</p>" +
      "<p class='help'>지금 표에 품목 " + now + "개가 있어요. " + (st.form.id ? "표를 바꾸면 새 검수로 저장돼요. " : "") + "어떻게 할까요?</p></div>" +
      "<div class='row'><button type='button' class='btn btn-dark' data-act='pending-replace'>표 바꾸기</button>" +
      "<button type='button' class='btn btn-line' data-act='pending-append'>표 아래에 더하기</button>" +
      "<button type='button' class='btn btn-line' data-act='pending-cancel'>그만두기</button></div></div>";
  }

  function onInvoiceFiles(files) {
    var f = files[0];
    if (!f) return;
    if (files.length > 1) U.toast("한 번에 파일 하나씩 읽어요. 첫 파일만 읽었어요.");
    st.parse = { state: "busy", fileName: f.name, file: f };
    st.ocr = { state: "idle", pct: 0, msg: "" };
    renderParse();
    P.parse(f, { date: st.form.date, exclude: exclude(), format: st.form.format }).then(function (r) {
      st.parse = { state: "done", fileName: f.name, file: f, result: r };
      renderParse();
      takeResult(r);
    }, function (e) {
      st.parse = { state: "error", fileName: f.name, file: f, message: e && e.message || "파일을 읽지 못했어요." };
      renderParse();
      U.toast("거래내역서를 읽지 못했어요");
    });
  }
  function takeResult(r) {
    if (!r.items.length) {
      // 품목은 못 찾았어도 업체·날짜·파일 이름은 빈 표에 넣어 둬요
      if (!hasRows()) {
        if (r.vendor && !st.form.vendor) st.form.vendor = r.vendor;
        if (D.isDate(r.date) && !st.form.id) st.form.date = r.date;
        st.form.fileName = r.fileName || st.form.fileName;
        updateFormFields();
      }
      return;
    }
    if (hasRows() && (st.dirty || st.form.id)) {
      st.pending = r;
      renderPending();
      var b = $("[data-act=pending-replace]");
      if (b) b.focus();
      return;
    }
    applyResult(r, "replace");
  }
  function applyResult(r, mode) {
    var rows = r.items.map(newRow), f = st.form;
    if (mode === "append") {
      f.items = f.items.filter(function (x) { return str(x.name).trim(); }).concat(rows);
      if (!str(f.vendor).trim()) f.vendor = r.vendor || "";
      if (!f.fileName) f.fileName = r.fileName || "";
      if (r.site && !f.site) f.site = r.site;
    } else {
      st.form = newForm();
      st.form.program = f.program;
      st.form.inspector = f.inspector;
      st.form.checks = f.checks || blankChecks();
      st.form.date = D.isDate(r.date) ? r.date : f.date;
      // 고른 업체와 같은 양식으로 읽었으면 기관이 적은 업체 이름을 그대로 써요 (예: 아워홈 ○○지점)
      st.form.vendor = r.format && r.format !== "auto" && r.format === f.format && str(f.vendor).trim() ? f.vendor : (r.vendor || f.vendor || "");
      st.form.format = r.format || f.format || "auto";
      st.form.site = r.site || "";
      st.form.fileName = r.fileName || "";
      st.form.items = rows;
      U.setQuery({ id: "" });
    }
    st.pending = null;
    markDirty();
    updateInvoice();
    var miss = st.form.items.filter(missingDate).length;
    U.toast("품목 " + rows.length + "개를 표에 넣었어요" + (miss ? " · 날짜 확인 " + miss + "개" : ""));
  }
  function updateFormFields() {
    $$("[data-form]").forEach(function (el) { var k = el.getAttribute("data-form"); if (el.value !== str(st.form[k])) el.value = str(st.form[k]); });
    var f = st.form;
    $("#inv-mode").textContent = (f.id ? "저장한 검수를 고치는 중이에요 (" + D.mdw(f.date) + ")." : "새 검수예요.") + (f.fileName ? " 파일: " + f.fileName : "");
  }
  function runOcr() {
    var p = st.parse;
    if (!p.file || st.ocr.state === "busy") return;
    st.ocr = { state: "busy", pct: 0, msg: "도구 불러오는 중" };
    renderParse();
    var last = 0;
    P.ocr(p.file, { date: st.form.date, exclude: exclude() }, function (pct, msg) {
      st.ocr.pct = pct; st.ocr.msg = msg;
      var now = Date.now();
      if (now - last > 250) { last = now; renderParse(); }
    }).then(function (r) {
      st.ocr = { state: "done", pct: 100, msg: r.items.length ? "품목 " + r.items.length + "개를 읽었어요. 꼭 확인해 주세요." : "품목을 찾지 못했어요. ‘줄 추가’로 직접 적어 주세요." };
      // 위 줄도 읽은 결과로 바꾸고, 사진 글자 읽기 상자는 남겨 둬요 (다시 읽을 수 있게)
      p.result = Object.assign({}, r, { needsOcr: true });
      renderParse();
      takeResult(r);
    }, function (e) {
      st.ocr = { state: "error", pct: 0, msg: (e && e.message) || "사진 글자를 읽지 못했어요. ‘줄 추가’로 직접 적어 주세요." };
      renderParse();
      U.toast("사진 글자를 읽지 못했어요");
    });
  }

  function cleanRow(r) {
    var num = function (v) { var n = P.toNum(v); return isNaN(n) ? str(v).trim() : n; };
    return {
      name: str(r.name).trim(), spec: str(r.spec).trim(), qty: num(r.qty), unit: str(r.unit).trim(),
      price: num(r.price), amount: num(r.amount), origin: str(r.origin).trim(),
      mfgDate: r.mfgDate || "", expDate: r.expDate || "", temp: str(r.temp).trim(), storage: str(r.storage),
      status: statusOf(r.status)[0], note: str(r.note).trim(), needsDate: !!r.needsDate,
      mark: str(r.mark), pack: r.pack || "", quality: r.quality || ""
    };
  }
  function showFormError(msg, sel) {
    var e = $("#inv-error");
    if (e) e.textContent = msg;
    U.toast(msg);
    var el = sel && $(sel);
    if (el) el.focus();
  }
  function saveInspection(btn) {
    var f = st.form;
    if (!f || !$("#inv-rows")) return;
    var items = f.items.filter(function (r) { return str(r.name).trim(); });
    if (!D.isDate(f.date)) return showFormError("검수일을 골라 주세요.", "[data-form=date]");
    if (!U.program(f.program)) return showFormError("사업을 골라 주세요.", "[data-form=program]");
    if (!str(f.vendor).trim()) return showFormError("업체명을 적어 주세요.", "[data-form=vendor]");
    if (!items.length) return showFormError("품목을 하나 이상 적어 주세요.", f.items.length ? "#inv-rows [data-f=name]" : "[data-act=add-row]");
    var rec = { date: f.date, program: f.program, vendor: str(f.vendor).trim(), inspector: str(f.inspector).trim(), fileName: f.fileName || "", items: items.map(cleanRow),
      format: f.format || "auto", site: str(f.site).trim(), checks: f.checks || blankChecks() };
    if (f.id) rec.id = f.id;
    // '날짜 필요'를 일부러 끈 품목은 다음 검수부터 강조하지 않아요
    var unflag = items.filter(function (r) { return r._touched && !r.needsDate && !r.mfgDate && !r.expDate; }).map(function (r) { return str(r.name).trim(); });
    if (btn) btn.disabled = true;
    S.putInspection(rec).then(function (saved) {
      return Promise.all(unflag.map(function (n) { return S.setItemMeta(n, { needsDate: false }); })).then(function () { return saved; });
    }).then(function (saved) {
      f.id = saved.id;
      f.savedAt = saved.savedAt;
      f.items = items;
      st.dirty = false;
      U.setQuery({ id: saved.id });
      updateInvoice();
      renderHero();
      var miss = items.filter(missingDate).length;
      U.toast("검수를 저장했어요 · 품목 " + items.length + "개" + (miss ? " · 날짜 확인 " + miss + "개 남았어요" : ""));
    }).catch(function (e) {
      showFormError((e && e.message) || "저장하지 못했어요.");
    }).then(function () { var b = $("[data-act=save-insp]"); if (b) b.disabled = false; });
  }
  function startNew() {
    st.form = newForm();
    st.dirty = false;
    st.parse = { state: "idle" };
    st.ocr = { state: "idle", pct: 0, msg: "" };
    st.pending = null;
    if (st.tab === "invoice") { U.setQuery({ id: "" }); updateInvoice(); renderHero(); }
    else showTab("invoice");
    U.toast("새 검수를 시작해요");
  }
  function loadInspection(id, quiet) {
    var x = S.getInspection(id);
    if (!x || !U.program(x.program)) { if (!quiet) U.toast("검수 기록을 찾지 못했어요"); return false; }
    st.form = { id: x.id, date: x.date, program: x.program, vendor: str(x.vendor), inspector: str(x.inspector), fileName: str(x.fileName), items: (x.items || []).map(newRow), savedAt: x.savedAt || "",
      format: x.format || (global.VendorFormats ? VendorFormats.guess(x.vendor) : "auto"), site: str(x.site), checks: x.checks || blankChecks() };
    st.dirty = false;
    st.parse = { state: "idle" };
    st.pending = null;
    return true;
  }

  function onInvoiceInput(e) {
    var el = e.target, k = el.getAttribute("data-form");
    if (el.id === "inv-vendor-pick") {
      if (e.type !== "change") return;
      var v = U.vendors()[Number(el.value)];
      if (v) { st.form.vendor = v.name; st.form.format = v.format; }
      else { st.form.format = "auto"; if (U.vendors().some(function (x) { return x.name === str(st.form.vendor).trim(); })) st.form.vendor = ""; }
      markDirty(); updateFormFields(); renderVendor();
      U.toast((v ? v.name + " · " : "") + fmtOf(st.form.format).name + " 양식으로 읽어요");
      return;
    }
    var ck = el.getAttribute("data-check");
    if (ck) {
      if (el.type === "radio" && !el.checked) return;
      st.form.checks = st.form.checks || blankChecks();
      st.form.checks[ck] = el.type !== "radio" && e.type === "change" && /^-?\d+(\.\d+)?$/.test(el.value.trim()) ? el.value.trim() + "℃" : el.value;
      if (el.type !== "radio" && el.value !== st.form.checks[ck]) el.value = st.form.checks[ck];
      markDirty(); refreshVehicleChips();
      return;
    }
    if (k) {
      st.form[k] = el.value;
      markDirty();
      if (k === "date") renderRows();
      // 기관 설정에 있는 업체 이름을 적으면 그 업체 양식으로 바꿔요
      if (k === "vendor") {
        var hit = U.vendors().filter(function (x) { return x.name === el.value.trim(); })[0];
        if (hit && hit.format !== st.form.format) { st.form.format = hit.format; renderVendor(); }
        else if (hit) { var pick = $("#inv-vendor-pick"); if (pick) pick.value = String(U.vendors().indexOf(hit)); }
      }
      return;
    }
    var f = el.getAttribute("data-f"), tr = el.closest("tr[data-i]");
    if (!f || !tr) return;
    var r = st.form.items[Number(tr.getAttribute("data-i"))];
    if (!r) return;
    if (f === "needsDate") { r.needsDate = el.checked; r._touched = true; r._auto = false; }
    else r[f] = el.value;
    if (f === "name" && !r._touched) { var need = metaNeeds(r.name); r.needsDate = need; r._auto = need; }
    // 품목 이름을 적으면 지난 검수에서 쓴 보관 방법을, 처음 보는 생선·육류면 '냉장(생선·육류)'를 먼저 골라 둬요
    if (f === "name" && !r.storage) {
      var mt = str(r.name).trim() ? S.itemMeta(r.name) : null;
      r.storage = (mt && mt.storage) || U.guessStorage(r.name);
      if (r.storage) { tr.querySelector("[data-f=storage]").value = r.storage; checkTemp(tr, r, "storage"); }
    }
    if (f === "status") el.className = "input status-select is-" + statusOf(el.value)[0];
    if (f === "pack" || f === "quality") {
      el.className = "input status-select is-" + (el.value || "none");
      // 포장이나 품질이 부적합이면 그 품목은 부적합이에요
      if (el.value === "bad" && r.status !== "bad" && e.type === "change") {
        r.status = "bad";
        var ss = tr.querySelector("[data-f=status]"); ss.value = "bad"; ss.className = "input status-select is-bad";
        refreshCounts();
        U.toast((str(r.name).trim() || "이 품목") + " " + (f === "pack" ? "포장" : "품질") + "이 부적합이라 상태를 ‘부적합’으로 바꿨어요");
      }
    }
    if (f === "temp" && e.type === "change" && /^-?\d+(\.\d+)?$/.test(el.value.trim())) { r.temp = el.value.trim() + "℃"; el.value = r.temp; }
    if ((f === "temp" || f === "storage") && e.type === "change") checkTemp(tr, r, f);
    markDirty();
    refreshRow(tr, r);
    if (f === "name" || f === "status") refreshCounts();
    refreshAlert();
  }

  // 온도를 적었는데 보관 방법이 비어 있으면 짐작해서 골라요 (0℃ 미만 냉동, 생선·육류 이름이면 냉장(생선·육류), 10℃ 이하 냉장).
  // 기준을 넘으면 '적합'을 '확인 필요'로 바꿔요.
  function checkTemp(tr, r, f) {
    var m = /-?\d+(\.\d+)?/.exec(str(r.temp));
    if (f === "temp" && m && !r.storage) {
      var t = Number(m[0]);
      r.storage = t < 0 ? "frozen" : U.guessStorage(r.name) || (t <= 10 ? "chilled" : "");
      tr.querySelector("[data-f=storage]").value = r.storage;
    }
    if (U.tempCheck(r.storage, r.temp).level === "warn" && r.status === "ok") {
      r.status = "warn";
      var sel = tr.querySelector("[data-f=status]");
      sel.value = "warn"; sel.className = "input status-select is-warn";
      refreshCounts();
      U.toast((str(r.name).trim() || "이 품목") + " 온도가 기준보다 높아서 ‘확인 필요’로 바꿨어요");
    }
  }

  /* ═════════ 3. 검수 기록 ═════════ */
  function monthLabel(m) { return m.slice(0, 4) + "년 " + Number(m.slice(5, 7)) + "월"; }
  function stats(x) {
    var items = (x.items || []).filter(function (it) { return it && str(it.name).trim(); });
    return {
      items: items,
      warn: items.filter(function (it) { return statusOf(it.status)[0] === "warn"; }).length,
      bad: items.filter(function (it) { return isBad(it.status); }).length,
      miss: items.filter(function (it) { return it.needsDate && !it.mfgDate && !it.expDate; }).length
    };
  }
  function renderHistory() {
    var panel = $("#panel-history"), progs = U.programs(), on = {};
    if (!progs.length) { panel.innerHTML = "<div id='hist-programs'></div>"; noPrograms($("#hist-programs")); return; }
    progs.forEach(function (p) { on[p.key] = p; });
    if (st.hist.program && !on[st.hist.program]) st.hist.program = "";
    var all = S.inspections().filter(function (x) { return on[x.program] && (!st.hist.program || x.program === st.hist.program); });
    var list = all.filter(function (x) { return str(x.date).slice(0, 7) === st.hist.month; });
    var itemN = list.reduce(function (s, x) { return s + stats(x).items.length; }, 0);
    var groups = [], byDate = {};
    list.forEach(function (x) {
      if (!byDate[x.date]) { byDate[x.date] = []; groups.push(x.date); }
      byDate[x.date].push(x);
    });
    var html = "<div class='hist-bar'>" +
      "<div class='date-nav'>" +
        "<button type='button' class='icon-btn' data-act='month' data-step='-1' aria-label='이전 달 보기'>" + icon("left") + "</button>" +
        "<h2 class='title date-nav-label' id='hist-month'>" + h(monthLabel(st.hist.month)) + "</h2>" +
        "<button type='button' class='icon-btn' data-act='month' data-step='1' aria-label='다음 달 보기'>" + icon("right") + "</button>" +
      "</div>" +
      "<label class='field hist-filter'>사업<select class='input' id='hist-program'><option value=''>모든 사업</option>" +
        progs.map(function (p) { return "<option value='" + h(p.key) + "'" + (p.key === st.hist.program ? " selected" : "") + ">" + h(p.name) + "</option>"; }).join("") +
      "</select></label></div>" +
      "<p class='help hist-sum'>" + h(monthLabel(st.hist.month)) + " 검수 " + list.length + "건 · 품목 " + itemN + "개</p>";
    if (!list.length) {
      var latest = all[0];
      html += "<div class='card empty-card'><p class='card-title'>이 달 검수 기록이 없어요</p>" +
        "<p class='help'>거래내역서를 올려 검수하면 여기에 날짜별로 모여요.</p>" +
        (latest ? "<button type='button' class='btn btn-line' data-act='goto-month' data-month='" + h(latest.date.slice(0, 7)) + "'>최근 기록이 있는 " + h(monthLabel(latest.date.slice(0, 7))) + "로 가기</button>" : "") +
        "</div>";
    } else {
      html += "<div class='hist-list'>" + groups.map(function (d) {
        return "<section class='card hist-day' aria-labelledby='hd-" + d + "'>" +
          "<div class='card-head'><h3 class='card-title' id='hd-" + d + "'>" + h(D.mdw(d)) + (d === TODAY ? " · 오늘" : "") + "</h3>" +
          "<a class='btn btn-line' href='" + h(link("print.html?doc=inspection-sheet&date=" + d)) + "'>" + icon("print", 20) + "검수 기록표 인쇄</a></div>" +
          "<ul class='hist-items'>" + byDate[d].map(histItem).join("") + "</ul></section>";
      }).join("") + "</div>";
    }
    panel.innerHTML = html;
  }
  function histItem(x) {
    var s = stats(x), chips = "";
    if (s.bad) chips += chip("chip-danger", "부적합 " + s.bad + "개");
    if (s.warn) chips += chip("chip-warn", "확인 필요 " + s.warn + "개");
    if (s.miss) chips += chip("chip-warn", "날짜 빠짐 " + s.miss + "개");
    if (!chips) chips = chip("chip-ok", "모두 적합");
    if (st.form && st.form.id === x.id) chips += chip("chip-none", "지금 여는 중");
    var vendor = str(x.vendor).trim() || "업체 미기재";
    var meta = [U.programName(x.program), "품목 " + s.items.length + "개"];
    if (x.inspector) meta.push("검수자 " + x.inspector);
    if (x.fileName) meta.push(x.fileName);
    return "<li class='hist-item'><div class='hist-main'>" +
      "<p class='card-title hist-vendor'>" + h(vendor) + "</p>" +
      "<p class='help'>" + h(meta.join(" · ")) + "</p>" +
      "<p class='chip-row'>" + chips + "</p></div>" +
      "<div class='hist-actions'><button type='button' class='btn btn-line' data-act='open-insp' data-id='" + h(x.id) + "'>" + icon("edit", 20) + "열어서 고치기</button>" +
      "<button type='button' class='icon-btn' data-act='del-insp' data-id='" + h(x.id) + "' aria-label='" + h(D.md(x.date) + " " + vendor + " 검수 지우기") + "'>" + icon("trash", 20) + "</button></div></li>";
  }

  /* ═════════ 누르기·입력 (data-act 로 모아 받아요) ═════════ */
  function onClick(e) {
    var tab = e.target.closest("[data-tab]");
    if (tab) { showTab(tab.getAttribute("data-tab")); return; }
    var b = e.target.closest("[data-act]");
    if (!b || b.disabled) return;
    var act = b.getAttribute("data-act"), id = b.getAttribute("data-id");
    switch (act) {
      case "day": setPhotoDate(D.addDays(st.date, Number(b.getAttribute("data-step")))); break;
      case "today": setPhotoDate(TODAY); break;
      case "pick-date": setPhotoDate(b.getAttribute("data-date")); break;
      case "del-photo":
        if (!U.armed("del-photo-" + id, "한 번 더 누르면 사진을 지워요")) return;
        S.removePhoto(id).then(function () {
          U.toast("사진을 지웠어요");
          renderPhotoStatus(); renderPhotoList();
          var next = $("#photo-list input[data-note]") || $("#photo-date");
          if (next) next.focus();
        }).catch(function (err) { U.toast(err && err.message || "사진을 지우지 못했어요"); });
        break;
      case "save-insp": saveInspection(b); break;
      case "new-insp":
        if (st.dirty && hasRows() && !U.armed("new-insp", "한 번 더 누르면 지금 쓰던 검수를 비우고 새로 시작해요")) return;
        startNew();
        break;
      case "add-row":
        st.form.items.push(newRow());
        markDirty();
        renderRows("#inv-rows tr:last-child [data-f=name]");
        break;
      case "del-row": {
        var tr = b.closest("tr[data-i]"), i = Number(tr.getAttribute("data-i")), r = st.form.items[i];
        if (r && str(r.name).trim() && !U.armed("del-row-" + i + "-" + r.name, "한 번 더 누르면 ‘" + str(r.name).trim() + "’ 줄을 지워요")) return;
        st.form.items.splice(i, 1);
        markDirty();
        var n = st.form.items.length;
        renderRows(n ? "#inv-rows tr:nth-child(" + Math.min(i + 1, n) + ") [data-f=name]" : "[data-act=add-row]");
        break;
      }
      case "goto-date": {
        var row = $("#inv-rows tr.is-warn");
        if (row) { row.scrollIntoView({ block: "center" }); var d = row.querySelector("[data-f=mfgDate]"); if (d) d.focus(); }
        break;
      }
      case "pending-replace": if (st.pending) applyResult(st.pending, "replace"); break;
      case "pending-append": if (st.pending) applyResult(st.pending, "append"); break;
      case "pending-cancel": st.pending = null; renderPending(); U.toast("지금 표를 그대로 둬요"); break;
      case "ocr": runOcr(); break;
      case "month": {
        var m = D.addMonths(st.hist.month + "-01", Number(b.getAttribute("data-step")));
        st.hist.month = m.slice(0, 7);
        renderHistory();
        var nb = $("[data-act=month][data-step='" + b.getAttribute("data-step") + "']");
        if (nb) nb.focus();
        break;
      }
      case "goto-month": st.hist.month = b.getAttribute("data-month"); renderHistory(); break;
      case "open-insp":
        if (st.dirty && hasRows() && (!st.form || st.form.id !== id) && !U.armed("open-" + id, "한 번 더 누르면 지금 쓰던 검수를 닫고 이 기록을 열어요")) return;
        if (loadInspection(id)) showTab("invoice", true);
        break;
      case "del-insp":
        if (!U.armed("del-insp-" + id, "한 번 더 누르면 검수 기록을 지워요")) return;
        S.removeInspection(id).then(function () {
          if (st.form && st.form.id === id) { st.form.id = null; st.form.savedAt = ""; if (hasRows()) st.dirty = true; }
          U.toast("검수 기록을 지웠어요");
          renderHistory();
          var nx = $("#panel-history [data-act=open-insp]") || $("#hist-program");
          if (nx) nx.focus();
        }).catch(function (err) { U.toast(err && err.message || "지우지 못했어요"); });
        break;
    }
  }
  function onTabKey(e) {
    var tabs = $$("#recv-tabs [role=tab]"), i = tabs.indexOf(e.target);
    if (i < 0) return;
    var j = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : null;
    if (j === null) return;
    e.preventDefault();
    showTab(tabs[(j + tabs.length) % tabs.length].getAttribute("data-tab"), true);
  }

  function bind() {
    document.addEventListener("click", onClick);
    $("#recv-tabs").addEventListener("keydown", onTabKey);
    var photos = $("#panel-photos");
    photos.addEventListener("change", function (e) {
      if (e.target.id === "photo-date") { if (D.isDate(e.target.value)) setPhotoDate(e.target.value); return; }
      var id = e.target.getAttribute("data-note");
      if (id) saveNote(id, e.target.value);
    });
    photos.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && e.target.getAttribute("data-note")) { e.preventDefault(); e.target.blur(); }
    });
    var inv = $("#panel-invoice");
    inv.addEventListener("input", onInvoiceInput);
    inv.addEventListener("change", function (e) {
      var t = e.target;
      // 체크·고르기·날짜·온도는 change 에서 받아요 (글자 칸은 input 에서 이미 받았어요)
      if (t.type === "checkbox" || t.type === "radio" || t.tagName === "SELECT" || t.type === "date" || t.getAttribute("data-f") === "temp" || t.hasAttribute("data-check")) onInvoiceInput(e);
    });
    $("#panel-history").addEventListener("change", function (e) {
      if (e.target.id === "hist-program") { st.hist.program = e.target.value; renderHistory(); var s = $("#hist-program"); if (s) s.focus(); }
    });
    global.addEventListener("beforeunload", function (e) {
      if (st.dirty && hasRows()) { e.preventDefault(); e.returnValue = ""; }
    });
    // 다른 탭(예: 조리실 휴대폰)에서 올린 사진·검수가 바로 보이게 해요
    S.on(function (domain, source) {
      if (source !== "remote") return;
      if (domain === "photos" && st.tab === "photos") { renderPhotoStatus(); renderPhotoList(); }
      if ((domain === "inspections" || domain === "items") && st.tab === "history") renderHistory();
    });
  }

  /* ───────── 시작 ───────── */
  U.boot("receiving", function () {
    $("#hero-org").textContent = U.orgName();
    var q = U.query("tab");
    st.tab = TABS.some(function (t) { return t[0] === q; }) ? q : "photos";
    st.program = U.pickProgram();
    st.form = newForm();
    var id = U.query("id");
    if (id && st.tab === "invoice") loadInspection(id, false);
    bind();
    showTab(st.tab);
  });
})(window);
