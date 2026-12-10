/* 식사제공/운영일지 — 예시 데이터
 * 공용 DB가 생기면 이 파일만 실제 DB를 읽는 코드로 바꾸면 됩니다.
 * 아래 J.data 함수 이름과 돌려주는 모양을 그대로 지켜 주세요.
 * 이름은 모두 가린 이름(이○○)만 씁니다. 실제 이용자 정보가 아닙니다.
 */
(function (J) {
  const U = J.util;

  // 예시 휴일 (실제 달력과 다를 수 있어요)
  const HOLIDAYS = new Set([
    '2026-01-01', '2026-02-16', '2026-02-17', '2026-02-18', '2026-03-02', '2026-05-05', '2026-05-25',
    '2026-06-03', '2026-08-17', '2026-09-24', '2026-09-25', '2026-09-26', '2026-10-05', '2026-10-09', '2026-12-25'
  ]);

  // 사업별 운영 요일 (기관 설정에서 가져올 값)
  const SCHEDULE = {
    dining: (d) => { const w = U.weekday(d); return w >= 1 && w <= 5 && !HOLIDAYS.has(d); },
    sidedish: (d) => { const w = U.weekday(d); return w === 3 && !HOLIDAYS.has(d); },   // 예시 기관: 수요일
    lunchbox: () => true
  };

  // 대체식 인원을 넣는 날: 'prev_day' = 나눠 준 날(전 운영일) / 'meal_day' = 먹는 날
  const SUBSTITUTE_COUNT_ON = 'prev_day';

  const RICE = ['잡곡밥', '보리밥', '흑미밥', '현미밥', '수수밥', '쌀밥'];
  const SOUP = ['아욱된장국', '미역국', '순두부찌개', '콩나물국', '소고기무국', '배추된장국', '사골우거지국', '어묵국'];
  const MAIN = ['고등어무조림', '돼지불고기', '닭볶음탕', '두부조림', '제육볶음', '오징어볶음', '소불고기', '버섯잡채'];
  const SIDE = ['시금치나물', '어묵볶음', '무생채', '콩나물무침', '감자채볶음', '청포묵무침', '방풍나물', '애호박볶음'];
  const KIMCHI = ['배추김치', '깍두기', '열무김치', '백김치'];
  const SUBSTITUTE = '햇반, 김, 3분카레';

  const SURNAMES = ['김', '이', '박', '최', '정', '강', '조', '윤', '장', '임', '한', '오', '서', '신'];
  const LAST = ['자', '순', '호', '희', '숙', '철', '수', '옥', '남', '례', '식', '영'];
  const maskedName = (r) => `${U.pick(r, SURNAMES)}○${U.pick(r, LAST)}`;

  const NOTES = [
    '신규 이용자 2명 등록 상담을 진행함. 다음 주부터 경로식당 이용 예정.',
    '배식대 손잡이가 흔들려 시설팀에 교체를 요청함.',
    '비가 와서 대기 인원을 1층 실내로 안내함.',
    '장기 결석자 1명 가정방문. 건강 회복 중이며 다음 주 재이용 예정이라고 함.',
    '이용자 생일 축하 떡을 함께 나눔.',
    '1. 장기 결석자 안부 확인 건\n- 2주 이상 결석한 이용자에게 전화로 안부를 확인함. 무릎 수술 뒤 회복 중이며, 보행이 편해지면 다시 이용하겠다고 함.\n- 회복 기간 동안 도시락 배달로 바꿀 수 있음을 안내하였고, 가족과 상의해 알려 주기로 함.\n\n2. 대기 공간 안전 점검 건\n- 배식 전 대기 줄이 계단 쪽까지 이어져 넘어질 위험이 있어, 의자를 추가로 두고 대기 순서를 안내함.\n- 다음 주부터 번호표를 나눠 주는 방식을 시범 운영하기로 함.'
  ];
  const ISSUES = [
    '배달 차량 1대 정기 점검으로 배달 경로를 조정함.',
    '보냉 가방 3개 교체 필요.',
    '노인일자리 참여자 1명 결근으로 포장 인원을 보충함.'
  ];

  const daily = new Map(); // "사업|연도" → 날짜별 식수 배열 (누계 계산용)

  function operates(p, d) {
    return SCHEDULE[p](d);
  }

  function baseCount(p, d) {
    const r = U.rand(`count|${p}|${d}`);
    // 예시 기관(한끼노인복지관): 경로식당 76명 · 밑반찬 24명 · 도시락 18명
    if (p === 'dining') return 68 + Math.floor(r() * 9);
    if (p === 'sidedish') return 22 + Math.floor(r() * 3);
    return 17 + Math.floor(r() * 2);
  }

  // 경로식당은 문을 닫는 다음 날들(일요일 제외)의 대체식을 미리 나눠 줍니다
  function substituteDays(d) {
    const days = [];
    let c = U.addDays(d, 1);
    while (!operates('dining', c) && days.length < 7) {
      if (U.weekday(c) !== 0) days.push(c);
      c = U.addDays(c, 1);
    }
    return days;
  }

  function mealsToday(p, d) {
    if (!operates(p, d)) return 0;
    let n = baseCount(p, d);
    if (p === 'dining' && SUBSTITUTE_COUNT_ON === 'prev_day') {
      for (const s of substituteDays(d)) n += baseCount('dining', s);
    }
    return n;
  }

  function yearSeries(p, year) {
    const key = `${p}|${year}`;
    if (!daily.has(key)) {
      const map = new Map();
      let run = 0;
      for (const d of U.range(`${year}-01-01`, `${year}-12-31`)) {
        run += mealsToday(p, d);
        map.set(d, run);
      }
      daily.set(key, map);
    }
    return daily.get(key);
  }

  function mealStats(p, d) {
    const series = yearSeries(p, d.slice(0, 4));
    const total = series.get(d);
    const prevMonthEnd = U.addDays(U.monthStart(d), -1);
    const beforeMonth = prevMonthEnd.slice(0, 4) === d.slice(0, 4) ? series.get(prevMonthEnd) : 0;
    return { today: mealsToday(p, d), month: total - beforeMonth, total };
  }

  function menu(p, d) {
    if (!operates(p, d)) return [];
    const r = U.rand(`menu|${p === 'sidedish' ? 'side' : 'meal'}|${d}`);
    if (p === 'sidedish') return [U.pick(r, MAIN), U.pick(r, SIDE), U.pick(r, SIDE), '김'];
    const items = [U.pick(r, RICE), U.pick(r, SOUP), U.pick(r, MAIN), U.pick(r, SIDE), U.pick(r, KIMCHI)];
    if (p === 'dining') {
      for (const s of substituteDays(d)) {
        const sd = U.parse(s);
        items.push(`${sd.getMonth() + 1}/${sd.getDate()} 대체식 : ${SUBSTITUTE}`);
      }
    }
    return items;
  }

  function staff(p) {
    if (p === 'dining') {
      return ['1. 영양 : 김○○ 영양사', '2. 조리 : 고○○ 조리사', '3. 조리보조 및 위생관리 : 송○○ 조리원, 정○○ 조리보조원', '4. 식당 환경관리 및 배식지원 : 자원봉사자 8명'];
    }
    if (p === 'sidedish') {
      return ['1. 조리 : 고○○ 조리사', '2. 포장 : 자원봉사자 6명', '3. 배달 : 노인일자리 참여자 6명'];
    }
    return ['1. 위탁업체 : [위탁업체명]', '2. 도시락 배분 : 주민센터 공공근로 인력 6명, 노인일자리 참여자 4명'];
  }

  const ABSENCE_REASONS = {
    dining: ['병원입원', '건강상의 이유', '병원진료', '개인사유', '장기출타'],
    delivery: ['병원입원', '항암치료', '개인사유']
  };

  function absence(kind, d) {
    const r = U.rand(`absence|${kind}|${d}`);
    return ABSENCE_REASONS[kind].map((reason) => {
      const n = Math.floor(r() * (kind === 'dining' ? 4 : 3));
      const names = Array.from({ length: n }, () => maskedName(r));
      return `* ${reason} : ${names.join(', ')}`.trimEnd();
    });
  }

  function notes(d) {
    const r = U.rand(`notes|${d}`);
    return r() < 0.45 ? U.pick(r, NOTES) : '';
  }

  function issues(d) {
    const r = U.rand(`issues|${d}`);
    return r() < 0.3 ? U.pick(r, ISSUES) : '';
  }

  // 예시 사진: 지난 운영일의 약 85%에만 있는 것으로 둡니다 (빠진 날 찾기를 보여 주려고)
  const exampleCache = new Map();
  function examplePhoto(p) {
    if (exampleCache.has(p)) return exampleCache.get(p);
    const c = document.createElement('canvas');
    c.width = 640; c.height = 480;
    const x = c.getContext('2d');
    const v = (n) => U.cssVar(n);
    x.fillStyle = v('--cream-100'); x.fillRect(0, 0, 640, 480);
    x.fillStyle = v('--line');
    x.beginPath(); x.roundRect(60, 50, 520, 340, 30); x.fill();
    const food = [v('--yellow'), v('--green'), v('--brand'), v('--tint-orange'), v('--purple')];
    const spots = p === 'sidedish' ? [[190, 150], [450, 150], [190, 290], [450, 290]] : [[170, 140], [320, 140], [470, 140], [220, 290], [420, 290]];
    spots.forEach(([cx, cy], i) => {
      x.fillStyle = v('--surface'); x.beginPath(); x.arc(cx, cy, 62, 0, Math.PI * 2); x.fill();
      x.fillStyle = food[i % food.length]; x.beginPath(); x.arc(cx, cy, 44, 0, Math.PI * 2); x.fill();
    });
    x.fillStyle = v('--ink');
    x.font = `700 30px ${J.draw.FONT}`;
    x.textAlign = 'center';
    x.fillText(`예시 사진 · ${J.fields.program(p).short}`, 320, 445);
    const src = c.toDataURL('image/jpeg', 0.82);
    exampleCache.set(p, src);
    return src;
  }

  function hasExamplePhoto(p, d) {
    return operates(p, d) && d < U.today() && U.rand(`photo|${p}|${d}`)() < 0.85;
  }

  J.data = {
    isExample: true,
    HOLIDAYS,
    SUBSTITUTE_COUNT_ON,
    // 기관 이름은 기관 설정에서 읽어요 (없으면 예시 기관 이름)
    org: () => { try { return { name: TodayMeal.org().name }; } catch (e) { return { name: '한끼노인복지관' }; } },
    operates,
    mealStats,
    menu,
    staff,
    absence,
    notes,
    issues,

    // 'stored' = 올린 사진 / 'example' = 예시 사진 / 'none' = 빠짐 / 'future' = 아직 오지 않은 날 / 'rest' = 운영 안 함
    async photoStatus(p, d) {
      if (!operates(p, d)) return 'rest';
      if ((await J.store.getPhotos(d, p)).length) return 'stored';
      if (d > U.today()) return 'future';
      return hasExamplePhoto(p, d) ? 'example' : 'none';
    },

    async photos(p, d) {
      const stored = await J.store.getPhotos(d, p);
      if (stored.length) return stored.map((s) => ({ src: s.dataUrl, example: false }));
      return hasExamplePhoto(p, d) ? [{ src: examplePhoto(p), example: true }] : [];
    }
  };
})(window.Journal);
