/* 식사제공/운영일지 — 칸에 연결할 수 있는 항목 목록과 표기법
 * 키 이름은 docs/institution-journal.md 5번 목록을 따릅니다.
 * '@' = 이 쪽의 사업 (하루 × 사업마다 1쪽 양식에서 씀)
 */
(function (J) {
  const PROGRAMS = [
    { key: 'dining', name: '경로식당', short: '경로식당' },
    { key: 'sidedish', name: '밑반찬배달', short: '밑반찬' },
    { key: 'lunchbox', name: '도시락배달', short: '도시락' }
  ];

  const GROUPS = ['기본 정보', '식수', '메뉴', '사진', '수행인력', '미이용·미수령 사유', '특이사항'];

  // 표기법: fmt 종류마다 고를 수 있는 모양
  const FORMATS = {
    date: [
      ['long', '2026년 9월 1일 화요일'],
      ['spaced', '2026 년 9 월 1 일 화요일'],
      ['dot', '2026. 9. 1.'],
      ['iso', '2026-09-01']
    ],
    number: [
      ['comma', '1,234'],
      ['plain', '1234'],
      ['meal', '1,234식'],
      ['person', '1,234명']
    ],
    list: [
      ['comma', '쉼표로 잇기'],
      ['newline', '줄바꿈']
    ],
    mark: [
      ['square', '■경로식당, □밑반찬배달'],
      ['squareShort', '■경로식당 □밑반찬']
    ],
    circle: [
      ['circle', '( ○ ) / ( - )'],
      ['ox', 'O / X']
    ]
  };

  const progName = (k) => (k === '@' ? '이 쪽 사업' : k === 'sum' ? '합계' : PROGRAMS.find((p) => p.key === k).short);

  function buildCatalog() {
    const list = [];
    const add = (key, label, group, kind, extra) => list.push(Object.assign({ key, label, group, kind: kind || 'text' }, extra));

    add('org.name', '기관명', '기본 정보');
    add('journal.date', '일지 날짜', '기본 정보', 'text', { fmt: 'date' });
    add('journal.weekday', '요일', '기본 정보');
    add('journal.month', '월 (예: 9월)', '기본 정보');
    add('journal.programMark', '사업 표시 (■/□)', '기본 정보', 'text', { fmt: 'mark' });
    for (const k of ['dining', 'sidedish', 'lunchbox', '@']) {
      add(`mark.${k}`, `${progName(k)} 표시 (○/-)`, '기본 정보', 'text', { fmt: 'circle', cur: k === '@' });
    }

    for (const k of ['dining', 'sidedish', 'lunchbox', 'sum', '@']) {
      for (const [t, tn] of [['today', '금일'], ['month', '금월'], ['total', '누계']]) {
        add(`meal.${k}.${t}`, `${progName(k)} 식수 (${tn})`, '식수', 'text', { fmt: 'number', cur: k === '@' });
      }
    }

    for (const k of ['dining', 'sidedish', 'lunchbox', '@']) {
      add(`menu.${k}`, `${progName(k)} 메뉴`, '메뉴', 'text', { fmt: 'list', cur: k === '@' });
    }
    for (const k of ['dining', 'sidedish', 'lunchbox', '@']) {
      add(`photo.${k}`, `${progName(k)} 사진`, '사진', 'image', { cur: k === '@' });
    }
    for (const k of ['dining', 'sidedish', 'lunchbox', 'sum', '@']) {
      add(`staff.${k}`, k === 'sum' ? '전체 사업 수행인력' : `${progName(k)} 수행인력`, '수행인력', 'text', { cur: k === '@' });
    }

    add('absence.dining', '경로식당 미이용 사유', '미이용·미수령 사유');
    add('absence.delivery', '도시락·밑반찬 미수령 사유', '미이용·미수령 사유');
    add('absence.@', '이 쪽 사업 미이용·미수령 사유', '미이용·미수령 사유', 'text', { cur: true });

    add('journal.notes', '운영사항', '특이사항');
    add('journal.issues', '문제점 및 건의사항', '특이사항');
    add('manual', '직접 입력 (기타사항 등)', '특이사항', 'text', { manual: true });
    return list;
  }

  const CATALOG = buildCatalog();
  const BY_KEY = new Map(CATALOG.map((f) => [f.key, f]));

  function fmtNumber(n, style) {
    const s = style === 'plain' ? String(n) : n.toLocaleString('ko-KR');
    if (style === 'meal') return s + '식';
    if (style === 'person') return s + '명';
    return s;
  }

  function fmtDate(iso, style) {
    const d = J.util.parse(iso);
    const y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate(), wd = J.util.WD[d.getDay()];
    if (style === 'spaced') return `${y} 년 ${m} 월 ${day} 일 ${wd}요일`;
    if (style === 'dot') return `${y}. ${m}. ${day}.`;
    if (style === 'iso') return iso;
    return `${y}년 ${m}월 ${day}일 ${wd}요일`;
  }

  J.fields = {
    PROGRAMS,
    GROUPS,
    FORMATS,
    CATALOG,
    get: (key) => BY_KEY.get(key),
    label: (key) => (BY_KEY.get(key) || { label: '연결 안 됨' }).label,
    program: (key) => PROGRAMS.find((p) => p.key === key),
    formatsFor: (key) => {
      const f = BY_KEY.get(key);
      return f && f.fmt ? FORMATS[f.fmt] : null;
    },
    fmtNumber,
    fmtDate
  };
})(window.Journal);
