/*
 * api.js — "서버에 전화 거는 창구" 모음 파일
 *
 * 이 파일의 모든 함수는 브라우저(화면)에서 파이썬 서버(app_server.py, http://localhost:8002)로
 * "이 데이터 좀 줘" 또는 "이렇게 처리해줘"라고 요청을 보내는 역할만 한다.
 * 화면을 그리는 코드는 여기 없다 — App.jsx가 이 함수들을 불러다 쓰고, 받은 데이터로 화면을 그린다.
 *
 * 용어 설명 (코드 처음 보는 사람용):
 * - fetch('/api/xxx')  = "서버 xxx 창구에 전화 걸어 데이터 받아오기". 요청을 보내고 응답을 기다린다.
 * - async / await      = "답이 올 때까지 기다렸다가, 답이 오면 다음 줄을 실행"이라는 뜻.
 *                        서버 응답은 즉시 오지 않을 수 있어서(네트워크), await로 "기다림" 표시를 해준다.
 * - r.ok / r.json()    = r은 서버가 보낸 "응답 봉투". ok가 거짓이면 실패로 보고 에러를 던지고,
 *                        성공이면 봉투 안 내용물(JSON = 데이터)을 꺼내서 돌려준다(r.json()).
 * - URLSearchParams     = 요청 주소 뒤에 붙는 "?key=value&key2=value2..." 조건문을 만들어주는 도구.
 *                        예: 어느 배치를, 어느 기간을, 어떤 지표로 조회할지 서버에 알려주는 부분.
 *
 * 아래 함수들은 app_server.py의 /api/* 엔드포인트와 1:1로 대응된다.
 *
 * 이 파일에서 반복되는 두 가지 패턴을 먼저 알아두면 나머지는 전부 같은 모양이다.
 *   ① `if (!r.ok) throw new Error('이름')`
 *      = 서버가 "성공"이라고 답하지 않았으면(주소 오타·서버 꺼짐·서버 내부 오류 등) 여기서 멈추고
 *        오류를 위로 던진다. 그래야 화면 쪽에서 "실패했다"는 걸 알고 에러 표시를 할 수 있다.
 *        던지는 이름표('history', 'analysis' …)는 어느 창구에서 실패했는지 구분하기 위한 딱지일 뿐이다.
 *   ② `if (어떤값 != null) q.set('이름', 값)`
 *      = 그 조건(기간·임계값 등)을 사용자가 실제로 지정했을 때만 요청 주소에 붙인다.
 *        지정 안 했으면(null) 아예 안 붙여서, 서버가 자기 기본값을 쓰게 한다.
 *        (`!= null`은 "값이 없음(null)도 아니고 아직 정해지지 않음(undefined)도 아닐 때"라는 뜻)
 */

// 생산관리 탭이 화면에 뜰 때(App.jsx 최초 useEffect) 가장 먼저 호출되는 "전체 초기 데이터" 창구.
// 실적(hist_actual)·저장된 계획(S)·월별 요약·달력 메타(오늘 날짜 등)를 한 번에 받아온다.
// 원재료 탭(BomSection 새로고침)·데이터 재생성(regen)·생산계획 저장 후에도 다시 호출해 최신 상태로 갱신한다.
export async function getHistory() {
  const r = await fetch('/api/history')
  if (!r.ok) throw new Error('history')   // 서버가 실패로 답했으면 여기서 중단하고 오류를 알린다
  return r.json()
}
// 전역(연말까지) 생산계획 매칭 시뮬 — 생산계획 탭의 "▶ Simulation 시작" 버튼이 호출.
// 오늘부터 12월까지 전체를 한 번에 시뮬레이션해서, 매달 계획한 만큼 생산되도록 투입 시점을 역산한다.
// fwd(생산 스케줄 달력에 그릴 데이터) + monthly(월별 계획/충진/달성률 표)를 함께 돌려받는다.
// blk=정비(Event) 목록, cfg=공정 설정값, mode='target'(계획맞춤) 또는 'fullcap'(최대능력)
export async function getPlanGlobal({ blk = [], cfg = {}, mode = 'target', lock = 0 } = {}) {
  // 목록·설정처럼 구조가 있는 값은 JSON 문자열로 바꿔서 주소에 실어 보낸다
  // lock=1 — 독립 이동 모드: 수동으로 못박은 배치만으로 계획(자동 추가·재배분 없음)
  const q = new URLSearchParams({ mode, lock, blk: JSON.stringify(blk), cfg: JSON.stringify(cfg) })
  const r = await fetch('/api/plan_global?' + q.toString())
  if (!r.ok) throw new Error('plan_global')   // 실패하면 중단
  return r.json()
}
// 생산관리 탭 '과거 시점 보기' — 특정 시각(h=시작일로부터 몇 시간째) 기준의 실적+계획 스냅샷을 받아온다.
// 달마다 '그 달 1일 0시 계획 vs 실적' 막대(공정 데이터 > 총 대기의 달 팝업). 달마다 시뮬 1회라 처음엔 몇 초 걸린다
export async function getMonthCompare() {
  const r = await fetch('/api/month_compare')
  if (!r.ok) throw new Error('month_compare')
  return r.json()
}
// 월별 총 대기(WIP) 기록. plan=true 면 월초 계획 대기까지 — 달마다 시뮬 1회라 처음엔 몇 초 걸린다(그 뒤엔 저장된 값)
// 공정 데이터 '태그' 탭 — 설비마다 그 설비의 태그 전부(사내 DB 원시 표 + 대시보드가 쓰는 태그 + 현재값 캐시)
export async function getTagCatalog() {
  const r = await fetch('/api/tag_catalog')
  if (!r.ok) throw new Error('tag_catalog')
  return r.json()
}
// 태그 탭 — 누른 태그 하나의 최근 days 일 값(10분 평균)을 사내 DB 에서 바로 읽는다. 못 읽으면 {error}
export async function getTagSeries(tag, table, days = 7) {
  const r = await fetch(`/api/tag_series?tag=${encodeURIComponent(tag)}&table=${encodeURIComponent(table)}&days=${days}`)
  if (!r.ok) throw new Error('tag_series')
  return r.json()
}
// 창구 주소를 지금 화면이 열린 폴더 기준으로 — 공유 주소(…/apps/8088/)로 열어도 그 앞경로를 달고 간다(서버가 앞경로를 걷어 낸다)
export const apiUrl = p => location.pathname.replace(/[^/]*$/, '') + p.replace(/^\//, '')
// 6공장 통합 현황(plant.html) — 제품별 생산·배치 기록·재고·공정 현황(정제품)·폐수/유틸리티 한 벌
export async function getPlant() {
  const r = await fetch(apiUrl('/api/plant'))
  if (!r.ok) throw new Error('plant')
  return r.json()
}
// 공정 데이터 '설비 가동' 탭 — 설비마다 달마다 가공·대기·정비 시간과 성능·수율 밑감(비율은 화면이 낸다)
export async function getEquip() {
  const r = await fetch('/api/equip')
  if (!r.ok) throw new Error('equip')
  return r.json()
}
// 출하 탭 — 캔 줄·배치별·월별·설정·올린 기록 / 엑셀 미리 보기·저장(b64) / 설정 저장
export async function getShip() {
  const r = await fetch('/api/ship')
  if (!r.ok) throw new Error('ship')
  return r.json()
}
async function _shipPost(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error || path)
  return j
}
export const shipPreview = (b64, name, sheet) => _shipPost('/api/ship/preview', { b64, name, sheet })
export const shipUpload = (b64, name, sheet) => _shipPost('/api/ship/upload', { b64, name, sheet })
export const shipCfg = cfg => _shipPost('/api/ship/cfg', cfg)
// 출하 탭 '추적' — 배치·캔·원재료 Lot 하나로 원재료 → 공정 → 최종 Tank 분석 → 캔·출하처(COA 도 이 자료로 만든다)
export async function getTrace(q) {
  const r = await fetch('/api/trace?' + new URLSearchParams({ q }))
  if (!r.ok) throw new Error('trace')
  return r.json()
}
// 품질 엑셀(PQC_CpHf · Rework_CpHf 시트) 미리 보기·저장
export const pqcPreview = (b64, name) => _shipPost('/api/pqc/preview', { b64, name })
export const pqcUpload = (b64, name, sheets) => _shipPost('/api/pqc/upload', { b64, name, sheets })
// 품질 데이터 › 설정 — 엑셀 경로(자동 갱신)·지난번 고른 시트·상태·올린 기록·판(stamp). 받을 때 경로 파일이 바뀌었으면 서버가 먼저 다시 읽는다
export async function getQcCfg() {
  const r = await fetch('/api/qc/cfg')
  if (!r.ok) throw new Error('qc_cfg')
  return r.json()
}
export const qcCfg = cfg => _shipPost('/api/qc/cfg', cfg)
export async function getWipHist(plan = false) {
  const r = await fetch('/api/wip_hist' + (plan ? '?plan=1' : ''))
  if (!r.ok) throw new Error('wip_hist')
  return r.json()
}
export async function getSnapshot(h) {
  const r = await fetch('/api/snapshot?' + new URLSearchParams({ h }))
  if (!r.ok) throw new Error('snapshot')
  return r.json()
}
// 캐니스터 탭이 뜰 때 호출 — 캐니스터(실린더) 보유·이력·세정 상태 데이터를 받아온다.
export async function getCanister() {
  const r = await fetch('/api/canister')
  if (!r.ok) throw new Error('canister')   // 실패하면 중단
  return r.json()
}
// 품질 데이터 탭의 PQC(공정품질) 서브탭이 뜰 때 호출 — 합성/정제 단계별 품질 분석 데이터를 받아온다.
export async function getPqc() {
  const r = await fetch('/api/pqc')
  if (!r.ok) throw new Error('pqc')   // 실패하면 중단
  return r.json()
}
// 품질 데이터 탭의 IQC(원재료 수입검사) 서브탭이 뜰 때 호출 — CV-10·MX-40 두 원재료의 검사 데이터를 함께 받아온다.
export async function getIqc() {
  const r = await fetch('/api/iqc')
  if (!r.ok) throw new Error('iqc')   // 실패하면 중단
  return r.json()
}
// 원재료 탭의 BOM(배치별 투입 원재료) 섹션이 뜰 때 호출 — 지금까지 등록된 BOM 목록을 받아온다.
export async function getBom() {
  const r = await fetch('/api/bom')
  if (!r.ok) throw new Error('bom')   // 실패하면 중단
  return r.json()
}
// 원재료 탭에서 배치 하나에 사용한 원재료(로트·제조사·수량)를 새로 등록할 때 호출.
// batchNo=배치 이름, num=배치 번호, materials=자재 목록(구조가 있어 JSON 문자열로 변환해 보낸다),
// at/temp/hum=투입 일시·온도·습도(배치 단위 투입 조건)
// 원재료 1건 단위 투입(표의 칸 클릭 팝업) — mat이 빈 값이면 배치 행만 먼저 등록한다
export async function addBomItem({ batchNo, mat = '', lot = '', kg = '', maker = '', at = '', lots = null }) {
  const q = new URLSearchParams({ batchNo, mat, lot, kg: String(kg), maker, at })
  if (lots && lots.length) q.set('lots', JSON.stringify(lots))   // 한 투입에 Lot 여러 개(무게 각각)
  const r = await fetch('/api/bom/additem?' + q.toString())
  if (!r.ok) throw new Error('bom additem')
  return r.json()
}
export async function renameBomRow(batchNo, to) {   // 배치번호만 고치기 — 투입 기록은 그대로 둔다
  const r = await fetch('/api/bom/renamerow?' + new URLSearchParams({ batchNo, to }))
  if (!r.ok) throw new Error('bom renamerow')
  return r.json()
}
export async function delBomRow(batchNo) {   // 배치 행 삭제 — 그 배치가 차감한 재고도 복구
  const r = await fetch('/api/bom/delrow?' + new URLSearchParams({ batchNo }))
  if (!r.ok) throw new Error('bom delrow')
  return r.json()
}
export async function addBom({ batchNo, num, materials, at = '' }) {
  const q = new URLSearchParams({ batchNo, num: String(num), materials: JSON.stringify(materials), at })
  const r = await fetch('/api/bom/add?' + q.toString())
  if (!r.ok) throw new Error('bom add')   // 실패하면 중단
  return r.json()
}
// 데이터 분석 탭에서 "이 배치 선택"류 UI(배치 칩 목록 등)를 채우기 위해 분석 가능한 배치 목록을 받아온다.
export async function getAnalysisBatches() {
  const r = await fetch('/api/analysis/batches')
  if (!r.ok) throw new Error('analysis batches')   // 실패하면 중단
  return r.json()
}
// 데이터 분석 탭의 "영향 변수 분석" 화면이 호출 — 입력 변수들(inCols)이 목표 지표(tgtMetric)에
// 얼마나 영향을 주는지(RandomForest 중요도·상관관계) 서버에서 계산해 받아온다.
// inStep=입력 변수가 속한 공정 단계, tgtStep=결과 지표가 속한 단계, inFrom/inTo·tgtFrom/tgtTo=각각의 조회 기간
export async function getRelation({ inStep = 'synth', inCols = null, inFrom = null, inTo = null, tgtStep = 'pre', tgtMetric = null, tgtFrom = null, tgtTo = null } = {}) {
  const q = new URLSearchParams()
  q.set('in_step', inStep); q.set('tgt_step', tgtStep)   // 입력 단계·목표 단계는 항상 보낸다
  if (inCols && inCols.length) q.set('in_cols', inCols.join(','))   // 볼 입력 변수를 직접 고른 경우에만 쉼표로 이어 붙인다
  if (tgtMetric) q.set('tgt_metric', tgtMetric)          // 목표 지표를 고른 경우에만
  if (inFrom != null) q.set('in_from', inFrom)           // 입력 변수 조회 시작 시점을 정한 경우에만
  if (inTo != null) q.set('in_to', inTo)                 // 입력 변수 조회 끝 시점을 정한 경우에만
  if (tgtFrom != null) q.set('tgt_from', tgtFrom)        // 목표 지표 조회 시작 시점을 정한 경우에만
  if (tgtTo != null) q.set('tgt_to', tgtTo)              // 목표 지표 조회 끝 시점을 정한 경우에만
  const r = await fetch('/api/analysis/relation?' + q.toString())
  if (!r.ok) throw new Error('relation')   // 실패하면 중단
  return r.json()
}
// 데이터 분석 탭 "배치 원인 분석" 화면이 호출 — 특정 배치 번호(batch)가 규격 미달인 이유(원인 후보)를
// 스펙 이탈·공정 그래프·정상 대비 편차(z-score) 기준으로 진단해 받아온다.
export async function getFail(batch) {
  const r = await fetch('/api/analysis/fail?' + new URLSearchParams({ batch }))
  if (!r.ok) throw new Error('fail')   // 실패하면 중단
  return r.json()
}
// 데이터 분석 탭 "제조사별 비교" 화면이 호출 — 원재료(mat)를 만든 제조사별로 지정 지표(metric/metrics)의
// 품질 차이를 비교해 받아온다(BOM의 투입 비중으로 가중 계산).
export async function getMaker({ mat = '', metric = '', metrics = [], from = null, to = null } = {}) {
  const q = new URLSearchParams()
  if (mat) q.set('mat', mat)        // 비우면 서버가 제조사가 둘 이상인 첫 원재료
  if (metric) q.set('metric', metric)
  if (metrics.length) q.set('metrics', metrics.join(','))   // 지표를 여러 개 고른 경우에만 쉼표로 이어 붙인다
  if (from != null) q.set('from', from)                     // 조회 시작 시점을 정한 경우에만
  if (to != null) q.set('to', to)                           // 조회 끝 시점을 정한 경우에만
  const r = await fetch('/api/analysis/maker?' + q.toString())
  if (!r.ok) throw new Error('maker')   // 실패하면 중단
  return r.json()
}
// 데이터 분석 탭 "변경 전후 비교" 화면이 호출 — 사용자가 직접 고른 변경 전(preNums)/후(postNums)
// 배치 그룹의 지표(cols)를 통계적으로(t검정) 비교해 받아온다.
export async function getChange({ preNums = [], postNums = [], cols = [] } = {}) {
  // 세 목록(변경 전 배치들·변경 후 배치들·비교할 지표들)을 각각 쉼표로 이어 한 줄 문자열로 보낸다
  const q = new URLSearchParams({ pre: preNums.join(','), post: postNums.join(','), cols: cols.join(',') })
  const r = await fetch('/api/analysis/change?' + q.toString())
  if (!r.ok) throw new Error('change')   // 실패하면 중단
  return r.json()
}
// 데이터 분석 탭 "상·하위 배치 비교" 화면이 호출 — 지표(metric) 기준 상위/하위 pct%(또는 임계값 thr) 배치를
// 나눠서 원인 후보(투입·공정)와 동반 품질 차이를 비교해 받아온다.
export async function getHilo({ metric = 'd3_color', pct = 30, thr = null, from = null, to = null } = {}) {
  const q = new URLSearchParams({ metric, pct })
  if (thr != null && thr !== '') q.set('thr', thr)   // 퍼센트 대신 직접 기준값을 입력했을 때만(빈칸도 미입력으로 취급)
  if (from != null) q.set('from', from)              // 조회 시작 시점을 정한 경우에만
  if (to != null) q.set('to', to)                    // 조회 끝 시점을 정한 경우에만
  const r = await fetch('/api/analysis/hilo?' + q.toString())
  if (!r.ok) throw new Error('hilo')   // 실패하면 중단
  return r.json()
}
// "상·하위 배치 비교" 화면 옆에 참고용으로 띄우는 지표 분포 통계(평균·표준편차 등)를 받아온다.
export async function getStats({ metric = 'd3_color', from = null, to = null } = {}) {
  const q = new URLSearchParams({ metric })
  if (from != null) q.set('from', from)   // 조회 시작 시점을 정한 경우에만
  if (to != null) q.set('to', to)         // 조회 끝 시점을 정한 경우에만
  const r = await fetch('/api/analysis/stats?' + q.toString())
  if (!r.ok) throw new Error('stats')   // 실패하면 중단
  return r.json()
}
// 데이터 분석 탭에서 입력 변수 여러 개(inCols)와 목표 지표 여러 개(tgts)를 한 번에 비교할 때 호출.
export async function getMulti({ inCols = [], tgts = [], from = null, to = null } = {}) {
  // 입력 변수 목록·목표 지표 목록을 각각 쉼표로 이어 한 줄 문자열로 만든다
  const q = new URLSearchParams({ in_cols: inCols.join(','), tgts: tgts.join(',') })
  if (from != null) q.set('from', from)   // 조회 시작 시점을 정한 경우에만
  if (to != null) q.set('to', to)         // 조회 끝 시점을 정한 경우에만
  const r = await fetch('/api/analysis/multi?' + q.toString())
  if (!r.ok) throw new Error('multi')   // 실패하면 중단
  return r.json()
}
// 데이터 분석 탭 "정제 단계 분석" 화면이 호출 — 정제 단계 s1(예: Pre)에서 s2(예: 3차)로 넘어가면서
// 지표(metric)가 얼마나 좋아지는지(제거율) 단계별로 비교해 받아온다.
export async function getPurif({ metric = 'all', s1 = '', s2 = '', axis = '', from = null, to = null } = {}) {
  const q = new URLSearchParams({ metric, s1, s2 })
  if (axis) q.set('axis', axis)   // 축(품질 분석 지점 / 정제 수지 차수) — 서버 목록(bl.purif.axes)의 열쇠
  if (from != null) q.set('from', from)   // 조회 시작 시점을 정한 경우에만
  if (to != null) q.set('to', to)         // 조회 끝 시점을 정한 경우에만
  const r = await fetch('/api/analysis/purif?' + q.toString())
  if (!r.ok) throw new Error('purif')   // 실패하면 중단
  return r.json()
}
// 데이터 분석 탭에서 분석 결과를 "저장"할 때 호출 — 제목·요약·결과(result)를 서버에 보내
// analysis_reports/ 폴더에 파일로 남긴다(나중에 목록에서 다시 열어볼 수 있게).
export async function saveAnalysisReport({ kind, title, summary = '', result }) {
  const r = await fetch('/api/analysis/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, title, summary, result }) })
  if (!r.ok) throw new Error('save report')   // 실패하면 중단
  return r.json()
}
// 데이터 분석 탭 홈 화면에 "저장된 리포트 N개" 배지를 표시하기 위해 저장된 리포트 개수를 받아온다.
export async function getAnalysisReports() {
  const r = await fetch('/api/analysis/reports')
  if (!r.ok) throw new Error('reports')   // 실패하면 중단
  return r.json()
}
// 설정 메뉴의 "예시 데이터 재생성" 버튼이 호출 — 서버가 더미 데이터(plan_actual.json)를 처음부터
// 새로 만들도록 시킨다. 끝나면 getHistory()로 새 데이터를 다시 받아와야 화면이 갱신된다.
// ※ regen·setCfg·setSales·whTxn·whLimit은 실패해도 따로 오류를 던지지 않고 서버 응답을 그대로 돌려준다(성공/실패 여부는 응답 내용으로 판단).
export async function regen() {
  const r = await fetch('/api/regen')
  return r.json()
}
// 공정 조건(배치타임 등)을 서버 파일에 저장 — 빈 사전({})을 주면 기본값으로 되돌린다.
export async function setCfg(cfg) {
  const r = await fetch('/api/cfg?' + new URLSearchParams({ cfg: JSON.stringify(cfg || {}) }))
  return r.json()
}
// 생산계획 탭(월별 목표 입력)이나 설정 모달에서 판매계획(plan) 숫자를 바꿔 저장할 때 호출.
export async function setSales(plan, sell = null, sold = null, yld = null) {
  const q = { plan: JSON.stringify(plan) }
  if (sell) q.s = JSON.stringify(sell)   // 월별 판매계획(제품 재고용)도 함께 바꿀 때만
  if (sold) q.a = JSON.stringify(sold)   // 월별 판매실적도 함께 바꿀 때만
  if (yld) q.y = JSON.stringify(yld)     // 연도별 목표 수율(%)도 함께 바꿀 때만
  const r = await fetch('/api/sales?' + new URLSearchParams(q))
  return r.json()
}
// 원재료 탭에서 입고/출고(수동) 이력을 하나 등록할 때 호출 — 재고 수량이 그만큼 바뀐다.
// t = 등록할 이력 내용(자재·수량·입고/출고 구분 등)
export async function whTxn(t) {
  const r = await fetch('/api/wh/txn?' + new URLSearchParams(t))
  return r.json()
}
// 원재료 탭 원재료 상세 모달의 ⚙(설정)에서 재주문 기준(납기일수 등)을 바꿔 저장할 때 호출.
// p = 바꿀 설정값들(자재 id·납기일수 등)
export async function whLimit(p) {
  const r = await fetch('/api/wh/limit?' + new URLSearchParams(p))
  return r.json()
}

// ── 메모 이력 ── 저장할 때마다 서버에 한 건씩 쌓인다(덮어쓰기 아님).
// key = 어느 화면의 메모인지(공정 메모 / 작업지시서 지시사항이 안 섞이게 구분하는 이름표)
// 그 글자로 시작하는 화면 메모 전부(배치별 특이사항 'fp_batch_note_' — 공정 데이터 '특이사항' 탭). { keys: { 화면키: [최근 5건] } }
export async function getMemoPrefix(prefix) {
  const r = await fetch('/api/memo?prefix=' + encodeURIComponent(prefix))
  if (!r.ok) throw new Error('memo')
  return r.json()
}
export async function getMemo(key) {
  const r = await fetch('/api/memo?key=' + encodeURIComponent(key))
  return r.json()
}
// 메모 한 건 저장 — 돌려받는 rows = 그 화면의 전체 이력(최신이 앞)
export async function addMemo(key, text, date) {
  const r = await fetch('/api/memo', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key, text, date }) })
  return r.json()
}

// ── 계획 커스터마이징 ── 사람이 직접 꽂은 배치 목록(합성 착수시각 + 배치번호).
// 계획을 다시 짜도 이 자리는 고정이고, 자동 배치가 그 옆으로 비켜난다.
export async function getManual() {
  const r = await fetch('/api/manual')
  return r.json()
}
// rows = [{t: 착수시각(h), name: '26#71'}, ...] 전체를 그대로 저장(추가·삭제 결과)
export async function saveManual(rows) {
  const r = await fetch('/api/manual', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rows }) })
  return r.json()
}

// '저장' — 확정 계획을 서버 파일로(새로고침·서버 재기동에도 유지). Event 목록도 계획과 함께 저장된다.
export async function savePlan(payload) {
  const r = await fetch('/api/plan_save', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload) })
  if (!r.ok) throw new Error('plan_save')
  return r.json()
}


/* 마스킹 — 공정·설비·원재료 이름을 사외용 일반 명칭으로 바꿔 보여줄지. 서버가 상태와 용어표를 갖는다. */
// 세부 공정 그래프의 **실측 곡선 한 개** — 팝업을 열 때만 부른다.
//   초기 로딩(/api/history)에 싣지 않는 이유: 곡선 하나가 1.3KB 인데 배치마다·설비마다 있어
//   몇백 KB가 되고, 실데이터 모드는 그 응답을 5분마다 다시 받는다. 정작 쓰는 때는 팝업뿐이다.
export async function getTrend(batch, lane, stream, t0, step = '') {   // step = 설비를 모를 때 공정 이름(서버가 그 공정의 설비 한 회차 구간만 준다)
  const p = new URLSearchParams({ batch: batch || '', lane: lane || '', stream: stream || '', t0: String(t0), step: step || '' })
  const r = await fetch('/api/trend?' + p)
  if (!r.ok) throw new Error('trend')
  return r.json()
}
// 저장소에 든 설정 표(현장 이름표·태그 표) — 화면에서 고치는 값. 파일이 아니라 저장소가 단일 출처다.
export async function getSettings() {
  const r = await fetch('/api/settings'); if (!r.ok) throw new Error('settings'); return r.json()
}
export async function saveSettings(name, rows) {
  const r = await fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, rows }) })
  if (!r.ok) throw new Error('settings'); return r.json()
}
export async function saveProdDaily(rows, carry) {
  const r = await fetch('/api/prod_daily', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rows, carry }) })
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'prod_daily'); return r.json()
}
export async function saveBatchProd(rows) {
  const r = await fetch('/api/batch_prod', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rows }) })
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'batch_prod'); return r.json()
}
// 구간별 조건(세부 공정 그래프의 칸마다 설계 시간·관리범위·종료 조건) — {over:{"공정|구간":{...}}} 또는 {reset:true}
export async function saveGraphLimits(body) {
  const r = await fetch('/api/graph_limits', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'graph_limits'); return r.json()
}
export async function saveStepSpec(body) {
  const r = await fetch('/api/step_spec', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'step_spec'); return r.json()
}
// 실적이 마지막으로 바뀐 시각만 묻는다 — 답이 작아 자주 물어도 된다.
export async function getStamp() { const r = await fetch('/api/stamp'); if (!r.ok) throw new Error('stamp'); return r.json() }
export async function getMask() { const r = await fetch(apiUrl('/api/mask')); if (!r.ok) throw new Error('mask'); return r.json() }
export async function setMask(on) {
  const r = await fetch(apiUrl('/api/mask'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on }) })
  if (!r.ok) throw new Error('mask'); return r.json()
}

/* 배치 정리 — 기록이 잘못 남은 배치를 계산에서 빼고, 되돌린다.
   빼는 판단은 서버가 하지 않는다(무엇이 잘못인지는 현장이 안다) — 화면이 고른 목록을 통째로 넘긴다. */
export async function getBatchList() { const r = await fetch('/api/batches'); if (!r.ok) throw new Error('batches'); return r.json() }
export async function setExcluded(batches, steps) {
  const r = await fetch('/api/exclude', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ batches, steps: steps || [] }) })
  if (!r.ok) throw new Error('exclude'); return r.json()
}
/* 배치번호 정정 — to 를 비우면 정정을 취소하고 원래 번호로 돌아간다. */
// 배치 기록(초류 리턴·추가 CAN·충진)의 배치 번호 고치기 — key = 설비|구분|처음 적힌 때 · batch_no 가 비면 고친 것을 푼다
export async function fixEntry(key, batch_no) {
  const r = await fetch('/api/entry_fix', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, batch_no }) })
  if (!r.ok) throw new Error('entry_fix'); return r.json()
}
export async function renameBatch(from, to) {
  const r = await fetch('/api/rename', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from, to }) })
  if (!r.ok) throw new Error('rename'); return r.json()
}

/* 드레인 표시 — 중간에 빼낸 공정을 손으로 찍는다(목록 통째로 교체).
   기준시간을 넘긴 대기는 찍지 않아도 자동으로 빠지므로, 여기 찍는 것은 그보다 짧은데도
   실제로는 물질이 빠진 자리다. 돌려주는 값은 /api/exclude 와 같은 배치 요약이다. */
export async function setDrained(keys, why = null) {   // why = {열쇠: '블렌딩'|'드레인'} — 계획 막대 편집이 '왜 거기서 끝냈나'를 함께 적는다
  const r = await fetch('/api/drain', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(why ? { keys, why } : { keys }) })
  if (!r.ok) throw new Error('drain'); return r.json()
}

/* 판단 필요 — 겹치는 두 기록 · 같은 번호가 두 번 선 자리에서 어느 쪽이 진짜인지 고른다.
   pick = 'a'·'b'(그쪽만 — 다른 쪽 막대를 뺀다) · 'both'(둘 다 진짜) · 'reset'(결정 풀기). 돌려주는 값은 /api/batches 와 같다. */
export async function pickDoubt(key, pick) {
  const r = await fetch('/api/doubt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, pick }) })
  if (!r.ok) throw new Error('doubt'); return r.json()
}

/* 자동으로 뺀 것을 되살린다 — 목록 통째로 교체.
   자동 규칙(번호 없음·긴 막대)은 뭉툭해서 필요한 것까지 뺄 수 있다. 규칙을 느슨하게 만드는 대신
   예외를 사람이 지목하게 하는 길이다. */
export async function setKept(batches, steps) {
  const r = await fetch('/api/keep', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ batches, steps: steps || [] }) })
  if (!r.ok) throw new Error('keep'); return r.json()
}

/* 자동 제외 기준(시간)을 바꾼다 — '너무 길다'의 기준은 현장마다 다르다. */
export async function setAutoRule(long_h, drain_h, extra) {
  const r = await fetch('/api/autorule', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ long_h, drain_h, ...(extra || {}) }) })
  if (!r.ok) throw new Error('autorule'); return r.json()
}
// 지금 상태로 굳히기 — 자동으로 뺀 것·드레인으로 본 것을 손으로 찍은 것으로 옮기고 자동 규칙을 끈다
export async function freezeAutoRule() {
  const r = await fetch('/api/autorule', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ freeze: true }) })
  if (!r.ok) throw new Error('autorule'); return r.json()
}

// 경보 해제 — 사람이 보고 '확인'한 경보 열쇠(SPC 이탈 'spc|시료번호|항목'). 서버 저장소에 남아 어느 PC 에서도 다시 뜨지 않는다
export const getAlarmAck = () => fetch('/api/alarm_ack').then(r => r.json())
export const ackAlarms = (add, remove) => fetch('/api/alarm_ack', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ add: add || [], remove: remove || [] }) }).then(r => r.json())
