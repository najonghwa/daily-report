let _byy = '26'                    // 배치 이름 접두 연도 — /api/history가 알려 준다
// **실적이 DB 에서 오면 배치 이름을 다시 찍지 않는다.** 예시 데이터는 만든 해와 보는 해가
//   다를 수 있어 달력 연도로 다시 찍어 주지만, 현장 기록의 이름은 그 자체가 사실이다.
//   달력이 두 해에 걸치면(2025~2026) 다시 찍는 쪽이 26#34 를 25#34 로 보이게 한다 —
//   화면이 현장과 다른 번호를 말하게 되므로, 실적이 진짜일 때는 손대지 않는다.
let _keepNo = false
export const setByy = (v, keep) => { if (v) _byy = String(v); _keepNo = !!keep; _REAL = !!keep }
// 배치별 원재료 투입(BOM) — 배치 리포트가 **창고 탭에 적힌 그 Lot**을 그대로 쓰게 한다.
//   /api/history 가 납작한 줄로 준다: {b:'26#34A', m:'MX-40', lot, kg, maker, at, temp, hum}
let _BOM = []
// **실적이 DB 에서 오는가.** 이 값이 참이면 리포트는 없는 자료를 지어내지 않는다 — Lot·수율·분석값·
//   리턴·블렌딩은 원천이 붙기 전까지 '기록 없음'이고, 정상·이상 판정은 실제 소요시간으로만 한다.
//   예시 모드(거짓)에서는 지금까지처럼 예시 값으로 채운다(시연은 빈 화면이 더 나쁘다).
export let _REAL = false
export const setBom = rows => { _BOM = Array.isArray(rows) ? rows : [] }
// 그 배치(호기 무관)의 투입 줄. 배치 이름 끝의 A·B 가 라인이다.
export function bomOf(batch, H) {
  // H 를 주면 **그 자료의 원재료 투입**(H.bom_rows)을 본다 — 처음 불러올 때 한 번 받아 둔 사본(_BOM)은 창고 탭에서 투입을 적거나 고쳐도 안 바뀌어,
  //   배치 리포트에 새로 적은 원재료가 안 나왔다(현장 2026-10-22)
  const rows = H && Array.isArray(H.bom_rows) ? H.bom_rows : _BOM
  const base = ('' + batch).replace(/([#0-9])[ABab]$/, '$1')
  return rows.filter(r => ('' + r.b).replace(/([#0-9])[ABab]$/, '$1') === base)
}
export const byy = () => _byy
// 화면에 쓸 배치 이름(호기 제외). 배치 이름을 만드는 곳은 여기 하나다.
export const bNo = b => { const s = '' + b; return _keepNo ? s : (_byy + '#' + s.replace(/^\d\d#/, '')) }

/*
 * viz.js — 이 앱의 모든 그래프·간트차트·마인드맵을 "그리는" 파일. 코드를 처음 보는 분을 위한 "읽는 법".
 *
 * ■ SVG란?
 *   "글자로 쓰는 그림"이다. `<rect x=... width=... fill="파랑"/>` 같은 태그 문자열을 조립하면,
 *   브라우저가 그걸 실제 네모·선·글자로 그려준다. 이 파일의 함수들은 전부 그런 SVG 문자열
 *   (또는 그 문자열을 감싼 <div>)을 만들어서 return한다 — 진짜 "그림"이 아니라 "그림을 그리는 설명서"를
 *   문자열로 조립하는 것이다. App.jsx는 이 문자열을 `<Html html={...} />`로 화면에 끼워넣기만 한다.
 *
 * ■ 왜 차트 라이브러리(Chart.js 등) 대신 직접 SVG를 만드나?
 *   외부 라이브러리에 의존하지 않아 가볍고(설치·버전 문제 없음), 이 프로젝트의 독특한 요구사항
 *   (간트차트에 교대조 띠 넣기, 실적/계획을 한 막대 안에서 진하게/연하게 나누기, 계획 대비 실적
 *   퍼센트 라벨 등)을 라이브러리 제약 없이 원하는 대로 완전히 제어할 수 있기 때문이다.
 *
 * ■ 이 파일의 구조
 *   맨 위 = 색 팔레트·설비 이름표 등 전역 상수. 그다음 = 날짜/시간 계산 헬퍼. 그다음부터는 화면 종류별로
 *   그래프를 만드는 함수들이 쭉 이어진다(막대·선·파이·간트·산점도·박스플롯·SVG 마인드맵 등).
 *   각 함수는 보통 "데이터(숫자 배열)"와 "옵션(크기·색 등)"을 받아 SVG 문자열 하나를 돌려준다.
 *   `// ════════ [n] 구역명 ════════` 헤더로 큰 덩어리를 나눠뒀으니 필요한 구역만 찾아 읽으면 된다.
 */
// 시각화 빌더 — SVG 문자열 반환(React에서 dangerouslySetInnerHTML로 렌더). 데이터=백엔드 HISTORY/plan.

// ════════ [1] 색 팔레트 & 전역 상수 — 설비 이름표·교대조 패턴·공정 세부스텝 정의 ════════
// 색 팔레트 — 차트·캘린더·마인드맵 색은 전부 여기서만 바꾼다.
//   (UI 카드·버튼·배경 색은 index.css의 :root에서 바꾼다)
export const C = {
  accent:  '#2a62d9',   // 메인 강조(파랑) — 막대·선·포인트
  info:    '#2b6cb0',   // 진행 중·안내(강철 파랑) — 금색·초록과 나란히 놓여도 갈리게(청록은 초록 옆에서 안 갈려 진행 중에 쓰지 않는다)
  planBar: '#d3dbe6',   // 계획(옅은 청회)
  prodB:   '#e08a2c',   // 제품B(주황) — 온도 표시의 빨강과 겹치지 않게 분리
  lilac:   '#7b61d9',   // 보라 — 품질 축·추세선·도구 적용선
  maint:   '#e2b53c',   // Event(정비) — 계획 달력·월별 간트와 같은 금색으로 통일
  good:    '#22a05a',   // 신호등 충분(초록)
  warn:    '#e08a2c',   // 신호등 주의(주황)
  bad:     '#e04b4b',   // 신호등 부족(빨강)
  warnLine:'#e2b53c',   // 재고 주의선(금색)
  prod:    'var(--prod)',   // 생산량(남색) — 생산 실적 링·일별·월별 실적 막대·누적 실적 선. 값은 index.css --prod(라이트 남색 · 다크는 한 단 밝게 — 어두운 바탕에서 남색이 가라앉는다)
  yield:   '#f5b400',   // 수율(노랑) — 생산 실적 수율 링·월별 수율 선. 목표 대비 판정은 색이 아니라 링 옆 차이 글씨가 말한다
  series:  ['#2b6cb0', '#d9a521', '#22a05a', '#7b61d9', '#e04b4b'],
  // 원단위 꺾은선(월간·배치별)의 원재료 색 — 파랑 계열 하나로(RB-20·AD-30·MX-40·CV-10 = 남색·파랑·청록·옅은 파랑, SV-90 = 회색 점선 · 오른쪽 축).
  //   판정 색(빨강·노랑·초록)을 쓰면 헥산이 경보처럼, DMA 가 수율처럼 읽혔다(현장 2026-12-03). 값은 index.css --mat-1~5(다크는 한 단 밝게)
  mat:     ['var(--mat-1)', 'var(--mat-2)', 'var(--mat-3)', 'var(--mat-4)', 'var(--mat-5)'],   // 원재료별 다색 라인(RB-20·AD-30·MX-40·CV-10·SV-90)
  // 배치 막대 색상환(서로 다른 배치 구분용)
  // 일반 배치 순환 팔레트. **주황(0~45°)·보라(250~295°)는 쓰지 않는다** — 그 두 자리는
  //   제품B(prodB)의 고정색과 품질·추세선의 라일락(lilac)이라, 일반 배치가 비슷한 색을 받으면 범례가 무의미해진다
  //   (색만 보고 제품B로 읽게 된다). 색이 겹쳐도 배치는 막대에 적힌 번호로 구분한다.
  //   또렷한 청·청록·초록·회청을 번갈아 — 이웃 배치가 비슷한 색을 받지 않게 순서를 섞었다.
  batches: ['#3d78e0', '#13a3a0', '#6386ea', '#2f9f66', '#1a9bd0', '#5a9cf0', '#1fb39b', '#4462cf', '#4cb27a', '#0e86ad', '#8aa5ee', '#58739a'],
}
const SHIFT_H = 18
// ── 교대조(4조 2교대) ──
// 규칙의 단일 출처는 서버(shift.py)다 — 화면은 날짜만 넣어 계산한다. 근무표를 양쪽에 적으면
//   한쪽만 고쳤을 때 간트 띠와 근무 현황이 서로 다른 조를 가리킨다.
export const SHIFT_DEF = {
  name: '4조 2교대', anchor: '2026-07-01', block_days: 3, teams: ['A', 'B', 'C', 'D'],
  pattern: [['C', 'A'], ['B', 'D'], ['A', 'C'], ['D', 'B']],   // 블록별 [주간조, 야간조]
  day: '08:00~20:00', night: '20:00~08:00', off: '휴무',
}
export const shiftSpec = H => (H && H.shift && H.shift.pattern) ? H.shift : SHIFT_DEF
// 날짜를 '며칠째'라는 정수 하나로 센다 — 시각·시간대가 끼면 자정 근처에서 하루가 밀린다
const _serDate = ms => { const d = new Date(ms); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000) }
const _serYMD = t => { const p = String(t).slice(0, 10).split('-').map(Number); return Math.floor(Date.UTC(p[0], p[1] - 1, p[2]) / 86400000) }
// 며칠째 → 그날의 [주간조, 야간조]
const _patSer = (sp, ser) => { const n = sp.pattern.length
  const k = Math.floor((ser - _serYMD(sp.anchor)) / (sp.block_days || 3))
  const p = sp.pattern[((k % n) + n) % n]
  return [p[0] + '조', p[1] + '조'] }
export const shiftPat = (H, ms) => _patSer(shiftSpec(H), _serDate(ms))
// 주·야 경계 시각 — 근무표의 주간 근무시간('08:00~20:00')에서 읽는다.
//   6시·18시처럼 박아 두면 근무표를 고쳐도 그래프의 교대 띠만 옛 시각에 남는다.
export function shiftBounds(H) {
  const m = /^(\d{1,2}):(\d{2})\s*~\s*(\d{1,2}):(\d{2})/.exec(String(shiftSpec(H).day || ''))
  return m ? [+m[1] + +m[2] / 60, +m[3] + +m[4] / 60] : [8, 20]
}
// 그날 조별 근무시간 — { A조: '08:00~20:00', B조: '휴무', … }. 인원은 다루지 않는다
export function shiftTeams(H, ms) {
  const sp = shiftSpec(H), p = shiftPat(H, ms), r = {}
  ;(sp.teams || SHIFT_DEF.teams).forEach(t => { const nm = t + '조'
    r[nm] = nm === p[0] ? sp.day : nm === p[1] ? sp.night : (sp.off || '휴무') })
  return r
}
// 공정 조건(스텝별 시간·온도·유량 SPC) — 백엔드 CSV(data/process_spec.csv) 기반. App이 로드 시 주입.
// 세부공정 그래프의 단계 음영·온도 UCL/LCL·유량선·스텝 설계시간이 모두 이 데이터에서 나온다.
let PROC_SPEC = null
export function setProcessSpec(s) { PROC_SPEC = s || null }
// 마스킹 용어표 — 서버가 준 것을 그대로 쓴다. 표를 화면 쪽에 또 적으면 한쪽만 고쳤을 때
//   같은 화면에 두 이름이 섞인다(서버가 준 데이터는 바뀌고 고정 이름표는 안 바뀌는 식).
let _MASK = []
// 영문·숫자로만 된 이름표는 **낱말 경계에서만** 갈아끼운다. 통짜로 바꾸면 'Filter'가
//   'Filtering'(구간 이름) 속까지 파고들어 '공정3ing'이 된다 — 가린 것도 아니고 읽히지도 않는다.
//   한글 이름표('2차정제')는 낱말 경계라는 것이 없으므로 지금처럼 통짜로 바꾼다.
const _ASCII = /^[A-Za-z0-9][A-Za-z0-9.\-_]*$/
const _esc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
export function mk(s) {
  if (typeof s !== 'string') return s
  for (const [a, b] of _MASK) {
    if (!s.includes(a)) continue
    if (_ASCII.test(a)) s = s.replace(new RegExp('\\b' + _esc(a) + '\\b', 'g'), b)
    else s = s.split(a).join(b)
  }
  return s
}
// 만들어진 결과(배열·객체 안의 글자열)를 통째로 가린다. 배치 리포트처럼 화면에서 조립되는 것은
//   서버 마스킹이 닿지 않고, 안에 박힌 글자가 수십 개라 낱개로 감싸면 반드시 빠뜨린다.
export function mkDeep(x) {
  if (typeof x === 'string') return mk(x)
  if (Array.isArray(x)) return x.map(mkDeep)
  if (x && typeof x === 'object') { const o = {}; for (const k in x) o[k] = mkDeep(x[k]); return o }
  return x
}
// 고정 이름표를 **제자리에서** 바꾼다 — 읽는 곳이 수십 군데라 각 호출부를 고치면 반드시 빠뜨린다.
export function applyMask(terms) {
  _MASK = terms || []
  if (!_MASK.length) return
  for (const k in TANK) TANK[k] = mk(TANK[k])
  for (const k in STEPNM) STEPNM[k] = mk(STEPNM[k])
  for (const g in SUBSTEPS) SUBSTEPS[g] = SUBSTEPS[g].map(([n, w]) => [mk(n), w])
}

export const TANK = { R1_A: 'R-H021A', R1_B: 'R-H021B', R2_A: 'R-H041A', R2_B: 'R-H041B', FILTER: 'F-H031', DRYER: 'T-H051', PRE: 'T-H056', D1: 'T-H061', D2: 'T-H071', D3: 'T-H081', FILL: 'FILL-01' }
export const STEPNM = { R1_A: '1차합성 A', R1_B: '1차합성 B', R2_A: '2차합성 A', R2_B: '2차합성 B', FILTER: '필터', DRYER: '용매제거', PRE: 'Pre 정제', D1: '1차정제', D2: '2차정제', D3: '3차정제', FILL: '충진' }
// 설비별 세부 구간 — **판정 기준(구간 판정 표)과 같은 이름·같은 개수여야 한다.**
//   백엔드 process.py 의 구간 정의와 짝이다. 한쪽만 고치면 같은 배치를 두 화면이 다른 구간으로
//   그리는데(공정 진행 막대 vs 세부 공정 그래프), 화면만 봐서는 어느 쪽이 맞는지 알 수 없다.
//   가중치 = 설계 소요시간(h). 합이 그 공정의 설계 배치타임이다(72 · 36 · 48).
export const SUBSTEPS = {
  R1: [['DMA Feeding', 12], ['DMA Cold Aging', 3], ['DMA Heat-up', 9], ['DMA Degassing', 20], ['HfCl4 투입', 2], ['HfCl4 Warm Aging', 23], ['Cooling', 3]],
  R2: [['CpH Feeding', 6], ['CpH Cold Aging', 3], ['CpH 저온분석 대기', 8], ['CpH Heat-up', 6], ['Warm Aging', 13]],
  // 정제(Pre·1·2·3차) 공통: 승온 → 초류(경질분 컷) → 본류(제품).
  REFINE: [['Heat-Up', 13], ['초류 정제', 16], ['본류 정제', 19]],
  // 충진 — 대시보드가 충진 탱크 무게로 정하는 두 구간(수집기 fill_detect). 구간 정의의 '충진 완료·검사'는 판정하는 신호가 없어 뺀다.
  FILL: [['충진 대기', 5], ['충진 중', 14]],
}
const WD = ['일', '월', '화', '수', '목', '금', '토']

// ════════ [2] 배치 식별 헬퍼 + 날짜·시간 변환 — 이 파일 전체가 쓰는 기본 도구 ════════
// ※ 이 아래 함수들이 받는 b = "설비 점유 기록 1건" = 간트차트의 막대 하나.
//    b 안에는 b.lane(어느 설비), b.batch(배치 이름), b.kind(종류), b.start/b.end(시작·끝 시각, 시간 단위)가 들어있다.
// isRec = 이 스케줄 블록이 '제품 B'(부산물 재처리)인지 판별.
// labelFor = 막대 위에 표시할 짧은 이름(일반 배치는 번호만 '58', 그 밖엔 '제품 B-3'). pnum = 그 이름의 고유번호만 추출.
// 종류표시(kind)가 'B'이거나, 배치 이름이 '제품B'로 시작하면 → 제품 B(부산물 재처리)로 본다
export const isRec = b => b.kind === 'B' || ('' + b.batch).indexOf('제품B') === 0
// 배치 이름에서 '#' 뒤의 숫자만 뽑아낸다. 못 찾으면(m이 없으면) 빈 문자열
export const pnum = b => { const m = /#\s*(\d+)/.exec('' + (b && b.batch)); return m ? m[1] : '' }   // 배치 고유번호(제품 B-N 구별용)
// 막대에 쓸 이름을 종류별로 골라준다: 정비면 공구 아이콘 → 제품B면 '제품 B-번호'
const labelFor = b => b.kind === 'maint' ? '🔧' : isRec(b) ? '제품 B-' + pnum(b)
  // → 일반 배치면 연도 접두어(`26#`)를 떼서 짧게
  : ('' + b.batch).replace(/^\d\d#/, '').replace('신규', 'N')
// 막대에 붙일 라인 표시(A/B) — 간트마다 규칙이 다르면 같은 배치가 화면마다 다르게 보이므로 여기 한 곳에서 정한다.
//   합성 반응기는 설비 자체가 A·B로 나뉘어 이름(R1_A)에서 뽑고, 필터·용매제거·Pre정제는 설비가 한 대라
//   이름에 A/B가 없다 — 그 경우 엔진이 기록한 b.stream을 쓴다. 안 쓰면 같은 배치의 A분·B분이
//   구분 없이 두 번 찍혀 어느 라인 것인지 알 수 없다.
//   정제·충진은 합류 뒤라 라인 구분이 없고, 제품B·정비도 붙이지 않는다.
//   **이름에 이미 호기가 붙어 오면 또 붙이지 않는다** — 사내 MES 이름은 '26#39A' 처럼 호기를 달고 와서, 붙이면 '39A A'(39AA 로 읽힌다)가 된다.
const hasLine = nm => /[AB]$/i.test(String(nm || ''))
export const withLine = (nm, line) => String(nm == null ? '' : nm) + (line && !hasLine(nm) ? ' ' + line : '')
export const streamSuffix = b => {
  if (isRec(b) || b.kind === 'maint' || hasLine(b.batch)) return ''
  const m = /^R[12]_(A|B)$/.exec(b.lane || '')
  return m ? ' ' + m[1] : (b.stream ? ' ' + b.stream : '')
}

// 산출량(kg) 판별의 단일 출처 — 백엔드 plan_simpy.yield_of와 같은 규칙을 화면에서도 그대로 쓴다.
//   왜 여기 한 곳인가: 화면에 250·270을 박아 두면 설정(⚙)에서 산출무게를 바꿨을 때
//   백엔드 집계만 따라 움직이고 작업지시서·배치리포트의 kg는 옛 숫자로 남아 조용히 어긋난다.
// YIELD_DFLT = 설정을 아직 못 받은 화면(초기 로딩)에서만 쓰는 기본값. 설정값이 오면 그쪽이 이긴다.
const YIELD_DFLT = { YIELD_PROD: 250, YIELD_B: 270 }
// cfgNum = 서버가 준 설정 목록(H.cfg_spec = [{key,label,unit,val,dflt}...])에서 키 하나를 숫자로 꺼낸다
const cfgNum = (H, key) => {
  const s = H && H.cfg_spec ? H.cfg_spec.find(x => x.key === key) : null
  const v = s ? +s.val : NaN
  return isNaN(v) ? YIELD_DFLT[key] : v
}
// yieldKg = 이 블록(b)이 충진되면 몇 kg이 나오는지. 제품B·일반 FP 순으로 판별한다.
export const yieldKg = (H, b) => (b && b.kg != null) ? +b.kg : isRec(b) ? cfgNum(H, 'YIELD_B') : cfgNum(H, 'YIELD_PROD')   // 합친 배치(26#38+39)는 원배치 산출량의 합을 블록에 들고 온다

// ※ 여기서 H = 서버(/api/history)가 준 '화면 데이터 전체' 뭉치.
//    H.start_date(전체 데이터 시작일) · H.ms(달 경계 시각 배열: 각 달이 시작일로부터 몇 시간째에 시작하는지)
//    · H.month_labels(그 달들의 이름) · H.lanes(설비 목록) · H.hist_actual(실적 막대들) · H.today_h(오늘이 몇 시간째인지) 등이 들어있다.
// 이 파일은 날짜를 '몇 년 몇 월 며칠'이 아니라 "시작일로부터 몇 시간(h)째"라는 숫자 하나로 다룬다. 계산이 쉬워서다.
// startMs = 달력의 '0시점'(전체 데이터 시작일)을 밀리초로. dateAt = 그 0시점 + h시간 뒤의 실제 날짜.
// nowH = '지금'을 그 좌표계의 시간(h)으로 — 간트차트의 현재선 위치 계산에 쓴다.
export function startMs(H) { return new Date(H.start_date + 'T00:00:00').getTime() }
export function dateAt(H, h) { return new Date(startMs(H) + h * 3600 * 1000) }   // h시간 × 3600초 × 1000 = 밀리초
// '현재 시각' = 페이지 접속(로드) 시각에 고정 — 실시간 틱 없이, 새로고침해야 갱신된다.
const _LOAD_MS = Date.now()
export function nowH(H) { return (_LOAD_MS - startMs(H)) / 3600000 }

// ════════ [3] 배치 색상 배정 — 서로 다른 배치를 시각적으로 구분하기 위한 색 순환 ════════
// 실적+계획에 등장하는 '일반 배치'마다 C.batches 팔레트에서 순서대로 색을 하나씩 배정한다.
// 제품 B·정비는 고정색(prodB/maint)을 쓰므로 여기서 제외.
// H = 서버가 준 화면 데이터 전체, S = 저장된 생산계획(S.fwd = 앞으로 예정된 막대 목록. 계획이 없으면 S가 없을 수도 있음)
function buildColors(H, S) {   // viz.js 안에서만 쓰임(밖으로 내보낼 필요 없음)
  const bcol = {}; let ci = 0   // bcol = '배치 이름 → 색' 표, ci = 팔레트에서 몇 번째 색까지 썼는지 세는 카운터
  // 실적 막대 + (계획이 있으면) 계획 막대를 한 줄로 이어 붙여, 막대를 하나씩 꺼내 색을 정해준다
  ;(H.hist_actual.concat(S ? S.fwd : [])).forEach(b => {
    // 제품B·정비는 고정색이 따로 있으므로 제외하고, 아직 색을 안 준 배치에만 팔레트 색을 순서대로 배정
    if (!isRec(b) && b.kind !== 'maint' && bcol[b.batch] == null) bcol[b.batch] = C.batches[ci++ % C.batches.length]
  })
  return bcol
}
// 막대 하나(b)의 최종 색: 정비=회청 → 제품B=주황 → 그 외 일반 배치는 위에서 배정한 색(없으면 흐린 회색)
const colorFor = (b, bcol) => b.kind === 'maint' ? C.maint : isRec(b) ? C.prodB : (bcol[b.batch] || 'var(--chart-faint)')

// ════════ [4] 간트 캘린더 좌표계산 — calendarSVG가 그릴 위치(x,y,칸너비 등)를 미리 계산 ════════
// LBL=왼쪽 설비이름 칸 너비, HEAD=위쪽 날짜 헤더 높이, ROW=설비 한 줄 높이(px).
// calGeom = "화면 폭(width)과 보여줄 기간(cur월 or 오늘±N일)이 주어지면 하루가 몇 px인지" 계산해주는
// 함수 — App.jsx가 마우스 클릭 좌표를 '몇 번째 날·몇 번째 설비'로 되짚어볼 때도 이 함수를 재사용한다.
const LBL = 92, HEAD = 68, ROW = 23   // ROW 기본값. opt.row로 낮춰 부르면 간트가 낮아진다(화면에 스케줄까지 한 번에 들어오게)
// 헤더 안 네 줄의 세로 위치(HEAD 기준 위에서부터) — 현재시각 배지(맨 위) · 월 · 날짜 · 요일.
//   줄끼리 붙으면 '7월'과 '16'이 한 덩어리로 보이므로 간격을 상수로 못박아 둔다.
const H_MON = 42, H_DAY = 26, H_DOW = 12   // 각 줄의 글자 기준선 = HEAD − 이 값
export function calGeom(H, opt) {
  const ROW = Math.max(14, Math.min(46, opt.row || 23))   // 남는 높이에 맞춰 줄이거나(하한 14 — 더 낮으면 막대 글씨를 못 읽는다) 화면이 남으면 키운다(상한 46)
  // 서버가 준 '달 경계 시각(시간 단위)'을 24로 나눠 일(day) 단위로 바꾼다 → x축 눈금의 기준
  const MS = H.ms.map(h => h / 24)
  // MSD = '그리기용' 달 경계(집계용 MS보다 한 달 길다). 12월을 볼 때 오른쪽 여유가 12월 말에서
  //   잘리면 이듬해 1월에 끝나는 배치가 통째로 안 보인다 — 클램프는 이 MSD로 한다.
  const MSD = (H.ms_draw || H.ms).map(h => h / 24)
  // 기본 표시 구간 = 보고 있는 달(opt.cur번째 달)의 시작일 ~ 다음 달 시작일 (± 앞뒤 여유 padL/padR)
  //   pad는 calendarSVG와 같은 식으로 계산해야 한다 — 여기(좌표 계산)와 그림이 어긋나면 드래그가 엉뚱한 날짜에 떨어진다
  let d0 = Math.max(MSD[0], MS[opt.cur] - (opt.padL || 0)), d1 = Math.min(MSD[MSD.length - 1], MS[opt.cur + 1] + (opt.padR || 0))
  // 옵션으로 '오늘부터 N일'을 요청했으면(시뮬 화면), 달 단위 대신 오늘 기준 구간으로 바꾼다(데이터 범위 밖으로는 안 나가게 자름)
  if (opt.fromTodayDays) { const td = Math.floor(H.today_h / 24); d0 = Math.max(MSD[0], td - (opt.fromTodayBack || 0)); d1 = Math.min(MSD[MSD.length - 1], td + opt.fromTodayDays) }
  const nD = d1 - d0   // 보여줄 날짜 수(일)
  // cw = 하루가 화면에서 몇 픽셀인지(가로폭에서 왼쪽 설비이름 칸을 뺀 나머지를 날짜 수로 나눔). 너무 좁아지지 않게 최소 19px
  const cw = Math.max(19, ((opt.width || 1240) - LBL - 2) / nD), HD = HEAD + (opt.shiftOn ? SHIFT_H : 0)   // HD = 막대가 시작되는 위쪽 높이(교대조 띠를 켜면 그만큼 더 내려감)
  return { LBL, HEAD, ROW, HD, cw, d0, d1, nLanes: H.lanes.length }
}

let _bt = null   // 렌더 중복 감시 불변식: 한 스텝(레인|배치|스트림)은 이 렌더에서 정확히 1번만 그려져야 함
let _barH = null   // bar()가 툴팁에 시각을 적을 때 쓸 달력 원본(H) — calendarSVG가 렌더 시작 때 넣어 준다
//   bar()의 인자가 이미 12개라 하나 더 끼우는 대신 _bt와 같은 방식(렌더 스코프 전역)을 쓴다
// 간트 막대 1개를 그리는 SVG 문자열을 만든다.
//   b=설비 점유 기록 1건 / x=막대 왼쪽 가로좌표(px) / w=막대 너비(px) / y=막대가 놓일 줄의 세로좌표(px)
//   opacity=진하기 / ghost=계획 오버레이(점선 흐린 막대)인지 / showLabel=이름을 쓸지
//   bcol=배치별 색 표 / suffix=이름 뒤에 붙일 꼬리표(' A'·' B' 같은 라인 구분)
//   committed=확정 이월 배치인지(점선 테두리로 표시) / nowX=현재 시각선의 가로좌표(px, 없으면 null)
// 그림의 오른쪽 끝(px) — 막대 이름표가 이 선을 넘으면 잘린다(SVG가 overflow:hidden).
//   calendarSVG가 그리기 직전에 채워 두고, bar()가 이름표를 오른쪽 맞춤으로 돌릴지 판단한다.
let _clipR = null
// 글자 폭 어림 — 한글은 글자당 약 0.97em, 영숫자는 약 0.57em. 정확한 측정은 DOM이 있어야 하는데
//   이 함수는 문자열만 만들므로, 잘림을 막는 판단에는 이 정도 어림으로 충분하다.
function _textW(t, fs, bold = false) {
  return [...String(t || '')].reduce((a, ch) => a + fs * (/[가-힣]/.test(ch) ? 0.97 : 0.57), 0) * (bold ? 1.08 : 1)
}
function bar(b, x, w, y, opacity, ghost, showLabel, bcol, suffix = '', committed = false, nowX = null, rowH = ROW) {
  const lab = labelFor(b) + suffix, bid = ('' + b.batch).replace(/'/g, '')   // lab=막대에 쓸 이름, bid=클릭 식별용 배치 이름(따옴표 제거)
  // 중복 그리기 감시용 계수 — 정비(Event)는 같은 이름이 여러 번 나올 수 있으니 제외하고, '설비|배치|라인'별로 몇 번 그렸는지 센다
  if (_bt && b.kind !== 'maint') { const _k = b.lane + '|' + b.batch + '|' + suffix; _bt[_k] = (_bt[_k] || 0) + 1 }
  // 테두리 — **점선은 Event 하나만 쓴다.** 예전엔 확정 이월도 점선(3 2)이라 정지X Event(4 3)와
  //   거의 같아 보였다. 이월이 말해야 하는 것은 '못 움직인다'이므로 굵은 잉크 실선으로 바꾼다.
  const stroke = committed ? `stroke="var(--chart-ink)" stroke-width="1.8"`
    : b.kind === 'maint' ? `stroke="var(--ev-line)" stroke-width="1.5" ${b.rec ? 'stroke-dasharray="4 3"' : ''}`
    : `stroke="var(--chart-ink-line)" stroke-width="1" ${ghost ? 'stroke-opacity=".45"' : ''}`
  const col = colorFor(b, bcol), yy = (y + 4).toFixed(1), hh = rowH - 8, FUT = 0.42   // 현재선 오른쪽(미진행)=연하게(파스텔이라 이보다 옅으면 배치색이 안 갈린다) / yy=막대 위쪽 세로좌표, hh=막대 높이(줄 높이보다 조금 작게)
  // 네모(<rect>) 하나를 만드는 작은 도구 — rx=왼쪽 가로좌표, rw=너비, op=진하기. <title>은 마우스를 올리면 뜨는 설명
  // 툴팁 내용은 data-tip에 '이름|시작|끝|소요|사유'로 싣는다 — 화면(App.jsx GanttHtml)이 표로 그려
  //   Start/End 콜론을 맞춘다. <title>(브라우저 기본 툴팁)은 OS가 그려서 글꼴을 못 정해 정렬이 안 된다.
  const when = _barH ? `|${fmtDT(_barH, b.start)}|${fmtDT(_barH, b.end)}|${Math.round(b.end - b.start)}h` : ''
  // 정비(Event)는 '왜 세웠는지'가 이름보다 먼저 필요하다 — 사유를 따로 실어 화면이 맨 위에 그린다
  const why = b.kind === 'maint' ? `|${('' + (b.note || '(내용 미입력)')).replace(/[|"]/g, ' ')}`
    : b.pair_break ? '|Pre 페어 풀림 — 앞뒤 배치가 서로 막히는 자리라 A분 뒤에 Pre정제를 비웠다(B분은 정비 뒤 재점유 순위로 다시 잡는다)' : ''
  // 툴팁 제목 — 정비는 막대 글자(🔧)만으론 뭔지 모르니 'Event · 설비 이름 · 종류'로 풀어 쓴다.
  //   기록만인 Event는 설비를 세운 게 아니라 배치가 밀리지 않았다는 사실이 중요하다.
  const tipName = b.kind === 'maint' ? `Event · ${STEPNM[b.lane] || b.lane} · ${b.rec ? '정비(정지X) · 일정 영향 없음' : '정비'}` : lab
  const tip = (op) => `${committed ? '[확정 이월·고정] ' : ''}${tipName}${op < opacity && b.kind !== 'maint' ? ' · 예정' : ''}${when}${why}`.replace(/"/g, "'")
  //   fillOv = 채움색을 통째로 바꿀 때(Event 막대 — 테마 토큰에 알파까지 든 색을 쓰므로 opacity는 1)
  const rect = (rx, rw, op, fillOv) => `<rect data-bid="${bid}" data-t="${b.start.toFixed(0)}" data-lane="${b.lane}" data-s="${b.start.toFixed(2)}" data-e="${b.end.toFixed(2)}" data-stm="${b.stream || ''}" data-tip="${tip(op)}" x="${rx.toFixed(1)}" y="${yy}" width="${rw.toFixed(1)}" height="${hh}" rx="3" fill="${fillOv || col}" opacity="${fillOv ? 1 : op}" ${stroke} style="cursor:pointer"></rect>`
  let o = ''
  // 진행 전(현재선 오른쪽)은 연하게, 진행분(왼쪽)은 진하게 — 시간이 지날수록 채워짐. ghost(계획 오버레이)는 분할 안 함.
  // 현재 시각선이 이 막대를 가로지르고 있으면 → 막대를 두 조각으로 나눠 그린다(왼쪽=이미 진행, 오른쪽=아직 안 함)
  // Event 두 가지를 막대만 보고 갈라 읽게 한다 — 계획 달력과 같은 규칙:
  //   설비를 세우는 정비(정지)  = 빗금 + 실선 테두리 ('이 자리는 막혔다')
  //   기록만 하는 정비(정지X)   = 옅은 채움 + 점선 테두리 (배치가 밀리지 않는다)
  //   ※ 예전에는 빗금을 기록용에 썼는데, 계획 달력이 정반대라 같은 무늬가 두 화면에서 다른 뜻이었다.
  //   색은 전부 테마 토큰(--ev-*) — 레몬 빗금이 밤엔 살고 낮엔 크림 위에서 사라져서, 낮은 갈색 빗금·진한 테두리로 갈아 끼운다
  if (b.kind === 'maint' && !b.rec) {
    o += rect(x, w, 0.16, 'var(--ev-base-fill)')
    const y0 = +yy, y1 = y0 + hh, STEP = 5
    for (let hx = x - hh; hx < x + w; hx += STEP) {
      const ax = Math.max(x, hx), ay = y1 - (ax - hx)
      const bx2 = Math.min(x + w, hx + hh), by = y1 - (bx2 - hx)
      if (bx2 > ax) o += `<line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${bx2.toFixed(1)}" y2="${by.toFixed(1)}" stroke="var(--ev-hatch)" stroke-width="1.2" pointer-events="none"/>`
    }
  } else if (b.kind === 'maint' && b.rec) {
    o += rect(x, w, 0.10, 'var(--ev-rec-fill)')
  } else if (!ghost && nowX != null && nowX > x + 0.5 && nowX < x + w - 0.5) {
    o += rect(x, nowX - x, opacity) + rect(nowX, (x + w) - nowX, (opacity * FUT).toFixed(2))
  } else {
    // 가로지르지 않는 막대는 통째로 하나 — 단, 막대 전체가 현재선 오른쪽(=아직 시작 전)이면 연하게 칠한다
    const op = (!ghost && nowX != null && nowX <= x + 0.5) ? (opacity * FUT).toFixed(2) : opacity
    o += rect(x, w, op)
  }
  // 이름표 — **좁은 막대도 이름을 달고, 늘 막대 앞머리에서 시작한다.**
  //   3시간짜리 기록은 달 단위 간트에서 2~3px 이라 글자를 생략하면 마우스를 올려 보기 전에는
  //   어느 배치인지 알 길이 없다('번호 없는 막대'로 읽힌다). 그렇다고 밖으로 밀어내면 줄 전체가
  //   '막대 따로 · 글자 따로'가 되어, 다른 줄과 읽는 법이 달라진다(필터·용매제거 줄이 그랬다).
  //   그래서 **자리는 하나다 — 막대 왼쪽.** 넘치면 오른쪽으로 흘러나가게 둔다(SVG 는 잘라내지
  //   않는다). 막대와 글자가 같은 자리에서 시작하므로 어느 막대 것인지 볼 것도 없이 분명하다.
  //   다만 막대 안에 들어갈 수 있으면 조금 줄여서라도 넣는다 — 옆으로 덜 흘러나갈수록 좋다.
  const LAB_FS = 9.5, LAB_MIN = 8.2                  // 줄여도 여기까지 — 더 줄이면 줄마다 크기가 들쭉날쭉해진다
  if (w > 3 && showLabel !== false) {
    const _w0 = _textW(lab, LAB_FS)
    // 글자 폭은 크기에 비례한다 — 막대 안에 들어갈 가장 큰 크기를 바로 낸다
    const _fit = _w0 > 0 ? LAB_FS * (w - 4) / _w0 : LAB_FS
    const _fs = Math.max(LAB_MIN, Math.min(LAB_FS, _fit))
    const _lw = _textW(lab, _fs)
    let _x = x + 2, _anchor = ''
    if (_clipR != null && _x + _lw > _clipR - 2) {   // 그림 오른쪽 끝을 넘치면 끝에 붙여 오른쪽 맞춤
      _x = _clipR - 2; _anchor = 'text-anchor="end" '
    }
    o += `<text x="${_x.toFixed(1)}" ${_anchor}y="${y + rowH / 2 + 3.5}" font-size="${_fs.toFixed(1)}" fill="var(--chart-ink)" stroke="var(--chart-paper)" stroke-width="2" paint-order="stroke" style="pointer-events:none">${lab}</text>`
  }
  return o
}

// ════════ [5] 생산 스케줄 간트 차트(calendarSVG) — 이 앱에서 가장 자주 보이는 큰 그래프 ════════
// 생산관리 탭 '생산 스케줄', 생산계획 탭 달력, 스윕 모달의 캘린더가 전부 이 함수 하나로 그려진다.
// 설비(행) × 날짜(열) 위에 배치 막대를 그리고, 교대조 띠·현재시각 선·월 경계선까지 함께 그린다.
// tab: 'prod'(생산관리 — 실적+저장계획) | 'sim'(생산계획 탭 — 실적+이월+미리보기). opt: {cur, shiftOn, ...}
export function calendarSVG(H, S, tab, opt) {
  _barH = H   // bar() 툴팁의 시작~끝 시각 표기용(달력 원본)
  const ROW = Math.max(14, Math.min(46, opt.row || 23))   // 설비 한 줄 높이. 화면에 스케줄까지 한 번에 넣으려고 남는 높이에 맞춰 낮추거나 키워 부른다(calGeom 과 같은 범위)
  // lanes = 설비 목록(간트차트의 각 '줄'). li = '설비 id → 몇 번째 줄인지' 표를 만들어 둔다(막대 세로위치 계산용)
  const lanes = H.lanes, li = {}; lanes.forEach((l, i) => li[l.id] = i)   // l = 설비 1개, i = 몇 번째 줄인지
  const bcol = buildColors(H, S)   // 배치별 색 표
  // 서버가 준 '달 경계 시각(시간 단위)'을 일(day) 단위로 바꿔 x축 눈금으로 쓴다. MONTHS = 각 달의 이름표
  const MS = H.ms.map(h => h / 24)
  const MSD = (H.ms_draw || H.ms).map(h => h / 24)   // 그리기용(12월 오른쪽에 이듬해 1월이 이어진다)
  const cur = opt.cur, isSim = tab === 'sim'   // cur = 지금 보고 있는 달의 번호, isSim = 생산계획(시뮬) 탭인지
  // 전월 -padL일 ~ 다음월 +padR일까지 넓게(데이터 범위 안에서 클램프)
  // d0 = 화면 왼쪽 끝 날짜, d1 = 오른쪽 끝 날짜(둘 다 '시작일로부터 며칠째'라는 숫자)
  let d0 = Math.max(MSD[0], MS[cur] - (opt.padL || 0)), d1 = Math.min(MSD[MSD.length - 1], MS[cur + 1] + (opt.padR || 0))
  // 시뮬 화면처럼 '오늘 기준 며칠'을 요청했으면 표시 구간을 오늘 중심으로 다시 잡는다
  if (opt.fromTodayDays) { const td = Math.floor(H.today_h / 24); d0 = Math.max(MSD[0], td - (opt.fromTodayBack || 0)); d1 = Math.min(MSD[MSD.length - 1], td + opt.fromTodayDays) }   // 오늘 -back ~ +N일(시뮬)
  const nD = d1 - d0                                        // 화면에 보여줄 날짜 수(일)
  const cw = Math.max(19, ((opt.width || 1240) - LBL - 2) / nD)   // cw = 하루 한 칸의 가로 폭(px)
  // HD = 막대 영역이 시작되는 세로 위치, W = 그림 전체 너비(px), Ht = 그림 전체 높이(px) = 머리글 + 설비 수 × 줄 높이
  const HD = HEAD + (opt.shiftOn ? SHIFT_H : 0), W = LBL + nD * cw, Ht = HD + lanes.length * ROW
  _clipR = W   // 막대 이름표가 이 선을 넘으면 잘리므로 bar()가 오른쪽 맞춤으로 돌린다
  const DOW0 = new Date(startMs(H)).getDay()                // 데이터 시작일이 무슨 요일인지(0=일요일) — 주말 음영 계산에 쓴다
  // 현재선과 막대 채움 분할점을 같은 값(nowLive)으로 둬 색칠이 선에 딱 붙는다.
  //   opt.now = 그 시각을 '지금'으로(과거 시점 스냅샷 — 선택 시점에 선을 긋고 그 뒤 막대를 계획처럼 옅게). 없으면 실제 지금
  const nowLive = opt.now != null ? opt.now : nowH(H)
  const nowX = LBL + (nowLive / 24 - d0) * cw
  // 여기서부터 SVG 문자열 s를 한 조각씩 이어붙여 그림을 완성한다.
  // (viewBox = 그림 안쪽 좌표계의 크기. "0 0 W Ht" = 왼쪽 위 0,0에서 가로 W·세로 Ht 만큼의 세상을 그리겠다는 뜻)
  let s = `<svg id="csvg" width="${W}" height="${Ht}" viewBox="0 0 ${W} ${Ht}" style="font-family:inherit">`
    + `<style>#csvg rect[data-bid]{transition:filter .12s ease,stroke-width .12s ease,transform .12s ease}#csvg rect[data-bid]:hover{filter:brightness(1.08) drop-shadow(0 2px 0 rgba(40,30,60,.38));stroke:var(--chart-ink);stroke-width:2;transform:translateY(-1.5px)}@media (prefers-reduced-motion:reduce){:root:not([data-motion="on"]) #csvg rect[data-bid]:hover{transform:none}}</style>`
  for (let i = 0; i < nD; i++) {   // 화면에 보이는 날짜를 하루씩 돌면서 세로 눈금선·날짜 숫자·주말 음영을 그린다
    // di = 그 날이 '시작일로부터 며칠째'인지, x = 그 날 칸의 왼쪽 가로좌표(px), dt = 실제 날짜, dow = 요일(0=일 … 6=토)
    const di = d0 + i, x = LBL + i * cw, dt = dateAt(H, di * 24), dow = (DOW0 + di) % 7
    // 일요일(0)이나 토요일(6)이면 그 하루 칸 전체에 옅은 회색 배경을 깔아 주말임을 표시
    if (dow === 0 || dow === 6) s += `<rect x="${x}" y="${HD}" width="${cw}" height="${Ht - HD}" fill="var(--chart-weekend)"/>`
    s += `<line x1="${x}" x2="${x}" y1="${HEAD - H_DAY - 12}" y2="${Ht}" stroke="var(--chart-grid)" stroke-dasharray="3 4"/>`   // 하루 칸의 왼쪽 경계선(<line>=선)
    // 날짜 숫자 — 토요일은 파랑, 일요일은 빨강, 평일은 기본 글자색
    s += `<text x="${x + cw / 2}" y="${HEAD - H_DAY}" text-anchor="middle" font-size="11" fill="${dow === 6 ? 'var(--info)' : dow === 0 ? 'var(--bad)' : 'var(--chart-ink)'}">${dt.getDate()}</text>`
    // 하루 칸이 22px 이상으로 넉넉할 때만 요일 글자(월·화…)도 함께 쓴다(좁으면 생략)
    if (cw >= 22) s += `<text x="${x + cw / 2}" y="${HEAD - H_DOW}" text-anchor="middle" font-size="9" fill="var(--chart-text)">${WD[dow]}</text>`
    if (dt.getDate() === 1) {   // 매월 1일 = 월 경계 → 굵은 구분선(전체 높이). 라벨은 아래에서 '월 중앙'에 따로.
      s += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${HEAD - H_MON - 10}" y2="${Ht}" stroke="var(--chart-faint)" stroke-width="2"/>`
    }
  }
  // 'N월' 라벨 = 그 달의 '보이는 구간 중앙'에 배치(경계 아님). 월별 구간을 확실히 구분.
  for (let m = 0; m < MSD.length - 1; m++) {   // m = 몇 번째 달인지. 달을 하나씩 돌면서 이름표를 붙인다
    // 그 달의 구간(시작~끝)을 화면 범위(d0~d1)로 잘라낸 것 = 실제로 보이는 구간
    const ms0 = Math.max(MSD[m], d0), ms1 = Math.min(MSD[m + 1], d1)
    if (ms1 <= ms0) continue                  // 화면 밖이라 보이는 부분이 하나도 없는 달은 건너뛴다
    const cx = LBL + ((ms0 + ms1) / 2 - d0) * cw   // 보이는 구간의 한가운데 가로좌표(px)
    const mdt = dateAt(H, (MSD[m] + 0.5) * 24)     // 그 달이 몇 월인지 알아내려고 달 시작 다음날의 실제 날짜를 구함
    s += `<text x="${cx.toFixed(1)}" y="${HEAD - H_MON}" text-anchor="middle" font-size="11" font-weight="800" fill="var(--chart-ink)">${mdt.getMonth() + 1}월</text>`
  }
  if (opt.shiftOn) {   // '교대조 띠 보기'가 켜져 있을 때만 날짜 헤더 아래에 조 편성 띠를 그린다
    // 조는 며칠(block_days)마다 바뀐다 → 그 단위로 끊어가며 반복(bs = 그 블록이 시작하는 날짜)
    //   **경계는 근무표 기준일에 맞춘다** — 스케줄 시작일에 맞추면 데이터 시작일이 바뀔 때마다
    //   같은 날짜의 조가 달라진다(근무표는 데이터와 무관하게 계속 돌아간다).
    const _sp = shiftSpec(H), _B = _sp.block_days || 3, _s0 = _serDate(startMs(H))
    const _off = (((_s0 + Math.floor(d0) - _serYMD(_sp.anchor)) % _B) + _B) % _B
    for (let bs = Math.floor(d0) - _off; bs < d1; bs += _B) {
      // 그 블록을 화면 범위로 잘라낸 구간. 화면 왼쪽 밖이면 건너뛴다
      const x0 = Math.max(bs, d0), x1 = Math.min(bs + _B, d1); if (x1 <= d0) continue
      // px=띠의 왼쪽 가로좌표, pw=띠의 너비(px), pat=그 블록의 [주간조, 야간조] 이름
      const px = LBL + (x0 - d0) * cw, pw = (x1 - x0) * cw, pat = _patSer(_sp, _s0 + bs)
      s += `<rect x="${px.toFixed(1)}" y="${HEAD}" width="${pw.toFixed(1)}" height="${SHIFT_H}" fill="var(--chart-paper)" stroke="var(--chart-grid)"/>`   // 칸 구분선 — 흰색 고정이면 라이트 모드(종이색=흰색)에서 사라진다
      // 띠가 50px 넘게 넓으면 보통 글씨로, 26~50px면 작은 글씨로, 그보다 좁으면 글자를 아예 안 쓴다.
      //   가운데에 두되 **그림 안쪽으로 밀어 넣는다** — 화면 끝에서 잘린 띠는 가운데가 그림 밖이라
      //   글자가 잘린다(실측: 왼쪽 끝 띠에서 2px).
      const _c = t => { const half = _textW(t, pw > 50 ? 9 : 7.5) / 2
        return Math.min(Math.max(px + pw / 2, LBL + half + 1), W - half - 1).toFixed(1) }
      if (pw > 50) s += `<text x="${_c('주 ' + pat[0] + ' · 야 ' + pat[1])}" y="${HEAD + 12.5}" text-anchor="middle" font-size="9" fill="var(--chart-text)">주 ${pat[0]} · 야 ${pat[1]}</text>`
      else if (pw > 26) s += `<text x="${_c('주 ' + pat[0] + '·야 ' + pat[1])}" y="${HEAD + 12.5}" text-anchor="middle" font-size="7.5" fill="var(--chart-text)">주 ${pat[0]}·야 ${pat[1]}</text>`   // 월 경계 부분 블록 — 같은 형식(작은 글씨)으로 통일
    }
    s += `<text x="${LBL - 8}" y="${HEAD + 12.5}" text-anchor="end" font-size="9" fill="var(--chart-text)">교대조</text>`
  }
  // 설비를 하나씩 돌면서 왼쪽 이름칸 + 줄 구분선 + 설비 이름을 그린다(l = 설비 1개, i = 몇 번째 줄, y = 그 줄의 세로좌표)
  lanes.forEach((l, i) => { const y = HD + i * ROW; s += `<rect x="0" y="${y}" width="${LBL}" height="${ROW}" fill="var(--chart-paper)"/><line x1="0" x2="${W}" y1="${y + ROW}" y2="${y + ROW}" stroke="var(--chart-grid)" stroke-dasharray="3 4"/><text x="${LBL - 8}" y="${y + ROW / 2 + 4}" text-anchor="end" font-size="10.5" fill="var(--chart-text)">${l.label}</text>` })
  s += `<line x1="${LBL}" x2="${LBL}" y1="0" y2="${Ht}" stroke="var(--chart-grid)" stroke-dasharray="3 4"/>`
  // inv = 설비 점유 기록 1건(b)을 화면 좌표({가로시작 x, 너비 w, 세로위치 y})로 바꿔주는 함수.
  //   그 설비가 화면에 없거나(i가 없음) 막대가 화면 기간 밖이면 null → 안 그린다.
  //   bs/be = 그 막대의 시작·끝 시각을 '며칠째'로 바꾼 값. 화면 범위로 잘라 그리고, 너무 얇으면 최소 2px는 되게 한다.
  const inv = b => { const i = li[b.lane]; if (i == null) return null; const bs = b.start / 24, be = b.end / 24; if (be <= d0 || bs >= d1) return null; return { x: LBL + (Math.max(bs, d0) - d0) * cw, w: Math.max(2, (Math.min(be, d1) - Math.max(bs, d0)) * cw), y: HD + li[b.lane] * ROW } }
  // 라벨은 (레인·배치·스트림)당 1회 — A/B 통과는 각각 라벨(60 A·60 B), 클립으로 쪼개진 같은 통과는 1회.
  const labeled = new Map()   // (설비|배치|A/B) → 그 조합에 마지막으로 이름을 쓴 가로좌표
  // 같은 조합이라도 **멀리 떨어져 다시 나오면 이름을 한 번 더 쓴다.** 한 번만 쓰면 실적으로 이미
  //   이름을 쓴 배치의 계획(미래) 막대에는 번호가 안 붙어, 앞으로 무엇이 도는지 읽을 수 없다.
  //   가까이 이어진 조각까지 매번 쓰면 글자가 겹치므로 간격을 둔다. 정비는 여러 번 있을 수 있어
  //   시작시각까지 열쇠에 넣는다.
  const LBL_GAP = 150         // px — 이만큼 떨어지면 같은 배치라도 이름을 다시 쓴다
  const lblOnce = (b, x) => {
    const k = b.lane + '|' + b.batch + '|' + streamSuffix(b) + (b.kind === 'maint' ? '|' + b.start : '')
    const prev = labeled.get(k)
    if (prev != null && Math.abs((x || 0) - prev) < LBL_GAP) return false
    labeled.set(k, x || 0); return true
  }
  // 진행 중 배치의 '이미 실적으로 그린 스텝'(레인·배치·스트림) 집합 — 이월이 같은 스텝을 또 그리면 중복이라 skip.
  const _histDrawn = new Set()
  // 실적 막대를 하나씩 훑어 '설비|배치|A/B'를 기록해 둔다 → 아래에서 이월 막대가 같은 것을 또 그리려 하면 걸러낸다
  H.hist_actual.forEach(b => _histDrawn.add(b.lane + '|' + b.batch + '|' + streamSuffix(b)))
  _bt = {}   // ↓ 이 렌더에서 그린 막대 카운트 시작(같은 스텝을 2번 이상 그리면 중복이므로 콘솔 경고)
  // 확정 이월 = 재계획된 이월(S.fwd의 carry) — plan_global이 신규배치와 같은 run으로 짜므로 서로 안 겹치고 Event(정비)도 피한다.
  //   정적 carry_fixed는 today·Event 변화를 반영하지 못하므로, 저장된 계획(S)이 없을 때만 폴백으로 쓴다.
  //   실적이 이미 그린 스텝(_histDrawn)은 건너뛴다 — 재계획이 이월을 오늘 뒤로 밀어도 막대가 겹쳐 보이지 않는다.
  // 저장된 계획(S)이 있으면 그 안의 이월 막대만 골라 쓰고, 계획이 없을 때만 정적 이월(H.carry_fixed)로 대신한다
  const drawCarry = () => { const src = (S && S.fwd) ? S.fwd.filter(b => b.carry) : (H.carry_fixed || [])
    src.forEach(b => {   // 이월 막대를 하나씩 꺼내 그린다
      if (_histDrawn.has(b.lane + '|' + b.batch + '|' + streamSuffix(b))) return   // 실적이 이미 그린 스텝이면 중복이므로 건너뛴다
      // 화면 좌표(g)를 구해 화면 안에 있을 때만 막대를 그린다(맨 뒤 true = '확정 이월' 점선 테두리)
      const g = inv(b); if (g) s += bar(b, g.x, g.w, g.y, 0.92, false, lblOnce(b, g.x), bcol, streamSuffix(b), true, nowX, ROW)
    })
  }
  // ── 대기 구간 표시(생산계획 탭) — 총 대기가 0이 아니면 '어디서' 생겼는지 그 자리에 깐다.
  //   배치가 머무는 곳은 다음 설비가 아니라 **앞 설비**다(다음 설비를 못 잡으면 앞 탱크에 남는다).
  //   막대보다 먼저 그려 뒤에 깔리게 한다 — 대기 표시가 배치 막대를 덮으면 안 된다.
  const drawWaits = (extra) => {
    const ws = (extra || []).concat((S && S.waits) || [])
    if (!ws.length) return
    // 칸(위/아래)은 A·B로 정하되, **그래도 겹치면 다음 칸으로 밀어 쌓는다.** 지금 데이터에서는
    //   대기끼리 같은 칸에서 겹치는 경우가 없지만(배치가 기다리는 동안 그 탱크를 차지하므로),
    //   조건이 바뀌면 생길 수 있는 자리다 — 규칙으로 막아 두면 그때도 겹쳐 보이지 않는다.
    const used = {}                       // 설비|칸 → 이미 그린 [시작, 끝] 목록
    const slotOf = v => {
      let sl = v.stream === 'B' ? 1 : 0
      for (let k = 0; k < 4; k++) {
        const key = v.lane + '|' + ((sl + k) % 4)
        const arr = used[key] || []
        if (!arr.some(([a, b]) => v.t0 < b - 1e-6 && a < v.t1 - 1e-6)) {
          used[key] = arr.concat([[v.t0, v.t1]]); return (sl + k) % 4
        }
      }
      return sl
    }
    ws.forEach(v => {
      // **드레인은 그리지 않는다.** 중간에 빼낸 배치는 그 설비에서 이미 나간 것이라
      //   기다리는 중이 아니다. 선을 남기면(흐리게라도) 화면이 '아직 거기 있다'고 말하게 된다.
      if (v.drain) return
      const i = li[v.lane]; if (i == null) return
      const t0 = v.t0 / 24, t1 = v.t1 / 24
      if (t1 <= d0 || t0 >= d1) return
      const x = LBL + (Math.max(t0, d0) - d0) * cw, x2 = LBL + (Math.min(t1, d1) - d0) * cw
      const y = HD + i * ROW, sl = slotOf(v)
      // **막대 아래로 지나가는 선분.** 띠(면)로 그리면 배치 막대를 가려 정작 무슨 배치인지 안 보인다.
      //   선은 막대 아래 빈 자리(막대는 y+4 ~ y+ROW-4)를 지나가므로 아무것도 가리지 않는다.
      //   시작·끝은 짧은 세로선으로 찍어 어디서 시작해 어디서 끝났는지 눈으로 집을 수 있게 한다.
      const yl = y + ROW - 2.9 + sl * 2.1, tick = 1.9
      const jitter = Math.max(1, x2 - x)
      const tip = `대기 ${v.h}h · ${hasLine(v.batch) ? v.batch : withLine(v.batch, v.stream && v.stream + '라인')} — 다음 ${STEPNM[v.next_lane] || v.next_lane} 대기`
      s += `<line x1="${x.toFixed(1)}" x2="${x2.toFixed(1)}" y1="${yl.toFixed(1)}" y2="${yl.toFixed(1)}" stroke="${C.bad}" stroke-width="1.5" stroke-linecap="butt"/>`
        + `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${(yl - tick).toFixed(1)}" y2="${(yl + tick).toFixed(1)}" stroke="${C.bad}" stroke-width="1.5"/>`
        + `<line x1="${x2.toFixed(1)}" x2="${x2.toFixed(1)}" y1="${(yl - tick).toFixed(1)}" y2="${(yl + tick).toFixed(1)}" stroke="${C.bad}" stroke-width="1.5"/>`
        // 마우스를 잡을 자리 — 선은 1.5px라 그대로는 올리기 어렵다(보이지 않는 넓은 띠를 겹쳐 둔다)
        + `<rect x="${x.toFixed(1)}" y="${(yl - 3).toFixed(1)}" width="${jitter.toFixed(1)}" height="6" fill="transparent">`
        + `<title>${tip}</title></rect>`
    })
  }
  if (isSim) {   // ── 생산계획(시뮬) 탭: 실적 + 확정이월 + 재계획 신규배치를 모두 그린다 ──
    // 실적(통째로) + 확정이월(carry_fixed) + 재계획 신규배치(S.fwd의 non-carry)
    // 실적 막대를 하나씩 꺼내 화면 좌표가 나오면 그린다
    H.hist_actual.forEach(b => { const g = inv(b); if (g) s += bar(b, g.x, g.w, g.y, 1, false, lblOnce(b, g.x), bcol, streamSuffix(b), false, nowX, ROW) })
    drawCarry()
    // 계획이 있으면 계획 막대를 하나씩 — 이월(carry)은 바로 위에서 이미 그렸으니 건너뛰고 신규 배치만 그린다
    if (S) S.fwd.forEach(b => { if (b.carry) return; const g = inv(b); if (g) s += bar(b, g.x, g.w, g.y, 1, false, lblOnce(b, g.x), bcol, streamSuffix(b), false, nowX, ROW) })
    drawWaits(H.act_waits || [])   // 막대를 다 그린 뒤에 — 앞서 그리면 막대가 대기 띠를 덮는다
  } else {   // ── 생산관리 탭: 현재선 왼쪽=실적, 오른쪽=계획 ──
    // 실적·확정이월·저장계획을 한 줄에 이어 그린다. 시간축이 갈라 주므로 서로 겹치지 않는다.
    H.hist_actual.forEach(b => { const g = inv(b); if (g) s += bar(b, g.x, g.w, g.y, 1, false, lblOnce(b, g.x), bcol, streamSuffix(b), false, nowX, ROW) })
    drawCarry()   // 확정 이월(오늘에 걸쳐 진행 중이던 배치)
    // 계획 = 생산계획 탭에서 저장한 재계획(S.fwd)의 '오늘 이후 신규 배치'. carry는 위 실적쪽이 그린다(중복 방지).
    // 저장된 계획이 있으면, 계획 막대를 하나씩 꺼내 이월이 아닌 신규 배치만 그린다
    if (S) S.fwd.forEach(b => { if (b.carry) return; /* 신규 배치는 today 경계를 걸쳐도 그린다 */ const g = inv(b); if (g) s += bar(b, g.x, g.w, g.y, 1, false, lblOnce(b, g.x), bcol, streamSuffix(b), false, nowX, ROW) })


    // 실적에서 생긴 대기도 같은 방식으로 — 지난 달을 볼 때 '어디서 기다렸나'가 계획과 같은
    //   그림으로 읽힌다. 계획(S.waits)과 실적(H.act_waits)을 함께 넘긴다.
    drawWaits(H.act_waits || [])
  }
  // '이 도구를 적용한 시점'이 데이터에 있고 그 날짜가 화면 안에 들어오면 보라색 세로 점선 + '도구 적용 →' 표시
  if (H.adopt_h) { const ad = H.adopt_h / 24; if (ad >= d0 && ad <= d1) { const x = LBL + (ad - d0) * cw; s += `<line x1="${x}" x2="${x}" y1="${HEAD - 22}" y2="${Ht}" stroke="${C.lilac}" stroke-width="2" stroke-dasharray="5 3"/><rect x="${x}" y="3" width="72" height="15" rx="3" fill="${C.lilac}" stroke="var(--chart-ink-line)"/><text x="${x + 36}" y="14" text-anchor="middle" font-size="9" fill="#fff">도구 적용 →</text>` } }
  // 현재선 = 막대 채움 분할점과 같은 nowLive → 색칠이 선에 딱 붙는다.
  // 현재 시각을 '며칠째'로 바꾼 값이 화면 기간 안에 들어올 때만 현재선을 긋는다.
  //   x = 현재선의 가로좌표, bw = 시각 라벨 상자의 너비, bx = 그 상자의 왼쪽 좌표(화면 밖으로 안 나가게 양끝에서 잘라줌)
  const td = nowLive / 24; if (td >= d0 && td <= d1) { let x = LBL + (td - d0) * cw; const bw = 96, bx = Math.max(LBL, Math.min(x - bw / 2, W - bw)); const dt = dateAt(H, nowLive)
    s += `<line x1="${x}" x2="${x}" y1="${HEAD - H_DAY - 12}" y2="${Ht}" stroke="${C.prodB}" stroke-width="2"/><rect x="${bx}" y="0" width="${bw}" height="13" rx="3" fill="${C.prodB}" stroke="var(--chart-ink-line)"/><text x="${bx + bw / 2}" y="9.6" text-anchor="middle" font-size="9" fill="var(--ink-on-tint)">${WD[dt.getDay()]} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}</text>` }
  // 마지막 점검: 위에서 센 '그린 횟수' 표에서 2번 이상 그려진 스텝(= 중복)만 골라 개발자 콘솔에 경고를 띄운다
  if (_bt) { const _dup = Object.entries(_bt).filter(([, n]) => n > 1); if (_dup.length) console.warn('[캘린더 불변식 위반] 같은 스텝이 2번+ 그려짐(이월↔실적 중복 의심):', _dup.map(([k]) => k)); _bt = null }
  return s + '</svg>'
}

// Event 간트 — Event 탭. 설비(줄) × 그 달의 날(칸) 위에 Event 막대만 그린다(현장: "Event 탭에도 간트 하나 — 이벤트를 누르면 세부").
//   막대 무늬는 생산 스케줄과 같은 bar() — 정지 = 빗금 + 실선, 정지X = 옅은 채움 + 점선. 이름표(🔧 사유)는 한 묶음에 한 번(맨 위 설비).
//   evs = [{lane, start, end, rec, reason, i, lab}] — i 는 부르는 쪽 목록 번호(막대 묶음 <g data-ev=i> 로 돌려준다), lab = 이름표를 달 막대
//   opt = {y, m(1~12), w(칸 폭 — 부르는 쪽이 재서 넘긴다, 배율 1), row(줄 높이)}
export function eventGantt(H, evs, opt = {}) {
  _barH = H
  const lanes = H.lanes, li = {}; lanes.forEach((l, i) => li[l.id] = i)
  const ROW = opt.row || 26, HD = 46, s0 = startMs(H)   // HD = 머리(지금 시각 상자 · 날짜 · 요일)
  const t0 = (new Date(opt.y, opt.m - 1, 1).getTime() - s0) / 3600000, t1 = (new Date(opt.y, opt.m, 1).getTime() - s0) / 3600000
  const nD = Math.round((t1 - t0) / 24)
  const cw = Math.max(19, ((opt.w || 1240) - LBL - 2) / nD)
  const W = LBL + nD * cw, Ht = HD + lanes.length * ROW + 1
  _clipR = W
  const X = h => LBL + (h - t0) / 24 * cw
  let s = `<svg id="evsvg" width="${W}" height="${Ht}" viewBox="0 0 ${W} ${Ht}" style="font-family:inherit">`
    + `<style>#evsvg g[data-ev]:hover rect{stroke:var(--chart-ink);stroke-width:2}</style>`
  for (let i = 0; i < nD; i++) {
    const x = LBL + i * cw, dt = new Date(opt.y, opt.m - 1, 1 + i), dow = dt.getDay()
    if (dow === 0 || dow === 6) s += `<rect x="${x}" y="${HD}" width="${cw}" height="${Ht - HD}" fill="var(--chart-weekend)"/>`
    s += `<line x1="${x}" x2="${x}" y1="15" y2="${Ht}" stroke="var(--chart-grid)" stroke-dasharray="3 4"/>`
      + `<text x="${x + cw / 2}" y="${HD - 20}" text-anchor="middle" font-size="11" fill="${dow === 6 ? 'var(--info)' : dow === 0 ? 'var(--bad)' : 'var(--chart-ink)'}">${dt.getDate()}</text>`
    if (cw >= 22) s += `<text x="${x + cw / 2}" y="${HD - 7}" text-anchor="middle" font-size="9" fill="var(--chart-text)">${WD[dow]}</text>`
  }
  lanes.forEach((l, i) => { const y = HD + i * ROW
    s += `<rect x="0" y="${y}" width="${LBL}" height="${ROW}" fill="var(--chart-paper)"/><line x1="0" x2="${W}" y1="${y + ROW}" y2="${y + ROW}" stroke="var(--chart-grid)" stroke-dasharray="3 4"/><text x="${LBL - 8}" y="${y + ROW / 2 + 4}" text-anchor="end" font-size="10.5" fill="var(--chart-text)">${l.label}</text>` })
  s += `<line x1="${LBL}" x2="${LBL}" y1="0" y2="${Ht}" stroke="var(--chart-grid)" stroke-dasharray="3 4"/>`
  ;(evs || []).forEach(ev => { const i = li[ev.lane]; if (i == null || ev.end <= t0 || ev.start >= t1) return
    const a = Math.max(ev.start, t0), b = Math.min(ev.end, t1), x = X(a), w = Math.max(3, X(b) - x)
    s += `<g data-ev="${ev.i}" style="cursor:pointer">` + bar({ kind: 'maint', lane: ev.lane, start: ev.start, end: ev.end, rec: ev.rec, note: ev.reason, batch: 'Event' },
      x, w, HD + i * ROW, 1, false, !!ev.lab, {}, ev.lab ? ' ' + (ev.reason || '(내용 미입력)') : '', false, null, ROW) + '</g>' })
  const nh = nowH(H)
  if (nh >= t0 && nh <= t1) { const x = X(nh), bw = 96, bx = Math.max(LBL, Math.min(x - bw / 2, W - bw)), dt = dateAt(H, nh)
    s += `<line x1="${x}" x2="${x}" y1="${HD - 2}" y2="${Ht}" stroke="${C.prodB}" stroke-width="2" pointer-events="none"/><rect x="${bx}" y="0" width="${bw}" height="13" rx="3" fill="${C.prodB}" stroke="var(--chart-ink-line)"/><text x="${bx + bw / 2}" y="9.6" text-anchor="middle" font-size="9" fill="var(--ink-on-tint)">${WD[dt.getDay()]} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}</text>` }
  return s + '</svg>'
}
// ════════ [6] 기본 차트(막대·꺾은선) — 여러 탭에서 공통으로 쓰는 작은 그래프 ════════
function niceMax(v) { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p; const s = n <= 1 ? 1 : n <= 1.5 ? 1.5 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 3 ? 3 : n <= 4 ? 4 : n <= 5 ? 5 : n <= 6 ? 6 : n <= 8 ? 8 : 10; return s * p }
function gridY(h, pad, mx, w, fmt) { let g = ''; for (let i = 0; i <= 2; i++) { const v = mx * i / 2, y = h - 22 - (h - 44) * (i / 2); g += `<line x1="${pad}" x2="${w - 4}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--chart-grid)" stroke-dasharray="3 4"/><text x="${pad - 4}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="8" fill="var(--chart-text)">${fmt ? fmt(v) : (mx < 4 ? +v.toFixed(1) : Math.round(v))}</text>` } return g }   // 최대가 작으면(1·2) 반올림하면 눈금이 '0·1·1'로 겹친다 — 소수 한 자리
// ── 그래프 마무리 — 면은 선 색 그라데이션(위 진하게 → 바닥에서 사라짐), 막대는 아래로 살짝 옅게, 지금 값(끝점)은 테 두른 점 ──
//   id 는 그림마다 새로 — 숨은 탭의 그림이 같은 id 를 먼저 가지면 브라우저가 그쪽을 집어 면이 안 칠해진다
let _gseq = 0
function _fade(col, top, bot) {
  const id = 'vg' + (++_gseq)
  return { id, url: `url(#${id})`, def: `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity="${top}"/><stop offset="1" stop-color="${col}" stop-opacity="${bot}"/></linearGradient>` }
}
const AREA_TOP = 0.30, AREA_BOT = 0.02, BAR_BOT = 1   // 면 위·아래 진하기 · 막대 바닥 진하기 — 막대는 단색(그라데이션은 선 아래 면에만. 현장 2026-12-03: "막대 그라데이션은 좀 오바")
// 끝점 — 옅은 테(반지름 2.5배) + 바탕색 테두리. 선 위 여러 점 가운데 '지금'이 먼저 보인다
function _endDot(x, y, col, r = 3.4, title = '') {
  const cx = (+x).toFixed(1), cy = (+y).toFixed(1)
  return `<circle cx="${cx}" cy="${cy}" r="${(r * 2.5).toFixed(1)}" fill="${col}" opacity="0.15"/>`
    + `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${col}" stroke="var(--chart-paper)" stroke-width="1.8">${title ? `<title>${title}</title>` : ''}</circle>`
}
export function barChart(items, opt = {}) {
  const w = opt.w || 520, h = opt.h || 160, pad = 34
  if (!items.length) return '<div style="color:var(--chart-faint);font-size:12px">데이터 없음</div>'
  const mx = niceMax(Math.max(...items.map(d => d.value), 1)), gw = (w - pad - 10) / items.length, bw = Math.min(36, gw * 0.6)
  const bg = _fade(opt.color || C.accent, 1, BAR_BOT)   // 막대 면 — 단색
  let s = `<svg width="100%" viewBox="0 0 ${w} ${h}" style="max-width:${opt.fill ? '100%' : w + 'px'}"><defs>${bg.def}</defs>` + gridY(h, pad, mx, w, opt.fmt)
  let prev = null   // 바로 앞 값 레이블 {x, y, up}
  items.forEach((d, i) => { const bh = (h - 44) * (d.value / mx), cx = pad + i * gw + gw / 2, x = cx - bw / 2, y = h - 22 - bh
    // bar-rise = 바닥에서 자라는 움직임(index.css). 막대 수가 많으면 지연이 길어지지 않게 상한을 둔다
    const dly = Math.min(i * 22, 300)
    s += `<rect class="bar-rise" style="animation-delay:${dly}ms" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, bh).toFixed(1)}" rx="3" fill="${bg.url}" stroke="var(--chart-ink-line)" stroke-width="1"><title>${d.label}: ${d.value}</title></rect>`
    // 값 레이블 — 0 인 칸은 안 적는다(막대가 없는데 '0' 이 늘어서면 읽을 것만 가린다).
    //   바로 앞 레이블과 옆으로 겹치면 그 레이블 **위** 한 줄로(번갈아 — 셋째는 제자리로 내려와도 둘째와 안 겹친다)
    if (opt.showval && +d.value) { const t = +(+d.value).toFixed(1)
      let ly = y - 3, up = false
      if (prev && !prev.up && cx - prev.x < String(t).length * 5 + 2) { ly = Math.max(8, Math.min(ly, prev.y) - 10); up = true }
      s += `<text x="${cx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="600" fill="var(--chart-ink)">${t}</text>`
      prev = { x: cx, y: ly, up } }
    s += `<text x="${cx.toFixed(1)}" y="${h - 7}" text-anchor="middle" font-size="9" fill="var(--chart-text)">${d.label}</text>` })
  return s + '</svg>'
}
// 월별 총 대기(WIP) — 달마다 실적·월초 계획 두 막대를 **세로**로(현장 2026-10-21: "가로보다 세로가 가독성이 좋다").
//   rows = [{k:'YYYY-MM', h, plan_h, empty}] 1~12월. 기록이 있는 달의 막대 묶음에만 data-k 를 달아 화면이 누른 달을 찾는다(빈 달은 이름만).
export function wipBars(rows, opt = {}) {
  const w = opt.w || 1100, h = opt.h || 230, pad = 40, padT = 18, padB = 28
  if (!rows.length) return ''
  const mx = niceMax(Math.max(1, ...rows.map(r => Math.max(r.h || 0, r.plan_h || 0))))
  const gw = (w - pad - 12) / rows.length, bw = Math.min(30, gw * 0.3), gap = 3
  const Y = v => padT + (h - padT - padB) * (1 - v / mx)
  let s = `<svg width="100%" viewBox="0 0 ${w} ${h}" style="max-width:100%;display:block">`
  for (let i = 0; i <= 4; i++) { const v = mx * i / 4, y = Y(v); s += `<line x1="${pad}" x2="${w - 6}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--chart-grid)" stroke-dasharray="3 4"/><text x="${pad - 5}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="var(--chart-text)">${Math.round(v)}</text>` }
  s += `<text x="${pad - 5}" y="${padT - 7}" text-anchor="end" font-size="9" fill="var(--chart-text)">h</text>`
  const gA = _fade('var(--sky)', 1, BAR_BOT), gP = _fade('var(--pewter)', 0.9, 0.9)   // 실적 · 월초 계획 막대 면 — 단색
  s += `<defs>${gA.def}${gP.def}</defs>`
  rows.forEach((r, i) => {
    const cx = pad + i * gw + gw / 2, lab = (+String(r.k).slice(5)) + '월'
    s += r.empty ? '<g>' : `<g data-k="${r.k}" style="cursor:pointer"><rect x="${(pad + i * gw + 2).toFixed(1)}" y="${padT}" width="${(gw - 4).toFixed(1)}" height="${h - padT - padB}" fill="transparent"/>`
    const bar = (x, v, col, nm, op) => { if (v == null) return
      const y = Y(v), bh = (h - padB) - y
      s += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, bh).toFixed(1)}" rx="2" fill="${col}" fill-opacity="${op}" stroke="var(--chart-ink-line)" stroke-width="1"><title>${lab} ${nm} ${Math.round(v)}h</title></rect>`
      if (Math.round(v)) s += `<text x="${(x + bw / 2).toFixed(1)}" y="${(y - 3).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="var(--chart-ink)">${Math.round(v)}</text>` }
    bar(cx - bw - gap / 2, r.h, gA.url, '실적', 1)
    bar(cx + gap / 2, r.plan_h, gP.url, '월초 계획', 1)
    s += `<text x="${cx.toFixed(1)}" y="${h - 8}" text-anchor="middle" font-size="10.5" font-weight="600" fill="var(--chart-text)">${lab}</text></g>`
  })
  return s + '</svg>'
}
// 꺾은선의 길이(px) — 왼쪽부터 그려지는 움직임에 쓴다.
//   dasharray를 실제 길이에 맞춰야 길이에 상관없이 같은 속도로 그려진다. 넉넉한 상수로 두면
//   짧은 선은 시작하자마자 다 그려지고 남은 시간 동안 아무 일도 안 일어난다.
function _lineLen(P) {
  let d = 0
  for (let i = 1; i < P.length; i++) d += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])
  return Math.max(1, Math.round(d))
}
// 실선에만 붙이는 '왼쪽부터 그려짐' 속성. 점선(계획·관리한계)은 dasharray가 뜻을 가지므로 안 붙인다.
function _draw(P, extra) { return `class="ln-draw" style="--ln-len:${_lineLen(P)}${extra ? ';' + extra : ''}"` }

// 점 배열 → 부드러운 곡선 path(Catmull-Rom→cubic bezier)
function _smooth(P) {
  let d = `M ${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}`
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[i - 1] || P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] || p2
    const c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = p1[1] + (p2[1] - p0[1]) / 6
    const c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = p2[1] - (p3[1] - p1[1]) / 6
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`
  }
  return d
}
// 꺾은선 그래프(여러 계열). keys=[{k,color,name}].
// opt.rightKeys=['SV-90'] → 그 키들은 우측 보조축(스케일 차이가 큰 계열용). opt.smooth=곡선.
export function lineChart(rows, keys, opt = {}) {
  const rightSet = new Set(opt.rightKeys || [])          // 오른쪽 보조축에 그릴 계열 이름 목록
  const hasR = keys.some(k => rightSet.has(k.k))         // 계열 중 하나라도 오른쪽 축을 쓰는지 확인
  const w = opt.w || 520, h = opt.h || 175, pad = 40, padR = hasR ? 40 : 12   // 오른쪽 축이 있으면 오른쪽 여백을 넓게
  if (!rows.length) return '<div style="color:var(--chart-faint);font-size:12px">데이터 없음</div>'   // 데이터가 없으면 안내문만
  // range = 주어진 계열들(ks)의 값 범위[가장 작은 값, 가장 큰 값]를 구한다. 값이 하나도 없으면 [0,1].
  //   pd = 위아래로 조금(12%) 여유를 줘서 선이 그래프 테두리에 붙지 않게 하는 여백
  const range = ks => { const all = []; rows.forEach(r => ks.forEach(k => { const v = r[k.k]; if (v != null) all.push(+v) })); if (!all.length) return [0, 1]; let mx = Math.max(...all), mn = Math.min(...all); const pd = (mx - mn) * 0.12 || Math.abs(mx) * 0.12 || 1; mx += pd; mn = Math.max(0, mn - pd); return [mn, (mx - mn) < 1e-9 ? mn + 1 : mx] }
  const lkeys = keys.filter(k => !rightSet.has(k.k)), rkeys = keys.filter(k => rightSet.has(k.k))   // 왼쪽 축 계열 / 오른쪽 축 계열로 나눔
  const [lmn, lmx] = range(lkeys.length ? lkeys : keys); const lspan = lmx - lmn   // 왼쪽 축의 최소·최대·폭
  const [rmn, rmx] = rkeys.length ? range(rkeys) : [0, 1]; const rspan = rmx - rmn // 오른쪽 축의 최소·최대·폭(없으면 0~1)
  // X() = 몇 번째 데이터인지(i)를 화면 가로좌표(px)로 바꾼다. 데이터가 1개뿐이면 한가운데.
  const X = i => pad + (w - pad - padR) * (rows.length < 2 ? 0.5 : i / (rows.length - 1))
  // LY()/RY() = 값을 세로좌표(px)로 바꾼다(왼쪽 축용 / 오른쪽 축용). 값이 클수록 위(=y가 작아짐).
  const LY = v => h - 22 - (h - 44) * ((v - lmn) / lspan), RY = v => h - 22 - (h - 44) * ((v - rmn) / rspan)
  // 눈금 숫자 표기: 100 이상은 정수, 10 이상은 소수 첫째, 그보다 작으면 소수 둘째 자리까지
  const fmt = v => Math.abs(v) >= 100 ? Math.round(v) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2)
  const rcol = (rkeys[0] && rkeys[0].color) || C.prodB   // 오른쪽 축 옆 색 네모(첫 보조축 계열 색) — 눈금 숫자는 축 글씨 토큰으로 쓴다
  let s = `<svg width="100%" viewBox="0 0 ${w} ${h}" style="max-width:${opt.fill ? '100%' : w + 'px'}">`
  // 왼쪽 축 가로 격자선 3줄(아래·가운데·위)과 그 눈금 숫자
  for (let i = 0; i <= 2; i++) { const v = lmn + lspan * i / 2, y = LY(v); s += `<line x1="${pad}" x2="${w - padR}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--chart-grid)" stroke-dasharray="3 4"/><text x="${pad - 4}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="8" fill="var(--chart-text)">${fmt(v)}</text>` }
  // 오른쪽 보조축을 쓰는 계열이 있을 때만, 오른쪽에도 눈금 숫자 3개를 적는다(격자선은 왼쪽 것과 공유)
  if (rkeys.length) { for (let i = 0; i <= 2; i++) { const v = rmn + rspan * i / 2, y = RY(v); s += `<text x="${(w - padR + 4).toFixed(1)}" y="${(y + 3).toFixed(1)}" font-size="8" fill="var(--chart-text)">${fmt(v)}</text>` }
  }
    // 어느 계열이 오른쪽 축을 쓰는지는 글로 적지 않는다 — 현장이 안다. 눈금 옆에 색 네모를 띄우면 이름 없는 데이터 점처럼 읽혀 그것도 두지 않는다
  keys.forEach(k => { const Yf = rightSet.has(k.k) ? RY : LY   // 계열(선)을 하나씩 그린다 — 이 계열이 쓸 세로좌표 변환 함수를 고른다
    if (opt.areaKey === k.k) {                                 // 이 계열 아래를 옅은 단색 면으로 채운다 — 누적처럼 '쌓여 가는 양'은 아래를 채우면 흐름이 한 덩어리로 읽힌다
      const _P = rows.map((r, i) => r[k.k] != null ? [X(i), Yf(+r[k.k])] : null).filter(Boolean)
      const _g = _fade(k.color, AREA_TOP, AREA_BOT)   // 면 — 선 색이 위에서 진하고 바닥에서 사라진다
      if (_P.length > 1) s += `<defs>${_g.def}</defs><path d="M ${_P[0][0].toFixed(1)} ${(h - 22).toFixed(1)} `
        + _P.map(p2 => 'L ' + p2[0].toFixed(1) + ' ' + p2[1].toFixed(1)).join(' ')
        + ` L ${_P[_P.length - 1][0].toFixed(1)} ${(h - 22).toFixed(1)} Z" fill="${_g.url}"/>`
    }
    // 그 계열의 점 목록을 만든다(값이 비어 있는 항목은 null로 뒀다가 filter로 걸러냄)
    const P = rows.map((r, i) => r[k.k] != null ? [X(i), Yf(+r[k.k])] : null).filter(Boolean)
    // 곡선 옵션이 켜져 있고 점이 3개 이상이면 부드러운 곡선(<path>)으로
    if (opt.smooth && P.length > 2) s += `<path d="${_smooth(P)}" fill="none" stroke="${k.color}" stroke-width="2.5" ${_draw(P)}/>`
    // 아니면 점을 직선으로 이은 꺾은선(<polyline>)으로
    else s += `<polyline points="${P.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}" fill="none" stroke="${k.color}" stroke-width="${k.dim ? 1.9 : 2.5}"${k.dim ? ' stroke-dasharray="5 3"' : ''} ${_draw(P)}/>`   // dim 계열은 색으로 옅게(호출 쪽이 흐린 색을 넘긴다) — 투명도로 낮추면 격자선보다 옅어져 묻힌다
    // 선 위에 값 표시용 작은 동그라미 — 값이 있는 항목에만 찍는다(마우스를 올리면 값이 뜸)
    rows.forEach((r, i) => { if (r[k.k] != null) s += `<circle cx="${X(i).toFixed(1)}" cy="${Yf(+r[k.k]).toFixed(1)}" r="${k.dim ? 1.6 : (opt.smooth ? 2 : 2.5)}" fill="${k.color}" stroke="var(--chart-ink-line)" stroke-width="1"><title>${r.label} ${k.name}: ${r[k.k]}</title></circle>` })
    if (opt.areaKey === k.k && P.length) s += _endDot(P[P.length - 1][0], P[P.length - 1][1], k.color) })   // 면을 칠한 계열은 지금 값을 끝점으로
  // 가로축 이름표 — 항목이 많으면 글자가 겹치므로 최대 8개만 보이도록 일정 간격으로 건너뛰며 쓴다.
  //   양 끝 이름표는 가운데 정렬하면 그림 밖으로 삐져나가 잘리므로 안쪽으로 붙여 쓴다.
  //   해는 1월과 첫 칸에만 적는다(axisShort) — 두 해에 걸친 달력에서 '25년1월'이 여덟 개 늘어서면
  //   서로 닿는다. 어느 해인지는 바로 앞의 1월이 말해 준다.
  const _sh = axisShort(rows)
  rows.forEach((r, i) => { if (i % Math.ceil(rows.length / 8 || 1) === 0) {
    const an = i === 0 ? 'start' : i === rows.length - 1 ? 'end' : 'middle'
    const xx = i === 0 ? X(i) - 12 : i === rows.length - 1 ? X(i) + 6 : X(i)
    s += `<text x="${xx.toFixed(1)}" y="${h - 6}" text-anchor="${an}" font-size="9" fill="var(--chart-text)">${_sh[i]}</text>` } })
  // 범례 — 계열마다 색 네모+이름을 왼쪽부터 60px 간격으로(lx = 다음 범례를 놓을 가로좌표)
  let lx = pad; keys.forEach(k => { const nm = k.name
    s += `<rect x="${lx}" y="3" width="10" height="10" fill="${k.color}" stroke="var(--chart-ink-line)" stroke-width="1"/><text x="${lx + 13}" y="12" font-size="10" fill="var(--chart-text)">${nm}</text>`
    lx += 13 + nm.length * 6.2 + 12 })   // 이름 길이만큼 띄운다 — 고정 간격이면 긴 이름이 다음 범례와 겹친다
  return s + '</svg>'
}
// 공정 데이터 › 태그 탭 — 태그 하나의 최근 값(10분 평균 · 빈 칸에서는 선을 끊는다). 선 하나와 눈금뿐이고 점·값 글자는 없다 —
//   값은 화면이 그림 위 한 줄로 말한다(마우스가 가리키는 칸). t0 = 첫 칸의 시각('YYYY-MM-DD HH:MM'), stepMin = 칸 간격(분).
//   돌려주는 것: {svg, x0, x1, w} — x0·x1 = 첫·마지막 칸의 가로 자리(그림 좌표, 마우스 → 칸 번호)
export function tagSeriesSVG(vals, t0, stepMin = 10, opt = {}) {
  const w = opt.w || 960, h = opt.h || 260, padL = 54, padR = 16, padT = 12, padB = 28
  const n = (vals || []).length, xs = (vals || []).filter(v => v != null)
  const x0 = padL, x1 = w - padR
  if (!n || !xs.length) return { svg: '<div style="color:var(--chart-faint);font-size:12px">값 없음</div>', x0, x1, w }
  let mn = Math.min(...xs), mx = Math.max(...xs); const pd = (mx - mn) * 0.08 || Math.abs(mx) * 0.08 || 1; mn -= pd; mx += pd
  const X = i => x0 + (x1 - x0) * (n < 2 ? 0.5 : i / (n - 1)), Y = v => padT + (h - padT - padB) * (1 - (v - mn) / (mx - mn))
  const fmt = v => Math.abs(v) >= 100 ? String(Math.round(v)) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2)
  let s = `<svg width="100%" viewBox="0 0 ${w} ${h}" style="display:block">`
  for (let k = 0; k <= 4; k++) { const v = mn + (mx - mn) * k / 4, y = Y(v).toFixed(1)
    s += `<line x1="${x0}" x2="${x1}" y1="${y}" y2="${y}" stroke="var(--chart-grid)" stroke-dasharray="3 4"/><text x="${x0 - 6}" y="${(+y + 3).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--chart-text)">${fmt(v)}</text>` }
  // 시각 눈금 — 1·3·6·12시간·1·2·5·7일 중 여덟 개 안으로 드는 간격, 그 지역 자정에 맞춘다. 자정은 날짜(M/D), 그 밖은 시(HH:00)
  const T0 = new Date(String(t0 || '').replace(' ', 'T')).getTime(), span = (n - 1) * stepMin * 60e3
  if (isFinite(T0) && span > 0) {
    const HR = 3600e3, tk = [1, 3, 6, 12, 24, 48, 120, 168].map(x => x * HR).find(x => span / x <= 8) || 168 * HR
    const d0 = new Date(T0); d0.setHours(0, 0, 0, 0)
    for (let t = d0.getTime(); t <= T0 + span; t += tk) { if (t < T0) continue
      const xx = X((t - T0) / (stepMin * 60e3)), dt = new Date(t), mid = dt.getHours() === 0 && dt.getMinutes() === 0
      s += `<line x1="${xx.toFixed(1)}" x2="${xx.toFixed(1)}" y1="${padT}" y2="${h - padB}" stroke="var(--chart-grid)" stroke-dasharray="${mid ? '' : '2 5'}"/>`
        + `<text x="${xx.toFixed(1)}" y="${h - 9}" text-anchor="middle" font-size="10" fill="var(--chart-text)">${mid ? `${dt.getMonth() + 1}/${dt.getDate()}` : String(dt.getHours()).padStart(2, '0') + ':00'}</text>` }
  }
  let d = '', pen = false, last = -1
  vals.forEach((v, i) => { if (v == null) { pen = false; return }
    d += (pen ? ' L ' : ' M ') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1); pen = true; last = i })
  // 면 — 값이 끊긴 곳마다 따로 칠한다(끊긴 자리를 면이 이어 붙이면 없던 값이 있는 것처럼 보인다)
  const tg = _fade(C.accent, 0.22, 0.01); let seg = [], area = ''
  const flush = () => { if (seg.length > 1) area += `M ${seg[0][0].toFixed(1)} ${(h - padB).toFixed(1)} ` + seg.map(p => `L ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ') + ` L ${seg[seg.length - 1][0].toFixed(1)} ${(h - padB).toFixed(1)} Z `; seg = [] }
  vals.forEach((v, i) => { if (v == null) flush(); else seg.push([X(i), Y(v)]) }); flush()
  if (area) s += `<defs>${tg.def}</defs><path d="${area.trim()}" fill="${tg.url}"/>`
  s += `<path d="${d.trim()}" fill="none" stroke="${C.accent}" stroke-width="1.8" stroke-linejoin="round"/>`
  if (last >= 0) s += _endDot(X(last), Y(vals[last]), C.accent, 3)
  return { svg: s + '</svg>', x0, x1, w }
}
// ════════ [7] 원재료 재고 그래프 — 원재료 탭의 재고 막대·재고 추이 그래프 ════════
// 원재료 재고 막대(현재고 vs 안전/주의) — 표 셀 인라인용. 원재료 재고 표의 한 칸에 작게 들어가는 미니 막대.
// mat = 원재료 1종의 정보(mat.stock=현재고, mat.safety=안전재고, mat.warn=주의재고, mat.light=신호등 색)
export function stockBar(mat, w = 180) {   // w = 막대 폭(px)
  // h를 막대(10px)보다 넉넉히 잡는다 — 구간 눈금을 **막대 아래에** 두려면 그만큼 자리가 필요하다.
  //   눈금이 막대에 1px이라도 걸치면 막대 위로 삐져나온 것처럼 보인다.
  const h = 19, mx = Math.max(mat.warn * 1.25, mat.stock * 1.05, 1)   // h=막대 칸 높이(px), mx=가로축 최댓값(주의선·현재고보다 조금 크게)
  const X = v => (w - 2) * Math.min(1, v / mx)   // 재고량을 막대 안의 가로좌표(px)로 바꾼다(최댓값을 넘으면 끝에 붙임)
  const col = { green: C.good, amber: C.warn, red: C.bad }[mat.light]   // 신호등 색(초록/주황/빨강)을 실제 색값으로
  // 바닥을 **구간 띠**로 깐다 — 부족(빨강)·주의(주황)·안전(회색)이 자리로 보이면, 현재고 막대가
  //   '어느 구간까지 와 있나'로 읽힌다. 관리선을 막대 위에 얹으면 막대가 그 선을 가려 잘 안 보인다.
  const uid = 'sb' + String(mat.id || mat.name || '').replace(/[^a-z0-9]/gi, '')
  const bx = 1, by = 2, bh = 11, bw = w - 2, tickY = by + bh + 2   // tickY = 눈금이 시작하는 세로 위치(막대 아래)
  let s = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="vertical-align:middle">`
    + `<defs><clipPath id="${uid}c"><rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="${bh / 2}"/></clipPath>`
    + `</defs>`
    + `<g clip-path="url(#${uid}c)">`
    + `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="var(--chart-grid)"/>`
    + `<rect x="${bx}" y="${by}" width="${X(mat.warn).toFixed(1)}" height="${bh}" fill="var(--warn-bg)"/>`
    + `<rect x="${bx}" y="${by}" width="${X(mat.safety).toFixed(1)}" height="${bh}" fill="var(--bad-bg)"/>`
    // 현재고 — 알약 모양(단색. 결·광택은 두지 않는다). 차오르는 움직임은 두지 않는다(창고 탭 등장이 끊겨 보였다 — 재고 추이 그래프와 같은 이유)
    + `<rect x="${bx}" y="${by}" width="${X(mat.stock).toFixed(1)}" height="${bh}" rx="${bh / 2}" fill="${col}" stroke="var(--chart-ink-line)" stroke-width="1"/>`
    + `</g>`
    // 구간 경계는 짧은 눈금으로 아래쪽에만 — 막대를 가로지르지 않아 값이 가려지지 않는다
    + `<line x1="${X(mat.safety).toFixed(1)}" x2="${X(mat.safety).toFixed(1)}" y1="${tickY}" y2="${h}" stroke="${C.bad}" stroke-width="1.6"/>`
    + `<line x1="${X(mat.warn).toFixed(1)}" x2="${X(mat.warn).toFixed(1)}" y1="${tickY}" y2="${h}" stroke="${C.warn}" stroke-width="1.6"/>`
    + `<title>현재 ${mat.stock} · 주의 ${mat.warn} · 부족 ${mat.safety}</title>`
  return s + '</svg>'
}
// 원재료 하나(mat)의 재고 추이 큰 그래프 — 원재료 탭 '재고 추이', 원재료 상세 모달에서 쓴다.
// 과거(실선) → 미래(점선) + 안전/주의선 + 오늘선.
// 시각(h)을 '9/3' 형태로 — 발주·입고 표시에 날짜를 같이 적어야 언제인지 바로 안다
const mdOf = (H, h) => { const d = dateAt(H, h); return `${d.getMonth() + 1}/${d.getDate()}` }
export function whChart(H, mat, opt = {}) {
  // padL/padR = 좌·우 여백(px, 왼쪽은 눈금 숫자 자리), padT/padB = 위·아래 여백(px, 아래는 월 이름표 자리)
  //   compact = 여러 개를 한 화면에 늘어놓을 때(재고 추이 탭) 쓰는 낮은 판형 · w·h = 칸 크기대로 그릴 때(글자 크기는 그대로)
  //   noLegend = 맨 위 범례 줄을 빼고 그 자리만큼 그림을 키운다(여러 장을 늘어놓는 화면은 카드 머리에 한 번 적는다)
  const w = opt.w || 660, h = opt.h || (opt.compact ? 166 : 232), padL = 46, padR = 14, padT = opt.noLegend ? 20 : opt.compact ? 34 : 46, padB = 22
  const td = H.today_h                  // 오늘이 데이터 시작일로부터 몇 시간째인지
  const Sall = mat.series || []         // 재고 추이 점 목록 [[시각(h), 재고량], ...]
  if (Sall.length < 2) return '<div style="color:var(--chart-faint);font-size:12px">추이 데이터 없음</div>'   // 점이 2개도 안 되면 선을 못 그림
  // 최근 75일 + 미래 투영만 본다 — 연초 대량 입고까지 넣으면 그 값이 y축을 지배해 현재 저재고가 바닥에 눌려 보인다
  let S = Sall.filter(p => p[0] >= td - 75 * 24)   // 오늘로부터 75일 전보다 최근인 점만 남긴다(p[0]=그 점의 시각)
  if (S.length < 2) S = Sall                       // 그렇게 걸렀더니 점이 너무 적으면 그냥 전체를 쓴다
  const x0 = S[0][0], x1 = S[S.length - 1][0], xs = (x1 - x0) || 1   // 가로축의 시작 시각·끝 시각·전체 길이
  const maxv = Math.max(mat.warn, ...S.map(p => p[1])) * 1.14        // 세로축 최댓값(주의선과 최대 재고보다 14% 여유)
  const X = hh => padL + (w - padL - padR) * ((hh - x0) / xs)        // 시각(h)을 화면 가로좌표(px)로
  const Y = v => h - padB - (h - padT - padB) * (Math.max(0, v) / maxv)   // 재고량을 세로좌표(px)로(음수는 0 취급)
  let s = `<svg width="100%" viewBox="0 0 ${w} ${h}" style="max-width:${w}px">`
  // 가로 격자선 3줄 + 왼쪽 눈금 숫자
  for (let i = 0; i <= 2; i++) { const v = maxv * i / 2, y = Y(v); s += `<line x1="${padL}" x2="${w - padR}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--chart-grid)" stroke-dasharray="3 4"/><text x="${padL - 4}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="8" fill="var(--chart-text)">${Math.round(v)}</text>` }
  // 달 경계마다 세로선 + 월 이름표(mh = 그 달이 시작하는 시각, i = 몇 번째 달인지).
  // 그릴 화면 범위 밖(왼쪽/오른쪽)으로 벗어난 달 경계선은 그리지 않고 건너뛴다
  H.ms.forEach((mh, i) => { if (mh < x0 - 1 || mh > x1 + 1) return; const x = X(mh); s += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${padT}" y2="${h - padB}" stroke="var(--chart-grid)" stroke-dasharray="3 4"/>`; if (H.month_labels[i]) s += `<text x="${(x + 2).toFixed(1)}" y="${h - padB + 12}" font-size="8.5" fill="var(--chart-text)">${H.month_labels[i]}</text>` })
  // 관리 기준은 선이 아니라 **구간 띠**로 깐다 — 선은 넘었는지 아닌지만 말하지만, 띠는 지금 어느
  //   구간에 있고 다음 구간까지 얼마나 남았는지가 한눈에 보인다. 색은 아주 옅게(선 그래프가 주인공).
  const yWarn = Y(mat.warn), ySafe = Y(mat.safety), yBot = h - padB, xL = padL, xW = w - padR - padL
  s += `<rect x="${xL}" y="${ySafe.toFixed(1)}" width="${xW.toFixed(1)}" height="${Math.max(0, yBot - ySafe).toFixed(1)}" fill="var(--bad-bg)" opacity="0.55"/>`
    + `<rect x="${xL}" y="${yWarn.toFixed(1)}" width="${xW.toFixed(1)}" height="${Math.max(0, ySafe - yWarn).toFixed(1)}" fill="var(--warn-bg)" opacity="0.55"/>`
    + `<line x1="${xL}" x2="${w - padR}" y1="${ySafe.toFixed(1)}" y2="${ySafe.toFixed(1)}" stroke="${C.bad}" stroke-width="1" opacity="0.5"/>`
    + `<line x1="${xL}" x2="${w - padR}" y1="${yWarn.toFixed(1)}" y2="${yWarn.toFixed(1)}" stroke="${C.warn}" stroke-width="1" opacity="0.5"/>`
  // 구간 이름표는 왼쪽 눈금 위에 알약 모양으로 — 오른쪽 끝에 두면 발주·입고 표시와 겹친다
  //   이름표는 **자기 구간 안**에 놓는다 — 선 위에 얹으면 선이 글자를 관통하고, 무턱대고 아래에
  //   놓으면 바로 밑의 다른 구간선을 가로지른다(주의 이름표가 부족선을 밟던 자리).
  const pill = (y, col, tcol, txt, below) => {   // col=알약 면(파스텔) · tcol=글씨(틴트 위에서 읽히는 시맨틱 토큰)
    const hg = 15, tw = _textW(txt, 10) + 13
    let top = below ? y + 3 : y - hg - 3            // below=자기 선 아래 구간에 / 아니면 위 구간에
    if (top < padT + 1) top = y + 3                 // 위에 자리가 없으면 아래로
    if (top + hg > yBot - 1) top = y - hg - 3       // 아래에 자리가 없으면 위로
    // 바탕을 한 겹 깔아 뒤의 격자선이 글자를 지나가지 않게 한다(알약은 반투명이라 그냥 두면 비친다)
    return `<rect x="${(xL + 3).toFixed(1)}" y="${top.toFixed(1)}" width="${tw.toFixed(1)}" height="${hg}" rx="${hg / 2}" fill="var(--chart-paper)"/>`
      + `<rect x="${(xL + 3).toFixed(1)}" y="${top.toFixed(1)}" width="${tw.toFixed(1)}" height="${hg}" rx="${hg / 2}" fill="${col}" opacity="0.19"/>`
      + `<text x="${(xL + 9.5).toFixed(1)}" y="${(top + hg / 2 + 3.6).toFixed(1)}" font-size="10" font-weight="700" fill="${tcol}">${txt}</text>` }
  s += pill(yWarn, C.warn, 'var(--warn)', `주의 ${mat.warn}`, false) + pill(ySafe, C.bad, 'var(--bad)', `부족 ${mat.safety}`, true)
  const past = S.filter(p => p[0] <= td), fut = S.filter(p => p[0] >= td)   // 오늘 이전 점들(실선용) / 오늘 이후 점들(점선용)
  // 오늘 시점 값을 보간해 실선·점선이 빨간 '오늘'선에서 만나게(끊김 방지)
  if (td > x0 && td < x1) { let tdv = null   // 오늘이 그래프 기간 한가운데 있을 때만 필요한 처리. tdv = 오늘 시점의 재고 추정값
    // 오늘을 사이에 끼고 있는 두 점(a, b)을 찾아, 그 사이를 비율(t)로 나눠 오늘 값을 추정한다
    for (let i = 0; i < S.length - 1; i++) { if (S[i][0] <= td && S[i + 1][0] >= td) { const a = S[i], b = S[i + 1], t = (td - a[0]) / ((b[0] - a[0]) || 1); tdv = a[1] + (b[1] - a[1]) * t; break } }
    // 추정에 성공했으면, 과거 선의 끝과 미래 선의 시작에 '오늘 점'을 각각 끼워 넣어 두 선이 오늘선에서 맞닿게 한다
    if (tdv != null) { if (past.length && past[past.length - 1][0] < td) past.push([td, tdv]); if (fut.length && fut[0][0] > td) fut.unshift([td, tdv]) } }
  // 지나온 구간은 면적으로 채운다 — 선 하나보다 '얼마나 남아 있었나'가 덩어리로 읽힌다.
  //   미래 구간은 같은 면적을 빗금으로 채워 **추정이라는 것이 색이 아니라 질감으로** 구분되게 한다.
  const uid = 'wh' + String(mat.id || mat.name || '').replace(/[^a-z0-9]/gi, '')
  s += `<defs><pattern id="${uid}h" width="6" height="6" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">`
    + `<line x1="0" y1="0" x2="0" y2="6" stroke="${C.accent}" stroke-width="1.6" opacity="0.22"/></pattern></defs>`
  const areaOf = pts => pts.length < 2 ? '' : `M ${X(pts[0][0]).toFixed(1)} ${yBot.toFixed(1)} `
    + pts.map(p => `L ${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join(' ')
    + ` L ${X(pts[pts.length - 1][0]).toFixed(1)} ${yBot.toFixed(1)} Z`
  const wg = _fade(C.accent, AREA_TOP, AREA_BOT)   // 지나온 재고 면 — 선 색이 위에서 진하고 바닥에서 사라진다
  if (past.length > 1) s += `<defs>${wg.def}</defs><path d="${areaOf(past)}" fill="${wg.url}"/>`
  if (fut.length > 1) s += `<path d="${areaOf(fut)}" fill="url(#${uid}h)"/>`
  // 과거=실선(점이 2개 이상일 때만). 선을 그려 나가는 움직임(ln-draw)은 두지 않는다 — 창고 탭은 이 그래프가 원재료마다 한 장씩 서서,
  //   떠오르는 등장과 겹치면 매 프레임 그래프 전체를 다시 그려 화면이 끊겨 보였다(현장: "창고에 들어가면 유독 랙 걸리듯")
  if (past.length > 1) s += `<polyline points="${past.map(p => X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join(' ')}" fill="none" stroke="${C.accent}" stroke-width="2.7" stroke-linejoin="round" stroke-linecap="round"/>`
  if (fut.length > 1) s += `<polyline points="${fut.map(p => X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join(' ')}" fill="none" stroke="${C.accent}" stroke-width="2.1" stroke-dasharray="5 3" opacity="0.6"/>`   // 미래=점선(계획 소비·입고 반영)
  // 오늘이 그래프 기간 안에 들어오면 빨간 '오늘' 세로선을 긋는다
  if (td >= x0 && td <= x1) { const x = X(td); s += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${padT}" y2="${h - padB}" stroke="${C.prodB}" stroke-width="1.5"/><text x="${x.toFixed(1)}" y="${padT - 3}" text-anchor="middle" font-size="8.5" fill="var(--warn)">오늘</text>` }
  // 현재고 강조 — 카드 신호등 색과 같은 점 + 값(카드 재고값과 정확히 일치)
  // 오늘이 기간 안일 때만. cx·cy = 오늘·현재고 위치의 화면 좌표, dc = 신호등 색(없으면 기본 파랑)
  if (td >= x0 && td <= x1) { const cx = X(td), cy = Y(mat.stock), dc = { green: C.good, amber: C.warn, red: C.bad }[mat.light] || C.accent
    const dcT = { green: 'var(--good)', amber: 'var(--warn)', red: 'var(--bad)' }[mat.light] || 'var(--info)'   // 글씨는 면 색이 아니라 시맨틱 글씨 토큰(파스텔은 크림 위에서 안 읽힌다)
    s += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="9" fill="${dc}" opacity="0.16"/>`
      + `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4.2" fill="${dc}" stroke="var(--chart-paper)" stroke-width="2"/><text x="${(cx + (cx > w - padR - 46 ? -7 : 7)).toFixed(1)}" y="${(cy - 6).toFixed(1)}"${cx > w - padR - 46 ? ' text-anchor="end"' : ''} font-size="10.5" font-weight="800" fill="${dcT}">${Math.round(mat.stock).toLocaleString()}</text>` }   // 오늘이 오른쪽 끝이면 값을 점 왼쪽에(오른쪽에 두면 그림 끝에서 잘렸다)
  // 발주·입고 시점 — 발주(주황)에서 납기만큼 지난 뒤 입고(초록)로 재고가 반등한다
  const sched = (mat.reorder && mat.reorder.schedule) || []
  const leadH = ((mat.reorder && mat.reorder.lead) || 0) * 24     // 납기(일) → 시간
  sched.forEach(o => {   // o = 발주 1건
    if (o.arrive_h == null) return
    const oh = o.arrive_h - leadH                                  // 발주해야 하는 시각 = 입고 예정 − 납기
    if (oh >= x0 && oh <= x1) {                                    // 발주 시점 — 주황 세로선
      const ox = X(oh), oc = o.urgent ? C.bad : C.warn, ocT = o.urgent ? 'var(--bad)' : 'var(--warn)'   // 깃발은 면 색, 글씨는 시맨틱 글씨 토큰
      // 발주는 '해야 하는 일' — 세로 점선 대신 아래쪽 기준선에 꽂힌 깃발로 둔다(추이선을 가리지 않는다)
      s += `<line x1="${ox.toFixed(1)}" x2="${ox.toFixed(1)}" y1="${(padT + 7).toFixed(1)}" y2="${h - padB}" stroke="${oc}" stroke-width="1" opacity="0.28"/>`
        + `<path d="M ${ox.toFixed(1)} ${(yBot - 1).toFixed(1)} l 0 -13 l 9 3.6 l -9 3.6 z" fill="${oc}"/>`
        // 라벨은 선 '왼쪽'에 붙인다 — 입고 라벨은 오른쪽에 붙어서, 두 선이 가까워도 글자가 안 겹친다.
        //   다만 선이 그림 왼쪽 끝에 가까우면 왼쪽에 쓸 자리가 없어 글자가 잘리므로 그때만 오른쪽으로 넘긴다.
        + (() => { const flip = ox - 4 - 34 < padL, tx = (flip ? ox + 4 : ox - 4).toFixed(1), an = flip ? 'start' : 'end'
            return `<text x="${tx}" y="${(padT + 7).toFixed(1)}" text-anchor="${an}" font-size="10" font-weight="700" fill="${ocT}">발주</text>`
              + `<text x="${tx}" y="${(padT + 19).toFixed(1)}" text-anchor="${an}" font-size="9.5" font-weight="600" fill="${ocT}">${mdOf(H, oh)}</text>` })()
    }
    if (o.arrive_h >= x0 && o.arrive_h <= x1) {                    // 입고 시점 — 초록 세로선
      const ax = X(o.arrive_h)
      // 입고는 '재고가 올라가는 사건' — 위로 향한 화살촉으로 표시해 반등 지점이 눈에 걸리게
      s += `<line x1="${ax.toFixed(1)}" x2="${ax.toFixed(1)}" y1="${(padT + 7).toFixed(1)}" y2="${h - padB}" stroke="${C.good}" stroke-width="1" opacity="0.22"/>`
        + `<path d="M ${ax.toFixed(1)} ${(yBot - 13).toFixed(1)} l 4.6 8 l -9.2 0 z" fill="${C.good}"/>`
        + (() => { const flip = ax + 4 + 34 > w - padR, tx = (flip ? ax - 4 : ax + 4).toFixed(1), an = flip ? 'end' : 'start'
            return `<text x="${tx}" y="${(padT + 7).toFixed(1)}" text-anchor="${an}" font-size="10" font-weight="700" fill="var(--good)">입고</text>`
              + `<text x="${tx}" y="${(padT + 19).toFixed(1)}" text-anchor="${an}" font-size="9.5" font-weight="600" fill="var(--good)">${mdOf(H, o.arrive_h)}</text>` })()
    }
  })
  if (!opt.noLegend) s += `<text x="${padL}" y="10" font-size="9" fill="var(--chart-text)">재고(${mat.unit}) · 채움=실적 · 빗금=예상 · ▶깃발=발주 · ▲=입고 · 띠=주의/부족 구간</text>`
  return s + '</svg>'
}
// 월 성적표용 레이더(오각형) 차트 — axes=[{label}], series=[{name,color,values:[0~10]}]
//   **면적으로 우열을 읽게 만들지 않는다.** 축 순서만 바꿔도 면적이 달라지므로, 이 그림은
//   '어느 축이 무너졌나'를 보는 용도이고 판단 근거는 옆에 놓는 값 표다(화면이 그렇게 배치한다).
//   눈금은 0~10 다섯 칸 고정 — 계열마다 축척이 달라지면 겹쳐 그린 두 달을 견줄 수 없다.
export function radarChart(axes, series, opt = {}) {
  const size = opt.size || 300, cx = size / 2, cy = size / 2 + 4, R = size * 0.30, n = axes.length
  if (!n) return ''
  const ang = i => -Math.PI / 2 + i * 2 * Math.PI / n            // 첫 축을 12시 방향에 두고 시계방향으로
  const pt = (i, v) => [cx + R * (v / 10) * Math.cos(ang(i)), cy + R * (v / 10) * Math.sin(ang(i))]
  // 폭을 100%로 두면 가운데 정렬(flex) 안에서 0으로 눌린다 — 고정 크기 그림이라 값으로 준다
  let s = `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="max-width:100%;overflow:visible">`
  for (let g = 2; g <= 10; g += 2) {                              // 눈금 오각형 5겹
    const pts = axes.map((_, i) => pt(i, g).map(v => v.toFixed(1)).join(',')).join(' ')
    // 바깥 테두리만 아주 옅게 채워 '판' 위에 얹힌 느낌을 낸다 — 기울이지는 않는다(뒤쪽 축이 작아 보여 점수가 왜곡된다)
    s += `<polygon points="${pts}" fill="${g === 10 ? 'var(--chart-grid)' : 'none'}" fill-opacity="${g === 10 ? 0.07 : 0}" stroke="var(--chart-grid)" stroke-width="${g === 10 ? 1.2 : 0.8}"/>`
  }
  // 이름표 글씨는 그림 크기에 따라 줄인다 — 작은 레이더에 같은 크기로 쓰면 글자가 그림 밖으로 나간다.
  const lfs = Math.max(8.5, Math.min(11, size / 28))
  axes.forEach((a, i) => {                                        // 축 선 + 이름표
    const [x, y] = pt(i, 10), [lx0, ly] = pt(i, 11.7)   // 이름표는 바깥 눈금보다 살짝 밖 — 더 밀면 그림 밖으로 나간다
    const an = Math.abs(lx0 - cx) < 6 ? 'middle' : (lx0 > cx ? 'start' : 'end')
    const tw = _textW(a.label, lfs)
    // 그림 안으로 밀어 넣는다 — 왼쪽 끝 이름표가 잘리던 자리(작은 레이더의 '병목 가동')
    const lx = an === 'end' ? Math.max(lx0, tw + 2) : an === 'start' ? Math.min(lx0, size - tw - 2) : lx0
    s += `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--chart-grid)" stroke-width="0.8"/>`
      + `<text x="${lx.toFixed(1)}" y="${(ly + 3).toFixed(1)}" text-anchor="${an}" font-size="${lfs.toFixed(1)}" font-weight="700" fill="var(--chart-ink)">${a.label}</text>`
  })
  // 눈금 숫자는 적지 않는다 — 12시 축 위에만 '10'을 적으면 그 축 이름표와 붙어 읽히고,
  //   다섯 축 중 하나에만 숫자가 붙어 그 축만 다른 잣대를 쓰는 것처럼 보인다.
  //   눈금이 0~10 고정이라는 것은 카드 설명줄이 말한다.
  series.forEach((se, k) => {                                     // 계열 — 뒤에 그린 것이 위로 온다
    const vals = (se.values || []).map(v => Math.max(0, Math.min(10, +v || 0)))
    const pts = vals.map((v, i) => pt(i, v).map(x => x.toFixed(1)).join(',')).join(' ')
    s += `<polygon class="radar-in" style="animation-delay:${k * 120}ms" points="${pts}" fill="${se.color}" fill-opacity="${se.ghost ? 0.08 : 0.16}" stroke="${se.ghost ? se.color : 'var(--chart-ink-line)'}" stroke-width="${se.ghost ? 1.4 : 2.2}" stroke-linejoin="round" ${se.ghost ? 'stroke-dasharray="4 3"' : ''}/>`   // 단색 면 + 잉크 선 — 그라데이션·블러 그림자는 마을 결이 아니다
    if (!se.ghost) vals.forEach((v, i) => { const [x, y] = pt(i, v)
      s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.3" fill="${se.color}" stroke="var(--chart-ink-line)" stroke-width="1.2"><title>${axes[i].label} ${v.toFixed(1)}점</title></circle>` })
  })
  return s + '</svg>'
}

// 점수 추이 — 0~10 고정 눈금 위에 선 하나와 그 아래 면적. rows=[{label,value}]
//   막대 대신 선을 쓰는 이유: 달마다의 크기가 아니라 **오르내리는 방향**을 보는 그림이라서다.
//   눈금을 0~10으로 고정해야 달끼리 견줄 수 있다(데이터에 맞춰 늘리면 작은 변동이 커 보인다).
export function scoreTrend(rows, opt = {}) {
  const w = opt.w || 560, h = opt.h || 200, padL = 26, padR = 12, padT = 18, padB = 22
  if (!rows || rows.length < 1) return '<div style="color:var(--chart-text);font-size:12px">데이터 없음</div>'
  const n = rows.length, X = i => padL + (w - padL - padR) * (n === 1 ? 0.5 : i / (n - 1))
  const Y = v => h - padB - (h - padT - padB) * (Math.max(0, Math.min(10, v)) / 10)
  const col = opt.color || C.accent
  let s = `<svg width="100%" viewBox="0 0 ${w} ${h}" style="max-width:${opt.fill ? '100%' : w + 'px'}">`
  for (let g = 0; g <= 10; g += 5) {                       // 0·5·10 세 줄이면 충분하다
    const y = Y(g)
    s += `<line x1="${padL}" x2="${w - padR}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--chart-grid)" stroke-dasharray="3 4"/>`
      + `<text x="${padL - 5}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="8.5" fill="var(--chart-text)">${g}</text>`
  }
  const P = rows.map((r, i) => [X(i), Y(+r.value || 0)])
  const sg = _fade(col, AREA_TOP, AREA_BOT)
  s += `<defs>${sg.def}</defs><path d="M ${P[0][0].toFixed(1)} ${(h - padB).toFixed(1)} ${P.map(p => 'L ' + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ')} L ${P[n - 1][0].toFixed(1)} ${(h - padB).toFixed(1)} Z" fill="${sg.url}"/>`
    + `<polyline points="${P.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}" fill="none" stroke="${col}" stroke-width="2.9" stroke-linejoin="round" stroke-linecap="round" ${_draw(P)}/>`
  rows.forEach((r, i) => {
    const [x, y] = P[i]
    s += (i === n - 1 ? _endDot(x, y, col, 3.6, `${r.label} ${(+r.value).toFixed(1)}점`)   // 마지막 달 = 끝점
      : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" fill="${col}" stroke="var(--chart-paper)" stroke-width="1.4"><title>${r.label} ${(+r.value).toFixed(1)}점</title></circle>`)
      + `<text x="${x.toFixed(1)}" y="${(y - 8).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="var(--chart-ink)">${(+r.value).toFixed(1)}</text>`
      + `<text x="${x.toFixed(1)}" y="${h - 7}" text-anchor="middle" font-size="9" fill="var(--chart-text)">${r.label}</text>`
  })
  return s + '</svg>'
}

// 축 하나의 점수 추이 — 아주 작은 선그래프(스파크라인). rows=[{label,value}]
//   여섯 개를 늘어놓고 보는 그림이라 눈금·이름표를 최소로 하고, 마지막 값만 숫자로 적는다.
//   세로 눈금은 0~10 고정 — 축마다 제 범위로 늘이면 나란히 놓은 여섯 개를 견줄 수 없다.
// 작업지시서 간트 — 지시 기간 안의 작업만 설비별로 한 줄씩. rows = 작업지시서가 만든 작업 목록.
//   생산계획 간트와 다른 점: 축이 '달'이 아니라 **몇 시간짜리 지시 기간**이라 눈금이 시각이고,
//   표와 같은 목록을 같은 순서로 그린다(표는 언제 무엇을, 간트는 무엇이 무엇과 겹치는지를 답한다).
export function woGantt(H, rows, t0, t1, opt = {}) {
  // **폭은 상수로 두면 안 된다.** 이 그림은 `width:100%` 로 그려져 viewBox 폭과 칸 폭의 비만큼
  //   통째로 확대·축소되고, **글자 크기도 같이** 커지고 작아진다. 980 으로 두면 435px 칸에서
  //   0.43배라 배치번호가 3px 이 되고, 430 으로 두면 1000px 칸에서 2.3배가 되어 통째로 커진다 —
  //   상수 하나로 두 화면을 같이 만족시킬 수 없다.
  //   그래서 **부르는 쪽이 그 칸의 실제 폭을 재서 넘긴다**(opt.w). 그러면 배율이 늘 1 이라
  //   아래 줄 높이·글자 크기가 화면에서 적힌 px 그대로 나온다.
  const W = opt.w || 430, labelW = 56, padR = 8, padT = 18, rowH = 20, gapY = 3.5
  const lanes = Object.keys(STEPNM).filter(k => rows.some(r => r.lane === k))
  if (!lanes.length || !(t1 > t0)) return ''
  const H2 = padT + lanes.length * (rowH + gapY) + 6
  const X = h => labelW + (W - labelW - padR) * Math.max(0, Math.min(1, (h - t0) / (t1 - t0)))
  const Y = i => padT + i * (rowH + gapY)
  let s = `<svg width="100%" viewBox="0 0 ${W} ${H2}" style="max-width:100%">`
  // 시각 눈금 — 기간이 몇 시간이냐에 따라 간격을 정한다(눈금이 6~10개가 되게)
  const span = t1 - t0, step = span <= 8 ? 1 : span <= 18 ? 2 : span <= 36 ? 4 : span <= 72 ? 8 : 24
  const FS_TICK = 9, FS_LANE = 9.5, FS_BAR = 9.5
  const first = Math.ceil((dateAt(H, t0).getHours() + dateAt(H, t0).getMinutes() / 60) / step) * step
  for (let k = 0; ; k++) {
    const h = t0 + (first - (dateAt(H, t0).getHours() + dateAt(H, t0).getMinutes() / 60)) + k * step
    if (h > t1) break
    if (h < t0) continue
    const d = dateAt(H, h), mid = d.getHours() === 0
    s += `<line x1="${X(h).toFixed(1)}" x2="${X(h).toFixed(1)}" y1="${padT - 3}" y2="${H2 - 4}" stroke="var(--chart-grid)"${mid ? ' stroke-width="1.2"' : ' stroke-dasharray="2 3"'}/>`
      + `<text x="${X(h).toFixed(1)}" y="${padT - 6}" text-anchor="middle" font-size="${FS_TICK}" fill="var(--chart-text)">${mid ? (d.getMonth() + 1) + '/' + d.getDate() : String(d.getHours()).padStart(2, '0') + '시'}</text>`
  }
  lanes.forEach((ln, i) => {
    s += `<text x="${labelW - 6}" y="${(Y(i) + rowH * 0.68).toFixed(1)}" text-anchor="end" font-size="${FS_LANE}" fill="var(--chart-ink)">${STEPNM[ln]}</text>`
      + `<rect x="${labelW}" y="${Y(i).toFixed(1)}" width="${W - labelW - padR}" height="${rowH}" fill="var(--chart-grid)" fill-opacity="0.18" rx="3"/>`
  })
  rows.forEach(r => {
    const i = lanes.indexOf(r.lane)
    if (i < 0) return
    const x0 = X(r.t), x1 = X(r.e), w = Math.max(2.5, x1 - x0)
    // 진행 중인 작업은 진하게, 아직 안 한 작업은 연하게 — 생산계획 간트의 실적/계획 표기와 같은 규칙
    s += `<rect x="${x0.toFixed(1)}" y="${(Y(i) + 1.5).toFixed(1)}" width="${w.toFixed(1)}" height="${rowH - 3}" rx="3" fill="${r.color}" fill-opacity="${r.ongoing ? 0.92 : 0.42}" stroke="var(--chart-ink-line)" stroke-width="1">`
      + `<title>${r.lab} · ${r.work}
${fmtDT(H, r.t)} ~ ${fmtDT(H, r.e)}</title></rect>`
    // 이름표는 막대가 글자를 담을 만큼 넓을 때만 — 넘치면 옆 막대를 덮는다
    if (w > _textW(r.lab, FS_BAR) + 7) {
      s += `<text x="${(x0 + 4).toFixed(1)}" y="${(Y(i) + rowH * 0.68).toFixed(1)}" font-size="${FS_BAR}" font-weight="${r.ongoing ? 800 : 700}" fill="var(--chart-ink)" stroke="var(--chart-paper)" stroke-width="2.5" paint-order="stroke">${r.lab}</text>`
    }
  })
  if (opt.now != null && opt.now >= t0 && opt.now <= t1) {
    s += `<line x1="${X(opt.now).toFixed(1)}" x2="${X(opt.now).toFixed(1)}" y1="${padT - 3}" y2="${H2 - 4}" stroke="${C.warn}" stroke-width="1.6"/>`
  }
  return s + '</svg>'
}

// 종합 점수 계기판 — 반원 호 위에 지금 값을 채운다. 숫자 하나를 크게 놓는 자리라
//   막대나 선보다 눈이 먼저 가고, 0~만점 사이 어디쯤인지가 각도로 바로 읽힌다.
export function gaugeArc(v, max, opt = {}) {
  const W = opt.w || 190, S = opt.stroke || 15, R = (W - S) / 2 - 2
  const cx = W / 2, cy = W / 2 + 2
  const H = Math.round(cy + S / 2 + 16)   // 아래에 눈금 글자 자리
  // 반원(180°)으로 그린다 — 259°처럼 크게 돌리면 8.4점도 거의 한 바퀴라 '꽉 찼다'로 읽힌다.
  //   반원이면 절반이 5점이라 눈금을 안 봐도 어디쯤인지 가늠이 된다.
  const A0 = Math.PI, A1 = Math.PI * 2
  const at = f => [cx + R * Math.cos(A0 + (A1 - A0) * f), cy + R * Math.sin(A0 + (A1 - A0) * f)]
  const arc = (f0, f1, col, w, op) => {
    const [x0, y0] = at(f0), [x1, y1] = at(f1)
    return `<path d="M ${x0.toFixed(1)} ${y0.toFixed(1)} A ${R} ${R} 0 ${(f1 - f0) * (A1 - A0) > Math.PI ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round"${op ? ` opacity="${op}"` : ''}/>`
  }
  const f = Math.max(0, Math.min(1, (+v || 0) / (max || 10)))
  const col = opt.color || C.accent
  let s = `<svg width="100%" viewBox="0 0 ${W} ${H}" style="max-width:${W}px">`
    + arc(0, 1, 'var(--chart-ink-line)', S + 3, 1)   // 잉크 외곽선 — 트랙·값 호보다 1.5px 씩 넓은 호를 먼저 깔아 테두리로 삼는다(막대·파이와 같은 결)
    + arc(0, 1, 'var(--card-2)', S, 1)
  if (f > 0.001) s += arc(0, f, 'var(--chart-ink-line)', S + 3) + arc(0, f, col, S)
  // 바늘 — 채워진 호만으로는 '어디까지'가 흐릿하다. 안쪽에서 값 자리를 가리키는 빨간 삼각 하나만
  //   둔다(가로지르는 금은 뺐다 — 둘 다 있으니 되레 어수선했다). 바깥은 화면 밖으로 잘려 안쪽에 둔다.
  {
    const a = A0 + (A1 - A0) * f, ca = Math.cos(a), sa = Math.sin(a)
    const [nx, ny] = [(cx + (R - S / 2 - 2.5) * ca).toFixed(1), (cy + (R - S / 2 - 2.5) * sa).toFixed(1)]   // 바늘 끝 = 띠 안쪽 모서리
    const bx = cx + (R - S / 2 - 11) * ca, by = cy + (R - S / 2 - 11) * sa
    const w2 = 4.4                                             // 바늘 밑변 절반 폭
    s += `<polygon points="${nx},${ny} ${(bx - w2 * sa).toFixed(1)},${(by + w2 * ca).toFixed(1)} ${(bx + w2 * sa).toFixed(1)},${(by - w2 * ca).toFixed(1)}" fill="${C.bad}" stroke="var(--chart-paper)" stroke-width="1"/>`
  }
  // 양 끝에 0과 만점을 적는다 — 없으면 이 호가 어디서 시작해 어디서 끝나는지 알 수 없다
  const ty = (cy + 13).toFixed(1)
  s += `<text x="${(cx - R).toFixed(1)}" y="${ty}" text-anchor="middle" font-size="9" fill="var(--chart-text)">0</text>`
    + `<text x="${(cx + R).toFixed(1)}" y="${ty}" text-anchor="middle" font-size="9" fill="var(--chart-text)">${max || 10}</text>`
  return s + '</svg>'
}

export function miniTrend(rows, opt = {}) {
  const w = opt.w || 210, h = opt.h || 74, padL = 6, padR = 30, padT = 10, padB = 13
  const R2 = (rows || []).filter(r => r.value != null)
  if (!R2.length) return `<svg width="100%" viewBox="0 0 ${w} ${h}"><text x="${w / 2}" y="${h / 2}" text-anchor="middle" font-size="9" fill="var(--chart-text)">값 없음</text></svg>`
  const n = R2.length, X = i => padL + (w - padL - padR) * (n === 1 ? 0.5 : i / (n - 1))
  const Y = v => h - padB - (h - padT - padB) * (Math.max(0, Math.min(10, v)) / 10)
  const col = opt.color || C.accent
  const P = R2.map((r, i) => [X(i), Y(r.value)])
  const AVG = R2.reduce((a, r) => a + (+r.value || 0), 0) / n
  const last = R2[n - 1]
  const mg = _fade(col, AREA_TOP, AREA_BOT)
  let s = `<svg width="100%" viewBox="0 0 ${w} ${h}" style="max-width:100%"><defs>${mg.def}</defs>`
    + `<line x1="${padL}" x2="${w - padR}" y1="${Y(5).toFixed(1)}" y2="${Y(5).toFixed(1)}" stroke="var(--chart-grid)" stroke-dasharray="2 3"/>`
    + `<path d="M ${P[0][0].toFixed(1)} ${(h - padB).toFixed(1)} ${P.map(p => 'L ' + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ')} L ${P[n - 1][0].toFixed(1)} ${(h - padB).toFixed(1)} Z" fill="${mg.url}"/>`
    + `<polyline points="${P.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}" fill="none" stroke="${col}" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round" ${_draw(P)}/>`
  // 기간 평균을 옅은 점선으로 — 지금 값이 평소보다 위인지 아래인지가 한 번에 보인다
  if (opt.avg) {
    s += `<line x1="${padL}" x2="${w - padR}" y1="${Y(AVG).toFixed(1)}" y2="${Y(AVG).toFixed(1)}" stroke="${col}" stroke-opacity="0.5" stroke-dasharray="3 3"/>`
  }
  // 점은 **모두** 찍는다 — 마지막만 찍으면 가운데 값이 몇 월 것인지 눈으로 집기 어렵다
  R2.forEach((r, i) => { s += i === n - 1 ? _endDot(P[i][0], P[i][1], col, 2.8, `${r.label} ${(+r.value).toFixed(1)}점`)   // 마지막 달 = 끝점
    : `<circle cx="${P[i][0].toFixed(1)}" cy="${P[i][1].toFixed(1)}" r="2" fill="${col}" stroke="var(--chart-paper)" stroke-width="1.1"><title>${r.label} ${(+r.value).toFixed(1)}점</title></circle>` })
  // 끝 값 숫자는 부르는 쪽이 큰 글씨로 이미 적었으면 뺀다 — 같은 숫자를 두 번 적으면 눈이 갈린다
  if (!opt.noval) {
    s += `<text x="${w - padR + 4}" y="${(P[n - 1][1] + 3.4).toFixed(1)}" font-size="11" font-weight="800" fill="${opt.textColor || 'var(--info)'}">${(+last.value).toFixed(1)}</text>`
  }
  // 달 이름표는 **전부** 적는다 — 처음과 끝만 적으면 가운데 점이 몇 월인지 셀 수가 없다.
  //   자리가 좁으면 하나 걸러 적어 글자가 겹치지 않게 한다.
  const step = (w - padL - padR) / Math.max(1, n - 1) < 15 ? 2 : 1
  R2.forEach((r, i) => { if (i % step && i !== n - 1) return
    s += `<text x="${X(i).toFixed(1)}" y="${h - 3}" text-anchor="middle" font-size="8.5" fill="var(--chart-text)">${r.label}</text>` })
  return s + '</svg>'
}

// ════════ [8] 게이지 링 · 파이 차트 — 생산관리 탭 '생산 실적' 카드의 원형 그래프 ════════
// 도넛형 진행률 링 하나 — 예: 생산관리 탭 '생산량 달성 104%' 원형 게이지.
// pct = 진행률(%), col = 링 색, big = 가운데 큰 글씨
export function ring(pct, col, big, opt = {}) {
  // S=그림 크기(px), r=원의 반지름, sw=링 두께, c=원 둘레 길이, p=0~100으로 자른 진행률
  // off = '둘레 중 얼마를 비워둘지' — 이 값을 줄이면 링이 채워진다(SVG 점선 기법으로 진행률을 표현)
  const S = opt.size || 104, r = 34, sw = opt.sw || 9.5, c = 2 * Math.PI * r, p = Math.max(0, Math.min(100, pct)), off = c * (1 - p / 100)
  // 가운데 큰 글씨 크기 — 구멍 지름 = 2×(r − sw/2 − 1.5) = 65 − sw (viewBox 단위).
  //   두께를 키우면 구멍이 좁아지므로 글자도 따라 줄어야 한다. 예전엔 sw=9.5를 가정한 상수를 써서
  //   두께를 12로 올리자 '92%'가 링 밖으로 삐져나왔다. 이제 두께를 바꿔도 알아서 맞는다.
  const hole = 65 - sw
  const bigFs = Math.min(opt.bigFs || 23, hole * 1.5 / Math.max(1, String(big).length))
  const bigY = 50 + bigFs * 0.32   // 세로 중앙 정렬 — 글씨가 줄어도 가운데를 유지
  // 값 호의 점선 속성 — rg-arc = 0에서 이 값까지 채워지는 움직임(index.css). 끝 값은 속성으로 박혀 있으므로
  //   움직임을 꺼도(prefers-reduced-motion) 그려지는 결과는 같다.
  const dash = `class="rg-arc" style="--rg-c:${c.toFixed(1)}" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" stroke-linecap="round" transform="rotate(-90 50 50)"`
  // 잉크 외곽선 — 트랙·값 호보다 1.5px 씩 넓은 호를 먼저 깔아 테두리로 삼는다(계기판·막대·파이와 같은 결)
  // 폭이 좁아지면 그림도 같이 줄어야 한다 — width 속성만 두면 카드 밖으로 삐져나온다.
  //   viewBox 가 0 0 100 100 이라 max-width 로 줄여도 비율이 그대로 유지된다.
  return `<svg width="${S}" height="${S}" viewBox="0 0 100 100" style="max-width:100%;height:auto;display:block">`
    + `<circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--chart-ink-line)" stroke-width="${sw + 3}"/>`
    + `<circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--card-2)" stroke-width="${sw}"/>`
    + (p > 0 ? `<circle ${dash} cx="50" cy="50" r="${r}" fill="none" stroke="var(--chart-ink-line)" stroke-width="${sw + 3}"/>` : '')
    + `<circle ${dash} cx="50" cy="50" r="${r}" fill="none" stroke="${col}" stroke-width="${sw}"/>`
    // 끝 점 — 값이 끝나는 자리에 바탕색 점 하나(링이 다 차오른 뒤 나타난다 — index.css .rg-knob)
    + (p > 0.5 ? (() => { const a = (-90 + 3.6 * p) * Math.PI / 180
        return `<circle class="rg-knob" cx="${(50 + r * Math.cos(a)).toFixed(2)}" cy="${(50 + r * Math.sin(a)).toFixed(2)}" r="${(sw * 0.24).toFixed(2)}" fill="var(--chart-paper)"/>` })() : '')
    + `<text x="50" y="${bigY.toFixed(1)}" text-anchor="middle" font-family="var(--font-display)" font-size="${bigFs.toFixed(1)}" font-weight="600" fill="var(--chart-ink)">${big}</text></svg>`
}
// 여러 조각으로 나뉜 파이/도넛 차트 — 예: 캐니스터 탭 'Summary'의 구분별 비중 파이.
// segs=[{label, value, color}]
export function pieChart(segs, opt = {}) {
  // size=그림 크기(px), r=원 반지름, cx·cy=원 중심 좌표, inner=가운데 뚫을 구멍 반지름(도넛 모양. 0이면 꽉 찬 파이)
  const size = opt.size || 160, r = size / 2 - 2, cx = size / 2, cy = size / 2, inner = opt.inner != null ? opt.inner : r * 0.56
  const list = (segs || []).filter(s => s.value > 0)        // 값이 0보다 큰 조각만 남긴다(0짜리는 그릴 게 없음)
  const total = list.reduce((a, s) => a + s.value, 0) || 1  // 전체 합계(비율 계산용). 0이면 나눗셈 오류가 나므로 1로
  let a0 = -Math.PI / 2   // 첫 조각이 시작하는 각도 = 12시 방향(위쪽)
  let s = `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="font-family:inherit">`
  // 등장 — 조각마다 따로 튀어나오면 어수선하다. 12시에서 반시계로 한 번 쓸어내며 드러낸다.
  //   가리개는 mask 안의 굵은 원 테두리(반지름 r/2·두께 r+2 = 원판 전체)를 dashoffset으로 풀어 만든다.
  //   대시는 offset을 줄이면 경로의 **끝**에서 거꾸로 자란다 — 시계 방향 원이면 12시에서 반시계로 걷힌다.
  //   그래서 -90°만 돌려 12시에 맞추면 된다(좌우까지 뒤집으면 도로 시계 방향이 된다 — 실제로 그랬다).
  const mid = 'pw' + (list.reduce((h, l) => ((h * 31 + (l.label + ':' + l.value).split('').reduce((x, ch) => x + ch.charCodeAt(0), 0)) >>> 0), 7) % 1e7)
  const circ = (Math.PI * r).toFixed(1)
  s += `<defs><mask id="${mid}"><circle class="pie-wipe" cx="${cx}" cy="${cy}" r="${(r / 2).toFixed(1)}" fill="none" stroke="#fff" stroke-width="${(r + 2).toFixed(1)}"`
     + ` stroke-dasharray="${circ}" stroke-dashoffset="${circ}" transform="rotate(-90 ${cx} ${cy})"/></mask></defs>`
  s += `<g mask="url(#${mid})">`
  if (list.length === 1) {
    // 조각이 하나뿐이면 부채꼴을 그릴 필요 없이 그냥 꽉 찬 원 하나(100%)
    s += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${list[0].color}" stroke="var(--chart-ink-line)" stroke-width="1"><title>${list[0].label} 100%</title></circle>`
  } else list.forEach((seg, i) => {   // 조각이 여럿이면 하나씩 부채꼴로 그린다(seg = 조각 1개, i = 순서)
    const frac = seg.value / total, a1 = a0 + frac * 2 * Math.PI   // frac=이 조각의 비율, a1=이 조각이 끝나는 각도
    // 부채꼴의 시작점(x0,y0)과 끝점(x1,y1)을 원 위에서 계산
    const x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0), x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1)
    const large = frac > 0.5 ? 1 : 0   // 반원보다 크면 '먼 쪽 호로 돌아가라'는 SVG 표시(1)를 켜야 모양이 제대로 나온다
    s += `<path d="M ${cx} ${cy} L ${x0.toFixed(1)} ${y0.toFixed(1)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(1)} ${y1.toFixed(1)} Z" fill="${seg.color}" stroke="var(--chart-ink-line)" stroke-width="1"><title>${seg.label} ${Math.round(frac * 100)}%</title></path>`
    a0 = a1   // 다음 조각은 이 조각이 끝난 각도에서 이어서 시작
  })
  s += '</g>'
  // 구멍 크기가 0보다 크면 가운데를 배경색 원으로 덮어 도넛 모양으로 만들고, 가운데 글씨 옵션이 있으면 함께 쓴다
  if (inner > 0) { s += `<circle cx="${cx}" cy="${cy}" r="${inner}" fill="var(--chart-paper)"/>`; if (opt.center) s += `<text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="15" font-weight="700" fill="var(--chart-ink)">${opt.center}</text><text x="${cx}" y="${cy + 13}" text-anchor="middle" font-size="9.5" fill="var(--chart-text)">${opt.centerSub || ''}</text>` }
  return s + '</svg>'
}
// ════════ [9] 생산량 콤보차트 — 생산관리 탭 '월별 생산량·수율' ════════
// 계획/실적 막대 쌍(왼쪽 축) + 수율 꺾은선(오른쪽 보조축)을 한 그래프에 그린다.
// rows=[{label, plan, act, line}]. act<=0(미래월)이면 실적 막대는 생략.
/* x축 이름표 — 겹치면 줄여 적고, 그래도 안 되면 건너뛴다.
 *
 * 달력이 두 해에 걸치면 칸이 스물넷이라 '25년1월' 같은 이름표가 통째로 겹쳐 한 덩어리가 된다
 * (한 칸 15px · 글자 30px). 값 자체는 막대의 `<title>` 이 말해 주므로, 축은 **어디쯤인지**만
 * 알려 주면 된다.
 *   ① 해는 1월과 첫 칸에만 — 나머지는 '3월'. 어느 해인지는 바로 앞의 1월이 말한다.
 *   ② 그래도 안 들어가면 건너뛴다. 첫 칸은 늘 적는다(기준점이 없으면 읽을 수 없다).
 * 돌려주는 것: [{i, text}] — 적을 칸과 그 글자.
 */
function axisShort(rows) {
  const yr = /^(\d{2})년\s*(\d{1,2})월$/
  return rows.map((r, i) => {
    const m = yr.exec(String(r.label || ''))
    if (!m) return String(r.label || '')
    return (i === 0 || m[2] === '1') ? m[1] + '.' + m[2] + '월' : m[2] + '월'
  })
}

function axisTicks(rows, gw, fs = 8.5) {
  const short = axisShort(rows)
  const need = Math.max(...short.map(t => _textW(t, fs))) + 5
  const step = Math.max(1, Math.ceil(need / Math.max(1, gw)))
  return rows.map((r, i) => ({ i, text: short[i] }))
             .filter(t => t.i % step === 0)
}

export function barLineChart(rows, opt = {}) {
  const w = opt.w || 540, h = opt.h || 200, pad = 36, padR = 32   // 그림 너비·높이(px), 왼쪽·오른쪽 여백(양쪽에 눈금이 있어 둘 다 필요)
  if (!rows.length) return '<div style="color:var(--chart-faint);font-size:12px">데이터 없음</div>'   // 데이터가 없으면 안내문만
  const planC = opt.planColor || C.planBar, actC = opt.barColor || C.accent, lineC = opt.lineColor || C.warnLine   // 계획 막대색·실적 막대색·수율 선색
  const bmax = niceMax(Math.max(...rows.flatMap(r => [r.plan || 0, r.act || 0]), 1))   // 왼쪽(생산량) 축 최댓값 = 계획·실적 중 최대를 보기 좋게 올림
  const lv = rows.map(r => r.line).filter(v => v != null)   // 수율 값들만 모은다(비어 있는 달 제외)
  // 오른쪽 축 상한 — 수율은 100%가 천장이지만 달성률처럼 100을 넘길 수 있는 값은 opt.lineMax로 올린다
  const lmax = opt.lineMax || 100, lmin = Math.max(0, Math.min(...lv, lmax) - 8), lsp = (lmax - lmin) || 1   // 수율 축 상한 100% 고정 / 아래쪽은 최저 수율보다 8%p 낮게 / lsp=그 폭
  const gw = (w - pad - padR) / rows.length, bw = Math.min(13, gw * 0.32)   // gw=한 달이 쓰는 가로 폭, bw=막대 하나의 너비
  // BY() = 생산량 값을 세로좌표로(왼쪽 축), LY() = 수율 값을 세로좌표로(오른쪽 축)
  const BY = v => h - 22 - (h - 40) * (v / bmax), LY = v => h - 22 - (h - 40) * ((v - lmin) / lsp)
  let s = `<svg width="100%" viewBox="0 0 ${w} ${h}" style="max-width:${opt.fill ? '100%' : w + 'px'}">`
  // 가로 격자선 3줄 + 왼쪽(생산량) 눈금 숫자
  for (let i = 0; i <= 2; i++) { const v = bmax * i / 2, y = BY(v); s += `<line x1="${pad}" x2="${w - padR}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--chart-grid)" stroke-dasharray="3 4"/><text x="${pad - 4}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="8" fill="var(--chart-text)">${Math.round(v)}</text>` }
  const gPl = _fade(planC, 1, 1), gAc = _fade(actC, 1, BAR_BOT)   // 계획 · 실적 막대 면 — 단색
  s += `<defs>${gPl.def}${gAc.def}</defs>`
  rows.forEach((r, i) => {   // 달(또는 항목)을 하나씩 돌며 계획·실적 막대 쌍을 그린다(r=한 달치 자료, i=몇 번째)
    const cx = pad + i * gw + gw / 2                                  // 그 달 칸의 중앙 가로좌표
    const ph = (h - 40) * ((r.plan || 0) / bmax), py = h - 22 - ph    // 계획 막대의 높이와 위쪽 세로좌표
    s += `<rect x="${(cx - bw - 1).toFixed(1)}" y="${py.toFixed(1)}" width="${bw}" height="${Math.max(0, ph).toFixed(1)}" rx="2" fill="${gPl.url}" stroke="var(--chart-ink-line)" stroke-width="1"><title>${r.label} 계획 ${r.plan}kg</title></rect>`
    // 실적이 있는 달(미래 달은 0)만 실적 막대를 계획 막대 오른쪽에 나란히 그린다
    if (r.act > 0) { const ah = (h - 40) * (r.act / bmax), ay = h - 22 - ah; s += `<rect x="${(cx + 1).toFixed(1)}" y="${ay.toFixed(1)}" width="${bw}" height="${Math.max(0, ah).toFixed(1)}" rx="2" fill="${gAc.url}" stroke="var(--chart-ink-line)" stroke-width="1"><title>${r.label} 실적 ${r.act}kg</title></rect>` }
  })
  const lcl = v => Math.min(lmax, v)   // 100% 초과 클램프
  // 수율 꺾은선의 점 좌표 목록 — 수율 값이 있는 달만 찍고(없는 달은 null로 뒀다가 걸러냄) 좌표 문자열로 잇는다
  const lpts = rows.map((r, i) => r.line != null ? `${(pad + i * gw + gw / 2).toFixed(1)},${LY(lcl(r.line)).toFixed(1)}` : null).filter(Boolean).join(' ')
  s += `<polyline points="${lpts}" fill="none" stroke="${lineC}" stroke-width="3" ${_draw(lpts.split(' ').map(t => t.split(',').map(Number)))}/>`
  // 수율 값이 있는 달마다 선 위에 잉크 테두리 점(마우스를 올리면 수율이 뜸)
  rows.forEach((r, i) => { if (r.line != null) { const cx = pad + i * gw + gw / 2; s += `<circle cx="${cx.toFixed(1)}" cy="${LY(lcl(r.line)).toFixed(1)}" r="3" fill="var(--chart-paper)" stroke="${lineC}" stroke-width="1.6"><title>${r.label}: 수율 ${r.line}%</title></circle>` } })
  // 오른쪽(수율) 축 눈금 숫자 3개
  for (let i = 0; i <= 2; i++) { const v = lmin + lsp * i / 2, y = LY(v); s += `<text x="${(w - padR + 4).toFixed(1)}" y="${(y + 3).toFixed(1)}" font-size="8" fill="${opt.lineText || 'var(--warn)'}">${Math.round(v)}</text>` }   // 눈금 숫자는 선 색이 아니라 같은 계열의 짙은 글씨 토큰(opt.lineText) — 선 색 그대로면 옅은 면 위에서 흐려진다
  // 각 달의 이름표를 그래프 아래에 쓴다
  axisTicks(rows, gw).forEach(t => s += `<text x="${(pad + t.i * gw + gw / 2).toFixed(1)}" y="${h - 7}" text-anchor="middle" font-size="8.5" fill="var(--chart-text)">${t.text}</text>`)
  s += `<rect x="${pad}" y="4" width="9" height="9" rx="2" fill="${planC}" stroke="var(--chart-ink-line)" stroke-width="1"/><text x="${pad + 12}" y="12" font-size="9.5" fill="var(--chart-text)">계획</text>`
  s += `<rect x="${pad + 50}" y="4" width="9" height="9" rx="2" fill="${actC}" stroke="var(--chart-ink-line)" stroke-width="1"/><text x="${pad + 62}" y="12" font-size="9.5" fill="var(--chart-text)">실적</text>`
  // 선 계열이 하나도 없으면 범례도 빼야 한다 — 없는 선의 이름표가 남으면 무엇을 가리키는지 알 수 없다
  if (lv.length) s += `<rect x="${pad + 100}" y="4" width="9" height="9" rx="2" fill="${lineC}" stroke="var(--chart-ink-line)" stroke-width="1"/><text x="${pad + 112}" y="12" font-size="9.5" fill="var(--chart-text)">${opt.lineName || '수율(%)'}</text>`
  return s + '</svg>'
}

// ════════ [10] 품질 관리도(SPC) — 품질 데이터 탭 PQC/IQC 화면의 미니 관리도 ════════
// ── SPC 패턴 규칙(넬슨 룰 3종) — 값 하나가 관리한계를 넘는 것 외에, "여러 점이 만드는 흐름"을 잡는다 ──
//    seq = 시간순 측정값 배열(오래된→최신), mean = 평균(중심선).
//    돌려주는 것: { flag: 경보에 걸린 점들의 번호 모음(Set), alerts: 사람이 읽을 경보 문구 목록 }
//    ① 추세: 6점 이상 계속 오르거나 계속 내림
//    ② 쏠림: 9점 이상 연속으로 중심선 한쪽에만 있음(평균이 이동함)
//    ③ 진동: 14점 이상 위-아래-위-아래 번갈아(서로 다른 두 설비가 섞였거나 과조정 의심)
export function spcPatterns(seq, mean) {   // 머리줄 경보(SPC 패턴)도 같은 규칙을 쓴다 — 알림마다 구간(a~b 점 번호)을 같이 낸다
  const n = seq.length, flag = new Set(), alerts = []   // flag=문제된 점 번호, alerts=경보 문구
  const mark = (a, b) => { for (let j = a; j <= b; j++) flag.add(j) }   // a번~b번 점을 경보로 표시

  // ① 추세 — 방향(오름 +1 / 내림 -1)이 안 바뀌고 이어지는 구간을 찾아, 6점 이상이면 경보
  let dir = 0, start = 0   // dir=지금 이어지는 방향, start=그 구간이 시작된 점 번호
  for (let i = 1; i <= n; i++) {
    const d = i < n ? Math.sign(seq[i] - seq[i - 1]) : 0   // 이번 점이 앞점보다 크면 +1, 작으면 -1, 같으면 0
    if (d !== 0 && d === dir) continue   // 같은 방향이면 구간이 계속 이어짐 → 다음 점으로
    const len = i - start                // 방향이 바뀌었거나 끝 → 직전 구간의 점 개수
    if (dir !== 0 && len >= 6) { mark(start, i - 1); alerts.push({ t: `연속 ${len}점 ${dir > 0 ? '상승' : '하강'}`, sev: 2, kind: 'trend', a: start, b: i - 1 }) }
    dir = d; start = i - 1               // 새 구간 시작(방향이 꺾인 그 점부터)
  }

  // ② 쏠림 — 중심선(mean) 위/아래 한쪽에만 연속으로 머무는 구간. 9점 이상이면 경보
  let side = 0, from = 0, cnt = 0   // side=지금 어느 쪽(+위/-아래), from=시작 점, cnt=이어진 개수
  for (let i = 0; i <= n; i++) {
    const sd = i < n ? Math.sign(seq[i] - mean) : 0   // 중심선보다 위면 +1, 아래면 -1, 딱 같으면 0
    if (i < n && sd !== 0 && sd === side) { cnt++; continue }   // 같은 쪽이면 계속 이어짐
    if (side !== 0 && cnt >= 9) { mark(from, from + cnt - 1); alerts.push({ t: `연속 ${cnt}점 중심선 ${side > 0 ? '위' : '아래'}`, sev: 2, kind: 'side', a: from, b: from + cnt - 1 }) }
    side = sd; from = i; cnt = sd !== 0 ? 1 : 0   // 새 쪽으로 전환(딱 중심선 위면 구간 끊김)
  }

  // ③ 진동 — 오름·내림이 매 점마다 뒤집히며 이어지는 구간. 14점 이상이면 경보
  let run = 1, ofrom = 0   // run=번갈아 이어진 점 개수, ofrom=그 구간 시작
  for (let i = 1; i <= n; i++) {
    const d = i < n ? Math.sign(seq[i] - seq[i - 1]) : 0        // 이번 방향(오름 +1 / 내림 -1)
    const pd = i >= 2 ? Math.sign(seq[i - 1] - seq[i - 2]) : 0  // 바로 앞 방향
    if (i < n && d !== 0 && pd !== 0 && d === -pd) {            // 방향이 반대로 뒤집혔으면 진동
      if (run < 2) { run = 3; ofrom = i - 2 }   // 진동 시작 — 점 3개(i-2,i-1,i)가 한꺼번에 진동에 포함
      else run++                                // 진동이 이어지면 점 하나씩 추가
      continue
    }
    if (run >= 14) { mark(ofrom, ofrom + run - 1); alerts.push({ t: `연속 ${run}점 진동`, sev: 1, kind: 'osc', a: ofrom, b: ofrom + run - 1 }) }
    run = 1; ofrom = i - 1   // 진동이 끊기면 새로 시작
  }
  return { flag, alerts }
}

// ════════ 월별 계획 vs 실적 간트 — 한 달치를 설비 한 줄에 겹쳐 그린다 ════════
/* 설비마다 '그 달 1일에 세운 계획'과 '실제로 돌아간 실적'을 같은 줄에 포개 그린다(계획은 반투명).
   위아래로 나누면 줄이 두 배가 되고 눈이 왔다 갔다 해야 한다 — 겹쳐 두면 밀린 만큼이 바로 보인다.
   계획·실적은 위쪽 체크박스로 각각 끄고 켤 수 있다.
   H = 서버 데이터(설비 목록·달 경계·시작일), row = /api/month_compare의 그 달 한 줄. */
// 월별 간트의 치수 — 화면이 '클릭한 자리가 몇 일·몇 번째 설비인지' 되짚을 때도 같은 값을 써야 한다
export const MG = { LBL: 88, HEAD: 48, ROW: 23, PAD: 5 }   // HEAD에 월 이름 줄 + 날짜 숫자 줄이 함께 들어간다. PAD = 달 앞뒤 여유(일) — 다른 달력들과 같은 ±5일
export function monthGantt(H, row, opt = {}) {
  const lanes = H.lanes, MS = H.ms
  // 그 달만 딱 자르면 월초·월말 배치가 토막나 보인다 — 앞뒤로 며칠씩 더 보여준다(생산 스케줄 간트와 같은 방식)
  const PAD = MG.PAD
  const m0 = Math.floor(MS[row.m] / 24), m1 = Math.round(MS[row.m + 1] / 24)   // 그 달의 시작일·끝일
  const d0 = Math.max(Math.floor(MS[0] / 24), m0 - PAD)                        // 화면 시작일
  const d1 = Math.min(Math.round(MS[MS.length - 1] / 24), m1 + PAD)            // 화면 끝일
  const nD = d1 - d0
  // 계획·실적을 위아래 두 줄로 나누지 않고 한 줄에 겹쳐 그린다 — 계획(연한) 위에 실적(진한).
  //   같은 설비에서 '계획 대비 얼마나 밀렸나'를 눈이 바로 잡는다. opt.plan/opt.act로 한쪽만 볼 수도 있다.
  const showP = opt.plan !== false, showA = opt.act !== false
  const { LBL, HEAD } = MG, ROW = opt.row || MG.ROW         // 이름칸 폭 · 머리글 높이 · 설비 한 줄 높이(기본은 생산 스케줄 간트와 동일, 비교 화면은 더 크게 받는다)
  const cw = Math.max(16, ((opt.w || 1180) - LBL - 2) / nD)         // 하루 한 칸 폭(px)
  const W = LBL + nD * cw, Ht = HEAD + lanes.length * ROW
  const DOW0 = new Date(startMs(H)).getDay()
  // 막대 색 — 생산 스케줄 간트와 같은 규칙: 제품B·Event는 고유색, 일반 배치는 배치마다 다른 색
  const bcol = {}; let ci = 0
  ;[...(row.plan_blocks || []), ...(row.act_blocks || [])].forEach(b => {
    const nm = '' + (b.batch || '')
    if (b.kind !== 'maint' && !/제품\s*B/.test(nm) && bcol[nm] == null) bcol[nm] = C.batches[ci++ % C.batches.length]
  })
  const colOf = b => b.kind === 'maint' ? C.maint
    : /제품\s*B|^B$/i.test('' + (b.batch || '')) || b.kind === 'B' ? C.prodB
      : (bcol['' + (b.batch || '')] || C.accent)

  let s = `<svg width="${W}" height="${Ht}" viewBox="0 0 ${W} ${Ht}" style="font-family:inherit;max-width:100%;height:auto">`
  // ── 날짜 눈금(주말 음영 + 날짜 숫자) ──
  for (let i = 0; i < nD; i++) {
    const x = LBL + i * cw, dt = dateAt(H, (d0 + i) * 24), dow = (DOW0 + d0 + i) % 7
    if (dow === 0 || dow === 6) s += `<rect x="${x.toFixed(1)}" y="${HEAD}" width="${cw.toFixed(1)}" height="${Ht - HEAD}" fill="var(--chart-weekend)"/>`
    s += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${HEAD - 15}" y2="${Ht}" stroke="var(--chart-grid)" stroke-dasharray="3 4"/>`
    if (cw >= 16) s += `<text x="${(x + cw / 2).toFixed(1)}" y="${HEAD - 4}" text-anchor="middle" font-size="10" fill="${dow === 6 ? 'var(--info)' : dow === 0 ? 'var(--bad)' : 'var(--chart-text)'}">${dt.getDate()}</text>`
  }
  // ── 월 이름 띠 — 앞뒤 열흘을 같이 보여주므로 어느 구간이 어느 달인지 적어야 한다 ──
  for (let mi = 0; mi < MS.length - 1; mi++) {
    const a0 = Math.max(d0, Math.floor(MS[mi] / 24)), a1 = Math.min(d1, Math.round(MS[mi + 1] / 24))
    if (a1 - a0 <= 0) continue                       // 화면에 안 걸치는 달은 건너뛴다
    const x0 = LBL + (a0 - d0) * cw, x1 = LBL + (a1 - d0) * cw
    const on = mi === row.m                          // 지금 보고 있는 달만 진하게
    s += `<rect x="${x0.toFixed(1)}" y="0" width="${(x1 - x0).toFixed(1)}" height="17" fill="${on ? 'var(--chart-grid)' : 'transparent'}"/>`
    s += `<text x="${((x0 + x1) / 2).toFixed(1)}" y="12.5" text-anchor="middle" font-size="11" font-weight="${on ? 800 : 600}"`
      + ` fill="${on ? 'var(--chart-ink)' : 'var(--chart-text)'}">${H.month_labels[mi] || (mi + 1) + '월'}</text>`
  }
  // ── 설비별 한 줄에 겹쳐 그리기 ──
  //   kind='plan'이면 줄 높이를 다 쓰는 연한 막대, 'act'면 그 위에 얹히는 진하고 얇은 막대.
  // 계획 막대의 이름표는 같은 설비·같은 시간에 실적이 얹힐 때만 생략한다 — 실적이 없는 미래 구간까지
  //   이름을 빼면 무슨 배치가 오는지를 막대 색만으로 읽어야 한다.
  const actIv = {}
  ;(row.act_blocks || []).forEach(b => { (actIv[b.lane] = actIv[b.lane] || []).push([b.start, b.end]) })
  const covered = b => (actIv[b.lane] || []).some(([s0, e0]) => s0 < b.end && e0 > b.start)
  const draw = (blocks, kind) => (blocks || []).forEach(b => {
    const li = lanes.findIndex(l => l.id === b.lane); if (li < 0) return
    const plan = kind === 'plan'
    // 화면 밖으로 나가는 막대는 그림 영역에서 잘라 낸다 — 서버가 보내는 구간이 화면 구간보다
    //   넓으면 막대가 왼쪽 이름칸을 덮어 설비 이름이 안 보인다.
    const bs = Math.max(b.start / 24, d0), be = Math.min(b.end / 24, d1)
    if (be <= bs) return
    const x = LBL + (bs - d0) * cw, wpx = Math.max(1.5, (be - bs) * cw)
    // 막대 모양은 생산 스케줄 간트와 똑같이 — 높이·모서리·글자 위치까지 같은 값을 쓴다.
    //   계획은 '아직 안 한 일'이라 항상 연하게(생산 스케줄에서 오늘 이후 계획을 연하게 칠하는 것과 같은 뜻).
    const both = showP && showA, h = ROW - 8
    const y = HEAD + li * ROW + 4
    s += `<rect x="${x.toFixed(1)}" y="${y}" width="${wpx.toFixed(1)}" height="${h}" rx="3"`
      + ` fill="${colOf(b)}" fill-opacity="${plan ? 0.42 : 0.95}" stroke="var(--chart-ink-line)" stroke-width="1"${plan ? ' stroke-opacity=".45"' : ''}${b.cut ? ' stroke-dasharray="2 2"' : ''}>`
      + `<title>${plan ? '계획' : '실적'} · ${labelFor(b)} · ${lanes[li].label} · ${fmtDT(H, b.start)} ~ ${fmtDT(H, b.end)}${b.cut ? ' (화면 끝에서 잘림)' : ''}</title></rect>`
    // 막대가 넉넉하면 배치 이름을 막대 한가운데에 쓴다(짙은 글씨 + 흰 외곽선이라 어떤 색 위에서도 읽힌다).
    //   실적이 겹쳐 얹히는 자리는 위에 오는 실적에만 쓴다 — 계획에도 쓰면 같은 자리에 글씨가 두 번 겹친다.
    const nm = (plan && both && covered(b)) ? '' : labelFor(b) + streamSuffix(b)
    if (wpx > 10 && nm) s += `<text x="${(x + 2).toFixed(1)}" y="${(HEAD + li * ROW + ROW / 2 + 3.5).toFixed(1)}" font-size="9.5" fill="var(--chart-ink)"`
      + ` stroke="var(--chart-paper)" stroke-width="2" paint-order="stroke" style="pointer-events:none">${nm}</text>`
  })
  lanes.forEach((l, i) => {
    const y = HEAD + i * ROW
    s += `<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="var(--chart-grid)" stroke-dasharray="3 4"/>`
    s += `<text x="6" y="${y + ROW / 2 + 4}" font-size="10.5" font-weight="600" fill="var(--chart-ink)">${l.label}</text>`
  })
  // 그 달의 시작·끝 경계선 — 앞뒤 열흘을 같이 보여주므로 어디부터가 이 달인지 표시해야 한다
  ;[m0, m1].forEach(dd => { const bx = LBL + (dd - d0) * cw
    if (bx >= LBL && bx <= W) s += `<line x1="${bx.toFixed(1)}" x2="${bx.toFixed(1)}" y1="${HEAD - 16}" y2="${Ht}" stroke="var(--chart-ink)" stroke-width="1.2" stroke-dasharray="4 3" opacity="0.5"/>` })
  if (showP) draw(row.plan_blocks, 'plan')   // 계획 — 먼저(아래에 깔린다) · 반투명
  if (showA) draw(row.act_blocks, 'act')     // 실적 — 나중(계획 위에 겹친다) · 불투명
  s += `<line x1="${LBL}" x2="${LBL}" y1="${HEAD - 14}" y2="${Ht}" stroke="var(--chart-faint)" stroke-width="1.5"/>`
  return s + '</svg>'
}

// 관리도 통계 — 값 목록 하나에서 평균·표준편차·자동 관리한계(평균±3σ)를 구한다.
// 관리도 그림과 '관리한계 설정' 화면이 같은 숫자를 쓰도록 여기 한 군데서만 계산한다.
export function spcStats(values) {
  const vals = values.map(Number).filter(v => !isNaN(v))   // 숫자인 값만 남긴다
  if (vals.length < 2) return null                          // 2개 미만이면 평균·산포를 못 구함
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length
  // 표준편차. 모두 같은 값이라 0이 되면 그래프가 뭉개지므로 아주 작은 값으로 대체
  const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length) || Math.abs(mean) * 0.02 || 1e-6
  return { n: vals.length, mean, sd, ucl: mean + 3 * sd, lcl: mean - 3 * sd }
}

// 참고치 — **크게 벗어난 값을 빼고 평균**(현장 2026-10-21: "이상치 제외하고 최근 6배치 정도 평균 — 옆에 참고치로"). 가운데 값(중앙값)에서
//   흩어짐(MAD×1.4826)의 3배 넘게 떨어진 값을 뺀다 — 드레인·멈춤처럼 튀는 회차가 평균을 끌지 않게. 값이 셋 미만이면 빼지 않는다.
//   흩어짐이 0(값이 거의 같음)이면 가운데 값의 10% 를 흩어짐으로 본다. 돌려주는 것: {v 평균, sd, n 쓴 수, out 뺀 수, lo·hi 쓴 값 범위} | null.
export function robustMean(xs) {
  const a = (xs || []).map(Number).filter(v => isFinite(v))
  if (!a.length) return null
  const med = arr => { const s = [...arr].sort((p, q) => p - q), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }
  let keep = a
  if (a.length >= 3) {
    const c = med(a), s = 1.4826 * med(a.map(v => Math.abs(v - c))) || Math.abs(c) * 0.1 || 1e-9
    keep = a.filter(v => Math.abs(v - c) <= 3 * s)
  }
  const v = keep.reduce((p, x) => p + x, 0) / keep.length
  const sd = keep.length > 1 ? Math.sqrt(keep.reduce((p, x) => p + (x - v) ** 2, 0) / (keep.length - 1)) : 0
  return { v, sd, n: keep.length, out: a.length - keep.length, lo: Math.min(...keep), hi: Math.max(...keep) }
}

// 설정 › 공정 조건의 참고치 — **실적에서** 그 칸에 해당하는 값을 최근 nb 배치만큼 모아 robustMean. 없는 칸은 안 준다(지어내지 않는다).
//   배치타임 = 끝난 막대의 실제 소요(h) — 라인이 둘인 공정(합성·필터·용매제거·Pre)은 그 배치들의 A·B 막대 전부 · Pre 는 일반 배치, Pre(제품B)는 '제품B' 배치
//   A/B 라인 텀 = 배치마다 1차합성 B 시작 − A 시작 · 제품B 발생량 = 1·2·3차정제 무게수지의 후류(Weight_Final, 설정값)
export function cfgRefs(H, nb = 6) {
  const now = nowH(H)
  const acts = (H.hist_actual || []).filter(b => b.kind !== 'maint' && !b.open && b.end <= now && b.end > b.start && !/^nan/i.test(String(b.batch)))
  const isB = b => String(b.batch).startsWith('제품B')
  const recent = bars => {   // 막대 → 배치별 → 끝이 늦은 배치부터 nb 개 → 그 배치들의 소요
    const g = new Map(); bars.forEach(b => { const k = String(b.batch); if (!g.has(k)) g.set(k, []); g.get(k).push(b) })
    return [...g.values()].sort((p, q) => Math.max(...q.map(x => x.end)) - Math.max(...p.map(x => x.end))).slice(0, nb).flat().map(x => x.end - x.start)
  }
  const out = {}
  const put = (k, xs) => { const r = robustMean(xs); if (r) out[k] = r }
  const LN = { R1: ['R1_A', 'R1_B'], R2: ['R2_A', 'R2_B'], FILTER: ['FILTER'], DRYER: ['DRYER'], PRE: ['PRE'], D1: ['D1'], D2: ['D2'], D3: ['D3'], FILL: ['FILL'] }
  Object.entries(LN).forEach(([k, ls]) => put(k, recent(acts.filter(b => ls.includes(b.lane) && !isB(b)))))
  put('PRE_B', recent(acts.filter(b => b.lane === 'PRE' && isB(b))))
  // A/B 라인 텀 — 1차합성 A·B 막대가 다 있는 배치, 늦게 시작한 배치부터 nb 개
  const r1 = new Map()
  acts.filter(b => (b.lane === 'R1_A' || b.lane === 'R1_B') && !isB(b)).forEach(b => { const k = String(b.batch).replace(/([#0-9])[AB]$/, '$1')
    const o = r1.get(k) || {}; if (o[b.lane] == null || b.start < o[b.lane]) o[b.lane] = b.start; r1.set(k, o) })
  const gaps = [...r1.values()].filter(o => o.R1_A != null && o.R1_B != null).sort((p, q) => q.R1_A - p.R1_A).slice(0, nb).map(o => o.R1_B - o.R1_A)
  put('AB_GAP', gaps)
  // 제품B 발생량(정제 1차수당) — 무게수지의 후류 설정값, 최근 nb 배치의 1·2·3차정제
  const bk = s => { const m = /^(\d{2})#\D*(\d+)/.exec(String(s)); return m ? (+m[1]) * 100000 + (+m[2]) : -1 }
  const pw = ((H.step_data && H.step_data.purify_weight) || []).filter(r => /[123]차/.test(String(r.step)))
  const bs = [...new Set(pw.map(r => r.batch))].sort((p, q) => bk(q) - bk(p)).slice(0, nb)
  put('B_KG', pw.filter(r => bs.includes(r.batch)).map(r => ((r.cols || []).find(c => c.key === 'Weight_Final') || {}).val).filter(v => v != null))
  return out
}

// 단일 채널 SPC 관리도 — 시간순 값 + 평균선 + UCL/LCL. 한계 벗어난 점은 빨강, 패턴 경보 점은 주황.
// 관리한계는 기본이 '최근 N건의 평균±3σ'(자동)이고, opt.ucl/opt.lcl을 주면 그 값을 그대로 쓴다(수동 설정).
export function spcMiniChart(points, opt = {}) {
  // points = [{label: '언제/어느 배치', v: 측정값}, ...]
  const w = opt.w || 320, h = opt.h || 150, padL = 40, padR = 8, padB = 22   // 그림 크기(px)와 좌우·아래 여백
  const st = spcStats(points.map(p => p.v))
  if (!st) return '<div style="color:var(--chart-faint);font-size:12px;padding:20px">데이터 부족</div>'
  const vals = points.map(p => +p.v).filter(v => !isNaN(v))
  const mean = st.mean
  // 관리 상한·하한 — 숫자를 직접 넣었으면 그것을, 아니면 자동(평균±3σ). 이 밖으로 나가면 이상 신호
  // 자동(평균±3σ)과 수동(직접 입력)을 함께 그린다 — 자동은 점선, 수동은 실선.
  //   점의 이탈 판정은 수동값이 있으면 그것으로, 없으면 자동값으로 한다(실제 관리 기준).
  const manU = opt.ucl != null && Number.isFinite(+opt.ucl), manL = opt.lcl != null && Number.isFinite(+opt.lcl)   // null 은 '자동'이다(+null 은 0 이라 그냥 재면 0 이 수동 상한이 된다)
  const aUcl = st.ucl, aLcl = st.lcl                       // 자동 3σ 상·하한
  const ucl = manU ? +opt.ucl : aUcl, lcl = manL ? +opt.lcl : aLcl   // 판정에 쓸 상·하한
  const ymin = Math.min(lcl, aLcl, ...vals), ymax = Math.max(ucl, aUcl, ...vals), yr = (ymax - ymin) || 1   // 두 종류 선과 값을 모두 담게
  // 숫자 표기: 100 이상은 정수, 1 미만은 소수 4자리, 그 사이는 소수 2자리
  const rnd = v => Math.abs(v) >= 100 ? Math.round(v) : +v.toFixed(Math.abs(v) < 1 ? 4 : 2)
  // ── SPC 패턴 규칙 적용 ── 값이 있는 점만 순서대로 모아(seq) 넬슨 룰 3종을 돌린다.
  //    valid = {원래 점 번호 i, 값 v} 목록(숫자 아닌 점 제외) → 규칙 결과의 점 번호를 원래 번호로 되돌리는 데 씀
  const valid = points.map((p, i) => ({ i, v: +p.v })).filter(x => !isNaN(x.v))
  const pat = spcPatterns(valid.map(x => x.v), mean)   // 패턴 탐지 실행
  const flagPts = new Set(); pat.flag.forEach(j => flagPts.add(valid[j].i))   // 경보 점 번호를 원래 점 번호로 환산
  // 경보 배지는 그래프 위쪽 '전용 띠'에 그린다 — 배지가 있을 때만 위 여백을 넓혀서 UCL 선·글자와 겹치지 않게 한다
  const BADGE_H = 16, padT = pat.alerts.length ? 12 + BADGE_H : 12
  const X = i => padL + (w - padL - padR) * i / (points.length - 1)   // 몇 번째 측정인지를 가로좌표(px)로
  const Y = v => h - padB - (h - padT - padB) * (v - ymin) / yr       // 측정값을 세로좌표(px)로
  let s = `<svg width="100%" viewBox="0 0 ${w} ${h}" style="max-width:${w}px">`
  // UCL/LCL 밴드 + 선
  s += `<rect x="${padL}" y="${Y(ucl).toFixed(1)}" width="${w - padL - padR}" height="${(Y(lcl) - Y(ucl)).toFixed(1)}" fill="${C.accent}" opacity="0.06"/>`
  // 수동으로 넣은 한계선은 실선 + '수동' 꼬리표, 자동(±3σ)은 점선 — 어느 쪽인지 그림만 봐도 알게
  // 관리한계 숫자는 반올림을 덜 한다(103.31을 103으로 뭉개면 한계선의 뜻이 흐려짐)
  const lim = v => +v.toFixed(Math.abs(v) < 1 ? 4 : 2)
  // 자동 3σ — 항상 점선으로. 수동값이 따로 있으면 옅게 깔아 '참고선'으로 보이게 한다
  const aOp = (manU || manL) ? 0.45 : 1
  s += `<line x1="${padL}" x2="${w - padR}" y1="${Y(aUcl).toFixed(1)}" y2="${Y(aUcl).toFixed(1)}" stroke="var(--chart-limit)" stroke-width="1" stroke-dasharray="4 3" opacity="${aOp}"/><text x="${w - padR}" y="${(Y(aUcl) - 2.5).toFixed(1)}" text-anchor="end" font-size="8.5" fill="var(--chart-limit)" opacity="${aOp}">3σ ${lim(aUcl)}</text>`
  s += `<line x1="${padL}" x2="${w - padR}" y1="${Y(aLcl).toFixed(1)}" y2="${Y(aLcl).toFixed(1)}" stroke="var(--chart-limit)" stroke-width="1" stroke-dasharray="4 3" opacity="${aOp}"/><text x="${w - padR}" y="${(Y(aLcl) + 10).toFixed(1)}" text-anchor="end" font-size="8.5" fill="var(--chart-limit)" opacity="${aOp}">3σ ${lim(aLcl)}</text>`
  // 수동 한계 — 실선. 넣은 쪽만 그린다
  if (manU) s += `<line x1="${padL}" x2="${w - padR}" y1="${Y(ucl).toFixed(1)}" y2="${Y(ucl).toFixed(1)}" stroke="var(--chart-limit)" stroke-width="1.6"/><text x="${w - padR}" y="${(Y(ucl) - 2.5).toFixed(1)}" text-anchor="end" font-size="9" font-weight="700" fill="var(--chart-limit)">UCL ${lim(ucl)}</text>`
  if (manL) s += `<line x1="${padL}" x2="${w - padR}" y1="${Y(lcl).toFixed(1)}" y2="${Y(lcl).toFixed(1)}" stroke="var(--chart-limit)" stroke-width="1.6"/><text x="${w - padR}" y="${(Y(lcl) + 10).toFixed(1)}" text-anchor="end" font-size="9" font-weight="700" fill="var(--chart-limit)">LCL ${lim(lcl)}</text>`
  // 평균 라벨은 3σ 라벨처럼 그림 '안쪽'(왼쪽 위)에 — 왼 여백에 오른끝 정렬로 걸면 글자가 길어질 때 잘린다
  s += `<line x1="${padL}" x2="${w - padR}" y1="${Y(mean).toFixed(1)}" y2="${Y(mean).toFixed(1)}" stroke="var(--chart-faint)" stroke-width="1" stroke-dasharray="2 2"/><text x="${padL + 3}" y="${(Y(mean) - 3).toFixed(1)}" font-size="8.5" fill="var(--chart-text)">평균 ${rnd(mean)}</text>`
  // 측정값들을 순서대로 이은 꺾은선의 점 좌표 목록
  const pts = points.map((p, i) => X(i).toFixed(1) + ',' + Y(+p.v).toFixed(1)).join(' ')
  s += `<polyline points="${pts}" fill="none" stroke="${C.accent}" stroke-width="1.9" ${_draw(pts.split(' ').map(t => t.split(',').map(Number)))}/>`
  // 추세선(최소자승 직선, 점선) — 값이 시간에 따라 어느 방향으로 흐르는지 참고용.
  //   관리한계·평균선과 헷갈리지 않게 색을 달리하고 기울기를 툴팁에 적는다.
  if (points.length >= 3) {
    const n = points.length, xs = points.map((_, i) => i), ys = points.map(p => +p.v)
    const mx = xs.reduce((a2, v) => a2 + v, 0) / n, my = ys.reduce((a2, v) => a2 + v, 0) / n
    const den = xs.reduce((a2, v) => a2 + (v - mx) * (v - mx), 0) || 1
    const slope = xs.reduce((a2, v, i) => a2 + (v - mx) * (ys[i] - my), 0) / den
    const y0 = my - slope * mx, y1 = y0 + slope * (n - 1)
    s += `<line x1="${X(0).toFixed(1)}" y1="${Y(y0).toFixed(1)}" x2="${X(n - 1).toFixed(1)}" y2="${Y(y1).toFixed(1)}" stroke="${C.lilac}" stroke-width="1.3" stroke-dasharray="6 4" opacity="0.75"><title>추세선 · 측정 1건당 ${rnd(slope)}</title></line>`
  }
  // 점을 하나씩 찍는다 — ①관리한계(수동값이 있으면 그 값, 없으면 ±3σ)를 벗어난 점=빨강(가장 심각) ②패턴 경보 점=주황 ③그 외=기본색
  points.forEach((p, i) => {
    const v = +p.v, out = v > ucl || v < lcl, pf = flagPts.has(i)   // out=한계이탈, pf=패턴경보
    const col = out ? C.bad : pf ? C.warn : C.accent, r = out ? 2.8 : pf ? 2.6 : 1.8   // 색·크기: 심각도 순
    const tip = out ? ' (관리한계 벗어남)' : pf ? ' (패턴 경보)' : ''
    s += `<circle cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="${r}" fill="${col}" stroke="var(--chart-ink-line)" stroke-width="1"><title>${p.batch ? p.batch + ' · ' : ''}${p.label} · ${rnd(v)}${tip}</title></circle>`
  })
  // 마우스가 가리키는 점(opt.hi) — 세로 안내선과 테두리. 값·배치 글자는 그림 밖 위 한 줄이 말한다(화면 쪽)
  if (opt.hi != null && opt.hi >= 0 && points[opt.hi] && !isNaN(+points[opt.hi].v)) {
    const hx = X(opt.hi).toFixed(1), hy = Y(+points[opt.hi].v).toFixed(1)
    s += `<line x1="${hx}" x2="${hx}" y1="${padT}" y2="${h - padB}" stroke="var(--chart-ink)" stroke-width="0.8" stroke-dasharray="3 2" opacity="0.6"/><circle cx="${hx}" cy="${hy}" r="4.5" fill="none" stroke="var(--chart-ink)" stroke-width="1.4"/>`
  }
  // ── 경보 배지 ── 패턴이 잡히면 위쪽 전용 띠(padT로 비워 둔 자리)에 주황 알약으로 표시.
  //    그래프 영역 밖이라 UCL 선·글자와 겹치지 않는다. 폭이 모자라면 남은 개수를 '+N'으로 접는다.
  if (pat.alerts.length) {
    let bx = 2, drawn = 0   // bx = 다음 알약을 그릴 가로 위치, drawn = 지금까지 그린 개수
    const RIGHT = w - padR - 26   // '+N'을 넣을 자리를 남겨 둔 오른쪽 한계
    for (const a of pat.alerts) {
      const bw = a.t.length * 7.6 + 24   // 글자 수에 맞춘 알약 너비(⚠ 표시 자리 포함)
      if (bx + bw > RIGHT) break        // 더 그리면 넘치므로 멈추고 나머지는 '+N'으로
      s += `<rect x="${bx.toFixed(1)}" y="1" width="${bw.toFixed(1)}" height="${BADGE_H - 3}" rx="6.5" fill="var(--chart-alert-bg)" stroke="var(--chart-alert)" stroke-width="0.8"/>`
      s += `<text x="${(bx + 7).toFixed(1)}" y="${(BADGE_H - 5).toFixed(1)}" font-size="10" font-weight="700" fill="var(--chart-alert)">⚠ ${a.t}</text>`
      bx += bw + 4; drawn++
    }
    const rest = pat.alerts.length - drawn
    if (rest > 0) s += `<text x="${(bx + 2).toFixed(1)}" y="${(BADGE_H - 5).toFixed(1)}" font-size="10" font-weight="700" fill="var(--chart-alert)">+${rest}</text>`
  }
  return s + '</svg>'
}

// ════════ [11] 산점도 · 박스플롯 — 데이터 분석 탭에서 변수 관계·분포를 보여주는 그래프 ════════
// 산점도 — 입력변수(x) vs 타깃(y) + 추세선(최소제곱). RF 중요변수 시각화용.
export function scatterChart(points, opt = {}) {
  // points = [{x: 입력변수 값, y: 결과지표 값, bad: 불량 여부, num: 배치번호}, ...]
  const w = opt.w || 300, h = opt.h || 200, padL = 38, padR = 10, padT = 24, padB = 26   // 그림 크기(px)와 상하좌우 여백(위는 세로축 이름 한 줄만큼 비운다)
  if (!points || points.length < 2) return '<div style="color:var(--chart-faint);font-size:12px">점 부족</div>'   // 점이 2개 미만이면 관계를 볼 수 없음
  const xs = points.map(p => p.x), ys = points.map(p => p.y)   // 가로값들 / 세로값들만 따로 모은다
  const xlo = Math.min(...xs), xhi = Math.max(...xs), ylo = Math.min(...ys), yhi = Math.max(...ys)   // 각 축의 최소·최대
  const xr = (xhi - xlo) || 1, yr = (yhi - ylo) || 1   // 각 축의 폭(모두 같은 값이면 0이 되므로 1로)
  const X = v => padL + (w - padL - padR) * (v - xlo) / xr        // 입력변수 값을 가로좌표(px)로
  const Y = v => h - padB - (h - padT - padB) * (v - ylo) / yr    // 결과지표 값을 세로좌표(px)로
  // 최소제곱 추세선 — 점들의 한가운데를 지나며 전체 경향을 나타내는 직선을 구한다
  const n = points.length, mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n   // 점 개수, x 평균, y 평균
  // sxy = x·y가 함께 움직인 정도, sxx = x가 흩어진 정도. 점을 하나씩 더해가며 누적한다
  let sxy = 0, sxx = 0; points.forEach(p => { sxy += (p.x - mx) * (p.y - my); sxx += (p.x - mx) ** 2 })
  const slope = sxx ? sxy / sxx : 0, b0 = my - slope * mx   // slope=직선의 기울기, b0=y절편(x가 0일 때의 값)
  let s = `<svg width="100%" viewBox="0 0 ${w} ${h}" style="max-width:${w}px">`
  // 가로 격자선 3줄 + 왼쪽 눈금 숫자(위에서 아래로 = 큰 값에서 작은 값)
  for (let i = 0; i <= 2; i++) { const yy = padT + (h - padT - padB) * i / 2, v = yhi - yr * i / 2; s += `<line x1="${padL}" x2="${w - padR}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}" stroke="var(--chart-grid)" stroke-dasharray="3 4"/><text x="${padL - 4}" y="${(yy + 3).toFixed(1)}" text-anchor="end" font-size="8" fill="var(--chart-faint)">${(+v.toFixed(2))}</text>` }
  // 점을 하나씩 찍는다 — 불량(bad) 배치는 빨강, 정상은 파랑
  points.forEach(p => { s += `<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="2.6" fill="${p.bad ? C.bad : C.accent}" stroke="var(--chart-ink-line)" stroke-width="1" opacity="0.6"><title>${opt.xlabel || 'x'} ${p.x} · ${opt.ylabel || 'y'} ${p.y}${p.num ? ' · ' + byy() + '#' + p.num : ''}</title></circle>` })
  // 추세선 — 가로축 왼쪽 끝과 오른쪽 끝에서의 예측값을 이어 빨간 점선으로
  s += `<line x1="${X(xlo).toFixed(1)}" y1="${Y(b0 + slope * xlo).toFixed(1)}" x2="${X(xhi).toFixed(1)}" y2="${Y(b0 + slope * xhi).toFixed(1)}" stroke="${C.prodB}" stroke-width="1.6" stroke-dasharray="4 3"/>`
  s += `<text x="${((padL + w - padR) / 2).toFixed(1)}" y="${h - 6}" text-anchor="middle" font-size="9" fill="var(--chart-text)">${opt.xlabel || ''} →</text>`
  // 세로축 이름은 그림 위쪽 빈 줄에 — 점·눈금 위에 겹쳐 쓰면 둘 다 안 읽힌다
  s += `<text x="2" y="10" font-size="9" fill="var(--chart-text)">↑ ${opt.ylabel || ''}</text>`
  return s + '</svg>'
}

// 박스플롯 — 주요 변수별 분포(5수요약). 변수마다 세로 상자 한 칸(두 군 비교 boxPairs와 같은 읽기 방향).
//   각 칸은 자기 스케일(min~max) · 상자=Q1~Q3 · 가로 굵은 선=중앙값 · ◇=평균 · 위 숫자=평균 ·
//   점=배치 하나 · 빨간 점=이상치(1.5·IQR 밖) · 타깃=주황 강조.
export function boxplotSVG(boxes, opt = {}) {
  // boxes = 변수별 분포 요약 목록 [{label, min, q1, med, q3, max, whislo, whishi, mean, outliers, vals, n, is_target}, ...]
  if (!boxes || !boxes.length) return '<div style="color:var(--chart-faint);font-size:12px">박스플롯 데이터 없음</div>'   // 데이터가 없으면 안내문만
  // 열 수는 항목 수에 맞춘다 — 폭 기준으로만 정하면 항목이 적을 때 오른쪽이 빈다
  const cellW = 150, cols = Math.max(1, Math.min(Math.floor((opt.w || 1100) / cellW), boxes.length))
  const w = cols * cellW, cw = cellW, rowsN = Math.ceil(boxes.length / cols)
  // TOP=제목·평균 숫자 자리 — 제목(+14) → 평균 숫자(+32) → 그림 시작(+52)으로 사이사이 여백을 확보. BOT=중앙값 표기 자리
  const plotH = 120, TOP = 52, BOT = 20, cellH = TOP + plotH + BOT, H = rowsN * cellH + 4
  const rnd = v => Math.abs(v) >= 100 ? Math.round(v) : +(+v).toFixed(Math.abs(v) < 1 ? 4 : 2)   // 값 표기 자릿수 정리
  const cut = t => { const x = '' + t; return x.length > 14 ? x.slice(0, 13) + '…' : x }   // 긴 이름은 옆 칸 침범 방지
  let s = `<svg width="100%" viewBox="0 0 ${w} ${H}" style="max-width:${Math.round(w * 1.12)}px;font-family:inherit">`
  boxes.forEach((b, i) => {   // 변수를 하나씩 한 칸으로 그린다(b=한 변수의 분포 요약)
    const cx = (i % cols) * cw + cw / 2, ty = Math.floor(i / cols) * cellH
    const top = ty + TOP, base = top + plotH
    const dmin = b.min, dr = (b.max - dmin) || 1   // 그 변수만의 값 범위(칸마다 자기 스케일 — 이상치까지 포함)
    const Y = v => base - plotH * (Math.min(Math.max(v, dmin), b.max) - dmin) / dr   // 값→세로좌표(위=큰 값)
    // 타깃(주목 중인) 변수는 주황으로 강조, 나머지는 파랑
    const tgt = b.is_target, col = tgt ? C.prodB : C.accent   // 상자 면은 같은 색을 옅게(fill-opacity) — 별색을 두면 카드의 다른 파랑과 톤이 어긋난다
    s += `<text x="${cx.toFixed(1)}" y="${ty + 14}" text-anchor="middle" font-size="12" font-weight="${tgt ? 800 : 700}" fill="${tgt ? 'var(--warn)' : 'var(--chart-ink)'}">${cut(b.label)}${tgt ? ' ◀타깃' : ''}<title>${b.label}</title></text>`
    // 평균 숫자는 제목 아래 고정 줄 — 상자 위에 띄우면 그림 꼭대기 값과 제목이 겹친다
    s += `<text x="${cx.toFixed(1)}" y="${ty + 32}" text-anchor="middle" font-size="10" font-weight="700" fill="${tgt ? 'var(--warn)' : 'var(--info)'}">${rnd(b.mean)}</text>`
    s += `<line x1="${(cx - 40).toFixed(1)}" x2="${(cx + 40).toFixed(1)}" y1="${base}" y2="${base}" stroke="var(--chart-grid)"/>`
    s += `<line x1="${cx.toFixed(1)}" x2="${cx.toFixed(1)}" y1="${Y(b.whishi).toFixed(1)}" y2="${Y(b.whislo).toFixed(1)}" stroke="var(--chart-faint)" stroke-width="1.2"/>`
    const bh = Math.max(1.5, Y(b.q1) - Y(b.q3))   // 상자 높이(너무 얇으면 최소 1.5px)
    s += `<rect x="${(cx - 16).toFixed(1)}" y="${Y(b.q3).toFixed(1)}" width="32" height="${bh.toFixed(1)}" rx="2.5" fill="${col}" fill-opacity="0.18" stroke="${col}" stroke-width="1.3"><title>${b.label}&#10;Q1 ${rnd(b.q1)} · 중앙 ${rnd(b.med)} · Q3 ${rnd(b.q3)}&#10;수염 ${rnd(b.whislo)}~${rnd(b.whishi)} · 평균 ${rnd(b.mean)} · n=${b.n}</title></rect>`
    s += `<line x1="${(cx - 18).toFixed(1)}" x2="${(cx + 18).toFixed(1)}" y1="${Y(b.med).toFixed(1)}" y2="${Y(b.med).toFixed(1)}" stroke="${col}" stroke-width="2.2"/>`
    const my = Y(b.mean)   // 평균 위치 — 흰 마름모(<path>=선/도형 그리기 명령)
    s += `<path d="M${cx.toFixed(1)} ${(my - 4).toFixed(1)} L${(cx + 3.6).toFixed(1)} ${my.toFixed(1)} L${cx.toFixed(1)} ${(my + 4).toFixed(1)} L${(cx - 3.6).toFixed(1)} ${my.toFixed(1)} Z" fill="var(--chart-paper)" stroke="${col}" stroke-width="1"/>`
    // 스웜 — 개별 배치 값을 상자 위에 점으로(요약만으로는 실제 흩어짐·군집이 안 보인다)
    ;(b.vals || []).forEach((v, vi) => {
      const jx = ((vi * 37) % 19 - 9) * 1.0   // 결정론적 좌우 흩뿌림(±9px) — 난수를 쓰면 새로고침마다 바뀐다
      s += `<circle cx="${(cx + jx).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="1.9" fill="${col}" fill-opacity="0.45"><title>${rnd(v)}</title></circle>`
    })
    // 이상치(수염 밖으로 벗어난 값)가 있으면 하나씩 빨간 점으로 찍는다
    ;(b.outliers || []).forEach((v, vi) => { const jx = ((vi * 53) % 11 - 5) * 1.0
      s += `<circle cx="${(cx + jx).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="2.3" fill="${C.bad}" opacity="0.8"><title>이상치 ${rnd(v)}</title></circle>` })
    s += `<text x="${cx.toFixed(1)}" y="${base + 14}" text-anchor="middle" font-size="9" fill="var(--chart-faint)">중앙값 ${rnd(b.med)}</text>`
  })
  return s + '</svg>'
}

// 두 그룹 분포 비교(전↔후 · 낮은군↔높은군) — 항목마다 세로 상자그림 두 개를 나란히.
//   평균 막대 두 개는 "얼마나 차이나 보이나"만 남고 "두 군이 실제로 갈라지나(분포가 겹치나)"가
//   안 보인다. 상자=Q1~Q3(가운데 절반) · 가로 굵은 선=중앙값 · ◇=평균 · 수염=1.5·IQR 안의 범위.
//   값 비교 그림의 관례대로 값 축을 세로로 둔다(막대그래프와 같은 읽기 방향).
//   두 상자가 많이 겹치면 평균이 달라 보여도 개별 배치로는 섞여 있다는 뜻(차이 약함).
export function boxPairs(items, opt = {}) {
  // items = [{label, a(왼쪽 군 상자요약), b(오른쪽 군 상자요약), color(오른쪽 군 색)}], opt = {w, aName, bName}
  const its = (items || []).filter(it => it.a && it.b)
  if (!its.length) return '<div style="color:var(--chart-faint);font-size:12px">비교할 항목 없음</div>'
  // 열 수는 항목 수에 맞춘다 — 폭 기준으로만 정하면 항목이 적을 때 오른쪽이 통째로 빈다
  // 칸 폭은 항목이 적으면 넓힌다(180~240) — 항목 수가 열 수를 정하므로, 고정 폭이면 항목이
  //   적을 때 그림이 카드보다 훨씬 좁아져 오른쪽이 통째로 빈다. 늘리는 것은 칸이지 글자가 아니다.
  const _wAvail = opt.w || 1300
  const cellW = Math.max(180, Math.min(240, Math.floor(_wAvail / Math.max(1, its.length))))
  const cols = Math.max(1, Math.min(Math.floor(_wAvail / cellW), its.length))
  const w = cols * cellW, cw = cellW, rowsN = Math.ceil(its.length / cols)
  // TOP=이름·평균 숫자 자리 — 제목(+14) → 평균 숫자(+32) → 그림 시작(+52)으로 사이사이 여백을 확보
  const TOP = 52, plotH = 120, cellH = TOP + plotH + 24, H = rowsN * cellH + 4   // plotH=상자가 설 수 있는 세로 범위, 아래 24px=군 이름
  const rnd = v => Math.abs(v) >= 100 ? Math.round(v) : +(+v).toFixed(Math.abs(v) < 1 ? 3 : 2)
  const cut = t => { const x = '' + t; return x.length > 14 ? x.slice(0, 13) + '…' : x }   // 긴 이름은 옆 칸 침범 방지
  // 카드 폭에 맞춰 늘어나되 **1.12배까지만** — SVG를 늘리면 글자도 같은 비율로 커진다.
  //   1.6배로 두면 12px 이름표가 화면에서 17px로 보여, 그림보다 글자가 먼저 눈에 들어온다
  //   (실측: viewBox 900 → 화면 1283px, 1.43배). 남는 폭은 비워 두는 편이 낫다.
  let s = `<svg width="100%" viewBox="0 0 ${w} ${H}" style="max-width:${Math.round(w * 1.12)}px;font-family:inherit">`
  its.forEach((it, i) => {
    const cx = (i % cols) * cw + cw / 2, ty = Math.floor(i / cols) * cellH
    const top = ty + TOP, base = top + plotH   // base = 상자들이 서 있는 바닥선
    const lo = Math.min(it.a.whislo, it.b.whislo), hi = Math.max(it.a.whishi, it.b.whishi)
    const Y = v => base - plotH * ((Math.min(Math.max(v, lo), hi) - lo) / ((hi - lo) || 1e-9))   // 값→세로좌표(위=큰 값)
    const col = it.color || C.accent
    s += `<text x="${cx.toFixed(1)}" y="${ty + 14}" text-anchor="middle" font-size="12" font-weight="700" fill="var(--chart-ink)">${cut(it.label)}<title>${it.label}</title></text>`
    s += `<line x1="${(cx - 58).toFixed(1)}" x2="${(cx + 58).toFixed(1)}" y1="${base}" y2="${base}" stroke="var(--chart-grid)"/>`
    // 상자 하나 그리기 — bx=상자요약, x=상자 중심 x, fill=색, bold=평균 숫자를 굵게(오른쪽 군 강조)
    const box = (bx, x, fill, bold) => {
      s += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${Y(bx.whishi).toFixed(1)}" y2="${Y(bx.whislo).toFixed(1)}" stroke="${fill}"/>`
      s += `<rect x="${(x - 16).toFixed(1)}" y="${Y(bx.q3).toFixed(1)}" width="32" height="${Math.max(1.5, Y(bx.q1) - Y(bx.q3)).toFixed(1)}" rx="2" fill="${fill}" fill-opacity="0.3" stroke="${fill}"/>`
      s += `<line x1="${(x - 18).toFixed(1)}" x2="${(x + 18).toFixed(1)}" y1="${Y(bx.med).toFixed(1)}" y2="${Y(bx.med).toFixed(1)}" stroke="${fill}" stroke-width="2.2"/>`
      s += `<path d="M ${x.toFixed(1)} ${(Y(bx.mean) - 4.2).toFixed(1)} l 4.2 4.2 l -4.2 4.2 l -4.2 -4.2 Z" fill="none" stroke="${fill}" stroke-width="1.3"/>`
      // 스웜 — 개별 값을 상자 위에 점으로. 같은 값대에 점이 몰리면 결정론적 지그재그로 좌우로 벌린다
      //   (요약 상자만으로는 실제 분포 모양·군집·이상치가 안 보인다)
      ;(bx.vals || []).forEach((v, vi) => {
        const jx = ((vi * 37) % 19 - 9) * 1.0   // 결정론적 좌우 흩뿌림(±9px) — 난수를 쓰면 새로고침마다 바뀐다
        s += `<circle cx="${(x + jx).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="2" fill="${fill}" fill-opacity="0.5"><title>${rnd(v)}</title></circle>`
      })
      // 평균 숫자는 제목 아래 고정 줄에(왼쪽 군·오른쪽 군 각자 자기 상자 위) — 표를 다시 안 봐도 값을 읽을 수 있게
      s += `<text x="${x.toFixed(1)}" y="${ty + 32}" text-anchor="middle" font-size="${bold ? 10 : 9.5}"${bold ? ' font-weight="700"' : ''} fill="${bold ? fill : 'var(--chart-faint)'}">${rnd(bx.mean)}</text>`
    }
    box(it.a, cx - 27, C.planBar, false)
    box(it.b, cx + 27, col, true)
    s += `<text x="${(cx - 27).toFixed(1)}" y="${base + 15}" text-anchor="middle" font-size="10.5" fill="var(--chart-faint)">${opt.aName || '전'}</text>`
    s += `<text x="${(cx + 27).toFixed(1)}" y="${base + 15}" text-anchor="middle" font-size="10.5" fill="var(--info)">${opt.bName || '후'}</text>`
  })
  return s + '</svg>'
}

// 제조사별 분포 — 박스플롯 위에 배치 하나하나를 점으로 얹은 그림.
//   평균 막대 하나로는 "얼마나 흩어져 있나 · 어느 배치가 튀나 · 두 제조사가 실제로 겹치나"가 안 보인다.
//   상자=Q1~Q3(가운데 절반) · 굵은 세로선=중앙값 · 수염=1.5·IQR 안의 범위
//   점=배치 하나(빨강=Fail · 흐린 점=여러 제조사가 섞인 배치) · 주황 점선=투입비중 가중평균
//   가로축은 모든 제조사가 같은 자 — 그래야 상자 위치를 눈으로 비교할 수 있다.
export function boxSwarm(groups, opt = {}) {
  // groups = [{maker, n, q1, med, q3, whislo, whishi, mean, pts:[{v, num, share, fail}]}]
  if (!groups || !groups.length) return '<div style="color:var(--chart-faint);font-size:12px">분포 데이터 없음</div>'
  // 세로 상자 — 제조사가 가로로 나란히, 값 축은 세로(두 군 비교·주요 변수 박스플롯과 같은 읽기 방향)
  const w = opt.w || 420, padL = 42, padR = 8, TOP = 12, BOT = 30
  const Hh = opt.h || 210, plotH = Hh - TOP - BOT
  let lo = Infinity, hi = -Infinity   // lo~hi = 전 제조사를 통틀어 값이 놓인 범위(공통 세로 눈금)
  // 제조사를 하나씩(g) 돌며 점과 수염 끝까지 훑어 최소·최대를 찾는다
  groups.forEach(g => {
    (g.pts || []).forEach(p => { if (p.v < lo) lo = p.v; if (p.v > hi) hi = p.v })
    lo = Math.min(lo, g.whislo); hi = Math.max(hi, g.whishi)
  })
  const gap = (hi - lo) * 0.06 || 1; lo -= gap; hi += gap   // 양 끝 점이 그림 가장자리에 붙지 않게 6%씩 여유
  const span = (hi - lo) || 1
  const Y = v => TOP + plotH * (1 - (v - lo) / span)   // 값 → 세로좌표(위=큰 값)
  const rnd = v => Math.abs(v) >= 100 ? Math.round(v) : +(+v).toFixed(Math.abs(v) < 1 ? 3 : 2)
  const wm = opt.wmeans || {}   // wm = 제조사별 투입비중 가중평균(섞인 배치까지 반영한 대표값)
  let s = `<svg width="100%" viewBox="0 0 ${w} ${Hh}" style="max-width:${w}px;font-family:inherit">`
  // 가로 격자 3줄 + 왼쪽 눈금 숫자(위=큰 값)
  for (let i = 0; i <= 2; i++) {
    const v = hi - span * i / 2, y = (TOP + plotH * i / 2).toFixed(1)
    s += `<line x1="${padL}" x2="${w - padR}" y1="${y}" y2="${y}" stroke="var(--chart-grid)" stroke-dasharray="3 4"/>`
    s += `<text x="${padL - 4}" y="${(+y + 3).toFixed(1)}" text-anchor="end" font-size="8" fill="var(--chart-faint)">${rnd(v)}</text>`
  }
  const colW = (w - padL - padR) / groups.length   // 제조사 한 칸의 폭
  // 제조사를 한 칸씩 그린다(g = 제조사 1곳, gi = 몇 번째 칸)
  groups.forEach((g, gi) => {
    const cx = padL + colW * (gi + 0.5)
    // 가장 좋은 제조사는 초록, 가장 나쁜 쪽은 빨강, 나머지(방향 없는 지표 포함)는 파랑 — 상자·점은 파스텔 면 색, 이름은 시맨틱 글씨 토큰
    const col = g.maker === opt.best ? C.good : g.maker === opt.worst ? C.bad : C.accent
    const colT = g.maker === opt.best ? 'var(--good)' : g.maker === opt.worst ? 'var(--bad)' : 'var(--info)'
    // 수염(세로선)과 양 끝 마감선
    s += `<line x1="${cx.toFixed(1)}" x2="${cx.toFixed(1)}" y1="${Y(g.whishi).toFixed(1)}" y2="${Y(g.whislo).toFixed(1)}" stroke="var(--chart-faint)" stroke-width="1.1"/>`
    ;[g.whislo, g.whishi].forEach(v => { s += `<line x1="${(cx - 7).toFixed(1)}" x2="${(cx + 7).toFixed(1)}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="var(--chart-faint)" stroke-width="1.1"/>` })
    const bh = Math.max(1.5, Y(g.q1) - Y(g.q3))   // 상자 높이(너무 얇으면 최소 1.5px)
    // 상자는 옅게만 칠한다 — 그 위에 배치 점을 겹쳐 찍기 때문에 진하면 점이 묻힌다
    s += `<rect x="${(cx - 17).toFixed(1)}" y="${Y(g.q3).toFixed(1)}" width="34" height="${bh.toFixed(1)}" rx="2" fill="${col}" fill-opacity="0.1" stroke="${col}" stroke-width="1.2"><title>${g.maker}&#10;Q1 ${rnd(g.q1)} · 중앙 ${rnd(g.med)} · Q3 ${rnd(g.q3)}&#10;수염 ${rnd(g.whislo)}~${rnd(g.whishi)} · n=${g.n}</title></rect>`
    s += `<line x1="${(cx - 19).toFixed(1)}" x2="${(cx + 19).toFixed(1)}" y1="${Y(g.med).toFixed(1)}" y2="${Y(g.med).toFixed(1)}" stroke="${col}" stroke-width="2.2"/>`
    // 배치 점 — 상자 위에 겹쳐 찍는다. 상자만 있으면 '몇 개짜리 분포인지'가 안 보인다.
    //   값이 비슷한 점끼리 겹치지 않게, 세로 5px 칸에 몇 번째로 들어왔는지로 좌우 층을 정한다.
    const lane = {}   // lane = 세로 칸 번호 → 그 칸에 이미 찍은 점 수
    ;[...(g.pts || [])].sort((a, b) => a.v - b.v).forEach(p => {
      const py = Y(p.v), key = Math.round(py / 5)
      const k = lane[key] || 0; lane[key] = k + 1
      // k번째 점의 층: 0 → 가운데, 1 → 오른쪽, 2 → 왼쪽, 3 → 오른오른 … 순으로 번갈아 벌린다
      const dx = Math.max(-14, Math.min(14, Math.ceil(k / 2) * (k % 2 ? 1 : -1) * 4.2))
      const mix = (p.share || 1) < 0.99   // 여러 제조사가 섞인 배치 = 이 제조사 몫이 100%가 아닌 점
      s += `<circle cx="${(cx + dx).toFixed(1)}" cy="${py.toFixed(1)}" r="2.5" fill="${col}" fill-opacity="${mix ? 0.35 : 0.72}" stroke="var(--chart-ink-line)" stroke-width="0.5"><title>${byy()}#${p.num} · ${rnd(p.v)}${mix ? ` · ${g.maker} ${Math.round(p.share * 100)}%` : ''}</title></circle>`
    })
    // 가중평균 — 상자(주 제조사 기준)와 달리 섞인 배치까지 비중만큼 반영한 대표값이라 따로 표시
    if (wm[g.maker] != null) {
      const my = Y(wm[g.maker]).toFixed(1)
      s += `<line x1="${(cx - 21).toFixed(1)}" x2="${(cx + 21).toFixed(1)}" y1="${my}" y2="${my}" stroke="${C.warn}" stroke-width="1.4" stroke-dasharray="3 2"><title>가중평균 ${rnd(wm[g.maker])}</title></line>`
    }
    // 아래 축: 제조사 이름(색) + 배치 수
    s += `<text x="${cx.toFixed(1)}" y="${Hh - 16}" text-anchor="middle" font-size="11" font-weight="700" fill="${colT}">${g.maker}</text>`
    s += `<text x="${cx.toFixed(1)}" y="${Hh - 5}" text-anchor="middle" font-size="8.5" fill="var(--chart-faint)">${g.n}배치 · 중앙 ${rnd(g.med)}</text>`
  })
  return s + '</svg>'
}

export function statusCards(H, S) {
  const nh = nowH(H), lanes = H.lanes, byLane = {}   // nh=지금이 몇 시간째인지, byLane='설비 → 지금 그 설비에서 돌고 있는 기록' 표
  // 실적+계획 막대를 하나씩 보며, 지금 시각이 그 막대의 시작~끝 사이면 '가동 중'으로 본다.
  // 같은 설비에 여러 개가 걸리면 더 늦게 시작한 쪽(=최신)을 남긴다.
  H.hist_actual.concat(S ? S.fwd : []).forEach(b => { if (b.start <= nh && nh < b.end) { if (!byLane[b.lane] || b.start > byLane[b.lane].start) byLane[b.lane] = b } })
  // 그 설비의 세부공정 목록 고르기 — 1차 반응기면 R1 목록, 2차 반응기면 R2 목록, 나머지 설비는 세부공정 없음(null)
  const subList = lane => lane.indexOf('R1') === 0 ? SUBSTEPS.R1 : lane.indexOf('R2') === 0 ? SUBSTEPS.R2 : null
  // subAt = 그 설비에서 '지금 몇 번째 세부공정을 하고 있는지' 찾아준다. el=시작 후 지난 시간, dur=그 스텝 전체 시간
  function subAt(lane, el, dur) { const ss = subList(lane); if (!ss) return null; const des = ss.reduce((a, b) => a + b[1], 0), sc = dur > 0 ? dur / des : 1; let acc = 0   // des=설계 시간 합, sc=실제/설계 비율, acc=여기까지 누적 시간
    // 세부공정을 앞에서부터 하나씩 더해가며, 지난 시간(el)이 걸리는 구간을 찾으면 그것이 현재 세부공정(마지막까지 못 찾으면 마지막 것)
    for (let i = 0; i < ss.length; i++) { const w = ss[i][1] * sc; if (el < acc + w || i === ss.length - 1) return { name: ss[i][0], run: Math.max(0, el - acc), des: ss[i][1] * sc }; acc += w } }
  // 설비 순서대로 돌면서 가동 중인 것만 남기고(filter), 각각을 카드용 정보로 바꾼다(map)
  return lanes.map(l => byLane[l.id]).filter(Boolean).map(b => {
    const el = nh - b.start, dur = b.end - b.start, sub = subAt(b.lane, el, dur)   // el=시작 후 경과시간, dur=총 소요시간, sub=현재 세부공정
    // 카드에 쓸 이름: 제품B → 정비(Event) → 그 외 일반 배치는 '26#번호'
    const lab = isRec(b) ? '제품 B-' + pnum(b) : b.kind === 'maint' ? 'Event' : bNo(b.batch)
    const num = parseInt(('' + b.batch).split('#').pop()) || 7   // 배치 번호(숫자). 못 읽으면 7로 둔다
    // 카드 한 장에 필요한 값들을 모아서 돌려준다(설비명·탱크명·현재 세부공정·진행률 계산용 시간 등)
    return { lab, lane: b.lane, step: STEPNM[b.lane], tank: TANK[b.lane], start: b.start, end: b.end,
      status: sub ? sub.name : STEPNM[b.lane] + ' 진행', opRun: sub ? sub.run : el, opDes: sub ? sub.des : dur, totRun: el, totDes: dur,
      color: isRec(b) ? C.prodB : b.kind === 'maint' ? C.maint : C.accent,
      // 공정 메모(더미) — 배치번호를 4로 나눈 나머지에 따라 세 문구 중 하나를 고정 배정(같은 배치는 항상 같은 문구)
      num, note: num % 4 === 0 ? 'SV-90 워싱 후 진행' : num % 4 === 1 ? '원료 Lot 교체분' : '특이사항 없음' }
  })
}

// ════════ [13] 세부 공정 그래프(processGraph) — 설비 카드를 클릭하면 뜨는 온도·유량 그래프 ════════
// 가동 설비/배치 리포트에서 설비를 클릭하면 뜨는 ProcGraphModal이 이 함수를 쓴다.
// 온도/유량 시계열 + 스텝별 관리한계(UCL/LCL)를 그리고, 관리범위 안에 머문 비율을 점수로 함께 낸다.
// num: 배치번호(결정론적), stepName: 현재 스텝명(라벨). 반환 {svg, score, anyOut}
// 스텝마다 SPC(관리한계)가 다름 — 온도 SPC선·유량 SPC선을 스텝별로 따로 그림(계단형).
// mk()는 **글자열만** 가린다 — 이 함수는 객체({svg, pts, …})를 돌려주므로 mk를 씌워도 아무것도 안 가려졌다.
//   mkDeep은 객체 속 글자열까지 따라 들어간다(SVG 본문과 구간 이름 둘 다).
export function processGraph(num, stepName = '', opt = {}) { return mkDeep(_processGraph(num, stepName, opt)) }
function _processGraph(num, stepName = '', opt = {}) {
  // w·h = 그림 너비·높이(px), padL/padR = 좌·우 여백(눈금 자리), padT/padB = 위·아래 여백(구간 이름표·교대조 띠 자리)
  const w = opt.w || 940, h = opt.h || 300, padL = 46, padT = 34, padB = 44   // 위 = 구간 이름 두 줄 · 아래 = 시각 눈금 + 교대조 띠 · 오른쪽 여백(padR)은 자 개수로 아래에서
  const N = 96   // 그래프를 96개 시점으로 잘게 나눠 측정값을 만든다(점 96개짜리 선)
  // sd = 0~1 사이의 '가짜 난수'. 배치번호와 위치로 값을 정하므로 같은 배치는 항상 같은 그래프가 나온다(새로고침해도 안 변함)
  const sd = i => _sd(num * 1.31 + i * 0.37)
  // 스텝(구간)별 SPC — 온도(℃) tLcl/tUcl, 유량(kg/h) fLcl/fUcl. 각 스텝마다 관리범위가 다르다.
  // data/process_spec.csv(백엔드) 기반 — 구간 시간·온도/유량 범위를 그 CSV에서 가져온다. 없으면 기본값(폴백).
  const _DEF_PH = [
    { a: 0.00, b: 0.18, nm: 'CV-10 Feeding', col: 'var(--chart-band1)', tLcl: -5, tUcl: 18, fLcl: 2.5, fUcl: 6.0 },
    { a: 0.18, b: 0.42, nm: 'Cold Aging', col: 'var(--chart-band2)', tLcl: 34, tUcl: 46, fLcl: 0.0, fUcl: 1.2 },
    { a: 0.42, b: 0.62, nm: 'Heat-up', col: 'var(--chart-band1)', tLcl: 38, tUcl: 66, fLcl: 0.0, fUcl: 1.2 },
    { a: 0.62, b: 1.00, nm: 'Warm Aging', col: 'var(--chart-band2)', tLcl: 54, tUcl: 70, fLcl: 0.0, fUcl: 1.2 },
  ]
  let PH = _DEF_PH   // PH = 실제로 쓸 구간 목록(각 구간의 a=시작 비율 0~1, b=끝 비율, nm=이름, tLcl/tUcl=온도 관리범위, fLcl/fUcl=유량 관리범위)
  const _pbs = PROC_SPEC && PROC_SPEC.phases_by_step   // 백엔드가 준 '스텝별 구간 정의'(없을 수도 있음)
  if (_pbs) {   // 백엔드 정의가 있으면 위의 기본값 대신 그것으로 갈아끼운다
    const _norm = s => ('' + s).replace(/\s/g, '')   // 'Pre 정제'(STEPNM) ↔ 'Pre정제'(process key) 공백차 흡수
    const _sn = _norm(stepName)
    const _key = Object.keys(_pbs).find(k => _sn && _sn.indexOf(_norm(k)) === 0)   // 현재 스텝명으로 시작하는 열쇠를 찾는다
    const _ph = _pbs[_key] || _pbs['1차합성']   // 못 찾으면 1차합성 정의로 대신
    if (_ph && _ph.length) {   // 구간 정의가 실제로 있을 때만 변환
      const _tot = _ph.reduce((a, p) => a + p.dur_h, 0) || 1; let _acc = 0   // _tot=전체 소요시간, _acc=여기까지 누적시간
      // 각 구간의 시간을 '전체 대비 비율(0~1)'로 바꿔 가로 위치를 정하고, 홀짝으로 배경 음영색을 번갈아 준다
      PH = _ph.map((p, i) => { const a = _acc / _tot; _acc += p.dur_h; return { a, b: _acc / _tot, nm: p.phase, col: i % 2 ? 'var(--chart-band2)' : 'var(--chart-band1)', tLcl: p.temp_lo, tUcl: p.temp_hi, fLcl: p.flow_lo, fUcl: p.flow_hi, lim: p.lim || null, cond: p.cond || '', tag: p.cond_tag || '' } })
    }
  }
  // **실제로 그 구간에 머문 시간**이 오면 칸 너비를 그것으로 바꾼다.
  //   설계 비율로 나누면 실측 곡선의 봉우리가 엉뚱한 칸 위에 서고, 관리범위 띠도 어긋나
  //   멀쩡한 값이 이탈로 보인다(점수까지 거짓이 된다). 관리범위·조건 글자는 그대로 두고
  //   **가로 자리만** 실제 시간으로 바꾼다 — 범위는 구간 정의가 주는 것이 맞다.
  if (opt.phases && opt.phases.length) {
    const byName = new Map(PH.map(p => [p.nm, p]))
    const got = opt.phases.map((g, i) => {
      const src = byName.get(g.nm) || PH[Math.min(i, PH.length - 1)] || {}
      return { ...src, nm: g.nm || src.nm, a: g.a, b: g.b, sb: g.sb || '', eb: g.eb || '',   // sb·eb = 대시보드가 정한 경계의 근거(서버 /api/trend)
        col: i % 2 ? 'var(--chart-band2)' : 'var(--chart-band1)' }
    }).filter(p => p.b > p.a && p.tLcl != null)
    if (got.length) PH = got
  }
  // **시작 전 구간(lead-in)** — 수집기가 곡선을 첫 구간보다 조금 앞서 읽어 두면(mes_trend 의 lead) 첫 칸이 0 보다 뒤에서
  //   시작한다. 그 앞은 '아직 이 공정이 아닌' 시간이라 관리범위도 점수도 없고, 유량이 0 에서 올라오는 모습을 보여 주는
  //   자리다(현장: "DMA Feeding 그래프가 유량이 떠 있는 상태로 시작한다"). 칸을 설계 비율로 나눈 경우는 0 에서 시작한다.
  //   비율은 서버가 준 값(opt.lead = 수집기가 앞서 읽은 몫)이 먼저고, 없으면(옛 파일) 첫 칸의 시작으로 어림한다 — 첫 칸이 구간 표에서
  //   빠진 배치는 어림이 첫 칸 너비까지 '시작 전'으로 잡는다.
  const _ld = +(opt.lead || 0)
  const LEAD = (_ld > 0.004 && _ld < 0.9) ? { a: 0, b: _ld } : ((PH.length && PH[0].a > 0.004) ? { a: 0, b: PH[0].a } : null)
  const inLead = t => !!LEAD && t < LEAD.b
  // **뒤 여백** — 마지막 구간이 끝난 뒤(서버 /api/trend 의 post). '대기' = 그 배치가 아직 그 설비에 있다(다음 공정 전) · '이후' = 떠난 뒤.
  //   현장: "공정 끝나자마자 짤려 있어 답답하다 — 끝나고도 조금 더" · "40도 되면 쿨링 마무리 짓고 대기". 관리범위도 점수도 없다(시작 전과 같다)
  const POST = (opt.post || []).filter(p => p && p.b > p.a && p.a >= 0)
  const postAt = t => POST.find(p => t > p.a + 1e-6 && t <= p.b + 1e-6) || null
  // phaseAt = 진행 비율 t(0~1)가 어느 구간에 속하는지 찾아준다(못 찾으면 마지막 구간). 시작 전·첫 칸 앞의 틈은 첫 구간으로 본다(그림용)
  const phaseAt = t => PH.find(p => t >= p.a && t < p.b) || ((PH.length && t < PH[0].a) ? PH[0] : PH[PH.length - 1])
  // phaseIn = 그 시점이 **실제로 든** 구간(없으면 null) — 판정(점수·이탈)과 마우스 값에 쓴다. 구간과 구간 사이의 빈 틈(판정 DB 가 아무 구간도
  //   안 적은 시간)의 점은 어느 구간의 것도 아니다: phaseAt 처럼 마지막 구간으로 보면 그 구간의 관리범위로 재져 점수가 깎이고,
  //   마우스 한 줄이 엉뚱한 구간 이름과 '이탈'을 말한다. 맨 끝 점(t = 마지막 구간의 끝)은 마지막 구간이다.
  const _lastP = PH[PH.length - 1]
  const phaseIn = t => PH.find(p => t >= p.a && t < p.b) || ((_lastP && t >= _lastP.a && t <= _lastP.b + 1e-9) ? _lastP : null)
  // 온도/유량 시계열을 '그 스텝의 구간(phase) 정의'에서 생성 → 탱크(반응기/필터/용매제거/정제)마다 다른 그래프.
  //   온도 = 각 구간 중심(=SPC 밴드 중앙)으로 계단, 경계는 이동평균으로 부드럽게(피딩=낮게·숙성=평탄·승온=계단·컷=고온).
  //   유량 = 피딩류 구간(fUcl 큼)만 상승, 숙성=소량, 정제/여과=0.
  const overBatch = _sd(num * 3.7) > 0.62                  // 일부 배치만 SPC 초과
  const ophIdx = Math.floor(_sd(num * 5.1) * PH.length)    // 초과가 나타나는 구간(배치마다 달라 골고루)
  // ── 예시 온도 곡선은 **그 구간이 끝나는 조건**을 따라 움직인다 ──
  //   전에는 관리범위 한가운데를 구간 경계 너머까지 평균 내서, 탈기('47℃ 이하로 내려갈 때까지') 끝에서
  //   다음 구간(투입, 영하)의 값이 끌어내려 20℃ 까지 떨어진 곡선이 그려졌다 — 조건과 그림이 다른 말을 했다.
  //   조건 글에서 온도 숫자와 뜻을 읽는다(온도 숫자가 없는 조건 — 시간·유량·압력 — 은 관리범위 가운데에 머문다):
  //     '온도가 47℃ 도달까지'            → 앞 구간 끝 온도에서 47 까지 곧게 올라간다(승온)
  //     '온도가 47℃ 이하로 내려갈 때까지' → 47 위에 머물다 끝에서 47 로 내려온다(탈기·숙성 종료)
  //     '온도 55℃ 이하가 60분 지속되면 종료' → 같은 꼴
  const _tgt = c => { const m = /온도(?:가|는)?\s*(-?\d+(?:\.\d+)?)\s*(?:℃|°C|도)?|(-?\d+(?:\.\d+)?)\s*(?:℃|°C)/.exec(c || ''); return m ? +(m[1] != null ? m[1] : m[2]) : null }
  const _kind = c => !c ? 'hold' : /도달/.test(c) ? 'reach' : /(이하로\s*내려|이하가|이하로\s*떨어)/.test(c) ? 'fall' : 'hold'
  const _prof = PH.map((p, i) => {   // 구간마다 시작·머무는·끝 온도
    const ctr = (p.tLcl + p.tUcl) / 2, T = _tgt(p.cond), k = _kind(p.cond)
    const inBand = T != null && T >= p.tLcl - 5 && T <= p.tUcl + 5
    if (inBand && k === 'reach') return { kind: 'reach', end: T }
    if (inBand && k === 'fall') return { kind: 'fall', hold: Math.min(p.tUcl, Math.max(ctr, T + 3)), end: T }
    return { kind: 'hold', hold: ctr, end: ctr }
  })
  const _at = (pi, frac) => {   // 구간 pi 안에서 진행 비율 frac 일 때의 기준 온도
    const q = _prof[pi], prev = pi > 0 ? _prof[pi - 1].end : (q.kind === 'reach' ? q.end - 10 : q.hold)
    if (q.kind === 'reach') return prev + (q.end - prev) * frac
    // 짧은 경사는 **이 구간 범위 안에서** 시작한다 — 앞 구간 끝값(예: Pre정제 Heat-Up 끝 50℃)에서 그대로 올라오면 구간 첫머리가
    //   범위(70~98℃) 밖이라, 이탈을 심지 않은 배치도 점수가 깎이고 막 넘어온 진행 중 그래프는 0점이 된다. 흔들림(±1.2) 몫은 안쪽으로 둔다.
    const p = PH[pi], m = Math.min(2, Math.max(0, (p.tUcl - p.tLcl) / 2 - 0.01))
    const from = Math.min(p.tUcl - m, Math.max(p.tLcl + m, prev))
    const up = frac < 0.15 ? from + (q.hold - from) * (frac / 0.15) : q.hold   // 머무는 온도까지 올라오는 짧은 경사
    if (q.kind === 'fall' && frac >= 0.8) return q.hold + (q.end - q.hold) * ((frac - 0.8) / 0.2)   // 끝에서 종료 온도로
    return up
  }
  const temp = [], flow = []   // 최종 온도 선·유량 선의 값 목록
  for (let i = 0; i < N; i++) {   // 96개 시점을 하나씩 돌며 그 시점의 온도·유량을 만든다
    // t=전체 진행 비율, p=그 시점의 구간, pi=그 구간이 몇 번째인지, frac=그 구간 안에서의 진행 비율
    const t = i / (N - 1), p = phaseAt(t), pi = PH.indexOf(p), frac = (t - p.a) / Math.max(1e-6, p.b - p.a)
    let v = _at(pi, Math.min(1, frac)) + (sd(i + 5) - 0.5) * 2.4   // 기준 온도에 ±1.2℃ 정도의 자연스러운 흔들림을 더한다
    // '초과가 나는 배치'로 뽑혔고, 초과 구간이며, 그 구간 후반이고, 난수 조건까지 맞으면 → 관리 상한을 넘는 온도로 만든다
    if (overBatch && pi === ophIdx && frac > 0.4 && sd(i * 2) > 0.6) v = p.tUcl + 3 + sd(i) * 8   // 그 구간 후반 온도 상회
    temp.push(v)
    // 유량은 구간 성격으로 갈라 정한다 — 관리 상한이 1.8 이상이면 원료를 넣는 구간(유량 큼)
    const f = p.fUcl >= 1.8 ? (p.fLcl + (p.fUcl - p.fLcl) * (0.4 + sd(i + 9) * 0.55))   // 피딩류=상승 펄스
            : p.fUcl > 0.3 ? sd(i + 3) * p.fUcl * 0.5                                   // 숙성=소량 순환
            : 0                                                                         // 정제/여과=유량 없음
    flow.push(f)
  }
  // ── 실측 곡선이 오면 그것으로 바꿔 끼운다 ────────────────────────────
  // 위에서 만든 것은 **원시 트렌드를 못 읽었을 때의 대타**다. 설비 태그 이력이 들어오면
  //   그 값이 이긴다 — 점수도 축도 아래에서 이 배열로 다시 계산되므로 여기 한 자리만 바꾸면 된다.
  //   점 수가 달라도 되게 비율로 집는다(서버가 96개로 맞춰 주지만 그것에 기대지 않는다).
  const _pick = (a, i) => { const v = a[Math.min(a.length - 1, Math.round(i * (a.length - 1) / (N - 1)))]; return (typeof v === 'number' && isFinite(v)) ? v : null }   // 숫자가 아닌 칸('NaN'·undefined)은 빈 값으로 — 그림에 NaN 이 새어 나가면 선 전체가 사라진다
  const _sr = opt.series || null
  const _has = k => !!(_sr && _sr[k] && _sr[k].length)
  // 계기 목록은 **서버가 준다**(process.TREND_SERIES → /api/trend 의 meta). 안 오면 예전처럼
  //   온도·유량·무게 셋으로 본다 — 예시 곡선은 그 셋만 만든다.
  const _meta = (opt.meta && opt.meta.length) ? opt.meta
    : [{ key: 'temp', name: '온도', unit: '℃', axis: 'temp', show: 1 },
       { key: 'flow', name: '유량', unit: 'kg/h', axis: 'flow', show: 1 },
       { key: 'mass', name: '무게', unit: 'kg', axis: 'mass', show: 1 }]
  const real = !!(_sr && _meta.some(m => _has(m.key)))
  // 예시를 감추는 화면(사내 실적)에서 실측 곡선이 없으면 예시 곡선을 그리지 않는다 — 구간 띠·교대조만(현장: "더미 때문에 헷갈린다")
  const noEx = !!opt.noEx && !real
  // **아직 안 온 구간** — 실측 없이 예시로 그리는 진행 중 배치는 '지금' 뒤가 미래다. 흐리게 가리고 판정·점수에서 뺀다
  //   (현장: "아직 Heat-Up 중인데 그래프엔 초류·본류까지 다 나온다"). 실측 곡선은 지금까지만 오므로 해당 없다.
  const FUT = (!real && !noEx && opt.nowFrac != null && opt.nowFrac > 0.01 && opt.nowFrac < 0.99) ? +opt.nowFrac : null
  const inFut = t => FUT != null && t > FUT
  // ── 계열 ── 실측이면 그 공정의 계기 전부(서버 meta 순서 = 지금 태그 표 순서 — 현장 옛 범례와 같다), 예시면 온도·유량 둘.
  //   자는 둘이다 — 왼쪽 = ℃·%, 오른쪽 = kg/h·kg·bar·Torr·RPM. **켠 계열만으로 눈금을 잡는다**(범례를 눌러 끄면 남은 선에 맞춰 커진다).
  //   색은 계열 순서대로 — 첫째 빨강·둘째 파랑·셋째 갈색 …(옛 그래프와 같은 순서·같은 색 계열). 선은 전부 실선, 점·끝값 글자는 없다.
  const PAL = ['#e0533d', '#2f6fdb', '#a8653a', '#2e9b5f', '#8e44ad', '#c99a06', '#12a4a4', '#d81b60', '#6b7a8f', '#f08a24', '#5b7fd6', '#7a8b2f']
  const sideOf = m => (m.unit === '℃' || m.unit === '%' || m.axis === 'temp' || m.axis === 'level') ? 'L' : 'R'
  const _onSet = opt.on ? new Set(opt.on) : null
  const SER = noEx ? [] : real
    // 색은 **계기 목록(meta)에서의 자리**로 — 값이 있는 계열만의 순번으로 매기면 계기 하나를 못 읽은 카드는 뒤 계열 색이 한 칸씩 밀려,
    //   공정 분석의 일괄 범례(계기마다 색 하나)와 그 카드의 선 색이 어긋났다. 같은 공정이면 meta 가 같아 어느 카드든 같은 계기 = 같은 색
    ? _meta.map((m, i) => [m, i]).filter(([m]) => _has(m.key)).map(([m, i]) => ({ key: m.key, name: m.name || m.key, tag: m.tag || '', unit: m.unit || '', axis: m.axis || '',
        side: sideOf(m), col: PAL[i % PAL.length], on: _onSet ? _onSet.has(m.key) : !!m.show,
        vals: Array.from({ length: N }, (_, j) => _pick(_sr[m.key], j)) }))
    : [{ key: 'temp', name: '온도', tag: '', unit: '℃', axis: 'temp', side: 'L', col: PAL[0], on: _onSet ? _onSet.has('temp') : true, vals: temp.slice() },
       { key: 'flow', name: '유량', tag: '', unit: 'kg/h', axis: 'flow', side: 'R', col: PAL[1], on: _onSet ? _onSet.has('flow') : true, vals: flow.slice() }]
  const ONS = SER.filter(L => L.on)
  const _nn = arr => arr.filter(v => v != null && isFinite(v))
  // ── 관리범위 — 구간마다·계기마다(설정 > 기타 > 관리범위, lim). 비운 칸은 그 구간에 관리범위가 없다(승온처럼 값이 지나가는 구간).
  //   옛 정의(lim 없음)는 온도·유량 두 칸으로 본다 ──
  const mT = SER.find(L => L.key === 'temp') || SER.find(L => L.axis === 'temp')
  const mF = SER.find(L => L.key === 'flow') || SER.find(L => L.axis === 'flow')
  const limOf = (p, L) => { if (!p || !L) return null
    const r = p.lim ? p.lim[L.key] : (L === mT ? [p.tLcl, p.tUcl] : L === mF ? [p.fLcl, p.fUcl] : null)
    return (r && r.length === 2 && r[0] != null && r[1] != null && isFinite(r[0]) && isFinite(r[1])) ? r : null }
  const RNG = SER.filter(L => PH.some(p => limOf(p, L)))     // 관리범위가 한 구간이라도 있는 계기
  const showT = !!(mT && RNG.includes(mT)), showF = !!(mF && RNG.includes(mF)), hasLim = RNG.length > 0
  // ── 점수 — 관리범위가 있는 계기가 그 구간 관리범위 안에 머문 비율. 켜고 끄기와 무관(점수는 배치의 값이다). 시작 전·아직 안 온 구간·
  //   관리범위가 없는 구간은 빼고 ──
  let inB = 0, judged = 0
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1)
    if (inLead(t) || inFut(t) || postAt(t)) continue
    const p = phaseIn(t)
    if (!p) continue                                   // 구간 사이 빈 틈 — 잴 관리범위가 없다
    let any = false, ok = true
    for (const L of RNG) {
      const r = limOf(p, L), v = L.vals[i]
      if (!r || v == null) continue
      any = true
      const tol = L === mF ? 0.01 : 0
      if (v < r[0] - tol || v > r[1] + tol) ok = false
    }
    if (!any) continue
    judged++
    if (ok) inB++
  }
  const judge = hasLim
  const score = (judge && judged) ? Math.round(100 * inB / judged) : null   // 관리범위가 있는 계기가 없으면 점수도 없다
  const anyOut = judge && inB < judged
  const outN = judge ? judged - inB : 0, ptN = judge ? judged : 0
  // ── 눈금 — 자마다 켠 계열의 값으로. 레벨(%)만 있는 자는 0~100. '관리범위'를 켜면 그 범위까지 담는다 ──
  const LIM = !!opt.limits
  const _nice = (lo, hi, n) => { const raw = Math.max(1e-9, hi - lo) / n, mag = Math.pow(10, Math.floor(Math.log10(raw)))
    const st = [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k >= raw) || 10 * mag
    const a = Math.floor(lo / st) * st, b = Math.ceil(hi / st) * st
    return { lo: a, hi: b > a ? b : a + st, step: st } }
  const _ax = side => {
    const ls = ONS.filter(L => L.side === side)
    let vs = ls.flatMap(L => _nn(L.vals))
    if (LIM) ls.forEach(L => PH.forEach(p => { const r = limOf(p, L); if (r) vs.push(r[0], r[1]) }))
    vs = _nn(vs)
    if (!vs.length) return null
    let lo = Math.min(...vs), hi = Math.max(...vs)
    if (ls.length && ls.every(L => L.unit === '%')) { lo = Math.min(0, lo); hi = Math.max(100, hi) }
    const pad = (hi - lo) * 0.06 || 1
    return _nice(lo - pad, hi + pad, 5)
  }
  const AL = _ax('L')
  // **오른쪽 자는 단위마다 하나**(PIMS 처럼) — 켠 계열의 단위 순서대로 그림 옆에 나란히 선다. 무게(kg)와 유량(kg/h)이 한 자를 나눠 쓰면 유량이
  //   바닥에 붙은 직선이 됐다(현장 2026-10-20: "유량이 무게에 비해 작아서 직선처럼 나온다 — 단위 하나 더 만들어 따로"). 값이 다 0 이상이면 자도 0 부터
  const RU = [...new Set(ONS.filter(L => L.side === 'R').map(L => L.unit || L.axis))]
  const _axU = u => { const ls = ONS.filter(L => L.side === 'R' && (L.unit || L.axis) === u)
    let vs = ls.flatMap(L => _nn(L.vals)); if (LIM) ls.forEach(L => PH.forEach(p => { const r = limOf(p, L); if (r) vs.push(r[0], r[1]) })); vs = _nn(vs)
    if (!vs.length) return null
    const lo = Math.min(...vs), hi = Math.max(...vs), pad = (hi - lo) * 0.06 || 1
    return _nice(lo >= 0 ? Math.max(0, lo - pad) : lo - pad, hi + pad, 5) }
  const AXR = Object.fromEntries(RU.map(u => [u, _axU(u)]))
  const AR = RU.length ? AXR[RU[0]] : null           // 그림에 붙은 첫 오른쪽 자(왼쪽 자가 없을 때 격자 기준)
  const AXW = 46, padR = 52 + Math.max(0, RU.length - 1) * AXW   // 자 하나에 46px — 그만큼 그림이 좁아진다
  const axOf = L => L.side === 'L' ? AL : AXR[L.unit || L.axis]
  const X = i => padL + (w - padL - padR) * i / (N - 1)   // 몇 번째 시점 → 가로 좌표
  const Xt = t => padL + (w - padL - padR) * t            // 진행 비율(0~1) → 가로 좌표
  const Y = (A, v) => h - padB - (h - padT - padB) * (v - A.lo) / (A.hi - A.lo)
  const _sf = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const _fit = (t, fs, ww, keep = 2, bold = false) => { if (_textW(t, fs, bold) <= ww) return t; let c = t
    while (c.length > keep && _textW(c + '…', fs, bold) > ww) c = c.slice(0, -1)
    return _textW(c + '…', fs, bold) <= ww ? c + '…' : '' }
  let s = `<svg viewBox="0 0 ${w} ${h}" width="100%" style="min-width:${opt.minW || 600}px;font-family:inherit">`   // minW = 이보다 좁아지면 가로 스크롤(글자가 안 읽힐 만큼 줄지 않게)
  s += `<defs><pattern id="ld${num}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="var(--chart-paper)"/><line x1="0" y1="0" x2="0" y2="6" stroke="var(--chart-grid)" stroke-width="2"/></pattern>`
    + `<pattern id="wt${num}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="var(--chart-paper)"/><line x1="0" y1="0" x2="0" y2="6" stroke="var(--warn)" stroke-width="2" stroke-opacity="0.45"/></pattern></defs>`
  // 구간 띠 — 옅은 두 색을 번갈아. 구간 이름은 위에 두 줄로 번갈아(짧은 구간끼리 겹치지 않게 이웃 칸 절반을 빌린다). 전환 조건은 마우스를 올리면 나온다
  const _pw = PH.map(p => Xt(p.b) - Xt(p.a))
  PH.forEach((p, i) => { const x0 = Xt(p.a), x1 = Xt(p.b), ww = x1 - x0
    s += `<rect x="${x0.toFixed(1)}" y="${padT}" width="${Math.max(0, ww).toFixed(1)}" height="${h - padT - padB}" fill="${p.col}" opacity="0.42"/>`
    if (i < PH.length - 1) s += `<line x1="${x1.toFixed(1)}" y1="${padT}" x2="${x1.toFixed(1)}" y2="${h - padB}" stroke="var(--chart-grid)" stroke-width="0.8" stroke-dasharray="2 3"/>`
    // 맨 앞·맨 뒤 구간 이름은 그래프 밖(좌우 여백)으로 빌려 쓰지 않는다 — 거기는 축 단위(℃·kg/h) 자리라 이름이 단위와 겹쳤다
    const extL = Math.max(0, i === 0 ? 0 : _pw[i - 1] * 0.5 - 3), extR = Math.max(0, i === PH.length - 1 ? 0 : _pw[i + 1] * 0.5 - 3)
    const nm = _fit(p.nm, 10, ww - 4 + extL + extR, 2, true)
    if (nm) { const L = _textW(nm, 10, true), cxm = Math.max(x0 - extL + L / 2, Math.min(x1 + extR - L / 2, (x0 + x1) / 2))
      s += `<text x="${cxm.toFixed(1)}" y="${i % 2 ? padT - 6 : padT - 19}" text-anchor="middle" font-size="10" font-weight="700" fill="var(--chart-text)">${_sf(nm)}</text>` } })
  // 시작 전(구간 시작보다 앞서 읽은 몫) · 뒤 여백(대기 · 이후) — 빗금. 이름표는 첫·끝 구간 이름과 다른 줄에, 칸에 들어갈 때만(안 들어가면 마우스 상자가 말한다)
  const _edge = (x0, x1, lab, pat, row, room = 0) => {   // room = 오른쪽 이웃 띠에서 빌릴 수 있는 폭(이웃 이름표와 안 겹치는 만큼)
    s += `<rect x="${x0.toFixed(1)}" y="${padT}" width="${Math.max(0, x1 - x0).toFixed(1)}" height="${h - padT - padB}" fill="url(#${pat}${num})" opacity="0.8"/>`
    const L = _textW(lab, 9.5, true)
    if (L <= x1 - x0 - 4) s += `<text x="${((x0 + x1) / 2).toFixed(1)}" y="${row}" text-anchor="middle" font-size="9.5" font-weight="700" fill="var(--chart-faint)">${lab}</text>`
    else if (L <= x1 - x0 - 4 + room) s += `<text x="${(x0 + 2).toFixed(1)}" y="${row}" font-size="9.5" font-weight="700" fill="var(--chart-faint)">${lab}</text>` }   // 짧은 대기(한두 시간)도 이름이 보이게 — 왼쪽 맞춤으로 이웃 띠의 빈자리를 빌린다
  if (LEAD) _edge(padL, Xt(LEAD.b), '시작 전', 'ld', padT - 6)
  POST.forEach((p, i) => { const nx = POST[i + 1], nw = nx ? Xt(nx.b) - Xt(nx.a) : 0
    _edge(Xt(p.a), Xt(p.b), p.nm, p.nm === '대기' ? 'wt' : 'ld', (PH.length - 1) % 2 ? padT - 19 : padT - 6, nx ? Math.max(0, (nw - _textW(nx.nm, 9.5, true)) / 2 - 6) : 0) })
  // 격자 — 왼쪽 자(없으면 오른쪽 자)의 가로선 · 시각 눈금의 세로선(자정은 조금 진하게)
  const AG = AL || AR
  if (AG) for (let v = AG.lo; v <= AG.hi + AG.step * 1e-6; v += AG.step) { const y = Y(AG, v); s += `<line x1="${padL}" x2="${w - padR}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--chart-grid)" stroke-width="0.6" opacity="0.7"/>` }
  const T0 = opt.t0, T1 = opt.t1, hasTime = !!(opt.H && T0 != null && T1 != null && T1 > T0)
  if (hasTime) {
    const span = T1 - T0, stH = span <= 18 ? 3 : span <= 40 ? 6 : span <= 100 ? 12 : span <= 260 ? 24 : 48
    const d0 = dateAt(opt.H, T0), hod = d0.getHours() + d0.getMinutes() / 60 + d0.getSeconds() / 3600
    for (let th = T0 + ((stH - (hod % stH)) % stH); th <= T1 + 1e-6; th += stH) {
      const dd = dateAt(opt.H, th), x = Xt((th - T0) / span)
      if (x < padL + 2 || x > w - padR - 2) continue
      const mid = dd.getHours() === 0
      const lab = mid || stH >= 24 ? `${dd.getMonth() + 1}/${dd.getDate()}` : `${String(dd.getHours()).padStart(2, '0')}:00`
      s += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${padT}" y2="${h - padB}" stroke="var(--chart-grid)" stroke-width="${mid ? 0.9 : 0.5}" opacity="${mid ? 0.9 : 0.6}"/>`
      s += `<text x="${x.toFixed(1)}" y="${(h - padB + 13).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="${mid ? 700 : 400}" fill="var(--chart-text)">${lab}</text>`
    }
  }
  // 관리범위 — 범례의 '관리범위'를 켰을 때만. 대표 온도(왼쪽 자)의 띠·상하한, 대표 유량(오른쪽 자)의 상하한
  if (LIM) { const first = ONS.find(L => RNG.includes(L))
    ONS.forEach(L => { const A = axOf(L); if (!A || !RNG.includes(L)) return
      PH.forEach(p => { const r = limOf(p, L); if (!r) return; const x0 = Xt(p.a), x1 = Xt(p.b)
        if (L === first) s += `<rect x="${x0.toFixed(1)}" y="${Y(A, r[1]).toFixed(1)}" width="${(x1 - x0).toFixed(1)}" height="${Math.max(0, Y(A, r[0]) - Y(A, r[1])).toFixed(1)}" fill="${L.col}" opacity="0.07"/>`
        ;[r[1], r[0]].forEach(v => { s += `<line x1="${x0.toFixed(1)}" x2="${x1.toFixed(1)}" y1="${Y(A, v).toFixed(1)}" y2="${Y(A, v).toFixed(1)}" stroke="${L.col}" stroke-width="1" stroke-dasharray="5 3" opacity="0.75"/>` }) }) }) }
  // 선 — 켠 계열 전부 실선. 값이 빈 칸에서는 끊는다(이어 그리면 없던 값을 그린다). 대표 온도가 맨 위에 오게 거꾸로 그린다
  const _path = (vals, A) => { let d = '', pen = false
    vals.forEach((v, i) => { if (v == null || !isFinite(v)) { pen = false; return } d += `${pen ? 'L' : 'M'}${X(i).toFixed(1)},${Y(A, v).toFixed(1)}`; pen = true })
    return d }
  ONS.slice().reverse().forEach(L => { const A = axOf(L); if (!A) return
    const d = _path(L.vals, A); if (d) s += `<path d="${d}" fill="none" stroke="${L.col}" stroke-width="${L === mT ? 2.1 : 1.7}" stroke-linejoin="round" stroke-linecap="round"/>` })
  // 아직 오지 않은 구간(예시 곡선의 진행 중 배치) — 지금 뒤를 흐리게
  if (FUT != null) { const fx = Xt(FUT)
    s += `<rect x="${fx.toFixed(1)}" y="${padT}" width="${Math.max(0, w - padR - fx).toFixed(1)}" height="${h - padT - padB}" fill="var(--chart-paper)" opacity="0.74"/>`
    s += `<line x1="${fx.toFixed(1)}" x2="${fx.toFixed(1)}" y1="${padT}" y2="${h - padB}" stroke="var(--chart-limit)" stroke-width="1.4" stroke-dasharray="3 2"/>`
    s += `<text x="${(fx + 4).toFixed(1)}" y="${padT + 12}" font-size="9.5" font-weight="700" fill="var(--chart-text)">지금</text>` }
  // 테두리 + 자 눈금(자를 쓰는 계열의 단위를 자 위에)
  s += `<rect x="${padL}" y="${padT}" width="${w - padL - padR}" height="${h - padT - padB}" fill="none" stroke="var(--chart-grid)"/>`
  if (noEx) s += `<text x="${((padL + w - padR) / 2).toFixed(1)}" y="${((padT + h - padB) / 2 + 4).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="700" fill="var(--chart-text)">실측 곡선 없음</text>`
  const _units = side => [...new Set(ONS.filter(L => L.side === side).map(L => L.unit).filter(Boolean))].join(' · ')
  const _fmt = (A, v) => A.step >= 1 ? String(Math.round(v)) : A.step >= 0.1 ? v.toFixed(1) : v.toFixed(2)
  if (AL) { for (let v = AL.lo; v <= AL.hi + AL.step * 1e-6; v += AL.step) s += `<text x="${padL - 5}" y="${(Y(AL, v) + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="var(--chart-text)">${_fmt(AL, v)}</text>`
    // 단위는 맨 위 눈금 숫자보다 한 줄 위에 — padT-4 면 눈금 글자(9px)와 2px 겹쳐 '8' 위에 'kg/h'가 얹혀 보였다(현장 지적)
    const u = _units('L'); if (u) s += `<text x="${padL - 5}" y="${padT - 14}" text-anchor="end" font-size="8.5" font-weight="700" fill="var(--chart-text)">${_sf(u)}</text>` }
  // 오른쪽 자 — 단위마다 한 줄씩 옆으로. 자가 둘 이상이면 자 선·눈금·단위를 그 단위 첫 계열의 색으로(어느 선이 어느 자인지 색으로 짝짓는다)
  RU.forEach((u, k) => { const A = AXR[u]; if (!A) return
    const x0 = w - padR + k * AXW, col = RU.length > 1 ? ((ONS.find(L => L.side === 'R' && (L.unit || L.axis) === u) || {}).col || 'var(--chart-text)') : 'var(--chart-text)'
    if (RU.length > 1) s += `<line x1="${x0 + 1}" x2="${x0 + 1}" y1="${padT}" y2="${h - padB}" stroke="${col}" stroke-width="1.4" opacity="0.9"/>`
    for (let v = A.lo; v <= A.hi + A.step * 1e-6; v += A.step) s += `<text x="${x0 + 5}" y="${(Y(A, v) + 3).toFixed(1)}" font-size="9" fill="${col}">${_fmt(A, v)}</text>`
    s += `<text x="${x0 + 5}" y="${padT - 14}" font-size="8.5" font-weight="700" fill="${col}">${_sf(u)}</text>` })
  // 교대조 — 맨 아래 띠(주·야 색 + 조 이름)
  if (opt.shift && opt.shift.length) {
    const sy = h - 19, sh = 15
    opt.shift.forEach(seg => { const x0 = Xt(Math.max(0, seg.x0)), x1 = Xt(Math.min(1, seg.x1)); if (x1 - x0 < 0.5) return
      s += `<rect x="${x0.toFixed(1)}" y="${sy}" width="${(x1 - x0).toFixed(1)}" height="${sh}" rx="2" fill="${seg.isDay ? 'var(--shift-day)' : 'var(--shift-night)'}" stroke="var(--chart-paper)"/>`
      if (x1 - x0 > 30) s += `<text x="${((x0 + x1) / 2).toFixed(1)}" y="${sy + 11}" text-anchor="middle" font-size="9" font-weight="700" fill="${seg.isDay ? 'var(--shift-day-text)' : 'var(--shift-night-text)'}">${seg.label}</text>` })
  }
  // ── 마우스가 짚을 점 — 시점마다 켠 계열의 값과 그 자리(viewBox y), 그 시점의 구간(이름·관리범위). 화면이 마우스에 가장 가까운 점을 짚는다 ──
  const _fx = (x, d) => (x == null || !isFinite(x)) ? null : +x.toFixed(d)
  const pts = Array.from({ length: N }, (_, i) => {
    const t = i / (N - 1), p = phaseAt(t), pi = PH.indexOf(p), pin = phaseIn(t)   // pin = 실제로 든 구간(빈 틈이면 null — 이름·관리범위 없음)
    const pp = postAt(t)
    const vals = ONS.map(L => { const v = L.vals[i], A = axOf(L), r = limOf(pin, L), live = !inLead(t) && !inFut(t) && !pp
      const tol = L === mF ? 0.01 : 0                  // 점수와 같은 여유 — 경계값에서 점수는 '안', 마우스 값은 '이탈'로 갈리지 않게
      return { key: L.key, name: L.name, tag: L.tag, unit: L.unit, col: L.col, v: _fx(v, v != null && Math.abs(v) >= 100 ? 1 : 2),
               y: (v == null || !isFinite(v) || !A) ? null : +Y(A, v).toFixed(1), main: L === mT ? 'temp' : L === mF ? 'flow' : '',
               lo: r && live ? r[0] : null, hi: r && live ? r[1] : null, out: !!(r && live && v != null && (v < r[0] - tol || v > r[1] + tol)) } })
    const tv = mT ? mT.vals[i] : null, fv = mF ? mF.vals[i] : null
    return { t, x: +X(i).toFixed(1), pi, ph: inLead(t) ? '시작 전' : pp ? pp.nm : !pin ? '' : inFut(t) ? p.nm + ' (예정)' : p.nm, lead: inLead(t), post: !!pp, fut: inFut(t), vals,
             temp: _fx(tv, 1), flow: _fx(fv, 2),
             tOut: showT && !inLead(t) && !inFut(t) && !pp && !!pin && tv != null && !!limOf(pin, mT) && (tv > limOf(pin, mT)[1] || tv < limOf(pin, mT)[0]),
             fOut: showF && !inLead(t) && !inFut(t) && !pp && !!pin && fv != null && (fv > pin.fUcl || fv < pin.fLcl - 0.01),
             tLcl: p.tLcl, tUcl: p.tUcl, fLcl: p.fLcl, fUcl: p.fUcl }
  })
  // 계열 목록(범례) · 구간 목록(마우스 상자) — 화면이 이것으로 범례를 세우고, 짚은 구간의 시각·전환 조건을 말한다
  const series = SER.map(L => ({ key: L.key, name: L.name, tag: L.tag, unit: L.unit, axis: L.axis, side: L.side, col: L.col, on: L.on }))
  // ── 구간 경계의 근거 — 경계에 마우스를 대면 '왜 여기서 끝나고 시작했나'(현장 2026-10-20: "검토해 볼 수 있게"). 앞 구간의 전환 조건 · 정한 곳(판정 DB /
  //   대시보드 판정 — sb·eb) · 그 조건의 계기 값이 경계 앞뒤로 어떻게 변했나(조건의 태그·낱말로 계열을 고른다) · 앞 구간 길이. 첫 경계는 배치 시작(판정 기준의 시작 신호)
  const _KW = [['유량', 'flow'], ['온도', 'temp'], ['압력', 'press'], ['교반', 'rpm'], ['레벨', 'level'], ['LT', 'level'], ['무게', 'mass']]
  const _evOf = (cond, ctag) => { const out = [], add = L => { if (L && !out.includes(L)) out.push(L) }
    const ct = String(ctag || '').replace(/_MV$/, '')
    if (ct) SER.filter(L => L.tag && (L.tag === ctag || L.tag.indexOf(ct) === 0 || ct.indexOf(L.tag) === 0)).forEach(add)
    _KW.forEach(([wd, k]) => { if (String(cond || '').includes(wd)) add(SER.find(L => L.key === k) || SER.find(L => L.axis === k)) })
    return out.slice(0, 3) }
  const _evAt = (Ls, t) => { const ib = Math.max(0, Math.ceil(t * (N - 1)) - 1), ia = Math.min(N - 1, Math.floor(t * (N - 1)) + 1)
    return Ls.map(L => ({ tag: L.tag || L.name, unit: L.unit, col: L.col, v0: _fx(L.vals[ib], 2), v1: _fx(L.vals[ia], 2) })) }
  const _dH = (a, b) => hasTime ? Math.round((b - a) * (T1 - T0) * 10) / 10 : null
  const _src = (opt.phases && opt.phases.length) ? 'db' : 'design'   // 실측 구간(판정 DB) / 설계 비율로 나눈 칸
  const _sn = String(stepName || '').replace(/\s/g, '')
  const _rule = ((PROC_SPEC && PROC_SPEC.stage_rules) || []).find(r => _sn && _sn.indexOf(String(r.step).replace(/\s/g, '')) === 0)
  const bounds = []
  if (PH.length && PH[0].a > 0.003 && !noEx) {
    const q = PH[0], sig = _rule ? `${_rule.start_sig} — ${_rule.start_thr} · ${_rule.min_min}분` : ''
    bounds.push({ kind: 'start', t: q.a, x: +Xt(q.a).toFixed(1), prev: LEAD ? '시작 전' : '', next: q.nm, cond: sig, by: q.sb || '', src: _src,
      ev: _evAt(_evOf(_rule ? _rule.start_sig + ' ' + _rule.start_thr : '', ''), q.a) })
  }
  for (let i = 0; i + 1 < PH.length; i++) { const p = PH[i], q = PH[i + 1]
    if (q.a - p.b > 0.003 || noEx) continue                              // 사이가 떨어진 칸 — 경계가 아니다
    bounds.push({ kind: 'mid', t: p.b, x: +Xt(p.b).toFixed(1), prev: p.nm, next: q.nm, cond: p.cond || '', by: p.eb || '', nby: q.sb || '', src: _src,
      durH: _dH(p.a, p.b), ev: _evAt(_evOf(p.cond, p.tag), p.b) }) }
  const _last = PH[PH.length - 1]
  if (_last && _last.b < 0.997 && FUT == null && !noEx)
    bounds.push({ kind: 'end', t: _last.b, x: +Xt(_last.b).toFixed(1), prev: _last.nm, next: POST.length ? POST[0].nm : '', cond: _last.cond || '', by: _last.eb || '', src: _src,
      durH: _dH(_last.a, _last.b), ev: _evAt(_evOf(_last.cond, _last.tag), _last.b) })
  const phases = PH.map(p => ({ nm: p.nm, a: p.a, b: p.b, cond: p.cond || '', tLcl: p.tLcl, tUcl: p.tUcl, fLcl: p.fLcl, fUcl: p.fUcl, lim: p.lim || null }))
  return { svg: s + '</svg>', score, anyOut, outN, ptN, real, noEx, pts, series, phases, showT, showF, hasLim, lead: LEAD ? LEAD.b : 0, post: POST, limits: LIM,
           bounds, geo: { w, h, padL, padR, padT, padB } }
}

// ════════ [14] 날짜·시간 포맷 헬퍼 ════════
// h(시간 좌표)를 "7/21(화) 14:30" 같은 사람이 읽는 문자열로 바꿔준다. 여러 모달에서 재사용.
export function fmtDT(H, h) { const d = dateAt(H, h); return (d.getMonth() + 1) + '/' + d.getDate() + '(' + WD[d.getDay()] + ') ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') }

// ════════ [15] 배치 데이터 계산(chainRow·batchData) — 배치 리포트 모달이 쓸 데이터를 전부 준비 ════════
// _sd = 0~1 사이의 '가짜 난수'를 만드는 도구. 같은 입력이면 항상 같은 값이 나온다(= 새로고침해도 숫자가 안 바뀜).
//   백엔드 analysis.py도 똑같은 공식을 쓰기 때문에, 화면 리포트와 데이터분석 숫자가 정확히 일치한다.
const _sd = n => { const x = Math.sin(n * 97.13) * 10000; return x - Math.floor(x) }
const _fmtD = (H, h) => { const d = dateAt(H, h); return (d.getMonth() + 1) + '/' + d.getDate() }   // 시각(h) → '7/21' 같은 짧은 날짜
const _rd = (v, d) => { const p = Math.pow(10, d); return Math.round(v * p) / p }   // 값 v를 소수 d자리로 반올림
// 배치 번호(num)만으로 그 배치의 합성·정제 단계별 품질 분석값(더미)을 계산해 돌려준다.
//   analysis.py build_chain_dataset와 동일 공식·동일 _sd로 재현하므로, 배치 리포트 팝업의 분석값이
//   데이터분석 '지표 판정'과 정확히 일치한다(같은 배치 = 같은 숫자).
// num = 배치 번호. 아래 값들은 전부 '이 배치는 이런 조건이었다'는 가상의 공정 조건이며, 서로 인과관계가 심어져 있다.
function chainRow(num) {   // viz.js 안에서만 쓰임(batchData가 사용) — analysis.py build_chain_dataset 와 항 하나하나 같아야 한다
  const newCond = _sd(num * 1.7) > 0.58 ? 1 : 0        // 새 조건(개선 레시피)을 적용한 배치인지 (1=적용, 0=기존)
  const hfDev = _rd((_sd(num * 2.3) - 0.5) * 10, 2)    // MX-40 투입량이 표준에서 얼마나 벗어났는지(-5 ~ +5)
  // 최고 반응온도 — 새 조건이면 낮아지고, MX-40를 과투입했으면(+쪽 편차) 올라간다
  const tempMax = _rd(62 + (_sd(num * 4.7) - 0.5) * 14 - newCond * 4 + Math.max(0, hfDev) * 1.1, 1)
  const tempOver = tempMax > 70 ? 1 : 0                // 70℃를 넘겼으면 '온도 초과' 표시
  const flow = _rd(4.2 + (_sd(num * 5.3) - 0.5) * 1.6 + newCond * 0.3, 2)   // CV-10 피딩 평균유량(kg/h)
  const lotFresh = _sd(num * 8.9) > 0.35 ? 1 : 0       // 원료 Lot이 신선한지 (1=신선, 0=오래된 Lot)
  const inHum = _rd(Math.min(97, 45 + _sd(num * 1.77) * 40), 1)   // 원재료 투입 시 습도(%)
  const humEff = (inHum - 65) / 100                    // 습도가 기준(65%)보다 얼마나 높은지 → 아래 품질 계산에서 나쁜 영향으로 쓰인다
  const shift = num % 3 + 1                            // 교대조 1/2/3 (더미 — 배치번호에서 만든 값)
  const night = _sd(num * 11.3) > 0.55 ? 1 : 0         // 1차합성을 야간에 착수했나
  const abDev = _rd((_sd(num * 12.7) - 0.5) * 18, 1)   // A/B 착수 텀이 48h 기준에서 벗어난 정도(h)
  const hotOld = (tempMax > 61 && lotFresh === 0) ? 1 : 0   // 고온 + 오래된 Lot 이 겹치면 부반응이 급증
  const intm = _rd(96.5 + newCond * 0.8 - Math.max(0, tempMax - 66) * 0.12 - Math.abs(hfDev) * 0.1 - (1 - lotFresh) * 0.3 - Math.max(0, humEff) * 1.2 - night * 0.13 - hotOld * 1.1 + (_sd(num * 61) - 0.5) * 0.6, 2)
  // 수율 — 반응 온도·피딩 유량은 각각 최적점(65.5℃·4.65kg/h)이 있는 봉우리. analysis.py 와 같은 식
  const dome = -0.032 * Math.pow(tempMax - 65.5, 2) - 4.5 * Math.pow(flow - 4.65, 2)
  const synY = _rd(92.5 + dome + newCond * 1.2 - Math.abs(hfDev) * 0.25 - Math.max(0, humEff) * 5 - night * 0.8 + (_sd(num * 63) - 0.5) * 1.2, 1)
  const unreact = _rd(Math.max(0.1, 2.2 - newCond * 0.6 + tempOver * 1.2 + Math.abs(hfDev) * 0.15 + Math.max(0, humEff) * 2 + night * 0.26 + (shift === 3 ? 0.15 : 0) + hotOld * 1.0 + (_sd(num * 65) - 0.5) * 0.5), 2)
  const synAssay = _rd(96.0 + (intm - 96.5) * 0.9 - Math.max(0, inHum - 65) * 0.02 + (_sd(num * 4.1) - 0.5) * 0.8, 2)
  const synCp2 = _rd(Math.max(0.02, 0.30 - (intm - 96.5) * 0.06 + (_sd(num * 4.5) - 0.5) * 0.12), 3)
  const q = 0.5 + (intm - 96.5) * 0.28 + newCond * 0.05 + (_sd(num * 9.3) - 0.5) * 0.06   // q = 이 배치의 '기본 품질 체력' — 합성이 잘 됐을수록 높고, 정제 결과에 이어진다
  // 정제 4단계(Pre·1차·2차·3차)의 실제 공정시간(h). Pre는 47h, 나머지는 66h 기준으로 ±7h 흔들림
  const time = {}; ['pre', 'd1', 'd2', 'd3'].forEach((s, j) => { time[s] = _rd((s === 'pre' ? 47 : 66) + (_sd(num * (7 + j) + 1) - 0.5) * 14, 1) })
  // A=순도(Assay %), C=색도(APHA, 낮을수록 좋음), P=이합체 불순물(%) — 우선 Pre정제 단계 값부터 정한다
  const A = { pre: _rd(97.4 + q * 2.0 + (_sd(num * 21) - 0.5) * 0.3, 2) }
  const C = { pre: _rd(Math.max(2.0, 24 - q * 10 + Math.max(0, -abDev) * 0.35 + (_sd(num * 22) - 0.5) * 2.8), 1) }
  const P = { pre: _rd(Math.max(0.05, 0.64 - q * 0.22 + (_sd(num * 23) - 0.5) * 0.05), 3) }
  // 1·2·3차 정제는 '바로 앞 단계 값'에서 좋아지는 식으로 이어 계산한다.
  //   prev = 그 앞 단계 이름, tEff = 공정시간이 기준(66h)보다 길었는지 짧았는지(길면 더 잘 정제됨)
  ;['d1', 'd2', 'd3'].forEach((s, j) => { const prev = ['pre', 'd1', 'd2'][j], tEff = (time[s] - 66) / 66
    A[s] = _rd(Math.min(99.9, A[prev] + 0.45 + tEff * 0.25 + (_sd(num * (31 + j)) - 0.5) * 0.22), 2)   // 순도는 단계마다 조금씩 오른다(최대 99.9%)
    C[s] = _rd(Math.max(2.0, C[prev] * 0.62 - tEff * 1.5 + (_sd(num * (41 + j)) - 0.5) * 2.0), 1)      // 색도는 단계마다 약 62%로 줄어든다(최소 2.0)
    P[s] = _rd(Math.max(0.03, P[prev] * 0.72 + (_sd(num * (51 + j)) - 0.5) * 0.04), 3) })              // 불순물도 단계마다 약 72%로 줄어든다(최소 0.03)
  return { intm, synY, unreact, synAssay, synCp2, A, C, P, time }
}
// 배치 하나(id)를 둘러싼 "모든" 데이터(원재료 투입·공정 진행·분석값·특이사항·생산 결과 등)를
// 한데 모아 하나의 객체로 돌려준다. BatchModal(App.jsx)이 이 결과 하나로 배치 리포트 전체를 그린다.
// H=서버가 준 화면 데이터 전체, S=저장된 계획, id=배치 이름(예 '26#58'), t=클릭한 막대의 시작 시각(같은 이름이 여러 번 돌 때 구분용)
// ── Event → 배치 특이사항 — 그 배치가 그 설비에 있던 동안(가공 중이든, 다음 설비를 기다리며 남아 있었든) 걸린 Event.
//   **한 Event 에 한 줄**(같은 기간·종류·내용으로 함께 건 설비들이 한 Event — 현장: "전체 공사가 있으면 모든 탱크 특이사항에 공사 내용이
//   적혀서 엄청 길어진다"), 걸친 공정은 앞에. 배치 리포트·공정 데이터(특이사항·공정 분석)가 같이 쓴다.
//   blocks = 그 배치의 막대 · evs = Event(lane·start_h·end_h·rec·reason) · waits = 그 배치의 대기(lane·t0·t1 — 물질이 남아 있던 자리)
const EV_STEPS = [['1차합성', ['R1_A', 'R1_B']], ['2차합성', ['R2_A', 'R2_B']], ['필터', ['FILTER']], ['용매제거', ['DRYER']], ['Pre정제', ['PRE']], ['1차정제', ['D1']], ['2차정제', ['D2']], ['3차정제', ['D3']], ['충진', ['FILL']]]
const EV_STEP_I = Object.fromEntries(EV_STEPS.flatMap(([, ls], i) => ls.map(l => [l, i])))
export function evLines(H, blocks, evs, waits) {
  const spans = [...(blocks || []).filter(b => b.kind !== 'maint').map(b => [b.lane, b.start, b.end]),
                 ...(waits || []).filter(w => !w.drain).map(w => [w.lane, w.t0, w.t1])]
  const grp = new Map()
  ;(evs || []).forEach(ev => spans.forEach(([lane, a, z]) => {
    const i = EV_STEP_I[lane]; if (i == null || lane !== ev.lane || !(ev.start_h < z && ev.end_h > a)) return
    const k = `${Math.round(ev.start_h)}|${Math.round(ev.end_h)}|${ev.rec ? 1 : 0}|${ev.reason || ''}`
    const g = grp.get(k) || { ev, ix: new Set() }; g.ix.add(i); grp.set(k, g) }))
  return [...grp.values()].map(({ ev, ix }) => {
    const nm = [...ix].sort((a, b) => a - b).map(i => EV_STEPS[i][0]), s = dateAt(H, ev.start_h), e = dateAt(H, ev.end_h - 1)
    return { where: nm.join('·'), first: nm[0], start_h: ev.start_h,
             text: `🔧 ${ev.rec ? '정비(정지X)' : '정비(정지)'} ${s.getMonth() + 1}/${s.getDate()}~${e.getMonth() + 1}/${e.getDate()}${ev.reason ? ` · ${ev.reason}` : ''}` } })
    .sort((a, b) => a.start_h - b.start_h)
}
// 이 배치가 설비를 쓰는 동안 적힌 배치 기록(초류 리턴·추가 CAN·Flushing·CpH 투입·충진 — 서버 H.batch_entries), 적힌 순.
//   배치 리포트 관계도(초류·블렌딩·원재료 칸)와 그 칸에서 번호를 고치는 화면이 같은 목록·같은 순번을 쓴다
export function batchEntries(H, id) {
  const _eb = x => String(x || '').toUpperCase().replace(/(#\d+)[AB]$/, '$1')
  return ((H && H.batch_entries) || []).filter(e => _eb(e.batch) === _eb(id)).sort((x, y) => x.t - y.t)
}
export function batchData(H, S, id, t) { return mkDeep(_batchData(H, S, id, t)) }
function _batchData(H, S, id, t) {
  const all = H.hist_actual.concat(S ? S.fwd : [])   // 실적 + 계획 막대를 모두 합친 목록
  // 번호 뒤의 A·B 는 라인 표시다 — '26#34A'·'26#34B'·'26#34' 는 한 배치의 세 조각이다.
  //   두 라인이 어디서 합쳐지는지는 정해져 있지 않다(Pre정제에서 합치기도, 1차정제에서 합치기도,
  //   한 라인만 충진까지 가기도 한다). 그래서 합류 지점을 규칙으로 정하지 않고
  //   **번호가 같은 것을 전부 모아** 리포트 하나로 만든다.
  //   떼내는 것은 **맨 뒤 한 글자**뿐이다. 'Re'는 번호 안쪽에 있어 안 걸리므로
  //   재작업분(26#Re34)은 원배치(26#34)과 끝까지 따로 다룬다 — 서로 다른 배치다.
  const base = b => ('' + b).replace(/([#0-9])[ABab]$/, '$1')
  id = base(id)
  let bl = all.filter(b => base(b.batch) === id)     // 번호가 같은 막대를 다 골라낸다(bl = 이 배치의 스텝 막대들)
  if (!bl.length) return null                        // 하나도 없으면 리포트를 만들 수 없음
  // 시각(t)이 주어졌으면 '그때 그 회차'만 남긴다 — 같은 이름의 배치가 시기를 달리해 또 돌았을 수 있기 때문
  if (t != null) { const tt = +t; bl = bl.filter(b => Math.abs(b.start - tt) < 700 || Math.abs(b.end - tt) < 700)   // 클릭 시각에서 700시간 이내인 막대만
    // 시작 순으로 정렬한 뒤, 앞 막대가 끝나고 260시간 안에 이어지는 것만 '한 회차'로 묶는다(그 이상 벌어지면 다른 회차)
    bl.sort((a, b) => a.start - b.start); const keep = [bl[0]]; for (let i = 1; i < bl.length; i++) { if (bl[i].start - keep[keep.length - 1].end < 260) keep.push(bl[i]) }
    // 묶인 것 중 클릭 시각과 너무 먼 것은 다시 걸러내고, 그래도 아무것도 안 남으면 더 좁은 범위(400시간)로 다시 찾는다
    bl = keep.filter(b => Math.abs(b.start - tt) < 800); if (!bl.length) bl = all.filter(b => ('' + b.batch) === id && Math.abs(b.start - tt) < 400) }
  if (!bl.length) return null   // 그래도 못 찾으면 포기
  // 배치 종류 판별 — 이름이 '제품B'로 시작하면 제품 B, 나머지는 일반
  const type = id.indexOf('제품B') === 0 ? '제품 B' : '일반'
  const num = parseInt(('' + id).split('#').pop()) || 7   // 배치 번호(숫자). 못 읽으면 7
  // span = 주어진 설비들(ls)에서 이 배치가 '처음 시작해서 마지막에 끝날 때까지' 걸린 시간(h). 그 설비를 안 거쳤으면 null
  const span = ls => { const bs = bl.filter(b => ls.includes(b.lane)); if (!bs.length) return null; return Math.round(Math.max(...bs.map(b => b.end)) - Math.min(...bs.map(b => b.start))) }
  // 키는 조회에 쓰이므로 실명 그대로 둔다 — 화면에 찍는 이름표만 리포트 쪽에서 가린다(mk).
  const pt = { '1차 반응기': span(['R1_A', 'R1_B']), '2차 반응기': span(['R2_A', 'R2_B']), '필터': span(['FILTER']), '용매제거': span(['DRYER']), 'Pre 정제': span(['PRE']), '1차정제': span(['D1']), '2차정제': span(['D2']), '3차정제': span(['D3']), '충진': span(['FILL']) }
  // aS = 이 배치가 맨 처음 시작한 시각, aE = 맨 마지막에 끝나는 시각. Total = 그 사이 전체 시간(h)
  const aS = Math.min(...bl.map(b => b.start)), aE = Math.max(...bl.map(b => b.end)); pt['Total'] = Math.round(aE - aS)
  const fb = bl.filter(b => b.lane === 'FILL')   // 충진 설비에서의 막대(있으면 이미 제품이 나왔다는 뜻)
  // 산출량(kg)과 품목명 — kg은 설정(⚙ 산출무게)을 따르도록 yieldKg 한 곳에서만 판별한다
  // 합친 배치(26#38+39)는 블록에 산출량(kg)이 실려 온다 — 설정 기본값 대신 그것을 읽는다
  const _kgBlk = [...(H.hist_actual || []), ...((S && S.fwd) || [])].find(b => ('' + b.batch) === ('' + id) && b.kg != null)
  const kg = yieldKg(H, _kgBlk || { batch: id }), item = type === '제품 B' ? '제품 B' : 'FP'
  const doneAt = fb.length ? _fmtD(H, Math.max(...fb.map(b => b.end))) : '-'   // 충진이 끝난 날짜(아직이면 '-')
  const lt = p => p + (100 + (num * 7) % 900)   // 원재료 LOT 번호(더미) — 접두어 p 뒤에 배치번호로 만든 3자리 숫자를 붙인다
  // 아래 5개 목록은 리포트 표에 들어갈 내용(전부 더미). '일반' 배치가 아니면 해당 없는 항목은 빈 목록으로 둔다.
  // raws = 투입 원재료 표(공정·자재명·LOT·중량) — 일반 배치만. 투입 온습도는 적지 않는다(2026-10 — 현장이 기록하지 않기로 했다)
  // 한 배치는 A·B 두 반응기로 갈라져 각각 원재료를 받는다 → 라인마다 한 세트씩(무게는 배치 총량의 절반)
  const _rawSet = (ln, o) => [
    [ln, '1차합성', 'RB-20', 'RB' + lt(2 + o), (447 + Math.round(_sd(num + o) * 6)) + ' kg'],
    [ln, '1차합성', 'AD-30', 'AD' + lt(1 + o), (88 + Math.round(_sd(num + 1 + o) * 4)) + ' kg'],
    [ln, '1차합성', 'MX-40', 'MX' + lt(3 + o), (113 + Math.round(_sd(num + 2 + o) * 4)) + ' kg'],
    [ln, '2차합성', 'CV-10', 'CV' + lt(4 + o), (36 + Math.round(_sd(num + 3 + o) * 3)) + ' kg'],
    [ln, '공통(용매)', 'SV-90', 'SV' + lt(5 + o), (175 + Math.round(_sd(num + 4 + o) * 10)) + ' kg']]
  // **창고 탭에 적힌 투입 기록이 있으면 그것이 진짜다.** 없을 때만 위의 예시를 쓴다 —
  //   지어낸 Lot 을 리포트에 적으면, 추적하라고 만든 화면이 창고와 다른 번호를 말하게 된다.
  // 원재료가 어느 공정에서 들어가나. **이름이 이미 가려져 왔을 수 있다**(서버가 내보낼 때
  //   바꾼다) — 원래 이름으로만 찾으면 전부 못 찾아 첫 공정으로 몰린다(실제로 그랬다).
  //   그래서 가린 이름으로도 찾는다.
  const _STEP_OF_MAT = { 'RB-20': '1차합성', 'AD-30': '1차합성', 'MX-40': '1차합성',
    'CV-10': '2차합성', 'SV-90': '공통(용매)' }
  const _matStep = m => {
    if (_STEP_OF_MAT[m]) return _STEP_OF_MAT[m]
    for (const k in _STEP_OF_MAT) if (mk(k) === m) return _STEP_OF_MAT[k]
    return '1차합성'
  }
  const _bom = type === '일반' ? bomOf(id, H) : []
  let raws = type !== '일반' ? []
    : _bom.length
      ? _bom.map(r => [/[ABab]$/.test('' + r.b) ? ('' + r.b).slice(-1).toUpperCase() : 'A',
          mk(r.st || _matStep(r.m)), mk(r.m), r.lot,   // st = 서버가 준 투입 공정(이름과 함께 현장 이름·마스킹으로 바뀌어 온다 — 'CpH' 는 위 표로 못 찾는다)
          r.kg == null ? '미정' : (Math.round((+r.kg || 0) * 10) / 10) + ' kg'])   // 계량이 아직 없는 원재료(CpH)는 0 이 아니라 미정
        .sort((x, y) => x[0].localeCompare(y[0]) || x[1].localeCompare(y[1]))
      : (_REAL ? [] : _rawSet('A', 0).concat(_rawSet('B', 7)))   // 실적 모드에 창고 기록이 없으면 비운다
  let an = [], anStage = ''   // 분석값은 '끝난 정제차수' 기준으로 아래에서 계산(각 정제 끝나고 측정)
  // inflows = 앞 배치에서 넘어온 초류(앞 컷) 리턴 목록 — 일반·제품 B 배치만
  let inflows = _REAL ? [] : (type === '일반' || type === '제품 B') ? [[byy() + '#' + (num - 1), '2차정제 초류', '1차정제', Math.round(8 + _sd(num) * 8) + ' kg'], ['26#' + (num - 2), '3차정제 초류', '2차정제', Math.round(6 + _sd(num + 2) * 7) + ' kg']] : []
  // blend = 정제 때 함께 섞은(블렌딩) 소스 — 배치번호가 3의 배수면 캐니스터에서, 아니면 3번 앞 배치에서 가져온 것으로 표시
  let blend = _REAL ? [] : type === '일반' ? [[(num % 3 === 0 ? '캔 C-' + (10 + num % 40) : byy() + '#' + (num - 3)), Math.round(20 + _sd(num + 1) * 15) + ' kg', '1차정제']] : []
  // prodBsrc = 제품 B(부산물 재처리) 배치가 어느 배치들의 부산물을 모아 만들어졌는지 — 제품 B일 때만
  let prodBsrc = _REAL ? [] : type === '제품 B' ? [[byy() + '#' + (num + 50), '1차정제', '42 kg'], [byy() + '#' + (num + 51), '2차정제', '38 kg'], [byy() + '#' + (num + 52), '3차정제', '44 kg'], [byy() + '#' + (num + 53), '1차정제', '36 kg']] : []
  // 실적 모드 — **배치 기록 태그**(그 배치가 그 설비를 쓰는 동안 작업자가 적은 값, 서버 H.batch_entries)로 채운다(현장 2026-10-22: "초류 리턴 값은 초류 칸,
  //   CAN 이랑 Flushing 추가는 블렌딩 칸"). 초류 리턴은 어느 차수의 초류였는지 안 적히므로 그 칸은 '—'.
  //   잘못 적힌 번호는 그 칸에서 고친다 — 줄에 `ent`(batchEntries 순번 · 고친 번호인지)를 달아 관계도가 번호를 누를 수 있게 그린다(Flushing 은 번호가 없다).
  //   CpH 투입량(2차 반응기 A·B)은 원재료 칸의 그 라인에 한 줄씩 — 창고 투입 기록의 CpH Lot 은 무게가 안 적혀(미정) 있어 투입량은 태그가 말한다.
  //   적힌 값마다 한 줄이다(나눠 넣은 양인지 누계인지는 기록에 없어 더하지 않는다)
  if (_REAL) {
    const ents = batchEntries(H, id)
    const kgT = v => v == null ? '' : (Math.round(v * 10) / 10) + ' kg'
    const withEnt = (row, e) => { row.ent = { i: ents.indexOf(e), fixed: !!e.fixed, orig: e.orig || '' }; return row }
    inflows = ents.filter(e => e.kind === 'rret').map(e => withEnt([e.batch_no || '—', '—', mk(e.step || ''), kgT(e.kg)], e))
    blend = ents.filter(e => e.kind === 'can' || e.kind === 'flush').map(e => e.kind === 'can'
      ? withEnt(['CAN' + (e.batch_no ? ' ' + e.batch_no : ''), kgT(e.kg), mk(e.step || '')], e) : ['Flushing', kgT(e.kg), mk(e.step || '')])
    if (type === '일반') {
      const cphNm = (_bom.find(r => mk(r.st || '') === mk('2차합성')) || {}).m || mk('CV-10')   // 창고 기록의 CpH 이름(현장 이름) — 없으면 코드 이름
      ents.filter(e => e.kind === 'cph' && e.kg != null).forEach(e => {
        const ln = (/_([AB])$/.exec(e.lane || '') || /[#\d]([AB])$/.exec(String(e.batch || '').toUpperCase()) || [])[1] || 'A'
        raws.push([ln, mk('2차합성'), mk(cphNm), '투입 태그 ' + String(e.at || '').slice(5, 16).replace('-', '/'), kgT(e.kg)]) })
      raws.sort((x, y) => x[0].localeCompare(y[0]) || x[1].localeCompare(y[1]))
    }
  }
  // notes = 특이사항(더미) — 배치번호를 3으로 나눈 나머지에 따라 고정 배정(같은 배치면 항상 같은 메모)
  //   합류(1차정제) 전 일은 A·B 라인이 따로 돌아가므로 어느 라인인지까지 적는다
  let notes = _REAL ? [] : num % 3 === 0 ? [['A라인 Pre정제 전', 'SV-90 워싱'], ['B라인 Pre정제 전', 'SV-90 워싱·배관 점검'], ['3차정제 전', '필터 교체']]
    : num % 3 === 1 ? [['A라인 1차합성 전', '원료 Lot 교체'], ['B라인 2차합성 중', '승온 지연 20분']] : []
  const yld = _REAL ? null : Math.round(89 + _sd(num + 9) * 7)   // 수율(예시) % — 89~96%. 실적 모드는 충진 원천이 붙기 전까지 없다(null)
  // 공정 진행 막대용 — 스텝(있는 것만) + 현재 위치
  const ORD = [['1차합성', ['R1_A', 'R1_B']], ['2차합성', ['R2_A', 'R2_B']], ['필터', ['FILTER']], ['용매제거', ['DRYER']], ['Pre정제', ['PRE']], ['1차정제', ['D1']], ['2차정제', ['D2']], ['3차정제', ['D3']], ['충진', ['FILL']]]
  // 스텝 설계시간(h) — 실제가 이보다 길면 '시간 초과'. data/process_spec.csv(스텝별 구간시간 합)에서 가져온다.
  const STEP_DES = (PROC_SPEC && PROC_SPEC.step_des) || { '1차합성': 72, '2차합성': 36, '필터': 12, '용매제거': 18, 'Pre정제': 48, '1차정제': 66, '2차정제': 66, '3차정제': 66, '충진': 24 }
  const _nh0 = nowH(H)   // 지금이 몇 시간째인지
  // 공정 순서(ORD)대로 돌면서 스텝 정보를 만든다. nm=스텝 이름, ls=그 스텝에 해당하는 설비들, idx=몇 번째 스텝.
  //   이 배치가 그 설비를 안 거쳤으면 null을 돌려주고 마지막 filter에서 제거된다.
  const steps = ORD.map(([nm, ls], idx) => { const bs = bl.filter(b => ls.includes(b.lane)); if (!bs.length) return null
    const s0 = Math.min(...bs.map(b => b.start)), e0 = Math.max(...bs.map(b => b.end)), des = STEP_DES[nm] || Math.round(e0 - s0)   // s0·e0=그 스텝의 시작·끝 시각, des=설계 소요시간(h)
    // 합류(1차정제) 전 스텝은 A·B 두 라인이 같은 설비를 따로 쓴다 — s0~e0으로 재면 **두 라인 사이 텀(ab_gap)이
    //   스텝 시간에 통째로 들어가** 설계 12h짜리 필터가 34~198h로 찍힌다(A는 실적·B는 계획인 배치에서 특히 크게 벌어진다).
    //   스텝이 실제로 잡아먹는 시간은 '한 라인이 그 설비를 쓴 시간'이므로 블록 하나의 최대 길이로 잰다.
    const work = Math.max(...bs.map(b => b.end - b.start))
    // A·B 라인은 합류(1차정제) 전까지 각각 돈다 — 한 줄로 뭉쳐 그리면 그 사실이 화면에서 사라진다.
    //   라인은 설비 이름 꼬리(R1_A)나 블록의 stream(공정3·4·5는 설비를 나눠 쓴다)에 들어 있다.
    const lineOf = b2 => { const m = /([#0-9])([ABab])$/.exec('' + b2.batch); if (m) return m[2].toUpperCase()   // 현장이 번호 뒤에 붙인 A·B 가 먼저다
      return /_A$/.test(b2.lane) ? 'A' : /_B$/.test(b2.lane) ? 'B' : (b2.stream || '') }
    const grp = {}
    bs.forEach(b2 => { const k = lineOf(b2); if (k === 'A' || k === 'B') (grp[k] = grp[k] || []).push(b2) })
    const _bk = arr => { const b0 = arr.slice().sort((p, q) => p.start - q.start)[0]   // 그 공정(라인)의 첫 막대 — 세부 공정 그래프 카드의 근거
      return b0 ? { batch: b0.batch, lane: b0.lane, stream: b0.stream || '', start: b0.start, end: b0.end, kind: b0.kind } : null }
    const lines = (grp.A || grp.B) ? ['A', 'B'].map(k => { const g = grp[k]; if (!g) return { line: k }
      return { line: k, s: Math.min(...g.map(x => x.start)), e: Math.max(...g.map(x => x.end)),
        work: Math.max(...g.map(x => x.end - x.start)), blk: _bk(g) } }) : null
    const completed = e0 <= _nh0   // 그 스텝이 이미 끝났는지(진행중이면 '배치타임 초과' 판정 불가)
    // 예시: 일부 스텝만 기존 조건 초과(약 14%) — 시간 초과(완료 스텝만) 또는 반응온도 상회
    const r = _sd(num * 3.31 + idx * 2.73), rawOver = r > 0.86   // r=이 스텝의 고정 난수, rawOver=이상으로 표시할 스텝인지(약 14%)
    const isTime = _sd(num * 1.7 + idx * 1.1) > 0.5              // 이상의 종류: true=시간 초과, false=온도 상회
    // 실적 모드: 판정할 수 있는 것은 **실제 소요시간 vs 설정 점유시간**뿐이다(온도 판정은 원시
    //   구간통계가 관리범위와 맞물린 뒤에). 예시 모드: 고정 난수로 일부 스텝을 이상으로 표시.
    const over = _REAL ? (completed && work > des * 1.02)
                       : (rawOver && (isTime ? completed : s0 <= _nh0))   // 시간 초과는 끝난 스텝만, 온도 상회는 시작한 스텝만(아직 안 한 공정에 온도 이상은 없다)
    // 이상이 아니면 사유는 빈칸. 시간 초과이고 이미 끝난 스텝이면 '배치타임 초과' 문구, 아니면 '반응온도 상회' 문구
    // 시간 초과는 **실제로 설계를 넘겼을 때만** 그렇게 부른다 — 안 넘겼는데 '초과'라고 적으면 표와 막대가 서로 다른 말을 한다
    const reason = !over ? '' : ((_REAL || isTime) && completed && work > des * 1.02) ? `${nm} 배치타임 ${Math.round(work)}h(설계 ${des}h 초과)` : `${nm} 반응온도 +${(2 + r * 4).toFixed(1)}℃ 상회`
    // 두 줄로 그릴지는 그 스텝에 라인 기록이 있느냐만 본다 — 합류 지점을 숫자로 박아 두면
    //   그 앞에서 합쳐 버린 배치에 없는 라인을 그리고, 늦게 합친 배치는 두 라인을 한 줄로 뭉친다.
    return { name: nm, s: s0, e: e0, work, des, over, reason, lines, split: !!lines, blk: _bk(bs) }
  }).filter(Boolean)   // 이 배치가 안 거친 스텝(null)은 여기서 제거
  // 가운데가 빈 스텝을 메운다 — 스텝은 '막대가 있는 것'만 만들기 때문에, 계획 막대 하나가 낡아
  //   걸러지면(_plan_drop_stale) 그 공정만 통째로 사라져 공정1 다음이 공정3으로 보인다.
  //   맨 뒤를 잇는 아래 처리로는 못 메운다 — 구멍은 마지막이 아니라 중간에 나기 때문이다.
  //   앞쪽을 건너뛴 것(제품B는 공정5부터)은 정상이므로 첫 스텝 앞은 건드리지 않는다.
  if (steps.length > 1) {
    const posOf = nm => ORD.findIndex(([n]) => n === nm)
    const have = Object.fromEntries(steps.map(st => [st.name, st]))
    const first = posOf(steps[0].name), last = posOf(steps[steps.length - 1].name)
    const filled = []
    let t = steps[0].s, prevSplit = steps[0].split   // 구멍 자리는 라인 기록이 없어 줄 수를 모른다 — 앞 스텝을 따른다
    for (let i = first; i <= last; i++) {
      const nm = ORD[i][0]
      if (have[nm]) { filled.push(have[nm]); t = have[nm].e; prevSplit = have[nm].split; continue }
      // 뒤에 실제 막대가 있으면 그 앞까지만 차지하게 둔다 — 넘겨 그리면 다음 스텝과 시작이 뒤집힌다
      const nxt = ORD.slice(i + 1, last + 1).map(([n]) => have[n]).find(Boolean)
      const des = STEP_DES[nm] || 24
      const e = nxt ? Math.min(t + des, Math.max(t, nxt.s)) : t + des
      filled.push({ name: nm, s: t, e, work: des, des, over: false, reason: '', proj: true, split: prevSplit })
      t = e
    }
    steps.length = 0
    filled.forEach(st => steps.push(st))
  }
  // 남은 공정을 설계시간으로 이어 붙이지 않는다 — **기록된 것만 그린다.**
  //   현장은 계획대로 안 돈다: 중간에 빼기도 하고 중간부터 시작하기도 한다. 충진 기록이 없다고
  //   해서 '곧 이어서 한다'고 단정하면 화면이 일어나지 않은 일을 그리게 된다.
  //   기록이 없는 구간은 '아직'인지 '안 함'인지 데이터만으로 갈리지 않으므로, 둘을 구분하지 않고
  //   여기까지 기록됐다는 사실만 보여 준다.
  const aEx = steps.length ? Math.max(...steps.map(st => st.e)) : aE   // 배치 끝 = 기록된 마지막 스텝의 끝
  const warnings = steps.filter(st => st.over).map(st => st.reason)   // 이상이 있는 스텝만 골라 그 사유 문구만 모은다
  const quality = warnings.length === 0 ? 'good' : warnings.length <= 2 ? 'warn' : 'bad'   // 이상 0건=양호, 1~2건=주의, 3건 이상=불량
  const nh = nowH(H)   // 지금이 몇 시간째인지
  // 상태 넷 — 시작 전이면 '대기', 마지막 기록 스텝이 아직 도는 중이면 '진행중',
  //   충진까지 갔으면 '완료', 충진 없이 기록이 끊겼으면 'held'(= 여기까지 기록됨).
  //   held 를 '완료'라고 하면 안 만든 제품을 만들었다고 하는 것이고,
  //   '진행중'이라고 하면 끝난 배치가 영원히 돌고 있는 것으로 보인다.
  const hasFill = steps.some(st => st.name === '충진')   // 충진 기록이 실제로 있는가 — 아래 filled 는 이 상태값을 다시 쓰므로 여기서 못 쓴다
  const state = nh < aS ? 'pending' : nh < aEx ? 'run' : (hasFill ? 'done' : 'held')
  // 드레인 — 사람이 '이 공정에서 뺐다(뺄 것이다)'고 찍은 배치. 뒤 공정은 오지 않고 그 자리가 끝이다.
  //   '여기까지 기록됨'과 다르다 — 기록이 끊긴 것이 아니라 끝난 것이라고 사람이 말한 것이다.
  const _dk = (H.drains || []).map(k => String(k).split('|')).filter(p => p[0] === String(id))
  const _KN = { R1: '1차합성', R2: '2차합성', FILTER: '필터', DRYER: '용매제거', PRE: 'Pre정제', D1: '1차정제', D2: '2차정제', D3: '3차정제', FILL: '충진' }
  const drainAt = _dk.length ? (((H.lanes || []).find(l => l.id === _dk[0][1]) || {}).label || STEPNM[_dk[0][1]] || mk(_KN[_dk[0][1]] || _dk[0][1])) : null
  // 왜 거기서 끝냈나 — 간트의 계획 막대 편집이 적는다(블렌딩·드레인·사유). 없으면 '드레인'
  const drainWhy = _dk.length ? ((H.drain_why || {})[_dk[0].join('|')] || '드레인') : null
  // 파생 배치로 이어진 배치 — 37 이 3차정제부터 37+L 로 이름을 바꿔 돌면 37 은 거기서 끝이고 그 뒤는 37+L 의 몫이다.
  //   '기록 없음'·'드레인'과 다른 말이다: 물질은 그대로 흘러갔고 이름만 바뀌었다(서버 merged_into).
  const mergedTo = (H.merged_into || {})[String(id)] || null
  // 지금 어느 스텝인지 — 합류 전 스텝은 A·B 라인 때문에 구간이 서로 겹친다. '처음 걸리는 것'을 잡으면
  //   뒤 라인이 아직 도는 앞 스텝으로 되돌아가므로, **시작한 것 중 가장 앞선 스텝**을 쓴다.
  let curIdx = -1
  for (let i = 0; i < steps.length; i++) if (nh >= steps[i].s) curIdx = i
  // 그 스텝까지 끝내고 다음 설비를 기다리는 중이면 다음 스텝을 '현재'로 — 안 그러면 끝난 스텝이 계속 진행중으로 보인다
  if (curIdx >= 0 && nh >= steps[curIdx].e && curIdx + 1 < steps.length) curIdx += 1
  if (curIdx < 0 && (state === 'done' || state === 'held')) curIdx = steps.length - 1
  let stepFrac = 0   // 현재 스텝 안에서의 진행률(0~1)
  // 진행 중일 때만 현재 스텝의 진행률을 계산한다(cs = 현재 스텝)
  if (curIdx >= 0 && state === 'run') { const cs = steps[curIdx]; stepFrac = Math.max(0, Math.min(1, (nh - cs.s) / ((cs.e - cs.s) || 1))) }
  // 머리의 '진행중 N%'는 막대와 같은 자로 잰다 — 벽시계로 재면 스텝 사이 대기가 섞여 막대의 '현재' 위치와 숫자가 어긋난다
  const totW = steps.reduce((x, st) => x + (st.work || 0), 0) || 1
  //   held 도 1 — 기록된 공정은 다 끝났다는 뜻이다(그 뒤를 안 한 것인지 못 한 것인지는 여기서 말하지 않는다)
  const frac = (state === 'done' || state === 'held') ? 1 : state === 'pending' ? 0
    : Math.max(0, Math.min(1, (steps.slice(0, Math.max(0, curIdx)).reduce((x, st) => x + (st.work || 0), 0)
        + stepFrac * ((steps[curIdx] || {}).work || 0)) / totW))
  // ── 현재 단계(진행 막대 기준) 이후는 공백 — 아직 안 일어난 단계 값은 노출 안 함 ──
  // '스텝 이름 → 몇 번째 스텝인지' 표를 만든다(st = 스텝 1개, i = 순번)
  const stepIdx = {}; steps.forEach((st, i) => { stepIdx[st.name] = i })
  const idxOf = nm => { const k = nm === '공통(용매)' ? '1차합성' : nm; return stepIdx[k] }   // 용매(SV-90)는 1차합성 때 함께 들어가므로 같은 스텝으로 취급
  // 그 단계가 '완료/진행중'(현재 막대 위치까지)인지
  // 배치가 이미 끝났으면 모든 단계가 도달한 것, 진행 중이면 현재 스텝 번호 이하인 단계까지만 도달로 본다
  const reached = nm => { const i = idxOf(nm); if (i == null) return false; return (state === 'done' || state === 'held') ? true : (curIdx >= 0 && i <= curIdx) }
  raws = raws.filter(r => reached(r[0] === '2차합성' ? '2차합성' : '1차합성'))   // 원재료는 그 투입 공정에 도달한 것만 남긴다(아직 안 넣은 원료는 안 보여줌)
  inflows = inflows.filter(r => reached(r[2]))                       // 초류(리턴) = 그 정제 시작 시 입력
  blend = blend.filter(r => reached(r[2]))                           // 블렌딩 = 정제 시작 시 입력
  const inflowEnt = inflows.map(r => r.ent || null), blendEnt = blend.map(r => r.ent || null)   // 번호를 고칠 수 있는 줄(관계도가 그 칸을 누를 수 있게 그린다)
  prodBsrc = prodBsrc.filter(r => reached(r[1]))                     // 제품 B 소스도 그 정제 차수에 도달한 것만
  // 🔧 Event — 이 배치가 그 설비에 있던 동안(가공 중이든 다음 설비를 기다리며 남아 있었든) 걸린 Event, **한 Event 에 한 줄**(evLines).
  //   사람이 적는 메모(notes·서버 메모)와 섞지 않는다 — 메모에 옮겨 적으면 Event 를 고쳐도 옛 날짜가 남는다. 화면이 따로 보인다(읽기 전용).
  let events = []
  try {   // 브라우저 저장소를 읽다 실패할 수 있으므로 try로 감싼다(실패해도 리포트는 정상 표시)
    const evs = JSON.parse(localStorage.getItem('fp_events') || '[]')   // 생산계획 탭의 Event(지금 계획에 걸린 것)
    const ws = [...(H.act_waits || []), ...((S && S.waits) || [])].filter(w => base(w.batch) === id)
    if (Array.isArray(evs)) events = evLines(H, bl, evs, ws).filter(x => reached(x.first))   // 아직 닿지 않은 공정의 것은 숨긴다
  } catch { /* ignore */ }
  notes = notes.filter(r => reached(('' + r[0]).replace(/\s*전$/, '').trim()))   // 특이사항도 아직 도달하지 않은 단계의 것은 숨긴다('~ 전'이라는 꼬리말은 떼고 비교)
  // 분석값 = 각 정제 '끝난 뒤' 측정 → 정제 차수마다 1세트(배치당 최대 4개: Pre·1·2·3차).
  // 끝난 차수 전부 보관(anByStage) → 리포트에서 차수 선택해 열람. 기본(an)=가장 최신 차수.
  const REFS = ['Pre정제', '1차정제', '2차정제', '3차정제']
  // 합성(FP 합성) 분석값 = 합성이 끝나고 정제로 넘어가면 측정 → 일반 배치만(제품B는 합성 없음).
  const AN_STAGES = (type === '일반' ? ['합성'] : []).concat(REFS)   // 분석값을 볼 수 있는 단계 목록(일반 배치만 '합성'이 앞에 붙는다)
  const stepByName = {}; steps.forEach(st => { stepByName[st.name] = st })   // '스텝 이름 → 그 스텝 정보' 표
  // 분석값은 '그 단계가 끝나고 배치가 다음 스텝으로 실제 넘어간 뒤'에만 노출한다.
  //   (스텝 종료시각만 보면, 다음 탱크 대기(held) 구간이라 아직 그 탱크에 있는데도 분석값이 먼저 뜬다.)
  //   합성 분석값은 '용매제거(Crude) 완료' 후 측정돼 나온다(정제 시작 전).
  const AN_NEXT = { 'Pre정제': '1차정제', '1차정제': '2차정제', '2차정제': '3차정제', '3차정제': '충진' }
  // 분석값을 실제로 보여줄 단계만 골라낸다(nm = 단계 이름)
  const refDone = AN_STAGES.filter(nm => {
    if (nm === '합성') { const st = stepByName['용매제거']; return !!(st && st.e <= nh) }   // 합성 = 용매제거 끝나면 나옴
    const nx = stepByName[AN_NEXT[nm]]; return !!(nx && nx.s <= nh) })   // 정제 차수는 '다음 스텝이 이미 시작됐을 때'만 노출
  // 분석값 = 데이터분석 '지표 판정'과 동일 소스(chainRow) → 같은 배치면 숫자가 정확히 일치.
  const _cr = chainRow(num)
  // anFor = 단계 이름을 주면 그 단계의 분석값 표(항목·값 쌍 목록)를 만들어 준다
  //   합류(1차정제) 전 단계는 A·B 두 라인에서 각각 시료를 떠 분석하므로 값이 두 개다.
  //   라인차(_ab)는 같은 배치·라인이면 항상 같은 값이 나오도록 고정 난수로 만든다.
  const _ab = (v, k) => +(v * (1 + (_sd(num * 3.7 + k) - 0.5) * 0.04)).toFixed(v < 1 ? 3 : v < 10 ? 1 : 2)
  const anFor = stage => {
    if (stage === '합성') {   // 합성 단계는 순도·수율·미반응율 등 합성 전용 항목 — A·B 각각
      return [['중간체M', _cr.intm.toFixed(2) + ' %', _ab(_cr.intm, 1).toFixed(2) + ' %'],
              ['합성수율', _cr.synY.toFixed(1) + ' %', _ab(_cr.synY, 2).toFixed(1) + ' %'],
              ['미반응율', _cr.unreact.toFixed(2) + ' %', _ab(_cr.unreact, 3).toFixed(2) + ' %'],
              ['이합체', _cr.synCp2.toFixed(3) + ' %', _ab(_cr.synCp2, 4).toFixed(3) + ' %'],
              ['Assay(EA)', _cr.synAssay.toFixed(2) + ' %', _ab(_cr.synAssay, 5).toFixed(2) + ' %']] }
    // 정제 단계는 위 chainRow가 계산해 둔 차수별 값(A=순도, C=색도, P=불순물, time=공정시간)에서 꺼내 쓴다
    const key = { 'Pre정제': 'pre', '1차정제': 'd1', '2차정제': 'd2', '3차정제': 'd3' }[stage] || 'd3'
    if (stage === 'Pre정제') {   // Pre정제도 합류 전 — A·B 각각
      return [['Assay(EA)', _cr.A[key].toFixed(2) + ' %', _ab(_cr.A[key], 6).toFixed(2) + ' %'],
              ['색도', _cr.C[key].toFixed(1) + ' APHA', _ab(_cr.C[key], 7).toFixed(1) + ' APHA'],
              ['이합체', _cr.P[key].toFixed(3) + ' %', _ab(_cr.P[key], 8).toFixed(3) + ' %'],
              ['공정시간', _cr.time[key].toFixed(1) + ' h', _ab(_cr.time[key], 9).toFixed(1) + ' h']] }
    return [['Assay(EA)', _cr.A[key].toFixed(2) + ' %'], ['색도', _cr.C[key].toFixed(1) + ' APHA'], ['이합체', _cr.P[key].toFixed(3) + ' %'], ['공정시간', _cr.time[key].toFixed(1) + ' h']] }
  const anCols = stage => (stage === '합성' || stage === 'Pre정제') ? ['항목', 'A라인', 'B라인'] : ['항목', '값']
  if (_REAL) refDone.length = 0                                  // 분석값(품질) 원천이 아직 없다 — 예시 표를 실측인 양 내지 않는다
  const anByStage = {}; refDone.forEach(nm => { anByStage[nm] = anFor(nm) })   // 노출 가능한 단계마다 분석값 표를 미리 만들어 둔다
  if (refDone.length) { anStage = refDone[refDone.length - 1]; an = anByStage[anStage] }   // 볼 수 있는 단계가 있으면 기본으로 가장 최신 차수를 보여준다
  // 충진(결과)은 **충진이 끝나야** 있다 — 충진 막대가 있다는 것만으로 '완료'라 하면, 지금 도는 배치와
  //   계획만 서 있는 배치까지 완료로 적힌다(출력 문서에 '충진 완료'). state 가 done 이라야 끝난 것이다.
  const filled = state === 'done'
  // 공정 소요시간도 도달한 스텝만 + Total은 경과시간
  const PT_STEP = { '1차 반응기': '1차합성', '2차 반응기': '2차합성', '필터': '필터', '용매제거': '용매제거', 'Pre 정제': 'Pre정제', '1차정제': '1차정제', '2차정제': '2차정제', '3차정제': '3차정제', '충진': '충진' }
  // 소요시간 표의 항목을 하나씩 보며(k = 표에 쓰는 이름), 아직 도달하지 않은 단계의 시간은 지운다(공백으로)
  Object.keys(PT_STEP).forEach(k => { if (pt[k] != null && !reached(PT_STEP[k])) pt[k] = null })
  pt['Total'] = Math.round(Math.max(0, Math.min(aE, nh) - aS))   // 총 시간은 '지금까지 흐른 시간'(완료된 배치는 전체 시간)
  return { id, type, mergedTo, pt, kg, item, doneAt: filled ? doneAt : (mergedTo && nh >= aEx ? mergedTo + ' 로 이어짐' : drainAt && nh >= aEx ? drainWhy : nh < aEx ? '진행중' : '기록 없음'), raws, an, anStage, anByStage, anStages: refDone, anHead: anCols(anStage), inflows, blend, inflowEnt, blendEnt, prodB: prodBsrc, notes, events, yld, filled, steps, state, frac, curIdx, stepFrac, nowH: _nh0, warnings, quality, drainAt, drainWhy }
}
// ════════ [16] 배치 리포트 — 공정 진행 막대·상태표(processBar·processStatusTable) ════════
// 배치 리포트 모달 상단의 "1차합성 → ... → 충진" 가로 막대. 스텝마다 정상(초록)/시간초과(노랑)/
// 진행중(파랑)/예정(회색)으로 색이 다르고, 클릭하면 그 스텝의 온도·유량 그래프(ProcGraphModal)가 열린다.
export function processBar(d) {
  // 막대는 **진행도만** 보여 준다 — 칸 안에 글자를 쓰지 않는다(두 줄 칸의 가운데 틈에 얹힌 이름이 줄 그은 글씨처럼 보였다 — 현장 지적).
  //   이름은 칸 아래, 걸린 시간은 칸 위. 칸 폭은 그 스텝이 실제로 잡아먹은 시간(work)에 비례하되 이름이 들어갈 최소 폭은 확보한다
  //   (s~e 로 재면 A·B 라인 사이 텀까지 들어가 설계값과 딴판이 된다). 칸마다 g.pstep > g.pseg(줄) — 마우스를 올린 줄이 떠오른다(index.css).
  const w = 1180, h = 124, padL = 16, padR = 16, top = 40, bh = 30, gap = 4
  const S = d.steps || []; if (!S.length) return ''
  const innerW = w - padL - padR
  const durs = S.map(st => Math.max(0.1, st.work != null ? st.work : st.e - st.s))
  const totD = durs.reduce((a, b) => a + b, 0) || 1
  const MINW = 58, avail = innerW - gap * (S.length - 1)
  let wpx = durs.map(v => avail * v / totD)
  for (let it = 0; it < 6; it++) {                       // 좁은 칸을 최소 폭까지 올리고 그만큼을 넓은 칸에서 비례로 걷는다
    const need = wpx.reduce((a, v) => a + Math.max(0, MINW - v), 0)
    if (need < 0.5) break
    const room = wpx.reduce((a, v) => a + Math.max(0, v - MINW), 0)
    if (room < 0.5) break
    wpx = wpx.map(v => v <= MINW ? MINW : v - need * (v - MINW) / room)
  }
  let cum = padL
  const segs = S.map((st, i) => { const x0 = cum; cum += wpx[i] + gap; return { name: st.name, dur: durs[i], w: wpx[i], x0 } })
  const COL = { done: C.good, over: C.warnLine, run: C.accent, plan: C.planBar }   // 정상=초록·초과=노랑·진행=파랑·예정=연한
  const clip = (t, fs, ww) => { if (_textW(t, fs, true) <= ww) return t; let c = t
    while (c.length > 1 && _textW(c + '…', fs, true) > ww) c = c.slice(0, -1)
    return c + '…' }
  let s = `<svg class="pbar" viewBox="0 0 ${w} ${h}" width="100%" style="min-width:720px">`
  const mergeAt = S.findIndex(st => !st.split)            // 합류 자리 — A·B 두 줄이 한 줄이 되는 지점
  const nmY = top + bh + 16
  segs.forEach((sg, i) => {
    const x = sg.x0, ww = Math.max(4, sg.w), st = S[i]
    const sstate = d.state === 'pending' ? 'pending' : i < d.curIdx ? 'done'
      : i === d.curIdx ? ((d.state === 'done' || d.state === 'held') ? 'done' : 'run') : 'pending'
    const lns = (st.lines || []).filter(l => l.s != null)   // 그 스텝에 실제로 기록이 있는 라인만 — 합류 전은 A·B 두 줄
    const rows = lns.length > 1
      ? lns.slice(0, 2).map((l, k) => ({ y: top + k * (bh + 2) / 2, hh: (bh - 2) / 2, ln: l.line }))
      : [{ y: top, hh: bh, ln: lns.length === 1 ? lns[0].line : '' }]
    const isCur = d.state === 'run' && i === d.curIdx
    s += `<g class="pstep">`
    rows.forEach(rw => {
      const li = rw.ln && st.lines ? st.lines.find(l => l.line === rw.ln) : null   // 라인마다 자기 시각이 있으면 그 라인의 상태를 따로
      const rs = (li && li.s != null) ? (li.e <= d.nowH ? 'done' : li.s <= d.nowH ? 'run' : 'pending') : sstate
      const rr = Math.min(6, rw.hh / 2)
      const tip = `${st.name}${rw.ln ? ' ' + rw.ln + '라인' : ''}${st.proj ? ' · 기록 없음(앞뒤 기록 사이를 설계시간으로 채운 자리)' : rs === 'run' ? ' · 진행 중' : rs === 'pending' ? ' · 예정' : st.over ? ' · ⚠ ' + st.reason : ' · 정상'}`
      s += `<g class="pseg">`
      if (rs === 'run') {                                       // 진행 중: 찬 만큼 파랑, 나머지는 예정 색 — 칸 모양으로 잘라 안쪽만 채운다
        const fr = li && li.s != null ? Math.max(0, Math.min(1, (d.nowH - li.s) / ((li.e - li.s) || 1)))
          : Math.max(0, Math.min(1, d.stepFrac || 0))
        const cid = `pr-${(d.id || '').replace(/[^\w]/g, '')}-${i}-${rw.ln || 'm'}`
        s += `<clipPath id="${cid}"><rect x="${x.toFixed(1)}" y="${rw.y}" width="${ww.toFixed(1)}" height="${rw.hh}" rx="${rr}"/></clipPath>`
        s += `<rect class="pcell" x="${x.toFixed(1)}" y="${rw.y}" width="${ww.toFixed(1)}" height="${rw.hh}" rx="${rr}" fill="${COL.plan}" stroke="var(--chart-ink-line)" stroke-width="1"/>`
        s += `<rect class="flow-run" clip-path="url(#${cid})" x="${x.toFixed(1)}" y="${rw.y}" width="${(ww * fr).toFixed(1)}" height="${rw.hh}" fill="${COL.run}"/>`
        s += `<rect x="${(x + 1).toFixed(1)}" y="${rw.y + 1}" width="${(ww - 2).toFixed(1)}" height="${rw.hh - 2}" rx="${Math.max(1, rr - 1)}" fill="none" stroke="var(--blue)" stroke-width="1.6" stroke-dasharray="4 2"/>`
      } else {
        const col = rs === 'done' ? (st.over ? COL.over : COL.done) : COL.plan
        s += `<rect class="pcell" x="${x.toFixed(1)}" y="${rw.y}" width="${ww.toFixed(1)}" height="${rw.hh}" rx="${rr}" fill="${col}" stroke="var(--chart-ink-line)" stroke-width="1"/>`
      }
      if (rw.ln && ww > 40) s += `<text x="${(x + 6).toFixed(1)}" y="${(rw.y + rw.hh / 2 + 3.2).toFixed(1)}" font-size="8.5" font-weight="700" fill="var(--ink-on-tint)" opacity=".6" style="pointer-events:none">${rw.ln}</text>`
      // 누르는 자리 — App.jsx 가 data-step·data-line 으로 그 스텝(그 줄) 그래프를 연다
      s += `<rect data-step="${st.name}" data-line="${rw.ln || ''}" x="${x.toFixed(1)}" y="${rw.y}" width="${ww.toFixed(1)}" height="${rw.hh}" rx="${rr}" fill="transparent" style="cursor:pointer"><title>${tip}</title></rect>`
      s += `</g>`
    })
    // 이름 — 칸 아래 가운데. 칸(+틈)보다 길면 한 단계 줄이고, 그래도 넘치면 말줄임. 진행 중 공정은 파랗게, 설계 초과는 ⚠
    const room = ww + gap - 2
    const fs = _textW(sg.name, 11.5, true) <= room ? 11.5 : 10
    const nm = clip(sg.name, fs, room)
    const warn = st.over && sstate === 'done'
    s += `<text class="pname" x="${(x + ww / 2).toFixed(1)}" y="${nmY}" text-anchor="middle" font-size="${fs}" font-weight="700" fill="${isCur ? 'var(--info)' : 'var(--chart-ink)'}">${warn ? '<tspan fill="var(--warn)">⚠ </tspan>' : ''}${nm}</text>`
    if (ww > 22) s += `<text x="${(x + ww / 2).toFixed(1)}" y="${top - 7}" text-anchor="middle" font-size="9.5" fill="var(--chart-text)" style="pointer-events:none">${Math.round(sg.dur)}h</text>`
    s += `</g>`
  })
  // 합류 자리 — 두 줄이 한 줄이 되는 지점에 눈금
  if (mergeAt > 0 && mergeAt < segs.length) {
    const mx = segs[mergeAt].x0 - gap / 2
    s += `<line x1="${mx.toFixed(1)}" x2="${mx.toFixed(1)}" y1="${top - 3}" y2="${top + bh + 3}" stroke="var(--chart-ink)" stroke-width="1.4" stroke-dasharray="2 2" opacity=".5"/>`
    s += `<text x="${mx.toFixed(1)}" y="${top - 20}" text-anchor="middle" font-size="8.5" fill="var(--chart-text)">A·B 합류</text>`
  }
  // 지금 — 진행 중이면 그 자리에 세로선(글자는 쓰지 않는다 — 지금 공정의 이름이 파랗게 선다)
  if (d.state === 'run' && d.curIdx >= 0) {
    const cg = segs[d.curIdx]
    const mx = Math.min(w - padR, Math.max(padL, cg.x0 + (d.stepFrac || 0) * cg.w))
    s += `<line x1="${mx.toFixed(1)}" x2="${mx.toFixed(1)}" y1="${top - 4}" y2="${top + bh + 4}" stroke="${C.prodB}" stroke-width="2.5" style="pointer-events:none"><title>지금</title></line>`
  }
  // 머리 — 상태(왼쪽)·이상 요약(오른쪽)
  const _last = (d.steps && d.steps.length) ? d.steps[d.steps.length - 1].name : ''
  const lab = d.state === 'done' ? '✓ 생산 완료' : d.state === 'pending' ? '대기 (예정)'
    : d.state === 'held' ? (d.mergedTo ? `${_last}까지 → ${d.mergedTo} 로 이어짐` : d.drainAt ? `${d.drainAt}에서 ${d.drainWhy || '드레인'} · 종료` : `${_last}까지 기록됨`)
    : (d.mergedTo ? `진행중 · ${Math.round(d.frac * 100)}% · 이어서 ${d.mergedTo}` : d.drainAt ? `진행중 · ${Math.round(d.frac * 100)}% · ${d.drainAt} 뒤 ${d.drainWhy || '드레인'}` : `진행중 · ${Math.round(d.frac * 100)}%`)
  const labCol = d.state === 'done' ? 'var(--good)' : d.state === 'pending' ? 'var(--chart-text)'
    : d.state === 'held' ? 'var(--chart-text)' : 'var(--info)'
  s += `<text x="${padL}" y="18" font-size="12.5" font-weight="700" fill="var(--chart-ink)">공정 진행</text><text x="${padL + 70}" y="18" font-size="12" font-weight="700" fill="${labCol}">${lab}</text>`
  const qCol = d.quality === 'good' ? 'var(--good)' : d.quality === 'warn' ? 'var(--warn)' : 'var(--bad)'
  const qTxt = (d.warnings && d.warnings.length) ? `⚠ 이상 ${d.warnings.length}건` : '✓ 전 스텝 정상'
  s += `<text x="${w - padR}" y="18" text-anchor="end" font-size="11" font-weight="700" fill="${qCol}">${qTxt}</text>`
  // 색 범례 — 색 네모 + 낱말(글자만 늘어놓던 '■ 초록=정상' 대신)
  let lx = padL; const ly = h - 6
  ;[[COL.done, '정상'], [COL.over, '설계 초과'], [COL.run, '진행'], [COL.plan, '예정']].forEach(([c, t]) => {
    s += `<rect x="${lx}" y="${ly - 9}" width="10" height="10" rx="2" fill="${c}" stroke="var(--chart-ink-line)" stroke-width=".8"/><text x="${lx + 14}" y="${ly}" font-size="10" fill="var(--chart-text)">${t}</text>`
    lx += 14 + _textW(t, 10) + 16 })
  return s + '</svg>'
}
// 위 processBar 막대 바로 아래에 붙는 표 — 스텝별 정상/이상 여부를 줄글 대신 표로 정리해서 보여준다.
export function processStatusTable(d) { return mk(_processStatusTable(d)) }
function _processStatusTable(d) {
  const steps = d.steps || [], done = (d.state === 'done' || d.state === 'held'), cur = d.curIdx   // done=배치가 끝났는지, cur=현재 스텝 순번
  const shown = steps.filter((st, i) => done || (cur >= 0 && i <= cur))   // 현재 단계까지만(이후는 미진행)
  const nIssue = shown.filter(s => s.over).length   // 표시 대상 중 이상이 있는 스텝 수
  // 요약 문구 — 이상이 있으면 주황 경고, 없으면 초록 정상
  const sum = nIssue
    ? `<span style="color:var(--warn);font-weight:700">⚠ 이상 ${nIssue}건</span>`
    : `<span style="color:var(--good);font-weight:700">✓ 전 스텝 정상</span>`
  if (!shown.length) return `<div style="font-size:12px;color:var(--chart-text)">아직 진행된 스텝이 없습니다(대기).</div>`   // 아직 시작 전이면 안내문만
  let rows = ''   // 표의 각 줄을 담을 문자열
  shown.forEach((st, i) => {   // 보여줄 스텝을 하나씩 표의 한 줄로 만든다(st = 스텝, i = 순번)
    const isCur = !done && i === cur                                          // 이 스텝이 지금 진행 중인지
    const status = st.over ? '⚠ 이상' : isCur ? '● 진행중' : '✓ 정상'          // 상태 문구
    const sc = st.over ? 'var(--warn)' : isCur ? 'var(--info)' : 'var(--good)'            // 그 상태의 글자색(이상=주황, 진행=파랑, 정상=초록)
    const detail = st.over ? st.reason : isCur ? '정상 범위 진행 중' : '설계 조건 내'   // 비고란 문구
    rows += `<tr style="border-top:1px solid var(--chart-grid);background:${st.over ? 'var(--color-warning-bg)' : 'var(--chart-paper)'}"><td style="padding:5px 10px;font-weight:600;color:var(--chart-ink);white-space:nowrap">${st.name}</td><td style="padding:5px 10px;font-weight:700;color:${sc};white-space:nowrap">${status}</td><td style="padding:5px 10px;color:${st.over ? 'var(--color-warning)' : 'var(--chart-text)'}">${detail}</td></tr>`
  })
  return `<div style="font-size:12px"><div style="margin-bottom:6px">${sum}</div><div style="border:1px solid var(--chart-grid);border-radius:10px;overflow:hidden"><table style="width:100%;border-collapse:collapse;font-size:12px"><tr style="background:var(--chart-paper);color:var(--chart-text);font-size:10.5px;text-align:left"><th style="padding:5px 10px;font-weight:600">스텝</th><th style="padding:5px 10px;font-weight:600">상태</th><th style="padding:5px 10px;font-weight:600">비고</th></tr>${rows}</table></div></div>`
}
// _mt = 표(HTML <table>)를 만드는 공용 도구. rows=줄 목록(각 줄은 칸 값들의 배열), head=머리글 이름들(없어도 됨)
// 번호를 고칠 수 있는 칸(배치 리포트 초류·블렌딩) — 화면이 data-ent(batchEntries 순번)로 그 기록을 찾아 그 자리에 입력칸을 연다
const _escH = x => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
const _entTag = (e, c) => `<span class="mm-ent${e.fixed ? ' fixed' : ''}" data-ent="${e.i}" title="${_escH(e.fixed ? `적힌 번호 ${e.orig || '(없음)'} · 고친 번호` : '눌러서 번호 고치기')}">${_escH(c)}</span>`
function _mt(rows, head, ents) { if (!rows || !rows.length) return '<div style="color:var(--chart-faint);font-size:11px">해당 없음</div>'   // 줄이 없으면 '해당 없음' · ents = 줄마다 번호를 고칠 수 있는 기록(첫 칸)
  // 머리글이 주어졌으면 이름을 하나씩 <th> 칸으로 만들어 첫 줄에 넣는다
  let h = '<table style="width:100%;border-collapse:collapse;font-size:11.5px">'; if (head) h += '<tr>' + head.map(x => `<th style="text-align:right;padding:2px 6px;border-bottom:1.5px solid var(--chart-grid);color:var(--chart-text);font-weight:500;font-size:10.5px;white-space:nowrap">${x}</th>`).join('') + '</tr>'
  // 줄을 하나씩(r), 그 안의 칸을 하나씩(c) <td>로 만든다. 첫 칸(i===0)만 왼쪽 정렬, 나머지 숫자 칸은 오른쪽 정렬
  rows.forEach((r, ri) => h += '<tr>' + r.map((c, i) => `<td style="text-align:${i === 0 ? 'left' : 'right'};padding:3px 6px;border-bottom:1px solid var(--chart-grid);color:var(--chart-ink);white-space:nowrap">${i === 0 && ents && ents[ri] ? _entTag(ents[ri], c) : c}</td>`).join('') + '</tr>'); return h + '</table>' }
// ════════ [17] 배치 트레이서빌리티 마인드맵(mindmapSVG) — 배치 리포트 상단의 방사형 관계도 ════════
// 배치 하나(d = batchData의 결과)를 중심 허브로 두고, 원재료·초류·블렌딩·분석값·특이사항·충진결과
// 카드를 방사형으로 둘러 배치해 화살표로 잇는다 — "이 제품이 어디서 와서 어디로 갔는지" 한눈에 보여준다.
export function mindmapSVG(d, opt) { return mk(_mindmapSVG(d, opt || {})) }
function _mindmapSVG(d, opt = {}) {
  // 카드 오른쪽 위 꼬리표 색 — '실데이터'면 초록 계열, 그 외(예시 데이터)는 갈색 계열
  const tagC = t => t === '실데이터' ? { c: 'var(--good)', b: 'var(--good)', bg: 'var(--good-bg)' } : { c: 'var(--warn)', b: 'var(--warn)', bg: 'var(--warn-bg)' }   // 시맨틱 토큰이라 다크에서도 면·글씨가 따라온다
  // 카드 종류별 트레이스 팔레트(원재료·제품B·초류·블렌딩·분석·공정·특이사항·충진)
  const MM = { raw: C.good, prodB: C.bad, inflow: C.accent, blend: C.series[3], anal: C.lilac, proc: C.accent, note: C.prodB, fill: C.batches[2] }   // 점·헤더 띠(면)용 파스텔 — 제목 글씨는 잉크로 따로 쓴다
  const cards = []
  const EMPTY = msg => `<div style="color:var(--chart-faint);font-size:11.5px;padding:6px 2px">${msg}</div>`
  // 카드는 항상 표시(없어도 '없음'으로). rows로 높이 조절(빈 카드=2행 높이)
  // push = 카드 1장을 목록에 추가. ttl=제목, col=색, tag=꼬리표, html=본문, dataRows=내용 줄 수(높이 계산용), w=카드 너비(px)
  //   높이는 실측 기준: 카드 머리글 33 + 본문 위아래 여백 14 + 표 한 줄 26.5(글꼴 11.5px + 패딩 3px×2 + 테두리)
  //   ang = 허브에서 본 방향(도, 0=오른쪽·90=아래). 넣으면 그 자리에 못박고, 없으면 카드 수에 맞춰
  //   원 둘레에 균등 분배한다(제품B처럼 카드 구성이 다른 종류는 균등 분배가 낫다).
  const push = (ttl, col, tag, html, dataRows, w, ang, key) => cards.push({ ttl, col, tag, html, ang, key, w: w || 240, h: Math.round(50 + Math.max(2, dataRows) * 26.5) })   // key = 화면이 눌러 알아볼 카드 이름(note = 특이사항)
  // card = 표가 들어가는 카드를 만드는 지름길 — 줄이 있으면 표로, 없으면 '없음' 안내문으로 채운다
  const card = (ttl, col, tag, rows, head, emptyMsg, w, ang, ents) => push(ttl, col, tag, rows.length ? _mt(rows, head, opt.entEdit ? ents : null) : EMPTY(emptyMsg), rows.length ? rows.length + 1 : 2, w, ang)   // entEdit = 배치 리포트 — 초류·블렌딩의 번호를 그 칸에서 고친다
  // 일반 배치(카드 6장)는 자리를 못박는다 — 원재료를 위쪽에 넓게 두고 나머지를 좌우·아래로 벌려
  //   서로 겹치지 않게 한다. 균등 분배로는 넓은 원재료 카드가 이웃과 부딪힌다.
  const A6 = d.type === '일반' ? { raw: -90, inflow: 0, blend: 45, anal: 90, note: 135, fill: 180 } : {}
  //   초류·충진을 정확히 수평(0°·180°)에 두는 이유: 위로 조금만 올려도 넓은 원재료 카드의
  //   아래 모서리와 부딪힌다. 수평이면 허브와도 세로로 겹치지 않는다.
  // ① 원재료 — 한 카드 안에서 A라인·B라인을 좌우로 나란히 놓는다. 10줄을 세로로 쌓으면 카드가
  //   길어져 이웃 카드·허브를 밀어내고, 라인끼리 견주기도 어렵다. 좌우로 나누면 높이가 절반이 되고
  //   같은 원재료가 가로로 마주 보여 A/B 차이가 바로 읽힌다. 라인이 제목으로 빠져 칸도 4개.
  const rawSide = ln => {
    const rows = d.raws.filter(r => r[0] === ln).map(r => r.slice(1))
    return `<div style="flex:1;min-width:0"><div style="font-size:11px;font-weight:700;color:${MM.raw};margin-bottom:3px">${ln}라인</div>`
      + (rows.length ? _mt(rows, ['공정', '자재', 'LOT', '중량']) : EMPTY('아직 투입 전')) + '</div>'
  }
  //   높이 = 한 라인의 표 줄수(머리글 포함) + 라인 이름 한 줄 몫
  if (d.type === '일반') push('① 원재료', MM.raw, '',
    `<div style="display:flex;gap:16px">${rawSide('A')}${rawSide('B')}</div>`,
    (d.raws.length ? d.raws.length / 2 + 1 : 2) + 0.9, 800, A6.raw)   // 원재료 카드는 일반 배치만
  if (d.type === '제품 B') card('⑦ 제품 B 모음', MM.prodB, '', d.prodB, ['소스배치', '정제차수', 'kg'], '아직 없음')   // 부산물을 모아 만든 내역은 제품 B만
  if (d.type === '일반' || d.type === '제품 B') card('② 초류', MM.inflow, '', d.inflows, ['소스배치', '초류차수', '투입정제', 'kg'], '없음', 240, A6.inflow, d.inflowEnt)   // 초류 리턴은 일반·제품 B만
  if (d.type === '일반') card('③ 블렌딩', MM.blend, '', d.blend, ['소스', 'kg', '투입정제'], '없음', 240, A6.blend, d.blendEnt)   // 블렌딩도 일반 배치만
  // ④ 분석값 카드 — 볼 수 있는 차수가 있으면 제목에 그 차수를 덧붙이고 표를 넣는다(없으면 '아직 분석 전')
  // noAnal = 배치 리포트 — 분석값은 오른쪽에 공정별 표로 서므로 관계도에는 싣지 않는다(현장: "왼쪽에 있는 건 오른쪽에 또 안 적어도 된다" — 거꾸로도 같다)
  if (!opt.noAnal) push('④ 분석값' + (d.anStage ? ` · ${d.anStage}` : ''), MM.anal, '', d.an.length ? _mt(d.an, d.anHead || ['항목', '값']) : EMPTY('아직 분석 전'), d.an.length ? d.an.length + 1 : 2, 240, A6.anal)
  const noteTxt = (d.userNote || '').trim()   // 사용자가 리포트에 직접 적은 특이사항(앞뒤 공백 제거)
  // ⑤ 특이사항 카드 — 적은 내용이 있으면 그대로 보여주고(꺾쇠는 글자로 바꿔 안전하게), 없으면 안내문
  // noteEdit = 배치 리포트 — 화면이 이 칸 몸통 위에 입력칸을 얹는다(늘 열린 입력 + 저장). 몸통은 비워 두고 입력칸이 들어갈 높이만 잡는다
  if (opt.noteEdit) push('⑤ 특이사항', MM.note, '', '', 5 + Math.min(3, (d.events || []).length), 240, A6.note, 'note')
  else push('⑤ 특이사항', MM.note, '', noteTxt ? `<div style="font-size:11.5px;line-height:1.55;white-space:pre-wrap;color:var(--chart-ink)">${noteTxt.replace(/</g, '&lt;')}</div>` : EMPTY('없음'), noteTxt ? Math.min(5, noteTxt.split('\n').length + 1) : 2, 240, A6.note, 'note')
  // ⑥ 충진(결과) 카드 — 이미 충진까지 갔으면 품목·수량·수율·완료일을, 아직이면 '충진 전' 안내문
  push('⑥ 충진', MM.fill, d.filled ? '실데이터' : '', d.filled ? `<div style="font-size:13px;font-weight:700;color:var(--chart-ink)">${d.item} <span style="font-size:15px">${d.kg}</span> kg</div><div style="display:flex;gap:14px;margin-top:5px"><span style="font-size:11.5px;color:var(--chart-text)">수율 <b style="color:var(--good)">${d.yld == null ? '기록 없음' : d.yld + '%'}</b></span><span style="font-size:11.5px;color:var(--chart-text)">완료 <b style="color:var(--chart-ink)">${d.doneAt}</b></span></div>` : EMPTY('아직 충진 전'), 2, 240, A6.fill)

  // 허브 테두리 색 — 제품 B=주황, 일반=파랑
  const accent = d.type === '제품 B' ? C.prodB : C.accent
  const huW = 150, huH = 80   // 허브(가운데 배치 카드) 크기
  let W, Hc, cx, cy, placed, links = ''
  if (opt.portrait) {
    // ── 세로 — 리포트 왼쪽 칸에 들어가는 폭. 원재료(넓은 카드)를 맨 위에, 그 아래 배치(허브), 나머지 카드는 두 줄로 쌓고
    //   가운데 줄기에서 가지를 친다. 방사형을 반 폭으로 줄이면 글자가 읽히지 않는다.
    const M = 14, G = 26
    W = 720
    const cw = Math.floor((W - 2 * M - G) / 2)
    if (opt.noAnal) cards.forEach(c => { c.ttl = String(c.ttl).replace(/^[①-⑳]\s*/, '') })   // 카드 번호는 옛 문서(1~7절)와 짝이었다 — 그 문서가 없으니 번호도 뗀다
    const raw = cards.find(c => /^(① )?원재료/.test(String(c.ttl)))
    const rest = cards.filter(c => c !== raw)
    let y = M
    placed = []
    if (raw) { placed.push({ ...raw, x: M, y, w: W - 2 * M }); y += raw.h + 34 }
    cx = Math.round(W / 2); cy = y + huH / 2; y += huH + 30
    const colY = [y, y]
    rest.forEach((c, i) => { const k = i % 2; placed.push({ ...c, x: k === 0 ? M : W - M - cw, y: colY[k], w: cw }); colY[k] += c.h + 16 })
    placed = placed.map(c => ({ ...c, mx: c.x + c.w / 2, my: c.y + c.h / 2 }))
    Hc = Math.max(colY[0], colY[1], cy + huH / 2 + 20) - 16 + M
    const arrow = (x, y0, dir, col) => `<path d="M ${x} ${y0} L ${x - 4.5} ${y0 - dir * 9} L ${x + 4.5} ${y0 - dir * 9} Z" fill="${col}" opacity="0.8"/>`
    if (raw) { const p0 = placed[0]   // 원재료 → 배치(아래로)
      links += `<line x1="${cx}" y1="${p0.y + p0.h}" x2="${cx}" y2="${cy - huH / 2 - 9}" stroke="${p0.col}" stroke-width="1.8" opacity="0.6"/>` + arrow(cx, cy - huH / 2 - 1, 1, p0.col) }
    const br = placed.filter(c => !raw || c !== placed[0])
    if (br.length) { const yEnd = Math.max(...br.map(c => c.my))   // 줄기 — 배치 아래에서 마지막 가지까지
      links += `<line x1="${cx}" y1="${cy + huH / 2 + 9}" x2="${cx}" y2="${yEnd}" stroke="var(--chart-grid)" stroke-width="2"/>` + arrow(cx, cy + huH / 2 + 1, -1, 'var(--chart-text)')
      br.forEach(c => { const ex = c.x + (c.x < cx ? c.w : 0)   // 가지 — 카드 안쪽 가장자리 → 줄기
        links += `<line x1="${ex}" y1="${c.my}" x2="${cx}" y2="${c.my}" stroke="${c.col}" stroke-width="1.8" opacity="0.6"/><circle cx="${cx}" cy="${c.my}" r="3.5" fill="${c.col}"/>` }) }
  } else {
    // ── 방사형(허브 중심 + 카드 둘러싸기) — 위 vertex부터 시계방향 균등 분배(N=5면 오각형) ──
    //   원재료 카드가 800px로 넓어 타원이 좁으면 좌우 카드와 부딪힌다 — 반경을 그만큼 잡아 뒀다.
    const N = cards.length
    W = 1280; Hc = 760; cx = Math.round(W / 2); cy = Math.round(Hc / 2)
    const Rx = 420, Ry = 270   // 카드를 둘러 놓을 타원의 가로·세로 반지름
    const a0 = -Math.PI / 2   // 첫 카드가 놓일 각도 = 12시 방향(위쪽)
    placed = cards.map((c, i) => {
      const a = c.ang != null ? c.ang * Math.PI / 180 : a0 + i * 2 * Math.PI / N   // 못박은 방향이 있으면 그것, 없으면 균등 분배
      const ccx = cx + Rx * Math.cos(a), ccy = cy + Ry * Math.sin(a)
      const x = Math.max(12, Math.min(W - c.w - 12, ccx - c.w / 2)), y = Math.max(10, Math.min(Hc - c.h - 10, ccy - c.h / 2))
      return { ...c, x, y, mx: x + c.w / 2, my: y + c.h / 2 }
    })
    // 사각형 가장자리 교점(중심 → 방향) 헬퍼 · 커넥터(카드 가장자리 → 허브, 화살표는 허브 안쪽을 가리킴)
    const edge = (cxx, cyy, hw, hh, dx, dy) => { const t = Math.min(hw / (Math.abs(dx) || 1e-6), hh / (Math.abs(dy) || 1e-6)); return [cxx + dx * t, cyy + dy * t] }
    placed.forEach(c => {
      const dx = c.mx - cx, dy = c.my - cy, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L
      const [hx, hy] = edge(cx, cy, huW / 2 + 5, huH / 2 + 5, ux, uy)
      const [ex, ey] = edge(c.mx, c.my, c.w / 2, c.h / 2, -ux, -uy)
      const bx = hx + ux * 10, by = hy + uy * 10, px = -uy, py = ux
      links += `<line x1="${ex.toFixed(1)}" y1="${ey.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}" stroke="${c.col}" stroke-width="1.8" opacity="0.55"/>`
      links += `<path d="M ${hx.toFixed(1)} ${hy.toFixed(1)} L ${(bx + px * 4.5).toFixed(1)} ${(by + py * 4.5).toFixed(1)} L ${(bx - px * 4.5).toFixed(1)} ${(by - py * 4.5).toFixed(1)} Z" fill="${c.col}" opacity="0.75"/>`
    })
  }
  let mm = `<svg viewBox="0 0 ${W} ${Hc}" width="100%" style="min-width:${opt.portrait ? 520 : 640}px">` + links
  // ── 카드(컬러 헤더 + 본문) ──
  // 카드를 하나씩 실제로 그린다. <foreignObject> = SVG 안에 일반 HTML(표·글자)을 그대로 넣을 수 있게 해주는 상자
  placed.forEach(c => { const tg = tagC(c.tag), ed = false   // (특이사항 칸 위 입력칸은 화면이 얹는다 — 칸 자체는 다른 칸과 같다)
    mm += `<foreignObject x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}"><div xmlns="http://www.w3.org/1999/xhtml"${c.key ? ` data-mm="${c.key}"` : ''}${ed ? ' title="눌러서 적기"' : ''} style="border:1.5px solid var(--line);border-radius:14px;background:var(--chart-paper);box-shadow:var(--shadow-hard-sm);font-family:inherit;box-sizing:border-box;height:100%;overflow:hidden${ed ? ';cursor:pointer' : ''}"><div style="display:flex;justify-content:space-between;align-items:center;padding:6px 12px;background:${c.col}12;border-bottom:1px solid ${c.col}26"><span style="display:flex;align-items:center;gap:7px;font-size:12.5px;font-weight:700;color:var(--chart-ink);letter-spacing:-.01em"><span style="width:8px;height:8px;border-radius:50%;background:${c.col}"></span>${c.ttl}</span>${ed ? `<span style="font-size:11px;font-weight:700;color:var(--chart-ink);border:1px solid var(--line);border-radius:980px;padding:1px 9px;background:var(--card)">✎ 적기</span>` : c.tag ? `<span style="font-size:9.5px;font-weight:600;color:${tg.c};background:${tg.bg};border:1px solid ${tg.b};border-radius:980px;padding:2px 8px">${c.tag}</span>` : ''}</div><div style="padding:7px 12px">${c.html}</div></div></foreignObject>` })
  // ── 허브(흰 라운드 카드) ──
  mm += `<rect x="${cx - huW / 2}" y="${cy - huH / 2}" width="${huW}" height="${huH}" rx="16" fill="var(--chart-paper)" stroke="${accent}" stroke-width="2.5"/>`
  mm += `<text x="${cx}" y="${cy - 15}" text-anchor="middle" font-size="17" font-weight="800" fill="var(--chart-ink)" letter-spacing="-0.02em">${d.id}</text><text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="10.5" fill="var(--chart-text)">${d.type} 배치</text><text x="${cx}" y="${cy + 24}" text-anchor="middle" font-size="15" font-weight="800" fill="${accent}">${d.kg}kg</text></svg>`
  return mm
}
// ════════ [18] 배치 리포트 문서(reportDoc) — 마인드맵 아래, 인쇄 가능한 정식 문서 형태 ════════
// 위 마인드맵과 같은 데이터를 "1.투입 원재료 2.리턴 3.블렌딩 4.공정 소요시간 5.분석 결과 6.생산 결과"
// 순서의 정식 문서 레이아웃으로 다시 정리해서 보여준다(마인드맵=한눈에 보기용, 이건=보고서용).
export function reportDoc(d) { return mk(_reportDoc(d)) }
function _reportDoc(d) {
  // sec = 문서의 한 절(제목 + 내용)을 만드는 도구. n=절 번호, ttl=제목, inner=그 안에 들어갈 내용 HTML
  const sec = (n, ttl, inner) => `<div style="margin-top:15px"><div style="font-size:12.5px;font-weight:700;color:var(--info);border-bottom:1.5px solid var(--cardline);padding-bottom:5px;margin-bottom:8px">${n}. ${ttl}</div>${inner}</div>`
  const ptAll = d.pt || {}   // 공정별 소요시간 표(아직 도달 안 한 스텝은 값이 비어 있음)
  // chip = '스텝 이름 + 시간(h)' 알약 모양 조각 하나. 값이 없는(아직 안 간) 스텝은 빈 문자열이라 아래에서 걸러진다
  const chip = k => ptAll[k] == null ? '' : `<span style="background:var(--chart-paper);border-radius:8px;padding:4px 10px;font-size:11.5px;color:var(--chart-ink)">${mk(k)} <b>${ptAll[k]}h</b></span>`
  // ptRow = 알약 조각들을 한 줄로 묶는 도구. lab=줄 이름, keys=넣을 스텝들, tot=합계(있으면 맨 뒤에 붙임)
  const ptRow = (lab, keys, tot) => {
    const chips = keys.map(chip).filter(Boolean)   // 스텝마다 알약을 만들고, 값이 없어 빈 문자열인 것은 버린다
    if (!chips.length) return ''                   // 보여줄 알약이 하나도 없으면 그 줄 자체를 안 만든다
    return `<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px"><span style="flex:0 0 64px;font-size:10.5px;font-weight:700;color:var(--chart-text)">${lab}</span><div style="display:flex;flex-wrap:wrap;gap:6px;flex:1">${chips.join('')}${tot != null ? `<span style="background:var(--ink);color:var(--card);border-radius:8px;padding:4px 10px;font-size:11.5px">합계 <b>${tot}h</b></span>` : ''}</div></div>`
  }
  // 1행=합성·전처리(반응기·필터·용매제거), 2행=정제·충진
  const ptHtml = ptRow(mk('합성·전처리'), ['1차 반응기', '2차 반응기', '필터', '용매제거']) +
    ptRow(mk('정제·충진'), ['Pre 정제', '1차정제', '2차정제', '3차정제', '충진'], ptAll['Total'])
  // 배치 리포트 오른쪽 칸 — 왼쪽 관계도에 이미 있는 것(원재료·리턴·블렌딩·충진 결과)과 머리(제목·제품·수율)는 걷어냈다
  //   (현장: "리포트에 나오는 내용 중 왼쪽에 있는 건 굳이 오른쪽에 안 적어도 된다"). 분석값은 화면이 공정별 표로 따로 세운다.
  let h = `<div style="background:var(--chart-paper);border:1.5px solid var(--line);border-radius:12px;padding:12px 14px;font-family:inherit">`
  h += `<div style="font-size:12.5px;font-weight:700;color:var(--chart-ink);margin-bottom:8px">공정 소요시간</div>${ptHtml || `<div style="font-size:12px;color:var(--chart-faint)">아직 시작 전</div>`}</div>`
  return h
}
