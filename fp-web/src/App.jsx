/*
 * App.jsx — 이 대시보드 전체 화면(React)을 그리는 파일. 코드를 처음 보는 분을 위한 "읽는 법".
 *
 * ■ React 컴포넌트란?
 *   화면의 한 조각(카드 하나, 탭 하나, 팝업 하나)을 만들어내는 "함수"다. 이 파일 안의
 *   `function 이름(...) { ... return (<div>...</div>) }` 형태가 전부 컴포넌트 — 함수가 실행되면
 *   그 결과(return 안의 HTML 비슷한 코드 = JSX)가 실제 화면에 그려진다.
 *
 * ■ useState = "값이 바뀌면 화면이 자동으로 다시 그려지는 기억통"
 *   `const [값, 값바꾸기] = useState(초깃값)` 형태. "값바꾸기(새값)"을 호출하는 순간 그 값을 기억하고,
 *   그 값을 쓰는 화면 부분이 자동으로 다시 그려진다. 예: 어느 탭이 선택됐는지, 모달이 열려있는지 등.
 *
 * ■ useEffect = "화면이 뜨거나 특정 값이 바뀔 때 자동으로 실행되는 일"
 *   `useEffect(() => { 할일 }, [감시할값들])` 형태. 감시할값들이 바뀔 때마다(빈 배열 []이면 "처음 한 번만")
 *   할일을 실행한다. 주로 api.js로 서버에서 데이터를 받아와 useState에 담는 데 쓰인다.
 *
 * ■ props = "부모 컴포넌트가 자식 컴포넌트에게 건네주는 값"
 *   `<자식컴포넌트 H={H} onClose={...} />` 처럼 화살괄호 안에 적은 것들이 props — 함수의 인자와 같다.
 *
 * ■ 이 앱의 전체 구조
 *   왼쪽 사이드바(로고+탭 메뉴) + 오른쪽 본문(헤더+선택된 탭 화면) 의 "셸(shell)" 구조.
 *   6탭 = 생산관리 · 생산계획 · 원재료 · 캐니스터 · 품질 데이터 · 데이터 분석.
 *   그 위에 여러 팝업(모달) — 배치 리포트, 설비 세부그래프, 설정, 작업지시서 등 — 이 조건부로 뜬다.
 *
 * ■ 데이터 흐름 (한눈에)
 *   1) 앱이 뜨면 api.js 함수들로 파이썬 서버(app_server.py)에서 데이터를 받아온다.
 *   2) 받은 데이터를 useState(H, S, simPreview 등)에 저장한다.
 *   3) 각 탭 컴포넌트(ProdTab, SimTab, WhTab, DataTab …)가 그 상태값을 읽어 화면(카드·표·버튼)을 그린다.
 *   4) 그래프·간트차트처럼 복잡한 그림은 viz.js의 함수가 SVG(그림을 그리는 문자열)를 만들어주고,
 *      그 결과를 `<Html html={...} />` 로 화면에 끼워넣는다.
 *
 * ※ 이 파일은 매우 크다(3천 줄+). 아래 곳곳의 `// ════════ [n] 구역명 ════════` 헤더로 큰 덩어리를
 *   나눠뒀으니, 전체를 다 읽기보다 필요한 구역을 찾아 읽는 걸 권한다.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, memo, Fragment as Frag } from 'react'
import { createPortal } from 'react-dom'
import { getMask, setMask, getManual, saveManual, savePlan, getMemo, getMemoPrefix, addMemo, getAlarmAck, ackAlarms, getHistory, setCfg, getPlanGlobal, getSnapshot, getWipHist, getEquip, getShip, shipPreview, shipUpload, shipCfg, getTrace, pqcPreview, pqcUpload, getQcCfg, qcCfg, getTagCatalog, getTagSeries, getMonthCompare, regen, setSales, whTxn, whLimit, getCanister, getPqc, getIqc, getBom, addBomItem, delBomRow, saveStepSpec, saveGraphLimits, renameBomRow, getAnalysisBatches, getRelation, getFail, getMaker, getPurif, getChange, getMulti, getHilo, getStats, saveAnalysisReport, getAnalysisReports, getBatchList, setExcluded, renameBatch, fixEntry, setDrained, setKept, setAutoRule, freezeAutoRule, pickDoubt, getTrend, getSettings, saveSettings, saveProdDaily, saveBatchProd, getStamp } from './api'
import * as V from './viz'
import { Card, CardHeader, CardBody, StatusDot, Button } from '@/components/ui'
import { cn } from '@/lib/utils'
import { BrandMark, Deep, IsoCanTwo, IsoCanOpen, IsoCanScale } from '@/components/iso'
import { LayoutDashboard, Activity, Boxes, AlertTriangle, Clock, Settings as SettingsIcon, FileText, RefreshCw, Users, LineChart as LineChartIcon, CalendarRange, Truck, Upload,
  Lock, LockOpen, Sun, Moon, Cloud, CloudSun, CloudRain, Snowflake, Droplets, Bell, CalendarDays, MapPin, NotebookPen, Search, Wrench,
  Microscope, ClipboardList, ArrowLeftRight, Factory, FlaskConical, Save, Link2, History, ClipboardCheck, Check, Printer, ListOrdered } from 'lucide-react'

// ════════ [1] 공용 상수 — 재고 신호등 색상 등 전 탭에서 쓰는 값 ════════
// V = viz.js — 그래프·간트차트 그림(SVG)을 만들어주는 모듈. V.C = 그 모듈이 정해둔 색 팔레트.
// DOTC = 재고 신호등 색표. green=양호(초록) / amber=주의(노랑) / red=부족(빨강)
const DOTC = { green: V.C.good, amber: V.C.warn, red: V.C.bad }   // 신호등 — 색은 viz.js의 C에서

// ════════ [2] 근무 인원(스태프) 데이터 + 우측 사이드바·캘린더 팝업 — 4조2교대 예시 인원표 ════════
// ── 교대조(4조 2교대) ── 근무표의 단일 출처는 서버(shift.py)다.
//   인원은 다루지 않는다 — 대시보드가 답해야 하는 것은 '언제 어느 조가 무슨 시간대를 맡는가'뿐이다.
const SH_TONE = { 주간: 'var(--warn)', 야간: 'var(--blue)', 휴무: 'var(--muted-foreground)' }
const SH_BG = { 주간: 'var(--warn-bg)', 야간: 'var(--blue-bg)', 휴무: 'var(--muted)' }
// 교대 아이콘 — 주간 해 · 야간 달 · 휴무 줄표(k = '주간'·'야간'·'휴무')
const ShIcon = ({ k }) => k === '주간' ? <Sun className="inline size-3 align-[-0.1em]" aria-hidden="true" /> : k === '야간' ? <Moon className="inline size-3 align-[-0.1em]" aria-hidden="true" /> : '–'
// 신호등 점 — 색 이모지 대신(c = 'green'·'amber'·'red')
const SigDot = ({ c }) => <i aria-hidden="true" style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', marginRight: 5, verticalAlign: 0,
  background: c === 'green' ? 'var(--good)' : c === 'amber' ? 'var(--warn)' : 'var(--bad)' }} />
// 근무시간 문자열 → '주간'·'야간'·'휴무'. 시각을 여기 박지 않는다 — 근무표가 바꾸면 따라와야 한다
const shKind = (sp, v) => (v === sp.day ? '주간' : v === sp.night ? '야간' : '휴무')

/* 우측 세로 탭의 "📅 캘린더로 한눈에 보기"로 뜨는 팝업.
 * 달력 칸마다 그날 주간조·야간조를 적고, 날짜를 누르면 네 조의 근무시간을 함께 보여준다.
 * ※ props: H = 서버 데이터 전체, onClose = 팝업을 닫을 때 부를 함수. */
function ShiftCalendarModal({ H, onClose }) {
  const now = new Date()
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() })   // 보고 있는 연·월(m은 0=1월)
  const [sel, setSel] = useState(now.getDate())   // 달력에서 지금 선택된 날짜(기본=오늘)
  const { y, m } = ym
  const sp = V.shiftSpec(H)   // 근무표 규칙(기준일·블록 길이·조 배치·근무시간)
  const first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate()   // 1일의 요일 + 그 달 날수
  const WD = ['일', '월', '화', '수', '목', '금', '토']
  const teamsOf = day => V.shiftTeams(H, new Date(y, m, day).getTime())   // 그날 조별 근무시간
  const patOf = day => V.shiftPat(H, new Date(y, m, day).getTime())       // 그날 [주간조, 야간조]
  const isToday = day => y === now.getFullYear() && m === now.getMonth() && day === now.getDate()
  // 달을 옮기면 선택한 날짜가 그 달에 없을 수 있다(31일 → 30일뿐인 달)
  const go = d => { const t = new Date(y, m + d, 1); setYm({ y: t.getFullYear(), m: t.getMonth() })
    setSel(x => Math.min(x, new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate())) }
  const cells = []
  for (let i = 0; i < first; i++) cells.push(null)   // 1일이 수요일이면 앞에 빈칸 3개를 넣어 요일을 맞춘다
  for (let dn = 1; dn <= days; dn++) cells.push(dn)
  const selT = teamsOf(sel)
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-auto bg-slate-950/50 p-6 backdrop-blur-sm" onClick={onClose}>
      <div className="mt-8 w-full max-w-2xl rounded-2xl border border-border bg-card shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <h3 className="flex items-center gap-2 text-base font-bold text-foreground"><Users className="size-4 text-primary" /> 교대조 근무표 — {y}년 {m + 1}월</h3>
          <div className="flex items-center gap-1">
            <button onClick={() => go(-1)} className="rounded-lg px-2 py-1 text-[12px] font-bold text-muted-foreground hover:bg-muted" aria-label="이전 달">◀</button>
            <button onClick={() => { setYm({ y: now.getFullYear(), m: now.getMonth() }); setSel(now.getDate()) }} className="rounded-lg px-2 py-1 text-[11px] font-bold text-muted-foreground hover:bg-muted">오늘</button>
            <button onClick={() => go(1)} className="rounded-lg px-2 py-1 text-[12px] font-bold text-muted-foreground hover:bg-muted" aria-label="다음 달">▶</button>
            <button onClick={onClose} className="ml-1 rounded-full p-1.5 text-muted-foreground hover:bg-muted">✕</button>
          </div>
        </div>
        <div className="space-y-4 p-6">
          <div className="grid grid-cols-7 gap-1">
            {WD.map((w, i) => <div key={w} className={cn('pb-1 text-center text-[11px] font-bold', i === 0 ? 'text-rose-500' : i === 6 ? 'text-primary-600' : 'text-muted-foreground')}>{w}</div>)}
            {cells.map((dn, i) => {
              if (!dn) return <div key={i} />   // 앞쪽 요일 맞추기용 빈칸
              const p = patOf(dn), isSel = dn === sel, tod = isToday(dn)
              return (
                <button key={i} onClick={() => setSel(dn)} className={cn('flex h-[58px] flex-col rounded-lg border p-1 text-left transition', isSel ? 'border-primary-500 bg-primary-50' : 'border-border hover:bg-muted')}>
                  <span className={cn('text-[11px] font-bold', tod ? 'text-primary-600' : 'text-muted-foreground')}>{dn}{tod ? '·오늘' : ''}</span>
                  <div className="mt-auto space-y-0.5">
                    <div className="truncate rounded px-1 text-[9.5px] font-bold" style={{ background: SH_BG['주간'], color: SH_TONE['주간'] }}><Sun className="inline size-3 shrink-0 align-[-0.1em]" aria-hidden="true" /> {p[0]}</div>
                    <div className="truncate rounded px-1 text-[9.5px] font-bold" style={{ background: SH_BG['야간'], color: SH_TONE['야간'] }}><Moon className="inline size-3 shrink-0 align-[-0.1em]" aria-hidden="true" /> {p[1]}</div>
                  </div>
                </button>
              )
            })}
          </div>
          <div className="tile rounded-xl border border-border bg-muted/40 p-3">
            <div className="mb-2 text-[12.5px] font-bold text-foreground">{m + 1}월 {sel}일 조별 근무시간</div>
            {/* 네 조를 모두 적는다 — 쉬는 조까지 보여야 '오늘 누가 비었나'가 한눈에 들어온다 */}
            <div className="grid grid-cols-4 gap-2">
              {Object.keys(selT).map(t => {
                const k = shKind(sp, selT[t])
                return (
                  <div key={t} className="rounded-lg border border-border bg-card p-2">
                    <div className="text-[12px] font-bold text-foreground">{t}</div>
                    <div className="mt-0.5 text-[10.5px] font-bold" style={{ color: SH_TONE[k] }}><ShIcon k={k} /> {k}</div>
                    <div className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">{k === '휴무' ? '—' : selT[t]}</div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

/* 화면 오른쪽 가장자리에 붙어있는 얇은 세로 탭("교대조") — 마우스를 올리면 펼쳐지며
 * 오늘의 주간조·야간조와 쉬는 조, 이어지는 7일의 조 편성을 보여준다. */
function ShiftSidebar({ H }) {
  const [calOpen, setCalOpen] = useState(false)
  // 펼치기는 **교대조 탭(세로 손잡이)에 마우스를 댈 때만** — 전에는 펼친 판 높이(560px)만큼의 오른쪽 가장자리 전체가 닿는 자리라, 본문 스크롤바로
  //   가다 보면 판이 튀어나왔다(현장 2026-10-23). 판 위에 있는 동안은 열어 두고, 손잡이·판 밖으로 나가면 닫는다. 눌러도 열고 닫힌다
  const [open, setOpen] = useState(false)
  const sp = V.shiftSpec(H)
  const now = new Date(), t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()   // 오늘 0시
  const today = V.shiftTeams(H, t0), pat = V.shiftPat(H, t0)
  const WD = ['일', '월', '화', '수', '목', '금', '토']
  // 오늘부터 7일치 — 다음 근무가 언제인지 보려면 하루치만으로는 모자란다
  const ahead = Array.from({ length: 7 }, (_, i) => { const ms = t0 + i * 86400000
    return { ms, d: new Date(ms), pat: V.shiftPat(H, ms) } })
  const offs = Object.keys(today).filter(t => shKind(sp, today[t]) === '휴무')
  return (
    <div className="fixed right-0 top-28 z-50 flex items-start" onMouseLeave={() => setOpen(false)}>
      <div className="flex h-28 w-7 cursor-pointer items-center justify-center gap-1 rounded-l-lg bg-[var(--color-shell)] text-[11px] font-semibold text-white [writing-mode:vertical-rl]" style={{ boxShadow: '-2px 2px 0 var(--shadow-ink)' }}
        onMouseEnter={() => setOpen(true)} onClick={() => setOpen(o => !o)}>
        <Users className="size-3.5 rotate-90" /> 교대조
      </div>
      <div className={cn('overflow-hidden transition-all duration-300 ease-out', open ? 'w-[252px]' : 'h-0 w-0')}>
        <div className="h-[min(560px,72vh)] w-[252px] overflow-auto rounded-bl-lg border-2 border-[var(--line)] bg-card p-3" style={{ boxShadow: '-2px 2px 0 var(--shadow-ink)' }}>
          <div className="mb-2 flex items-center gap-2 border-b border-border pb-2">
            <Users className="size-4 text-primary" /><span className="text-[13px] font-bold">교대조</span>
            <span className="ml-auto text-[11px] text-muted-foreground">{sp.name || '4조 2교대'}</span>
          </div>
          {/* 오늘 — 주간·야간을 크게, 쉬는 조는 그 아래 한 줄 */}
          <div className="space-y-1.5">
            {['주간', '야간'].map(k => (
              <div key={k} className="flex items-center gap-2 rounded-lg px-2 py-1.5" style={{ background: SH_BG[k] }}>
                <span className="text-[13px]" style={{ color: SH_TONE[k] }}><ShIcon k={k} /></span>
                <span className="text-[13px] font-bold" style={{ color: SH_TONE[k] }}>{k === '주간' ? pat[0] : pat[1]}</span>
                <span className="ml-auto text-[11.5px] font-semibold tabular-nums text-muted-foreground">{k === '주간' ? sp.day : sp.night}</span>
              </div>
            ))}
            <div className="flex items-center gap-2 px-2 text-[11px] text-muted-foreground">
              <span>휴무</span><span className="font-semibold">{offs.join(' · ') || '없음'}</span>
            </div>
          </div>
          <div className="my-2.5 border-t border-dashed border-border" />
          <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">앞으로 7일</div>
          <div className="space-y-0.5">
            {ahead.map((a, i) => (
              <div key={i} className={cn('flex items-center gap-1.5 rounded px-1.5 py-1 text-[11.5px]', i === 0 && 'bg-muted')}>
                <span className="w-[54px] shrink-0 tabular-nums text-muted-foreground">{a.d.getMonth() + 1}/{a.d.getDate()}({WD[a.d.getDay()]})</span>
                <span className="inline-flex items-center gap-0.5 font-bold" style={{ color: SH_TONE['주간'] }}><Sun className="inline size-3 shrink-0 align-[-0.1em]" aria-hidden="true" />{a.pat[0]}</span>
                <span className="ml-auto inline-flex items-center gap-0.5 font-bold" style={{ color: SH_TONE['야간'] }}><Moon className="inline size-3 shrink-0 align-[-0.1em]" aria-hidden="true" />{a.pat[1]}</span>
              </div>
            ))}
          </div>
          <button onClick={() => setCalOpen(true)} className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-primary-600 py-2 text-[12px] font-bold text-white hover:bg-primary-700"><CalendarDays className="inline size-3.5 shrink-0 align-[-0.15em]" aria-hidden="true" />캘린더로 한눈에 보기</button>
        </div>
      </div>
      {calOpen && <ShiftCalendarModal H={H} onClose={() => setCalOpen(false)} />}
    </div>
  )
}

// ════════ [3] 캐니스터 관리 — '캐니스터' 탭 전체(예시) ════════
// 캐니스터 구분별 색 — 저채도 파스텔 톤(눈피로 완화)
// 구분별 색 — 생산 스케줄 간트의 배치 팔레트와 같은 계열(칩은 이 색을 글자색으로 받아 연한 배경을 만든다)
const CAN_CAT_COLORS = { 'UK1': '#4aa3df', 'UK2': '#5b9bd5', 'UK초류': '#c178d6', 'UK본류': '#b06fc9', 'UK후류': '#ec7a9b', 'PRE초류': '#46c5b6', '초류': '#42b9a8', '본류': '#52c46a', '후류': '#f0913e', 'UK미반응': '#e6c84f', '사용금지': '#94a3b8', '기타': '#a9b0b9' }
const canColor = n => CAN_CAT_COLORS[n] || '#94a3b8'   // 캐니스터 구분 이름 → 색. 표에 없는 구분이면 회색
const CAN_FILTERS = ['전체', 'UK1', 'UK2', 'UK초류', 'UK본류', 'UK후류', 'PRE초류', '초류', '본류', '후류', '기타']   // 목록 위 필터 버튼 순서
const CAN_CLEAN_STYLE = { '미세정': 'bg-rose-50 text-rose-700 border-rose-200', '세정중': 'bg-amber-50 text-amber-700 border-amber-200', '세정완료': 'bg-emerald-50 text-emerald-700 border-emerald-200', '공장이동': 'bg-indigo-50 text-indigo-700 border-indigo-200' }   // 세정 상태별 칩 색
const fmtW = v => (isNaN(+v) ? '0.0' : (+v).toFixed(1))   // 무게를 소수 첫째자리까지. 숫자가 아니면 0.0
// 캐니스터 한 개씩의 '지금 상태'를 계산한다.
//  - 현재무게 = 그동안 채운 양 합계(fill) − 빼낸 양 합계(drain)
//  - 마지막 사용일·세부사항 = 가장 최근 이력에서 가져옴
// cans = 캐니스터 원장(보유 목록), hist = 충전·배출 사용 이력
function computeCanisters(cans, hist) {
  const m = {}   // m = 캔 번호별 누적 집계함(채운 양·뺀 양·마지막 이력)
  cans.forEach(c => { m[c.cylNo] = { fill: 0, drain: 0, last: null } })   // c = 캐니스터 1개. 먼저 모든 캔을 0으로 초기화
  const idx = hist.map((h, i) => ({ ...h, _i: i }))   // h = 이력 1건. 원래 순서(i)를 _i로 붙여 둔다(날짜가 같을 때 순서 유지용)
  // 날짜순으로 정렬 — 날짜가 없는 건 맨 앞으로, 날짜가 같으면 원래 순서대로
  idx.sort((a, b) => (!a.date && !b.date) ? a._i - b._i : !a.date ? -1 : !b.date ? 1 : a.date !== b.date ? a.date.localeCompare(b.date) : a._i - b._i)
  // 오래된 이력부터 훑으며 채운 양·뺀 양을 더하고, 마지막으로 본 이력을 기록
  idx.forEach(h => { const it = (m[h.cylNo] = m[h.cylNo] || { fill: 0, drain: 0, last: null }); it.fill += +h.fill || 0; it.drain += +h.drain || 0; it.last = h })
  // 캐니스터 목록에 계산 결과를 붙여서 돌려준다
  return cans.map(c => {   // c = 캐니스터 1개
    const k = m[c.cylNo] || {}   // 이 캔의 누적 집계
    const lr = k.last   // lr = 이 캔의 가장 최근 이력 1건
    return { ...c, category: (lr && lr.category) || c.type || '기타', currentWeight: Math.max(0, (k.fill || 0) - (k.drain || 0)),
      lastUsedDate: (lr && lr.date) || '-', latestDetail: (lr && lr.detail) || c.detail || '-',
      cleanStatus: c.cleanStatus || (c.cleaned ? '세정완료' : '미세정') }
  })
}
// 캐니스터 탭 맨 위의 요약 카드 1장(제목·숫자·단위·아이콘)
function CanSummaryCard({ label, value, unit, icon, color }) {   // props: 제목·값·단위·아이콘·색이름
  const map = { primary: ['bg-primary-50', 'text-primary-600', 'text-slate-900'], amber: ['bg-amber-50', 'text-amber-600', 'text-amber-600'], indigo: ['bg-indigo-50', 'text-indigo-600', 'text-slate-900'] }
  const [bg, ic, val] = map[color] || map.primary   // 색 이름으로 [배경색, 아이콘색, 숫자색]을 꺼낸다. 모르는 이름이면 기본(파랑)
  return (
    <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <div><p className="text-[11.5px] font-semibold text-muted-foreground">{label}</p><h3 className={cn('font-display mt-0.5 text-[22px]', val)}>{value} <span className="text-sm font-normal text-slate-500">{unit}</span></h3></div>
      <div className={cn('rounded-xl p-2', bg, ic)}>{icon}</div>
    </div>
  )
}
// 이력 모달(사용이력 + 세정이력) — 캔 번호를 클릭하면 뜨는 팝업
// props: cyl = 클릭한 캔 번호, hist = 전체 사용이력, clean = 전체 세정이력, onClose = 닫기 함수
function CanHistoryModal({ cyl, hist, clean, onClose }) {
  const hs = hist.filter(h => h.cylNo === cyl).slice().sort((a, b) => ('' + a.date).localeCompare('' + b.date))   // 전체 사용이력에서 이 캔 것만 골라 날짜순 정렬
  const cs = clean.filter(c => c.cylNo === cyl).slice().sort((a, b) => ('' + a.cleanedDate).localeCompare('' + b.cleanedDate))   // 세정이력도 이 캔 것만 골라 날짜순 정렬
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-auto bg-slate-950/50 p-6 backdrop-blur-sm" onClick={onClose}>
      <div className="mt-8 w-full max-w-3xl rounded-2xl border border-slate-200 bg-white shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-800"><span className="font-mono text-primary-600">{cyl}</span> 이력</h3>
          <button onClick={onClose} className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100">✕</button>
        </div>
        <div className="max-h-[70vh] space-y-5 overflow-auto p-6">
          <div>
            <div className="mb-2 text-[12px] font-bold text-slate-500">사용 이력 ({hs.length})</div>
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <table className="w-full text-left text-[12.5px]">
                <thead><tr className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500"><th className="px-3 py-2">일시</th><th className="px-3 py-2">BATCH NO</th><th className="px-3 py-2">정제</th><th className="px-3 py-2">세부</th><th className="px-3 py-2 text-right">충전</th><th className="px-3 py-2 text-right">배출</th><th className="px-3 py-2">작업자</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {/* 이 캔의 사용이력을 한 줄씩. 충전은 초록 +, 배출은 빨강 −. 이력이 없으면 안내문 한 줄 */}
                  {hs.length ? hs.map((h, i) => (   // h = 사용이력 1건
                    <tr key={i} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-mono text-xs text-slate-500">{h.date || '-'}</td>
                      <td className="px-3 py-2 font-mono text-xs">{h.batchType || '-'}</td>
                      <td className="px-3 py-2 text-xs text-slate-600">{h.refineType || '-'}</td>
                      <td className="px-3 py-2 text-xs text-slate-600">{h.detail || '-'}</td>
                      <td className="px-3 py-2 text-right font-mono text-xs text-emerald-600">{(+h.fill || 0) ? '+' + fmtW(h.fill) : '-'}</td>
                      <td className="px-3 py-2 text-right font-mono text-xs text-rose-600">{(+h.drain || 0) ? '-' + fmtW(h.drain) : '-'}</td>
                      <td className="px-3 py-2 text-xs text-slate-500">{h.worker || '-'}</td>
                    </tr>
                  )) : <tr><td colSpan="7" className="py-5 text-center text-slate-400">사용 이력 없음</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
          <div>
            <div className="mb-2 text-[12px] font-bold text-slate-500">세정 이력 ({cs.length})</div>
            <div className="space-y-1.5">
              {/* 이 캔의 세정·공장이동 이력을 한 줄씩. 없으면 안내문 */}
              {cs.length ? cs.map((c, i) => (   // c = 세정이력 1건
                <div key={i} className="flex items-center gap-3 rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2 text-[12.5px]">
                  {/* 공장이동이면 공장이동 색, 그 외에는 세정완료 색으로 칩을 그린다 */}
                  <span className={cn('rounded-full border px-2 py-0.5 text-[11px] font-bold', CAN_CLEAN_STYLE[c.kind === '공장이동' ? '공장이동' : '세정완료'])}>{c.kind || '세정'}</span>
                  <span className="font-mono text-xs text-slate-500">{c.cleanedDate}</span>
                  <span className="flex-1 text-slate-600">{c.memo}</span>
                  <span className="text-xs text-slate-400">{c.worker}</span>
                </div>
              )) : <div className="py-3 text-center text-[12.5px] text-slate-400">세정 이력 없음</div>}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
const CAN_SUBS = [['list', 'Canister List'], ['summary', 'Canister Summary'], ['empty', 'Empty Can 관리']]
/* 사이드바 '캐니스터' 탭을 클릭하면 뜨는 화면 전체. 서버(getCanister)에서 캐니스터(실린더) 원장·사용/세정
 * 이력을 받아와 3개 서브탭(List/Summary/Empty Can)으로 보여준다. 캔 번호를 클릭하면 CanHistoryModal이 열린다. */
function CanisterTab({ hide }) {   // hide = 사내 실적이라 예시를 감춘 자리
  // useState = 화면이 기억하는 값. 이 값이 바뀌면 화면이 자동으로 다시 그려진다.
  const [data, setData] = useState(null)          // 서버에서 받아온 캐니스터 데이터(아직 안 왔으면 null)
  const [err, setErr] = useState('')              // 불러오기 실패 시 오류 메시지
  const [sub, setSub] = useState('list')          // 지금 보고 있는 서브탭(list / summary / empty)
  const [filter, setFilter] = useState('전체')     // 구분 필터 버튼(전체·UK1·본류 등)
  const [kw, setKw] = useState('')                // 검색창에 입력한 글자
  const [sortF, setSortF] = useState('cylNo')     // 어느 컬럼으로 정렬할지
  const [sortD, setSortD] = useState('asc')       // 정렬 방향(asc=오름차순 / desc=내림차순)
  const [modalCyl, setModalCyl] = useState(null)  // 이력 팝업을 띄울 캔 번호(null이면 팝업 닫힘)
  // useEffect = 화면이 뜬 뒤 실행할 일. 뒤의 []는 "처음 한 번만" 이라는 뜻 → 서버에서 캐니스터 데이터를 받아온다
  useEffect(() => { getCanister().then(setData).catch(e => setErr(e.message || 'load')) }, [])

  // useMemo = 괄호 뒤 [] 안의 값이 바뀔 때만 다시 계산하고, 아니면 저번 결과를 재사용(불필요한 재계산 방지)
  const canisters = useMemo(() => data ? computeCanisters(data.cans, data.hist) : [], [data])   // 데이터가 왔으면 캔별 현재무게 등을 계산, 아직이면 빈 목록
  const active = useMemo(() => canisters.filter(c => c.currentWeight > 0), [canisters])   // 내용물이 남아있는 캔만(=사용 중)
  const empties = useMemo(() => canisters.filter(c => c.currentWeight === 0 && (c.cleanStatus === '미세정' || c.cleanStatus === '세정완료')), [canisters])   // 비어 있고 세정중·공장이동이 아닌 캔 = 재사용 가능한 공캔
  const totalW = canisters.reduce((a, c) => a + c.currentWeight, 0)   // 모든 캔의 현재무게를 하나씩 더해 총 보유 무게
  // 화면에 보여줄 필터 버튼 목록 — 실제로 존재하는 구분만 남긴다(빈 버튼 방지)
  const cats = useMemo(() => { const present = new Set(canisters.map(c => c.category)); return ['전체', ...CAN_FILTERS.slice(1).filter(c => present.has(c))] }, [canisters])
  const NUMF = ['currentWeight', 'comp_a', 'comp_b', 'comp_c']   // 이 컬럼들은 글자가 아니라 숫자로 정렬해야 하는 항목
  // 표에 실제로 그릴 줄 목록 = 사용 중인 캔 → 필터 → 검색 → 정렬 순으로 걸러낸다
  const rows = useMemo(() => {
    let r = active.slice()   // r = 표에 그릴 줄 목록(원본을 건드리지 않으려고 복사)
    if (filter !== '전체') r = r.filter(c => c.category === filter)   // 특정 구분을 골랐으면 그 구분만 남긴다
    if (kw.trim()) { const q = kw.toLowerCase(); r = r.filter(c => c.cylNo.toLowerCase().includes(q) || (c.latestDetail || '').toLowerCase().includes(q) || (c.category || '').toLowerCase().includes(q)) }   // 검색어가 있으면 캔번호·세부사항·구분 중 하나라도 포함된 줄만
    // 고른 컬럼 기준 정렬 — 숫자 컬럼은 숫자로, 나머지는 글자로 비교
    r.sort((a, b) => { let av = a[sortF], bv = b[sortF]; if (NUMF.includes(sortF)) { av = +av; bv = +bv } else { av = '' + (av == null ? '' : av); bv = '' + (bv == null ? '' : bv) } return av < bv ? (sortD === 'asc' ? -1 : 1) : av > bv ? (sortD === 'asc' ? 1 : -1) : 0 })
    return r
  }, [active, filter, kw, sortF, sortD])
  const pgList = usePaged(rows, { name: 'can', key: filter + '|' + kw + '|' + sortF + sortD })   // 한 화면 쪽 — 보유 캔 목록
  // 구분별 집계(Summary 서브탭) — 구분마다 캔 개수와 무게를 더한 뒤 무게 많은 순으로 정렬
  const byCat = useMemo(() => { const g = {}; active.forEach(c => { const k = c.category || '기타'; (g[k] = g[k] || { count: 0, weight: 0 }); g[k].count++; g[k].weight += c.currentWeight }); return Object.entries(g).sort((a, b) => b[1].weight - a[1].weight) }, [active])
  const cleanDist = useMemo(() => { const g = {}; canisters.forEach(c => { g[c.cleanStatus] = (g[c.cleanStatus] || 0) + 1 }); return g }, [canisters])   // 세정 상태별로 몇 개인지 세기
  const cleanHist = useMemo(() => (data?.clean || []).slice().sort((a, b) => ('' + b.cleanedDate).localeCompare('' + a.cleanedDate)), [data])   // 세정 이력을 최신순 정렬
  const pgHist = usePaged(cleanHist, { name: 'canHist', unit: ':scope > div' })   // 한 화면 쪽 — 세정·공장이동 이력(전에는 최근 20건만)
  // 표 머리글을 클릭했을 때 — 같은 컬럼이면 오름/내림 방향만 뒤집고, 다른 컬럼이면 그 컬럼으로 바꾸고 오름차순부터
  const sort = f => { if (sortF === f) setSortD(sortD === 'asc' ? 'desc' : 'asc'); else { setSortF(f); setSortD('asc') } }   // f = 컬럼 이름
  const mk = f => sortF === f ? (sortD === 'asc' ? ' ▲' : ' ▼') : ''   // 지금 정렬 중인 컬럼에만 ▲/▼ 화살표를 붙인다
  // 클릭하면 정렬되는 표 머리글 칸. f가 없으면 그냥 못 누르는 제목 칸
  const Th2 = ({ f, children, className }) => <th onClick={f ? () => sort(f) : undefined} className={cn('px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-500', f && 'cursor-pointer hover:bg-slate-100/80', className)}>{children}{f && mk(f)}</th>

  if (err) return <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">캐니스터 데이터 불러오기 실패: {err}</div>   // 불러오기에 실패했으면 오류 카드만 보여주고 끝
  if (!data) return <div className="flex items-center justify-center py-20 text-sm text-slate-400"><div className="mr-3 size-5 animate-spin rounded-full border-2 border-primary-200 border-t-primary-600" />CSV 데이터 불러오는 중...</div>   // 데이터가 아직 안 왔으면 로딩 표시만

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <CanSummaryCard label="보유 캐니스터" value={active.length} unit="개" icon={<IsoCanTwo className="size-6" />} color="primary" />
        <CanSummaryCard label="사용가능 공캔" value={empties.length} unit="개" icon={<IsoCanOpen className="size-6" />} color="amber" />
        <CanSummaryCard label="총 보유 무게" value={fmtW(totalW)} unit="kg" icon={<IsoCanScale className="size-6" />} color="indigo" />
      </div>

      {/* 내부 탭 — List / Summary / Empty Can */}
      <div className="subtabs mb-2.5 flex flex-wrap gap-1.5 w-fit">
        {/* 서브탭 버튼을 하나씩(k=내부 이름, lab=화면에 보일 글자). 지금 보고 있는 탭만 노란 알약으로 강조 */}
        {CAN_SUBS.map(([k, lab]) => <button key={k} onClick={() => setSub(k)} className={cn('subtab rounded-lg px-4 py-1.5 text-[13px] font-semibold transition-all', sub === k ? 'on' : 'text-slate-500 hover:text-slate-800')}>{lab}{k === 'empty' && empties.length > 0 && <span className="ml-1.5 rounded-full border border-[var(--line)] bg-amber-100 px-1.5 text-[11px] text-amber-700">{empties.length}</span>}</button>)}
      </div>

      {/* ── 서브탭 ①: Canister List — 보유 중인 캔 목록 ── */}
      {sub === 'list' && <>
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm md:flex-row md:items-center">
        <div className="subtabs subtabs-sub mb-0 flex flex-wrap gap-1.5">
          {/* 구분 필터 버튼들(f = 구분 이름). 지금 선택된 것만 흰 배경 */}
          {cats.map(f => <button key={f} onClick={() => setFilter(f)} className={cn('subtab rounded-lg px-3.5 py-1.5 text-xs font-bold transition', filter === f ? 'on' : 'text-slate-500 hover:text-slate-800')}>{f}</button>)}
        </div>
        <div className="flex items-center gap-2">
          <div className="relative md:w-72">
            <input value={kw} onChange={e => setKw(e.target.value)} placeholder="Can No·배치·세부사항 검색" className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-4 pr-4 text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-500" />
          </div>
          {!hide && <button className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-primary-600 px-3.5 py-2 text-sm font-bold text-white hover:bg-primary-700">+ 캔 추가</button>}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/50 px-4 py-2.5">
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-800"><span className="inline-block size-2 rounded-full bg-primary-600" />보유 중인 Canister 목록 ({rows.length}건)</h3>
          <span className="text-xs text-slate-400">공캔 {empties.length} · 전체 {canisters.length}</span>
        </div>
        <div className="overflow-x-auto" ref={pgList.ref}>
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-100/40">
                <Th2 f="category">구분</Th2>
                <Th2 f="cylNo">CAN NO</Th2>
                <Th2>세부사항</Th2>
                <Th2 f="currentWeight" className="text-right">현재무게</Th2>
                <Th2 f="lastUsedDate">마지막 사용일</Th2>
                {/* 성분 잔량 3칸은 한 묶음이라 같은 옅은 바탕으로 묶는다 — 칸마다 색을 달리하면
                    다크모드에서 분홍·노랑이 검붉음·검누름으로 변해 표에서 그 두 칸만 튄다 */}
                <Th2 f="comp_a" className="bg-slate-100/70 text-center">{V.mk('UK1')}</Th2>
                <Th2 f="comp_b" className="bg-slate-100/70 text-center">{V.mk('UK2')}</Th2>
                <Th2 f="comp_c" className="bg-slate-100/70 text-center">{V.mk('BUTOXY')}</Th2>
                <Th2 f="cleanStatus" className="text-center">세정상태</Th2>
                <Th2 className="text-center">이력</Th2>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {/* 걸러진 캔을 한 줄씩 그린다. 캔 번호·세부사항·이력 버튼을 누르면 이력 팝업이 열린다 */}
              {rows.length ? pgList.rows.map(c => (   // c = 캐니스터 1개
                <tr key={c.cylNo} className="transition-colors hover:bg-primary-50/30">
                  <td className="px-3 py-1.5"><span className="chip-tag inline-block rounded-full px-2.5 py-0.5 text-xs font-bold" style={{ '--chip': canColor(c.category) }}>{c.category}</span></td>
                  <td className="cursor-pointer px-3 py-1.5 font-mono font-bold text-slate-700" onClick={() => setModalCyl(c.cylNo)}>{c.cylNo}</td>
                  <td className="max-w-xs cursor-pointer px-3 py-1.5" onClick={() => setModalCyl(c.cylNo)}><div className="truncate text-xs text-slate-600" title={c.latestDetail}>{c.latestDetail || '-'}</div></td>
                  <td className="px-3 py-1.5 text-right font-mono font-bold text-primary-600">{fmtW(c.currentWeight)} kg</td>
                  <td className="px-3 py-1.5 font-mono text-xs text-slate-500">{c.lastUsedDate || '-'}</td>
                  <td className="px-3 py-1.5 text-center font-mono text-xs text-slate-700">{c.comp_a}</td>
                  <td className="px-3 py-1.5 text-center font-mono text-xs text-slate-700">{c.comp_b}</td>
                  <td className="px-3 py-1.5 text-center font-mono text-xs text-slate-700">{c.comp_c}</td>
                  <td className="px-3 py-1.5 text-center"><span className={cn('inline-block rounded-full border px-2 py-0.5 text-[11px] font-bold', CAN_CLEAN_STYLE[c.cleanStatus] || 'bg-slate-50 text-slate-500 border-slate-200')}>{c.cleanStatus}</span></td>
                  <td className="px-3 py-1.5 text-center"><button onClick={() => setModalCyl(c.cylNo)} className="rounded p-1.5 text-primary-600 hover:bg-primary-50" title="이력 보기"><FileText className="size-4" /></button></td>
                </tr>
              )) : <tr><td colSpan="10" className="py-8 text-center text-slate-400">보유 중인 캐니스터 없음</td></tr>}
            </tbody>
          </table>
        </div>
        {pgList.bar && <div className="px-4 pb-2.5">{pgList.bar}</div>}
      </div>
      </>}

      {/* ── 서브탭 ②: Canister Summary — 구분별 집계(파이+표) & 세정 상태 분포 ── */}
      {sub === 'summary' && <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 bg-slate-50/50 px-4 py-2.5"><h3 className="text-base font-bold text-slate-800">구분별 집계 <span className="text-xs font-normal text-slate-400">— 보유 캔 {active.length}개 · 총 {fmtW(totalW)}kg</span></h3></div>
          <div className="flex flex-col items-center gap-4 px-4 py-3 sm:flex-row sm:items-center">
            {/* 구분별 무게를 파이 그래프로. viz.js가 SVG 그림을 만들어주고 Html이 그걸 화면에 끼워넣는다 */}
            <Html html={V.pieChart(byCat.map(([cat, v]) => ({ label: cat, value: v.weight, color: canColor(cat) })), { size: 168, center: `${active.length}`, centerSub: '개 보유' })} />
            <div className="grid w-full flex-1 grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-1">
              {/* 파이 옆 범례 — 구분별 개수·무게·비중(cat=구분 이름, v=그 구분의 개수·무게) */}
              {byCat.map(([cat, v]) => (
                <div key={cat} className="flex items-center gap-2 text-[12.5px]">
                  <span className="size-2.5 shrink-0 rounded-sm" style={{ background: canColor(cat) }} />
                  <span className="font-semibold text-slate-700">{cat}</span>
                  <span className="ml-auto font-mono text-slate-500">{v.count}개 · {fmtW(v.weight)}kg</span>
                  <span className="w-9 text-right font-mono font-bold text-primary-600">{totalW ? Math.round(v.weight / totalW * 100) : 0}%</span>
                </div>
              ))}
            </div>
          </div>
          <table className="w-full text-left text-sm">
            <thead><tr className="bg-slate-100/40 text-[11px] font-bold uppercase tracking-wider text-slate-500"><th className="px-4 py-2">구분</th><th className="px-3 py-2.5 text-right">캔 수</th><th className="px-3 py-2.5 text-right">총 무게</th><th className="px-4 py-2">비중</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {/* 같은 집계를 표로도 한 번 더(구분·캔 수·총 무게·비중 막대) */}
              {byCat.map(([cat, v]) => (
                <tr key={cat} className="hover:bg-slate-50">
                  <td className="px-4 py-1"><span className="chip-tag inline-block rounded-full px-2.5 py-0.5 text-xs font-bold" style={{ '--chip': canColor(cat) }}>{cat}</span></td>
                  <td className="px-3 py-1 text-right font-mono font-semibold text-slate-700">{v.count}</td>
                  <td className="px-3 py-1 text-right font-mono font-bold text-primary-600">{fmtW(v.weight)} kg</td>
                  <td className="px-4 py-1"><div className="h-2 w-full overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${totalW ? (v.weight / totalW * 100) : 0}%`, background: canColor(cat) }} /></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-base font-bold text-slate-800" style={{ marginBottom: 26, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>세정 상태 분포 <span className="text-xs font-normal text-slate-400">— 전체 {canisters.length}개</span></h3>
          <div className="space-y-3">
            {/* 세정 상태 4가지 중 실제로 캔이 있는 상태만 골라(filter) 막대로 그린다(s = 상태 이름) */}
            {['미세정', '세정중', '세정완료', '공장이동'].filter(s => cleanDist[s]).map(s => (
              <div key={s} className="flex items-center gap-4">
                <span className={cn('w-20 shrink-0 rounded-full border px-2 py-1 text-center text-[11px] font-bold', CAN_CLEAN_STYLE[s])}>{s}</span>
                <div className="h-3.5 flex-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-primary-400" style={{ width: `${canisters.length ? (cleanDist[s] / canisters.length * 100) : 0}%` }} /></div>
                <span className="w-10 shrink-0 text-right font-mono text-sm font-semibold text-slate-600">{cleanDist[s]}개</span>
              </div>
            ))}
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
            <div className="tile rounded-xl bg-slate-50 p-3"><div className="text-[11px] text-slate-400">사용 중(잔량&gt;0)</div><div className="font-display mt-0.5 text-[19px] text-slate-800">{active.length}개</div></div>
            <div className="tile rounded-xl bg-slate-50 p-3"><div className="text-[11px] text-slate-400">공캔(재사용 가능)</div><div className="font-display mt-0.5 text-[19px] text-amber-600">{empties.length}개</div></div>
          </div>
        </div>
      </div>}

      {/* ── 서브탭 ③: Empty Can — 다시 쓸 수 있는 공캔 목록 + 세정/공장이동 이력 ── */}
      {sub === 'empty' && <div className="space-y-3">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 bg-slate-50/50 px-4 py-2.5"><h3 className="flex items-center gap-2 text-base font-bold text-slate-800"><Boxes className="size-4 text-primary" />Empty Can — 재사용 가능 공캔 ({empties.length}개)</h3></div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="bg-slate-100/40 text-[11px] font-bold uppercase tracking-wider text-slate-500"><th className="px-4 py-2">CAN NO</th><th className="px-3 py-2.5">최근 구분</th><th className="px-3 py-2.5">마지막 사용일</th><th className="px-3 py-2.5 text-center">세정상태</th><th className="px-3 py-2.5 text-center">이력</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {/* 재사용 가능한 공캔을 한 줄씩(c = 캐니스터 1개). 없으면 안내문 */}
                {empties.length ? empties.map(c => (
                  <tr key={c.cylNo} className="hover:bg-slate-50">
                    <td className="px-4 py-1.5 font-mono font-bold text-slate-700">{c.cylNo}</td>
                    <td className="px-3 py-1.5"><span className="chip-tag inline-block rounded-full px-2.5 py-1 text-xs font-bold" style={{ '--chip': canColor(c.category) }}>{c.category}</span></td>
                    <td className="px-3 py-1.5 font-mono text-xs text-slate-500">{c.lastUsedDate || '-'}</td>
                    <td className="px-3 py-1.5 text-center"><span className={cn('inline-block rounded-full border px-2 py-0.5 text-[11px] font-bold', CAN_CLEAN_STYLE[c.cleanStatus] || 'bg-slate-50 text-slate-500 border-slate-200')}>{c.cleanStatus}</span></td>
                    <td className="px-3 py-1.5 text-center"><button onClick={() => setModalCyl(c.cylNo)} className="rounded p-1.5 text-primary-600 hover:bg-primary-50" title="이력 보기"><FileText className="size-4" /></button></td>
                  </tr>
                )) : <tr><td colSpan="5" className="py-8 text-center text-slate-400">재사용 가능 공캔 없음</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="mb-3 text-base font-bold text-slate-800">세정 / 공장이동 이력 <span className="text-xs font-normal text-slate-400">— {cleanHist.length}건</span></h3>
          <div className="space-y-1.5" ref={pgHist.ref}>
            {/* 세정·공장이동 이력을 최신순으로 한 줄씩(c = 이력 1건) — 한 화면 쪽으로 나눈다 */}
            {cleanHist.length ? pgHist.rows.map((c, i) => (
              <div key={i} className="flex items-center gap-3 rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2 text-[12.5px]">
                <span className={cn('rounded-full border px-2 py-0.5 text-[11px] font-bold', CAN_CLEAN_STYLE[c.kind === '공장이동' ? '공장이동' : '세정완료'])}>{c.kind || '세정'}</span>
                <span className="font-mono text-xs font-bold text-slate-600">{c.cylNo}</span>
                <span className="font-mono text-xs text-slate-400">{c.cleanedDate}</span>
                <span className="flex-1 text-slate-600">{c.memo}</span>
                <span className="text-xs text-slate-400">{c.worker}</span>
              </div>
            )) : <div className="py-3 text-center text-[12.5px] text-slate-400">세정 이력 없음</div>}
          </div>
          {pgHist.bar}
        </div>
      </div>}

      {/* 캔 번호를 클릭해 modalCyl에 번호가 들어갔을 때만 이력 팝업을 띄운다 */}
      {modalCyl && <CanHistoryModal cyl={modalCyl} hist={data.hist} clean={data.clean} onClose={() => setModalCyl(null)} />}
    </div>
  )
}
// ════════ [4] 날씨(더미) 헬퍼 — 헤더 우측 날씨 배지가 쓰는 값 ════════
// ── 날씨(더미) — 날짜·시각으로 결정론적 생성. 실제 기상 API 연동 시 이 함수만 교체하면 됨 ──
const WX_KINDS = [['맑음', Sun], ['구름조금', CloudSun], ['흐림', Cloud], ['비', CloudRain], ['눈', Snowflake]]   // 상태 이름 · 아이콘
function weatherFor(dt) {   // dt = 날짜·시각
  const doy = Math.floor((dt - new Date(dt.getFullYear(), 0, 0)) / 864e5)   // doy = 그 해 몇 번째 날인지(1~365). 864e5 = 하루를 밀리초로
  const rnd = (Math.abs(Math.sin(doy * 12.9898) * 43758.5453)) % 1        // 0~1 사이 값. 진짜 난수가 아니라 날짜로 만든 값이라 같은 날이면 늘 같은 날씨
  const winter = dt.getMonth() <= 1 || dt.getMonth() === 11               // 1·2·12월이면 겨울로 본다
  const ci = rnd < 0.5 ? 0 : rnd < 0.72 ? 1 : rnd < 0.86 ? 2 : (winter ? 4 : 3)   // 확률로 날씨 종류를 고른다: 절반은 맑음 / 다음은 구름조금 / 흐림 / 나머지는 겨울이면 눈, 아니면 비
  const seasonT = 13 - 14 * Math.cos((doy / 365) * 2 * Math.PI)            // 계절 온도 곡선(겨울에 낮고 여름에 높은 물결 모양)
  const temp = Math.round(seasonT + (dt.getHours() - 13) * 0.45 - (ci >= 3 ? 3 : 0) + (rnd * 6 - 3))   // 계절온도 + 시간대 보정(오후 1시가 가장 더움) − 비·눈이면 3도 낮게 + 약간의 흔들림
  const humidity = Math.min(97, Math.round(45 + rnd * 28 + (ci >= 3 ? 22 : 0)))   // 습도 45~73%, 비·눈이면 22%p 더 높게(최대 97%)
  return { cond: WX_KINDS[ci][0], icon: WX_KINDS[ci][1], temp, humidity }
}

// ════════ [5] 예외·경보 모달 — 헤더 '경보 N' 배지를 클릭하면 뜨는 팝업 ════════
// ── 예외·경보 모달 (헤더 ‘경보’ 배지 클릭 → 예외 대응) ──
/* rows(=재고 부족·목표 미달 등 경보 목록)를 리스트로 보여주고, 각 행의 '보기' 버튼을 누르면
 * onGo(tab)으로 해당 문제를 다룰 수 있는 탭(원재료·생산계획 등)으로 바로 이동시켜준다. */
// props: rows = 경보 목록(각 줄 = 심각도 s · 제목 t · 설명 d · 이동할 탭 tab), onClose = 닫기, onGo = 탭 이동
/* 품질 데이터 SPC 이탈 — 머리줄 경보에 싣는다(현장: "경보에 SPC 넘어간 게 나오나 — 내가 보고 해제할 수 있어야"). 관리도와 같은 자:
 *   분류(공정 분석지점)×항목마다 최근 50건으로 관리한계를 잡고(그 항목에 수동 한계가 있으면 그 값 — 관리한계 설정, 없으면 평균±3σ `spcStats`),
 *   **최근 30일** 안의 분석값 중 그 밖으로 나간 것 하나하나가 경보 한 줄이다. 열쇠 = 'spc|시료번호|항목' — 해제하면 서버에 남는다. */
function spcAlarmRows(data, todayISO) {
  if (!data || !todayISO) return []
  let lim = {}; try { lim = (JSON.parse(localStorage.getItem(SPC_LIM_KEY) || '{}').pqc) || {} } catch { lim = {} }
  const t = new Date(todayISO + 'T00:00:00'); t.setDate(t.getDate() - 30)
  const cut = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
  const out = []
  for (const cat of data.cats || []) {
    const recent = (data.rows || []).filter(r => r.cat === cat).slice(0, 50)   // 표의 줄은 최근 분석이 앞이다
    for (const c of data.channels || []) {
      const st = V.spcStats(recent.map(r => r[c.k])); if (!st) continue
      const m = lim[c.k] || {}, man = v => v != null && v !== '' && Number.isFinite(+v)
      const ucl = man(m.ucl) ? +m.ucl : st.ucl, lcl = man(m.lcl) ? +m.lcl : st.lcl
      recent.forEach(r => { const v = r[c.k] == null ? NaN : +r[c.k]
        if (isNaN(v) || String(r.date || '') < cut || todayISO < String(r.date || '')) return
        if (v > ucl || v < lcl) out.push({ key: `spc|${r.idx}|${c.k}`, cat, name: c.name, batch: r.batchNo, date: r.date, v, ucl, lcl, hi: v > ucl, man: man(v > ucl ? m.ucl : m.lcl) }) })
      // 패턴 — 관리도와 같은 규칙(연속 6점 상승·하강 · 중심선 한쪽 9점 · 14점 진동). 패턴의 끝 점이 최근 30일 안이면 한 줄.
      //   열쇠는 패턴이 **시작한 시료** — 확인한 뒤 그 패턴이 한 점 더 이어져도 다시 뜨지 않는다
      const seq = recent.slice().reverse().filter(r => r[c.k] != null && !isNaN(+r[c.k]))
      if (seq.length >= 6) V.spcPatterns(seq.map(r => +r[c.k]), st.mean).alerts.forEach(a => { const e = seq[a.b], s0 = seq[a.a]
        if (!e || !s0 || String(e.date || '') < cut || todayISO < String(e.date || '')) return
        out.push({ key: `spcp|${s0.idx}|${c.k}|${a.kind}`, pat: a.t, cat, name: c.name, batch: e.batchNo, date: e.date }) })
    }
  }
  return out.sort((p, q) => String(q.date).localeCompare(String(p.date)))
}
function AlertsModal({ rows, onClose, onGo, onAck }) {
  const ackable = rows.filter(a => a.key)          // 사람이 보고 해제하는 경보(SPC 이탈) — 상태로 정해지는 경보(재고·목표 등)는 그 상태가 풀려야 사라진다
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-auto bg-slate-950/50 p-6 backdrop-blur-sm" onClick={onClose}>
      <div className="mt-12 w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-800"><AlertTriangle className="size-4 text-[var(--color-error)]" /> 예외 · 경보 ({rows.length}건)</h3>
          <div className="flex items-center gap-2">
            {ackable.length > 1 && onAck && <button onClick={() => onAck(ackable.map(a => a.key))} className="btn sm">SPC 모두 확인</button>}
            <button onClick={onClose} className="shrink-0 rounded-full p-1.5 text-slate-400 hover:bg-slate-100">✕</button>
          </div>
        </div>
        <div className="max-h-[70vh] space-y-2 overflow-auto p-6">
          {/* 경보가 하나도 없으면 '정상 운전 중' 안내만 */}
          {rows.length === 0 && <div className="py-10 text-center text-sm text-slate-400">경보 없음</div>}
          {/* 경보를 한 줄씩(a = 경보 1건). 이동할 탭이 지정된 경보에만 '보기 →' 버튼이 붙는다 */}
          {rows.map((a, i) => (
            <div key={i} className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
              <StatusDot s={a.s} className="shrink-0" />
              <div className="min-w-0 flex-1"><div className="text-[13px] font-semibold text-slate-800">{a.t}</div><div className="text-[12px] text-slate-500">{a.d}</div></div>
              {a.tab && <button onClick={() => onGo(a.tab)} className="shrink-0 rounded-lg bg-primary-600 px-2.5 py-1.5 text-[11.5px] font-semibold text-white transition hover:bg-primary-700">{a.tabLabel} 보기 →</button>}
              {a.key && onAck && <button onClick={() => onAck([a.key])} title="보고 해제 — 이 이탈은 다시 뜨지 않는다" className="shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-slate-600 transition hover:bg-slate-100">확인</button>}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// 과거 시점 스냅샷 모달 — 날짜를 고르면 그날 기준 실적+계획을 그대로 다시 그린다(그날의 계획 스냅샷).
function SnapshotModal({ H, onClose }) {
  const sd = new Date(H.start_date + 'T00:00:00Z')            // 달력 시작일(기준 0시)
  const toISO = ms => new Date(sd.getTime() + ms * 3600000).toISOString().slice(0, 10)   // h → YYYY-MM-DD
  const todayISO = toISO(H.today_h)
  const [date, setDate] = useState(todayISO)                  // 선택한 날짜(기본=오늘)
  const [snap, setSnap] = useState(null)
  const [loading, setLoading] = useState(true)
  const load = async ds => {
    setLoading(true)
    const h = (new Date(ds + 'T00:00:00Z') - sd) / 3600000    // 선택 날짜 → 시작일로부터 몇 시간째
    try { setSnap(await getSnapshot(Math.max(0, Math.round(h * 10) / 10))) } catch { setSnap(null) }
    setLoading(false)
  }
  useEffect(() => { load(date) }, [date])
  // calendarSVG는 H.today_h(경계)와 H.hist_actual(실적 막대), S.fwd(계획 막대)만 갈아끼우면 그대로 재사용된다.
  //   대기 띠도 그 시점 것(snap.waits — 그때까지 실적 + 그때 계획)으로 — 지금 실적의 대기(H.act_waits)를 두면 그날 이후 대기가 막대 없이 찍혔다
  const Hs = snap ? { ...H, today_h: snap.asof_h, hist_actual: snap.actual, act_waits: [] } : H
  const Ss = { fwd: snap ? snap.plan : [], waits: snap ? (snap.waits || []) : [] }
  const asofM = snap ? Math.max(0, H.ms.findIndex((m, i) => snap.asof_h >= m && snap.asof_h < (H.ms[i + 1] ?? 9e18))) : H.cur_month
  const opt = { cur: asofM, width: 980, fromTodayDays: 34, fromTodayBack: 10, shiftOn: false, now: snap ? snap.asof_h : undefined }   // now = 선택 시점이 '지금'(그 선과 실적·계획 경계)   // 상자 안폭(1024 − 외곽선 4 − 여백 40)에 맞춘다 — 하루 칸은 19px 밑으로 안 줄어 60일이면 250px 넘쳐 끝 날짜가 잘렸다(44일이면 든다)
  return (
    <div className="fixed inset-0 z-[65] flex items-start justify-center overflow-auto bg-slate-950/50 p-6 backdrop-blur-sm" onClick={onClose}>
      <div className="mt-8 w-full max-w-[1024px] rounded-2xl border border-slate-200 bg-white shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
          <h3 className="text-base font-bold text-slate-800">과거 시점 스냅샷</h3>
          <div className="flex items-center gap-2">
            <input type="date" value={date} min={H.start_date} max={todayISO} onChange={e => setDate(e.target.value)}
              className="rounded-md border border-slate-300 px-2.5 py-1 text-sm" />
            <button onClick={onClose} className="shrink-0 rounded-full p-1.5 text-slate-400 hover:bg-slate-100">✕</button>
          </div>
        </div>
        <div className="p-5">
          {loading || !snap ? <div className="py-20 text-center text-sm text-slate-400">{date} 기준으로 계획 시뮬레이션 계산 중…</div> : <>
            <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-slate-500">
              <span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-3.5 rounded-sm" style={{ background: V.C.accent, border: '1px solid var(--line)' }} />{date}까지 실적(진한)</span>
              <span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-3.5 rounded-sm" style={{ background: V.C.accent, opacity: .42, border: '1px solid var(--line)' }} />그 시점 계획(연한)</span>
              <span className="inline-flex items-center gap-1"><i className="inline-block h-3 w-[3px]" style={{ background: V.C.prodB }} />선택 시점</span>
              <span className="ml-auto text-slate-400">실적 {snap.actual.length}건 · 계획 {snap.plan.length}건</span>
            </div>
            <div className="overflow-x-auto rounded-md border border-border"><GanttHtml html={V.calendarSVG(Hs, Ss, 'prod', opt)} /></div>
          </>}
        </div>
      </div>
    </div>
  )
}
// ════════ [7] 작업허가 모달 — 생산관리 탭 '작업허가' 카드의 '더보기' 버튼이 여는 팝업 ════════
/* 그날그날의 안전작업허가(화기작업 등)를 날짜별로 그룹지어 전부 보여주고, 검색으로 좁혀볼 수 있다. */
// props: permits = 작업허가 목록, onClose = 닫기 함수
function WorkPermitModal({ permits, onClose }) {
  const [q, setQ] = useState('')   // 검색창에 입력한 글자
  const filtered = q.trim() ? (permits || []).filter(w => (w.name + ' ' + w.no + ' ' + w.type + ' ' + (w.place || '')).toLowerCase().includes(q.trim().toLowerCase())) : (permits || [])   // 검색어가 있으면 작업명·번호·종류·장소 중 하나라도 걸리는 것만(w = 허가 1건), 없으면 전부
  const byDate = {}   // 날짜별로 묶은 결과
  filtered.forEach(w => { (byDate[w.date] = byDate[w.date] || []).push(w) })   // 허가를 하나씩 훑으며 같은 날짜끼리 모은다
  const dates = Object.keys(byDate).sort((a, b) => b.localeCompare(a))   // 최신일 먼저
  const WD = ['일', '월', '화', '수', '목', '금', '토']
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-auto bg-slate-950/50 p-6 backdrop-blur-sm" onClick={onClose}>
      <div className="mt-8 w-full max-w-3xl rounded-2xl border border-slate-200 bg-white shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
          <h3 className="shrink-0 text-base font-bold text-slate-800">안전작업허가 — 날짜별 ({filtered.length}건)</h3>
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="작업명·번호·종류 검색" className="w-full max-w-[280px] rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[12.5px] focus:outline-none focus:ring-2 focus:ring-primary-500" />
          <button onClick={onClose} className="shrink-0 rounded-full p-1.5 text-slate-400 hover:bg-slate-100">✕</button>
        </div>
        <div className="max-h-[72vh] space-y-5 overflow-auto p-6">
          {/* 검색 결과가 하나도 없으면 안내문만 */}
          {dates.length === 0 && <div className="py-10 text-center text-sm text-slate-400">"{q}" 검색 결과 없음</div>}
          {/* 날짜를 하나씩 돌면서 그날의 허가 표를 만든다 */}
          {dates.map(dt => {   // dt = 날짜 문자열
            const list = byDate[dt], d = new Date(dt + 'T00:00:00'), fire = list.filter(w => w.type === '화기작업').length   // 그날 허가 목록 / 요일 계산용 날짜 / 그중 화기작업 건수(위험 작업이라 따로 센다)
            return (
              <div key={dt}>
                <div className="mb-2 flex items-center gap-2">
                  <span className="text-[13px] font-bold text-slate-800">{dt} ({WD[d.getDay()]})</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">{list.length}건</span>
                  {/* 화기작업이 있는 날에만 빨간 배지를 붙인다 */}
                  {fire > 0 && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-600">화기 {fire}</span>}
                </div>
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <table className="w-full text-left text-[12.5px]">
                    <tbody className="divide-y divide-slate-100">
                      {/* 그날의 허가를 한 줄씩(w = 허가 1건) */}
                      {list.map((w, i) => (
                        <tr key={i} className="hover:bg-slate-50">
                          {/* 화기작업이면 글자를 빨갛게 해서 눈에 띄게 */}
                          <td className="w-24 whitespace-nowrap px-4 py-2 font-bold" style={{ color: w.type === '화기작업' ? 'var(--bad)' : 'var(--ink)' }}>{w.type}</td>
                          <td className="px-4 py-2 text-slate-700">{w.name}</td>
                          <td className="whitespace-nowrap px-4 py-2 text-[12px] text-slate-500"><MapPin className="inline size-3 shrink-0 align-[-0.1em]" aria-hidden="true" /> {w.place || '—'}</td>
                          <td className="whitespace-nowrap px-4 py-2 font-mono text-[11.5px] text-slate-400">{w.no}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
// ════════ [8] 품질 데이터 공용 — PQC 색상표 + IQC 범용 표/추세 패널(QcPanel) ════════
// ═══════════ PQC 공정품질 분석 (예시) ═══════════
const PQC_CHC = { assay: 'var(--blue)', resid_a: V.C.planBar, imp_d_1: V.C.good, imp_d_2: V.C.series[1], imp_z_1: V.C.bad, imp_z_2: V.C.lilac, apha: V.C.prodB }   // 옛 항목 색 — 나머지(시트 원천 칸)는 QC_PAL 차례로
// 분석지점별 색 — 공정 순서대로. 간트 배치 팔레트와 같은 계열
const PQC_CAT_C = { 'FP 합성': '#4aa3df', '용매제거': '#46c5b6', 'Pre 정제 본류': '#52c46a', '1차 정제 본류': '#e6c84f', '2차 정제 본류': '#f0913e', '3차 정제 본류': '#c178d6', '충진': '#ec7a9b' }
// 원재료 IQC 등 '컬럼이 동적인' 분석표 — 표 + 채널 선택 추세 (PQC와 동일 UX, 컬럼만 데이터에서).
/* 품질 데이터 탭의 'IQC · CpH' / 'IQC · HfCl4'(예시는 CV-10 · MX-40) 서브탭에서 쓰는 범용 표+추세 화면.
 * data(서버가 준 컬럼·행)를 그대로 표로 뿌리고, 채널(컬럼) 칩을 고르면 아래에 그 컬럼의 관리도(SPC)를 그린다.
 * IQC는 원재료마다 검사 항목이 달라 컬럼이 고정되어 있지 않으므로, 컬럼 정의도 데이터에서 받아 쓴다(올린 엑셀이면 머리 글자 그대로).
 * 항목에 상한(channels[].spec — 엑셀 머리 위 숫자 줄)이 있으면 머리에 '≤15' 로 적고 넘는 칸은 빨갛게, 관리도 UCL 기본값으로 쓴다(관리한계 설정에서 고치면 그것이 이긴다). */
const QC_PAL = ['var(--blue)', '#e0532b', 'var(--good)', '#7c3aed', '#d4a017', '#0891b2', '#db2777', '#65a30d', '#9333ea', '#ea580c']
// 관리도에 마우스를 대면 **그림 밖 위 한 줄**에 그 점의 배치·날짜·값(현장 2026-10-28: "시계열에 마우스 대면 어떤 배치인지") — 그림(viewBox 340 · 왼 여백 40 · 오른 여백 8)의 x 로 가장 가까운 점
const SPC_W = 340, SPC_PL = 40, SPC_PR = 8
function spcHoverIdx(e, n) { const svg = e.currentTarget.querySelector('svg'); if (!svg || n < 2) return null
  const W = (svg.viewBox && svg.viewBox.baseVal && svg.viewBox.baseVal.width) || SPC_W   // 그림은 상자 폭대로 그린다(SpcBox) — 가로 자는 그 그림의 폭
  const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * W / Math.max(1, r.width)
  return Math.max(0, Math.min(n - 1, Math.round((x - SPC_PL) / ((W - SPC_PL - SPC_PR) / (n - 1))))) }
const spcHoverText = (p, fmt) => p ? `${p.batch ? p.batch + ' · ' : ''}${p.label} · ${fmt(p.v)}` : ''
const fmt4 = v => v == null ? '–' : (+v).toFixed(4), fmt1 = v => v == null ? '–' : (+v).toFixed(1)   // PQC 값 글자(색도만 한 자리)
const fmtQc = v => v == null ? '–' : String(+(+v).toFixed(4))   // IQC 값 글자 — 엑셀 값 그대로(넷째 자리까지 · 뒤 0 은 뗀다 — 99.7644 · 85.51 · 389.5)
/* 관리도 한 장 — 마우스 자리는 **이 상자만** 다시 그린다. 전에는 마우스가 움직일 때마다 탭 전체(200줄 × 20여 칸 표 + 관리도 전부)가 다시 그려져
 *   품질 엑셀을 올린 뒤(줄이 많아진 뒤) 마우스를 대면 버벅였다(현장 2026-10-28). title = 머리 글자, sub = 머리 옆 흐린 글자, fmt = 값 글자. */
const SpcBox = memo(function SpcBox({ title, sub, pts, ucl, lcl, fmt, h = 148 }) {
  const [hi, setHi] = useState(-1)
  // 그림 폭 = 상자 안쪽 폭 — 넓은 화면에서도 상자를 채운다. 글자 크기는 그대로, 가로만 늘어난다
  const boxRef = useRef(null), [cw, setCw] = useState(SPC_W)
  useEffect(() => { const el = boxRef.current; if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(es => { const w = Math.floor(es[0].contentRect.width); if (w > 0) setCw(w) }); ro.observe(el); return () => ro.disconnect() }, [])
  const html = useMemo(() => V.spcMiniChart(pts, { w: Math.max(200, cw), h, ucl, lcl, hi }), [pts, ucl, lcl, hi, cw, h])
  return <div ref={boxRef} className="rounded-lg border border-border p-1.5" onMouseMove={e => { const i = spcHoverIdx(e, pts.length); if (i != null && i !== hi) setHi(i) }} onMouseLeave={() => setHi(-1)}>
    <div className="mb-0.5 flex items-center justify-between gap-2 px-1 text-[11.5px]"><span className="font-bold text-slate-700">{title}{sub ? <span className="font-normal text-slate-500"> · {sub}</span> : null}</span>
      <span className="spchov">{hi >= 0 ? spcHoverText(pts[hi], fmt) : ''}</span></div>
    <Html html={html} />
  </div>
})
/* 품질·출하 탭은 App 이 다시 그려질 때(1분 시계·토스트·테마) 따라 그리지 않는다 — 표가 수백 줄이라 한 번에 수십 ms 씩 멈칫했다.
 *   함수 props(showToast·onChanged·openBatch)는 setter 만 잡고 있어 매번 새로 만들어져도 하는 일이 같으므로 견주지 않는다. */
const sameButFns = (a, b) => Object.keys({ ...a, ...b }).every(k => typeof a[k] === 'function' ? typeof b[k] === 'function' : Object.is(a[k], b[k]))
const QualityTabM = memo(QualityTab, sameButFns), ShipTabM = memo(ShipTab, sameButFns)
const yearOfBatch = b => { const m = /^(\d{2})#/.exec(String(b || '')); return m ? 2000 + +m[1] : null }   // '26#34' → 2026

// ── 관리한계(UCL/LCL) 사용자 설정 ──
// 컬럼마다 '자동(최근 N건 평균±3σ)' 또는 '수동(숫자 직접 입력)'을 고를 수 있게 한다.
// 저장 형태: { [화면이름]: { [컬럼]: { ucl: 숫자|null, lcl: 숫자|null } } } — 브라우저(localStorage)에 남는다.
const SPC_LIM_KEY = 'fp_spc_limits'
function useSpcLimits(scope) {   // scope = 화면 구분('pqc' / 'iqc_CV-10' 등). 화면마다 따로 저장한다
  const [lim, setLim] = useState(() => { try { return (JSON.parse(localStorage.getItem(SPC_LIM_KEY) || '{}')[scope]) || {} } catch { return {} } })
  const save = next => {   // next = 바뀐 전체 설정. 화면 상태와 localStorage를 같이 갱신
    setLim(next)
    try { const all = JSON.parse(localStorage.getItem(SPC_LIM_KEY) || '{}'); all[scope] = next; localStorage.setItem(SPC_LIM_KEY, JSON.stringify(all)) } catch { /* 저장 불가여도 화면은 동작 */ }
  }
  return [lim, save]
}
// 관리한계 설정 표 — 선택한 컬럼마다 한 줄. [자동/수동] 전환 + LCL·UCL 입력칸.
// props: chans = 컬럼 정의, sel = 지금 고른 컬럼, ptsOf = 컬럼의 그래프 점 목록을 주는 함수, lim/onChange = 설정값과 변경 알림
function SpcLimitEditor({ chans, sel, ptsOf, lim, onChange }) {
  const rows = sel.map(k => chans.find(c => c.k === k)).filter(Boolean)   // 고른 컬럼만(순서 유지)
  if (!rows.length) return null
  const set = (k, f, v) => { const cur = lim[k] || {}, nv = v === '' ? null : +v   // f = 'ucl'|'lcl', 빈칸이면 자동(null)으로 되돌린다
    onChange({ ...lim, [k]: { ...cur, [f]: (nv === null || isNaN(nv)) ? null : nv } }) }
  const auto = k => { const n = { ...lim }; delete n[k]; onChange(n) }   // 그 컬럼만 자동으로 되돌리기
  return (
    <div className="tile mb-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
      <div className="mb-2 flex items-center justify-between">
        <div className="text-[12.5px] font-bold text-slate-700">관리한계 설정</div>
        <button onClick={() => onChange({})} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[12px] font-semibold text-slate-600 hover:bg-slate-100">전체 자동으로</button>
      </div>
      <div className="grid grid-cols-1 gap-1.5 md:grid-cols-2 xl:grid-cols-3">
        {rows.map(c => { const st = V.spcStats((ptsOf(c.k) || []).map(p => p.v))   // st = 그 컬럼의 자동 계산값(평균·3σ)
          // 참고치 — 최근 30점에서 크게 벗어난 값을 빼고 평균±3σ(현장 2026-10-21). 값이 다 0 이상이면 LCL 은 0 아래로 안 내린다. 누르면 두 칸에 넣는다
          const pv = (ptsOf(c.k) || []).map(p => +p.v).filter(v => isFinite(v)).slice(-30), rr = pv.length >= 3 ? V.robustMean(pv) : null
          const rUcl = rr ? rr.v + 3 * rr.sd : null, rLcl = rr ? (pv.every(v => v >= 0) ? Math.max(0, rr.v - 3 * rr.sd) : rr.v - 3 * rr.sd) : null
          const f4 = v => String(+(+v).toFixed(Math.abs(v) < 1 ? 4 : 2))
          const cur = lim[c.k] || {}, isMan = cur.ucl != null || cur.lcl != null   // isMan = 하나라도 수동으로 넣었는지
          const ph = f => (f === 'ucl' && c.spec != null) ? String(c.spec) : st ? String(+st[f].toFixed(Math.abs(st[f]) < 1 ? 4 : 2)) : '–'   // 입력칸에 흐리게 보일 기본값 — 엑셀 상한이 있으면 그것, 없으면 자동값
          return (
            <div key={c.k} className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1.5">
              <span className="w-20 shrink-0 truncate text-[12px] font-semibold text-slate-700" title={c.name}>{c.name}</span>
              <span className={cn('shrink-0 rounded px-1.5 py-0.5 text-[10.5px] font-bold', isMan ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600')}>{isMan ? '수동' : '자동'}</span>
              <input type="number" step="any" value={cur.lcl ?? ''} onChange={e => set(c.k, 'lcl', e.target.value)} placeholder={ph('lcl')}
                className="min-w-0 flex-1 rounded border border-slate-200 px-1.5 py-0.5 text-right text-[12px] tabular-nums focus:outline-none focus:ring-1 focus:ring-primary-500" title="LCL(관리 하한)" />
              <input type="number" step="any" value={cur.ucl ?? ''} onChange={e => set(c.k, 'ucl', e.target.value)} placeholder={ph('ucl')}
                className="min-w-0 flex-1 rounded border border-slate-200 px-1.5 py-0.5 text-right text-[12px] tabular-nums focus:outline-none focus:ring-1 focus:ring-primary-500" title="UCL(관리 상한)" />
              <button onClick={() => auto(c.k)} disabled={!isMan} className="shrink-0 rounded px-1 text-[13px] text-slate-400 hover:text-slate-700 disabled:opacity-30" title="이 컬럼만 자동으로">↺</button>
              {rr && <button type="button" className="spcref" onClick={() => onChange({ ...lim, [c.k]: { ucl: +f4(rUcl), lcl: +f4(rLcl) } })}
                title={`참고치 — 최근 ${pv.length}점${rr.out ? `에서 크게 벗어난 ${rr.out}점을 빼고` : ''} 평균 ${f4(rr.v)} ± 3σ — 누르면 LCL·UCL 에 넣음`}>참고 {f4(rLcl)}~{f4(rUcl)}</button>}
            </div>
          ) })}
      </div>
    </div>
  )
}
// '관리선' 설명 팝업 — 관리도를 가리지 않도록 화면 위에 띄운다(바깥이나 ×를 누르면 닫힘).
function SpcRuleModal({ recent, onClose }) {
  return (
    <div className="mask" onClick={e => { if (e.target.className === 'mask') onClose() }}>
      <div className="modal" style={{ maxWidth: 560 }}>
        <div className="mhead"><div><span className="t">관리선</span></div>
          <button className="x" onClick={onClose}>×</button></div>
        <div className="mbody"><SpcRuleCard recent={recent} /></div>
      </div>
    </div>
  )
}
// '관리선' 설명 — 관리한계(UCL/LCL·중심선)가 무엇이고, 점이 왜 빨강/주황이 되는지 한 장으로 정리.
// 머리글의 '관리선' 버튼을 누르면 모달로 열린다.
function SpcRuleCard({ recent }) {   // props: recent = 지금 관리도가 보고 있는 최근 건수
  const R = [
    ['빨강 점', '관리한계 이탈', '값 하나가 UCL 위 또는 LCL 아래로 나감 — 즉시 확인 대상'],
    ['주황 점', '연속 6점 상승/하강', '한 방향으로만 계속 움직임'],
    ['주황 점', '연속 9점 한쪽', '중심선(평균) 위 또는 아래에만 9점 이상 머무름 = 평균 자체가 이동'],
    ['주황 점', '연속 14점 진동', '위-아래를 매 점마다 번갈아 반복 = 서로 다른 두 설비/조건이 섞였거나 과조정'],
  ]
  return (
    <div className="rounded-lg border border-border bg-slate-50/60 p-2.5">
      <div className="mb-1.5 text-[12px] font-bold text-slate-700">관리선 <span className="font-normal text-slate-500">· UCL/LCL·중심선과 경보 조건</span></div>
      <div className="space-y-1.5">
        {R.map(([badge, name, desc], i) => (   // badge = 점 색, name = 규칙 이름, desc = 무슨 뜻인지
          <div key={i} className="flex gap-1.5">
            <span className={cn('mt-px h-fit shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold', badge === '빨강 점' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800')}>{badge}</span>
            <div className="min-w-0">
              <div className="text-[11.5px] font-bold text-slate-700">{name}</div>
              <div className="text-[11px] leading-snug text-slate-600">{desc}</div>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2 border-t border-slate-200 pt-1.5 text-[11px] leading-snug text-slate-600">
        <b>UCL/LCL</b> = 관리 상·하한. <b>최근 {recent}건의 평균 ± 3σ</b>가 <b>점선</b>으로 늘 함께 그려지고, ‘관리한계 설정’에서 숫자를 넣으면 그 값이 <b>실선</b>으로 겹쳐 표시(점 이탈 판정은 실선 기준).
        <br /><b>평균</b> = 최근 {recent}건의 평균(중심선).
      </div>
    </div>
  )
}
// props: data = 서버가 준 검사 데이터(컬럼 정의 + 행), title = 화면 제목, unit = 단위 표기
function QcPanel({ data, title, unit }) {
  const [q, setQ] = useState('')          // 검색어
  const [recent, setRecent] = useState(50)// 추세 그래프에 쓸 최근 건수
  const chans = data.channels, cols = data.cols, rows = data.rows   // chans = 숫자 분석항목들, cols = 글자 컬럼들(LOT·날짜 등), rows = 표의 줄 전체
  const [sel, setSel] = useState(chans.slice(0, 6).map(c => c.k))   // 그래프로 볼 분석항목(처음엔 앞 6개만 선택)
  const [lim, setLim] = useSpcLimits('iqc_' + title)   // 컬럼별 관리한계(UCL/LCL) 사용자 설정
  const [limOpen, setLimOpen] = useState(false)        // 관리한계 설정 표를 펼쳤는지
  const [ruleOpen, setRuleOpen] = useState(false)      // '관리선'(관리도 보는 법) 설명을 펼쳤는지
  // 컬럼 k의 관리도 점 목록 = 최근 N건을 오래된 순으로 — 같은 입력이면 같은 목록(관리도 상자가 다시 안 그려지게)
  const ptsAll = useMemo(() => { const m = {}; const rs = rows.slice(0, recent).slice().reverse(); chans.forEach(c => { m[c.k] = rs.map(r => ({ label: ('' + (r.date || '')).slice(5), v: r[c.k], batch: r.batchNo || r.lot })) }); return m }, [rows, recent, chans])
  const ptsOf = k => ptsAll[k] || []
  const textCols = cols.map(c => c.k)   // 검색 대상이 되는 글자 컬럼 이름 목록
  // 검색어가 있으면 글자 컬럼 중 하나라도 검색어를 포함한 줄만 남긴다(r = 표의 한 줄)
  const filtered = useMemo(() => q.trim() ? rows.filter(r => textCols.some(c => ('' + (r[c] ?? '')).toLowerCase().includes(q.trim().toLowerCase()))) : rows, [rows, q])
  const pg = usePaged(filtered, { name: 'iqc', key: title + '|' + q })   // 한 화면 쪽 — 전에는 안쪽 스크롤 상자에 앞 200줄
  const toggle = k => setSel(s => s.includes(k) ? s.filter(x => x !== k) : [...s, k])   // 항목 칩을 누르면 이미 선택돼 있으면 빼고, 아니면 추가
  // 지금 보고 있는 표를 엑셀에서 열 수 있는 CSV 파일로 내려받기
  const exportCSV = () => {
    const all = [...cols.map(c => c.k), ...chans.map(c => c.k)]   // 글자 컬럼 + 숫자 항목을 이어 붙인 전체 컬럼 목록
    const csv = [all.join(','), ...filtered.map(r => all.map(c => `"${r[c] ?? ''}"`).join(','))].join('\n')   // 첫 줄=머리글, 그 뒤로 한 줄씩
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })); a.download = (title || 'iqc') + '.csv'; a.click()   // 보이지 않는 링크를 만들어 강제로 클릭 = 다운로드
  }
  const fmt = fmtQc   // 값이 없으면 '–', 있으면 엑셀 값 그대로
  const over = (c, v) => c.spec != null && v != null && +v > +c.spec   // 엑셀 상한을 넘는 칸
  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-2.5">
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-800"><span className="inline-block size-2 rounded-full bg-primary-600" />{title} <span className="text-[12px] font-normal text-slate-400">· {unit} · {filtered.length}건</span></h3>
          <div className="flex items-center gap-2">
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Lot·분류·배치 검색" className="w-56 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
            <button onClick={exportCSV} className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">Excel 내보내기</button>
          </div>
        </div>
        <div className="qcscroll overflow-x-auto" ref={pg.ref}>
          <table className="w-full border-collapse text-left text-[12px] tabular-nums">
            <thead className="sticky top-0 z-10 bg-slate-100/90 backdrop-blur">
              <tr className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                {/* 왼쪽엔 글자 컬럼 머리글(LOT·날짜 등), 오른쪽엔 숫자 분석항목 머리글 */}
                {cols.map(c => <th key={c.k} className="whitespace-nowrap px-2.5 py-2" title={c.src === 'bom' ? '창고 › 원재료 투입 기록의 Lot 과 맞춘 배치' : undefined}>{c.name}</th>)}
                {chans.map(c => <th key={c.k} className="whitespace-nowrap px-2.5 py-2 text-right" title={c.grp || undefined}>{c.name}{c.spec != null && <span className="qcspec">≤{fmt(c.spec)}</span>}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {/* 이 쪽의 줄만 그린다(r = 검사 결과 한 줄) */}
              {pg.rows.map(r => (
                <tr key={r.idx} className="hover:bg-primary-50/30">
                  {/* 한 줄 안에서도 글자 컬럼 → 숫자 항목 순으로 칸을 채운다 */}
                  {cols.map(c => <td key={c.k} className="whitespace-nowrap px-2.5 py-1.5 text-slate-700">{r[c.k] || '–'}</td>)}
                  {chans.map(c => <td key={c.k} className={cn('whitespace-nowrap px-2.5 py-1.5 text-right text-slate-600', over(c, r[c.k]) && 'qcng')} title={over(c, r[c.k]) ? `상한 ${fmt(c.spec)} 초과` : undefined}>{fmt(r[c.k])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pg.bar && <div className="-mt-1 px-3 pb-3">{pg.bar}</div>}
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold text-slate-800">분석 결과 추세 <span className="text-[12px] font-normal text-slate-400">최근 {recent}건 · {sel.length}개</span></h3>
          <div className="flex items-center gap-3 text-[12px] text-slate-500">
            {/* 최근 몇 건을 그래프에 쓸지 고르는 드롭다운(n = 건수) */}
            <select value={recent} onChange={e => setRecent(+e.target.value)} className="inp">{[30, 50, 100, 200].map(n => <option key={n} value={n}>최근 {n}개</option>)}</select>
            <button onClick={() => setLimOpen(o => !o)} className={cn('rounded-lg border px-2 py-1', limOpen ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-slate-200 hover:bg-slate-50')}>관리한계 설정</button>
            <button onClick={() => setSel(sel.length === chans.length ? [] : chans.map(c => c.k))} className="rounded-lg border border-slate-200 px-2 py-1 hover:bg-slate-50">{sel.length === chans.length ? '해제' : '전체'}</button>
            <button onClick={() => setRuleOpen(o => !o)} className={cn('rounded-lg border px-2 py-1', ruleOpen ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-slate-200 hover:bg-slate-50')}>관리선</button>
          </div>
        </div>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {/* 분석항목 칩을 하나씩(c = 항목 1개). 선택된 칩은 그 항목 색으로 칠한다 */}
          {chans.map(c => { const on = sel.includes(c.k); const col = QC_PAL[chans.findIndex(x => x.k === c.k) % QC_PAL.length]   // on = 지금 선택돼 있는지, col = 이 항목의 색
            return <button key={c.k} onClick={() => toggle(c.k)} className={cn('chip-tag rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition', on ? 'shadow-sm' : 'opacity-45 hover:opacity-80')} style={{ '--chip': col }}>{c.name}</button> })}
        </div>
        {/* '관리선' 버튼 → 설명 모달 · '관리한계 설정' 버튼 → 아래 설정 표 */}
        {ruleOpen && <SpcRuleModal recent={recent} onClose={() => setRuleOpen(false)} />}
        {limOpen && <SpcLimitEditor chans={chans} sel={sel} ptsOf={ptsOf} lim={lim} onChange={setLim} />}
        {/* 항목을 하나라도 골랐으면 항목별 관리도(SPC)를 격자로, 아무것도 안 골랐으면 안내문 */}
        {/* 한 줄 6장 · 낮은 판형 — 표와 함께 한 화면에(고른 항목이 6개를 넘으면 다음 줄) */}
        {sel.length ? <div className="grid grid-cols-1 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {sel.map(k => { const ch = chans.find(c => c.k === k); if (!ch) return null   // k = 선택한 항목 이름 / 데이터에 없는 항목이면 건너뜀
            const L = lim[k] || {}   // 이 컬럼에 사용자가 넣은 관리한계(없으면 엑셀 상한 → 자동 ±3σ)
            return <SpcBox key={k} title={ch.name} sub={`${unit}${ch.spec != null ? ` · 상한 ${fmt(ch.spec)}` : ''}`} pts={ptsOf(k)} ucl={L.ucl != null ? L.ucl : (ch.spec != null ? ch.spec : undefined)} lcl={L.lcl} fmt={fmt} h={120} /> })}
        </div> : <div className="py-16 text-center text-sm text-slate-400">선택한 컬럼 없음</div>}
      </div>
    </div>
  )
}

// ════════ [9] 품질 데이터 탭 — 사이드바 '품질 데이터' 화면(PQC/IQC 서브탭 스위처 + PQC 본체) ════════
// 품질 데이터 탭 — 하위: PQC(공정품질) · IQC CV-10 · IQC MX-40(원재료 수입검사)
/* 품질 데이터 탭의 맨 바깥 껍데기. 위쪽에 PQC/IQC CV-10/IQC MX-40 서브탭 버튼을 두고,
 * 고른 서브탭에 따라 아래에 PqcTab 또는 QcPanel(IQC용)을 그린다. */
/* 엑셀 올리기 — 탭 줄 오른쪽 끝의 작은 단추(품질 데이터·출하). 파일을 고르면 그 탭이 탭 줄 아래에 한 줄(.upbar)로 미리 보기를 띄운다.
 *   하위 탭 하나·큰 카드 하나를 단추 하나에 쓰지 않는다(현장 2026-11-03: "올리기 카드가 굳이 저렇게 클 필요가 있나 · 올리기랑 설정이랑 같이 있으니 이상함") */
const UploadBtn = ({ onPick }) => <label className="btn sm" style={{ cursor: 'pointer' }}><Upload size={14} />엑셀 올리기
  <input type="file" accept=".xlsx,.xlsm" style={{ display: 'none' }} onChange={e => { const f = e.target.files && e.target.files[0]; if (f) onPick(f); e.target.value = '' }} /></label>
/* 엑셀 경로의 상태 — 출하·품질 설정의 '상태' 줄(경로를 저장했을 때만, 서버 `xl_state`): 읽음 · 읽은 때 / 파일 없음 / 못 읽음 — 까닭.
 *   경로가 틀려도 '설정 저장' 알림만 뜨고 아무것도 안 읽혀, 맞게 적었는지 알 길이 없었다 */
const XlState = ({ s }) => s ? <div className="cfgrow cfgro"><span className="cfglab">상태</span>
  <span className="cfgval xlst" title={s.msg}><b style={{ color: s.ok ? 'var(--good)' : 'var(--bad)' }}>{s.msg}</b>{s.at && <i>{s.at}</i>}</span></div> : null

/* 품질 데이터 · 엑셀 올리기 — 고른 현장 품질 엑셀을 한 줄로: 파일 · 읽을 시트(누르면 올림/뺌, 숫자 = 줄) · 저장 · 취소, '자세히'는 시트 표(머리 줄·분류·건너뛴 줄)와 항목 칩.
 *   공정 품질 시트(PQC_CpHf(BtoB)·Rework_CpHf(BtoB) — 6행이 머리 · 1~5행은 묶음 이름·Spec·UCL · Batch No. 병합 셀)와 수입검사 시트(IQC_CpH · IQC_HfCl4 — Lot 한 건이 한 줄)가
 *   켜진 채 뜨고, 다른 제품 시트는 안 읽는다. 저장하면 품질 데이터(PQC 표·관리도·SPC 경보·배치 리포트 분석값·월 성적표)와 IQC 하위 탭이 이 값을 본다
 *   (엑셀이 원본 — 고른 종류는 올릴 때마다 통째로 바꿔 끼우고, 안 고른 종류는 그대로).
 *   저장 뒤 **화면을 새로고침하지 않는다** — 품질 탭에 머문 채 PQC 캐시를 비우고 품질 화면만 다시 그린다(현장 2026-10-28: "올리기 하니까 초기 화면으로 돌아간다"). */
function QcUpload({ file, showToast, onDone, onClose }) {   // props: file = 탭 줄 단추로 고른 파일, onDone = 저장한 뒤, onClose = 취소
  const [b64, setB64] = useState('')
  const [prev, setPrev] = useState(null)
  const [pick, setPick] = useState({})
  const [busy, setBusy] = useState(true)
  const [open, setOpen] = useState(false)   // 자세히 — 시트 표·항목 칩
  useEffect(() => { let live = true
    const fr = new FileReader()
    fr.onload = () => { if (!live) return
      const b = String(fr.result).split(',')[1] || ''; setB64(b)
      pqcPreview(b, file.name).then(j => { if (!live) return; setPrev(j); const p = {}; j.sheets.forEach(s => { if (s.ok) p[s.name] = true }); setPick(p) })
        .catch(e => { if (!live) return; showToast && showToast('엑셀 읽기 실패', 'error', String(e.message || e)); onClose() }).finally(() => { if (live) setBusy(false) }) }
    fr.readAsDataURL(file)
    return () => { live = false } }, [file])
  const save = () => { const sheets = Object.keys(pick).filter(k => pick[k]); if (!b64 || !sheets.length) return; setBusy(true)
    pqcUpload(b64, file.name, sheets).then(j => { showToast && showToast('품질 엑셀 저장', 'ok', `${sheets.join(' · ')} · ${(j.n || 0) + (j.n_iqc || 0)}줄`); onDone && onDone(j) })
      .catch(e => showToast && showToast('저장 실패', 'error', String(e.message || e))).finally(() => setBusy(false)) }
  const ok = prev ? prev.sheets.filter(s => s.ok) : []
  const n = ok.filter(s => pick[s.name]).reduce((a, s) => a + (s.n || 0), 0)
  const KIND = { pqc: '공정 품질', iqc: '수입검사', other: '' }
  const skipText = s => s.error || (s.skip ? [s.skip.nocat && `분류 없는 줄 ${s.skip.nocat}`, s.skip.nolot && `Lot 없는 줄 ${s.skip.nolot}`, s.skip.summary && `요약 줄 ${s.skip.summary}`, s.skip.empty && `빈 줄 ${s.skip.empty}`].filter(Boolean).join(' · ') : '')
  return <div className="card upbar"><CardBody>
    <div className="upbar-row">
      <b className="upbar-f">{file.name}</b>
      {!prev ? <span className="hint">읽는 중…</span>
        : !ok.length ? <span className="hint">읽을 시트 없음</span>
        : ok.map(s => <button key={s.name} type="button" className={'evq' + (pick[s.name] ? ' on' : '')} title={`${KIND[s.kind] || ''} · 머리 줄 ${s.hdr || ''}행${(s.cats || []).length ? ' · ' + s.cats.join(' · ') : ''}`}
            onClick={() => setPick(p => ({ ...p, [s.name]: !p[s.name] }))}>{s.name}<span className="evq-n">{s.n}</span></button>)}
      {prev && prev.n_unknown > 0 && <span className="hint">실적에 없는 배치 {prev.n_unknown}</span>}
      <span className="upbar-gap" />
      {prev && prev.sheets.length > 0 && <button type="button" className="btn sm" onClick={() => setOpen(o => !o)}>자세히 {open ? '▴' : '▾'}</button>}
      {n > 0 && <button type="button" className="btn sm primary" disabled={busy} onClick={save}>저장 · {n}줄</button>}
      <button type="button" className="btn sm" disabled={busy && !!prev} onClick={onClose}>취소</button>
    </div>
    {open && prev && <>
      <table className="mtab shiptab mt-2"><thead><tr><th className="l">시트</th><th className="l">종류</th><th>머리 줄</th><th>줄</th><th className="l">분류</th><th className="l"></th></tr></thead>
        <tbody>{prev.sheets.map(s => <tr key={s.name} className={s.ok ? '' : 'dim'}>
          <td className="l" style={{ fontWeight: s.ok ? 700 : 400 }}>{s.name}</td><td className="l">{KIND[s.kind] || ''}</td><td>{s.hdr || ''}</td><td>{s.ok ? s.n : ''}</td>
          <td className="l dim">{(s.cats || []).join(' · ')}</td><td className="l dim">{skipText(s)}</td>
        </tr>)}</tbody></table>
      {ok.filter(s => pick[s.name]).map(s => <div key={s.name} className="mt-2">
        <div className="hint">{s.name} — {s.kind === 'iqc' ? `${s.mat}${s.unit ? ' · ' + s.unit : ''} · 항목 ${s.cols.length}개${s.n_spec ? ` · 상한 ${s.n_spec}개(머리 위 숫자 줄)` : ''}`
          : `항목 ${s.cols.length}개${s.cols.some(c => c[1].startsWith('x_')) ? ` · 대응표에 없는 항목 ${s.cols.filter(c => c[1].startsWith('x_')).length}개는 이름 그대로 새 항목` : ''}`}</div>
        <div className="flex flex-wrap gap-1 mt-1">{s.cols.map(c => <span key={c[1]} className="chip-tag" title={c[1]} style={c[1].startsWith('x_') ? { opacity: .7 } : undefined}>{c[0]}{s.spec && s.spec[c[1]] != null ? <span className="qcspec">≤{s.spec[c[1]]}</span> : null}</span>)}</div>
      </div>)}
      {prev.n_unknown > 0 && <div className="hint mt-2">실적(간트)에 없는 배치 {prev.n_unknown} — {prev.unknown.join(' · ')}{prev.n_unknown > prev.unknown.length ? ' …' : ''}</div>}
    </>}
  </CardBody></div>
}

function QualityTab({ showToast, hide, onChanged, year }) {   // props: showToast = 우측 하단 알림, hide = 사내 실적이라 예시를 감춘 자리, onChanged = 올린 뒤 화면 자료 다시 받기, year = 머리줄 연도
  const [sub, setSub] = useState('pqc')   // 지금 보고 있는 서브탭
  const [iqc, setIqc] = useState(null)    // 원재료 수입검사 데이터(아직 안 왔으면 null)
  const [gen, setGen] = useState(0)       // 올린 뒤 품질 화면을 다시 그린 횟수 — PqcTab 의 key(다시 받게)
  const [upFile, setUpFile] = useState(null)   // 탭 줄 '엑셀 올리기'로 고른 파일 — 있으면 탭 줄 아래 한 줄(QcUpload)
  const [info, setInfo] = useState(null)       // 설정(경로·지난번 고른 시트)·경로 상태·올린 기록·판 — 1분마다 다시 받는다(출하 탭과 같은 주기)
  const [path, setPath] = useState(null)       // 설정 › 파일 경로 입력칸(저장 전 · 처음 받은 값으로 채운다)
  const [busy, setBusy] = useState(false)
  const keepName = useRef(null)                // 올리기 전에 보던 수입검사 탭의 원재료 이름 — 열쇠가 바뀌어도(예시 cv10 → 엑셀 cph) 같은 원재료 탭으로
  const reload = useRef(null)                  // 품질 자료를 다시 받는 함수 — 1분 주기(처음 그린 때 만든 것)가 지금 보던 하위 탭을 보게 그릴 때마다 바꿔 둔다
  useEffect(() => { getIqc().then(setIqc).catch(() => {}) }, [gen])   // 화면이 처음 뜰 때(와 올린 뒤) IQC 데이터를 받아온다(실패해도 조용히 넘어감)
  // 수입검사 하위 탭은 자료가 정한다(/api/iqc 의 mats — 올린 엑셀의 IQC 시트마다 'IQC · CpH'·'IQC · HfCl4', 예시면 CV-10·MX-40). 기록이 없으면(사내 실적 · 올리기 전) 'IQC' 하나
  const mats = (iqc && iqc.mats) || []
  const subs = [['pqc', 'PQC (공정품질)'], ...(mats.length ? mats.map(m => ['iqc:' + m.k, 'IQC · ' + m.name]) : [['iqc', 'IQC']]), ['cfg', '설정']]   // [내부 이름, 화면 글자]
  const mat = mats.find(m => 'iqc:' + m.k === sub)
  // 품질 자료가 바뀌었으면(올렸거나 경로 파일을 다시 읽었으면) — 보던 하위 탭에 머문 채 품질 자료만 다시
  reload.current = () => { keepName.current = mat ? mat.name : null; resetPqcCache(); setIqc(null); setGen(g => g + 1); onChanged && onChanged() }
  // 설정·상태를 받으면 — 받아 둔 PQC 의 판(stamp)이 서버 판과 다르면(경로 파일을 다시 읽었다 · 다른 PC 에서 올렸다) 품질 자료를 다시 받는다
  const sync = j => { setInfo(j); setPath(x => x == null ? (j.cfg.path || '') : x)
    return loadPqc().then(p => { if (p && p.stamp != null && p.stamp !== j.stamp) reload.current() }).catch(() => {}) }
  useEffect(() => { let live = true
    const load = () => getQcCfg().then(j => { if (live) sync(j) }).catch(() => {})
    load(); const t = setInterval(load, 60000)
    return () => { live = false; clearInterval(t) } }, [])
  const onDone = () => { setUpFile(null); reload.current(); getQcCfg().then(sync).catch(() => {}) }   // 올린 뒤
  const saveCfg = () => { setBusy(true)
    qcCfg({ path: path || '' }).then(j => { showToast && showToast('품질 설정 저장', 'ok'); setPath(j.cfg.path || ''); return sync(j) })
      .catch(e => showToast && showToast('저장 실패', 'error', String(e.message || e))).finally(() => setBusy(false)) }
  const log = (info && info.log) || {}
  // 자료가 오기 전에 'IQC' 를 눌렀으면 첫 원재료로 · 올린 뒤 보던 원재료 탭이 없어졌으면 같은 이름의 탭(없으면 첫 원재료, 수입검사가 없으면 PQC)으로
  useEffect(() => { if (!iqc) return
    if (sub === 'iqc' && mats.length) setSub('iqc:' + mats[0].k)
    else if (sub.startsWith('iqc:') && !mat) { const m = mats.find(x => x.name === keepName.current) || mats[0]; setSub(m ? 'iqc:' + m.k : 'pqc') } }, [iqc])
  return (
    <div className="space-y-4">
      <div className="subtabs mb-2.5 flex flex-wrap gap-1.5">
        {/* 서브탭 버튼(k = 내부 이름, t = 화면에 보일 글자). 지금 탭만 노란 알약 · 오른쪽 끝에 올린 기록과 엑셀 올리기(출하 탭과 같다) */}
        {subs.map(([k, t]) => <button key={k} onClick={() => setSub(k)} className={cn('subtab rounded-lg px-4 py-2 text-[13px] font-semibold transition', sub === k ? 'on' : 'text-slate-500 hover:text-slate-700')}>{t}</button>)}
        <span className="ml-auto flex items-center gap-2">{log.at && <span className="hint">{log.file} · {log.at} · {log.n}줄</span>}<UploadBtn onPick={setUpFile} /></span>
      </div>
      {upFile && <QcUpload key={`${upFile.name}:${upFile.size}:${upFile.lastModified}`} file={upFile} showToast={showToast} onDone={onDone} onClose={() => setUpFile(null)} />}
      {/* 어느 서브탭이냐에 따라 아래 화면이 달라진다:
          설정(엑셀 경로 — 출하 › 설정과 같은 모양) / PQC 공정품질 화면 / IQC 인데 데이터가 아직이면 로딩 / 그 원재료의 검사표(key 로 원재료마다 고른 항목을 따로) / 기록 없음 */}
      {sub === 'cfg' ? <div className="card w-fit max-w-full"><CardBody>
          <div className="shcfg one">
            <div className="cfgsec">
              <div className="cfgsectit">엑셀</div>
              <label className="cfgrow" title="적어 두면 그 파일이 바뀔 때마다 다시 읽는다"><span className="cfglab">파일 경로<em>자동 갱신</em></span>
                <span className="cfgval path"><input type="text" className="txt" placeholder="예: \\server\share\품질분석.xlsx" value={path || ''} onChange={e => setPath(e.target.value)} /></span></label>
              <XlState s={info && info.state} />
              <div className="cfgrow cfgro"><span className="cfglab">읽는 시트</span>
                <span className="cfgval xlst wrap"><span title="경로 파일을 다시 읽을 때의 시트 — 엑셀 올리기에서 고른 것">{info && info.cfg.sheets.length ? info.cfg.sheets.join(' · ') : 'PQC·IQC 시트 전부'}</span></span></div>
            </div>
          </div>
          <div className="setbtns"><button type="button" className="btn primary" disabled={busy || !info} onClick={saveCfg}>설정 저장</button></div>
        </CardBody></div>
        : sub === 'pqc' ? <PqcTab key={gen} showToast={showToast} hide={hide} year={year} />
        : !iqc ? <div className="flex items-center justify-center py-20 text-sm text-slate-400"><div className="mr-3 size-5 animate-spin rounded-full border-2 border-primary-200 border-t-primary-600" />IQC 데이터 불러오는 중...</div>
        : mat ? <QcPanel key={mat.k} data={mat} title={'IQC · ' + mat.name} unit={mat.unit} />
        : <div className="card"><CardBody><div className="hint">수입검사 기록 없음</div></CardBody></div>}
    </div>
  )
}

/* 품질 데이터 탭의 'PQC(공정품질)' 서브탭 본체. getPqc로 합성·정제 각 단계(분류)의 분석값을 받아와
 * 표로 보여주고, 분류·컬럼을 골라서 아래에 관리도(SPC) 그래프를 그린다. */
function PqcTab({ showToast, hide, year }) {   // props: showToast = 우측 하단 알림 띄우기, hide = 예시를 감춘 자리(시연 단추를 안 그린다), year = 머리줄 연도(처음 고른 해)
  const [data, setData] = useState(null)   // 서버에서 받은 PQC 데이터
  const [err, setErr] = useState('')       // 불러오기 실패 메시지
  const [q, setQ] = useState('')           // 검색어
  const [yr, setYr] = useState(year ? String(year) : 'all')   // 해 — 배치번호 앞 두 자리(26#34 → 2026). 처음은 머리줄 연도(현장 2026-10-28: "26년 25년도 나누어 주고")
  const [, setUpdated] = useState(0)// '분석값 업데이트' 버튼을 몇 번 눌렀는지(데모용 카운터)
  const [sel, setSel] = useState(['assay', 'resid_a', 'imp_d_1', 'imp_d_2', 'imp_z_1', 'imp_z_2'])   // 관리도로 볼 분석항목(처음 선택값)
  const [pickOpen, setPickOpen] = useState(false)   // 분석 항목 고르기를 펼쳤는지 — 평소에는 접는다(고른 항목은 아래 관리도가 이미 보여 준다)
  const [recent, setRecent] = useState(50) // 관리도에 쓸 최근 건수
  const [catSel, setCatSel] = useState('all')   // 분석결과 추세에서 볼 분류(공정 분석지점 — 합성/Pre/1·2·3차 정제)
  const [lim, setLim] = useSpcLimits('pqc')     // 컬럼별 관리한계(UCL/LCL) 사용자 설정
  const [limOpen, setLimOpen] = useState(false) // 관리한계 설정 표를 펼쳤는지
  const [ruleOpen, setRuleOpen] = useState(false)// '관리선'(관리도 보는 법) 설명을 펼쳤는지
  useEffect(() => { loadPqc().then(setData).catch(e => setErr(e.message || 'load')) }, [])   // 화면이 처음 뜰 때 PQC 데이터를 받아온다 — 머리줄 SPC 경보·배치 리포트와 같은 캐시(탭을 오갈 때마다 수 MB 를 다시 받지 않는다 · 올리면 `resetPqcCache`)

  const allRows = data ? data.rows : []       // 분석 결과 줄 전체(아직 안 왔으면 빈 목록)
  const years = useMemo(() => [...new Set(allRows.map(r => yearOfBatch(r.batchNo)).filter(Boolean))].sort((a, b2) => b2 - a), [allRows])   // 자료에 있는 해(최근 해 먼저)
  useEffect(() => { if (data && yr !== 'all' && !years.includes(+yr)) setYr(years.length ? String(years[0]) : 'all') }, [data])   // 머리줄 연도의 줄이 없으면 자료의 최근 해로
  const rows = useMemo(() => yr === 'all' ? allRows : allRows.filter(r => yearOfBatch(r.batchNo) === +yr), [allRows, yr])   // 고른 해의 줄만 — 표·관리도·분류 칩 전부
  // 분석항목 = **모든 항목**(옛 7 + 사내 품질 시트 원천 칸 11). 주요 6항목(합산)만 보는 곳은 배치 리포트 분석값 표다
  //   (현장: "품질 데이터에서 보는 건 과거처럼 많은 것, 배치 리포트에서만 주요 분석값")
  const channels = data ? data.channels : []
  const chColor = (k, i) => PQC_CHC[k] || QC_PAL[i % QC_PAL.length]
  const digits = k => k === 'apha' ? 1 : 4
  const cats = data ? (data.cats || []) : []  // 분류(공정 분석지점) 목록
  const catStd = {}; rows.forEach(r => { if (r.cat_std && !catStd[r.cat]) catStd[r.cat] = r.cat_std })   // 엑셀 글자 → 표준 분류(색 찾기)
  const catRows = useMemo(() => catSel === 'all' ? rows : rows.filter(r => r.cat === catSel), [rows, catSel])   // 추세는 선택한 분류만(r = 분석결과 한 줄). '전체'면 거르지 않음
  // 컬럼 k의 관리도 점 목록 = 최근 N건을 오래된 순으로(배치는 마우스 줄에) — 같은 입력이면 같은 목록(관리도 상자가 다시 안 그려지게)
  const ptsAll = useMemo(() => { const m = {}; const rs = catRows.slice(0, recent).slice().reverse(); channels.forEach(c => { m[c.k] = rs.map(r => ({ label: ('' + (r.date || '')).slice(5), v: r[c.k], batch: r.batchNo })) }); return m }, [catRows, recent, channels])
  const ptsOf = k => ptsAll[k] || []
  // 검색어가 있으면 배치번호·분류·정제기 중 하나라도 걸리는 줄만
  const filtered = useMemo(() => q.trim() ? rows.filter(r => (r.batchNo + ' ' + r.cat + ' ' + r.tank).toLowerCase().includes(q.trim().toLowerCase())) : rows, [rows, q])
  const pg = usePaged(filtered, { name: 'pqc', key: q + '|' + yr })   // 한 화면 쪽 — 전에는 안쪽 스크롤 상자에 앞 200줄
  const toggle = k => setSel(s => s.includes(k) ? s.filter(x => x !== k) : [...s, k])   // 항목 칩 누르면 선택/해제 뒤집기
  // 표를 CSV 파일로 내려받기
  const exportCSV = () => {
    const cols = ['idx', 'batchNo', 'cat', 'tank', 'detail', 'date', ...channels.map(c => c.k)]   // 내보낼 컬럼 순서 — 화면 표와 같다
    const head = ['idx', 'batchNo', 'cat', 'tank', 'detail', 'date', ...channels.map(c => c.name)]
    const csv = [head.join(','), ...filtered.map(r => cols.map(c => `"${r[c] ?? ''}"`).join(','))].join('\n')   // 머리글 한 줄 + 데이터 줄들
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })); a.download = 'pqc_export.csv'; a.click()   // 보이지 않는 링크를 만들어 클릭 = 다운로드
  }
  const fmt = (v, d = 4) => v == null ? '–' : (+v).toFixed(d)   // 값이 없으면 '–', 있으면 소수 d자리까지

  if (err) return <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">PQC 데이터 불러오기 실패: {err}</div>   // 불러오기 실패면 오류 카드만
  if (!data) return <div className="flex items-center justify-center py-20 text-sm text-slate-400"><div className="mr-3 size-5 animate-spin rounded-full border-2 border-primary-200 border-t-primary-600" />품질 데이터 불러오는 중...</div>   // 아직 데이터가 안 왔으면 로딩만

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-2.5">
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-800"><span className="inline-block size-2 rounded-full bg-primary-600" />PQC 분석 결과 ({filtered.length}건)</h3>
          <div className="flex items-center gap-2">
            {/* 해 — 배치번호 앞 두 자리로 가른다(26#… = 2026). 자료에 해가 둘 이상일 때만 칩이 선다 */}
            {years.length > 1 && <div className="sdpick mr-1" style={{ margin: 0 }}>{years.map(y => <button key={y} type="button" className={'evq' + (yr === String(y) ? ' on' : '')} onClick={() => setYr(String(y))}>{y}년</button>)}
              <button type="button" className={'evq' + (yr === 'all' ? ' on' : '')} onClick={() => setYr('all')}>전체</button></div>}
            <input value={q} onChange={e => setQ(e.target.value)} placeholder={V.mk("배치·분류·정제기 검색")} className="w-64 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
            {!hide && !(data && data.real) && <button onClick={() => { setUpdated(u => u + 1); showToast && showToast('PQC 분석값 업데이트', 'ok', `최신 분석 결과 ${rows.length}건 반영`) }} className="rounded-xl border border-primary-200 bg-primary-50 px-3.5 py-2 text-sm font-semibold text-primary-700 hover:bg-primary-100" title="분석값이 갱신되면 우측 하단에 알림(toast) 표시 — 데모"><Bell className="inline size-3.5 align-[-0.15em]" aria-hidden="true" /> 분석값 업데이트</button>}
            <button onClick={exportCSV} className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">Excel 내보내기</button>
          </div>
        </div>
        <div className="qcscroll overflow-x-auto" ref={pg.ref}>
          {/* 항목이 18칸이라 표가 칸 폭보다 넓다 — 칸에 맞춰 줄이면 앞쪽 칸(분류 칩·배치·정제기)이 한 글자씩 꺾였다. 제 폭대로 서고 가로로 넘긴다 */}
          <table className="w-max min-w-full whitespace-nowrap border-collapse text-left text-[12.5px]">
            <thead className="sticky top-0 z-10 bg-slate-100/90 backdrop-blur">
              <tr className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="px-3 py-2">분류</th><th className="px-3 py-2">BATCH NO</th><th className="px-3 py-2">{V.mk('정제기')}</th><th className="px-3 py-2">세부사항</th><th className="px-3 py-2">분석일</th>
                {channels.map(c => <th key={c.k} className="whitespace-nowrap border-l border-slate-200 px-3 py-2 text-right normal-case">{c.name}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {/* 이 쪽의 줄만 그린다(r = 분석결과 한 줄). 없으면 안내문 */}
              {filtered.length ? pg.rows.map(r => (
                <tr key={r.idx} className="hover:bg-primary-50/30">
                  <td className="px-3 py-1.5"><span className="chip-tag inline-block rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ '--chip': (PQC_CAT_C[r.cat_std || r.cat] || PQC_CAT_C[r.cat]) || '#94a3b8' }}>{r.cat}</span></td>
                  <td className="px-3 py-1.5 font-mono font-bold text-slate-700">{r.batchNo}</td>
                  <td className="px-3 py-1.5 font-mono text-xs text-slate-500">{r.tank}</td>
                  <td className="max-w-[160px] truncate px-3 py-1.5 text-xs text-slate-500" title={r.detail}>{r.detail || '–'}</td>
                  <td className="px-3 py-1.5 font-mono text-xs text-slate-500">{r.date}</td>
                  {channels.map(c => <td key={c.k} className="border-l border-slate-100 px-3 py-1.5 text-right font-mono text-xs">{fmt(r[c.k], digits(c.k))}</td>)}
                </tr>
              )) : <tr><td colSpan={5 + channels.length} className="py-8 text-center text-slate-400">{rows.length ? '검색 결과 없음' : '기록 없음'}</td></tr>}
            </tbody>
          </table>
        </div>
        {pg.bar && <div className="-mt-1 px-3 pb-3">{pg.bar}</div>}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold text-slate-800">분석 결과 추세 <span className="text-[12px] font-normal text-slate-400">{catSel === 'all' ? '전체' : catSel} · 최근 {recent}건 · {sel.length}개</span></h3>
          <div className="flex items-center gap-3 text-[12px]">
            {/* 관리도에 쓸 최근 건수 선택(n = 건수) */}
            <select value={recent} onChange={e => setRecent(+e.target.value)} className="inp">{[30, 50, 80, 120].map(n => <option key={n} value={n}>최근 {n}개</option>)}</select>
            <button onClick={() => setLimOpen(o => !o)} className={cn('rounded-lg border px-2 py-1', limOpen ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-slate-200 hover:bg-slate-50')}>관리한계 설정</button>
            {/* 한 버튼으로 전체선택 ↔ 해제를 오간다(이미 다 골라져 있으면 해제) */}
            <button onClick={() => setSel(sel.length === channels.length ? [] : channels.map(c => c.k))} className="rounded-lg border border-slate-200 px-2 py-1 hover:bg-slate-50">{sel.length === channels.length ? '해제' : '컬럼 전체'}</button>
            {/* 관리선 = 관리도 보는 법(경보 규칙) 설명을 펼치는 버튼 */}
            <button onClick={() => setRuleOpen(o => !o)} className={cn('rounded-lg border px-2 py-1', ruleOpen ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-slate-200 hover:bg-slate-50')}>관리선</button>
          </div>
        </div>
        {/* 분류(공정 분석지점) 선택 — 각 분류마다 그 시점의 분석값 세트 */}
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[12px] font-bold text-slate-500">분류</span>
          <button onClick={() => setCatSel('all')} className={cn('chip-tag rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition', catSel === 'all' ? 'shadow-sm' : 'opacity-45 hover:opacity-80')} style={{ '--chip': 'var(--ink-2)' }}>전체</button>
          {/* 분류 칩(c = 분류 이름 · 예: 'FP 합성', '1차 정제 본류'). 선택된 것만 그 분류 색으로 칠한다 */}
          {cats.map(c => { const on = catSel === c; return (   // on = 지금 선택된 분류인지
            <button key={c} onClick={() => setCatSel(c)} className={cn('chip-tag rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition',
                on ? 'shadow-sm' : 'opacity-45 hover:opacity-80')}
              style={{ '--chip': PQC_CAT_C[(catStd[c] || c)] || 'var(--blue)' }}>{c}</button>
          ) })}
          {/* 분석 항목 고르기 — 이 줄 끝의 단추 하나(평소 접힘). 펼칠 때만 아래에 항목 칩 줄이 선다(현장: "아래 한 줄 차지할 필요는 없다") */}
          <span className="mx-1 h-4 w-px bg-slate-200" />
          <button type="button" className="pqc-pick" onClick={() => setPickOpen(o => !o)} aria-expanded={pickOpen}>{pickOpen ? '분석 항목 접기 ▴' : `분석 항목 ${sel.length}개 · 바꾸기 ▾`}</button>
        </div>
        {/* 항목은 분류에 딸린 줄이다 — 같은 크기·모양으로 나란히 두면 어느 쪽이 상위인지 안 보인다.
            한 칸 들여쓰고 왼쪽에 세로 줄을 세워 '위 줄에 매달렸다'고 말한다. */}
        {/* 평소에는 접어 둔다 — 고른 항목은 아래 관리도가 이미 보여 주고, 고른 것·안 고른 것을 늘 늘어놓을 필요는 없다(현장).
            위 줄 끝 '바꾸기'를 누를 때만 이 줄이 서서 전 항목 칩을 켜고 끈다 */}
        {pickOpen && <div className="chip-sub mb-3 flex flex-wrap items-center gap-1">
          <span className="chip-sub-lab">분석 항목</span>
          {channels.map(c => { const on = sel.includes(c.k); return (   // on = 지금 선택돼 있는지 — 누르면 아래 관리도에 나타나거나 사라진다
            <button key={c.k} onClick={() => toggle(c.k)} className={cn('chip-tag chip-mini inline-flex items-center transition', on ? 'on' : 'off')} style={{ '--chip': chColor(c.k, channels.indexOf(c)) }}>
              {c.name}
            </button>
          ) })}
        </div>}
        {/* '관리선' 버튼 → 설명 모달 · '관리한계 설정' 버튼 → 아래 설정 표 */}
        {ruleOpen && <SpcRuleModal recent={recent} onClose={() => setRuleOpen(false)} />}
        {limOpen && <SpcLimitEditor chans={channels} sel={sel} ptsOf={ptsOf} lim={lim} onChange={setLim} />}
        {/* 고른 항목도 있고 그 분류의 데이터도 있어야 관리도를 그린다. 아니면 상황에 맞는 안내문 */}
        {/* 한 줄 6장 · 낮은 판형 — 표와 함께 한 화면에(고른 항목이 6개를 넘으면 다음 줄) */}
        {sel.length && catRows.length ? <div className="grid grid-cols-1 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {sel.map(k => { const ch = channels.find(c => c.k === k); if (!ch) return null   // k = 항목 이름 / 데이터에 없는 항목이면 건너뜀
            const L = lim[k] || {}   // 이 컬럼에 사용자가 넣은 관리한계(없으면 자동 ±3σ)
            return <SpcBox key={k} title={ch.name} pts={ptsOf(k)} ucl={L.ucl} lcl={L.lcl} fmt={k === 'apha' ? fmt1 : fmt4} h={120} /> })}
        </div> : <div className="py-12 text-center text-sm text-slate-400">{!catRows.length ? '분석값 없음' : '선택한 컬럼 없음'}</div>}
      </div>
    </div>
  )
}
// ════════ [10] 제품(완제품) 재고 — 원재료 재고 탭의 '제품 재고' 서브탭 ════════
// 데이터 출처 = 백엔드 CSV(data/product_stock.csv → HISTORY.product_stock).
/* 원재료 재고 탭 안의 '제품 재고' 서브탭. 완제품(출하 대기 중인 제품)의 재고량·안전재고·신호등을
 * 표로 보여준다. ps는 H.product_stock을 그대로 받는다. */
// 제품 재고 흐름 표 — 달마다 기초 + 생산 − 출하 = 기말. 출하 엑셀을 올렸으면 **캔 재고(월말에 충진됐고 아직 안 나간 캔의 kg 합)와 차이(기말 − 캔 재고)** 두 칸이 더 선다
//   (재고 대사 — 현장 2026-10-28: "대시보드 재고랑 출하 재고랑 맞는지"). 차이가 크면 생산을 적은 값(배치별·일자별)과 실제 충진 캔이 어긋난 달이다.
function ProductFlowTable({ flow }) {
  const kg = v => (v || v === 0 ? Math.round(v).toLocaleString() : '')
  const td = { padding: '3px 8px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }
  const can = (flow || []).some(r => r.can_stock != null)
  return <div style={{ overflowX: 'auto' }}>
    <table className="t" style={{ fontSize: 12.5 }}>
      <thead><tr><th style={{ textAlign: 'left' }}>월</th><th>기초</th><th>생산</th><th>출하</th><th>기말</th>{can && <th title="월말(이번 달은 오늘)에 충진됐고 아직 안 나간 캔의 충전량 합 — 출하 엑셀">캔 재고</th>}{can && <th title="기말 − 캔 재고">차이</th>}<th style={{ textAlign: 'left' }}>구분</th></tr></thead>
      <tbody>{(flow || []).map(r => (
        <tr key={r.m} style={{ opacity: r.past || r.cur ? 1 : 0.6 }}>
          <td style={{ textAlign: 'left', fontWeight: r.cur ? 700 : 500 }}>{r.label}{r.cur ? ' (이번 달)' : ''}</td>
          <td style={td}>{kg(r.begin)}</td>
          <td style={{ ...td, color: 'var(--good)' }}>{r.made ? '+' + kg(r.made) : ''}</td>
          <td style={{ ...td, color: 'var(--bad)' }}>{r.sold ? '−' + kg(r.sold) : ''}</td>
          <td style={{ ...td, fontWeight: 700, color: r.short ? 'var(--bad)' : 'inherit' }}>{kg(r.end)}</td>
          {can && <td style={td}>{r.can_stock == null ? '' : kg(r.can_stock)}</td>}
          {can && <td style={{ ...td, fontWeight: 700, color: r.diff == null ? undefined : Math.abs(r.diff) > 25 ? 'var(--bad)' : 'var(--good)' }}>{r.diff == null ? '' : (r.diff > 0 ? '+' : '') + kg(r.diff)}</td>}
          <td style={{ textAlign: 'left', color: 'var(--silver)' }}>{r.past || r.cur ? '실적' : '계획'}{r.short ? ' · 출하를 못 맞춤' : ''}</td>
        </tr>))}</tbody>
    </table>
  </div>
}
function ProductStockSection({ ps }) {   // props: ps = 제품 재고 데이터(총량 + 제품별 줄 목록)
  if (!ps || !ps.rows) return <div className="card" style={{ color: 'var(--mute)' }}>제품 재고 데이터 없음</div>   // 데이터가 없으면 안내 카드만 그리고 끝
  // **실데이터 모드 — 재고는 설정 > 생산 실적에서 계산한다.** 사내 MES 에는 제품 재고 표가 없고,
  //   전년 이월 + 생산 − 출하가 곧 재고다. CSV 표(제품·안전재고·입출고 날짜)를 그대로 보여 주면
  //   있지도 않은 값이 실측처럼 선다. 달마다의 흐름을 표로 두어 '왜 이 숫자인가'가 보이게 한다.
  if (ps.computed) {
    const kg = v => (v || v === 0 ? Math.round(v).toLocaleString() : '')
    return (
      <div className="card">
        <h2>제품 재고 <span style={{ fontWeight: 400, color: 'var(--silver)', fontSize: 12 }}>— {ps.year}년</span></h2>
        <p className="hint" style={{ margin: '2px 0 8px' }}>지금 재고 <b style={{ color: 'var(--ink)', fontSize: 15 }}>{kg(ps.total_kg)} kg</b>
          {ps.begin_src === '없음' && <> · <b style={{ color: 'var(--warn)' }}>전년 이월 재고 미입력</b></>}</p>
        <ProductFlowTable flow={ps.flow} />
      </div>
    )
  }
  const low = ps.rows.filter(r => r.light !== 'green').length   // 신호등이 초록이 아닌 제품 수 = 안전재고 주의 품목 개수(r = 제품 한 줄)
  return (
    <div className="card">
      <h2>제품 재고 현황 <span style={{ fontWeight: 400, color: 'var(--silver)', fontSize: 12 }}>— <SigDot c="red" />안전재고 절반 미만 · <SigDot c="amber" />안전재고 미달 · <SigDot c="green" />양호</span></h2>
      {/* 주의 품목이 하나라도 있으면 빨간 글씨로 몇 종인지, 없으면 '정상'으로 표시 */}
      <p className="hint" style={{ margin: '2px 0 8px' }}>총 보유 <b style={{ color: 'var(--ink)' }}>{ps.total_kg.toLocaleString()} kg</b> · 제품 {ps.rows.length}종{low > 0 ? <> · <b style={{ color: 'var(--bad)' }}>{low}종 안전재고 주의</b></> : ' · 정상'}</p>
      <table className="t"><tbody>
        <tr><th style={{ textAlign: 'left' }}>제품</th><th style={{ textAlign: 'left' }}>등급/형태</th><th>현재고</th><th>안전재고</th><th>신호등</th><th>최근 입고</th><th>최근 출고</th><th style={{ textAlign: 'left' }}>보관/비고</th></tr>
        {/* 제품을 한 줄씩(r = 제품 한 종류). 앞의 동그라미 색 = 재고 신호등(빨강 부족 / 노랑 주의 / 초록 양호) */}
        {ps.rows.map((r, i) => (
          <tr key={i}>
            <td style={{ textAlign: 'left' }}><span className="dot" style={{ background: DOTC[r.light] }} /><b style={{ color: 'var(--ink)' }}>{r.product}</b></td>
            <td style={{ textAlign: 'left', color: 'var(--pewter)' }}>{r.grade}</td>
            <td style={{ fontWeight: 600 }}>{r.stock_kg.toLocaleString()} kg</td>
            <td style={{ color: 'var(--silver)' }}>{r.safety_kg.toLocaleString()} kg</td>
            <td>{light(r.light)}</td>
            <td style={{ color: 'var(--good)' }}>{r.last_in} · +{r.last_in_kg}kg</td>
            <td style={{ color: 'var(--bad)' }}>{r.last_out} · −{r.last_out_kg}kg</td>
            <td style={{ textAlign: 'left', color: 'var(--silver)' }}>{r.location}{r.note && r.note !== '정상' ? ` · ${r.note}` : ''}</td>
          </tr>
        ))}
      </tbody></table>
      {/* 예시 재고표라도 출하 엑셀을 올렸으면 달마다의 흐름과 캔 재고 대사 표를 아래에 — 참고 */}
      {ps.flow && <div style={{ marginTop: 10 }}><div className="hint" style={{ marginBottom: 4 }}>{ps.year}년 흐름 · 캔 재고 대사</div><ProductFlowTable flow={ps.flow} /></div>}
    </div>
  )
}
// ════════ [11] 배치별 원재료 투입(BOM) — 원재료 재고 탭의 'BOM' 서브탭 ════════
/* 배치마다 원재료가 서로 다른 시점에 들어간다 — 1번 배치의 두 번째 재료를 넣는 사이
 * 2번 배치는 첫 재료를 넣는 식. 그래서 배치 행을 먼저 만들고, 표의 원재료 칸을 눌러
 * 팝업에서 한 건씩 채운다. 표에는 무게·투입일만 보이고 Lot·제조사·온습도는 팝업에 있다.
 * 제조사는 데이터분석 탭 '제조사별 비교'가 이 기록을 읽으므로 후보가 여럿인 재료만 고르게 한다. */
// props: refreshWh = 재고를 다시 불러오는 함수, showToast = 알림
// BOM은 **라인(A/B)별로 한 줄**이다 — 한 배치가 A·B 두 라인으로 갈라져 각각 원재료를 받는다.
//   그래서 68A 다음은 68B고, 68B 다음이 69A다. 번호만 +1 하면 B라인 줄이 통째로 빠진다.
//   목록의 첫 줄(최신)이 아니라 **전체에서 가장 큰 (번호, 라인)**을 기준으로 삼는다 — 사람이
//   지난 배치를 뒤늦게 추가하면 첫 줄이 최신이 아닐 수 있다.
const nextBno = rows => {
  let best = null
  ;(rows || []).forEach(r => {
    const m = /#(\d+)\s*([AB])?$/.exec(String(r.batchNo || ''))
    if (!m) return
    const k = +m[1] * 2 + (m[2] === 'B' ? 1 : 0)
    if (!best || k > best.k) best = { k, num: +m[1], line: m[2] || 'A' }
  })
  if (!best) return `${V.byy()}#66A`
  return best.line === 'A' ? `${V.byy()}#${best.num}B` : `${V.byy()}#${best.num + 1}A`
}
function BomSection({ refreshWh, showToast }) {
  const [data, setData] = useState(null)   // 서버에서 받은 BOM 목록(+원재료·표준량·제조사 후보)
  const [q, setQ] = useState('')           // 배치번호 검색어
  const [newBno, setNewBno] = useState('') // '배치 행 추가' 입력칸
  const [edit, setEdit] = useState(null)   // 배치번호를 고치는 중인 행 {from, to}
  const [pop, setPop] = useState(null)     // 열려 있는 투입 팝업 {batchNo, mat, lots:[{maker,lot,kg}], at}
  const [busy, setBusy] = useState(false)
  useEffect(() => { getBom().then(d => { setData(d); setNewBno(nextBno(d.rows)) }).catch(() => {}) }, [])
  const rows = data ? data.rows : [], mats = data ? data.mats : [], std = data ? data.std : {}
  const makers = (data && data.makers) || {}
  // 표에 보이는 것 전부가 검색 대상 — 배치번호뿐 아니라 Lot·제조사·원재료명·무게·투입일시로도 찾는다.
  //   (Lot 하나가 어느 배치에 들어갔는지 거꾸로 추적하는 게 실제로 가장 자주 하는 일이다)
  const hay = r => [r.batchNo, ...Object.entries(r.materials || {}).flatMap(([m, ls]) =>
    [m, ...ls.flatMap(l => [l.lot, l.maker, l.kg, (l.at || '').replace('T', ' ')])])].join(' ').toLowerCase()
  const filtered = q.trim() ? rows.filter(r => hay(r).includes(q.trim().toLowerCase())) : rows
  const pg = usePaged(filtered, { name: 'bom', key: q })   // 한 화면 쪽 — 전에는 앞 80줄만 그렸다

  // 실명으로 견주면 마스킹이 켜진 화면에서 어긋난다 — 서버가 내려준 이름도 함께 가려져 오기 때문이다.
  //   (그대로 두면 SV-90에도 Lot을 강제했다.)
  const isMat = (m, real) => m === real || m === V.mk(real)
  const needLot = m => !isMat(m, 'SV-90')                  // 용매는 Lot 없이 무게만 적는다
  const pickMaker = m => (makers[m] || []).length > 1      // 제조사 후보가 2곳 이상인 재료만 선택칸을 보여준다
  const nowLocal = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}` }
  const fmtAt = at => at ? String(at).replace('T', ' ').slice(5, 16) : ''   // '2026-08-02T09:30' → '08-02 09:30'
  const lotSum = lots => Math.round(lots.reduce((s, l) => s + (+l.kg || 0), 0) * 10) / 10

  // 칸 클릭 → 팝업. 이미 값이 있으면 그 Lot들을 채워서 연다(다시 저장 = 통째로 교체 수정)
  const openCell = (r, m) => {
    const ls = r.materials[m] || []
    const mk0 = (makers[m] || [])[0] || ''
    // 한 번의 투입에 Lot 여러 개가 다른 무게로 들어갈 수 있다 → Lot 줄 목록으로 연다
    const lots = ls.length ? ls.map(l => ({ maker: l.maker || mk0, lot: l.lot || '', kg: l.kg }))
      : [{ maker: mk0, lot: '', kg: std[m] || '' }]
    const f = ls[0] || {}
    setPop({ batchNo: r.batchNo, mat: m, isNew: !ls.length, lots, at: f.at || nowLocal() })
  }
  const setLot = (i, patch) => setPop(p => ({ ...p, lots: p.lots.map((l, j) => j === i ? { ...l, ...patch } : l) }))
  const savePop = async () => {
    if (!pop || busy) return
    if (pop.lots.some(l => !(+l.kg > 0))) { showToast && showToast('무게 입력 필요', 'error', '모든 Lot 줄에 무게 입력'); return }
    if (needLot(pop.mat) && pop.lots.some(l => !(l.lot || '').trim())) { showToast && showToast('Lot 번호 입력 필요', 'error', `${pop.mat} 의 Lot이 비어 있음`); return }
    setBusy(true)
    try {
      const lots = pop.lots.map(l => ({ lot: needLot(pop.mat) ? l.lot.trim() : '', kg: +l.kg,
        maker: (makers[pop.mat] || [])[0] ? (pickMaker(pop.mat) ? l.maker : makers[pop.mat][0]) : '' }))
      const res = await addBomItem({ batchNo: pop.batchNo, mat: pop.mat, lots, at: pop.at || '' })
      setData(d => ({ ...d, rows: res.bom.rows }))
      const saved = pop, total = lotSum(pop.lots); setPop(null); setBusy(false)
      if (res.stocked) { if (refreshWh) await refreshWh(); showToast && showToast(`${saved.batchNo} · ${saved.mat} 투입 등록`, 'ok', `${total}kg 출고 (${lots.length}개 Lot) — 재고 차감 반영`) }
      else showToast && showToast(`${saved.batchNo} · ${saved.mat} 저장`, 'ok', '기존 기록 교체 — 재고 변동 없음')
    } catch { setBusy(false); showToast && showToast('저장 실패', 'error') }
  }
  // 잘못 만든 배치 행 삭제 — 그 배치의 투입 기록 전부 + 차감했던 재고도 복구(서버가 출고 기록을 지움)
  const delRow = async r => {
    if (busy) return
    const nMat = Object.keys(r.materials || {}).length
    if (!window.confirm(`${r.batchNo} 행을 삭제하시겠습니까?` + (nMat ? `\n등록된 원재료 ${nMat}종의 투입 기록이 지워지고, 차감된 재고는 복구됩니다.` : ''))) return
    setBusy(true)
    try {
      const res = await delBomRow(r.batchNo)
      setData(d => ({ ...d, rows: res.bom.rows }))
      setBusy(false)
      if (res.restored && refreshWh) await refreshWh()
      showToast && showToast(`${r.batchNo} 행 삭제`, 'ok', res.restored ? '차감됐던 재고 복구 반영' : '재고 변동 없음')
    } catch { setBusy(false); showToast && showToast('삭제 실패', 'error') }
  }
  // 배치 행만 먼저 추가 — 원재료는 이후 칸을 눌러 하나씩
  // 번호를 잘못 적었을 때 — 지웠다 다시 만들면 투입 기록이 함께 날아가므로 이름만 바꾸는 길을 둔다
  const saveRename = async () => {
    if (!edit || busy) return
    const to = (edit.to || '').trim()
    if (!to || to === edit.from) { setEdit(null); return }
    setBusy(true)
    try {
      const res = await renameBomRow(edit.from, to)
      if (!res.ok) { showToast && showToast('배치번호 변경 안 됨', 'error', res.why || ''); setBusy(false); return }
      setData(d => ({ ...d, rows: res.bom.rows }))
      setNewBno(nextBno(res.bom.rows))
      setEdit(null); setBusy(false)
      showToast && showToast(`${edit.from} → ${to}`, 'ok', `투입 기록 ${res.moved}건을 그대로 옮겼습니다`)
    } catch { setBusy(false); showToast && showToast('배치번호 변경 실패', 'error') }
  }

  const addBatchRow = async () => {
    const bno = newBno.trim().toUpperCase()   // 번호는 대문자로 통일
    if (!bno || busy) return
    setBusy(true)
    try {
      const res = await addBomItem({ batchNo: bno, mat: '' })
      setData(d => ({ ...d, rows: res.bom.rows }))
      setNewBno(nextBno(res.bom.rows))
      setBusy(false); showToast && showToast(`${bno} 행 추가`, 'ok', '원재료 칸을 선택해 투입 내역을 입력합니다')
    } catch { setBusy(false); showToast && showToast('배치 추가 실패', 'error') }
  }

  const inputCls = "w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-[13px] focus:outline-none focus:ring-2 focus:ring-primary-500"
  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0 }}>배치별 원재료 투입</h2>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '10px 0', flexWrap: 'wrap', gap: 8 }}>
        <div className="flex items-center gap-2">
          <input value={newBno} onChange={e => setNewBno(e.target.value)} placeholder={V.byy() + '#75'}
            style={{ width: 120, padding: '8px 10px' }} className="rounded-lg border border-slate-300 bg-white font-mono text-[13px] focus:outline-none focus:ring-2 focus:ring-primary-500" />
          <button className="btn primary" onClick={addBatchRow} disabled={busy}>+ 배치 행 추가</button>
        </div>
        <div className="flex items-center gap-3">
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="배치·Lot·제조사·날짜 검색"
            style={{ width: 330, padding: '8px 10px' }} className="rounded-lg border border-slate-300 bg-white text-[13px] focus:outline-none focus:ring-2 focus:ring-primary-500" />
          <span className="hint">{filtered.length}건</span>
        </div>
      </div>

      {!data ? <div className="hint">불러오는 중…</div> :
        <><div style={{ overflowX: 'auto' }} ref={pg.ref}>
          <table className="t bom" style={{ fontSize: 13.5 }}>
            <thead><tr><th>BATCH</th>{mats.map(m => <th key={m} style={{ textAlign: 'left' }}>{m}</th>)}</tr></thead>
            <tbody>
              {pg.rows.map(r => (
                <tr key={r.batchNo + r.num} className="matrow" style={r.fresh ? { background: 'var(--good-bg)' } : null}>
                  <td style={{ fontWeight: 600, fontFamily: 'var(--mono)', textAlign: 'left', whiteSpace: 'nowrap' }}>
                    {/* 번호를 눌러 고친다 — 지웠다 다시 만들면 그 배치의 투입 기록이 함께 날아간다 */}
                    {edit && edit.from === r.batchNo
                      ? <input autoFocus value={edit.to} onChange={e => setEdit({ ...edit, to: e.target.value })}
                          onKeyDown={e => { if (e.key === 'Enter') saveRename(); if (e.key === 'Escape') setEdit(null) }}
                          onBlur={saveRename} style={{ width: 96, padding: '2px 6px' }}
                          className="rounded border border-primary-400 bg-white font-mono text-[13px] focus:outline-none focus:ring-2 focus:ring-primary-500" />
                      : <button onClick={() => setEdit({ from: r.batchNo, to: r.batchNo })} title="눌러서 배치번호 수정"
                          className="rounded px-1 font-mono hover:bg-primary-50 hover:ring-1 hover:ring-primary-200">{r.batchNo}</button>}
                    {r.fresh && <span style={{ marginLeft: 5, fontSize: 9, background: 'var(--good-bg)', color: 'var(--good)', borderRadius: 4, padding: '0 4px' }}>신규</span>}
                    {/* 잘못 만든 행 되돌리기 — 직접 추가한(신규) 행에만. 더미 시드 행은 못 지우게 */}
                    {r.fresh ? <button onClick={() => delRow(r)} title="이 배치 행 삭제 (투입 기록·재고 차감 복구)"
                      className="ml-1 rounded-full px-1 text-[11px] text-slate-300 hover:bg-rose-50 hover:text-rose-500">✕</button> : null}</td>
                  {mats.map(m => {   // m = 원재료 한 종류. 칸 = 그 배치·그 재료의 투입 기록(무게+투입일)
                    const ls = r.materials[m] || []
                    const kg = Math.round(ls.reduce((sum, l) => sum + (+l.kg || 0), 0) * 10) / 10
                    const at = (ls.find(l => l.at) || {}).at || ''
                    return (
                      <td key={m} style={{ textAlign: 'left', whiteSpace: 'nowrap' }}>
                        {ls.length
                          ? <button onClick={() => openCell(r, m)} title="눌러서 수정"
                              className="block w-full rounded-lg px-1.5 py-0.5 text-left leading-tight hover:bg-primary-50 hover:ring-1 hover:ring-primary-200">
                              <b className="text-[13.5px]">{ls.every(l => l.kg == null) ? '미정' : kg + 'kg'}</b>
                              {at && <span className="ml-1.5 font-mono text-[11.5px] text-slate-400">{fmtAt(at)}</span>}
                              {/* Lot이 여럿이면 어떤 Lot이 몇 kg인지 그대로 펼친다 — 합계만으론 추적이 안 된다.
                                  한 줄에 나란히(칸 폭에서 꺾임) — 한 줄에 하나씩 세우면 Lot 넷인 줄이 다른 줄의 두 배 높이라 한 쪽에 몇 줄 못 들어갔다 */}
                              {ls.length > 1 && <span className="mt-0.5 flex max-w-[250px] flex-wrap gap-x-2.5 font-mono text-[11px] leading-[15px] text-slate-500" style={{ whiteSpace: 'normal' }}>
                                {ls.map((l, li) => <span key={li} className="whitespace-nowrap">{l.lot || '—'} <b className="text-slate-600">{l.kg == null ? '미정' : l.kg + 'kg'}</b></span>)}
                              </span>}
                            </button>
                          : <button onClick={() => openCell(r, m)} title="투입 등록"
                              className="rounded-lg border border-dashed border-slate-300 px-2.5 py-1 text-[13.5px] text-slate-400 hover:border-primary-400 hover:text-primary-600">+</button>}
                      </td>
                    )
                  })}
                </tr>
              ))}
              {!filtered.length && <tr><td colSpan={mats.length + 1} style={{ textAlign: 'center', color: 'var(--mute)', padding: 14 }}>검색 결과 없음</td></tr>}
            </tbody>
          </table>
        </div>{pg.bar}</>}

      {/* ── 투입 팝업 — 재료 한 건의 랏·무게·제조사·투입일시·온습도 ── */}
      {pop && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm" onClick={() => !busy && setPop(null)}>
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-800"><span className="font-mono text-primary-600">{pop.batchNo}</span> · {pop.mat} 투입</h3>
              <button onClick={() => setPop(null)} className="rounded-full p-1 text-slate-400 hover:bg-slate-100">✕</button>
            </div>
            <div className="flex flex-col gap-2.5">
              {needLot(pop.mat) ? (
                <div>
                  {/* 한 번의 투입(같은 일시)에 Lot 여러 개가 다른 무게로 들어갈 수 있다 — 줄 추가로 기록 */}
                  <div className="text-[12.5px] font-semibold text-slate-600">투입 Lot{pickMaker(pop.mat) ? ' — 제조사 · Lot · 무게' : ' — Lot · 무게'}</div>
                  <div className="mt-1 flex flex-col gap-1.5">
                    {pop.lots.map((l, i) => (
                      <div key={i} className="flex items-center gap-1.5">
                        {pickMaker(pop.mat) && (
                          <select value={l.maker} onChange={e => setLot(i, { maker: e.target.value })} className={inputCls} style={{ width: 80, flex: '0 0 auto' }}>
                            {(makers[pop.mat] || []).map(mk => <option key={mk} value={mk}>{mk}</option>)}
                          </select>
                        )}
                        <input value={l.lot} onChange={e => setLot(i, { lot: e.target.value })} placeholder="Lot 번호" className={inputCls + ' font-mono'} />
                        <span className="relative block" style={{ flex: '0 0 96px' }}>
                          <input type="number" value={l.kg} onChange={e => setLot(i, { kg: e.target.value })}
                            style={{ padding: '9px 30px 9px 8px', fontSize: 13 }} className="w-full rounded-lg border border-slate-300 bg-white text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-primary-500" />
                          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">kg</span>
                        </span>
                        {pop.lots.length > 1 && <button onClick={() => setPop(p => ({ ...p, lots: p.lots.filter((_, j) => j !== i) }))}
                          className="rounded-full p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-500" title="이 Lot 줄 빼기">✕</button>}
                      </div>
                    ))}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between">
                    <button className="btn sm" onClick={() => setPop(p => ({ ...p, lots: [...p.lots, { maker: (makers[p.mat] || [])[0] || '', lot: '', kg: '' }] }))}>+ Lot 추가</button>
                    {pop.lots.length > 1 && <span className="text-[12px] text-slate-500">합계 <b className="tabular-nums">{lotSum(pop.lots)}kg</b></span>}
                  </div>
                </div>
              ) : (
                <label className="text-[12.5px] font-semibold text-slate-600">무게
                  <span className="relative mt-1 block">
                    <input type="number" value={pop.lots[0].kg} onChange={e => setLot(0, { kg: e.target.value })}
                      style={{ padding: '9px 34px 9px 10px', fontSize: 13 }} className="w-full rounded-lg border border-slate-300 bg-white text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-primary-500" />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">kg</span>
                  </span>
                </label>
              )}
              <label className="text-[12.5px] font-semibold text-slate-600">투입 일시
                <input type="datetime-local" value={pop.at} onChange={e => setPop(p => ({ ...p, at: e.target.value }))} style={{ padding: '8px 10px' }} className={inputCls + ' mt-1'} />
              </label>
            </div>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button className="btn" onClick={() => setPop(null)} disabled={busy}>취소</button>
              <button className="btn primary" onClick={savePop} disabled={busy}>{busy ? '저장 중…' : (pop.isNew ? '투입 등록' : '수정 저장')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
// ════════ [12] 공용 소품 — 메모 패널·문서 조각·등급/신호등 헬퍼·KPI 카드(여러 탭에서 재사용) ════════
// 오늘 날짜를 'YYYY-MM-DD(요일)' 형태로 — 메모·지시사항이 언제 적힌 것인지 나중에 봐도 알 수 있게 연도까지 남긴다
const todayStr = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}(${['일', '월', '화', '수', '목', '금', '토'][d.getDay()]})`
// 저장 시점 도장 = 오늘 날짜 + 시:분 ('YYYY-MM-DD(요일) HH:MM')
const stampNow = () => { const d = new Date(); return `${todayStr(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
// 메모/회의 노트 패널 — 가동 현황 등에서 재사용
/* 텍스트 메모를 적고 '저장'하면 서버(/api/memo → memo_log.json)에 한 건씩 쌓이는 공용 메모 위젯.
 * 생산관리의 '공정 메모', 배치 리포트의 '특이사항', 작업지시서의 '지시사항'에서 재사용된다. */
// props: storageKey = 서버에 저장할 때 쓰는 이름표(화면마다 달라야 메모가 안 섞임), title=제목,
//        hint=제목 아래 설명, defaultText=처음 보여줄 기본 글, rows=입력칸 높이, showToast=알림, onSaved=저장 후 할 일
function NotePanel({ storageKey, title, hint, defaultText = '', rows = 10, showToast, onSaved, withDate = false }) {
  // 메모는 서버에 '한 건씩 쌓인다' — 저장할 때마다 새 기록이 되고, 예전 기록도 그대로 남는다.
  //   입력칸을 늘 열어 둔다: '수정'을 눌러야 쓸 수 있게 하면 저장 버튼이 안 보여 기록을 안 남기게 된다.
  const [log, setLog] = useState([])              // 이 화면 메모의 전체 이력(최신이 앞)
  const [draft, setDraft] = useState(defaultText) // 지금 입력칸에 들어 있는 글
  const [dirty, setDirty] = useState(false)       // 마지막 저장 이후 손을 댔는지
  const [openLog, setOpenLog] = useState(false)   // 지난 기록 목록을 펼쳤는지
  useEffect(() => { getMemo(storageKey).then(j => { const rs = j.rows || []
    setLog(rs); setDraft(rs.length ? rs[0].text : defaultText); setDirty(false) }).catch(() => {}) }, [storageKey])
  const cur = log.length ? log[0] : null          // 가장 최근에 저장한 기록
  // 메모가 가리키는 날 — 적는 날과 다를 수 있어(전날 회의를 다음 날 정리) 따로 둔다. 기본은 오늘.
  const [mdate, setMdate] = useState(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` })
  const save = () => {
    addMemo(storageKey, draft, withDate ? mdate : undefined).then(j => {
      setLog(j.rows || []); setDirty(false)
      showToast && showToast(`메모 저장 (기록 ${(j.rows || []).length}건)`, 'ok', title)
      onSaved && onSaved()
    }).catch(() => showToast && showToast('메모 저장 실패', 'error', title))
  }
  return (
    <div className="flex h-full w-full flex-col rounded-xl border border-slate-200 bg-muted/40 p-3.5">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 whitespace-nowrap text-[13px] font-bold text-slate-700"><NotebookPen className="inline size-3.5 shrink-0 align-[-0.15em]" aria-hidden="true" /> {title}
          {/* 기록이 있을 때만 '지난 기록' 열기 단추 */}
          {log.length > 0 && <button onClick={() => setOpenLog(v => !v)} className="rounded-md bg-white px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-500 ring-1 ring-slate-200 hover:bg-slate-50">기록 {log.length}건 {openLog ? '▲' : '▼'}</button>}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {/* 이 메모가 어느 날의 것인지 — 기록마다 함께 저장돼 나중에 찾는 기준이 된다 */}
          {/* 폰트를 안 정하면 브라우저 기본(15px)이 상속돼 'YYYY-MM-DD'가 칸을 넘어 잘린다.
              달력 아이콘 자리까지 감안해 최소 폭을 함께 잡는다. */}
          {withDate && <input type="date" value={mdate} onChange={e => { setMdate(e.target.value); setDirty(true) }}
            style={{ width: 124, fontSize: 12, padding: '3px 4px' }}
            className="shrink-0 rounded-md border border-slate-200 bg-white font-mono leading-tight text-slate-600" />}
        {/* 저장은 늘 눌러 둘 수 있게 — 손댄 뒤에만 진하게 */}
        <button onClick={save} className={cn('shrink-0 rounded-lg px-2.5 py-1 text-[11.5px] font-bold text-white', dirty ? 'bg-primary-600 hover:bg-primary-700' : 'bg-slate-300 hover:bg-slate-400')}>저장</button>
        </div>
      </div>
      {/* 설명 문구는 넘어온 경우에만 */}
      {hint && <div className="mb-1.5 text-[11px] text-slate-400">{hint}</div>}
      <textarea value={draft} onChange={e => { setDraft(e.target.value); setDirty(true) }} rows={rows}
        className="w-full flex-1 resize-none rounded-lg border border-slate-200 bg-white p-2.5 text-[12.5px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-primary-500"
        placeholder="회의·공정 계획 메모" />
      {/* 지난 기록 — 저장할 때마다 한 건씩 쌓인 것을 최신순으로(m = 기록 1건) */}
      {openLog && <div className="mt-2 max-h-40 overflow-auto rounded-lg border border-slate-200 bg-white p-2">
        {log.map((m, i) => (
          <div key={i} className="border-b border-slate-100 py-1.5 last:border-0">
            <div className="flex items-center gap-2">
              <div className="text-[10.5px] font-semibold text-slate-400">{m.date ? <span className="text-primary-500">{m.date} 메모 · </span> : null}저장 {m.ts}</div>
              <button onClick={() => { setDraft(m.text); setDirty(true) }} className="text-[10px] text-primary-600 hover:underline">불러오기</button>
            </div>
            <div className="whitespace-pre-wrap text-[11.5px] leading-snug text-slate-600">{m.text}</div>
          </div>))}
      </div>}
      {/* 한 번이라도 저장한 적이 있을 때만 최종 저장 시각을 보여준다 */}
      {cur && <div className="mt-2 text-[10.5px] text-slate-400">최종 저장 {cur.ts} · 담당 엔지니어 · 기록 {log.length}건{dirty ? ' · 저장 안 된 변경 있음' : ''}</div>}
    </div>
  )
}
// 처음 보여줄 예시 메모 — 날짜는 오늘로 찍어야 화면의 '오늘'과 어긋나 보이지 않는다
const statusNoteDefault = () => V.mk(`[${todayStr()}]\n• 오전 생산회의 — Pre정제 병목 구간 점검\n• ${V.byy()}#58 충진 일정 앞당김 검토 (고객 납기 대응)\n• SV-90 입고 지연 시 대체 Lot 사용 협의\n• 반응기2 B 압력계 점검 (계장팀)`)
// 하위 탭 — 품질 데이터 탭과 같은 밑줄 방식. 지금 탭만 파란 글씨 + 아래 파란 줄.
//   아래 경계선이 위 탭과의 사이를 갈라 줘서 붙어 보이지 않고, 색 블록이 없어 화면이 조용하다.
// props: items = [[내부이름, 화면글자], ...], value = 지금 고른 것, onChange = 바꿀 때 부를 함수, right = 오른쪽에 붙일 것
// 탭 줄의 남는 여백을 쓰는 지표 티커. 값은 **화면이 이미 계산해 둔 것**만 받는다 —
//   티커가 자기 숫자를 따로 재면 카드와 다른 값을 보여 주는 순간 신뢰를 잃는다.
//   같은 줄을 두 벌 이어 붙이고 −50%까지 밀어 끊김 없이 돈다. 마우스를 올리면 멈춘다(읽으라고).
const TickerBar = memo(function TickerBar({ items }) {
  if (!items || !items.length) return null
  // 한 바퀴가 어디서 시작하는지 머리표로 알린다 — 표시가 없으면 흘러가는 글이 어디서 끊기고
  //   다시 도는지 알 수 없어, 같은 항목을 두 번 읽었는지조차 헷갈린다.
  //   이름표(고정)는 바깥에 따로 있으니 여기서는 글자 없이 짧은 막대만 둔다.
  const row = k => [<span className="tk-head" key={k + 'h'} aria-hidden="true" />].concat(items.map((t, i) => (
    <span className="tk-item" key={k + i}>
      {t.dot && <i className="tk-dot" style={{ background: t.dot }} />}
      {t.tag && <span className="tk-tag" style={{ color: t.vc, background: `color-mix(in srgb, ${t.dot} 18%, transparent)` }}>{t.tag}</span>}
      <span className="tk-k">{t.k}</span><span className="tk-v">{t.v}</span>
    </span>)))
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      {/* 탭과 티커 사이의 경계 — 세로선이 없으면 이름표가 탭 하나처럼 읽힌다(월 성적표 옆에
          '공정 현황'이라는 탭이 하나 더 있는 것처럼 보였다). 선을 긋고 여백을 벌린다. */}
      <span className="ml-2 mr-1 h-4 w-px shrink-0" style={{ background: 'var(--color-border)' }} />
      {/* 고정 이름표 — 흐르는 글 앞에 '이건 지금 공정이 어떻게 돌고 있는지'라고 세워 둔다.
          이름표까지 흘러가면 무엇을 보는 줄인지 알 수 없다. 탭과 구분되게 칠은 빼고 점 하나만. */}
      <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-bold text-muted-foreground">
        <i className="inline-block size-[5px] rounded-full" style={{ background: 'var(--accent)' }} />
        공정 현황</span>
      <div className="tk" aria-hidden="true"><div className="tk-track">{row('a')}{row('b')}</div></div>
    </div>)
})
// level 2 = 화면 안에서 보기만 바꾸는 줄(창고 현황/재고 추이 같은 것). 1단과 같은 레몬 스티커면 위아래가 형제로 읽힌다
const SubTabs = ({ items, value, onChange, className, right, compact, level = 1 }) => (
  <div className={cn('subtabs flex flex-wrap items-center gap-1.5', level === 2 && 'subtabs-sub', className)}>
    {items.map(([k, t]) => (
      <button key={k} onClick={() => onChange(k)}
        className={cn('subtab rounded-lg font-semibold transition', level === 2 ? 'px-3 py-1 text-[12.5px]' : compact ? 'px-3 py-1 text-[12.5px]' : 'px-4 py-2 text-[13px]',
          value === k ? 'on' : 'text-slate-500 hover:text-slate-700')}>{t}</button>))}
    {right}
  </div>
)
/* 한 화면 쪽 나누기 — 줄이 많아 본문이 화면 아래를 넘으면 쪽으로 나눈다(현장: "한 화면에 못 담는 것은 페이지로 한 화면에서 끊기게").
 *   쪽당 줄 수는 그 자리에서 잰다 — 그려 본 뒤 '화면 바닥 − 본문 끝'(남은 높이 · 넘치면 음수) ÷ 한 줄 높이만큼 늘리고 줄인다.
 *   목록 위아래에 다른 카드가 있어도 같이 맞는다. 창 크기·본문 높이가 바뀌면 다시 잰다. 다 들어가면 쪽 단추가 없다.
 *   한 화면에서 이것을 쓰는 목록은 하나만 둔다 — 둘이면 같은 남은 높이를 서로 가지려다 흔들린다.
 *   unit = 한 줄을 이루는 요소(표 = 'tbody > tr') · cols = 격자면 한 줄에 몇 개 · key = 바뀌면 첫 쪽으로(검색어·거르기)
 *   쓰는 법: const pg = usePaged(rows, { name, key }) → 목록을 감싼 요소에 ref={pg.ref}, 그리는 것은 pg.rows, 목록 아래 {pg.bar} */
const PAGED_LAST = {}   // 목록마다 마지막으로 맞춘 쪽당 줄 수 — 다시 들어올 때 그 값부터 잰다
function usePaged(items, { name, key, min = 4, unit = 'tbody > tr', cols = 1 } = {}) {
  const [el, ref] = useState(null)   // 목록을 감싼 요소 — 콜백 ref(탭을 바꿔 나중에 그려져도 그때 잰다)
  const [per, setPer] = useState(() => (name && PAGED_LAST[name]) || 15)
  const [pg, setPg] = useState(0)
  const [, setTick] = useState(0)
  // 고친 횟수 — 열 번을 넘기면 더는 늘리지 않는다(줄이기만). 줄 높이가 고르지 않은 목록(여러 Lot 을 펼친 줄)은 k 줄이 들고 k+1 줄이 넘쳐
  //   늘었다 줄었다 할 수 있는데, 그때 끝없이 다시 그리지 않고 들어가는 쪽(k)에서 멈춘다. 창 크기·거르기가 바뀌면 0 부터
  const tries = useRef(0)
  const n = items.length, pages = Math.max(1, Math.ceil(n / per)), p = Math.min(pg, pages - 1)
  useEffect(() => { setPg(0); tries.current = 0 }, [key])
  useEffect(() => {
    const main = el && el.closest('main')
    if (!main || typeof ResizeObserver === 'undefined') return
    let w = main.clientWidth, h = main.clientHeight
    const ro = new ResizeObserver(() => {
      if (main.clientWidth !== w || main.clientHeight !== h) { w = main.clientWidth; h = main.clientHeight; tries.current = 0 }
      setTick(t => t + 1) })
    ro.observe(main); for (const c of main.children) ro.observe(c)
    return () => ro.disconnect() }, [el])
  useLayoutEffect(() => {
    const main = el && el.closest('main'); if (!main) return
    const us = el.querySelectorAll(unit); if (!us.length) return
    let top = Infinity, bot = -Infinity
    us.forEach(u => { const r = u.getBoundingClientRect(); if (r.height) { top = Math.min(top, r.top); bot = Math.max(bot, r.bottom) } })
    const lines = Math.ceil(us.length / cols), rh = (bot - top) / lines   // 한 줄 높이(줄 사이 틈 포함, 보이는 줄의 평균)
    if (!(rh > 0)) return
    const mr = main.getBoundingClientRect(), pb = parseFloat(getComputedStyle(main).paddingBottom) || 0
    let end = -Infinity; for (const c of main.children) { const r = c.getBoundingClientRect(); if (r.height) end = Math.max(end, r.bottom) }
    const spare = mr.bottom - pb - (end + main.scrollTop)
    let want = per
    if (spare < -0.5) want = (lines - Math.ceil(-spare / rh)) * cols
    else if (us.length >= per && n > us.length && spare >= rh) want = (lines + Math.floor(spare / rh)) * cols
    want = Math.max(min, want)
    if (want === per || (want > per && tries.current >= 10)) return
    tries.current++
    setPer(want); if (name) PAGED_LAST[name] = want
  })
  const rows = useMemo(() => items.slice(p * per, p * per + per), [items, p, per])
  const bar = pages > 1 ? <PageBar p={p} pages={pages} from={p * per + 1} to={Math.min(n, p * per + per)} n={n} onGo={setPg} /> : null
  return { ref, rows, bar, offset: p * per }
}
// 쪽 단추 — 목록 아래 한 줄. 왼쪽 = 지금 보는 범위, 오른쪽 = ‹ 쪽 번호 ›(쪽이 많으면 가운데를 … 로 접는다)
function PageBar({ p, pages, from, to, n, onGo }) {
  const nums = []
  if (pages <= 9) for (let i = 0; i < pages; i++) nums.push(i)
  else { let last = -1
    ;[...new Set([0, 1, p - 1, p, p + 1, pages - 2, pages - 1])].filter(i => i >= 0 && i < pages).sort((a, b) => a - b)
      .forEach(i => { if (i - last > 1) nums.push(-1 - i); nums.push(i); last = i }) }
  return <div className="pager">
    <span className="pager-n">{from.toLocaleString()}–{to.toLocaleString()} / {n.toLocaleString()}</span>
    <button type="button" onClick={() => onGo(p - 1)} disabled={p <= 0} aria-label="앞 쪽">‹</button>
    {nums.map(i => i < 0 ? <span key={i} className="pager-gap">…</span>
      : <button type="button" key={i} className={i === p ? 'on' : undefined} aria-current={i === p ? 'page' : undefined} onClick={() => onGo(i)}>{i + 1}</button>)}
    <button type="button" onClick={() => onGo(p + 1)} disabled={p >= pages - 1} aria-label="다음 쪽">›</button>
  </div>
}
/* 배치 번호 검색 — 번호를 치고 🔍(또는 Enter)를 누르면 그 배치를 고른다. 치는 동안 맞는 배치가 아래에 뜬다
 *   (정확히 같은 번호 → 그 번호로 시작 → 그 글자를 품은 것, 같은 자리면 넘겨준 순서 = 최근 배치가 앞).
 *   목록을 끝까지 내려 1번 배치를 찾던 것(현장 지적)을 대신한다 — '1' 만 쳐도 올해 1번이 맨 위다. */
function BatchSearch({ names, onPick, width = 190, placeholder = '배치 번호' }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [hi, setHi] = useState(0)
  const hits = useMemo(() => {
    const k = q.trim().toUpperCase().replace(/\s+/g, '')
    if (!k) return []
    const kn = k.includes('#') ? k.split('#').pop() : k
    // 순서 — 이름이 그대로 같은 것 → 번호가 같은 보통 배치(26#1) → 번호가 같은 그 밖(제품B#1) → 그 글자로 시작 → 그 글자를 품은 것
    const rank = nm => { const N = ('' + nm).toUpperCase(), t = N.split('#').pop(), reg = /^\d\d#/.test(N)
      return N === k ? 0 : t === kn ? (reg ? 1 : 2) : (t.startsWith(kn) || N.startsWith(k)) ? 3 : (N.includes(k) || t.includes(kn)) ? 4 : 9 }
    return names.map((nm, i) => [rank(nm), i, nm]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 40).map(x => x[2])
  }, [q, names])
  const pick = nm => { if (!nm) return; onPick(nm); setQ(''); setOpen(false); setHi(0) }
  return (
    <div className="bsearch" style={{ width }}>
      <input className="inp" value={q} placeholder={placeholder} aria-label="배치 번호 검색"
        onChange={e => { setQ(e.target.value); setOpen(true); setHi(0) }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); pick(hits[hi] || hits[0]) }
          else if (e.key === 'ArrowDown') { e.preventDefault(); setHi(i => Math.min(hits.length - 1, i + 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(i => Math.max(0, i - 1)) }
          else if (e.key === 'Escape') setOpen(false) }} />
      <button type="button" className="btn sm" title="검색" aria-label="검색" onMouseDown={e => e.preventDefault()} onClick={() => pick(hits[hi] || hits[0])}><Search className="inline size-3.5 shrink-0 align-[-0.15em]" aria-hidden="true" /></button>
      {open && q.trim() && <div className="bsearch-list" role="listbox">
        {hits.length ? hits.map((nm, i) => <button key={nm} type="button" role="option" aria-selected={i === hi} className={i === hi ? 'on' : ''}
          onMouseDown={e => { e.preventDefault(); pick(nm) }} onMouseEnter={() => setHi(i)}>{nm}</button>)
          : <div className="bsearch-none">맞는 배치 없음</div>}
      </div>}
    </div>
  )
}
// 조건 글의 **굵게**·`코드` 를 화면 글자로 — 서버 문서가 마크다운 꼴로 적어 두어 별표·따옴표가 그대로 보이던 것
const RuleText = ({ t }) => { const s = String(t ?? '')
  if (!/\*\*|`/.test(s)) return s
  return s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean).map((p, i) => p.startsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : p.startsWith('`') ? <code key={i}>{p.slice(1, -1)}</code> : <Frag key={i}>{p}</Frag>) }
// viz.js가 만들어준 그림(SVG 문자열)을 화면에 그대로 끼워넣는 부품. 이 앱의 모든 그래프·간트차트가 이걸 거친다
// SVG 문자열을 그대로 심는 자리. **memo가 필수다** — 부모가 다시 그려질 때마다 innerHTML을 새로 쓰면
//   DOM이 통째로 교체되고, 그러면 등장 애니메이션(링 채움·막대 자람)이 처음부터 다시 돈다.
//   실측: 첫 로딩에서 837ms·883ms 두 번 삽입돼 같은 그래프가 두 번 그려졌다.
//   html 문자열이 같으면 아무 일도 하지 않고, 진짜로 값이 바뀐 때만 다시 그린다.
//   viz-in = 그래프가 떠오르며 나타나는 움직임(index.css). 이 자리를 모든 탭의 그래프가 지나므로
//   여기 한 곳만 걸면 원재료·품질·데이터 분석까지 함께 적용된다.
const Html = memo(function Html({ html, className, ...p }) {
  return <div className={cn('viz-in', className)} {...p} dangerouslySetInnerHTML={{ __html: html }} />
})
// 칸 폭대로 그리는 그림 — 칸의 안쪽 폭을 재서 render(w) 로 SVG 를 만든다. viewBox 로 늘이면 글자까지 같이 커지고 줄어
//   좁은 칸에서는 눈금이 뭉개진다 — 폭을 넘겨 그리면 글자 크기는 그대로, 가로만 칸을 채운다. 창 크기가 바뀌면 다시 잰다.
//   deps = render 가 쓰는 값(바뀌면 다시 그린다)
function WidthHtml({ render, deps = [], min = 240, className }) {
  const ref = useRef(null), [w, setW] = useState(0)
  useLayoutEffect(() => { const el = ref.current; if (!el) return
    const f = () => { const v = Math.floor(el.clientWidth); if (v > 0) setW(v) }
    f(); if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(f); ro.observe(el); return () => ro.disconnect() }, [])
  const html = useMemo(() => (w ? render(Math.max(min, w)) : ''), [w, min, ...deps])   // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={ref} className={className}>{html && <Html html={html} />}</div>
}
// 간트 전용 — 막대에 마우스를 올리면 이름·시작·끝을 직접 그린 툴팁으로 보여준다.
//   브라우저 기본 툴팁(<title>)은 OS가 그려 글꼴을 정할 수 없어 'Start :'와 'End :'의 콜론이 어긋난다.
//   여기서 표(grid)로 그리면 두 줄의 콜론이 정확히 한 열에 선다.
// SVG 본체는 따로 떼어 memo — 안 그러면 툴팁이 갱신될 때마다 간트(막대 130개)를 통째로 다시 그린다.
//   React는 dangerouslySetInnerHTML을 넘긴 객체의 '참조'로 비교해서, 내용이 같아도 새 객체면 innerHTML을 다시 쓴다.
const RawSvg = memo(function RawSvg({ html }) { return <div dangerouslySetInnerHTML={{ __html: html }} /> })
// children = 간트 위에 겹쳐 그리는 것들(Event 빗금·드래그 안내선). 같은 상자 안에 둬야 같은 툴팁을 쓴다.
//   위치는 절대좌표라 부모(position:relative)를 기준으로 잡히므로, 여기 들어와도 좌표는 그대로다.
function GanttHtml({ html, children, ...p }) {
  const [tip, setTip] = useState(null)   // tip = {x, y, name, s, e, d} — 없으면 안 그림
  const onMove = e => {
    const r = e.target.closest && e.target.closest('[data-tip]')
    if (!r) { setTip(null); return }
    const [name, s, en, d, why] = (r.getAttribute('data-tip') || '').split('|')
    setTip({ x: e.clientX, y: e.clientY, name, s, e: en, d, why })
  }
  // Event 덧칠·드래그 상자는 이 상자 안에 absolute로 얹힌다 — 상자가 기준(position:relative)이 아니면 바깥 카드가
  //   기준이 되어 덧칠이 카드 머리글 높이만큼 위로 밀린다(설비 줄이 아니라 교대조 띠에 놓인다).
  return (
    <div {...p} style={{ position: 'relative', ...(p.style || {}) }} onMouseMove={onMove} onMouseLeave={() => setTip(null)}>
      <RawSvg html={html} />
      {children}
      {/* 툴팁은 **body에 그린다**(portal). 카드(.cardx)에 등장 애니메이션이 남긴 transform이 있어,
          그 안에 두면 position:fixed의 기준이 화면이 아니라 카드가 된다 — 좌표가 카드만큼 밀리고,
          오른쪽 끝 막대에서는 툴팁이 카드 밖으로 나가 가로 스크롤바가 생기며 간트가 줄어든다. */}
      {tip && tip.s && createPortal(
        <div className="gtip" style={{ left: Math.min(tip.x + 14, window.innerWidth - 250), top: tip.y + 18 }}>
          {/* 사유는 맨 위 — 정비 막대는 '무슨 일로 세웠는지'가 이름·시각보다 먼저 필요하다 */}
          {tip.why && <div className="gtip-w">{tip.why}</div>}
          <div className="gtip-n">{tip.name}</div>
          {/* 한 grid 안에 네 칸을 넣어야 두 줄의 콜론이 같은 열에 선다(줄마다 grid를 따로 두면 안 맞는다) */}
          <div className="gtip-g">
            <span>Start</span><span>:</span><span>{tip.s}</span>
            <span>End</span><span>:</span><span>{tip.e} ({tip.d})</span>
          </div>
        </div>, document.body)}
    </div>
  )
}
const light = c => <SigDot c={c} />   // 신호등 색이름을 점으로: 초록=양호 / 노랑=주의 / 빨강=부족
// 작은 KPI 칸(제목·값·설명)
const Kpi = ({ lab, val, sub, color }) => (   // props: lab=제목, val=값, sub=아래 설명, color=값 색
  <div className="kpi"><div className="lab">{lab}</div><div className="val" style={color ? { color } : null}>{val}</div><div className="sub">{sub}</div></div>
)
// 입체 KPI(시뮬 결과 카드) — 그림자·상단 액센트 바·그라데이션
/* 그 달 부족(kg) = 목표 − 계획. 서버가 실어 준 short를 쓰되, 그 값이 없는 예전 저장계획은 직접 잰다.
   달성률은 반올림이라 소량 부족을 가린다(목표 2315에 계획 2310도 100%) — 부족 금지가 1순위인
   계획에서는 KPI 색·문구도 경보도 달성률이 아니라 이 kg으로 판정한다. 두 곳이 같은 답을 내도록 여기서 잰다. */
const shortOf = m => m ? Math.max(0, m.short ?? (m.target - m.plan)) : 0
// props: lab=제목, val=값, sub=설명, accent=강조색
// **색은 숫자에만 쓴다.** 카드 위에 색 띠를 얹는 흔한 꼴 대신, 제목 앞 작은 점 하나로만 계열을
//   알리고 바탕은 화면과 같은 차분한 톤을 유지한다 — 이 화면의 주인공은 간트와 표라 KPI가
//   색으로 먼저 눈에 들어오면 안 된다. 대신 **떠 있는 느낌**은 색이 아니라 그림자로 만든다.
//   점은 액센트 면 색 그대로, 숫자는 글씨 토큰 — 하늘색(sky)은 크림 위에서 큰 글씨도 대비가 안 나온다
const SimKpi = ({ lab, val, sub, accent = 'var(--blue)', textColor }) => (
  <div className="simkpi relative overflow-hidden rounded-xl border px-4 py-2.5">
    <div className="flex items-center gap-1.5">
      <span className="size-[7px] shrink-0 rounded-full" style={{ background: accent }} />
      <span className="text-[11.5px] font-semibold text-muted-foreground">{lab}</span>
    </div>
    {(() => { const m = String(val).match(/^(.*?)(\s*(?:kg|h|%|개|회|대|종))$/); const num = m ? m[1] : val, unit = m ? m[2].trim() : null   // 단위는 라벨 — 숫자보다 작고 흐리게
      return <div className="font-display mt-1.5 text-[26px] leading-none" style={{ color: textColor || (accent === 'var(--blue)' ? 'var(--info)' : accent) }}>{num}{unit && <span className="ml-1 text-[13px] font-sans font-semibold text-muted-foreground">{unit}</span>}</div> })()}
    <div className="mt-1 min-h-[15px] text-[11px] leading-[15px] text-muted-foreground">{sub}</div>{/* 한 줄 높이로 고정 — 달을 바꿔도 카드 크기가 안 바뀐다(옆 칸과는 그리드가 높이를 맞춘다) */}
  </div>
)

// ════════ [13] Event(설비 사용불가) 이력 모달 — 헤더 '🔧 Event N' 배지를 클릭하면 뜨는 팝업 ════════
// 이벤트(설비 사용불가) 이력 팝업 — 헤더 'Event' 카드 클릭 시. 언제 무슨 Event 등록했는지 검색(영구 누적 로그 'fp_event_log')
/* 생산계획 탭 달력에서 그렸던 Event(정비 등 설비 사용불가 구간)를 언제·어느 설비·무슨 사유로
 * 등록했는지 영구 기록(log)에서 검색해 보여주는 팝업. 실제 설비 상태를 바꾸지는 않는다(조회 전용). */
// props: log = 지금까지 등록된 Event 기록 목록, onClear = 전체 지우기, onDelete = 한 건 지우기, onClose = 닫기
// 설비 목록을 짧게 — 전 설비면 '전 설비 N', 셋을 넘으면 '앞 둘 외 N'. 달력 아래 Event 칩과 같은 규칙이다
const shortLanes = (s, H) => {
  const ls = String(s || '').split(/\s*,\s*/).filter(Boolean)
  if (!ls.length) return '—'
  if (H && H.lanes && ls.length >= H.lanes.length) return `전 설비 ${ls.length}`
  return ls.length > 3 ? `${ls.slice(0, 2).join(' · ')} 외 ${ls.length - 2}` : ls.join(' · ')
}
// Event 내용이 비었다는 표시 — 옛 이력(브라우저에 쌓인 것)에는 '(사유 미입력)'으로 남아 있어 둘 다 같은 뜻으로 읽는다
const NO_TEXT = new Set(['(내용 미입력)', '(사유 미입력)'])
const evText = r => (!r || NO_TEXT.has(r)) ? '(내용 미입력)' : r
function EventLogModal({ log, onClear, onDelete, onEditReason, onClose, H, inline, month, onRow }) {
  const [q, setQ] = useState('')       // 검색어
  const [ed, setEd] = useState(null)   // 사유를 고치는 중인 줄(sig)
  const [val, setVal] = useState('')
  const [warn, setWarn] = useState('')
  // 고친 사유는 **지금 걸려 있는 Event 에 들어간다** — 이력은 그 Event 에서 다시 만들어지므로
  //   여기만 고치면 다음 순간 옛 사유로 되돌아간다. 계획에 없는 줄(지난 세션 기록)은 고칠 대상이 없다.
  const commit = () => { const ok = onEditReason && onEditReason(ed, val.trim()); setEd(null)
    setWarn(ok ? '' : '지난 세션 기록 — 수정 불가') }
  const [fy, setFy] = useState(null)   // 연도 필터(null = 전체)
  const [fm, setFm] = useState(null)   // 월 필터(null = 전체)
  // 옛 기록에는 연·월이 없다 — 등록 시각(ts)의 연도와 기간 문자열의 첫 숫자(월)로 되살린다
  const ym = e => ({ y: e.y || (e.ts ? +String(e.ts).slice(0, 4) || null : null), m: e.m || +((e.period || '').split('/')[0]) || null })
  const all = (log || []).map(e => ({ ...e, ...ym(e) }))
  const years = [...new Set(all.map(e => e.y).filter(Boolean))].sort((a, b) => b - a)
  const inYear = all.filter(e => fy == null || e.y === fy)
  const months = [...new Set(inYear.map(e => e.m).filter(Boolean))].sort((a, b) => a - b)
  // month = Event 탭 — 간트 머리의 ◀ ▶ 가 고른 달만(달 고르기는 그 하나 — 아래 연·월 단추는 팝업에서만). 검색어를 치면 모든 달에서 찾는다
  const rows = (month && !q ? all.filter(e => e.y === month.y && e.m === month.m) : inYear.filter(e => fm == null || e.m === fm))
    .filter(e => !q || `${e.reason || ''} ${e.lanes || e.laneLabel || ''} ${e.period} ${e.ts} ${e.action}`.toLowerCase().includes(q.toLowerCase()))   // 검색어가 없으면 전부, 있으면 사유·설비·기간·등록시각 중 하나라도 걸리는 것만
  // 달마다 소제목을 끼운다 — 기간이 'M/D~M/D'라 줄만 보면 어느 해 어느 달인지 안 보인다
  const grouped = []
  // 최근 달이 위로, 같은 달 안에서는 등록 순서 유지 — 등록 순서대로만 두면 같은 달이 여러 묶음으로 흩어진다
  rows.sort((a, b) => ((b.y || 0) - (a.y || 0)) || ((b.m || 0) - (a.m || 0)))
  rows.forEach(e => { const k = `${e.y || '?'}년 ${e.m || '?'}월`; const last = grouped[grouped.length - 1]
    if (last && last.k === k) last.rows.push(e); else grouped.push({ k, rows: [e] }) })
  const cnt = m => inYear.filter(e => e.m === m).length
  const body = (
    <div className="px-6 py-4">
        {/* 연도 → 월 두 단으로 좁힌다. 연도를 바꾸면 월 선택은 푼다(그 해에 없는 달이 남지 않게) */}
        {!month && <div className="flex flex-wrap items-center gap-2">
          <div className="seg seg-sub">
            <button className={fy == null ? 'on' : ''} onClick={() => { setFy(null); setFm(null) }}>전체</button>
            {years.map(y => <button key={y} className={fy === y ? 'on' : ''} onClick={() => { setFy(y); setFm(null) }}>{y}년</button>)}
          </div>
          <div className="evmonths">
            {months.map(m => <button key={m} type="button" className={'evq' + (fm === m ? ' on' : '')} onClick={() => setFm(fm === m ? null : m)}>{m}월 <span className="evq-n">{cnt(m)}</span></button>)}
          </div>
        </div>}
        <div className={cn('mb-2 flex items-center gap-2', !month && 'mt-3')}>
          <input type="text" value={q} onChange={e => setQ(e.target.value)} placeholder="내용·설비·기간·날짜 검색" className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-500" />
          <span className="text-[12px] text-muted-foreground">{rows.length}건</span>
          {/* 기록이 하나라도 있을 때만 '이력 지우기' 버튼 */}
          {all.length > 0 && <ArmButton className="btn sm" onConfirm={onClear} armLabel="한 번 더 누르면 이력 삭제">이력 지우기</ArmButton>}
        </div>
        {warn && <div className="hint" style={{ marginBottom: 6, color: 'var(--warn)' }}>{warn}</div>}
        {/* 보여줄 기록이 있으면 표, 없으면 상황에 맞는 안내문 */}
        {rows.length ? <div className="max-h-[56vh] overflow-y-auto">
          <table className="t" style={{ fontSize: 12.5 }}>
            <thead><tr><th style={{ textAlign: 'left' }}>종류</th><th style={{ textAlign: 'left' }}>사용불가 기간</th><th style={{ textAlign: 'left' }}>정지 설비</th><th style={{ textAlign: 'left' }}>내용</th><th style={{ textAlign: 'left' }}>등록 시각</th><th></th></tr></thead>
            {/* 달 소제목 한 줄 + 그 달의 기록(e = 기록 1건). ✕ 누르면 그 한 건만 삭제 */}
            <tbody>{grouped.map(g => <Frag key={g.k}>
              <tr className="evgrp"><td colSpan={6}>{g.k} · {g.rows.length}건</td></tr>
              {g.rows.map((e, i) => (
                <tr key={e.sig || i} className={onRow ? 'evrow' : undefined} onClick={onRow ? () => onRow(e) : undefined}>
                  <td style={{ textAlign: 'left' }}><span className={'evchip-k ' + (e.rec ? 'rec' : 'block')}>{e.rec ? '정지X' : '정지'}</span></td>
                  <td style={{ textAlign: 'left', fontWeight: 600, whiteSpace: 'nowrap' }}>{e.period}</td>
                  {/* 설비가 많으면 칩과 같은 규칙으로 줄인다(전체는 마우스를 올리면 나온다) — 그래야 사유 칸이 한 줄로 선다 */}
                  <td style={{ textAlign: 'left', color: 'var(--pewter)', fontSize: 12, whiteSpace: 'nowrap' }} title={e.lanes || e.laneLabel || ''}>{shortLanes(e.lanes || e.laneLabel, H)}</td>
                  <td style={{ textAlign: 'left', whiteSpace: 'nowrap', color: e.reason && !NO_TEXT.has(e.reason) ? 'var(--ink)' : 'var(--silver)' }}>
                    {ed === e.sig
                      ? <input autoFocus value={val} onChange={x => setVal(x.target.value)} onBlur={commit} onClick={x => x.stopPropagation()}
                          onKeyDown={x => { if (x.key === 'Enter') commit(); if (x.key === 'Escape') setEd(null) }}
                          style={{ width: 160, padding: '1px 4px', fontSize: 12.5, border: '1px solid var(--line)', borderRadius: 3, background: 'transparent', color: 'inherit' }} />
                      : (e.reason ? evText(e.reason) : '—')}</td>
                  <td style={{ textAlign: 'left', color: 'var(--pewter)', whiteSpace: 'nowrap', fontSize: 11.5 }}>{e.ts}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <button onClick={x => { x.stopPropagation(); setWarn(''); setVal(NO_TEXT.has(e.reason) ? '' : (e.reason || '')); setEd(e.sig) }}
                      title="내용을 고칩니다 — 지금 계획에 걸려 있는 Event 에 반영됩니다"
                      style={{ background: 'transparent', border: 0, color: 'var(--silver)', cursor: 'pointer', padding: '2px 4px', fontSize: 13, lineHeight: 1 }}>✎</button>
                    <button onClick={x => { x.stopPropagation(); if (onDelete) onDelete(e.sig) }} title="이 이력 한 건만 삭제" style={{ background: 'transparent', border: 0, color: 'var(--silver)', cursor: 'pointer', padding: '2px 6px', fontSize: 14, lineHeight: 1 }}>✕</button></td>
                </tr>))}
            </Frag>)}</tbody>
          </table>
        </div> : <div className="py-8 text-center text-[13px] text-slate-400">{month && !q ? `${month.y}년 ${month.m}월 Event 없음` : q || fy != null || fm != null ? '조건에 맞는 기록 없음' : '등록된 Event 없음'}</div>}
      </div>
  )
  // 왼쪽 메뉴 'Event' 탭 — 팝업 껍데기 없이 카드로(현장: "Event 는 왼쪽 탭에서 누르면 오른쪽에 자세히")
  if (inline) return <div className="card evlog-inline">{body}</div>
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-auto bg-slate-950/50 p-6 backdrop-blur-sm" onClick={onClose}>
      <div className="mt-12 w-full max-w-5xl rounded-2xl border border-slate-200 bg-card shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-800"><Wrench className="size-4" aria-hidden="true" /> Event <span className="text-[12px] font-normal text-muted-foreground">{all.length}건</span></h3>
          <button onClick={onClose} className="shrink-0 rounded-full p-1.5 text-slate-400 hover:bg-slate-100">✕</button>
        </div>
        {body}
      </div>
    </div>
  )
}

/* Event 탭 — 위 = 그 달의 Event 간트(설비 × 날 — 생산 스케줄과 같은 막대 무늬), 아래 = 그 달의 이력 표. 막대·표의 줄을 누르면 세부(EventDetail).
 *   막대 = 지금 계획에 걸린 Event(blackouts — 시각까지) + 지난 세션 이력(기간이 날짜 'M/D~M/D' 뿐이라 그날 0시 ~ 끝날 24시).
 *   달 고르기는 간트 머리의 ◀ ▶ 하나 — 아래 표도 그 달을 따른다(검색어를 치면 모든 달).
 *   처음 달 = 이번 달, 이번 달에 Event 가 없으면 가장 가까운 달(앞 달보다 뒤 달 먼저) — 다음 달 정비를 걸고 열면 바로 보이게. */
function EventTab({ H, S, blackouts, eventLog, onClear, onDelete, onEditReason }) {
  const nd = V.dateAt(H, V.nowH(H))
  const [sel, setYm] = useState(null)             // 사람이 고른 달 — 고르기 전에는 처음 달 규칙
  const [pick, setPick] = useState(null)          // 세부를 띄운 Event 묶음
  const boxRef = useRef(null)
  const [gw, setGw] = useState(1200)              // 간트 칸 폭 — 재서 넘긴다(그림 배율 1)
  useLayoutEffect(() => { const el = boxRef.current; if (!el) return
    const f = () => setGw(Math.max(600, Math.floor(el.clientWidth)))
    f(); const ro = new ResizeObserver(f); ro.observe(el); return () => ro.disconnect() }, [])
  const items = useMemo(() => {
    const s0 = V.startMs(H), hOf = d => (d.getTime() - s0) / 3600000, out = [], seen = new Set()
    const logOf = sig => (eventLog || []).find(x => x.sig === sig)
    evGroups(H, blackouts).forEach(g => { seen.add(g.sig); const lg = logOf(g.sig)
      out.push({ sig: g.sig, rec: g.rec, reason: g.reason || '(내용 미입력)', y: g.y, m: g.m, ts: lg && lg.ts, live: true,
        parts: g.idx.map(i => blackouts[i]).filter(Boolean).map(b => ({ lane: b.lane, start: b.start_h, end: b.end_h })) }) })
    ;(eventLog || []).forEach(e => { if (seen.has(e.sig)) return
      const mm = /^(\d+)\/(\d+)~(\d+)\/(\d+)$/.exec(String(e.period || '').trim()); if (!mm) return
      const y = e.y || (e.ts ? +String(e.ts).slice(0, 4) : 0) || nd.getFullYear(), y2 = +mm[3] < +mm[1] ? y + 1 : y
      const a = hOf(new Date(y, +mm[1] - 1, +mm[2])), b = hOf(new Date(y2, +mm[3] - 1, +mm[4] + 1))
      const ls = String(e.lanes || e.laneLabel || '').split(/\s*,\s*/).map(lb => (H.lanes.find(l => l.label === lb || l.id === lb) || {}).id).filter(Boolean)
      if (ls.length) out.push({ sig: e.sig, rec: !!e.rec, reason: e.reason || '(내용 미입력)', y, m: +mm[1], ts: e.ts, live: false,
        parts: ls.map(lane => ({ lane, start: a, end: b })) }) })
    return out
  }, [H, blackouts, eventLog])   // eslint-disable-line react-hooks/exhaustive-deps
  const k0 = nd.getFullYear() * 12 + nd.getMonth()
  const ym = sel || (() => { const ks = [...new Set(items.map(it => it.y * 12 + it.m - 1))]
    const k = ks.length && !ks.includes(k0) ? ks.reduce((a, b) => { const da = Math.abs(a - k0) + (a < k0 ? 0.5 : 0), db = Math.abs(b - k0) + (b < k0 ? 0.5 : 0); return db < da ? b : a }) : k0
    return { y: Math.floor(k / 12), m: k % 12 + 1 } })()
  const li = {}; H.lanes.forEach((l, i) => { li[l.id] = i })
  const evs = items.flatMap((it, i) => { const top = Math.min(...it.parts.map(p => li[p.lane] ?? 99))
    return it.parts.map(p => ({ ...p, rec: it.rec, reason: it.reason, i, lab: (li[p.lane] ?? 99) === top })) })
  const s0 = V.startMs(H), t0 = (new Date(ym.y, ym.m - 1, 1).getTime() - s0) / 3600000, t1 = (new Date(ym.y, ym.m, 1).getTime() - s0) / 3600000
  const nIn = items.filter(it => it.parts.some(p => p.end > t0 && p.start < t1)).length
  const step = d => { const k = ym.y * 12 + ym.m - 1 + d; setYm({ y: Math.floor(k / 12), m: k % 12 + 1 }) }
  const onG = e => { const g = e.target.closest && e.target.closest('[data-ev]'); if (g) setPick(items[+g.getAttribute('data-ev')] || null) }
  const onRow = e => { const it = items.find(x => x.sig === e.sig); if (it) { setPick(it); setYm({ y: it.y, m: it.m }) } }
  return <>
    <div className="card evg-card">
      <div className="evg-head">
        <span className="mnav"><button type="button" className="mnav-b" onClick={() => step(-1)} aria-label="이전 달">◀</button>
          <b>{ym.y}년 {ym.m}월</b><button type="button" className="mnav-b" onClick={() => step(1)} aria-label="다음 달">▶</button></span>
        <span className="evg-n">{nIn}건</span>
        <span className="evg-leg"><i className="evg-sw block" />정지<i className="evg-sw rec" />정지X</span>
      </div>
      <div ref={boxRef} className="evg-box" onClick={onG}><GanttHtml html={V.eventGantt(H, evs, { y: ym.y, m: ym.m, w: gw })} /></div>
    </div>
    <EventLogModal inline log={eventLog} H={H} onClear={onClear} onDelete={onDelete} onEditReason={onEditReason} month={ym} onRow={onRow} />
    {pick && <EventDetail H={H} S={S} it={pick} onClose={() => setPick(null)} />}
  </>
}

/* Event 세부 — 종류·내용·기간(시각까지)·상태·설비·등록 시각 + 그 시간 그 설비에 있던 배치(가공 = 실적·저장 계획 · 남아 있던 것 = 대기). */
function EventDetail({ H, S, it, onClose }) {
  const s = Math.min(...it.parts.map(p => p.start)), e = Math.max(...it.parts.map(p => p.end)), nh = V.nowH(H), dur = e - s
  const lanes = [...new Set(it.parts.map(p => p.lane))]
  const lab = id => (H.lanes.find(l => l.id === id) || {}).label || id
  const hits = []
  lanes.forEach(ln => { const p = it.parts.find(x => x.lane === ln)
    ;[...(H.hist_actual || []).map(b => [b, '실적']), ...((S && S.fwd) || []).map(b => [b, '계획'])].forEach(([b, src]) => {
      if (b.kind === 'maint' || b.lane !== ln || !(b.start < p.end && b.end > p.start)) return
      if (src === '계획' && hits.some(h => h.lane === ln && h.batch === b.batch && Math.abs(h.s - b.start) < 0.5)) return
      hits.push({ lane: ln, batch: b.batch, stream: b.stream, s: b.start, e: b.end, src }) })
    // 다음 설비를 기다리며 그 설비에 남아 있던 물질(대기) — 정지 동안에도 남을 수 있다(정지는 가공만 멈춘다)
    ;[...(H.act_waits || []), ...((S && S.waits) || [])].forEach(w => {
      if (w.drain || w.lane !== ln || !(w.t0 < p.end && w.t1 > p.start)) return
      if (hits.some(h => h.lane === ln && h.batch === w.batch && h.src === '대기' && Math.abs(h.s - w.t0) < 0.5)) return
      hits.push({ lane: ln, batch: w.batch, stream: w.stream, s: w.t0, e: w.t1, src: '대기' }) }) })
  hits.sort((a, b) => (lanes.indexOf(a.lane) - lanes.indexOf(b.lane)) || a.s - b.s)
  const dt = h => V.fmtDT(H, h)
  return (
    <div className="mask" onClick={x => { if (x.target.className === 'mask') onClose() }}>
      <div className="modal evd" style={{ maxWidth: 560 }}>
        <div className="mhead"><div className="flex items-center gap-2"><span className="t">Event</span>
          <span className={'evchip-k ' + (it.rec ? 'rec' : 'block')}>{it.rec ? '정지X' : '정지'}</span></div>
          <button className="x" onClick={onClose} aria-label="닫기">×</button></div>
        <div className="mbody">
          <table className="evd-t"><tbody>
            <tr><th>내용</th><td>{evText(it.reason)}</td></tr>
            <tr><th>기간</th><td>{dt(s)} ~ {dt(e)} <span className="evd-dim">· {dur >= 48 ? `${(dur / 24).toFixed(dur % 24 ? 1 : 0)}일` : `${Math.round(dur)}h`}</span></td></tr>
            <tr><th>상태</th><td>{e <= nh ? '지난 일' : s <= nh ? '진행 중' : '예정'}{it.rec ? ' · 일정 영향 없음' : ''}</td></tr>
            <tr><th>설비</th><td>{lanes.map(lab).join(' · ')}</td></tr>
            {it.ts && <tr><th>등록</th><td>{it.ts}</td></tr>}
          </tbody></table>
          <div className="evd-h">그 시간 설비의 배치</div>
          {hits.length ? <table className="mtab evd-b"><thead><tr><th className="l">설비</th><th className="l">배치</th><th>시작</th><th>끝</th><th>구분</th></tr></thead>
            <tbody>{hits.map((h, i) => <tr key={i}><td className="l">{lab(h.lane)}</td><td className="l">{V.isRec(h) ? '제품 B-' + V.pnum(h) : V.withLine(V.bNo(h.batch), h.stream)}</td>
              <td>{dt(h.s)}</td><td>{dt(h.e)}</td><td>{h.src}</td></tr>)}</tbody></table>
            : <div className="hint">없음</div>}
        </div>
      </div>
    </div>
  )
}

// ════════ [13-b] Event 등록 카드 — 달력에서 구간을 끌고 나면 브라우저 팝업 대신 이 카드가 사유를 받는다 ════════
// props: d = 초안 { add:[{lane,start_h,end_h}], rec, allPast, when } · H · onCommit(reason) · onCancel
//   Event는 계획을 바꾸는 입력이라 종류·기간·설비를 눈앞에 두고 사유를 적게 한다. 자주 쓰는 사유는 칩으로.
const EV_QUICK = ['정기 정비', '설비 고장', '안전점검', '세정·청소', '부품 교체']
// 달력 위 Event 덧칠은 '아직 계획 막대가 안 생긴 동안'만 쓴다 — 계획(fwd)에 같은 자리 🔧 막대가 있으면 그 막대가 정답이다.
//   두 화면(생산관리·생산계획)이 같은 막대(viz의 빗금/점선)로 Event를 보여야 그림이 안 갈린다
// 같은 설비·같은 종류의 정비 막대가 이 Event 구간과 겹치면 '이미 그려졌다'. 시작 시각 일치로 재면 겹치는 정비 둘을
//   서버가 합집합 막대 하나로 그렸을 때 둘째가 매칭되지 않아 그 위에 덧칠이 한 번 더 그려졌다.
const evDrawn = (fwd, b) => (fwd || []).some(x => x.kind === 'maint' && x.lane === b.lane && !!x.rec === !!b.rec && x.start < b.end_h - 1e-6 && b.start_h < x.end - 1e-6)
// 덧칠 모양도 viz의 막대와 같은 언어 — 정지=레몬 빗금+실선, 정지X=옅은 채움+점선
//   빗금은 135deg다. viz의 막대는 왼쪽 아래→오른쪽 위(/)로 긋는데, CSS 45deg는 반대(\)로 눕고
//   1.2px 선이 대각으로 눌려 거의 안 보인다 — 나란히 그려 놓고 확인한 값이다.
//   색은 viz와 같은 테마 토큰(--ev-*) — 낮엔 갈색 빗금·진한 테두리, 밤엔 레몬. 여기만 레몬을 박아 두면 낮에 덧칠만 사라진다
const evSty = b => b.rec
  ? { background: 'var(--ev-rec-fill)', border: '1.5px dashed var(--ev-line)', borderRadius: 3 }
  : { background: 'repeating-linear-gradient(135deg,var(--ev-hatch) 0 1.2px,var(--ev-base-fill) 1.2px 5px)', border: '1.5px solid var(--ev-line)', borderRadius: 3 }
// 덧칠 위를 눌렀을 때 — 덧칠은 툴팁만 맡고, 클릭은 그 자리 밑의 배치 막대에 넘긴다(리포트가 열려야 한다)
const evPass = e => { const els = document.elementsFromPoint(e.clientX, e.clientY)
  const bar = els.find(el => el !== e.currentTarget && el.closest && el.closest('[data-bid]'))
  if (bar) { e.stopPropagation(); bar.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY })) } }
/* Event 묶음 한 자리 — **칩·이력·수정이 모두 이 함수로 묶는다.**
 * 같은 기간·같은 종류·같은 사유면 설비가 여럿이어도 한 건이다(하루 정비로 설비를 전부 세우면
 *   열한 칩이 늘어서 스케줄 밑이 지저분해진다).
 * `sig` 는 이력(localStorage)의 열쇠이기도 하다 — 두 곳이 다른 자로 묶으면 이력에서 고친 것이
 *   어느 Event 인지 못 찾는다. 그래서 묶는 자리를 하나만 둔다. */
function evGroups(H, blackouts) {
  if (!H) return []
  const by = {}
  ;(blackouts || []).forEach((b, i) => {
    const s = V.dateAt(H, b.start_h), e = V.dateAt(H, b.end_h - 1)
    const when = `${s.getMonth() + 1}/${s.getDate()}~${e.getMonth() + 1}/${e.getDate()}`
    const key = when + '|' + (b.rec ? 'X' : 'S') + '|' + (b.reason || '')
    const g = by[key] = by[key] || { when, rec: !!b.rec, reason: b.reason || '', lanes: [], idx: [],
                                     b, y: s.getFullYear(), m: s.getMonth() + 1 }
    const lb = (H.lanes.find(l => l.id === b.lane) || {}).label || b.lane
    if (lb && !g.lanes.includes(lb)) g.lanes.push(lb)
    g.idx.push(i)
  })
  return Object.values(by)
    .map(g => ({ ...g, sig: `date_${g.when}_${g.rec ? 'X_' : ''}${g.reason}_${g.lanes.join(', ')}` }))
    .sort((a, c) => a.b.start_h - c.b.start_h)
}

/* 등록한 Event 를 나중에 고치는 카드 — 종류·사유·기간. 등록 카드와 같은 모양이라 낯설지 않다.
 * 기간은 **날짜 단위**로만 고친다(시각까지 고치게 하면 달력에서 그린 것과 어긋나기 쉽다).
 * 이미 지나간 구간은 정지로 되돌릴 수 없다 — 지난 일로 설비를 세우면 이미 돌아간 실적과 어긋난다. */
function EventEditCard({ g, H, onApply, onCancel }) {
  const iso = h => { const d = V.dateAt(H, h); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  const [kind, setKind] = useState(g.rec ? 'rec' : 'block')
  const [reason, setReason] = useState(g.reason || '')
  const [from, setFrom] = useState(iso(g.b.start_h))
  const [to, setTo] = useState(iso(g.b.end_h - 1))
  const ref = useRef(null)
  useEffect(() => { ref.current && ref.current.focus() }, [])
  const h0 = V.dateAt(H, 0).getTime()
  const hOf = d => { const [y, m, dd] = String(d).split('-').map(Number)
    return isNaN(y) ? null : (new Date(y, m - 1, dd).getTime() - h0) / 3600000 }
  const sH = hOf(from), eH = hOf(to)
  const bad = sH == null || eH == null ? '날짜 미선택' : (eH < sH ? '끝이 시작보다 빠름' : '')
  const past = eH != null && eH + 24 <= V.nowH(H)
  const rec = past ? true : kind === 'rec'     // 지난 구간은 언제나 기록만
  return (
    <div className="evdraft" role="dialog" aria-label="Event 수정">
      <div className="evdraft-h">
        <span className="evkind" role="radiogroup" aria-label="종류">
          <button type="button" role="radio" aria-checked={!rec} disabled={past} className={'evchip-k big block' + (!rec ? ' on' : '')} onClick={() => setKind('block')}>정비(정지)</button>
          <button type="button" role="radio" aria-checked={rec} className={'evchip-k big rec' + (rec ? ' on' : '')} onClick={() => setKind('rec')}>{past ? '지난 구간 · 정지X' : '정비(정지X)'}</button>
        </span>
        <b className="font-display evdraft-when">수정</b>
        <span className="evdraft-lanes">{g.lanes.join(' · ') || '—'}</span>
      </div>
      <div className="evdraft-row" style={{ marginTop: 6 }}>
        <input type="date" value={from} onChange={e => setFrom(e.target.value)} aria-label="시작일" />
        <span style={{ color: 'var(--mute)' }}>~</span>
        <input type="date" value={to} onChange={e => setTo(e.target.value)} aria-label="끝일" />
        {bad && <span style={{ color: 'var(--bad)', fontSize: 12 }}>{bad}</span>}
      </div>
      <div className="evdraft-quick">{EV_QUICK.map(q => <button key={q} type="button" className={'evq' + (reason === q ? ' on' : '')} onClick={() => setReason(q)}>{q}</button>)}</div>
      <div className="evdraft-row">
        <input ref={ref} value={reason} onChange={e => setReason(e.target.value)} placeholder="내용"
          onKeyDown={e => { if (e.key === 'Enter' && !bad) onApply({ reason: reason.trim(), rec, start_h: sH, end_h: eH + 24 }); if (e.key === 'Escape') onCancel() }} />
        <button type="button" className="btn sm" onClick={onCancel}>취소</button>
        <button type="button" className="btn sm evgo" disabled={!!bad} onClick={() => onApply({ reason: reason.trim(), rec, start_h: sH, end_h: eH + 24 })}>적용</button>
      </div>
    </div>
  )
}

function EventDraftCard({ d, H, build, onCommit, onCancel }) {
  const [reason, setReason] = useState('')
  const [kind, setKind] = useState(d.kind)   // 종류는 카드에서 바꾼다 — 드래그 전 토글을 잘못 뒀어도 여기서 고친다
  const ref = useRef(null)
  useEffect(() => { ref.current && ref.current.focus() }, [])
  const r = build(kind)                        // 고른 종류로 실제 구간·막힌 설비를 다시 계산
  const lanes = [...new Set(r.add.map(x => (H.lanes.find(l => l.id === x.lane) || {}).label || x.lane))]
  return (
    <div className="evdraft" role="dialog" aria-label="Event 등록">
      <div className="evdraft-h">
        <span className="evkind" role="radiogroup" aria-label="종류">
          <button type="button" role="radio" aria-checked={!r.rec} disabled={d.allPast} className={'evchip-k big block' + (!r.rec ? ' on' : '')} onClick={() => setKind('block')}>정비(정지)</button>
          <button type="button" role="radio" aria-checked={r.rec} className={'evchip-k big rec' + (r.rec ? ' on' : '')} onClick={() => setKind('rec')}>{d.allPast ? '지난 구간 · 정지X' : '정비(정지X)'}</button>
        </span>
        <b className="font-display evdraft-when">{r.when}</b>
        <span className="evdraft-lanes">{lanes.join(' · ') || '—'}</span>
      </div>
      {r.blocked.length > 0 && <div className="evdraft-blocked">반응 중이라 세울 수 없음: {r.blocked.join(', ')}</div>}
      <div className="evdraft-quick">{EV_QUICK.map(q => <button key={q} type="button" className={'evq' + (reason === q ? ' on' : '')} onClick={() => setReason(q)}>{q}</button>)}</div>
      <div className="evdraft-row">
        <input ref={ref} value={reason} onChange={e => setReason(e.target.value)} placeholder="내용"
          onKeyDown={e => { if (e.key === 'Enter') onCommit(reason.trim(), kind); if (e.key === 'Escape') onCancel() }} />
        <button type="button" className="btn sm" onClick={onCancel}>취소</button>
        <button type="button" className="btn sm evgo" disabled={!r.add.length} onClick={() => onCommit(reason.trim(), kind)}>등록</button>
      </div>
    </div>
  )
}

// 두 번 눌러 확정하는 버튼 — 브라우저 confirm 대신. 1차 클릭에 '한 번 더' 상태가 되고 4초 안에 다시 누르면 실행.
//   되돌릴 수 없는 삭제·재생성에만 쓴다. 팝업이 없으니 화면 톤이 안 깨지고, 취소는 그냥 두면 된다
function ArmButton({ onConfirm, armLabel = '한 번 더 누르면 실행', className = 'btn sm', title, children, style }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t) }, [armed])
  return <button type="button" className={className + (armed ? ' armed' : '')} title={title} style={style}
    onClick={() => { if (armed) { setArmed(false); onConfirm() } else setArmed(true) }}>{armed ? armLabel : children}</button>
}

// ════════ [13-b] 배치 정리 탭 — 기록이 잘못 남은 배치를 계산에서 빼는 화면 ════════
/* 왜 필요한가 — MES 에는 잘못 남은 기록이 있다. 끝 시각이 안 찍혀 며칠짜리로 남거나, 번호를
   잘못 눌러 엉뚱한 배치에 붙은 것. 그대로 두면 그 하나가 간트를 덮고 평균·달성률까지 흔든다.
   무엇이 잘못인지는 데이터로 못 가린다 — 현장이 안다. 그래서 판단은 사람이 하고,
   화면은 **고르기 쉽게** 총 시간 순으로 세워 주기만 한다.
   여기서 뺀 배치는 서버가 데이터를 읽는 단계에서 통째로 지우므로, 간트·공정 현황·배치 리포트·
   월 집계·데이터 분석이 전부 같은 자료를 보게 된다(화면마다 따로 거르면 한 곳이 빠진다). */
/* 공정 데이터 탭 — 배치·구간별 실측 집계(평균·편차·최대·최소).
 * 세부 공정 그래프가 '한 배치 한 공정의 흐름'을 보여준다면, 이 탭은 **여러 배치를 가로로 세워
 * 구간마다 값이 어떻게 흩어지는지**를 본다. 그래야 '이 배치만 이상한가, 원래 그런가'가 갈린다.
 * ※ props: H = 서버 데이터 전체 */
/* ════════ 공정 데이터 > 공정 분석(옛 '최근 배치 한눈에') ════════
 * 아침에 탭을 열면 **최근에 들어간 배치들**의 세부 공정 그래프가 스텝 순서대로 서고, 어느 구간이 문제였을 수 있는지가
 * 카드 테두리와 꼬리말로 표시된다. 판정은 네 가지만 — 구간 집계(step_data)와 스케줄로
 *   이탈       구간 평균이 관리범위 밖(온도·유량)                     → 빨강
 *   시간 초과  스텝 실제 소요가 설계 배치타임을 2% 넘게 넘음(배치 리포트와 같은 자) → 빨강
 *   주의       최소~최대(곡선 끝값)가 관리범위를 넘음 · 구간 소요가 설계의 120% 초과 → 주황
 *   참고       그 해 다른 배치들의 같은 구간 평균에서 2σ 넘게 떨어짐(규격 이탈이 아니라 '남들과 다르다') → 회색
 * 특이사항은 Event(설비 정지) 기록과 배치 리포트의 '특이사항(작성)' 메모를 모은다.
 * 그래프는 **보이는 카드부터** 받아 온다 — 한 배치가 스텝 열 몇 개라 한꺼번에 받으면 첫 화면이 느리다. */
const SD_LANE_STEP = { R1_A: ['1차합성', 'A'], R1_B: ['1차합성', 'B'], R2_A: ['2차합성', 'A'], R2_B: ['2차합성', 'B'],
  PRE: ['Pre정제', ''], D1: ['1차정제', ''], D2: ['2차정제', ''], D3: ['3차정제', ''] }   // 구간 집계가 있는 공정만(필터·용매제거·충진은 집계가 없다)
const SD_LANE_ORDER = ['R1_A', 'R1_B', 'R2_A', 'R2_B', 'FILTER', 'DRYER', 'PRE', 'D1', 'D2', 'D3', 'FILL']
const SD_DES_KEY = { R1_A: '1차합성', R1_B: '1차합성', R2_A: '2차합성', R2_B: '2차합성', FILTER: '필터', DRYER: '용매제거', PRE: 'Pre정제', D1: '1차정제', D2: '2차정제', D3: '3차정제', FILL: '충진' }

/* 실적 막대 하나 → 세부 공정 그래프 카드(ProcGraphCard·ProcGraphModal 이 받는 모양). 공정 데이터 탭의 세 자리가 같이 쓴다 */
function sdCardOf(H, b) {
  const nh = V.nowH(H), bid = '' + b.batch, step = V.STEPNM[b.lane] || b.lane
  return { num: parseInt(bid.split('#').pop()) || 7, status: step, lab: bid, bid, step, tank: V.TANK[b.lane] || '', lane: b.lane, stream: b.stream || '',
    start: b.start, end: b.end, color: V.isRec(b) ? V.C.prodB : V.C.accent, cur: b.start <= nh && nh < b.end }
}

/* 그래프 카드 — 화면에 들어올 때 받아 온다. flags 가 있으면 테두리 색과 꼬리말로 '여기가 문제일 수 있다'를 말한다 */
function LazyGraphCard({ H, card, onOpen, flags, gh, onGauges, ph }) {   // ph = 그린 칸의 높이(재어 넘긴다) — 불러오는 동안도 같은 높이라 쪽 맞춤이 안 흔들린다
  const ref = useRef(null)
  const [show, setShow] = useState(false)
  useEffect(() => {
    const el = ref.current; if (!el) return
    if (typeof IntersectionObserver === 'undefined') { setShow(true); return }
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { setShow(true); io.disconnect() } }, { rootMargin: '240px' })
    io.observe(el); return () => io.disconnect()
  }, [])
  const worst = flags.some(f => f.sev === 'bad') ? 'bad' : flags.some(f => f.sev === 'warn') ? 'warn' : flags.length ? 'note' : ''
  return <div ref={ref} className={'sdcell' + (worst ? ' ' + worst : '')}>
    {show ? <ProcGraphCard H={H} card={card} onOpen={onOpen} gh={gh} onGauges={onGauges} />
      : <div className="rpcard" style={{ minHeight: ph || 110 }}><div className="rpcard-h"><b>{card.lab}</b><span className="hint">{card.step} · {V.fmtDT(H, card.start)} → {V.fmtDT(H, card.end)}</span></div><div className="hint">그래프 불러오는 중…</div></div>}
    {/* 판정은 한 줄 요약(종류별 건수) — 꼬리말을 줄줄이 달면 실측에서 카드 하나가 400px 을 넘어 한 화면에 두 줄(넷)이 못 섰다.
        건별 내용은 마우스 상자와 아래 '이상점 · 특이사항' 표 */}
    {/* 판정 줄 자리는 판정이 없어도 둔다 — 칸 높이가 같아야 그래프 높이(gh)를 첫 칸으로 잰 셈이 다음 줄에도 맞는다
        (판정 없는 첫 칸으로 재면 판정 줄이 붙은 다음 줄이 20px 넘쳐 두 줄이 첫 화면에 못 섰다) */}
    {(() => { const kinds = ['이탈', '시간 초과', '주의', '구간 지연', '참고'].map(k => [k, flags.filter(f => f.kind === k)]).filter(x => x[1].length)
      return <div className="sdflag1" title={flags.length ? flags.map(f => `${f.kind} ${f.text}`).join(String.fromCharCode(10)) : undefined}>{kinds.map(([k, fs]) => <b key={k} className={fs[0].sev}>{k} {fs.length}</b>)}</div> })()}
  </div>
}

function RecentBatchesPanel({ H, year, openGraph }) {
  const [n, setN] = useState(4)   // 배치 수 — 기본 넷(공정 하나를 고르면 2×2 로 한 화면, 현장: "4배치가 한 화면에 딱")
  // 그래프 높이 — 첫 그래프 줄의 윗변과 카드에서 그림을 뺀 높이를 재서, 두 줄(넷) + 다음 배치 머리 한 줄이 화면에 드는 만큼.
  //   화면이 바뀌면(창 크기) 다시 잰다. 150~260px 안에서.
  const firstRef = useRef(null)
  const [gh, setGh] = useState(200)
  const [phH, setPhH] = useState(0)   // 그린 그래프 칸(카드)의 높이 — 아직 안 그린 칸('불러오는 중')도 이 높이로 세운다
  useLayoutEffect(() => {
    const g = firstRef.current; if (!g) return
    const main = g.closest('main'); if (!main) return
    // 카드에서 그림을 뺀 높이 — 첫 줄 두 칸 중 큰 쪽(판정 요약 줄까지 칸 전체로 잰다)
    const cells = [...g.querySelectorAll('.sdcell')].slice(0, 2).map(c => [c, c.querySelector('.pgplot svg')]).filter(x => x[1])
    if (!cells.length) return
    const top = g.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop
    const chrome = Math.max(...cells.map(([c, sv]) => c.getBoundingClientRect().height - sv.getBoundingClientRect().height))
    const card1 = cells[0][0].querySelector('.rpcard'), ch1 = card1 ? Math.round(card1.getBoundingClientRect().height) : 0
    if (ch1 && Math.abs(ch1 - phH) > 2) setPhH(ch1)
    const avail = main.clientHeight - top - 34 - 12 - 30   // 34 = 쪽 단추 한 줄 · 12 = 줄 간격 · 30 = 카드 아래 여백 16 + 본문 아래 여백 12 + 2(배치 머리는 쪽 위 한 줄 — top 에 든다)
    const want = Math.max(150, Math.min(260, Math.floor(avail / 2 - chrome)))
    if (Math.abs(want - gh) > 2) setGh(want)
  })
  useEffect(() => { const f = () => setGh(200); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [])
  const [sel, setSel] = useState([])        // 골라 본 배치들 — 비어 있으면 최근 n배치(기본). 여러 개를 같이 켜 견준다
  // 범례 — 그래프마다 알려 온 계기 목록을 공정별로 모은다({공정 열쇠: [{key, tag, name, unit, col, on}]}). 고르면 그 공정의 그래프가 한꺼번에 따라 그린다
  //   (세부 그래프 범례와 같은 저장 — 현장 2026-10-23: "범례가 없어 그래프가 많아 지저분하고 어떤 게 어떤 건지 — 보고 싶은 것만, 화면에 보이는 거 모두 일괄로")
  const [gmap, setGmap] = useState({})
  const onGauges = useCallback((k, gs) => setGmap(m => {
    const prev = m[k] || [], byKey = new Map(prev.map(g => [g.key, g]))
    gs.forEach(g => { const o = byKey.get(g.key); byKey.set(g.key, o ? { ...o, on: g.on } : { key: g.key, tag: g.tag, name: g.name, unit: g.unit, col: g.col, on: g.on }) })
    const next = [...byKey.values()]
    return JSON.stringify(next) === JSON.stringify(prev) ? m : { ...m, [k]: next }
  }), [])
  const toggleAll = (k, key) => { const cur = new Set((gmap[k] || []).filter(g => g.on).map(g => g.key)); if (cur.has(key)) cur.delete(key); else cur.add(key); pgOnSave(k, [...cur]) }
  const [limAll, setLimAll] = useState(() => pgOnLoad('__limits') === true)
  // 큰 그래프(팝업)의 범례에서 '관리범위'를 켜고 끄면 카드들은 따라 그리는데, 이 단추만 옛 모양으로 남아 첫 누름이 헛돌았다 — 같은 기억을 듣는다
  useEffect(() => { const f = (k, val) => { if (k === '__limits') setLimAll(val === true) }
    PG_ON_SUBS.add(f); return () => { PG_ON_SUBS.delete(f) } }, [])
  const [stepF, setStepF] = useState('')    // 공정 탭(빈 값 = 전체 공정)
  const nh = V.nowH(H)
  // 찾기 후보 — 실적의 모든 배치(해를 가리지 않는다 — 지난해 배치를 꺼내 견주는 자리다), 최근 착수 순
  const allNames = useMemo(() => { const first = new Map()
    ;(H.hist_actual || []).forEach(b => { if (b.kind === 'maint') return; const nm = '' + b.batch; if (/^nan/i.test(nm)) return; const s0 = first.get(nm); if (s0 == null || b.start < s0) first.set(nm, b.start) })
    return [...first.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]) }, [H])
  const pickName = nm => setSel(x => x.includes(nm) ? x : [...x, nm])
  // 공정 탭 — 설비 순서대로 공정 이름 하나씩(합성 A·B 는 한 공정)
  const stepTabs = useMemo(() => { const out = []; SD_LANE_ORDER.forEach(l => { const nm = V.STEPNM[l] || l; if (!out.includes(nm)) out.push(nm) }); return out }, [])
  const stepLanes = stepF ? new Set(SD_LANE_ORDER.filter(l => (V.STEPNM[l] || l) === stepF)) : null
  const yy = String(year % 100).padStart(2, '0')
  const base = b => ('' + b).replace(/([#0-9])[ABab]$/, '$1')   // '26#77A' → '26#77' — 집계 표의 배치 이름과 맞춘다
  // 최근 배치 — 실적에서 착수가 늦은 순. 머리에서 고른 해의 배치만, 정비·번호 없는 자리는 뺀다.
  //   배치를 골라 두었으면(sel) 그 배치들만 — 해를 가리지 않는다(지난해 배치와 견주는 자리).
  //   **공정을 골랐으면 그 공정을 거친 배치 중 그 공정을 늦게 시작한 순으로 n개** — 최근 n배치를 먼저 고르고 그 공정만 남기면 아직 그 공정에
  //   못 간 최근 배치가 자리를 차지해 '8배치'에 넷, '4배치'에 하나만 섰다(현장 2026-10-21).
  const batches = useMemo(() => {
    const first = new Map(), blocks = new Map(), atStep = new Map(), pickSet = sel.length ? new Set(sel) : null
    ;(H.hist_actual || []).forEach(b => {
      if (b.kind === 'maint') return
      const nm = '' + b.batch; if (/^nan/i.test(nm)) return
      if (pickSet ? !pickSet.has(nm) : (/^\d{2}#/.test(nm) && nm.slice(0, 2) !== yy)) return
      const s0 = first.get(nm); if (s0 == null || b.start < s0) first.set(nm, b.start)
      if (stepLanes && stepLanes.has(b.lane)) { const s1 = atStep.get(nm); if (s1 == null || b.start > s1) atStep.set(nm, b.start) }
      if (!blocks.has(nm)) blocks.set(nm, [])
      blocks.get(nm).push(b)
    })
    const arr = [...(stepLanes && !pickSet ? atStep : first).entries()].sort((a, b) => b[1] - a[1])
    return (pickSet ? arr : arr.slice(0, n))
      .map(([nm]) => ({ id: nm, start: first.get(nm), blocks: blocks.get(nm).slice().sort((a, b) => (SD_LANE_ORDER.indexOf(a.lane) - SD_LANE_ORDER.indexOf(b.lane)) || (a.start - b.start)) }))
  }, [H, n, yy, sel, stepF])   // eslint-disable-line react-hooks/exhaustive-deps -- stepLanes 는 stepF 에서 나온다
  const rows = (H.step_data && H.step_data.rows) || []
  const items = Object.fromEntries(((H.step_data && H.step_data.items) || []).map(i => [i.key, i]))
  const PS = (H.process_spec && H.process_spec.phases_by_step) || {}
  const DES = (H.process_spec && H.process_spec.step_des) || {}
  // **이름으로 가를 때는 가린 이름도 본다** — 마스킹이 켜지면 집계 표·구간 정의의 이름은 '공정1'이 되는데 설비 코드는 그대로다
  const same = (a, b) => a === b || a === V.mk(b) || V.mk(a) === b
  const specOf = (step, phase) => { const k = Object.keys(PS).find(s2 => same(s2, step)); return k ? (PS[k] || []).find(p => p.phase === phase) : null }
  const desOf = lane => { const k = SD_DES_KEY[lane]; return k ? (DES[k] != null ? DES[k] : DES[V.mk(k)]) : null }
  // 그 해 전체의 구간별 평균·σ — '남들과 다르다' 판정의 기준선(구간별 집계 표의 노란 칸과 같은 자)
  const stat = useMemo(() => {
    const acc = {}
    rows.forEach(r => {
      if (/^\d{2}#/.test('' + r.batch) && ('' + r.batch).slice(0, 2) !== yy) return
      if (r.avg == null || r.item === 'dur') return
      const k = r.step + '|' + r.phase + '|' + r.item; (acc[k] = acc[k] || []).push(+r.avg)
    })
    const out = {}
    Object.entries(acc).forEach(([k, vs]) => { const m = vs.reduce((a, x) => a + x, 0) / vs.length
      out[k] = { m, sd: Math.sqrt(vs.reduce((a, x) => a + (x - m) * (x - m), 0) / vs.length), n: vs.length } })
    return out
  }, [rows, yy])
  const fmt = v => v == null ? '—' : String(Math.round(v * 10) / 10)
  // 한 배치의 스텝(막대) 하나에 대한 판정 목록
  const flagsOf = (bid, b) => {
    const out = [], stepNm = V.STEPNM[b.lane] || b.lane
    const des = desOf(b.lane)
    if (des && b.end <= nh && (b.end - b.start) > des * 1.02)
      out.push({ sev: 'bad', kind: '시간 초과', text: `배치타임 ${Math.round(b.end - b.start)}h · 설계 ${des}h`, step: stepNm })
    const ls = SD_LANE_STEP[b.lane]; if (!ls) return out
    const [stepReal, line] = ls, stm = (b.stream || line || '').toUpperCase()
    rows.filter(r => base(r.batch) === base(bid) && same(r.step, stepReal) && (!r.line || !stm || ('' + r.line).toUpperCase() === stm)).forEach(r => {
      const sp = specOf(r.step, r.phase), it = items[r.item] || {}, unit = it.unit || ''
      const nm = `${r.phase} ${it.name || r.item}`
      // 집계 평균이 곡선의 최소~최대 **밖**인 칸(r.raw) — 집계 표와 설정의 태그가 서로 다른 계기를 보고 있을 수 있다
      //   (구간별 집계 표가 주황 '곡선' 줄로 따로 적는 그 칸). 관리범위 판정은 **그래프가 그리는 곡선 쪽**으로 한다 —
      //   집계 값으로 재면 한 배치에 '이탈' 수십 건이 쏟아져 진짜 이탈이 묻힌다(사내 연습 DB 에서 실제로 그랬다).
      const useRaw = !!(r.raw && r.raw.min != null && r.raw.avg != null)
      const avg = useRaw ? r.raw.avg : r.avg, mn = useRaw ? r.raw.min : r.min, mx = useRaw ? r.raw.max : r.max
      const srcTag = useRaw ? '(곡선)' : ''
      if (sp && avg != null) {
        // 관리범위는 **계기 열쇠**로 적혀 있다(설정 › 기타 › 관리범위 — top·reflux). 집계 지표 열쇠(temp_top·flow_rfx)로 찾으면 탑온도·Reflux 에
        //   넣은 범위가 이 판정에 안 닿는다(세부 그래프는 그 범위로 재는데 공정 분석만 조용했다). 짝은 서버 `stepdata.ITEM_SERIES` 와 같다
        const limKey = r.item === 'temp_top' ? 'top' : r.item === 'flow_rfx' ? 'reflux' : r.item
        const rng = sp.lim ? (sp.lim[limKey] || null) : (r.item === 'temp' ? [sp.temp_lo, sp.temp_hi] : (r.item === 'flow' ? [sp.flow_lo, sp.flow_hi] : null))
        if (rng && rng[0] != null && rng[1] != null && (rng[1] - rng[0]) > 0) {
          if (avg < rng[0] || avg > rng[1]) out.push({ sev: 'bad', kind: '이탈', text: `${nm} 평균 ${fmt(avg)}${unit}${srcTag} · 관리 ${fmt(rng[0])}~${fmt(rng[1])}`, step: stepNm, phase: r.phase })
          else if ((mx != null && mx > rng[1]) || (mn != null && mn < rng[0]))
            out.push({ sev: 'warn', kind: '주의', text: `${nm} 최소~최대 ${fmt(mn)}~${fmt(mx)}${unit}${srcTag} · 관리 ${fmt(rng[0])}~${fmt(rng[1])} 벗어남`, step: stepNm, phase: r.phase })
        }
        if (r.item === 'dur' && sp.dur_h && r.avg > sp.dur_h * 1.2)
          out.push({ sev: 'warn', kind: '구간 지연', text: `${r.phase} 소요 ${fmt(r.avg)}h · 설계 ${sp.dur_h}h`, step: stepNm, phase: r.phase })
      }
      const st = stat[r.step + '|' + r.phase + '|' + r.item]
      // 값이 지나가는 구간(승온·냉각 — sp.ramp)은 다른 배치와 견주지 않는다(현장 2026-10-21: "힛업이나 쿨링은 SPC 하지 말자"). 소요시간은 위의 '구간 지연'이 본다
      if (r.item !== 'dur' && !(sp && sp.ramp) && st && st.n >= 3 && st.sd > 1e-9 && r.avg != null && Math.abs(r.avg - st.m) > 2 * st.sd)
        out.push({ sev: 'note', kind: '참고', text: `${nm} ${fmt(r.avg)}${unit} — 다른 배치 평균 ${fmt(st.m)} ±${fmt(2 * st.sd)}`, step: stepNm, phase: r.phase })
    })
    return out
  }
  // 특이사항 — 배치 리포트의 '특이사항(작성)' 메모(서버)와 Event(설비 정지, 생산계획 탭에서 그린 것)
  const [memos, setMemos] = useState({})
  useEffect(() => {
    let live = true
    batches.forEach(bt => {
      if (memos[bt.id] !== undefined) return
      getMemo(`fp_batch_note_${bt.id}`).then(j => { if (live) setMemos(m => ({ ...m, [bt.id]: (j.rows || []).slice(0, 2) })) })
        .catch(() => { if (live) setMemos(m => ({ ...m, [bt.id]: [] })) })
    })
    return () => { live = false }
  }, [batches])
  const evs = (() => { try { const v = JSON.parse(localStorage.getItem('fp_events') || '[]'); return Array.isArray(v) ? v : [] } catch { return [] } })()
  const eventsOf = bt => V.evLines(H, bt.blocks, evs, (H.act_waits || []).filter(w => w.batch === bt.id))   // 한 Event 에 한 줄(배치 리포트와 같은 자)
  const cardOf = b => sdCardOf(H, b)
  const per = batches.map(bt => {
    const fl = bt.blocks.filter(b => !stepLanes || stepLanes.has(b.lane)).map(b => ({ b, flags: flagsOf(bt.id, b) }))   // 공정 탭을 고르면 그 공정의 막대만
    const curB = bt.blocks.find(b => b.start <= nh && nh < b.end), last = bt.blocks[bt.blocks.length - 1]
    const mergedTo = (H.merged_into || {})[bt.id]
    const where = curB ? `${V.STEPNM[curB.lane] || curB.lane} 진행 중` : (last && last.lane === 'FILL' && last.end <= nh ? '충진 완료'
      : mergedTo ? `${last ? (V.STEPNM[last.lane] || last.lane) + '까지 → ' : ''}${mergedTo} 로 이어짐` : (last ? `${V.STEPNM[last.lane] || last.lane} 끝 · 다음 설비 대기` : ''))
    return { bt, fl, where, ev: eventsOf(bt), memo: memos[bt.id] || [] }
  }).filter(p => !stepLanes || p.fl.length)   // 공정 탭을 골랐으면 그 공정을 지난 배치만 — 빈 줄에 '이상 없음'을 달면 거짓이 된다
  // 집계 판정(구간별 집계 — 배치 단위라 호기가 없다)은 한 배치의 같은 공정 막대 둘(Pre정제 A분·B분 · 재작업)에 똑같이 붙는다 — 카드에는 둘 다 두되
  //   요약 건수와 '이상점 · 특이사항' 표에는 한 번만 센다(두 번 세면 이탈 1건이 2건으로 보였다). 막대마다 다른 판정(시간 초과 등)은 글이 달라 그대로 남는다
  const all = (() => { const seen = new Set(); return per.flatMap(p => p.fl.flatMap(x => x.flags.map(f => ({ ...f, id: p.bt.id }))))
    .filter(f => { const k = [f.id, f.kind, f.step, f.phase, f.text].join('|'); if (seen.has(k)) return false; seen.add(k); return true }) })()
  const cnt = k => all.filter(f => f.kind === k).length
  const nNote = per.reduce((a, p) => a + p.ev.length + p.memo.length, 0)
  // 한 화면 쪽 — 그래프 칸을 배치 순서대로 한 줄로 펴서(배치 머리는 그 쪽에서 그 배치의 첫 칸 앞에) 화면에 드는 만큼씩(두 줄).
  //   전에는 4배치 × 공정 열 장 남짓이 세로로 3,000px 이어졌다(현장: "한 화면에 못 담는 것은 페이지로 한 화면에서 끊기게")
  const cells = per.flatMap((p2, pi) => p2.fl.map((x, xi) => ({ p: p2, pi, x, xi })))
  const pg = usePaged(cells, { name: 'sdcells', key: n + '|' + stepF + '|' + sel.join(','), unit: '.sdcell', cols: typeof window !== 'undefined' && window.innerWidth <= 1100 ? 1 : 2, min: 1 })
  const pgRef = pg.ref
  const stepGridRef = useCallback(el => { firstRef.current = el; pgRef(el) }, [pgRef])   // 공정을 골랐을 때 — 격자 하나가 쪽 상자이자 첫 그래프 줄
  // 이상점 · 특이사항 표 — 화면 아래 카드 대신 요약 숫자를 누르면 뜨는 창(그래프 쪽과 한 화면을 다투지 않게)
  const [sumOpen, setSumOpen] = useState(false)
  // 고르기 한 줄 — 배치 찾기·배치 수를 맨 앞에, 그 뒤로 공정(현장: "두 줄이면 낭비 — 스텝 줄 맨 앞에"). 배치가 없을 때도 선다
  const picker = (sum) => <div className="sdpick">
    <BatchSearch names={allNames} onPick={pickName} width={150} />
    {sel.length ? <>{sel.map(nm => <span key={nm} className="sdsel">{nm}<i onClick={() => setSel(x => x.filter(y => y !== nm))} title="빼기">×</i></span>)}
      <button className="btn sm" onClick={() => setSel([])}>되돌리기</button></>
      : <select className="inp" value={n} onChange={e => setN(+e.target.value)} aria-label="배치 수">{[2, 3, 4, 5, 8].map(k => <option key={k} value={k}>{k}배치</option>)}</select>}
    <span className="sdsep" />
    {[['', '전체'], ...stepTabs.map(s2 => [s2, s2])].map(([k, lab]) => <button key={k || 'all'} type="button" className={'evq' + (stepF === k ? ' on' : '')} onClick={() => setStepF(k)}>{lab}</button>)}
    {sum}
  </div>
  if (!batches.length) return <div className="col-span-12 card"><CardBody>{picker(null)}<div className="hint mt-2">{sel.length ? '고른 배치의 실적 없음' : `${year}년 시작 배치 없음`}</div></CardBody></div>
  return <>
    <div className="col-span-12 card">
      <CardBody>
        {picker(<button type="button" className="sdsum" onClick={() => setSumOpen(true)} title="누르면 이상점 · 특이사항 표"><b className="bad">이탈 {cnt('이탈')}</b><b className="bad">시간 초과 {cnt('시간 초과')}</b><b className="warn">주의 {cnt('주의') + cnt('구간 지연')}</b><b>참고 {cnt('참고')}</b><b>특이사항 {nNote}</b></button>)}
        {/* 공정 하나를 고르면 배치마다 그래프가 한 장이라 배치별 줄로 나누면 한 줄에 하나만 서고 오른쪽이 빈다 — 한 칸에 이어 두 장씩 깐다
            (카드 머리가 배치 이름을 말하고, 판정은 카드 아래 꼬리말이 말한다) */}
        {(() => { // 범례 — 지금 화면에 선 그래프의 공정만(설비 순서). 누르면 그 공정의 그래프가 모두 켜고 꺼진다
          const shown = [...new Set(per.flatMap(p => p.fl.map(x => String(x.b.lane).replace(/_[AB]$/, ''))))].filter(k => (gmap[k] || []).length)
          if (!shown.length) return null
          const nm = k => String(V.STEPNM[k] || V.STEPNM[k + '_A'] || k).replace(/ A$/, '')
          return <div className="sdleg">{shown.map(k => <div key={k} className="sdleg-row"><b>{nm(k)}</b>
            {gmap[k].map(g => <button key={g.key} type="button" className={'pglg' + (g.on ? ' on' : '')} onClick={() => toggleAll(k, g.key)} title={(g.name || '') + (g.tag ? ' · ' + g.tag : '')}>
              <i style={{ background: g.col, opacity: g.on ? 1 : 0.3 }} /><span>{g.tag || g.name}</span>{g.unit ? <em>[{g.unit}]</em> : null}</button>)}
          </div>)}
            <button type="button" className={'pglg lim' + (limAll ? ' on' : '')} onClick={() => { const v = !limAll; setLimAll(v); pgOnSave('__limits', v) }} title="구간별 관리범위 — 모든 그래프"><i /><span>관리범위</span></button>
          </div> })()}
        {stepF ? <div className="sdgrid" ref={stepGridRef}>{pg.rows.map(({ p, x }) => <LazyGraphCard key={p.bt.id + '|' + x.b.lane + '|' + x.b.start} H={H} card={cardOf(x.b)} onOpen={openGraph} flags={x.flags} gh={gh} onGauges={onGauges} ph={phH} />)}</div>
        // 전체 공정 — 이 쪽에 든 배치들의 머리(시작·지금 어디·판정)를 격자 위 한 줄에 모은다. 배치마다 머리 줄을 끼우면
        //   쪽마다 높이가 달라지고(배치 하나에 그래프 한 장이면 반 줄이 빈다) 한 화면 맞춤이 한 장까지 줄었다. 그래프 칸 머리가 배치 이름을 말한다
        : <div ref={pgRef}>
          <div className="sdpageh">{[...new Set(pg.rows.map(c => c.p))].map(p => { const fs = p.fl.flatMap(x => x.flags), nb = fs.filter(f => f.sev === 'bad').length, nw = fs.filter(f => f.sev === 'warn').length, nn = fs.filter(f => f.sev === 'note').length
            return <span key={p.bt.id} className="sdpb"><b>{p.bt.id}</b><span className="hint">시작 {V.fmtDT(H, p.bt.start)} · {p.where}</span>
              <span className="sdchips">{nb > 0 && <i className="bad">이탈·초과 {nb}</i>}{nw > 0 && <i className="warn">주의 {nw}</i>}{nn > 0 && <i className="note">참고 {nn}</i>}{!fs.length && <i className="ok">이상 없음</i>}{(p.ev.length + p.memo.length) > 0 && <i className="note">특이사항 {p.ev.length + p.memo.length}</i>}</span></span> })}</div>
          <div className="sdgrid" ref={firstRef}>{pg.rows.map(({ p, x }) => <LazyGraphCard key={p.bt.id + '|' + x.b.lane + '|' + x.b.start} H={H} card={cardOf(x.b)} onOpen={openGraph} flags={x.flags} gh={gh} onGauges={onGauges} ph={phH} />)}</div>
        </div>}
        {pg.bar}
      </CardBody>
    </div>
    {sumOpen && <div className="mask" onClick={e => { if (e.target.className === 'mask') setSumOpen(false) }}>
      <div className="modal" style={{ maxWidth: 1100 }}>
      <div className="mhead"><span className="t">이상점 · 특이사항</span><button className="x" onClick={() => setSumOpen(false)} aria-label="닫기">×</button></div>
      <div className="mbody">
        {!all.length && !nNote ? <div className="hint">없음</div>
          : <div className="overflow-x-auto"><table className="mtab sdtab"><thead><tr><th className="mth-m">배치</th><th>공정</th><th>판정</th><th>내용</th></tr></thead><tbody>
            {all.map((f, i) => <tr key={'f' + i}><td className="mth-m">{f.id}</td><td>{f.step}</td><td><i className={'sdk ' + f.sev}>{f.kind}</i></td><td>{f.text}</td></tr>)}
            {per.flatMap(p => [
              ...p.ev.map((x, i) => <tr key={p.bt.id + 'e' + i}><td className="mth-m">{p.bt.id}</td><td>{V.mk(x.where)}</td><td><i className="sdk note">Event</i></td><td>{V.mk(x.text)}</td></tr>),
              ...p.memo.map((m, i) => <tr key={p.bt.id + 'm' + i}><td className="mth-m">{p.bt.id}</td><td>메모</td><td><i className="sdk note">특이사항</i></td><td>{m.date ? String(m.date).slice(0, 10) + ' · ' : ''}{m.text}</td></tr>)])}
          </tbody></table></div>}
      </div>
      </div>
    </div>}
  </>
}

/* 공정 데이터 > 특이사항 — 배치별 특이사항을 한 표로. 칸 둘: 특이사항 = 배치 리포트 관계도 칸에서 적은 것(서버 메모 'fp_batch_note_<배치>' —
 *   한 번에 받는다 /api/memo?prefix=, 없으면 리포트가 모아 둔 기록을 흐리게) · Event = 그 배치가 그 설비에 있던 동안 걸린 Event(한 Event 에 한 줄).
 *   위에 찾기(배치·글자). 줄을 누르면 그 배치 리포트. 그 해에 시작한 배치 **전부**(적은 것이 없어도 한 줄), 번호순(큰 번호 먼저). */
function BatchNotesPanel({ H, S, year, openReport, showToast, onChanged }) {
  const [memo, setMemo] = useState(null)
  const [ed, setEd] = useState(null)              // 배치 번호 고치기 {id, v} — 설정 › 배치 정리의 번호 정정과 같은 저장(현장 2026-10-21: "특이사항 표에서도")
  const rename = (from, to) => { setEd(null)
    let to2 = (to || '').trim().toUpperCase()
    const yy = /^(\d{2})#/.exec(from); if (to2 && !to2.includes('#') && yy) to2 = yy[1] + '#' + to2   // 번호만 적으면 그 배치의 해 접두
    if (to2 === from) return
    renameBatch(from, to2).then(() => { if (showToast) showToast('배치번호 정정', 'ok', to2 ? from + ' → ' + to2 : from + ' 정정 취소'); return onChanged && onChanged() })
      .catch(() => { if (showToast) showToast('정정 실패', 'error') }) }
  const [q, setQ] = useState('')                  // 찾기 — 배치·특이사항·Event 글자
  useEffect(() => { let live = true
    getMemoPrefix('fp_batch_note_').then(j => { if (live) setMemo(j.keys || {}) }).catch(() => { if (live) setMemo({}) })
    return () => { live = false } }, [])
  const rows = useMemo(() => {
    if (!memo) return []
    const yy = String(year % 100).padStart(2, '0'), first = new Map()
    ;(H.hist_actual || []).forEach(b => { if (b.kind === 'maint') return; const nm = '' + b.batch
      if (/^nan/i.test(nm) || (/^\d{2}#/.test(nm) && nm.slice(0, 2) !== yy)) return
      const s0 = first.get(nm); if (s0 == null || b.start < s0) first.set(nm, b.start) })
    // **그 해 배치 전부**를 번호순(큰 번호 먼저)으로 — 적은 것이 없는 배치도 한 줄(현장 2026-10-21: "배치 넘버별로 쭉 — 특이사항 없다고 아무것도 안 나옴")
    const num = id => { const mm = /#\D*(\d+)/.exec(id); return mm ? +mm[1] : -1 }
    return [...first.entries()].sort((a, b) => (num(b[0]) - num(a[0])) || (b[1] - a[1])).map(([id, s0]) => {
      const m = (memo['fp_batch_note_' + id] || [])[0], mine = m ? String(m.text || '').trim() : ''
      const d = V.batchData(H, S, id, null), ev = (d && d.events) || []
      const text = mine || ((d && d.notes) || []).map(n => `${n[0]}: ${n[1]}`).join('\n')   // 적은 것이 없으면 리포트가 모은 기록(흐리게)
      return { id, s0, text, mine: !!mine, at: mine ? (m.ts || m.at || '') : '', ev }
    })
  }, [memo, H, S, year])
  const qq = q.trim().toLowerCase()
  const shown = qq ? rows.filter(r => [r.id, r.text, ...r.ev.map(x => x.where + ' ' + x.text)].join('\n').toLowerCase().includes(qq)) : rows
  const pg = usePaged(shown, { name: 'notes', key: q + '|' + year })   // 한 화면 쪽 — 그 해 배치 전부(60여 줄)
  if (!memo) return <div className="col-span-12 card"><CardBody><div className="hint">불러오는 중…</div></CardBody></div>
  if (!rows.length) return <div className="col-span-12 card"><CardBody><div className="hint">{year}년 배치 없음</div></CardBody></div>
  return <div className="col-span-12 card">
    <CardBody>
      <div className="bnotes-head"><input className="inp" value={q} onChange={e => setQ(e.target.value)} placeholder="배치·내용 검색" aria-label="특이사항 검색" /><span>{shown.length}배치 · 특이사항 {shown.filter(r => r.text || r.ev.length).length}</span></div>
      {shown.length ? <><table className="mtab bnotes" ref={pg.ref}><thead><tr><th className="mth-m">배치</th><th>시작</th><th className="l">특이사항</th><th className="l">Event</th><th>적은 때</th></tr></thead>
        <tbody>{pg.rows.map(r => <tr key={r.id} onClick={() => openReport && openReport(r.id)} title="누르면 배치 리포트">
          <td className="mth-m">{ed && ed.id === r.id
            ? <span className="bn-ed" onClick={e => e.stopPropagation()}><input className="inp" autoFocus value={ed.v} aria-label="배치 번호"
                onChange={e => setEd({ ...ed, v: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') rename(r.id, ed.v); if (e.key === 'Escape') setEd(null) }} />
                <button type="button" className="btn sm" onClick={() => rename(r.id, ed.v)}>저장</button></span>
            : <>{r.id}<button type="button" className="bn-pen" title="배치 번호 고치기(설정 › 배치 정리와 같은 정정 — 비우고 저장하면 원래 번호)" aria-label="배치 번호 고치기"
                onClick={e => { e.stopPropagation(); setEd({ id: r.id, v: r.id }) }}>✎</button></>}</td>
          <td>{V.fmtDT(H, r.s0).replace(/\([^)]*\)\s?/, ' ')}</td>
          <td className={'l txt' + (r.mine ? '' : ' auto')}>{r.text}</td>
          <td className="l ev">{r.ev.map((x, i) => <div key={i}><b>{x.where}</b>{x.text}</div>)}</td>
          <td>{r.at}</td>
        </tr>)}</tbody></table>{pg.bar}</> : <div className="hint">검색 결과 없음</div>}
    </CardBody>
  </div>
}

/* 공정 데이터 > 태그 — **설비마다 그 설비의 태그 전부**(현장 2026-10-21: "각 설비별로 그 설비와 관련된 tag 다 가져와서 정리 — 대시보드가 쓰는 태그는
 *   체크"). 줄 = 사내 DB 원시 표에서 찾은 태그(마지막 값·시각·표) + 대시보드가 쓰는 태그(설비 태그·배치번호·배치 기록 — 원시 표에서 못 찾았으면 '사내 DB
 *   없음/확인 전') + 현재값 캐시(MNTR_VALUE — 옛 '설비 현재값' 카드). 값이 들어오는지 보는 자리다. 자료는 열 때 받는다(/api/tag_catalog). */
const EQ_NM = { R1: '1차합성 공용', R2: '2차합성 공용', BYP: '후류탱크', ETC: '기타' }
const EQ_CODE = { R2: 'T-H041', BYP: 'T-H055' }
function TagCatalogPanel({ H }) {
  const [cat, setCat] = useState(null)
  const [q, setQ] = useState('')
  const [only, setOnly] = useState('')          // '' 전체 · 'used' 쓰는 태그 · 'bad' 값이 안 오는 쓰는 태그
  const [ser, setSer] = useState(null)          // 누른 태그 — 시계열 팝업(현장 2026-10-23: "태그 누르면 태그값 시계열로" · 누를 때 바로 읽기)
  useEffect(() => { let live = true
    getTagCatalog().then(j => { if (live) setCat(j) }).catch(() => { if (live) setCat({ groups: [], err: true }) })
    return () => { live = false } }, [H])
  const now = Date.now()
  // 한 시간 넘은 값 — 계기(설비 태그)만 본다. 배치번호·배치 기록 태그는 사람이 적는 값이라 며칠씩 그대로인 것이 정상이다
  const old = r => { if (!r.at || r.kind !== '설비 태그') return false; const t = new Date(String(r.at).replace(' ', 'T')).getTime(); return isFinite(t) && now - t > 3600e3 }
  const bad = r => r.used && r.src !== 'cache' && (r.st !== 'found' || r.v == null || old(r))
  const all = ((cat && cat.groups) || []).flatMap(g => g.rows)
  const qq = q.trim().toUpperCase()
  const keep = r => (!qq || (r.tag + ' ' + (r.name || '') + ' ' + (r.table || '')).toUpperCase().includes(qq)) && (!only || (only === 'used' ? r.used : bad(r)))
  const groups = ((cat && cat.groups) || []).map(g => ({ ...g, rows: g.rows.filter(keep) })).filter(g => g.rows.length)
  // 한 화면 쪽 — 설비 묶음(두 단 격자라 한 줄에 둘)을 화면에 남는 높이만큼씩. 전에는 106개 태그가 세로로 2,400px 이어졌다
  const pg = usePaged(groups, { name: 'tagcat', key: q + '|' + only, unit: ':scope > .tagcat-eq', cols: typeof window !== 'undefined' && window.innerWidth <= 1100 ? 1 : 2, min: 2 })
  const fmtV = r => r.v == null ? '' : typeof r.v === 'number' ? String(Math.round(r.v * 100) / 100) : String(r.v)
  const nm = e => EQ_NM[e] || TANK_KR[e] || e
  const code = e => EQ_CODE[e] || V.TANK[e] || ''
  const noIdx = Object.entries((cat && cat.tables) || {}).filter(([, x]) => x && x.no_index).map(([t]) => t)
  const slow = Object.entries((cat && cat.tables) || {}).filter(([, x]) => x && x.slow).map(([t]) => t)
  if (!cat) return <div className="col-span-12 card"><CardBody><div className="hint">불러오는 중…</div></CardBody></div>
  return <div className="col-span-12 card">
    <CardBody>
      <div className="tagcat-head">
        <input className="inp" value={q} onChange={e => setQ(e.target.value)} placeholder="태그·이름·표 검색" aria-label="태그 검색" />
        {[['', '전체'], ['used', '쓰는 태그'], ['bad', '값 안 옴']].map(([k, lab]) => <button key={k || 'all'} type="button" className={'evq' + (only === k ? ' on' : '')} onClick={() => setOnly(k)}>{lab}</button>)}
        <span className="tagcat-sum">태그 {all.length} · 쓰는 태그 {all.filter(r => r.used).length} · 값 안 옴 <b className={all.some(bad) ? 'bad' : ''}>{all.filter(bad).length}</b>
          {cat.at ? ` · 읽은 때 ${String(cat.at).slice(5, 16).replace('-', '/')}` : ''}{!cat.real ? ' · 사내 DB 연결 전' : cat.off ? ' · 태그 목록 꺼짐' : ''}</span>
      </div>
      {(noIdx.length > 0 || slow.length > 0) && <div className="tagcat-warn">{noIdx.length > 0 && <span>태그 색인이 없어 목록을 못 만든 표: {noIdx.join(', ')}</span>}{slow.length > 0 && <span>늦어서 지난번 목록: {slow.join(', ')}</span>}</div>}
      {!groups.length ? <div className="hint">{qq || only ? '검색 결과 없음' : '태그 없음'}</div>
        : <><div className="tagcat-grid" ref={pg.ref}>{pg.rows.map(g => <div key={g.eq} className="tagcat-eq">
          <div className="tagcat-eqh"><b>{nm(g.eq)}</b>{code(g.eq) && <span>{code(g.eq)}</span>}<i>{g.rows.length}</i></div>
          <table className="mtab tagcat"><thead><tr><th title="대시보드가 쓰는 태그">쓰임</th><th>태그</th><th>이름</th><th className="v">값</th><th>시각</th><th>표</th></tr></thead>
            <tbody>{g.rows.map(r => { const canSer = r.src === 'raw' && !!r.table && r.st !== 'none'   // 원시 표에 있는 태그만(현재값 캐시는 시계열이 없다)
              return <tr key={r.src + r.table + r.tag} className={cn(!r.used && 'unused', bad(r) && 'bad', canSer && 'ser')}
                onClick={canSer ? () => setSer(r) : undefined} title={canSer ? '누르면 최근 값 그래프' : undefined}>
              <td className="c" title={r.kind || ''}>{r.used ? '✓' : ''}</td>
              <td className="tg">{r.tag}</td>
              <td className="nm">{r.name}</td>
              <td className="v">{r.st === 'none' ? <i className="st">사내 DB 없음</i> : r.st === 'unknown' ? <i className="st q">확인 전</i>
                : r.v == null ? <i className="st q">값 없음</i> : <>{fmtV(r)}{r.unit && typeof r.v === 'number' ? <small> {r.unit}</small> : null}</>}</td>
              <td className={cn('t', old(r) && 'old')}>{r.at ? String(r.at).slice(5, 16).replace('-', '/') : ''}</td>
              <td className="tb">{(r.table || '').replace(/^P3_CPHF_/, '')}</td>
            </tr> })}</tbody></table>
        </div>)}</div>{pg.bar}</>}
    </CardBody>
    {ser && <TagSeriesModal row={ser} onClose={() => setSer(null)} />}
  </div>
}

/* 태그 하나의 최근 값 — 누를 때 사내 DB 에서 읽는다(서버 /api/tag_series · 10분 평균 · 읽기만). 1·7·30일.
 *   값은 그림 위 한 줄(마우스가 가리키는 칸의 시각·값, 안 가리키면 최소·최대·마지막) — 세부 공정 그래프와 같은 자리 */
function TagSeriesModal({ row, onClose }) {
  const [days, setDays] = useState(7)
  const [res, setRes] = useState(null)
  const [hov, setHov] = useState(null)          // 마우스가 가리키는 칸 번호
  const boxRef = useRef(null)
  useEffect(() => { let live = true; setRes(null); setHov(null)
    getTagSeries(row.tag, row.table, days).then(j => { if (live) setRes(j) }).catch(() => { if (live) setRes({ error: '못 읽음' }) })
    return () => { live = false } }, [row, days])
  const vals = (res && !res.error && res.vals) || null
  const g = vals ? V.tagSeriesSVG(vals, res.t0, res.step_min || 10, { w: 960, h: 260 }) : null
  const T0 = res && res.t0 ? new Date(String(res.t0).replace(' ', 'T')).getTime() : NaN
  const tAt = i => { const t = new Date(T0 + i * (res.step_min || 10) * 60e3); return `${t.getMonth() + 1}/${t.getDate()} ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}` }
  const f = v => v == null ? '—' : String(Math.round(v * 100) / 100) + (row.unit ? ' ' + row.unit : '')
  const xs = vals ? vals.filter(v => v != null) : []
  const lastI = vals ? vals.map((v, i) => v == null ? -1 : i).reduce((a, b) => Math.max(a, b), -1) : -1
  const onMove = e => { const el = boxRef.current; if (!g || !el || !vals || vals.length < 2) return
    const r = el.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width * g.w
    const i = Math.round((fx - g.x0) / (g.x1 - g.x0) * (vals.length - 1)); setHov(i < 0 || i >= vals.length ? null : i) }
  return <div className="mask" onClick={e => { if (e.target.className === 'mask') onClose() }}>
    <div className="modal" style={{ maxWidth: 1020 }}>
      <div className="mhead"><span className="t">{row.tag}</span><span className="text-[12.5px] text-muted-foreground">{row.name || ''}</span><button className="x" onClick={onClose} aria-label="닫기">×</button></div>
      <div className="mbody">
        <div className="tagser-bar">{[1, 7, 30].map(dd => <button key={dd} type="button" className={'evq' + (days === dd ? ' on' : '')} onClick={() => setDays(dd)}>{dd}일</button>)}
          <span>{row.table}</span></div>
        {!res ? <div className="hint">불러오는 중…</div> : res.error ? <div className="hint">{res.error}</div> : <>
          <div className="pg-line">{hov != null && vals[hov] !== undefined
            ? <><span className="t">{tAt(hov)}</span><span className="v"><b>{f(vals[hov])}</b></span></>
            : <><span className="t">최소</span><span className="v"><b>{f(Math.min(...xs))}</b></span><span className="t">최대</span><span className="v"><b>{f(Math.max(...xs))}</b></span>
              {lastI >= 0 && <><span className="t">마지막 {tAt(lastI)}</span><span className="v"><b>{f(vals[lastI])}</b></span></>}</>}</div>
          <div ref={boxRef} className="tagser-plot" onMouseMove={onMove} onMouseLeave={() => setHov(null)}>
            <Html html={g.svg} />
            {hov != null && <div className="tagser-x" style={{ left: (100 * (g.x0 + (g.x1 - g.x0) * hov / Math.max(1, vals.length - 1)) / g.w) + '%' }} />}
          </div></>}
      </div>
    </div>
  </div>
}

/* 공정 데이터 › 설비 가동 — 설비마다 달마다 가동률·성능·OEE(현장 2026-10-24: "실적으로 설비별 OEE·설비 가동률을 월별로, 연간도 · 달력 시간
 *   전체로도, 정비 이벤트 뺀 것도"). 서버(`/api/equip`)가 시간 밑감을 주고 비율은 여기서 낸다 — 연간은 시간 합 ÷ 시간 합.
 *   수율은 없다 — 설비마다 들어오고 나간 양을 모른다(현장: "설비마다 양은 몰라서 수율은 볼 수 없음"). 그래서 OEE 도 수율 없이(가동률 × 성능).
 *   표 = 설비(줄) × 1~12월 + 연간, 맨 오른쪽 칸 = 고른 기간(연간 또는 누른 달)의 시간 구성(가동·대기·정비·빈 시간).
 *   가동 = 설비에서 공정(반응·여과·용매제거·정제·충진)이 진행된 시간 = 실적 막대 — 화면 글자는 '가공'이라 하지 않는다(현장: 화학 공장 말이 아니다).
 *   칸에 마우스를 대면(누르면 고정) 표 위 한 줄이 그 설비·그 기간의 밑감을 말한다(그래프 값은 그림 밖 한 줄 — 공정 그래프와 같은 자리). */
const EQ_MET = [
  ['cal', '달력 가동률', '가동 ÷ 달력 시간 · 가동 = 설비에서 공정이 진행된 시간(실적 막대)'],
  ['net', '정비 제외 가동률', '가동 ÷ (달력 − 정비) · 정비 = Event 중 공정이 돌지 않던 시간'],
  ['busy', '배치 중 가동률', '가동 ÷ (가동 + 대기) — 배치가 설비에 들어 있던 시간 중 공정이 진행된 비율 · 생산이 적은 달에도 낮아지지 않는다'],
  ['perf', '성능', '설정 배치타임 ÷ 실제 시간(그 달에 끝난 기록) · 100% 를 넘으면 설정 시간이 실제보다 길다'],
  ['oee', 'OEE(수율 제외)', '정비 제외 가동률 × 성능(100% 까지) · 설비마다 양을 몰라 수율은 넣지 않는다'],
]
const EQ_KEYS = ['run', 'wait', 'stop', 'n', 'des', 'act']
function eqVal(k, c) {
  if (!c || !(c.cal > 0)) return null
  const net = c.cal - c.stop, a = net > 0 ? c.run / net : null, p = c.act > 0 ? c.des / c.act : null
  if (k === 'cal') return c.run / c.cal
  if (k === 'net') return a
  if (k === 'busy') return c.run + c.wait > 0 ? c.run / (c.run + c.wait) : null
  if (k === 'perf') return p
  return a == null || p == null ? null : a * Math.min(1, p)
}
function EquipPanel({ H, year }) {
  const [eq, setEq] = useState(null)
  const [met, setMet] = useState('net')
  const [pick, setPick] = useState(null)          // 누른 칸 {k: 'YYYY-MM' | 'year', ln} — 시간 구성 칸의 기간이 된다
  const [hov, setHov] = useState(null)            // 마우스가 가리키는 칸 — 위 한 줄
  useEffect(() => { let live = true
    getEquip().then(j => { if (live) setEq(j) }).catch(() => { if (live) setEq({ months: [], err: true }) })
    return () => { live = false } }, [H])
  useEffect(() => { setPick(null); setHov(null) }, [year])
  if (!eq) return <div className="col-span-12 card"><CardBody><div className="hint">불러오는 중…</div></CardBody></div>
  const months = (eq.months || []).filter(m => String(m.key).slice(0, 4) === String(year))
  if (!months.length) return <div className="col-span-12 card"><CardBody><div className="hint">{eq.err ? '못 읽음' : `${year}년 기록 없음`}</div></CardBody></div>
  const lanes = (H.lanes || []).map(l => l.id)
  const nm = ln => (H.lanes.find(l => l.id === ln) || {}).label || V.STEPNM[ln] || ln
  const byKey = {}; months.forEach(m => { byKey[m.key] = m })
  const keys = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`)
  const cellAt = (k, ln) => { const ms = k === 'year' ? months : byKey[k] ? [byKey[k]] : []
    if (!ms.length) return null
    return ms.reduce((a, m) => { const c = m.lanes[ln] || {}; a.cal += m.cal; EQ_KEYS.forEach(f => { a[f] += +c[f] || 0 }); return a },
      { cal: 0, run: 0, wait: 0, stop: 0, n: 0, des: 0, act: 0 }) }
  const per = pick ? pick.k : 'year'
  const lab = k => k === 'year' ? `${year}년` : `${+k.slice(5)}월`
  const pct = v => v == null ? '—' : Math.round(v * 100) + '%'
  const hrs = v => Math.round(+v || 0).toLocaleString() + 'h'
  const idleOf = c => Math.max(0, c.cal - c.run - c.wait - c.stop)
  const at = hov || pick, sel = at && at.ln ? cellAt(at.k, at.ln) : null
  const bar = c => { if (!c || !(c.cal > 0)) return null
    const w = v => (100 * Math.max(0, +v || 0) / c.cal).toFixed(2) + '%'
    return <span className="eqbar"><i className="run" style={{ width: w(c.run) }} /><i className="wait" style={{ width: w(c.wait) }} /><i className="stop" style={{ width: w(c.stop) }} /></span> }
  return <div className="col-span-12 card">
    <CardBody>
      <div className="eqmets">{EQ_MET.map(([k, t, tip]) => <button key={k} type="button" className={'evq' + (met === k ? ' on' : '')} onClick={() => setMet(k)} title={tip}>{t}</button>)}</div>
      <div className="eqline">
        <span className="eqlg"><span><i className="run" />가동</span><span><i className="wait" />대기</span><span><i className="stop" />정비</span><span><i className="idle" />빈 시간</span></span>
        {sel && <><b>{lab(at.k)} · {nm(at.ln)}</b>
          <span>달력 {hrs(sel.cal)}</span><span>가동 {hrs(sel.run)}</span><span>대기 {hrs(sel.wait)}</span><span>정비 {hrs(sel.stop)}</span><span>빈 시간 {hrs(idleOf(sel))}</span>
          <span>끝난 공정 {sel.n}건{sel.act > 0 ? ` · 설정 ${hrs(sel.des)} ÷ 실제 ${hrs(sel.act)}` : ''}</span></>}
      </div>
      <div className="overflow-x-auto"><table className="mtab eqtab" onMouseLeave={() => setHov(null)}>
        <thead><tr><th className="l">설비</th>
          {keys.map(k => <th key={k} className={cn(byKey[k] ? 'pick' : 'none', per === k && 'on')}
            onClick={byKey[k] ? () => setPick(per === k ? (pick.ln ? { k: 'year', ln: pick.ln } : null) : { k, ln: pick ? pick.ln : null }) : undefined}>{+k.slice(5)}월</th>)}
          <th className={cn('yr pick', per === 'year' && 'on')} onClick={() => setPick(pick && pick.ln ? { k: 'year', ln: pick.ln } : null)}>연간</th>
          <th className="l eqcomp">시간 구성 · {lab(per)}</th></tr></thead>
        <tbody>{lanes.map(ln => <tr key={ln} className={cn(at && at.ln === ln && 'hl')}>
          <td className="l">{nm(ln)}</td>
          {[...keys, 'year'].map(k => { const c = cellAt(k, ln), v = c ? eqVal(met, c) : null, on = !!pick && pick.ln === ln && pick.k === k
            return <td key={k} className={cn(k === 'year' && 'yr', c && 'pick', on && 'on')}
              style={v == null ? undefined : { background: `color-mix(in srgb, var(--sky) ${Math.round(Math.min(1, v) * 45)}%, transparent)` }}
              onMouseEnter={c ? () => setHov({ k, ln }) : undefined} onClick={c ? () => setPick(on ? null : { k, ln }) : undefined}>{c ? pct(v) : ''}</td> })}
          <td className="eqcomp" onMouseEnter={() => setHov({ k: per, ln })} onClick={() => setPick({ k: per, ln })}>{bar(cellAt(per, ln))}</td>
        </tr>)}</tbody></table></div>
    </CardBody>
  </div>
}

/* 출하 탭 — 제품을 담은 캔(Canister) 하나가 한 줄(현장 출하 엑셀 2026-10-27 양식: 실제 Batch · Canister No. · 실제 충전량 · Leak/Particle/Moisture ·
 *   제조일·분석일·충진일·만료일(9개월)·출하일·출하처·Packing). 엑셀을 '올리기'로 넣거나 설정에 파일 경로를 적어 두면 바뀔 때마다 서버가 다시 읽는다.
 *   서버(`/api/ship`)가 배치 이름(충진일 전에 3차정제를 마친 같은 번호)·상태·잔여일·규격 판정·배치별·월별 합을 준다.
 *   올린 값은 설정 › 생산 실적 출하 칸·배치별 생산량의 자동값이 된다(사람이 적은 값이 이긴다). 캔 줄을 누르면 그 배치 리포트. */
const SHIP_ST = { filled: '충진', packed: '포장', shipped: '출하', returned: '회수' }
const SHIP_FIELDS = ['batch', 'can', 'kg', 'leak', 'particle', 'moisture', 'tare', 'kg_nom', 'gross', 'made', 'analyzed', 'filled', 'expiry', 'shipped', 'dest', 'returned', 'note', 'packed']
const SHIP_FKR = { batch: '실제 Batch', can: 'Canister No.', kg: '실제 충전량', leak: 'Leak Rate', particle: 'Particle', moisture: 'Moisture', tare: 'Canister 무게', kg_nom: '충전량',
  gross: '충진 후 총무게', made: '제조일', analyzed: '분석일', filled: '충진일', expiry: '만료일', shipped: '출하일', dest: '출하처', returned: '회수일', note: '비고', packed: 'Packing' }
const fmtSci = v => v == null ? '' : (Math.abs(v) < 1e-3 && v !== 0 ? v.toExponential(1).replace('e-', '×10⁻').replace('e+', '×10') : String(Math.round(v * 100) / 100))
// 출하 지표 한 칸 — 생산계획 KPI(simkpi)와 같은 모양. 재고(미출하 캔) · 재고 일수(최근 90일 일평균 출하로) · 만료 임박 · 이달 출하(판매계획 대비)
function ShipKpi({ lab, val, unit, sub, accent = 'var(--blue)' }) {
  return <div className="simkpi relative overflow-hidden rounded-xl border px-4 py-2.5">
    <div className="flex items-center gap-1.5"><span className="size-[7px] shrink-0 rounded-full" style={{ background: accent }} /><span className="text-[11.5px] font-semibold text-muted-foreground">{lab}</span></div>
    <div className="font-display mt-1.5 text-[26px] leading-none" style={{ color: accent === 'var(--blue)' ? 'var(--info)' : accent }}>{val}{unit && <span className="ml-1 text-[13px] font-sans font-semibold text-muted-foreground">{unit}</span>}</div>
    {sub && <div className="hint mt-1">{sub}</div>}
  </div>
}
/* 출하 › 추적 — 배치 번호·캔 번호·원재료 Lot 하나로 원재료 Lot(수입검사 결과) → 공정(합성 시작·3차정제 끝·충진) → 최종 Tank 분석 → 캔(출하처·출하일)을 한 줄로(`/api/trace`).
 *   엑셀에 있는 것만으로(회수일 같은 칸은 없다 — 현장 2026-10-28 "가지고 있는 정보로만"). 배치 이름을 누르면 배치 리포트, 캔 줄의 COA 는 그 캔의 성적서. */
function TraceView({ openBatch, onCoa }) {
  const [q, setQ] = useState('')
  const [res, setRes] = useState(null)
  const [busy, setBusy] = useState(false)
  const run = () => { const v = q.trim(); if (!v) return; setBusy(true); getTrace(v).then(setRes).catch(() => setRes({ batches: [], n: 0, q: v })).finally(() => setBusy(false)) }
  const d10 = s => s ? String(s).slice(0, 10) : ''
  const kg = v => v == null ? '' : (Math.round(v * 100) / 100).toLocaleString()
  return <div className="card"><CardBody>
    <div className="sdpick">
      <input className="inp" style={{ width: 260 }} placeholder="배치 · 캔 · 원재료 Lot" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') run() }} />
      <button type="button" className="btn sm primary" onClick={run} disabled={busy}>찾기</button>
      {res && <span className="hint">'{res.q}' — 배치 {res.n}</span>}
    </div>
    {res && !res.n && <div className="hint">맞는 배치·캔·Lot 없음</div>}
    {(res ? res.batches : []).map(b => <div key={b.batch} className="trbatch">
      <div className="trhead"><button type="button" className="trname" onClick={() => openBatch && openBatch(b.batch)} title="배치 리포트">{b.batch}</button>
        <span>합성 시작 <b>{d10(b.synth_start) || '—'}</b></span><span>3차정제 끝 <b>{d10(b.d3_end) || '—'}</b></span><span>충진 <b>{d10(b.fill) || d10(b.cans[0] && b.cans[0].filled) || '—'}</b></span>
        <span>캔 <b>{b.n}</b> · 출하 <b>{b.shipped_n}</b>{b.dests.length ? ' · ' + b.dests.join(' · ') : ''}</span>
        <span>최종 Tank 분석 <b>{b.pqc ? d10(b.pqc.date) + (b.pqc.tank ? ' · ' + b.pqc.tank : '') : '없음'}</b></span></div>
      <div className="trgrid">
        <table className="mtab shiptab"><thead><tr><th className="l">원재료</th><th className="l">Lot</th><th className="l">라인</th><th>kg</th><th className="l">제조사</th><th className="l">수입검사</th></tr></thead>
          <tbody>{b.lots.length ? b.lots.map((l, i) => <tr key={i}><td className="l">{l.mat}</td><td className="l m">{l.lot}</td><td className="l">{l.line}</td><td>{l.kg == null ? '미정' : kg(l.kg)}</td><td className="l">{l.maker}</td>
            <td className={'l' + (l.iqc.some(x => x.over.length) ? ' ng' : '')}>{l.iqc.length ? l.iqc.map(x => `${d10(x.date)}${x.over.length ? ' · 상한 초과 ' + x.over.join('·') : ''}`).join(' / ') : '—'}</td></tr>)
            : <tr><td className="l dim" colSpan={6}>투입 기록 없음</td></tr>}</tbody></table>
        <table className="mtab shiptab"><thead><tr><th className="l">Canister No.</th><th className="l">충진일</th><th>충전량<i>kg</i></th><th className="l">상태</th><th className="l">Packing</th><th className="l">출하일</th><th className="l">출하처</th><th></th></tr></thead>
          <tbody>{b.cans.length ? b.cans.map(c => <tr key={c.can + c.filled}><td className="l m">{c.can}</td><td className="l">{d10(c.filled)}</td><td>{kg(c.kg)}</td><td className="l"><span className={'shst ' + c.status}>{SHIP_ST[c.status]}</span></td>
            <td className="l">{d10(c.packed)}</td><td className="l">{d10(c.shipped)}</td><td className="l">{c.dest}</td><td><button type="button" className="btn sm" onClick={() => onCoa && onCoa(c, b)}>COA</button></td></tr>)
            : <tr><td className="l dim" colSpan={8}>충진 캔 없음</td></tr>}</tbody></table>
      </div>
    </div>)}
  </CardBody></div>
}
/* COA 한 장 — 캔 하나의 성적서: 배치·캔·충전량·제조/만료일 · 최종 Tank(T-H101) 분석값(품질 데이터 — 올린 엑셀이면 그 항목 이름 그대로) · 캔 Leak/Particle/Moisture(규격은 출하 설정) · 판정.
 *   충진된 캔은 규격 안이라 전부 출하 가능(현장 2026-10-28) — 판정은 캔 항목이 규격 안이면 '적합'. 인쇄는 브라우저 인쇄(열린 팝업만 찍히는 .mask 인쇄 규칙). */
function CoaModal({ can, batch, spec, onClose }) {
  const [tr, setTr] = useState(batch || null)
  useEffect(() => { if (tr) return; let live = true
    getTrace(can.batch).then(j => { if (live) setTr((j.batches || []).find(b => can.batch === b.batch || can.batch.startsWith(b.batch)) || { pqc: null }) }).catch(() => { if (live) setTr({ pqc: null }) })
    return () => { live = false } }, [])
  const d10 = s => s ? String(s).slice(0, 10) : '—'
  const ng = can.ng || [], ok = !ng.length, sp = spec || {}
  const rows = [['leak', 'Leak Rate', fmtSci(can.leak), sp.leak != null ? `< ${fmtSci(+sp.leak)} mbar·ℓ/sec` : ''], ['particle', 'Particle', can.particle, sp.particle != null ? `≤ ${sp.particle} EA` : ''],
    ['moisture', 'Moisture', can.moisture, sp.moisture != null ? `< ${sp.moisture} ppm` : '']]
  return <div className="mask" onClick={e => { if (e.target.className === 'mask') onClose() }}>
    <div className="modal coa" style={{ maxWidth: 720 }}>
      <div className="mhead"><span className="t">Certificate of Analysis</span><div className="flex items-center gap-2"><button type="button" className="btn sm" onClick={() => window.print()}>인쇄</button><button className="x" onClick={onClose} aria-label="닫기">×</button></div></div>
      <div className="mbody">
        <table className="mtab shiptab coahead"><tbody>
          <tr><td className="l k">제품</td><td className="l">CpHf</td><td className="l k">배치</td><td className="l" style={{ fontWeight: 700 }}>{can.batch}</td></tr>
          <tr><td className="l k">Canister No.</td><td className="l m">{can.can}</td><td className="l k">충전량</td><td className="l">{can.kg} kg</td></tr>
          <tr><td className="l k">제조일</td><td className="l">{d10(can.made || can.filled)}</td><td className="l k">만료일</td><td className="l">{can.expiry_day || '—'}</td></tr>
          <tr><td className="l k">충진일</td><td className="l">{d10(can.filled)}</td><td className="l k">최종 Tank 분석</td><td className="l">{tr ? (tr.pqc ? `${d10(tr.pqc.date)}${tr.pqc.tank ? ' · ' + tr.pqc.tank : ''}` : '분석값 없음') : '…'}</td></tr>
        </tbody></table>
        <table className="mtab shiptab mt-2"><thead><tr><th className="l">항목</th><th>결과</th><th className="l">규격</th></tr></thead>
          <tbody>{(tr && tr.pqc ? tr.pqc.items : []).map(it => <tr key={it.name}><td className="l">{it.name}</td><td>{typeof it.v === 'number' ? String(+(+it.v).toFixed(4)) : it.v}</td><td className="l dim"></td></tr>)}
            {rows.map(([k, n, v, s]) => <tr key={k}><td className="l">{n}</td><td className={ng.includes(k) ? 'ng' : ''}>{v == null || v === '' ? '—' : v}</td><td className="l dim">{s}</td></tr>)}</tbody></table>
        <div className="coajudge" style={{ color: ok ? 'var(--good)' : 'var(--bad)' }}>판정 {ok ? '적합' : '규격 밖 ' + ng.join('·')}</div>
      </div>
    </div>
  </div>
}
function ShipTab({ openBatch, showToast, onChanged }) {
  const [data, setData] = useState(null)
  const [view, setView] = useState('cans')
  const [q, setQ] = useState('')
  const [flt, setFlt] = useState('all')
  const [file, setFile] = useState(null)          // {name, b64}
  const [prev, setPrev] = useState(null)          // 미리 보기 결과(저장 전)
  const [busy, setBusy] = useState(false)
  const [cfg, setCfg] = useState(null)            // 설정 입력칸(저장 전)
  const [cols, setCols] = useState({})            // 열 대응 고침(칸 → 머리 글자)
  const [detail, setDetail] = useState(false)     // 올리기 한 줄의 '자세히'(열 대응·앞 8줄)를 펼쳤는지
  const [openCan, setOpenCan] = useState(null)    // 캔별 — 펼친 캔
  const [coa, setCoa] = useState(null)            // COA 를 열 캔 {can, batch?}
  const lastJson = useRef('')                       // 마지막으로 받은 자료의 글자 — 같으면 화면을 다시 그리지 않는다(1분마다 캔 수백 줄 표가 통째로 다시 그려져 버벅였다)
  useEffect(() => { let live = true
    const load = () => getShip().then(j => { if (!live) return
      const s = JSON.stringify(j); if (s !== lastJson.current) { lastJson.current = s; setData(j) }
      setCfg(c => c || { ...j.cfg, spec: { ...j.cfg.spec } }) }).catch(() => {})
    load(); const t = setInterval(load, 60000)
    return () => { live = false; clearInterval(t) } }, [])
  const setDataIf = j => { const s = JSON.stringify(j); lastJson.current = s; setData(j) }   // 저장·설정 뒤에 받은 것은 그대로 쓴다
  const rows = data ? data.rows : []
  const kg = v => v == null ? '' : (Math.round(v * 100) / 100).toLocaleString()
  const d10 = s => s ? String(s).slice(0, 10) : ''
  // 탭 줄 '엑셀 올리기'로 고른 파일 → 미리 보기(저장 안 함). 칸을 못 찾았다는 오류면 '자세히'(열 대응)를 펼쳐 둔다 — 거기서 고친다
  const showPrev = j => { setPrev(j); if (j.error && (j.headers || []).length) setDetail(true) }
  const pick = f => { const fr = new FileReader()
    fr.onload = () => { const b64 = String(fr.result).split(',')[1] || ''; setFile({ name: f.name, b64 }); setPrev(null); setDetail(false); setBusy(true)
      shipPreview(b64, f.name, cfg && cfg.sheet).then(j => { showPrev(j); setCols({}) }).catch(e => { showToast && showToast('엑셀 읽기 실패', 'error', String(e.message || e)); setFile(null) }).finally(() => setBusy(false)) }
    fr.readAsDataURL(f) }
  const rePreview = sheet => { if (!file) return; setBusy(true)
    shipPreview(file.b64, file.name, sheet).then(showPrev).catch(e => showToast && showToast('엑셀 읽기 실패', 'error', String(e.message || e))).finally(() => setBusy(false)) }
  const cancelUp = () => { setFile(null); setPrev(null); setCols({}); setDetail(false) }
  const save = () => { if (!file || !prev || prev.error) return; setBusy(true)
    shipUpload(file.b64, file.name, prev.sheet).then(j => { showToast && showToast('출하 엑셀 저장', 'ok', `${j.sheet} · ${j.n}줄`); cancelUp()
      return getShip().then(setDataIf).then(() => onChanged && onChanged()) })
      .catch(e => showToast && showToast('저장 실패', 'error', String(e.message || e))).finally(() => setBusy(false)) }
  const saveCfg = extra => { setBusy(true)   // 약속을 돌려준다 — 열 대응을 저장한 뒤 다시 읽기가 이어 붙는다
    return shipCfg({ ...cfg, ...(extra || {}) }).then(j => { setCfg({ ...j.cfg, spec: { ...j.cfg.spec } }); showToast && showToast('출하 설정 저장', 'ok'); return getShip().then(setDataIf).then(() => onChanged && onChanged()) })
      .catch(e => showToast && showToast('저장 실패', 'error', String(e.message || e))).finally(() => setBusy(false)) }
  const ql = q.trim().toLowerCase()
  const warnD = data ? (data.cfg.warn_days || 0) : 0
  // 캔 목록·거르기 칩 수·캔별 목록은 자료·검색어·칩이 바뀔 때만 다시 센다(화면이 다른 이유로 다시 그려질 때마다 수백 줄을 다시 거르고 세우지 않게)
  const shown = useMemo(() => rows.filter(r => (flt === 'all' || (flt === 'ng' ? r.ng.length : flt === 'exp' ? (r.status !== 'shipped' && r.remain != null && r.remain <= warnD) : r.status === flt))
    && (!ql || [r.can, r.batch, r.dest, r.lot, r.note].some(x => String(x || '').toLowerCase().includes(ql))))
    .sort((a, b) => String(b.filled || b.made || '').localeCompare(String(a.filled || a.made || ''))), [rows, flt, ql, warnD])
  const n = useMemo(() => ({ all: rows.length, filled: rows.filter(r => r.status === 'filled').length, packed: rows.filter(r => r.status === 'packed').length,
    shipped: rows.filter(r => r.status === 'shipped').length, returned: rows.filter(r => r.status === 'returned').length, ng: rows.filter(r => r.ng.length).length, exp: data ? data.expiring.length : 0 }), [rows, data])
  // 캔별 — 같은 캔 번호의 줄을 충진 순으로: 회차 · 그 전 내용물 · 다음 충진까지(주기). 회수일은 엑셀에 칸이 생기면 선다
  const dayDiff = (a, b2) => a && b2 ? Math.round((new Date(String(b2).slice(0, 10)) - new Date(String(a).slice(0, 10))) / 86400000) : null
  const canList = useMemo(() => { const cansBy = {}; rows.forEach(r => { (cansBy[r.can] = cansBy[r.can] || []).push(r) })
    return Object.entries(cansBy).map(([can, rs]) => { const h = rs.slice().sort((a, b2) => String(a.filled || a.made || '').localeCompare(String(b2.filled || b2.made || '')))
      const cyc = h.slice(1).map((r, i) => dayDiff(h[i].filled, r.filled)).filter(v => v != null), last = h[h.length - 1]
      return { can, h, n: h.length, first: h[0].filled, last, cyc: cyc.length ? Math.round(cyc.reduce((a, v) => a + v, 0) / cyc.length) : null } })
      .filter(c => !ql || [c.can, ...c.h.map(r => r.batch), ...c.h.map(r => r.dest)].some(x => String(x || '').toLowerCase().includes(ql)))
      .sort((a, b2) => b2.n - a.n || String(b2.last.filled || '').localeCompare(String(a.last.filled || ''))) }, [rows, ql])
  // 한 화면 쪽 — 캔 목록·캔별·배치별(사내 엑셀이면 수백 줄 — 품질 표와 같은 규칙). 보이는 보기의 표 하나만 그려지므로 그것만 잰다
  const pgShown = usePaged(shown, { name: 'shipList', key: flt + '|' + q + '|' + view })
  const pgCans = usePaged(canList, { name: 'shipCan', key: q + '|' + view, unit: ':scope > tbody > tr.pick' })   // 펼친 이력 줄은 세지 않는다
  const pgBatch = usePaged((data && data.by_batch) || [], { name: 'shipBatch', key: view })
  if (!data) return <div className="card"><CardBody><div className="hint">불러오는 중…</div></CardBody></div>
  const maxM = Math.max(1, ...data.by_month.map(m => m.kg))
  const log = data.log || {}
  const K = data.kpi || {}
  const pct = (a, b2) => (a != null && b2 ? Math.round(100 * a / b2) : null)
  return <div>
    <div className="tabbar mb-2.5 flex flex-wrap items-center gap-2">
      <SubTabs className="mb-0" value={view} onChange={setView} compact items={[['cans', '캔 목록'], ['can', '캔별'], ['batch', '배치별'], ['month', '월별 출하'], ['dest', '출하처별'], ['trace', '추적'], ['cfg', '설정']]} />
      <div className="ml-auto flex items-center gap-2">
        {log.at && <span className="hint">{log.file} · {log.sheet} · {log.at} · {log.n}줄{log.skip && log.skip.placeholder ? ` · 충진 전 ${log.skip.placeholder}` : ''}</span>}
        <UploadBtn onPick={pick} />
      </div>
    </div>
    {/* 엑셀 올리기 — 고른 파일을 한 줄로: 파일 · 시트 · 읽은 줄 · 저장 · 취소. '자세히' = 머리 줄·열 대응 고치기·앞 8줄 */}
    {file && <div className="card upbar"><CardBody>
      <div className="upbar-row">
        <b className="upbar-f">{file.name}</b>
        {prev && prev.sheets && prev.sheets.length > 1 && <select className="inp" value={prev.sheet || ''} onChange={e => rePreview(e.target.value)}>{prev.sheets.map(s => <option key={s} value={s}>{s}</option>)}</select>}
        {busy ? <span className="hint">읽는 중…</span>
          : prev && prev.error ? <span className="note-bad">{prev.error}</span>
          : prev && <span className="hint">{prev.n}줄{(({ placeholder: a, nobatch: b, empty: c }) => [a && ` · 충진 전 ${a}`, b && ` · 배치 없는 줄 ${b}`, c && ` · 빈 줄 ${c}`].filter(Boolean).join(''))(prev.skip || {})}</span>}
        <span className="upbar-gap" />
        {prev && (prev.headers || []).length > 0 && <button type="button" className="btn sm" onClick={() => setDetail(o => !o)}>자세히 {detail ? '▴' : '▾'}</button>}
        {prev && !prev.error && <button type="button" className="btn sm primary" disabled={busy} onClick={save}>저장 · {prev.n}줄</button>}
        <button type="button" className="btn sm" disabled={busy} onClick={cancelUp}>취소</button>
      </div>
      {detail && prev && (prev.headers || []).length > 0 && <div className="upgrid">
        <div>
          <div className="hint">머리 줄 {prev.hdr}행</div>
          <table className="mtab shiptab mt-1"><thead><tr><th className="l">칸</th><th className="l">엑셀 머리</th><th className="l">고치기</th></tr></thead>
            <tbody>{SHIP_FIELDS.map(f => <tr key={f}><td className="l">{SHIP_FKR[f]}</td><td className={'l' + (prev.cols[f] ? '' : ' dim')}>{prev.cols[f] || '없음'}</td>
              <td className="l"><input className="inp" style={{ width: 170 }} placeholder="머리 글자 그대로" value={cols[f] != null ? cols[f] : (cfg && cfg.cols && cfg.cols[f]) || ''}
                onChange={e => setCols(c => ({ ...c, [f]: e.target.value }))} /></td></tr>)}</tbody></table>
          <button type="button" className="btn sm mt-2" disabled={busy || !Object.keys(cols).length} onClick={() => saveCfg({ cols: { ...(cfg.cols || {}), ...cols } }).then(() => rePreview(prev.sheet))}>열 대응 저장 · 다시 읽기</button>
        </div>
        {(prev.preview || []).length > 0 && <div className="overflow-x-auto"><table className="mtab shiptab"><thead><tr><th className="l">줄</th><th className="l">실제 Batch</th><th className="l">배치</th><th className="l">Canister No.</th><th>충전량</th><th className="l">충진일</th><th className="l">출하일</th><th className="l">출하처</th></tr></thead>
          <tbody>{prev.preview.map(r => <tr key={r.row}><td className="l dim">{r.row}</td><td className="l">{r.batch_raw}</td><td className="l">{r.batch}</td><td className="l m">{r.can}</td><td>{kg(r.kg)}</td><td className="l">{d10(r.filled)}</td><td className="l">{d10(r.shipped)}</td><td className="l">{r.dest}</td></tr>)}</tbody></table></div>}
      </div>}
    </CardBody></div>}
    {rows.length > 0 && view !== 'cfg' && <div className="shkpi">
      <ShipKpi lab="재고" val={kg(K.stock_kg)} unit="kg" sub={`${K.stock_n}캔 · 충진했고 아직 안 나간 것`} />
      <ShipKpi lab="재고 일수" val={K.days_of_stock == null ? '—' : K.days_of_stock} unit={K.days_of_stock == null ? null : '일'} sub={`최근 90일 출하 ${kg(K.ship90_kg)} kg 기준`} accent="var(--teal)" />
      <ShipKpi lab="만료 임박" val={K.expiring_n || 0} unit="캔" sub={`${kg(K.expiring_kg)} kg · ${data.cfg.warn_days}일 안`} accent={K.expiring_n ? 'var(--bad)' : 'var(--good)'} />
      <ShipKpi lab={`${+String(K.month || '').slice(5)}월 출하`} val={kg(K.month_kg)} unit="kg" sub={K.month_plan ? `판매계획 ${kg(K.month_plan)} kg · ${pct(K.month_kg, K.month_plan)}%` : '판매계획 없음'} accent="var(--prodB)" />
    </div>}
    {view === 'cans' && <div className="card"><CardBody>
      <div className="sdpick">
        <input className="inp" style={{ width: 200 }} placeholder="캔 · 배치 · 출하처 검색" value={q} onChange={e => setQ(e.target.value)} />
        {[['all', '전체'], ['filled', '충진'], ['packed', '포장'], ['shipped', '출하'], ...(n.returned ? [['returned', '회수']] : []), ['ng', '규격 밖'], ['exp', '만료 임박']].map(([k, t]) =>
          <button key={k} type="button" className={'evq' + (flt === k ? ' on' : '')} onClick={() => setFlt(k)}>{t}<span className="evq-n">{n[k]}</span></button>)}
      </div>
      {!rows.length ? <div className="hint">올린 엑셀 없음</div> : <><div className="overflow-x-auto" ref={pgShown.ref}><table className="mtab shiptab">
        <thead><tr><th className="l">상태</th><th className="l">Canister No.</th><th className="l">배치</th><th className="l">충진일</th><th>충전량<i>kg</i></th><th>Leak</th><th>Particle</th><th>Moisture</th>
          <th className="l">제조일</th><th className="l">만료일</th><th>잔여일</th><th className="l">Packing</th><th className="l">출하일</th><th className="l">출하처</th><th className="l">비고</th><th></th></tr></thead>
        <tbody>{pgShown.rows.map(r => <tr key={r.row + r.can} className="pick" onClick={() => openBatch && openBatch(r.batch)} title={`${r.batch} 배치 리포트${r.reuse > 1 ? ` · 이 캔 ${r.reuse}회 사용` : ''}${r.how === 'year' ? ' · 배치를 실적에서 못 찾아 충진 해로 이름 지음' : r.how === 'order' ? ` · 번호로 못 찾아 순서로 이음(엑셀 '${r.batch_raw}')` : ''}`}>
          <td className="l"><span className={'shst ' + r.status}>{SHIP_ST[r.status]}</span></td>
          <td className="l m"><button type="button" className="canlink" onClick={e => { e.stopPropagation(); setQ(r.can); setOpenCan(r.can); setView('can') }} title="이 캔의 이력(캔별)">{r.can}</button></td><td className={'l' + (r.how === 'year' ? ' dim' : '')}>{r.batch}{r.how === 'order' && <i className="shhow">순서</i>}</td><td className="l">{d10(r.filled)}</td><td>{kg(r.kg)}</td>
          <td className={r.ng.includes('leak') ? 'ng' : ''}>{fmtSci(r.leak)}</td><td className={r.ng.includes('particle') ? 'ng' : ''}>{r.particle == null ? '' : r.particle}</td>
          <td className={r.ng.includes('moisture') ? 'ng' : ''}>{r.moisture == null ? '' : r.moisture}</td>
          <td className="l">{d10(r.made)}</td><td className="l">{r.expiry_day || ''}</td>
          <td className={r.status !== 'shipped' && r.remain != null && r.remain <= (data.cfg.warn_days || 0) ? 'ng' : ''}>{r.remain == null ? '' : r.remain}</td>
          <td className="l">{d10(r.packed)}</td><td className="l">{d10(r.shipped)}</td><td className="l">{r.dest}</td><td className="l dim">{r.note}</td>
          <td><button type="button" className="btn sm" onClick={e => { e.stopPropagation(); setCoa({ can: r }) }} title="이 캔의 성적서(COA)">COA</button></td>
        </tr>)}</tbody></table></div>{pgShown.bar}</>}
    </CardBody></div>}
    {view === 'can' && <div className="card"><CardBody>
      <div className="sdpick"><input className="inp" style={{ width: 200 }} placeholder="캔 · 배치 · 출하처 검색" value={q} onChange={e => setQ(e.target.value)} />
        <span className="hint">캔 {canList.length} · 두 번 이상 쓴 캔 {canList.filter(c => c.n > 1).length}</span></div>
      {!canList.length ? <div className="hint">올린 엑셀 없음</div> : <><div className="overflow-x-auto"><table className="mtab shiptab" ref={pgCans.ref}>
        <thead><tr><th className="l">Canister No.</th><th>사용</th><th className="l">첫 충진</th><th className="l">마지막 충진</th><th className="l">마지막 배치</th><th className="l">상태</th><th className="l">마지막 출하</th><th className="l">출하처</th><th>평균 주기<i>일</i></th></tr></thead>
        <tbody>{pgCans.rows.map(c => [<tr key={c.can} className={'pick' + (openCan === c.can ? ' on' : '')} onClick={() => setOpenCan(openCan === c.can ? null : c.can)} title="누르면 이 캔의 이력">
          <td className="l m">{c.can}</td><td>{c.n}</td><td className="l">{d10(c.first)}</td><td className="l">{d10(c.last.filled)}</td><td className="l">{c.last.batch}</td>
          <td className="l"><span className={'shst ' + c.last.status}>{SHIP_ST[c.last.status]}</span></td><td className="l">{d10(c.last.shipped)}</td><td className="l">{c.last.dest}</td><td>{c.cyc == null ? '' : c.cyc}</td>
        </tr>, openCan === c.can && <tr key={c.can + '_h'} className="canhist"><td colSpan={9}>
          <table className="mtab shiptab"><thead><tr><th>회차</th><th className="l">배치</th><th className="l">그 전 내용물</th><th className="l">충진일</th><th>충전량<i>kg</i></th><th className="l">Packing</th><th className="l">출하일</th><th className="l">출하처</th><th className="l">회수일</th><th>다음 충진까지<i>일</i></th><th className="l">비고</th></tr></thead>
            <tbody>{c.h.map((r, i) => <tr key={r.row}><td>{i + 1}</td><td className="l" style={{ fontWeight: 700 }}>{r.batch}</td><td className="l dim">{i ? c.h[i - 1].batch : '—'}</td><td className="l">{d10(r.filled)}</td><td>{kg(r.kg)}</td>
              <td className="l">{d10(r.packed)}</td><td className="l">{d10(r.shipped)}</td><td className="l">{r.dest}</td><td className="l">{d10(r.returned)}</td><td>{i + 1 < c.h.length ? dayDiff(r.filled, c.h[i + 1].filled) : ''}</td><td className="l dim">{r.note}</td></tr>)}</tbody></table>
        </td></tr>])}</tbody></table></div>{pgCans.bar}</>}
    </CardBody></div>}
    {view === 'batch' && <div className="card"><CardBody>
      {!data.by_batch.length ? <div className="hint">올린 엑셀 없음</div> : <><div className="overflow-x-auto" ref={pgBatch.ref}><table className="mtab shiptab">
        <thead><tr><th className="l">배치</th><th className="l">합성 시작</th><th>합성→충진<i>일</i></th><th title="충진 → Packing(포장한 캔 평균)">충진→포장<i>일</i></th><th title="Packing → 출하(출하한 캔 평균)">포장→출하<i>일</i></th><th title="충진 → 출하(출하한 캔 평균)">체류<i>일</i></th><th>합성→출하<i>일</i></th><th>캔</th><th>충전량<i>kg</i></th><th>출하 캔</th><th>출하<i>kg</i></th><th>남은 캔</th><th>규격 밖</th><th className="l">첫 충진</th><th className="l">마지막 충진</th><th className="l">첫 출하</th><th className="l">마지막 출하</th><th className="l">출하처</th></tr></thead>
        <tbody>{pgBatch.rows.map(b => <tr key={b.batch} className="pick" onClick={() => openBatch && openBatch(b.batch)} title={`${b.batch} 배치 리포트${b.how === 'order' ? ' · 번호로 못 찾아 순서로 이음' : b.how === 'year' ? ' · 실적에서 못 찾음' : ''}`}>
          <td className={'l' + (b.how === 'year' ? ' dim' : '')} style={{ fontWeight: 700 }}>{b.batch}{b.how === 'order' && <i className="shhow">순서</i>}</td>
          <td className="l">{d10(b.synth_start)}</td><td>{b.lead_fill_d == null ? '' : b.lead_fill_d}</td><td>{b.pack_d == null ? '' : b.pack_d}</td><td>{b.pack_ship_d == null ? '' : b.pack_ship_d}</td><td>{b.dwell_d == null ? '' : b.dwell_d}</td><td title="합성 시작 → 출하(출하한 캔 평균)">{b.lead_ship_d == null ? '' : b.lead_ship_d}</td>
          <td>{b.n}</td><td>{kg(b.kg)}</td><td>{b.shipped_n}</td><td>{kg(b.shipped_kg)}</td><td style={{ fontWeight: 700 }}>{b.left_n || ''}</td>
          <td className={b.ng ? 'ng' : ''}>{b.ng || ''}</td><td className="l">{d10(b.first_fill)}</td><td className="l">{d10(b.last_fill)}</td><td className="l">{d10(b.first_ship)}</td><td className="l">{d10(b.last_ship)}</td><td className="l">{b.dests.join(' · ')}</td>
        </tr>)}</tbody></table></div>{pgBatch.bar}</>}
    </CardBody></div>}
    {view === 'month' && <div className="card"><CardBody>
      {!data.by_month.length ? <div className="hint">출하 기록 없음</div> : <table className="mtab shiptab">
        <thead><tr><th className="l">월</th><th>출하<i>kg</i></th><th>캔</th><th>판매계획<i>kg</i></th><th>달성률<i>%</i></th><th className="l" style={{ width: '30%' }}></th><th className="l">출하처별<i>kg</i></th></tr></thead>
        <tbody>{data.by_month.map(m => { const p = pct(m.kg, m.plan)
          return <tr key={m.key}><td className="l" style={{ fontWeight: 700 }}>{+m.key.slice(0, 4)}년 {+m.key.slice(5)}월</td><td>{kg(m.kg)}</td><td>{m.n}</td>
          <td className="dim">{m.plan == null ? '' : kg(m.plan)}</td><td style={{ fontWeight: 700, color: p == null ? undefined : p < 100 ? 'var(--warn)' : 'var(--good)' }}>{p == null ? '' : p}</td>
          <td className="l"><span className="shbar"><i style={{ width: (100 * m.kg / maxM).toFixed(1) + '%' }} /></span></td>
          <td className="l">{Object.entries(m.dest).map(([k, v]) => `${k} ${kg(v)}`).join(' · ')}</td></tr> })}</tbody></table>}
    </CardBody></div>}
    {view === 'dest' && <div className="card"><CardBody>
      {!(data.by_dest || []).length ? <div className="hint">출하 기록 없음</div> : <table className="mtab shiptab">
        <thead><tr><th className="l">출하처</th><th>캔</th><th>출하<i>kg</i></th><th>점유율<i>%</i></th><th className="l" style={{ width: '30%' }}></th><th title="충진 → 출하(그 출하처로 나간 캔 평균)">체류<i>일</i></th><th title="Packing → 출하(그 출하처로 나간 캔 평균)">포장→출하<i>일</i></th><th className="l">첫 출하</th><th className="l">마지막 출하</th></tr></thead>
        <tbody>{data.by_dest.map(o => <tr key={o.dest}><td className="l" style={{ fontWeight: 700 }}>{o.dest}</td><td>{o.n}</td><td>{kg(o.kg)}</td><td>{o.share == null ? '' : o.share}</td>
          <td className="l"><span className="shbar"><i style={{ width: (o.share || 0).toFixed(1) + '%' }} /></span></td><td>{o.dwell_d == null ? '' : o.dwell_d}</td><td>{o.pack_ship_d == null ? '' : o.pack_ship_d}</td><td className="l">{o.first}</td><td className="l">{o.last}</td></tr>)}</tbody></table>}
    </CardBody></div>}
    {view === 'trace' && <TraceView openBatch={openBatch} onCoa={(c, b) => setCoa({ can: c, batch: b })} />}
    {coa && <CoaModal can={coa.can} batch={coa.batch} spec={data.cfg.spec} onClose={() => setCoa(null)} />}
    {/* 설정 — 엑셀(시트 이름·경로) · 만료(유효기간·경고) · 규격 상한 셋을 묶음 셋으로. 설정 › 공정 조건과 같은 모양(짧은 칸 + 단위 — 칸을 늘이면 값보다 빈칸이 크다).
        올리기와는 따로 둔다 */}
    {view === 'cfg' && cfg && <div className="card w-fit max-w-full"><CardBody>
      <div className="shcfg">
        <div className="cfgsec">
          <div className="cfgsectit">엑셀</div>
          <label className="cfgrow"><span className="cfglab">시트 이름</span>
            <span className="cfgval"><input type="text" className="txt" value={cfg.sheet} onChange={e => setCfg({ ...cfg, sheet: e.target.value })} /></span></label>
          <label className="cfgrow" title="적어 두면 그 파일이 바뀔 때마다 다시 읽는다"><span className="cfglab">파일 경로<em>자동 갱신</em></span>
            <span className="cfgval path"><input type="text" className="txt" placeholder="예: \\server\share\출하관리대장.xlsx" value={cfg.path} onChange={e => setCfg({ ...cfg, path: e.target.value })} /></span></label>
          <XlState s={data.path_state} />
        </div>
        <div className="cfgsec">
          <div className="cfgsectit">만료</div>
          <label className="cfgrow"><span className="cfglab">유효기간</span>
            <span className="cfgval"><input type="number" min="0" value={cfg.shelf_months} onChange={e => setCfg({ ...cfg, shelf_months: e.target.value })} /><i>개월</i></span></label>
          <label className="cfgrow"><span className="cfglab">만료 경고</span>
            <span className="cfgval"><input type="number" min="0" value={cfg.warn_days} onChange={e => setCfg({ ...cfg, warn_days: e.target.value })} /><i>일 전</i></span></label>
        </div>
        <div className="cfgsec">
          <div className="cfgsectit">규격 상한</div>
          <label className="cfgrow"><span className="cfglab">Leak</span>
            <span className="cfgval"><input type="text" value={cfg.spec.leak} onChange={e => setCfg({ ...cfg, spec: { ...cfg.spec, leak: e.target.value } })} /><i>mbar·ℓ/sec</i></span></label>
          <label className="cfgrow"><span className="cfglab">Particle</span>
            <span className="cfgval"><input type="number" value={cfg.spec.particle} onChange={e => setCfg({ ...cfg, spec: { ...cfg.spec, particle: e.target.value } })} /><i>EA</i></span></label>
          <label className="cfgrow"><span className="cfglab">Moisture</span>
            <span className="cfgval"><input type="number" value={cfg.spec.moisture} onChange={e => setCfg({ ...cfg, spec: { ...cfg.spec, moisture: e.target.value } })} /><i>ppm</i></span></label>
        </div>
      </div>
      <div className="setbtns"><button type="button" className="btn primary" disabled={busy} onClick={() => saveCfg()}>설정 저장</button></div>
    </CardBody></div>}
  </div>
}

/* 공정 데이터 > 총 대기 — 달마다 '그 달 안에 실제로 기다린 시간 합'(실적)과 그 달 1일 0시 계획이 본 대기(월초 계획).
 *   생산계획 탭 아래에 있던 표를 옮겼다(현장: "월별 총 대기 기록은 공정 데이터 쪽 탭으로"). 기록은 서버 저장소(wip_hist)에
 *   쌓여 해가 바뀌어도 남는다. 월초 계획은 달마다 시뮬 1회라 처음 열 때 몇 초 뒤에 채워진다(한 번 적힌 값은 그대로).
 *   **달을 누르면** 그 달의 월초 계획 간트와 실적 간트를 위아래로 띄워 견준다(현장 요청). */
function WipHistPanel({ H, year }) {
  const [wh, setWh] = useState(H.wip_hist || null)
  const [ready, setReady] = useState(false)       // 월초 계획값 요청이 돌아왔는가(안 돌아온 동안은 '계산 중…')
  const [pick, setPick] = useState(null)          // 누른 달의 기록
  useEffect(() => { let live = true
    getWipHist(true).then(j => { if (live && j && j.hist) setWh(j.hist) }).catch(() => {}).finally(() => { if (live) setReady(true) })
    return () => { live = false } }, [])
  const have = Object.keys(wh || {}).filter(k => +k.slice(0, 4) === year)
  if (!have.length) return <div className="col-span-12 card"><CardBody><div className="hint">{year}년 기록 없음</div></CardBody></div>
  // 1~12월을 다 세운다(현장 2026-10-21: "12월까지 — 진행 중 이런 건 빼고") — 기록이 없는 달(앞으로 올 달)은 빈 칸이고 누를 수 없다
  const rows = Array.from({ length: 12 }, (_, i) => { const k = `${year}-${String(i + 1).padStart(2, '0')}`
    return (wh || {})[k] ? { k, ...wh[k] } : { k, empty: true } })
  // 그래프는 **세로 막대**(달이 가로축) — 가로 막대를 표 칸에 넣으니 달끼리 견주기 어려웠다(현장 2026-10-21). 막대 묶음을 누르면 그 달의 간트
  const onBars = e => { const g = e.target.closest('[data-k]'); if (!g) return; const r = rows.find(x => x.k === g.getAttribute('data-k')); if (r && !r.empty) setPick(r) }
  return <div className="col-span-12 card">
    <CardBody>
      <div className="wiplg"><span><i style={{ background: 'var(--sky)' }} />실적</span><span><i style={{ background: 'var(--pewter)' }} />월초 계획</span>{!ready && <span className="hint">월초 계획 계산 중…</span>}</div>
      <div onClick={onBars} title="누르면 그 달의 월초 계획·실적 간트"><Html html={V.wipBars(rows, { w: 1180, h: 180 })} /></div>
      <table className="mtab wiptab"><thead><tr><th className="mth-m">월</th><th>실적<i>h</i></th><th className="wipby">내역</th><th>월초 계획<i>h</i></th><th title="실적 − 월초 계획">차이<i>h</i></th></tr></thead>
        <tbody>{rows.map(r => { const diff = (r.plan_h != null && r.h != null) ? Math.round(r.h - r.plan_h) : null
          return <tr key={r.k} className={cn(!r.empty && 'wiprow', r.empty && 'empty')} onClick={r.empty ? undefined : () => setPick(r)} title={r.empty ? undefined : '누르면 그 달의 월초 계획·실적 간트'}>
            <td className="mth-m">{+r.k.slice(5)}월</td>
            <td>{r.h == null ? '—' : Math.round(r.h)}</td>
            <td className="wipby">{r.by && Object.keys(r.by).length ? Object.entries(r.by).map(([k2, v]) => `${k2} ${Math.round(v)}h`).join(' · ') : '—'}</td>
            <td>{r.plan_h == null ? <span className="hint">{ready || r.empty ? '—' : '계산 중…'}</span> : Math.round(r.plan_h)}</td>
            <td style={{ color: diff == null ? undefined : diff > 0 ? 'var(--warn)' : 'var(--good)', fontWeight: 700 }}>{diff == null ? '—' : (diff > 0 ? '+' : '') + diff}</td>
          </tr> })}</tbody></table>
    </CardBody>
    {pick && <WipMonthModal H={H} rec={pick} onClose={() => setPick(null)} />}
  </div>
}

/* 총 대기 — 한 달의 월초 계획 간트와 실적 간트(위아래). 막대는 /api/month_compare 가 그 달 1일 0시 상태에서 다시 세운 계획과
 *   그 달 실적(오늘 이전 시작분)이다. 목표가 없던 달은 월초 계획을 세우지 않았으므로 실적만 선다. */
let _mcmpP = null
const loadMonthCompare = () => (_mcmpP = _mcmpP || getMonthCompare().catch(e => { _mcmpP = null; throw e }))
function WipMonthModal({ H, rec, onClose }) {
  const [rows, setRows] = useState(null)
  useEffect(() => { let live = true
    loadMonthCompare().then(j => { if (live) setRows(j.rows || []) }).catch(() => { if (live) setRows([]) })
    return () => { live = false } }, [])
  const m = rec.m != null ? rec.m : (+rec.k.slice(0, 4) - V.dateAt(H, 0).getFullYear()) * 12 + (+rec.k.slice(5) - 1)
  const row = rows && rows.find(r => r.m === m)
  const nh = V.nowH(H)
  const actRow = row || { m, plan_blocks: [], act_blocks: (H.hist_actual || []).filter(b => b.start < nh && b.kind !== 'maint') }
  const h = v => v == null ? '—' : Math.round(v) + 'h'
  return <div className="mask" onClick={e => { if (e.target.className === 'mask') onClose() }}>
    <div className="modal" style={{ maxWidth: 1240 }}>
      <div className="mhead"><span className="t">{+rec.k.slice(5)}월 총 대기</span><button className="x" onClick={onClose} aria-label="닫기">×</button></div>
      <div className="mbody">
        {!rows ? <div className="hint">불러오는 중…</div> : <>
          <div className="wipg"><div className="wipg-h">월초 계획 <b>{h(rec.plan_h)}</b></div>
            {row ? <Html html={V.monthGantt(H, row, { act: false, w: 1180 })} /> : <div className="hint">월초 계획 없음</div>}</div>
          <div className="wipg"><div className="wipg-h">실적 <b>{h(rec.h)}</b>{rec.plan_h != null && rec.h != null && <span className="wipg-d">차이 {rec.h - rec.plan_h > 0 ? '+' : ''}{Math.round(rec.h - rec.plan_h)}h</span>}</div>
            <Html html={V.monthGantt(H, actRow, { plan: false, w: 1180 })} /></div>
        </>}
      </div>
    </div>
  </div>
}

function StepDataTab({ H, S, year, openGraph, openReport, showToast, blackouts, eventLog, onClear, onDelete, onEditReason, evActiveN = 0, onChanged, reportReq }) {
  const SD = H.step_data || {}
  const rows = SD.rows || []
  const items = SD.items || []
  // 공정 순서는 **구간 정의가 정한 순서**를 따른다 — 이름으로 정렬하면 공정6이 공정1보다 앞에 온다
  //   (1차정제 < 1차합성 < 2차정제 …). 사람은 공정 번호 순으로 읽는다.
  const ORDER = (H.process_spec && H.process_spec.order) || []
  const have_step = new Set(rows.map(r => r.step))
  const steps = ORDER.filter(s2 => have_step.has(s2))
    .concat([...have_step].filter(s2 => ORDER.indexOf(s2) < 0))
  const [step, setStep] = useState(steps[0] || '')
  const [item, setItem] = useState('temp')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(0)
  const PER = 10                      // 한 쪽에 열 줄 — 스크롤 없이 한 화면에 들어오는 크기
  const [view, setView] = useState(reportReq ? 'report' : 'recent')   // recent=공정 분석(첫 화면) · meas=공정 데이터(구간별 집계) · weight=무게 · wip=총 대기(월별 기록)
  useEffect(() => { if (reportReq) setView('report') }, [reportReq])   // 세부 그래프의 '배치 리포트' — 배치 리포트 하위 탭으로

  // 고른 공정·지표의 행만 — 구간(가로) × 배치(세로) 표로 세운다
  const sel = rows.filter(r => r.step === step && r.item === item)
  // 구간 열은 **공정이 흐르는 순서**로 세운다. 데이터에 나온 순서를 그대로 쓰면 배치 이름으로
  //   정렬된 결과가 따라와 투입보다 숙성이 먼저 오는 표가 된다 — 사람은 순서대로 읽는다.
  const PH_ORDER = ((H.process_spec && H.process_spec.phases_by_step) || {})[step] || []
  const phIdx = p => { const i = PH_ORDER.findIndex(x => x.phase === p); return i < 0 ? 999 : i }
  const phases = [...new Set(sel.map(r => r.phase))].sort((a, b) => phIdx(a) - phIdx(b))
  // **호기(A·B)까지가 한 줄이다.** 합성은 A호기·B호기가 각자 도는 다른 설비라 값이 서로 다른데,
  //   배치번호로만 줄을 세우면 한 호기의 실측이 다른 호기에 가려 안 보인다.
  const key = r => r.batch + '|' + (r.line || '')
  // 배치 이름 앞 두 자리가 해다(26#71 → 2026). **머리에서 고른 해만** 본다 —
  //   해가 섞이면 같은 구간의 값을 견줄 때 작년 것과 올해 것이 한 표에 서게 된다.
  const yy = String(year % 100).padStart(2, '0')
  const ofYear = r => !/^\d{2}#/.test(r.batch) || r.batch.slice(0, 2) === yy
  const lines = [...new Map(sel.map(r => [key(r), r])).values()]
    .filter(r => ofYear(r) && (!q || r.batch.includes(q)))
    .sort((a, b) => (a.batch === b.batch ? (a.line || '').localeCompare(b.line || '') : a.batch.localeCompare(b.batch)))
  const nPage = Math.max(1, Math.ceil(lines.length / PER))
  const pg = Math.min(page, nPage - 1)
  const shown = lines.slice(pg * PER, pg * PER + PER)
  // 공정·지표·해·검색을 바꾸면 첫 쪽으로 — 다섯째 쪽에서 공정을 바꾸면 빈 표가 뜬다
  useEffect(() => { setPage(0) }, [step, item, q, year])
  const anyLine = sel.some(r => r.line)
  const at = (k, p) => sel.find(r => key(r) === k && r.phase === p)
  const itemDef = items.find(i => i.key === item) || {}

  // 구간마다 그 열의 평균·표준편차 — 배치 하나가 그 구간에서 튀는지 보려면 기준선이 필요하다
  // 기준선은 **보이는 쪽이 아니라 그 해 전체**로 낸다 — 쪽마다 기준이 달라지면
  //   같은 값이 쪽을 넘길 때 노란 칸이 됐다 안 됐다 한다.
  const colStat = p => {
    const vs = lines.map(r => at(key(r), p)).filter(Boolean).map(r => r.avg)
    if (!vs.length) return null
    const m = vs.reduce((a, x) => a + x, 0) / vs.length
    const sd = Math.sqrt(vs.reduce((a, x) => a + (x - m) * (x - m), 0) / vs.length)
    return { m, sd, n: vs.length }
  }
  const stats = Object.fromEntries(phases.map(p => [p, colStat(p)]))
  // 평균에서 2σ 넘게 떨어진 칸은 눈에 띄게 — 규격 이탈이 아니라 '남들과 다르다'는 표시다
  const off = (v, st) => st && st.sd > 1e-9 && Math.abs(v - st.m) > 2 * st.sd

  // 공정을 바꿨을 때 지금 고른 지표가 그 공정에 없으면 있는 것으로 옮긴다(빈 표가 뜨지 않게)
  useEffect(() => {
    if (!step) return
    if (rows.some(r => r.step === step && r.item === item)) return
    const first = (items.find(i => rows.some(r => r.step === step && r.item === i.key)) || {}).key
    if (first) setItem(first)
  }, [step])

  const num = (v, d) => (v == null ? '—' : (+v).toFixed(d))
  // 집계 표의 배치를 누르면 그 배치·공정(·호기)의 실적 막대를 찾아 세부 공정 그래프를 연다 — 표의 숫자와 곡선이 한 자리에서 맞물린다
  const same = (a, b) => a === b || a === V.mk(b) || V.mk(a) === b   // 마스킹이 켜지면 집계의 공정 이름은 '공정1'인데 설비 코드는 그대로다
  const openRow = L => { if (!openGraph) return
    const base = s2 => ('' + s2).replace(/([#0-9])[ABab]$/, '$1')
    const cand = (H.hist_actual || []).filter(b => b.kind !== 'maint' && base(b.batch) === base(L.batch) && SD_LANE_STEP[b.lane] && same(SD_LANE_STEP[b.lane][0], step)
      && (!L.line || !(b.stream || SD_LANE_STEP[b.lane][1]) || ('' + (b.stream || SD_LANE_STEP[b.lane][1])).toUpperCase() === ('' + L.line).toUpperCase()))
    if (!cand.length) return
    openGraph(sdCardOf(H, cand.sort((a, b) => b.start - a.start)[0])) }
  // 배치 번호 순(해 → 번호) — 최신이 위
  const bkey = s2 => { const m = /^(\d{2})#\D*(\d+)/.exec('' + s2); return m ? (+m[1]) * 100000 + (+m[2]) : -1 }
  // 이 공정의 무게수지 — 구간이 아니라 (배치, 단계) 단위라 지표 표와 따로 낸다. **최신 배치가 위**
  const pw = (SD.purify_weight || []).filter(x => x.step === step && ofYear(x)).sort((a, b) => bkey(b.batch) - bkey(a.batch))
  const fw = (SD.feed_weight || []).filter(ofYear).sort((a, b) => (bkey(b.batch) - bkey(a.batch)) || ('' + (a.line || '')).localeCompare('' + (b.line || '')))

  return (
    <div className="grid grid-cols-12 gap-4">
      {/* 보기 둘 — 구간별 집계와 무게는 **줄의 뜻이 다르다**(구간 단위 vs 배치×단계 단위).
          한 화면에 쌓아 두면 스크롤이 길어지고, 위 표를 보다 아래 표를 만나면 같은 배치인데
          숫자가 왜 다른지 헷갈린다. 나눠 두면 각자 한 화면에 들어온다.
          전환 줄은 **카드 밖**에 둔다 — 카드 안에 두면 '무게' 보기에서 위 카드가 단추 하나만
          담은 빈 껍데기로 남아, 정작 보려던 표가 한 화면 아래로 밀린다. */}
      {/* 하위 탭 이름은 명사로(현장: "최근 배치 → 공정 분석, 구간별 집계 → 공정 데이터"). 탭 줄 옆의 작은 꼬리표
          ('연습값(예시)'·'2026년 배치')는 걷어냈다 — 갑자기 작게 적힌 글이 자리만 차지했다 */}
      <div className="col-span-12 -mb-1.5 flex flex-wrap items-center gap-2">
        {/* 배치 리포트·Event 도 여기 하위 탭으로(현장: "배치 리포트랑 event 도 공정 데이터 탭 안으로") — Event 옆 노란 숫자 = 계획에 걸린(지금·앞으로) 구간 수 */}
        <SubTabs className="mb-0" value={view} onChange={setView} compact
          items={[['recent', '공정 분석'], ['meas', '공정 데이터'], ['weight', '무게'], ['tags', '태그'], ['wip', 'WIP'], ['equip', '설비 가동'], ['report', '배치 리포트'], ['note', '특이사항'],
            ['event', evActiveN > 0 ? <>Event<span className="subtab-n">{evActiveN}</span></> : 'Event']]} />
      </div>
      {view === 'recent' && <RecentBatchesPanel H={H} year={year} openGraph={openGraph} />}
      {view === 'report' && <div className="col-span-12"><BatchReportTab H={H} S={S} showToast={showToast} onChanged={onChanged} req={reportReq} /></div>}
      {view === 'event' && <div className="col-span-12"><EventTab H={H} S={S} blackouts={blackouts || []} eventLog={eventLog} onClear={onClear} onDelete={onDelete} onEditReason={onEditReason} /></div>}
      {view === 'tags' && <TagCatalogPanel H={H} />}
      {view === 'wip' && <WipHistPanel H={H} year={year} />}
      {view === 'equip' && <EquipPanel H={H} year={year} />}
      {view === 'note' && <BatchNotesPanel H={H} S={S} year={year} openReport={openReport} showToast={showToast} onChanged={onChanged} />}
      {view === 'meas' && <div className="col-span-12 card">
        <CardBody>
          {view === 'meas' && <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <SubTabs value={step} onChange={setStep} compact items={steps.map(s => [s, s])} />
          </div>}
          {/* 지표 줄은 공정 줄 바로 아래 — 둘은 같은 질문('무엇을 볼까')의 두 단이라
              멀어지면 서로 다른 설정처럼 보인다 */}
          {view === 'meas' && <div className="mb-3 flex flex-wrap items-center gap-2">
            {/* **그 공정에 없는 지표는 단추를 만들지 않는다.** 눌러도 빈 표만 나오는 자리를
                늘어놓으면 고를 것이 무엇인지가 흐려진다 — 무엇이 왜 없는지는 아래 안내문이 말한다. */}
            {items.filter(i => rows.some(r => r.step === step && r.item === i.key)).map(i => (
              <button key={i.key} onClick={() => setItem(i.key)}
                className={cn('rounded-lg border px-3 py-1 text-[12.5px] font-semibold transition',
                  item === i.key ? 'border-primary-500 bg-primary-50 text-primary-700'
                    : 'border-border text-muted-foreground hover:bg-muted')}>
                {i.name} <span className="text-[11px] font-normal opacity-70">{i.unit}</span>
              </button>))}
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="배치 번호"
              className="ml-auto w-[130px] rounded-lg border border-border bg-card px-2.5 py-1 text-[12.5px]" />
          </div>}

          {view !== 'meas' ? null : !sel.length ? <div className="hint">공정 데이터 없음</div> : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[12.5px]">
                <thead>
                  <tr>
                    <th className="sticky left-0 z-10 border-b border-border bg-card px-2 py-2 text-left text-[11px] font-semibold tracking-wide text-muted-foreground">배치</th>
                    {anyLine && <th className="border-b border-border px-2 py-2 text-left text-[11px] font-semibold text-muted-foreground">호기</th>}
                    {phases.map(p => (
                      <th key={p} className="border-b border-border px-2 py-2 text-right text-[11px] font-semibold text-muted-foreground">
                        <div className="whitespace-nowrap">{p}</div>
                        {stats[p] && <div className="font-normal tabular-nums opacity-70">평균 {num(stats[p].m, 1)} · σ {num(stats[p].sd, 2)}</div>}
                      </th>))}
                  </tr>
                </thead>
                <tbody>
                  {shown.map(L => (
                    <tr key={key(L)} className="hover:bg-muted/40">
                      <td className="sticky left-0 z-10 cursor-pointer border-b border-border bg-card px-2 py-1.5 font-semibold text-foreground hover:text-primary-700"
                          title="누르면 이 배치·공정의 세부 공정 그래프" onClick={() => openRow(L)}>{L.batch}<span className="ml-1 text-[10px] font-normal text-muted-foreground">▶</span></td>
                      {anyLine && <td className="border-b border-border px-2 py-1.5 text-muted-foreground">{L.line || '—'}</td>}
                      {phases.map(p => {
                        const r = at(key(L), p)
                        if (!r) return <td key={p} className="border-b border-border px-2 py-1.5 text-right text-muted-foreground">—</td>
                        // 값이 지나가는 구간(승온·냉각)은 값으로 남들과 견주지 않는다 — 소요시간 표에서는 그대로 본다
                        const bad = !(item !== 'dur' && (PH_ORDER.find(x => x.phase === p) || {}).ramp) && off(r.avg, stats[p])
                        return (
                          <td key={p} className="border-b border-border px-2 py-1.5 text-right tabular-nums"
                            title={`${r.have === 'exact' ? '값' : '평균'} ${r.avg}${itemDef.unit || ''}`
                              + (r.sd != null ? ` · 편차 ${r.sd}` : (r.have === 'exact' ? '' : ' · 편차 없음'))
                              + (r.max != null ? ` · 최소 ${r.min} · 최대 ${r.max} (설비 태그 원시값에서 냈습니다 — 곡선 한 칸의 평균이라 실제 끝값보다 조금 안쪽입니다)`
                                 : (r.raw && r.raw.min != null
                                    ? ` · 곡선(설비 태그 원시값) 평균 ${r.raw.avg} · 최소 ${r.raw.min} · 최대 ${r.raw.max} — 집계 평균 ${r.avg}이(가) 곡선 범위 밖이라 한 줄에 섞지 않았습니다(집계와 태그가 다른 계기일 수 있음)`
                                    : ' · 최소·최대 없음(이 배치·구간의 곡선을 못 읽었습니다)'))}>
                            <span className={cn('font-semibold', bad && 'rounded bg-[var(--warn-bg)] px-1 text-[var(--warn)]')}>{num(r.avg, 2)}</span>
                            {r.sd != null && <span className="ml-1 text-[11px] text-muted-foreground">±{num(r.sd, 2)}</span>}
                            {/* 최소~최대는 **칸에 직접** 적는다. 마우스를 올려야만 보이면 그 값이 들어와
                                있다는 사실 자체를 모르고, 이 표를 보는 이유의 절반이 폭이다. */}
                            {r.min != null && r.max != null && (
                              <div className="whitespace-nowrap text-[10.5px] font-normal text-muted-foreground">
                                {num(r.min, 1)}~{num(r.max, 1)}
                              </div>)}
                            {/* 집계 평균이 곡선 범위 밖이면 곡선 값을 **따로** 적는다 — 출처를 달아야 두 계기의 값이
                                한 줄로 섞여 읽히지 않고, 안 적으면 '없음'으로만 보인다. */}
                            {r.min == null && r.raw && r.raw.min != null && (
                              <div className="whitespace-nowrap text-[10.5px] font-normal text-[var(--warn)]">
                                곡선 {num(r.raw.min, 1)}~{num(r.raw.max, 1)}
                              </div>)}
                          </td>)
                      })}
                    </tr>))}
                </tbody>
              </table>
            </div>)}

          {view === 'meas' && nPage > 1 && (
            <div className="mt-2 flex items-center justify-center gap-2 text-[12.5px]">
              <Button variant="outline" disabled={pg <= 0} onClick={() => setPage(pg - 1)}>◀ 이전</Button>
              <span className="tabular-nums text-muted-foreground">
                {pg + 1} / {nPage} 쪽 · 배치 {lines.length}줄
              </span>
              <Button variant="outline" disabled={pg >= nPage - 1} onClick={() => setPage(pg + 1)}>다음 ▶</Button>
            </div>)}
        </CardBody>
      </div>}

      {/* 무게 표가 둘 다 비면 그 사실을 말한다 — 빈 화면은 '고장'으로 읽힌다 */}
      {view === 'weight' && !pw.length && !fw.length && (
        <div className="col-span-12 card"><CardBody><div className="hint">{year}년 무게 기록 없음</div></CardBody></div>)}
      {/* 무게수지 — 정제는 초기무게가 초류·본류·후류로 갈린다. 구간이 아니라 단계 단위라 표를 따로 둔다. */}
      {view === 'weight' && pw.length > 0 && (
        <div className="col-span-12 card">
          <CardHeader title={`정제 무게수지 · ${year}년`} />
          <CardBody>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <SubTabs value={step} onChange={setStep} compact items={steps.map(s2 => [s2, s2])} />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[12.5px]">
                <thead>
                  <tr>
                    <th className="border-b border-border px-2 py-2 text-left text-[11px] font-semibold text-muted-foreground">배치</th>
                    {pw[0].cols.map(c => (
                      <th key={c.key} className="border-b border-border px-2 py-2 text-right text-[11px] font-semibold text-muted-foreground whitespace-nowrap">
                        {c.name}<i className="ml-1 font-normal not-italic opacity-70">{c.unit}</i></th>))}
                  </tr>
                </thead>
                <tbody>
                  {pw.map(w => (
                    <tr key={w.batch} className="hover:bg-muted/40">
                      <td className="border-b border-border px-2 py-1.5 font-semibold">{w.batch}</td>
                      {w.cols.map(c => (
                        <td key={c.key} className="border-b border-border px-2 py-1.5 text-right tabular-nums">{num(c.val, 1)}</td>))}
                    </tr>))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </div>)}

      {/* 원재료 투입 중량 — 계량조가 잰 값이라 Lot·제조사(사람이 넣는 값)와는 다른 자리다 */}
      {view === 'weight' && fw.length > 0 && (
        <div className="col-span-12 card">
          <CardHeader title={`원재료 투입 중량 · ${year}년`} />
          <CardBody>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[12.5px]">
                <thead>
                  <tr>
                    <th className="border-b border-border px-2 py-2 text-left text-[11px] font-semibold text-muted-foreground">배치</th>
                    <th className="border-b border-border px-2 py-2 text-left text-[11px] font-semibold text-muted-foreground">호기</th>
                    {fw[0].cols.map(c => (
                      <th key={c.key} className="border-b border-border px-2 py-2 text-right text-[11px] font-semibold text-muted-foreground whitespace-nowrap">
                        {c.name}<i className="ml-1 font-normal not-italic opacity-70">{c.unit}</i></th>))}
                  </tr>
                </thead>
                <tbody>
                  {fw.filter(w => !q || w.batch.includes(q)).map(w => (
                    <tr key={w.raw} className="hover:bg-muted/40">
                      <td className="border-b border-border px-2 py-1.5 font-semibold">{w.batch}</td>
                      <td className="border-b border-border px-2 py-1.5 text-muted-foreground">{w.line || '—'}</td>
                      {w.cols.map(c => (
                        <td key={c.key} className="border-b border-border px-2 py-1.5 text-right tabular-nums">{num(c.val, 1)}</td>))}
                    </tr>))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </div>)}

    </div>
  )
}

/* 탭마다 그 화면의 숫자가 어느 원천에서 오는지 — 서버가 판정한 값(real_src)의 열쇠.
 * 여기 없는 탭은 표시하지 않는다(설정·계획은 사람이 넣는 값이라 '예시'가 아니다). */
//   생산관리 탭은 여기 없다 — 그 안에서 하위탭마다 원천이 다르기 때문이다:
//   생산 실적·월 성적표는 충진 기록이 있어야 채워지고, 공정 현황은 구간 표와 탱크 실측으로 채워진다.
//   탭 단위로 기울이면 실측인 공정 현황까지 예시로 보인다.
const TAB_SRC = { wh: 'warehouse', canister: 'canister', pqc: 'quality', data: 'analysis' }

/* '이 화면의 숫자는 아직 예시' 표. **섞여 있을 때만** 단다.
 * 전부 예시인 시연 화면에서 모든 탭에 붙이면 아무 말도 안 하는 것과 같고, 반대로 사내망에서
 * 안 붙이면 사람이 예시 숫자를 실측으로 읽는다. 판정은 서버가 한다 — 화면이 추측하면 갈라진다.
 * ※ props: H = 서버 데이터, k = real_src 의 열쇠 */
function DummyChip({ H, k }) {
  const R = H && H.real_src
  // 사내 실적은 예시 값을 감춘다 — 감춘 자리(H.hidden)에 '연동 전'만 단다(현장: "더미 때문에 어떤 게 실제인지 헷갈린다")
  if (H && H.hide_demo) return k && (H.hidden || []).includes(k)
    ? <span className="dummy-chip" title="이 자리를 채울 사내 원천이 아직 연결되지 않았습니다 — 예시 값은 보이지 않습니다">연동 전</span> : null
  if (!R || !R.schedule) return null        // 실적이 DB 에서 오는 화면에서만 의미가 있다
  if (!k || R[k]) return null
  return (
    <span className="dummy-chip" title="이 화면의 숫자는 아직 사내 DB 에서 오지 않습니다 — 원천이 연결되면 실측으로 바뀝니다">
      예시 데이터
    </span>
  )
}

/* 움직임 스위치 — OS 가 '애니메이션 끄기'일 때만 나타난다.
 *
 * 앱은 기본적으로 OS 설정을 따른다(끄는 사람은 이유가 있어 끈 것이다). 그런데 이 화면은
 * 움직임이 정보이기도 하다 — 탱크가 도는지, 설비가 흐르는지가 색이 아니라 움직임으로 보인다.
 * 그래서 '이 화면에서만 켜기'를 둔다. OS 설정을 통째로 바꾸게 하는 것보다 낫다.
 * 켠 선택은 이 브라우저에 남는다. */
/* 움직임이 멈춰 있다는 것을 **화면이 먼저 말한다.**
 * 이 화면에서 움직임은 장식이 아니라 정보다 — 탱크가 도는지, 설비 사이로 흐르는지가 색이 아니라
 *   움직임으로 보인다. 그런데 Windows 의 '애니메이션 효과'를 끄면 브라우저가 그 뜻을 그대로
 *   전달해 전부 멎고, 화면은 아무 말도 안 해서 **앱이 고장 난 것처럼 보인다.**
 * 그래서 OS 가 껐고 사람이 아직 고르지 않았을 때만 한 줄 띄우고, 한 번 고르면 다시 안 뜬다.
 *   (OS 설정 자체는 건드리지 않는다 — 멀미·주의력 때문에 끈 사람의 선택이다.) */
function MotionNotice() {
  const [reduced, setReduced] = useState(false)
  const [gone, setGone] = useState(() => {
    try { return localStorage.getItem('fp_motion') != null } catch { return true }
  })
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const f = () => setReduced(mq.matches)
    f(); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f)
  }, [])
  const pick = on => {
    try { localStorage.setItem('fp_motion', on ? 'on' : 'off') } catch { /* 사생활 모드 */ }
    document.documentElement.dataset.motion = on ? 'on' : ''
    setGone(true)
    window.dispatchEvent(new Event('fp-motion'))   // 머리줄 스위치도 같이 바뀌게
  }
  if (!reduced || gone) return null
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-[var(--warn)] bg-[var(--warn-bg)] px-6 py-2 text-[12.5px]">
      <span className="font-bold text-[var(--warn)]">⏸ 화면 움직임 멈춤</span>
      <span className="ml-auto flex gap-2">
        <Button size="sm" variant="default" onClick={() => pick(true)}>이 화면은 움직이게</Button>
        <Button size="sm" variant="outline" onClick={() => pick(false)}>그대로 두기</Button>
      </span>
    </div>
  )
}

/* 움직임을 멈춰야 하나 — **CSS 와 같은 답을 내야 한다.**
 *
 * CSS 는 `@media (prefers-reduced-motion:reduce)` 안에서 `:root:not([data-motion="on"])` 로
 * 거르지만, 그림을 글자열로 만드는 쪽(부지배치도의 버스·승용차)에는 그 규칙이 안 닿는다.
 * 그래서 여기서 같은 판정을 직접 한다. 한쪽만 보면 **연기는 나는데 버스는 멈춘** 화면이 된다.
 * 새로 움직이는 것을 JS 로 만들 때도 이 함수를 쓴다. */
export function motionOff() {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  return document.documentElement.dataset.motion !== 'on'
}

/* 스위치를 누르면 **다시 그리게** 한다. 글자열로 만든 그림은 스스로 다시 그리지 않아,
 * 판정만 고치면 '켰는데도 그대로 서 있는' 상태가 남는다(새로고침해야 움직인다). */
function useMotionOff() {
  const [off, setOff] = useState(motionOff)
  useEffect(() => {
    const f = () => setOff(motionOff())
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    window.addEventListener('fp-motion', f)
    mq.addEventListener('change', f)
    return () => { window.removeEventListener('fp-motion', f); mq.removeEventListener('change', f) }
  }, [])
  return off
}

function MotionToggle() {
  const [forced, setForced] = useState(() => {
    try { return localStorage.getItem('fp_motion') === 'on' } catch { return false }
  })
  // 안내줄에서 고른 것을 머리줄 스위치도 곧바로 따라간다 — 두 곳이 다른 상태를 보이면 안 된다
  useEffect(() => {
    const f = () => { try { setForced(localStorage.getItem('fp_motion') === 'on') } catch { /* 사생활 모드 */ } }
    window.addEventListener('fp-motion', f); return () => window.removeEventListener('fp-motion', f)
  }, [])
  // OS 가 움직임을 끄지 않았으면 이 스위치는 할 일이 없다 — 보여 주지 않는다
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const f = () => setReduced(mq.matches)
    f(); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f)
  }, [])
  // **처음 그릴 때는 저장하지 않는다.** 저장하는 순간 '사람이 골랐다'는 뜻이 되어,
  //   위 안내줄이 뜨기도 전에 사라진다(고르지 않았는데 고른 것으로 친다).
  const first = useRef(true)
  useEffect(() => {
    document.documentElement.dataset.motion = forced ? 'on' : ''
    if (first.current) { first.current = false; return }
    try { localStorage.setItem('fp_motion', forced ? 'on' : 'off') } catch { /* 사생활 모드 */ }
    // 글자열로 만든 그림(부지배치도)도 이 사건을 듣고 다시 그린다 — 안내줄만 알리면
    //   머리줄 스위치로 켰을 때 버스가 그대로 서 있다.
    window.dispatchEvent(new Event('fp-motion'))
  }, [forced])
  if (!reduced) return null
  return (
    <button onClick={() => setForced(v => !v)}
      className="hdr-ctl inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-border bg-card px-2 py-1 text-[12px]"
      title={forced ? '이 화면의 움직임을 켜 둔 상태입니다 — 누르면 다시 끕니다'
        : 'Windows 에서 애니메이션 효과가 꺼져 있어 움직임을 멈춰 두었습니다 — 누르면 이 화면에서만 켭니다'}>
      {forced ? '움직임 켜짐' : '움직임 꺼짐'}
    </button>
  )
}

/* 카드 하나를 통째로 '예시'로 감싼다 — 탭 단위로 걸면 같은 화면 안의 실측까지 기울어진다
 * (공정 현황은 탱크가 실측인데 옆의 공정 메모·작업허가는 예시다).
 * ※ props: H = 서버 데이터, k = real_src 의 열쇠 */
function DummyBox({ H, k, className, children }) {
  const R = H && H.real_src
  const dum = !!(R && R.schedule && k && !R[k])
  return <div className={cn(className, dum && 'dummy-zone')}>{children}</div>
}

/* 데이터 최신성 배지 — 사내 수집 서비스가 살아 있는지.
 *
 * 판단 근거는 **행이 만들어진 시각이 아니라 수집 서비스가 찍는 하트비트**다. 행 생성 시각은
 * 값이 갱신돼도 그대로라, 그것으로 최신성을 재면 늘 '오래됨'이거나 늘 '최신'이라 아무것도
 * 못 가린다. 하트비트가 기준 시간을 넘게 멈춰 있으면 수집이 죽은 것이고, 그때 화면의 모든
 * 숫자는 '그 시각의 세상'이다 — 말해 주지 않으면 사람이 옛 값을 지금 값으로 읽는다.
 * ※ props: mes = 서버가 준 사내 연동 정보(없으면 아무것도 안 그린다) */
function LiveBadge({ mes }) {
  const [open, setOpen] = useState(false)   // 훅은 이른 return 보다 앞에 — 순서가 바뀌면 React 가 죽는다
  if (!mes || !mes.now) return null
  const n = mes.now
  const late = !n.alive
  return (
    <div className="relative shrink-0">
      <button onClick={() => setOpen(o => !o)}
        className={cn('hdr-ctl inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2 py-1 text-[12px] font-semibold',
          late ? 'border-[var(--warn)] text-[var(--warn)]' : 'border-border text-muted-foreground')}
        title={late ? '수집이 멈췄을 수 있습니다 — 화면의 값은 마지막 수집 시각의 것입니다'
          : '사내 수집 서비스가 정상 동작 중입니다'}>
        <span style={{ color: late ? 'var(--warn)' : 'var(--good)' }}>●</span>
        {late ? '수집 지연' : '수집'}
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-1 w-[330px] rounded-xl border border-border bg-card p-3 text-[12px] shadow-lg">
          <div className="mb-1.5 font-semibold text-foreground">사내 수집 상태</div>
          <div className="text-muted-foreground">
            마지막 정상 실행 <b className="text-foreground">{n.updated || '기록 없음'}</b>
            {n.age_min != null && <> · <b className={late ? 'text-[var(--warn)]' : 'text-foreground'}>{Math.round(n.age_min)}분 전</b></>}
          </div>
          <div className="mt-0.5 text-[11.5px] text-muted-foreground">
            지연 기준 {n.stale_min}분 · 받은 시각 <b>{mes.pulled_at}</b>
          </div>
          {(n.running || []).length > 0 && (
            <div className="mt-2 border-t border-dashed border-border pt-2">
              <div className="mb-1 font-semibold text-foreground">지금 돌고 있는 구간 {n.running.length}개</div>
              {n.running.map(r => (
                <div key={r.line + r.batch} className="flex justify-between gap-2 py-0.5 text-muted-foreground">
                  <span className="truncate"><b className="text-foreground">{r.line}</b> {r.batch}</span>
                  <span className="shrink-0 tabular-nums">{r.segment} · {r.hours}h</span>
                </div>))}
            </div>)}
          {/* 이 데이터의 사정 — 숫자를 어떻게 읽어야 하는지 바꾸는 것들. 변환할 때만 알 수 있어
              화면에서는 보이지 않으므로, 숫자를 보는 사람이 닿는 자리에 함께 둔다. */}
          {(mes.caveats || []).length > 0 && (
            <div className="mt-2 border-t border-dashed border-border pt-2">
              <div className="mb-1 font-semibold text-[var(--warn)]">주의 {mes.caveats.length}건</div>
              {mes.caveats.map(c => (
                <div key={c.kind} className="py-0.5 text-[11.5px] leading-snug text-muted-foreground">
                  <b className="text-foreground">{c.kind}</b> — {c.text}
                </div>))}
            </div>)}
          {(mes.tables || []).length > 0 && (
            <div className="mt-2 border-t border-dashed border-border pt-2 text-[11.5px] text-muted-foreground">
              읽는 표 {mes.tables.length}개 · 총 {mes.tables.reduce((a, t) => a + (t.rows || 0), 0).toLocaleString()}행
            </div>)}
        </div>)}
    </div>
  )
}

/* 설정 탭 — 대시보드를 운영하며 사람이 정하는 값을 한 곳에 모은다.
 *   하위 탭 둘 · 계획·공정 조건(월별 생산·판매계획 · 엔진 조건값)
 *              · 배치 정리(잘못 기록된 배치·공정 빼기 · 배치번호 정정)
 * 예전에는 헤더의 ⚙ 팝업과 별도 탭으로 나뉘어 있었다. 설정을 고치는 입구가 둘이면
 * 어느 쪽이 진짜인지 헷갈리고, 팝업은 열어 봐야 무엇이 있는지 알 수 있다. */
/* 설정 > 기타 — 관리범위. 세부 공정 그래프의 구간마다·계기마다 하한·상한. **비우면 그 구간은 관리범위 없음**
 *   (승온처럼 값이 지나가는 구간 — 현장: "관리범위가 필요 없는 구간도 있다"). 그래프의 '관리범위' 선·점수·이탈 표시와
 *   공정 데이터 탭의 이탈 판정이 이 값을 본다. 기본값 = data/process_spec.csv 의 온도·유량, 고친 값 = 저장소 문서 graph_limits.
 *   공정 → 계기 → 구간 순으로 고른다(아홉 공정 × 계기 열 개를 한 표에 펴면 고칠 칸을 못 찾는다). */
function LimitsCard({ H, tags, showToast, onSaved }) {
  const PS = H.process_spec || {}
  const order = PS.order || Object.keys(PS.phases_by_step || {})
  const [step, setStep] = useState(null)
  const cur = step && order.includes(step) ? step : order[0]
  const phs = (PS.phases_by_step || {})[cur] || []
  // 이 공정의 계기 — 설비 태그 표에서(열쇠마다 하나 — A·B 호기는 같은 열쇠). 온도·유량은 늘 둔다(예시 그래프도 그 둘이다)
  const gauges = useMemo(() => { const seen = new Map()
    ;(tags || []).filter(t => t.step === cur && t.key).forEach(t => { if (!seen.has(t.key)) seen.set(t.key, { key: t.key, name: t.name || t.key, unit: t.unit || '' }) })
    if (!seen.has('temp')) seen.set('temp', { key: 'temp', name: '온도', unit: '℃' })
    if (!seen.has('flow')) seen.set('flow', { key: 'flow', name: '유량', unit: 'kg/h' })
    return [...seen.values()] }, [tags, cur])
  const [gk, setGk] = useState('temp')
  const g = gauges.find(x => x.key === gk) || gauges[0]
  const [draft, setDraft] = useState({})      // { "공정|구간": { 계기: ['하한', '상한'] } } — 고치는 중(글자 그대로)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const curOf = (p, k) => { const r = (p.lim || {})[k]; return r ? [String(r[0]), String(r[1])] : ['', ''] }
  const shown = (p, k) => { const d = draft[p.key]; return d && d[k] ? d[k] : curOf(p, k) }
  const valOf = (p, k) => { const [a, b] = shown(p, k).map(x => String(x).trim())
    if (a === '' && b === '') return null
    if (a === '' || b === '' || isNaN(+a) || isNaN(+b)) return undefined     // 한쪽만 적었거나 숫자가 아니면 저장하지 않는다
    return [Math.min(+a, +b), Math.max(+a, +b)] }
  const dfl = (p, k) => { const r = (p.lim_dflt || {})[k]; return r ? [r[0], r[1]] : null }
  const same = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null)
  const changed = (p, k) => { const v = valOf(p, k); return v !== undefined && !same(v, dfl(p, k)) }
  const set = (p, k, i, v) => setDraft(x => { const cell = [...shown(p, k)]; cell[i] = v; return { ...x, [p.key]: { ...(x[p.key] || {}), [k]: cell } } })
  const clear = (p, k) => setDraft(x => ({ ...x, [p.key]: { ...(x[p.key] || {}), [k]: ['', ''] } }))
  const save = () => {
    // 기본값과 다른 칸만 — 다른 공정·계기에 전에 저장한 것도 같이 담는다(서버가 문서를 통째로 바꾼다)
    const over = {}; let bad = ''
    Object.entries(PS.phases_by_step || {}).forEach(([st, list]) => list.forEach(p => {
      const keys = new Set([...Object.keys(p.lim || {}), ...Object.keys(p.lim_dflt || {}), ...Object.keys(draft[p.key] || {})])
      const o = {}
      keys.forEach(k => { const v = valOf(p, k); if (v === undefined) { bad = bad || `${st} · ${p.phase}`; return } if (!same(v, dfl(p, k))) o[k] = v })
      if (Object.keys(o).length) over[p.key] = o }))
    if (bad) { setErr(`${bad} — 하한·상한 한쪽만 입력됨`); return }
    setErr(''); setBusy(true)
    const toast = (...a) => { if (showToast) showToast(...a) }
    saveGraphLimits({ over }).then(() => (onSaved ? onSaved() : null)).then(() => { setDraft({}); setBusy(false); toast('관리범위 저장', 'ok', '세부 공정 그래프·공정 데이터 탭이 새 값을 봅니다') })
      .catch(e => { setBusy(false); toast('저장 실패', 'error', String((e && e.message) || e)) })
  }
  const reset = () => { setBusy(true)
    saveGraphLimits({ reset: true }).then(() => (onSaved ? onSaved() : null)).then(() => { setDraft({}); setBusy(false); if (showToast) showToast('관리범위 기본값으로', 'ok', 'process_spec.csv 의 온도·유량') })
      .catch(() => setBusy(false)) }
  if (!order.length) return null
  const fmt = r => r ? `${r[0]}~${r[1]}` : '없음'
  return (
    <div className="card stepspec">
      <h2 style={{ marginTop: 0 }}>관리범위</h2>
      <div className="evmonths mtyears">
        {order.map(st => <button key={st} type="button" className={'evq' + (st === cur ? ' on' : '')} onClick={() => setStep(st)}>{st}</button>)}
      </div>
      <div className="evmonths mtyears" style={{ marginTop: 6 }}>
        {gauges.map(x => <button key={x.key} type="button" className={'evq' + (x.key === (g && g.key) ? ' on' : '')} onClick={() => setGk(x.key)}>{x.name}{x.unit ? ` [${x.unit}]` : ''}</button>)}
      </div>
      {g && <div style={{ overflowX: 'auto' }}>
        <table className="mtab spec lim">
          <thead><tr><th className="mth-m">구간</th><th>하한<i>{g.unit}</i></th><th>상한<i>{g.unit}</i></th><th className="txt">기본</th><th /></tr></thead>
          <tbody>
            {phs.map(p => { const c = shown(p, g.key), ch = changed(p, g.key)
              return <tr key={p.key}>
                <td className="mth-m">{p.phase}</td>
                {[0, 1].map(k => <td key={k}><input type="number" step="any" value={c[k]} placeholder="—" className={ch ? 'chg' : ''} onChange={e => set(p, g.key, k, e.target.value)} /></td>)}
                <td className="txt">{fmt(dfl(p, g.key))}</td>
                <td><button type="button" className="btn sm" disabled={c[0] === '' && c[1] === ''} onClick={() => clear(p, g.key)} title="이 구간은 관리범위 없음">비우기</button></td>
              </tr> })}
          </tbody>
        </table>
      </div>}
      {err && <div className="hint" style={{ color: 'var(--bad)', marginTop: 6 }}>{err}</div>}
      <div className="setbtns"><button className="btn primary" onClick={save} disabled={busy}>관리범위 저장</button><button className="btn" onClick={reset} disabled={busy}>기본값으로</button></div>
    </div>
  )
}

/* 설정 > 구간별 조건 — 세부 공정 그래프의 칸(구간)마다 설계 시간·전환 조건을 적는다(관리범위는 위 LimitsCard).
 *   실측 그래프의 구간은 MES 구간 표가 나눈다 — 이 표는 마우스 상자의 설명과 실측이 없는 그래프(예시·계획)의 칸에 쓰인다.
 *   원본은 data/process_spec.csv(현장 판정 기준 문서와 대조되는 표)이고, 여기서 고친 값은 저장소(step_spec)에
 *   남아 그래프·공정 데이터 탭·예시 곡선이 그 값을 본다. 기본값과 다른 칸은 파랗게 표시한다.
 *   공정 하나씩 본다 — 아홉 공정 서른 줄을 한 표에 늘어놓으면 고치려는 구간을 찾기 어렵다. */
function StepSpecCard({ H, showToast, onSaved }) {
  const PS = H.process_spec || {}
  const order = PS.order || Object.keys(PS.phases_by_step || {})
  const [step, setStep] = useState(null)
  const [draft, setDraft] = useState({})      // { "공정|구간": { 칸: 값 } } — 고치는 중인 값
  const [busy, setBusy] = useState(false)
  const cur = step && order.includes(step) ? step : order[0]
  const rows = (PS.phases_by_step || {})[cur] || []
  const F = [['dur_h', '설계 시간', 'h', 1]]
  const val = (p, f) => { const d = draft[p.key]; return d && d[f] != null ? d[f] : (p[f] == null ? '' : p[f]) }
  const dflt = (p, f) => (p.dflt && p.dflt[f] != null ? p.dflt[f] : p[f])
  const changed = (p, f) => String(val(p, f)) !== String(dflt(p, f))
  const set = (p, f, v) => setDraft(x => ({ ...x, [p.key]: { ...(x[p.key] || {}), [f]: v } }))
  const save = () => {
    // 기본값과 다른 칸만 보낸다 — 다른 공정에 전에 저장한 것도 같이 담는다(서버가 문서를 통째로 바꾼다)
    const over = {}
    Object.values(PS.phases_by_step || {}).flat().forEach(p => {
      const o = {}
      F.forEach(([f]) => { const v = val(p, f); if (String(v) !== String(dflt(p, f)) && v !== '' && !isNaN(+v)) o[f] = +v })
      const c = val(p, 'cond'); if (String(c) !== String(dflt(p, 'cond'))) o.cond = String(c)
      if (Object.keys(o).length) over[p.key] = o
    })
    setBusy(true)
    saveStepSpec({ over }).then(() => onSaved && onSaved()).then(() => { setDraft({}); setBusy(false); showToast && showToast('구간 조건 저장', 'ok', '세부 공정 그래프·공정 데이터 탭이 새 값을 봅니다') })
      .catch(e => { setBusy(false); showToast && showToast('저장 실패', 'error', String((e && e.message) || e)) })
  }
  const reset = () => {
    setBusy(true)
    saveStepSpec({ reset: true }).then(() => onSaved && onSaved()).then(() => { setDraft({}); setBusy(false); showToast && showToast('구간 조건 기본값으로', 'ok', '전 공정이 process_spec.csv 값으로 돌아갑니다') })
      .catch(() => setBusy(false))
  }
  if (!order.length) return null
  // 전환 조건 칸은 그 공정에서 가장 긴 조건 글만큼 넓힌다(최소 340px) — 고정 폭이면 긴 조건(1차정제 초류 · 2차합성 Warm Aging)이 칸에서 잘렸다.
  //   한 열은 같은 폭으로(칸마다 다르면 들쭉날쭉). 글자 폭은 어림(한글 0.97em · 그 밖 0.6em, 13px) + 안쪽 여백
  const condW = Math.max(340, ...rows.map(p => Math.ceil([...String(val(p, 'cond') || '')].reduce((a, ch) => a + 13 * (/[가-힣]/.test(ch) ? 0.97 : 0.6), 0)) + 28))
  return (
    <div className="card stepspec">
      <h2 style={{ marginTop: 0 }}>구간별 설계 시간과 전환 조건</h2>
      <div className="evmonths mtyears">
        {order.map(st => <button key={st} type="button" className={'evq' + (st === cur ? ' on' : '')} onClick={() => setStep(st)}>{st}</button>)}
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table className="mtab spec">
          <thead><tr><th className="mth-m">구간</th>{F.map(([f, l, u]) => <th key={f}>{l}<i>{u}</i></th>)}<th className="txt">전환 조건</th><th className="txt">판정 계기</th></tr></thead>
          <tbody>
            {rows.map(p => <tr key={p.key}>
              <td className="mth-m" title={p.note || ''}>{p.phase}</td>
              {F.map(([f, , , stp]) => <td key={f}><input type="number" step={stp} value={val(p, f)}
                className={changed(p, f) ? 'chg' : ''} onChange={e => set(p, f, e.target.value)} /></td>)}
              <td className="txt"><input type="text" value={val(p, 'cond')} className={'txt' + (changed(p, 'cond') ? ' chg' : '')} style={{ width: condW }} onChange={e => set(p, 'cond', e.target.value)} /></td>
              <td className="txt tag">{p.cond_tag || ''}</td>
            </tr>)}
          </tbody>
        </table>
      </div>
      <div className="setbtns"><button className="btn primary" onClick={save} disabled={busy}>구간 조건 저장</button><button className="btn" onClick={reset} disabled={busy}>기본값으로</button></div>
    </div>
  )
}

/* 배치 리포트 탭 — ① 배치를 골라 리포트를 본다(팝업과 같은 본문) ② 스텝별로 최근 N배치의 세부 공정 그래프를 한 번에 본다.
 *   생산관리의 막대는 이제 그래프를 먼저 여니, 리포트를 차분히 보는 자리는 여기다. */
function BatchReportTab({ H, S, showToast, onChanged, req }) {
  // 배치 목록 — 실적·계획에서 모으고 착수가 늦은 순(최근 배치가 앞). 번호 없는 자리(nan…)·정비는 뺀다
  const names = useMemo(() => {
    const first = new Map()
    ;[...(H.hist_actual || []), ...(S && S.fwd ? S.fwd : [])].forEach(b => {
      if (b.kind === 'maint') return
      const nm = '' + b.batch
      if (/^nan/i.test(nm)) return
      const s0 = first.get(nm); if (s0 == null || b.start < s0) first.set(nm, b.start)
    })
    // 착수한 배치(실적 있음)가 앞, 그 다음이 계획만 있는 배치 — 기본으로 여는 것은 가장 최근에 착수한 배치다
    const started = new Set((H.hist_actual || []).map(b => '' + b.batch))
    return [...first.entries()].sort((a, b) => (started.has(b[0]) - started.has(a[0])) || (b[1] - a[1])).map(x => x[0])
  }, [H, S])
  // 세부 그래프의 '배치 리포트' 단추 — 이 탭으로 와서 그 배치를 연다. 그래프는 호기까지 붙은 이름('26#30A')을 주므로 목록에 없으면 호기를 뗀 이름으로
  const pick = x => { const v = String(x || ''), b = v.replace(/([#0-9])[AB]$/, '$1')   // 화면 이름(예시 데이터는 해를 다시 찍는다 — V.bNo)으로도 찾는다
    return names.includes(v) ? v : (names.find(n => n === b || V.bNo(n) === b || V.bNo(n) === v) || b) }
  const [sel, setSel] = useState(req ? pick(req.id) : null)
  useEffect(() => { if (req && req.id) setSel(pick(req.id)) }, [req])   // eslint-disable-line react-hooks/exhaustive-deps -- 요청이 올 때만
  const id = sel && names.includes(sel) ? sel : names[0]
  const idx = names.indexOf(id)
  const nh0 = V.nowH(H)
  const startedSet = useMemo(() => new Set((H.hist_actual || []).map(b => '' + b.batch)), [H])
  const runningSet = useMemo(() => new Set((H.hist_actual || []).filter(b => b.start <= nh0 && nh0 < b.end && b.kind !== 'maint').map(b => '' + b.batch)), [H, nh0])
  // 공정별로 여러 배치의 그래프를 나란히 보는 화면은 **공정 데이터 탭**(공정 분석) 한 곳에만 둔다 — 여기 두면 같은 것이 둘이다
  return (
    <div className="space-y-4">
      <div className="card">
        {/* 배치 고르기 — 목록 하나 + ◀▶ + 번호 검색. 목록은 '착수한 배치(최근 순)'와 '계획만 있는 배치'로 나눈다 */}
        <div className="rptsel" style={{ marginBottom: 8 }}>
          {/* ◀ = 이전(더 오래된) 배치 · ▶ = 다음(더 최근) 배치 — 목록이 최근 순이라 자리 번호는 거꾸로 간다(현장 2026-10-22: "전·후 배치 가는 게 이상") */}
          <button className="btn sm" onClick={() => setSel(names[idx + 1])} disabled={idx < 0 || idx >= names.length - 1} title="이전 배치">◀</button>
          <select className="inp" value={id || ''} onChange={e => setSel(e.target.value)} style={{ minWidth: 190 }}>
            <optgroup label="시작한 배치 (최근 순)">{names.filter(nm => startedSet.has(nm)).map(nm => <option key={nm} value={nm}>{nm}</option>)}</optgroup>
            {names.some(nm => !startedSet.has(nm)) && <optgroup label="계획만 있는 배치">{names.filter(nm => !startedSet.has(nm)).map(nm => <option key={nm} value={nm}>{nm}</option>)}</optgroup>}
          </select>
          <button className="btn sm" onClick={() => setSel(names[idx - 1])} disabled={idx <= 0} title="다음 배치">▶</button>
          <BatchSearch names={names} onPick={setSel} width={190} />
          <span className="hint">{idx + 1} / {names.length}</span>
        </div>
        {id ? <div className="rpinline"><BatchReportBody key={id} H={H} S={S} id={id} t={null} showToast={showToast} onChanged={onChanged} /></div>
            : <div className="hint">배치 없음</div>}
      </div>
    </div>
  )
}

/* 세부 공정 그래프 한 장(작게) — 공정 데이터 탭 '공정 분석'용. 팝업과 같은 훅으로 받아 그린다. 누르면 큰 그래프 팝업.
 *   한 줄에 둘 · 두 줄(넷)이 한 화면에(현장: "4개가 한 화면에 딱 — 지금은 잘린다"). 그림은 **칸 폭을 재서 1:1** 로 그린다 — 고정 폭
 *   그림을 칸에 늘리면 높이도 같이 늘어 1707 화면에서 카드 하나가 330px 이 됐다. 높이(gh)는 패널이 화면에서 재서 내려 준다. */
function ProcGraphCard({ H, card, onOpen, gh, onGauges }) {
  const boxRef = useRef(null)
  const [gw, setGw] = useState(640)
  useLayoutEffect(() => { const el = boxRef.current; if (!el) return
    const f = () => { const w = Math.round(el.clientWidth - 10); if (w > 300) setGw(v => (Math.abs(v - w) > 2 ? w : v)) }   // 10 = 그림 상자 여백·테두리
    f(); if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(f); ro.observe(el); return () => ro.disconnect() }, [])
  const { pg, series, t0x, t1x, gauges, pgKey } = useProcGraph(card, H, { w: gw, h: gh || 236, minW: 420 })
  const gsig = (gauges || []).map(g => g.key + (g.on ? '1' : '0')).join(',')
  useEffect(() => { if (onGauges && gauges && gauges.length) onGauges(pgKey, gauges) }, [gsig, pgKey])   // eslint-disable-line react-hooks/exhaustive-deps -- 계기 목록·켜짐이 바뀔 때만
  const scoreCol = pg.score == null ? 'var(--mute)' : pg.score >= 95 ? 'var(--good)' : pg.score >= 85 ? 'var(--warn)' : 'var(--bad)'
  return (
    <div className="rpcard" onClick={() => onOpen && onOpen(card)} title="누르면 크게 봅니다">
      <div className="rpcard-h"><b>{card.lab}</b><span className="hint">{card.step} · {V.fmtDT(H, card.start)} → {V.fmtDT(H, card.end)}</span>
        <span className="rpcard-score" style={{ color: scoreCol }} title={pg.score == null && series !== undefined ? '관리범위가 있는 계기(온도·유량)가 없는 공정 — 점수를 내지 않는다' : ''}>{series === undefined ? '…' : pg.score == null ? '—' : pg.score + '점'}</span>
        {series !== undefined && (pg.real ? <span className="tag" style={{ background: 'var(--good-bg)', color: 'var(--good)' }}>실측</span> : (pg.noEx ? <span className="tag" style={{ background: 'var(--ash)', color: 'var(--pewter)' }}>곡선 없음</span> : <span className="dummy-chip">예시</span>))}</div>
      <div ref={boxRef} className={pg.real || pg.noEx || series === undefined ? '' : 'dummy-zone'}><ProcGraphView pg={pg} H={H} t0={t0x} t1={t1x} /></div>
    </div>
  )
}

/* 설정 › 기타 맨 위 — 이 PC 저장소(cphf.db)에서 코드 기본값과 다른 설정만(H.user_changes). "내가 뭘 고쳤더라"를 그 자리에서(현장 2026-10-21).
 *   비어 있으면 기본값 그대로. 조건 검색(q)이 있으면 그 글자가 든 줄만 */
function UserChangesCard({ H, q = '' }) {
  const all = (H && H.user_changes) || []
  const uc = !q ? all : all.filter(g => [g.what, g.doc, ...(g.items || [])].some(x => String(x).toLowerCase().includes(q.toLowerCase())))
  if (q && !uc.length) return null
  return (
    <Card className="col-span-12">
      <CardHeader title="기본값과 다른 설정" right={<span className="text-[12px] text-muted-foreground">{uc.length ? uc.reduce((a, g) => a + g.n, 0) + '건' : '기본값 그대로'}</span>} />
      <CardBody>
        {!uc.length ? <div className="hint">기본값 그대로</div> : <div className="overflow-x-auto"><table className="mtab entest">
          <thead><tr><th>설정</th><th>저장소 문서</th><th>건</th><th>내용</th></tr></thead>
          <tbody>{uc.map((g, i) => <tr key={i}><td><b>{g.what}</b></td><td className="mono">{g.doc}</td><td className="tabular-nums">{g.n}</td>
            <td className="recent">{g.items.map((x, j) => <span key={j}>{x}</span>)}{g.n > g.items.length ? <span className="text-muted-foreground">… 외 {g.n - g.items.length}</span> : null}</td></tr>)}</tbody>
        </table></div>}
      </CardBody>
    </Card>
  )
}

function SettingsTab({ settingsProps, cleanProps, H }) {
  const [sub, setSub] = useState('plan')
  const [ruleQ, setRuleQ] = useState('')   // 기타 — 조건 검색(탭 줄 오른쪽 끝)
  return (
    <div className="space-y-1">
      <SubTabs className="mb-2.5 -mt-2" value={sub} onChange={setSub} compact
        items={[['plan', '계획 · 공정 조건'], ['actual', '생산 실적'], ['clean', '배치 정리'], ['rules', '기타 — 걸어 둔 조건']]}
        right={sub === 'rules' ? <input value={ruleQ} onChange={e => setRuleQ(e.target.value)} placeholder="조건 검색" aria-label="조건 검색"
          className="ml-auto w-[220px] rounded-lg border border-border bg-card px-2.5 py-1 text-[12.5px]" /> : null} />
      {sub === 'plan' ? <div className="space-y-4"><div className="card setinline w-fit max-w-full"><Settings inline {...settingsProps} /></div></div>
        : sub === 'actual' ? <div className="space-y-4">
            <DailyActual H={H} year={settingsProps && settingsProps.year}
              showToast={cleanProps && cleanProps.showToast} onSaved={cleanProps && cleanProps.onChanged} />
            {/* 배치별 표는 실데이터에서만 — 예시(더미) 모드의 수율·실적은 배치 리포트와
                한 덩어리로 맞물려 있어서 여기서 바꾸면 탭마다 다른 수를 말한다. */}
            {!H.dummy_src && <BatchProd H={H} year={settingsProps && settingsProps.year}
              showToast={cleanProps && cleanProps.showToast} onSaved={cleanProps && cleanProps.onChanged} />}
          </div>
          : sub === 'clean' ? <CleanTab {...cleanProps} />
            : <RulesTab H={H} q={ruleQ} showToast={cleanProps && cleanProps.showToast} onChanged={cleanProps && cleanProps.onChanged} onGo={setSub} />}
    </div>
  )
}

/* 설정 > 생산 실적 — 현장이 쓰는 연간 표를 그대로 둔다: 한 해에 열두 달, 달마다 생산·출하 두 줄,
 *   가로가 날짜(1~31). 엑셀로 관리하던 그 모양이라야 옮겨 적을 때 눈이 헤매지 않는다.
 * · **생산 칸은 충진 실적에서 자동으로 채운다**(그날 충진이 끝난 배치들의 산출량 합). 흐린 숫자가
 *   자동값이고, 고치면 진해진다. 비우면 자동값으로 돌아간다 — 0 을 적는 것과는 다른 뜻이다.
 *   사내 MES 에는 충진 구간 표가 없어 자동값이 안 들어온다. 그때는 전부 손으로 적는 자리가 된다.
 * · **출하 칸은 원천이 없어 전부 사람이 적는다.** 그 달 합계가 판매실적이 되어 제품 재고로 간다.
 * · 입력칸은 값을 화면 상태로 들고 있지 않는다(칸을 벗어날 때만 반영) — 칸이 칠백 개가 넘어
 *   글자 하나마다 전체를 다시 그리면 타자가 밀린다. */
function DailyActual({ H, year, showToast, onSaved }) {
  const pd = H.prod_daily || {}
  const auto = pd.auto || {}
  const autoS = pd.auto_s || {}            // 출하 칸 자동값 — 출하 탭에 올린 캔의 그날 출하 kg 합
  const [edit, setEdit] = useState(() => ({ ...(pd.edit || {}) }))
  const [carry, setCarry] = useState(() => { const c = (pd.carry || {})[year]; return c == null ? '' : String(c) })
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [rev, setRev] = useState(0)          // 표를 다시 마운트시키는 열쇠(해를 바꾸거나 저장한 뒤)
  const seen = useRef('')                    // 마지막으로 받아들인 서버 값 — 같은 값에 다시 그리지 않으려고
  // **자동 갱신이 입력 중인 칸을 되돌리지 않게.** 실적은 10분마다 저절로 새로 들어오고 화면은
  //   그때 따라 받는데, 받을 때마다 표를 다시 마운트하면 **타자 치던 칸이 통째로 되돌아간다**
  //   (입력칸이 화면 상태를 안 들고 있어서 다시 그리면 처음 값으로 돌아간다).
  //   그래서 둘을 건다 — ① 사람이 고치는 중(dirty)이면 아예 안 받는다(사람이 이긴다)
  //                    ② 내용이 그대로면 다시 그릴 이유가 없다.
  //   저장을 마치면 dirty 가 풀리고, 그때 들어온 새 값이 반영된다.
  useEffect(() => {
    const p2 = H.prod_daily || {}
    const sig = JSON.stringify([year, p2.edit || {}, (p2.carry || {})[year] ?? null])
    if (dirty || sig === seen.current) return
    seen.current = sig
    setEdit({ ...(p2.edit || {}) })
    const c = (p2.carry || {})[year]
    setCarry(c == null ? '' : String(c)); setRev(r => r + 1)
  }, [H.prod_daily, year, dirty])
  const yr = +year || new Date().getFullYear()
  const K = (m, dd) => `${yr}-${String(m).padStart(2, '0')}-${String(dd).padStart(2, '0')}`
  const dim = m => new Date(yr, m, 0).getDate()      // 그 달의 마지막 날(윤년까지 맞는다)
  const n0 = v => { const n = +v; return isNaN(n) ? 0 : n }
  const fixed = k => { const e = edit[k]; return !!(e && e.p != null && String(e.p) !== '') }
  const pOf = k => (fixed(k) ? n0(edit[k].p) : (auto[k] != null ? n0(auto[k]) : null))
  const fixedS = k => { const e = edit[k]; return !!(e && e.s != null && String(e.s) !== '') }
  const sOf = k => (fixedS(k) ? n0(edit[k].s) : (autoS[k] != null ? n0(autoS[k]) : null))
  const put = (k, f, raw) => {
    setEdit(p => { const nx = { ...p }, cell = { ...(nx[k] || {}) }
      if (raw === '' || raw == null) delete cell[f]; else cell[f] = raw
      if (Object.keys(cell).length) nx[k] = cell; else delete nx[k]
      return nx })
    setDirty(true)
  }
  const mSum = (m, get) => { let a = 0; for (let i = 1; i <= dim(m); i++) { const v = get(K(m, i)); if (v != null) a += v } return a }
  const MM = [1,2,3,4,5,6,7,8,9,10,11,12]
  const prodY = MM.reduce((a, m) => a + mSum(m, pOf), 0)
  const shipY = MM.reduce((a, m) => a + mSum(m, sOf), 0)
  const kg = v => v ? Math.round(v).toLocaleString() : ''
  const save = () => {
    setBusy(true)
    saveProdDaily(edit, { ...(pd.carry || {}), [yr]: carry === '' ? 0 : n0(carry) })
      .then(() => (onSaved ? onSaved() : null))
      .then(() => { setBusy(false); setDirty(false)
        showToast && showToast('생산 실적 저장', 'ok', '출하 합계가 그 달 판매실적이 되어 제품 재고로 갑니다') })
      .catch(e => { setBusy(false); showToast && showToast('저장 실패', 'error', String(e.message || e)) })
  }
  const cell = {}   // 입력칸 모양은 전부 CSS(.dtab input) — 칸마다 테두리를 두르면 상자 744개가 늘어서 보인다. 색·굵기는 class 로
  return (
    <div className="card">
      <CardHeader title={`${yr}년 생산 실적`}
        right={<div className="flex items-center gap-2">
          <label className="flex items-center gap-1 text-[12px] text-muted-foreground">전년 이월 재고
            <input style={{ ...cell, width: 74 }} defaultValue={carry} key={`c${yr}-${rev}`}
              onBlur={e => { setCarry(e.target.value); setDirty(true) }} /> kg</label>
          <Button size="sm" variant={dirty ? 'default' : 'outline'} disabled={!dirty || busy} onClick={save}>저장</Button>
        </div>} />
      <CardBody>
        <div style={{ overflowX: 'auto' }}>
          <table key={`${yr}-${rev}`} className="dtab">
            <thead>
              <tr>
                <th style={{ position: 'sticky', left: 0, background: 'var(--card)', padding: '3px 6px', textAlign: 'left' }}>월</th>
                <th style={{ padding: '3px 4px' }}>구분</th>
                {Array.from({ length: 31 }, (_, i) => <th key={i} style={{ padding: '3px 2px', fontWeight: 500, color: 'var(--muted-foreground)' }}>{i + 1}</th>)}
                <th style={{ padding: '3px 8px' }}>합계</th>
              </tr>
            </thead>
            <tbody>
              {MM.map(m => [
                <tr key={`p${m}`}>
                  <td rowSpan={2} style={{ position: 'sticky', left: 0, background: 'var(--card)', padding: '2px 6px',
                                           fontWeight: 700, borderTop: '1px solid var(--line)' }}>{m}월</td>
                  <td style={{ padding: '2px 4px', color: 'var(--muted-foreground)', borderTop: '1px solid var(--line)' }}>생산</td>
                  {Array.from({ length: 31 }, (_, i) => { const dd = i + 1, k = K(m, dd)
                    return <td key={dd} className="d" style={{ borderTop: '1px solid var(--line)' }}>
                      {dd <= dim(m) && <input className={fixed(k) ? 'fix' : (auto[k] != null ? 'auto' : '')}
                        defaultValue={fixed(k) ? edit[k].p : (auto[k] != null ? auto[k] : '')}
                        title={auto[k] != null ? `충진 실적 ${auto[k]}kg · 고치면 그 값이 이깁니다(비우면 되돌아감)` : '충진 기록이 없는 날 — 직접 적습니다'}
                        onBlur={e => { const v = e.target.value.trim()
                          put(k, 'p', v === '' || (auto[k] != null && +v === +auto[k]) ? '' : v) }} />}
                    </td> })}
                  <td style={{ padding: '2px 8px', textAlign: 'right', fontWeight: 700, borderTop: '1px solid var(--line)' }}>{kg(mSum(m, pOf))}</td>
                </tr>,
                <tr key={`s${m}`}>
                  <td style={{ padding: '2px 4px', color: 'var(--muted-foreground)' }}>출하</td>
                  {Array.from({ length: 31 }, (_, i) => { const dd = i + 1, k = K(m, dd)
                    return <td key={dd} className="d">
                      {dd <= dim(m) && <input className={fixedS(k) ? 'fix' : (autoS[k] != null ? 'auto' : '')} defaultValue={fixedS(k) ? edit[k].s : (autoS[k] != null ? autoS[k] : '')}
                        title={autoS[k] != null ? `캔 출하 ${autoS[k]}kg(출하 탭) · 고치면 그 값이 이깁니다(비우면 되돌아감)` : undefined}
                        onBlur={e => { const v = e.target.value.trim()
                          put(k, 's', v === '' || (autoS[k] != null && +v === +autoS[k]) ? '' : v) }} />}
                    </td> })}
                  <td style={{ padding: '2px 8px', textAlign: 'right', fontWeight: 700 }}>{kg(mSum(m, sOf))}</td>
                </tr>])}
            </tbody>
            <tfoot>
              <tr style={{ borderTop: '2px solid var(--line)' }}>
                <td colSpan={2} style={{ padding: '2px 6px', fontWeight: 700 }}>생산 계</td>
                <td colSpan={31} />
                <td style={{ padding: '2px 8px', textAlign: 'right', fontWeight: 700 }}>{kg(prodY)}</td>
              </tr>
              <tr>
                <td colSpan={2} style={{ padding: '2px 6px', fontWeight: 700 }}>출하 계</td>
                <td colSpan={31} />
                <td style={{ padding: '2px 8px', textAlign: 'right', fontWeight: 700 }}>{kg(shipY)}</td>
              </tr>
              <tr>
                <td colSpan={2} style={{ padding: '2px 6px', fontWeight: 700, color: 'var(--bad)' }}>재고</td>
                <td colSpan={31} style={{ padding: '2px 6px', color: 'var(--muted-foreground)' }}>전년 이월 {kg(n0(carry))} + 생산 {kg(prodY)} − 출하 {kg(shipY)}</td>
                <td style={{ padding: '2px 8px', textAlign: 'right', fontWeight: 700, color: 'var(--bad)' }}>{kg(n0(carry) + prodY - shipY)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </CardBody>
    </div>
  )
}

/* 설정 > 생산 실적 — 배치별 제품 생산량. **수율이 여기서 나온다.**
 * 한 줄 안에 분자(생산량)와 분모(그 배치에 넣은 HfCl4)가 같이 있어서 짝이 어긋날 자리가 없다.
 *   일자별 표의 생산량으로 수율을 내면 분자는 출하까지 갈 수 있는 달, 분모는 투입한 달이 되어
 *   서로 다른 배치를 말한다.
 * **생산량을 적은 배치만** 수율에 들어간다 — 적기 전에는 넣은 HfCl4 도 세지 않는다.
 * HfCl4 는 창고 탭의 원재료 투입 기록에서 그대로 온다(여기서 고치지 않는다 — 단일 출처). */
function BatchProd({ H, year, showToast, onSaved }) {
  const pd = H.prod_daily || {}
  const all = pd.batches || []
  const mol = pd.mol || {}
  const yr = +year || new Date().getFullYear()
  // 저장은 통째로 하므로 **다른 해 배치까지** 들고 있어야 한다 — 올해만 담으면 저장할 때 작년이 지워진다.
  const seedOf = rs => Object.fromEntries(rs.filter(r => r.prod != null).map(r => [r.batch, String(r.prod)]))
  const [edit, setEdit] = useState(() => seedOf(all))
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [rev, setRev] = useState(0)
  const seen = useRef('')
  // 적는 중에는 자동 갱신이 이 표를 안 건드린다(일자별 표와 같은 규칙)
  useEffect(() => {
    const sig = JSON.stringify((H.prod_daily || {}).batches || [])
    if (dirty || sig === seen.current) return
    seen.current = sig
    setEdit(seedOf((H.prod_daily || {}).batches || [])); setRev(r => r + 1)
  }, [H.prod_daily, dirty])

  const num = v => { if (v == null || String(v).trim() === '') return null; const n = +v; return isNaN(n) ? null : n }
  const kg = v => (v || v === 0 ? Math.round(v).toLocaleString() : '')
  const rows = all.filter(r => String(r.day || '').slice(0, 4) === String(yr))
  const months = [], byM = {}
  rows.forEach(r => { if (!byM[r.month]) { byM[r.month] = []; months.push(r.month) } byM[r.month].push(r) })
  // 그 달의 소계 — **생산량을 적은 배치만** 센다. 적힌 배치 중 투입 기록이 없는 것이 있으면 안 낸다.
  // 재처리·블렌딩 배치(합성 없음)는 생산량만 적는 줄 — 투입 기록이 없어도 miss 가 아니다(수율의 분자에만 들어간다)
  const sumOf = rs => { const ent = rs.filter(r => num(edit[r.batch]) != null)
    return { n: ent.length, miss: ent.filter(r => !r.hf && !r.rework).map(r => r.batch),
             hf: ent.reduce((a, r) => a + (r.hf || 0), 0),
             th: ent.reduce((a, r) => a + (r.theory || 0), 0),
             pr: ent.reduce((a, r) => a + num(edit[r.batch]), 0) } }
  const pct = t => (t.miss.length || !(t.th > 0) || !(t.pr > 0)) ? null : Math.round(1000 * t.pr / t.th) / 10
  const yrT = sumOf(rows)
  const put = (b, v) => { setEdit(p => { const nx = { ...p }; if (v === '') delete nx[b]; else nx[b] = v; return nx }); setDirty(true) }
  const save = () => { setBusy(true)
    saveBatchProd(edit).then(() => (onSaved ? onSaved() : null))
      .then(() => { setBusy(false); setDirty(false)
        showToast && showToast('배치별 생산량 저장', 'ok', '적은 배치만 수율에 들어갑니다') })
      .catch(e => { setBusy(false); showToast && showToast('저장 실패', 'error', String(e.message || e)) }) }
  const cell = { width: 84 }   // 입력칸 모양은 .mtab input — 계획 표와 같은 글꼴·테두리
  const td = { padding: '3px 8px', textAlign: 'right' }
  const sub = { ...td, fontWeight: 700, background: 'var(--sunk, var(--muted))' }
  return (
    <div className="card">
      <CardHeader title={`${yr}년 배치별 생산량`}
        right={<Button size="sm" variant={dirty ? 'default' : 'outline'} disabled={!dirty || busy} onClick={save}>저장</Button>} />
      <CardBody>
        {!rows.length ? <p className="hint">{yr}년 배치 없음</p> : (
        <div style={{ overflowX: 'auto' }}>
          <table key={`${yr}-${rev}`} className="mtab bprod">
            <thead>
              <tr>
                <th style={{ padding: '3px 8px', textAlign: 'left' }}>배치</th>
                <th style={{ padding: '3px 8px', textAlign: 'left' }}>시작</th>
                <th style={td}>HfCl4 투입</th>
                <th style={td}>이론 생산량</th>
                <th style={td}>생산량</th>
                <th style={td}>수율</th>
              </tr>
            </thead>
            <tbody>
              {months.map(mk => {
                const t = sumOf(byM[mk]), p2 = pct(t)
                return [
                  ...byM[mk].map(r => { const v = num(edit[r.batch])
                    const y = (v != null && r.theory > 0) ? Math.round(1000 * v / r.theory) / 10 : null
                    return (
                      <tr key={r.batch}>
                        <td style={{ padding: '3px 8px', fontWeight: 600 }}>{r.batch}
                          {r.rework && <span className="chip-tag ml-1" title="합성 기록이 없는 배치(재처리·블렌딩) — 새로 넣은 HfCl4 가 없어 생산량만 적습니다. 수율의 분자(그 달 생산량)에 들어갑니다">재처리</span>}</td>
                        <td style={{ padding: '3px 8px', color: 'var(--muted-foreground)' }}>{r.day}</td>
                        <td style={{ ...td, color: (r.hf || r.rework) ? 'inherit' : 'var(--bad)' }}
                          title={r.rework ? '재처리 배치 — 새 HfCl4 투입 없음' : r.hf ? '창고 탭 > 원재료 투입에 적힌 값' : '창고 탭 > 원재료 투입에 이 배치의 HfCl4 가 없습니다'}>
                          {r.hf ? `${kg(r.hf)} kg` : r.rework ? '—' : '기록 없음'}</td>
                        <td style={{ ...td, color: 'var(--muted-foreground)' }}
                          title={r.hf ? `${kg(r.hf)} ÷ ${mol.hfcl4} × ${mol.cphf}` : ''}>{r.theory ? `${kg(r.theory)} kg` : '—'}</td>
                        <td style={{ padding: '2px 8px', textAlign: 'right' }}>
                          {r.drained
                            ? <span className="chip-tag" title={`${r.drained} 에서 드레인 — 제품이 안 나옵니다. 설정 > 배치 정리에서 풀 수 있습니다`}>드레인 · {r.drained}</span>
                            : r.merged
                              ? <span className="chip-tag" title={`이 배치의 물질은 ${r.merged} 로 이름을 바꿔 이어졌습니다 — 제품은 그 이름으로 나옵니다(여기 적지 않습니다)`}>→ {r.merged} 로 이어짐</span>
                              : <input style={cell} defaultValue={edit[r.batch] ?? ''}
                                title="아직 안 나온 배치는 비워 둡니다 — 비워 두면 넣은 HfCl4 도 수율에서 빠집니다"
                                onBlur={e => put(r.batch, e.target.value.trim())} />}</td>
                        <td style={{ ...td, fontWeight: 700, color: y == null ? 'var(--muted-foreground)' : 'var(--info)' }}>
                          {y == null ? '—' : `${y}%`}</td>
                      </tr>) }),
                  <tr key={`s${mk}`}>
                    <td colSpan={2} style={{ ...sub, textAlign: 'left' }}>{+mk.slice(5)}월 · 적은 배치 {t.n}/{byM[mk].length}</td>
                    <td style={sub}>{t.n ? `${kg(t.hf)} kg` : ''}</td>
                    <td style={sub}>{t.n ? `${kg(t.th)} kg` : ''}</td>
                    <td style={sub}>{t.n ? `${kg(t.pr)} kg` : ''}</td>
                    <td style={{ ...sub, color: p2 == null ? 'var(--muted-foreground)' : 'var(--info)' }}
                      title={t.miss.length ? `투입 기록이 없는 배치가 있어 내지 않습니다 — ${t.miss.join(' · ')}` : ''}>
                      {p2 == null ? '—' : `${p2}%`}</td>
                  </tr>]
              })}
            </tbody>
            <tfoot>
              <tr style={{ borderTop: '2px solid var(--line)' }}>
                <td colSpan={2} style={{ padding: '4px 8px', fontWeight: 700 }}>{yr}년 계 · 적은 배치 {yrT.n}/{rows.length}</td>
                <td style={{ ...td, fontWeight: 700 }}>{yrT.n ? `${kg(yrT.hf)} kg` : ''}</td>
                <td style={{ ...td, fontWeight: 700 }}>{yrT.n ? `${kg(yrT.th)} kg` : ''}</td>
                <td style={{ ...td, fontWeight: 700 }}>{yrT.n ? `${kg(yrT.pr)} kg` : ''}</td>
                <td style={{ ...td, fontWeight: 700, color: pct(yrT) == null ? 'var(--muted-foreground)' : 'var(--info)' }}>
                  {pct(yrT) == null ? '—' : `${pct(yrT)}%`}</td>
              </tr>
            </tfoot>
          </table>
        </div>)}
      </CardBody>
    </div>
  )
}

/* 저장소에 든 표를 화면에서 고친다 — 현장 이름표·태그 표.
 * **파일로 두지 않는다.** 설정은 저장소(SQLite) 하나에 모으는 것이 이 앱의 규칙이고, 그래야
 *   사내망에서도 화면으로 고칠 수 있다(거기서는 파일을 찾아 열 길이 마땅찮다).
 * 줄 단위로 고치는 표라 칸을 그대로 입력칸으로 둔다 — 저장은 통째로 한 번. */
function StoreTable({ title, cols, rows, onSave, busy, split = 1, extra = [] }) {   // split = 몇 단으로 나눠 나란히 그릴지(짧은 줄이 많은 표 — 여백이 많았다) · extra = 읽기 전용 칸 [[이름, 폭, 줄 → 내용]](저장하지 않는다)
  const [v, setV] = useState(rows)
  const [dirty, setDirty] = useState(false)
  useEffect(() => { setV(rows); setDirty(false) }, [rows])
  const set = (i, k, val) => { setV(p => p.map((r, j) => j === i ? { ...r, [k]: val } : r)); setDirty(true) }
  // 한 화면 쪽 — 줄 번호를 쪽으로 나누고, 그 쪽을 split 단으로 나란히(고친 값은 v 에 그대로 남아 쪽을 넘겨도 사라지지 않는다)
  const idx = useMemo(() => v.map((_, i) => i), [v.length])   // eslint-disable-line react-hooks/exhaustive-deps
  const pg = usePaged(idx, { name: 'store:' + title, cols: split })
  const per = Math.max(1, Math.ceil(pg.rows.length / split))
  const parts = Array.from({ length: split }, (_, k) => pg.rows.slice(k * per, (k + 1) * per)).filter(a => a.length)
  const tbl = (ids, k) => (
    <table key={k} className="t mtab rules w-full">
      <thead><tr>{cols.map(c => <th key={c[0]} style={{ width: c[2] }}>{c[1]}</th>)}{extra.map(x => <th key={x[0]} style={{ width: x[1] }}>{x[0]}</th>)}</tr></thead>
      <tbody>
        {ids.map(i => (
          <tr key={i}>
            {cols.map(c => (
              <td key={c[0]}>
                {c[3] === false ? <span className="text-[12px] text-muted-foreground">{v[i][c[0]]}</span>
                  : <input className="inp w-full" value={v[i][c[0]] ?? ''}
                      onChange={e => set(i, c[0], e.target.value)} />}
              </td>))}
            {extra.map(x => <td key={x[0]} className="text-[12px] tabular-nums whitespace-nowrap">{x[2](v[i])}</td>)}
          </tr>))}
      </tbody>
    </table>)
  return (
    <div className="col-span-12 card">
      <CardHeader title={title} right={
        <Button size="sm" variant={dirty ? 'default' : 'outline'} disabled={!dirty || busy}
          onClick={() => onSave(v).then(() => setDirty(false))}>저장</Button>} />
      <CardBody>
        <div ref={pg.ref}>{parts.length > 1 ? <div className="rules2">{parts.map((ids, k) => tbl(ids, k))}</div>
          : <div style={{ overflowX: 'auto' }}>{tbl(parts[0] || [], 0)}</div>}</div>
        {pg.bar}
      </CardBody>
    </div>
  )
}

/* 걸어 둔 조건을 한자리에 — 설정 > 기타.
 * 조건이 코드·CSV·저장소·연동 문서에 흩어져 있어, 몇 달 뒤 "그때 뭘 기준으로 걸렀더라"를
 *   물으면 아무도 못 답한다. **값은 지금 값을 서버가 읽어 넣는다** — 따로 적어 두면 반드시 낡는다.
 * 읽기 전용이다: 고치는 자리는 각자 제 화면에 있고(배치 정리·공정 조건), 여기서 또 고치게 하면
 *   어느 쪽이 진짜인지 헷갈린다. */
function RulesTab({ H, q = '', showToast, onChanged, onGo }) {   // q = 조건 검색(설정 탭 줄 오른쪽 끝에서 친다)
  const gs = (H && H.rules) || []
  // 저장소 표 — 읽기 전용인 '걸어 둔 조건' 아래에 **고치는 자리**를 따로 둔다
  const [cfg, setCfg2] = useState(null)
  const [busy, setBusy] = useState(false)
  const [sec, setSec] = useState(null)     // 왼쪽 목록에서 고른 묶음(처음 = 맨 위)
  useEffect(() => { getSettings().then(setCfg2).catch(() => setCfg2({ site_names: [], trend_tags: [] })) }, [])
  const save = (name, rows) => {
    setBusy(true)
    return saveSettings(name, rows)
      .then(() => { showToast && showToast('저장했습니다', 'ok', '다음 실적 가져오기부터 적용됩니다') })
      .catch(() => showToast && showToast('저장 실패', 'error'))
      .finally(() => setBusy(false))
  }
  const hit = row => !q || row.some(c => String(c).toLowerCase().includes(q.toLowerCase()))
  // 태그마다 사내 DB 에서 찾았는지 · 지금 값(수집기가 적어 둔 것 — 실적을 MES 에서 받을 때만). 곡선·공정 현황 값이 빈 까닭이 이름인지 계기인지 가른다
  const ts = (cfg && cfg.tag_state && cfg.tag_state.tags) || null
  const tagCols = !ts ? [] : [
    ['사내 DB', 74, r => {
      const s = ts[String(r.tag || '').trim()]
      return !s ? <span className="text-muted-foreground" title="아직 찾아보지 않았거나 표가 느려 못 물은 태그">확인 전</span>
        : s.st === 'none' ? <b className="text-[var(--bad)]" title={`최근 20일 안에 값 없음${s.at ? ' · ' + s.at + ' 확인' : ''}`}>없음</b>
        : <span className="text-[var(--good)]" title={s.tab || ''}>있음</span>
    }],
    ['지금 값', 104, r => {   // 지금 값은 최근 몇 시간 안의 표본이라 시각만(날짜는 마우스 상자)
      const s = ts[String(r.tag || '').trim()]
      return s && s.v != null ? <span title={s.vat || ''}>{Math.round(s.v * 10) / 10}{r.unit ? ' ' + r.unit : ''}<span className="ml-1 text-muted-foreground">{String(s.vat || '').slice(11)}</span></span>
        : <span className="text-muted-foreground">—</span>
    }],
  ]
  if (!gs.length) return <div className="card"><CardBody><div className="hint">조건 목록 없음</div></CardBody></div>
  // 한 화면에 한 장 — 왼쪽 목록에서 고른 묶음만 오른쪽에 그린다(현장: "한 화면에 못 담는 것은 페이지로 한 화면에서 끊기게").
  //   전에는 16장이 세로로 7,000px 넘게 이어졌다. 조건 검색을 치면 그 글자가 든 묶음만 목록에 남는다(저장소 표는 늘 남는다).
  const secs = []
  const ucHit = !q || ((H && H.user_changes) || []).some(g => [g.what, g.doc, ...(g.items || [])].some(x => String(x).toLowerCase().includes(q.toLowerCase())))
  if (ucHit) secs.push({ key: 'user', title: '기본값과 다른 설정', node: <UserChangesCard H={H} q={q} /> })
  gs.forEach(g => {
    // 구간별 관리범위와 전환 조건 — 이 자리에서 바로 고친다(같은 값을 읽기 전용으로 또 보여 주지 않는다)
    if (g.edit === 'step_spec') { if (!q || hit([g.title]) || g.rows.some(hit)) secs.push({ key: g.title, title: g.title, node: <StepSpecCard H={H} showToast={showToast} onSaved={onChanged} /> }); return }
    if (g.edit === 'graph_limits') { if (!q || hit([g.title]) || g.rows.some(hit)) secs.push({ key: g.title, title: g.title, node: <LimitsCard H={H} tags={cfg && cfg.trend_tags} showToast={showToast} onSaved={onChanged} /> }); return }
    const rows = g.rows.filter(hit)
    if (!rows.length) return
    const noMean = rows.every(r => !r[2])   // 의미 칸이 다 비면 그 칸을 안 그린다
    const tbl = (rs, k) => (
      <table key={k} className="t mtab rules w-full">
        <thead><tr><th style={{ width: g.two ? (noMean ? '60%' : '34%') : 230 }}>항목</th><th style={{ width: g.two ? (noMean ? '40%' : '26%') : 230 }}>값 · 기준</th>{!noMean && <th>의미</th>}</tr></thead>
        <tbody>
          {rs.map((r, i) => (
            <tr key={i}>
              <td className="font-semibold"><RuleText t={r[0]} /></td>
              <td className="tabular-nums"><RuleText t={r[1]} /></td>
              {!noMean && <td className="text-[12px] text-muted-foreground"><RuleText t={r[2]} /></td>}
            </tr>))}
        </tbody>
      </table>)
    const half = Math.ceil(rows.length / 2)
    secs.push({ key: g.title, title: g.title, node: (
      <div key={g.title} className="col-span-12 card">
        <CardHeader title={g.title}
          right={g.edit === 'cfg' && onGo ? <button type="button" className="btn sm" onClick={() => onGo('plan')}>계획·공정 조건에서 고치기</button> : null} />
        <CardBody>
          {g.two && rows.length > 3 ? <div className="rules2">{tbl(rows.slice(0, half), 'a')}{tbl(rows.slice(half), 'b')}</div>
            : <div style={{ overflowX: 'auto' }}>{tbl(rows, 'a')}</div>}
        </CardBody>
      </div>) })
  })
  if (cfg) secs.push({ key: 'store:site', title: '원재료 현장 이름', node: <StoreTable title="원재료 현장 이름" busy={busy} split={2}
        cols={[['0', '코드 이름', 140, false], ['1', '현장 이름', 200]]}
        rows={(cfg.site_names || []).map(r => ({ 0: r[0], 1: r[1] }))}
        onSave={v => save('site_names', v.map(r => [r[0], r[1]]))} /> })
  /* 계열 한 줄에 태그 하나다 — 칸 이름을 그 모양 그대로 둔다. 공정·호기·계기·단위는 코드가
          정하는 값이라 읽기 전용이고, 사내에서 다를 수 있는 **태그 이름만** 고치게 한다. */
  if (cfg && (cfg.trend_tags || []).length > 0) secs.push({ key: 'store:tags', title: '설비 태그 이름', node: <StoreTable title="설비 태그 이름" busy={busy} split={2}
        cols={[['step', '공정', 90, false], ['line', '호기', 50, false], ['name', '계기', tagCols.length ? 128 : 160, false],
               ['tag', '태그', 160], ['unit', '단위', tagCols.length ? 60 : 70, false], ['axis', '축', tagCols.length ? 64 : 80, false]]}
        rows={cfg.trend_tags} extra={tagCols}
        onSave={v => save('trend_tags', v)} /> })
  if (cfg && (cfg.trend_batch || []).length > 0) secs.push({ key: 'store:batch', title: '배치번호 태그', node: <StoreTable title="배치번호 태그" busy={busy} split={2}
        cols={[['step', '공정', 110, false], ['line', '호기', 60, false], ['tag', '태그', 240]]}
        rows={cfg.trend_batch} extra={tagCols.slice(0, 1)}
        onSave={v => save('trend_batch', v)} /> })
  /* 배치 기록 태그(초류 리턴·추가 CAN·Flushing·CpH 투입·충진) — 태그와 그 태그가 쌓이는 표 이름만 고친다(공정·호기·구분은 코드가 정한다).
          값이 들어오는지는 공정 데이터 › 태그 탭이 본다 */
  if (cfg && (cfg.entry_tags || []).length > 0) secs.push({ key: 'store:entry', title: '배치 기록 태그', node: <StoreTable title="배치 기록 태그" busy={busy}
        cols={[['step', '공정', 80, false], ['line', '호기', 44, false], ['tag', '태그', 300], ['table', '표', 170]]}
        rows={cfg.entry_tags}
        extra={[['구분', 70, r => (cfg.entry_kinds || {})[r.kind] || r.kind], ['항목', 40, r => r.field === 'batch' ? '배치' : '무게'], ...tagCols.slice(0, 1)]}
        onSave={v => save('entry_tags', v)} /> })
  const cur = secs.find(s => s.key === sec) || secs[0]
  return (
    <div className="secnav-wrap">
      <nav className="secnav" aria-label="걸어 둔 조건">
        {secs.map(s => <button key={s.key} type="button" className={s === cur ? 'on' : undefined} aria-current={s === cur ? 'true' : undefined} onClick={() => setSec(s.key)}>{s.title}</button>)}
      </nav>
      {/* 고르지 않은 묶음은 지우지 않고 숨긴다 — 표에 고쳐 둔(저장 전) 값이 묶음을 오가도 남는다 */}
      <div className="secnav-pane min-w-0">{cur ? secs.map(s => <div key={s.key} hidden={s !== cur}>{s.node}</div>) : <div className="card"><CardBody><div className="hint">검색 결과 없음</div></CardBody></div>}</div>
    </div>
  )
}

/* 번호를 잃은 기록에 **마지막으로 적힌 번호**를 추천으로 보여 준다.
 * 수집 서비스는 배치번호를 그 구간의 최빈값으로 정하는데(연동 안내서 4.2), 작업자가 늦게 적으면
 *   그 구간 대부분이 빈 값이라 'nan' 이 최빈값이 되어 번호를 통째로 잃는다. 그 시간에 실제로
 *   돌던 배치의 번호는 **나중에 적힌 값**일 가능성이 높다 — 다만 단정하지 않고 사람이 확인하게 둔다. */
function suggestNo(H, batch) {
  const v = (H && H.batch_vote) || []
  const hit = v.filter(x => x.batch === batch && x.last)
  if (!hit.length) return null
  // **서버가 완성된 이름을 준다.** 연도는 그 구간이 시작한 해여야 하는데, 화면이 달력 연도를
  //   붙이면 달력이 두 해에 걸칠 때 한 해 밀린다(26#31 이 25#31 로 추천됐다).
  return hit[0].suggest || null
}

function CleanTab({ openBatch, showToast, onChanged, H }) {
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [q, setQ] = useState('')
  const [onlyOut, setOnlyOut] = useState(false)
  const [edit, setEdit] = useState(null)      // 지금 번호를 고치고 있는 행
  const [draft, setDraft] = useState('')
  const [open, setOpen] = useState(null)      // 공정 목록을 펼친 배치
  const [drainH, setDrainH] = useState(100)  // 자동 드레인 기준시간 — 서버가 정한다
  const [longH, setLongH] = useState(1000)  // 자동 제외되는 막대 길이 — 서버가 정한다
  const [keptB, setKeptB] = useState([])    // 사람이 되살린 배치
  const [keptS, setKeptS] = useState([])    //          되살린 공정
  const [longD, setLongD] = useState(null)  // 입력 중인 기준(저장 전)
  const [drainD, setDrainD] = useState(null)
  const [autoOn, setAutoOn] = useState({ drain: true, drop: true })   // 자동 규칙을 쓰는지 — 서버가 정한다
  // 판단 필요 — 겹치는 두 기록·같은 번호가 두 번 선 자리(서버 `_doubt_pairs`). 기록만으로는 어느 쪽이 진짜인지 안 정해지는 자리라 사람이 고른다
  //   (현장 2026-10-28: "애매한 것들은 설정에 탭을 만들어 내가 선택하게"). 한쪽만 고르면 다른 쪽 막대가 빠진다('이 공정만 빼기'와 같은 자리).
  const [view, setView] = useState('list')              // 'doubt' 판단 필요 · 'list' 배치 목록 — 처음 받았을 때 고를 것이 있으면 판단 필요부터
  const [doubts, setDoubts] = useState({ pending: 0, rows: [] })
  const firstRef = useRef(true)

  const take = r => {
    setRows(r.rows || [])
    if (r.drain_h) setDrainH(r.drain_h)
    if (r.long_h) setLongH(r.long_h)
    if (r.auto_drain != null) setAutoOn({ drain: !!r.auto_drain, drop: !!r.auto_drop })
    setKeptB(r.kept_batches || []); setKeptS(r.kept_steps || [])
    if (r.doubts) {
      setDoubts(r.doubts)
      if (firstRef.current && r.doubts.pending > 0) setView('doubt')
    }
    firstRef.current = false
  }
  // 판단 필요 — 한 쌍의 결정(a·b 그쪽만 · both 둘 다 진짜 · reset 풀기). 서버가 빼기 목록을 고치고 자료를 다시 만든다
  const pick = (key, p) => {
    setBusy(true)
    return pickDoubt(key, p).then(r => { take(r); return onChanged && onChanged() })
      .then(() => { setBusy(false); showToast && showToast(p === 'both' ? '둘 다 진짜로 봄' : p === 'reset' ? '결정 풀림' : (p === 'a' ? '①만 둠 · ② 뺌' : '②만 둠 · ① 뺌'), 'ok', '간트·KPI·리포트·분석에 모두 적용됨') })
      .catch(() => { setBusy(false); showToast && showToast('반영 실패', 'error') })
  }
  const load = () => getBatchList().then(r => { take(r); setErr('') }).catch(e => setErr(String(e.message || e)))
  useEffect(() => { load() }, [])

  // 배치 통째로 뺀 것과 공정 하나만 뺀 것을 함께 보낸다 — **사람이 뺀 것(manual)만**. 자동 제외까지 보내면 첫 손 조작 때 자동이 사람이 뺀 것으로
  //   옮겨 가 '되살리기'가 안 먹었다. 서버는 목록에 선 막대의 결정만 바꾸고, 목록에 없는 막대의 지난 결정은 그대로 둔다
  const manualSteps = () => (rows || []).flatMap(r => (r.steps || []).filter(x => x.manual).map(x => x.key))
  const apply = (next, steps) => {
    setBusy(true)
    return setExcluded(next, steps !== undefined ? steps : manualSteps()).then(r => {
      take(r)
      return onChanged && onChanged()
    }).then(() => { setBusy(false); showToast && showToast('배치 정리 반영', 'ok', '간트·KPI·리포트·분석에 모두 적용됨') })
      .catch(() => { setBusy(false); showToast && showToast('반영 실패', 'error') })
  }
  const toggle = b => {
    const cur = (rows || []).filter(r => r.manual).map(r => r.batch)
    apply(cur.includes(b) ? cur.filter(x => x !== b) : cur.concat([b]))
  }
  // 공정 하나만 빼기 — 배치는 남고 그 막대만 사라진다(중간 한 공정만 기록이 이상한 경우)
  const toggleStep = k => {
    const cur = manualSteps()
    apply((rows || []).filter(r => r.manual).map(r => r.batch),
          cur.includes(k) ? cur.filter(x => x !== k) : cur.concat([k]))
  }
  // 드레인 표시 — 그 공정 뒤에 물질을 빼냈다고 손으로 찍는다. 대기가 아니게 되므로
  //   WIP 에서 빠지고 간트에서도 그 빨간 줄이 사라진다. 기준시간을 넘긴 것은 이미 자동이라
  //   여기 찍을 것이 없다(화면에서도 단추 대신 '자동'이라 적는다).
  const toggleDrain = k => {
    const cur = (rows || []).flatMap(r => (r.steps || []).filter(x => x.drained).map(x => x.dkey))
    const next = cur.includes(k) ? cur.filter(x => x !== k) : cur.concat([k])
    setBusy(true)
    return setDrained(next).then(r => {
      take(r)
      return onChanged && onChanged()
    }).then(() => { setBusy(false); showToast && showToast('드레인 표시 반영', 'ok', '총 대기(WIP)·간트에서 그 구간이 빠집니다') })
      .catch(() => { setBusy(false); showToast && showToast('반영 실패', 'error') })
  }
  // 기준을 바꾼다 — 바꾸면 서버가 다시 세고 화면 전체가 따라온다
  const applyRule = () => {
    setBusy(true)
    return setAutoRule(+(longD != null ? longD : longH), +(drainD != null ? drainD : drainH)).then(r => {
      take(r); setLongD(null); setDrainD(null)
      return onChanged && onChanged()
    }).then(() => { setBusy(false); showToast && showToast('자동 제외 기준 저장', 'ok', '간트·KPI·리포트에 바로 반영') })
      .catch(() => { setBusy(false); showToast && showToast('저장 실패', 'error') })
  }
  // 자동 규칙을 켜고 끈다 — 끄면 그 항목은 사람이 찍은 것만 본다(현장: '기준을 넘는 대기는 내가 직접 드레인으로 뺀다')
  const toggleAuto = (k, on) => {
    const nx = { ...autoOn, [k === 'auto_drain' ? 'drain' : 'drop']: on }
    setAutoOn(nx); setBusy(true)
    return setAutoRule(+longH, +drainH, { auto_drain: nx.drain, auto_drop: nx.drop }).then(r => { take(r); return onChanged && onChanged() })
      .then(() => { setBusy(false); showToast && showToast(on ? '자동 규칙 켬' : '자동 규칙 끔', 'ok', on ? '기준을 넘는 것을 다시 자동으로 봅니다' : '이제 사람이 찍은 것만 봅니다') })
      .catch(() => { setBusy(false); showToast && showToast('저장 실패', 'error') })
  }
  // 지금 상태로 굳히기 — 자동으로 처리한 것을 손으로 찍은 것으로 옮기고 자동을 끈다
  const freeze = () => {
    setBusy(true)
    return freezeAutoRule().then(r => { take(r); return onChanged && onChanged() })
      .then(() => { setBusy(false); showToast && showToast('지금 상태로 굳힘', 'ok', '자동으로 뺀 것·드레인이 손으로 찍은 것이 되었고, 자동 규칙은 껐습니다') })
      .catch(() => { setBusy(false); showToast && showToast('굳히기 실패', 'error') })
  }
  // 자동으로 빠진 것을 되살린다 — 규칙이 뭉툭해 필요한 것까지 뺐을 때 푸는 길.
  //   규칙 자체를 느슨하게 만들지 않는다: 느슨하게 하면 잘못된 기록이 다시 새어 들어온다.
  const toggleKeep = (kind, id) => {
    const cur = { batches: [...keptB], steps: [...keptS] }
    const k = kind === 'batch' ? 'batches' : 'steps'
    cur[k] = cur[k].includes(id) ? cur[k].filter(x => x !== id) : cur[k].concat([id])
    setBusy(true)
    return setKept(cur.batches, cur.steps).then(r => {
      take(r)
      return onChanged && onChanged()
    }).then(() => { setBusy(false); showToast && showToast('자동 제외 되살림', 'ok', '간트·KPI·리포트에 다시 들어갑니다') })
      .catch(() => { setBusy(false); showToast && showToast('되돌리기 실패', 'error') })
  }
  // 번호 고치기 — 설비에 남은 원본은 그대로 두고 읽을 때만 바꾼다. 빈칸으로 저장하면 원래대로.
  const rename = (from, to) => {
    setEdit(null)
    const to2 = (to || '').trim().toUpperCase()   // 번호는 대문자로 통일한다 — 'Re'·'RE' 가 다른 배치로 보이지 않게
    if (to2 === from) return
    setBusy(true)
    return renameBatch(from, to2).then(r => {
      take(r)
      return onChanged && onChanged()
    }).then(() => { setBusy(false); showToast && showToast('배치번호 정정', 'ok', (to || '').trim() ? from + ' → ' + to : from + ' 정정 취소') })
      .catch(() => { setBusy(false); showToast && showToast('정정 실패', 'error') })
  }

  if (err) return <div className="card" style={{ color: 'var(--bad)' }}>배치 목록 읽기 실패 — {err}</div>
  if (!rows) return <div className="card hint">배치를 세는 중…</div>

  const nOut = rows.filter(r => r.excluded).length
  const nStepOut = rows.reduce((a, r) => a + (r.n_out || 0), 0)
  const nHand = rows.reduce((a, r) => a + (r.steps || []).filter(x => x.drained).length, 0)
  const nAuto = rows.reduce((a, r) => a + (r.steps || []).filter(x => x.auto_drain && !x.drained).length, 0)
  // 총 시간이 유난히 긴 것부터 — 이상한 기록은 거의 여기 모인다
  const med = rows.length ? [...rows].map(r => r.total_h).sort((a, b) => a - b)[Math.floor(rows.length / 2)] : 0
  const odd = r => med > 0 && r.total_h > med * 3
  const shown = rows.filter(r => (!q || r.batch.toLowerCase().includes(q.toLowerCase())) && (!onlyOut || odd(r) || r.excluded))

  return (
    <div className="grid grid-cols-12 gap-3">
      <div className="col-span-12 card">
        <div className="flex flex-wrap items-center gap-2">
          <b className="text-[15px]">배치 {rows.length}건</b>
          <span className="hint">· 뺀 배치 {nOut}건 · 뺀 공정 {nStepOut}개 · 드레인 {nHand + nAuto}개(자동 {nAuto} · 손으로 {nHand}){doubts.pending > 0 ? <> · <b style={{ color: 'var(--warn)' }}>판단 필요 {doubts.pending}</b></> : null}</span>
          <div className="ml-auto flex items-center gap-2">
            <input className="inp" style={{ width: 150 }} placeholder="배치 번호" value={q} onChange={e => setQ(e.target.value)} />
            <label className="hint flex items-center gap-1 cursor-pointer">
              <input type="checkbox" checked={onlyOut} onChange={e => setOnlyOut(e.target.checked)} /> 이상한 것만
            </label>
            {(nOut > 0 || nStepOut > 0) && <Button variant="ghost" disabled={busy} onClick={() => apply([], [])}>전부 되돌리기</Button>}
          </div>
        </div>
        {/* 기준은 현장마다 다르다 — 코드에 박아 두면 매번 고쳐 달라는 말이 된다 */}
        <div className="flex flex-wrap items-center gap-2" style={{ marginTop: 8 }}>
          <span className="hint">자동 제외 기준</span>
          <label className="hint flex items-center gap-1">막대
            <input className="inp" type="number" min={1} step={10} style={{ width: 72 }}
              value={longD != null ? longD : Math.round(longH)}
              onChange={e => setLongD(e.target.value)} /> h</label>
          <label className="hint flex items-center gap-1">WIP
            <input className="inp" type="number" min={1} step={10} style={{ width: 72 }}
              value={drainD != null ? drainD : Math.round(drainH)}
              onChange={e => setDrainD(e.target.value)} /> h</label>
          <Button variant="outline" disabled={busy} onClick={applyRule}>기준 저장</Button>
        </div>
        {/* 자동 규칙은 끌 수 있다 — '과거 이상 데이터는 걸러냈으니 이 데이터를 기준으로 가고, 앞으로 기준을 넘는
            대기는 내가 직접 드레인으로 뺀다'는 자리. 굳히기는 지금 자동으로 처리한 것을 손으로 찍은 것으로 옮긴다 */}
        <div className="flex flex-wrap items-center gap-3" style={{ marginTop: 6 }}>
          <span className="hint">자동 규칙</span>
          <label className="hint flex items-center gap-1"><input type="checkbox" checked={autoOn.drain} disabled={busy} onChange={e => toggleAuto('auto_drain', e.target.checked)} /> 대기 기준 초과는 자동 드레인</label>
          <label className="hint flex items-center gap-1"><input type="checkbox" checked={autoOn.drop} disabled={busy} onChange={e => toggleAuto('auto_drop', e.target.checked)} /> 번호 없음·긴 막대는 자동 제외</label>
          <Button variant="outline" disabled={busy || !(autoOn.drain || autoOn.drop)} onClick={freeze}
            title="지금 자동으로 뺀 것·드레인으로 본 것을 손으로 찍은 것으로 옮기고 자동 규칙을 끕니다. 그 뒤로 화면은 그대로이고, 새 이상 기록은 사람이 판단합니다">지금 상태로 굳히기</Button>
        </div>
      </div>
      <div className="col-span-12">
        <SubTabs level={2} className="mb-0" value={view} onChange={setView}
          items={[['doubt', <>판단 필요{doubts.pending > 0 ? <span className="subtab-n">{doubts.pending}</span> : null}</>], ['list', '배치 목록']]} />
      </div>
      {view === 'doubt' ? <DoubtCard rows={doubts.rows} busy={busy} pick={pick} openBatch={openBatch} />
      : <div className="col-span-12 card" style={{ padding: 12, overflow: 'hidden' }}>
        <div className="qcscroll" style={{ maxHeight: 'max(240px, calc(100vh - 350px))', overflow: 'auto', margin: 0 }}>
          <table className="w-full text-[12.5px]" style={{ borderCollapse: 'collapse' }}>
            <thead style={{ position: 'sticky', top: 0, zIndex: 1 }}>
              <tr style={{ background: 'var(--sunk)' }}>
                {['배치', '종류', '총 시간', '시작', '끝', '공정 수', '막대', ''].map((h, i) => (
                  <th key={i} className="px-3 py-2 text-left font-semibold" style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>{h}</th>))}
              </tr>
            </thead>
            <tbody>
              {shown.flatMap(r => ([
                <tr key={r.batch} style={{ borderTop: '1px solid var(--border)', opacity: r.excluded ? 0.45 : 1,
                                           background: r.excluded ? 'var(--sunk)' : undefined }}>
                  <td className="px-3 py-1.5 font-semibold" style={{ whiteSpace: 'nowrap' }}>
                    {edit === r.batch ? (
                      <input className="inp" autoFocus style={{ width: 120 }} value={draft}
                             onChange={e => setDraft(e.target.value)}
                             onKeyDown={e => { if (e.key === 'Enter') rename(r.batch, draft); if (e.key === 'Escape') setEdit(null) }}
                             onBlur={() => rename(r.batch, draft)} />
                    ) : (<>
                      <button className="underline decoration-dotted" onClick={() => openBatch(r.batch)}
                              style={{ textDecoration: r.excluded ? 'line-through' : undefined }}>{r.batch}</button>
                      <button className="hint ml-1.5" title="배치번호 고치기" disabled={busy}
                              onClick={() => { setEdit(r.batch); setDraft(r.batch) }}>✎</button>
                      {(() => { const sg = suggestNo(H, r.batch)
                        if (!sg || sg === r.batch) return null
                        // **번호를 잃은 기록에만 한 번 눌러 고치게 한다.** 번호가 이미 붙어 있는데
                        //   태그의 마지막 값이 다른 것은 '고쳐야 한다'는 뜻이 아니다 — 앞뒤 배치가
                        //   시간적으로 겹치면 마지막 값이 **다음 배치의 번호**일 수 있다. 그런 자리는
                        //   눌러 고치게 두지 않고 '확인' 표시만 단다(잘못 누르면 두 배치가 합쳐진다).
                        const lost = /nan/i.test(String(r.batch))
                        return lost
                          ? <button className="chip-tag ml-1" disabled={busy}
                              title={'그 시간에 설비가 마지막으로 적은 번호입니다 — 눌러서 이 번호로 고칩니다'}
                              onClick={() => rename(r.batch, sg)}>추천 {sg}</button>
                          : <span className="chip-tag ml-1" style={{ opacity: 0.75 }}
                              title={'설비가 그 시간에 마지막으로 적은 번호는 ' + sg + ' 입니다. 앞뒤 배치가 겹치면 다음 배치의 번호일 수 있어 자동으로 고치지 않습니다 — 맞다면 ✎ 로 직접 적습니다.'}>확인 {sg}</span> })()}
                      {r.was && r.was.length > 0 &&
                        <div className="hint" style={{ fontWeight: 400 }}>원래 {r.was.join(', ')}</div>}
                      {r.auto && <span className="chip-tag" style={{ marginLeft: 4 }} title={'자동으로 뺀 것 — ' + r.auto}>자동 · {r.auto}</span>}
                    </>)}
                  </td>
                  <td className="px-3 py-1.5" style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>{r.kind === 'B' ? '제품 B' : '일반'}
                    {r.merged && <span className="chip-tag" style={{ marginLeft: 6 }}
                      title={'이 배치의 물질은 ' + r.merged + ' 로 이름을 바꿔 이어졌습니다 — 마지막 기록 공정에서 끝난 것으로 보고 뒤 공정을 계획하지 않습니다'}>→ {r.merged} 로 이어짐</span>}</td>
                  <td className="px-3 py-1.5 tabular-nums font-semibold"
                      style={{ color: odd(r) ? 'var(--warn)' : undefined, whiteSpace: 'nowrap' }}>
                    {Math.round(r.total_h)} h{odd(r) && <span className="hint" style={{ marginLeft: 5 }}>({(r.total_h / med).toFixed(1)}배)</span>}
                  </td>
                  <td className="px-3 py-1.5 tabular-nums" style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>{r.start_d}</td>
                  <td className="px-3 py-1.5 tabular-nums" style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>{r.end_d}</td>
                  <td className="px-3 py-1.5 tabular-nums">
                    <button className="underline decoration-dotted"
                            onClick={() => setOpen(open === r.batch ? null : r.batch)}
                            title="공정별로 펼쳐 보기">
                      {r.steps ? r.steps.length : 0}{open === r.batch ? ' ▴' : ' ▾'}
                    </button>
                    {r.n_out > 0 && <span className="hint" style={{ marginLeft: 4, color: 'var(--warn)' }}>−{r.n_out}</span>}
                  </td>
                  <td className="px-3 py-1.5 tabular-nums" style={{ color: 'var(--muted)' }}>{r.bars}</td>
                  <td className="px-3 py-1.5" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {r.auto
                      ? <Button variant="ghost" disabled={busy} onClick={() => toggleKeep('batch', r.batch)}>
                          {keptB.includes(r.batch) ? '다시 빼기' : '되살리기'}
                        </Button>
                      : <Button variant={r.excluded ? 'ghost' : 'outline'} disabled={busy} onClick={() => toggle(r.batch)}>
                          {r.excluded ? '되돌리기' : '빼기'}
                        </Button>}
                  </td>
                </tr>,
                open === r.batch && (r.steps || []).map(st => (
                  <tr key={st.key} style={{ background: 'var(--sunk)', opacity: st.excluded ? 0.45 : 1 }}>
                    <td className="px-3 py-1" />
                    <td className="px-3 py-1" style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>
                      └ {st.label}{st.stream ? ' ' + st.stream : ''}
                    </td>
                    <td className="px-3 py-1 tabular-nums" style={{ textDecoration: st.excluded ? 'line-through' : undefined }}>{st.h} h</td>
                    <td className="px-3 py-1 tabular-nums" style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>{st.start_d}</td>
                    <td className="px-3 py-1 tabular-nums" style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>{st.end_d}</td>
                    <td className="px-3 py-1 tabular-nums" colSpan={2} style={{ whiteSpace: 'nowrap' }}>
                      {st.wait_h != null && (
                        <span className="hint" style={{ color: (st.drained || st.auto_drain) ? 'var(--muted)' : (st.wait_h >= 48 ? 'var(--warn)' : undefined),
                                                        textDecoration: (st.drained || st.auto_drain) ? 'line-through' : undefined }}
                              title="이 공정이 끝난 뒤 다음 공정을 시작할 때까지 서 있던 시간 — 총 대기(WIP)에 들어가는 값">
                          WIP {st.wait_h} h
                        </span>)}
                      {st.auto && <span className="chip-tag" style={{ marginLeft: 6 }} title={'자동으로 뺀 것 — ' + st.auto}>자동 · {st.auto}</span>}
                      {st.auto_drain && <span className="chip-tag" style={{ marginLeft: 6 }} title="기준시간을 넘겨 자동으로 드레인으로 봅니다">자동 드레인</span>}
                      {st.drained && !st.auto_drain && <span className="chip-tag" style={{ marginLeft: 6 }} title="사람이 찍은 드레인">드레인</span>}
                    </td>
                    <td className="px-3 py-1" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {/* 드레인은 **어느 공정에나** 찍는다 — 대기가 있어야 하는 것이 아니다. 2차정제 뒤에 뺄 것을
                          미리 알고 있으면 지금 찍어 둔다. 찍힌 공정에서 배치가 끝난다: 뒤 공정을 계획하지 않고,
                          그 공정 뒤 대기도 총 대기에서 빼고, 배치 리포트가 '여기서 드레인'이라 말한다.
                          자동으로 걸린 것(기준시간 넘김)은 찍을 것이 없다 — 단추를 두면 눌러도 아무 일이 안 일어난다 */}
                      {!st.auto_drain &&
                        <Button variant="ghost" disabled={busy} onClick={() => toggleDrain(st.dkey)}
                                title={st.drained ? '드레인을 풀면 이 공정 뒤 공정을 다시 계획합니다' : '이 공정에서 빼낸다(배치 끝) — 뒤 공정을 계획하지 않고, 이 공정 뒤 대기도 총 대기에서 뺍니다'}>
                          {st.drained ? '드레인 해제' : '여기서 드레인(종료)'}
                        </Button>}
                      {st.auto
                        ? <Button variant="ghost" disabled={busy} onClick={() => toggleKeep('step', st.key)}>
                            {keptS.includes(st.key) ? '다시 빼기' : '되살리기'}
                          </Button>
                        : <Button variant="ghost" disabled={busy} onClick={() => toggleStep(st.key)}>
                            {st.excluded ? '되돌리기' : '이 공정만 빼기'}
                          </Button>}
                    </td>
                  </tr>))
              ]))}
              {!shown.length && <tr><td colSpan={8} className="px-3 py-6 hint" style={{ textAlign: 'center' }}>해당 배치 없음</td></tr>}
            </tbody>
          </table>
        </div>
      </div>}
    </div>)
}

/* 설정 › 배치 정리 › 판단 필요 — 한 줄이 한 쌍: 설비 · 종류(겹침 n h / 같은 번호 · 사이 n h) · 기록 ① · 기록 ② · 고르기(①만 · ②만 · 둘 다 진짜).
 *   ①·② 는 먼저 시작한 쪽이 ①. 고른 쪽은 노란 단추, 빠진 기록은 흐리게·줄 긋기. 결정한 쌍은 아래 '결정한 것' 묶음으로 내려가고 '되돌리기'로 푼다.
 *   배치를 통째로 뺀 쪽은 여기서 못 고른다(배치 목록의 '되돌리기'가 그 자리). 번호를 누르면 배치 리포트. */
function DoubtCard({ rows, busy, pick, openBatch }) {
  const pend = rows.filter(r => !r.state), done = rows.filter(r => r.state)
  const kindOf = r => r.kind === '겹침' ? `겹침 ${r.ov_h} h`
    : `같은 번호 · 사이 ${r.gap_h != null && r.gap_h >= 48 ? (r.gap_h / 24).toFixed(1) + '일' : (r.gap_h != null ? r.gap_h + ' h' : '')}`
  const side = (s, r) => <td className="px-3 py-1.5" style={{ whiteSpace: 'nowrap', opacity: s.out ? 0.5 : 1 }}>
    <button className="underline decoration-dotted font-semibold" onClick={() => openBatch(s.base)} style={{ textDecoration: s.out ? 'line-through' : undefined }} title="배치 리포트">
      {s.batch}{s.stream && !/[AB]$/.test(s.batch) ? ' ' + s.stream : ''}</button>
    <span className="hint tabular-nums" style={{ marginLeft: 6 }}>{s.start_d} ~ {s.open ? '진행 중' : s.end_d} · {s.h} h</span>
    {s.out === 'step' && <span className="chip-tag" style={{ marginLeft: 6 }}>뺌</span>}
    {s.out === 'auto' && <span className="chip-tag" style={{ marginLeft: 6 }} title={'자동으로 뺀 것 — ' + s.auto}>자동 · {s.auto}</span>}
    {s.out === 'batch' && <span className="chip-tag" style={{ marginLeft: 6 }} title="배치를 통째로 뺐습니다 — 배치 목록에서 되돌립니다">배치 뺌</span>}
  </td>
  const btn = (r, p, lab, title, disabled) => <Button size="sm" variant={r.state === p ? 'primary' : 'default'} disabled={busy || disabled} onClick={() => pick(r.key, p)} title={title}>{lab}</Button>
  const row = r => <tr key={r.key} style={{ borderTop: '1px solid var(--border)', opacity: r.state ? 0.7 : 1 }}>
    <td className="px-3 py-1.5" style={{ whiteSpace: 'nowrap' }}>{r.label}</td>
    <td className="px-3 py-1.5 tabular-nums" style={{ whiteSpace: 'nowrap', color: r.kind === '겹침' ? 'var(--warn)' : undefined }}>{kindOf(r)}</td>
    {side(r.a, r)}
    {side(r.b, r)}
    <td className="px-3 py-1.5" style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
      <span className="inline-flex gap-1.5">
        {btn(r, 'a', '①만', '① 기록만 둡니다 — ② 막대를 뺍니다(배치 목록의 \'이 공정만 빼기\'와 같은 자리)', r.a.out === 'batch')}
        {btn(r, 'b', '②만', '② 기록만 둡니다 — ① 막대를 뺍니다', r.b.out === 'batch')}
        {btn(r, 'both', '둘 다 진짜', '둘 다 실제 기록으로 봅니다 — 그대로 두고 다시 묻지 않습니다', r.a.out === 'batch' || r.b.out === 'batch')}
        {r.state && <Button size="sm" variant="ghost" disabled={busy} onClick={() => pick(r.key, 'reset')} title="결정을 풀고 두 기록을 다시 둡니다">되돌리기</Button>}
      </span>
    </td>
  </tr>
  const head = <thead style={{ position: 'sticky', top: 0, zIndex: 1 }}><tr style={{ background: 'var(--sunk)' }}>
    {['설비', '종류', '기록 ①', '기록 ②', '고르기'].map((h, i) => <th key={i} className="px-3 py-2 text-left font-semibold" style={{ color: 'var(--muted)', whiteSpace: 'nowrap', textAlign: i === 4 ? 'right' : undefined }}>{h}</th>)}
  </tr></thead>
  return <div className="col-span-12 card" style={{ padding: 12, overflow: 'hidden' }}>
    <div className="qcscroll" style={{ maxHeight: 'max(240px, calc(100vh - 350px))', overflow: 'auto', margin: 0 }}>
      <table className="w-full text-[12.5px] doubt" style={{ borderCollapse: 'collapse' }}>
        {head}
        <tbody>
          {pend.map(row)}
          {!pend.length && <tr><td colSpan={5} className="px-3 py-6 hint" style={{ textAlign: 'center' }}>판단 필요 없음</td></tr>}
          {done.length > 0 && <tr><td colSpan={5} className="px-3 py-1.5 font-semibold" style={{ background: 'var(--sunk)', color: 'var(--muted)' }}>결정한 것 {done.length}</td></tr>}
          {done.map(row)}
        </tbody>
      </table>
    </div>
  </div>
}

// ════════ [14] 데이터 분석 탭 — 사이드바 '데이터 분석' 화면 전체(원인 찾기·비교 분석 6종) ════════
// ── 고민(질문) 중심 그룹 — 카드 제목 = 실무자가 하는 말. 뒤 엔진=purpose/secs ──
const VOLT = 'var(--accent)'    // 분석 탭 아이콘 칸·고른 배치 칩의 바탕 색(옅게 섞어 쓴다)

/* 제조사 차이 배지 — '얼마나 벌어졌나(σ)'와 '셋 전부로 봐도 의미 있나(설명력·p)'를 함께 보여준다.
 * σ는 가장 높은 곳과 가장 낮은 곳 두 극단의 간격이라 가운데 제조사가 빠지고,
 * 설명력(η²)은 제조사 전부와 각 제조사의 배치 수까지 반영하지만 '얼마나 벌어졌나'는 안 보인다.
 * 어느 하나로는 오해가 생겨서 둘을 나란히 둔다. */
const MakerDiff = ({ spread, eta2, p }) => (
  <span className="flex shrink-0 items-center gap-1">
    {spread != null && <span title="차이(σ) = 가장 높은 제조사와 가장 낮은 제조사의 간격 ÷ 그 지표 전체 표준편차. 가운데 제조사는 이 값에 안 들어갑니다."
      className={cn('rounded px-1.5 text-[10px] font-bold', spread >= 0.5 ? 'bg-rose-50 text-rose-600' : 'bg-slate-100 text-slate-500')}>차이 {spread}σ</span>}
    {eta2 != null && <span title="설명력 = 그 지표가 흔들리는 정도 중 '제조사가 달라서' 생긴 몫(제조사 전부·배치 수 반영). p = 이 차이가 우연히 나올 확률."
      className={cn('rounded px-1.5 text-[10px] font-bold', (p != null && p < 0.05) ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-500')}>
      제조사 {Math.round(eta2 * 100)}%{p != null && ` · p ${p < 0.001 ? '<0.001' : p}`}</span>}
  </span>
)
/* 분석 홈 — 카드 다섯. 이름은 분석 방법이 아니라 **질문**이다(현장 2026-11-02: "내가 분석법을 잘 모름").
 * 자료는 배치별 원재료·공정·품질 셋 — 서버가 그 PC 의 자료(실적·투입 기록·올린 품질 엑셀·생산량)로 배치당 한 줄 표를 만든다(analysis_real). */
const ACARDS = [
  ['effect', '영향 요인', '수율·품질·공정시간을 무엇이 움직이나', Microscope],
  ['batchcause', '배치 비교', '이 배치는 평소와 무엇이 달랐나', ClipboardList],
  ['change', '전후 비교', '조건을 바꾼 뒤 달라졌나', ArrowLeftRight],
  ['maker', '제조사 비교', '원재료 제조사별 수율·품질 차이', Factory],
  ['purif', '정제 단계', '차수마다 얼마를 잃고 얼마나 좋아지나', FlaskConical],
]
const ANALYSES = {
  batchcause: { purpose: 'batchcause', secs: ['fail'] },   // 한 배치 — 다른 배치 평균과의 편차
  effect: { purpose: 'chain', secs: ['chain', 'hilo'] },   // 연속 모델(chain) + 높은 쪽·낮은 쪽 비교(hilo) 두 모드
  maker: { purpose: 'maker', secs: ['maker'] },
  purif: { purpose: 'purif', secs: ['purif'] },
  change: { purpose: 'change', secs: ['change'] },
}
const ALABEL = Object.fromEntries(ACARDS.map(([k, l]) => [k, l]))
/* 다중검정 안내 띠 — 항목을 여러 개 훑는 화면에는 '몇 번 검정했고 우연 기대가 몇 건인지'를 항상 같이 둔다.
 * 이 숫자가 없으면 300개 중 13개가 걸린 결과를 '13개가 달라졌다'로 읽게 된다(우연 기대가 15개인데도). */
const MtBanner = ({ mt }) => {
  if (!mt || !mt.n_tested) return null
  const risky = mt.n_confirmed === 0 && mt.n_sig > 0   // 걸리긴 했는데 보정을 통과한 게 없는 상태
  return (
    <div className={cn('mb-2 rounded-lg border px-3 py-2 text-[11.5px]', risky ? 'border-amber-200 bg-amber-50/70 text-amber-800' : 'border-slate-200 bg-slate-50 text-slate-600')}>
      항목 <b>{mt.n_tested}개</b>를 검정 · 우연히 걸릴 기대 <b>{mt.n_chance}건</b> · 보정 전 유의 <b>{mt.n_sig}건</b> · <b className={risky ? '' : 'text-emerald-700'}>보정 통과 {mt.n_confirmed}건</b>
      {risky && <> — <b>노이즈 가능</b></>}
    </div>
  )
}
/* 항목 하나가 다중검정 보정을 통과했는지 표시 — 통과한 것만 근거로 삼으라는 뜻 */
const QBadge = ({ q, confirmed }) => (
  <span title={confirmed
    ? '여러 항목을 한꺼번에 검정한 것을 감안해도 우연으로 보기 어려운 항목'
    : '단독으로 보면 유의하지만, 항목을 여러 개 훑은 것을 감안하면 우연히 걸렸을 수 있는 항목'}
    className={cn('ml-1 rounded px-1.5 text-[10px] font-bold', confirmed ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500')}>
    {confirmed ? '확실' : '우연 가능'}{q != null && ` q=${q < 0.001 ? '<0.001' : q}`}</span>
)
// 보정 배지는 '보정 전 유의(p<0.05)'인 항목에만 — 판정은 서버가 반올림 전 p로 매긴 significant 그대로
const qBadgeOf = r => (r.significant ?? (r.p_value != null && r.p_value < 0.05))
  ? <QBadge q={r.q_value} confirmed={r.confirmed} /> : null
const CHIP_MAX = 60          // 변수 칩을 한 번에 보여줄 최대 개수(넘으면 '외 N개'로 접고 검색으로 찾게)
// 범주 배지 색 — 원재료(보라)·공정(파랑)·품질·결과(노랑)
const catBadge = c => <span className={cn('rounded px-1.5 py-0.5 text-[10.5px] font-bold', c === '공정' ? 'bg-blue-50 text-blue-700' : c === '원재료' ? 'bg-violet-50 text-violet-700' : 'bg-amber-50 text-amber-700')}>{c}</span>

/* ════════ 반응 곡면 — 영향 변수 분석의 상위 두 변수 × 타깃을 면으로 ════════
 * 막대(중요도)는 '누가 세다'까지만 답한다. '어느 조합에서 좋아지나'는 두 변수가 얽혀 있을 때
 * 면으로만 보인다. 끌어서 돌린다 — 봉우리가 둘이면 각도에 따라 한쪽이 뒤로 숨어서, 정지
 * 그림으로는 한 각도를 골라야 하고 그 각도가 하필 가릴 수 있다.
 *
 * three.js를 안 쓴다 — 칸을 먼 것부터 그리는 것(화가 알고리즘)이 전부라 캔버스로 충분하고,
 * 이 탭 하나 때문에 600KB를 더 받게 할 이유가 없다.
 *
 * ※ 곡면은 모델의 예측이지 실측이 아니다. 그래서 실제 배치를 점으로 얹는다 — 점이 없는 구석의
 *   봉우리는 '아무도 안 돌려 본 자리'라는 뜻이지 '좋은 자리'가 아니다. */
/* ════════ 영향 변수 분석 — '얼마나 믿을 수 있나' 묶음 ════════
 * 결론 배너 아래에 붙는다. 원래는 오른쪽 예측 카드 머리에 있었는데, 그러면 결론 칸이
 * 한 문장만 담고 세로로 텅 비고 오른쪽만 계속 길어진다. 성격으로도 이쪽이 맞다 —
 * 결론 배지의 '신뢰도 높음'과 같은 질문(이 답을 믿어도 되나)에 답하는 것들이라,
 * 결론과 붙여 두면 R²를 배지와 카드에 두 번 적을 일도 없다.
 * 오른쪽 카드에는 변수별 상세(막대·계수)만 남는다. */
function RelationTrust({ dr }) {
  // 모델을 안 돌린 범위(배치 8~15개 — 상관만)도 검정 띠·뒤 시점 경고·안내는 보인다. 설명력 줄만 모델이 있을 때
  if (!dr || !(dr.paired.features || []).length) return null
  const V2 = [['비선형 (랜덤포레스트)', dr.paired.r2], ['선형 (ElasticNet)', dr.paired.r2_lin]]
  return (
    <div className="mt-3 space-y-1.5 border-t border-primary-200/70 pt-3">
      {dr.paired.r2 != null && <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        {V2.map(([k, v]) => v == null ? null : (
          <span key={k} className="flex items-baseline gap-1.5">
            <span className="text-[11.5px] text-muted-foreground">{k}</span>
            <span className="text-[19px] font-extrabold tabular-nums"
              style={{ color: v >= 0.6 ? 'var(--good)' : v >= 0.3 ? 'var(--warn)' : 'var(--bad)' }}>{v.toFixed(2)}</span>
          </span>))}
        <span className="text-[11px] text-slate-400">설명력 R²</span>
      </div>}
      {/* 두 성적을 견준 판정 한 줄 — 계수를 읽어도 되는지 알려준다 */}
      {dr.paired.verdict && <div className={cn('rounded-lg border px-2.5 py-1.5 text-[11.5px]',
        dr.paired.verdict.kind === 'weak' ? 'border-amber-200 bg-amber-50/70 text-amber-800'
          : dr.paired.verdict.kind === 'curve' ? 'border-slate-200 bg-slate-50 text-slate-600'
            : 'border-emerald-200 bg-emerald-50/70 text-emerald-800')}>
        {dr.paired.verdict.text}</div>}
      {/* 타깃과 같거나 뒤 단계에서 잰 값이 상위에 끼면 '잘 맞는 게 당연'하다 — 반드시 알려준다 */}
      {(dr.paired.late || []).length > 0 && <div className="rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 py-1.5 text-[11.5px] text-rose-800">
        ⚠ 상위 변수에 <b>{dr.paired.late.map(x => x.label).join(' · ')}</b> — 타깃과 같거나 뒤 단계 값</div>}
      {/* 검정 회계 — 상관 p는 변수 전체를 훑어 계산한 것이라 몇 개 중 몇 개가 보정을 통과했는지 같이 밝힌다 */}
      <MtBanner mt={dr.feat_mt} />
      {/* 서버가 주의문을 보냈을 때만 */}
      {dr.paired.note && <div className="text-[11.5px] text-amber-700">⚠ {dr.paired.note}</div>}
      {/* 사실상 같은 변수는 선형 계수를 한쪽에 몰아 놓는다 — 안 알리면 '왜 이 변수만 β가 없나'가 된다 */}
      {(dr.paired.linear?.dup || []).length > 0 && <div className="text-[11px] text-slate-500">
        사실상 같은 변수 {dr.paired.linear.dup.map(d => `${d.col} = ${d.same_as}`).join(' · ')}
        {dr.paired.linear.n_used != null && ` · 선형 모델 사용 변수 ${dr.paired.linear.n_used}/${dr.paired.linear.n_cols}개`}</div>}
    </div>
  )
}

/* ③ A 배치 묶음 vs B 배치 묶음 — 입력·타깃 범위가 다를 때 서버가 만든 두 묶음 비교표. 두 범위가 안 겹쳐 짝지은 배치가 0 이어도 보인다
 *   (이 경우를 위해 서버가 표를 만드는데, 짝이 없으면 ①② 와 함께 통째로 감춰져 '함께 든 배치 0개' 한 줄만 남았다). */
function GroupCard({ dr }) {
  if (!dr || dr.same_batches || !(dr.group && dr.group.rows.length)) return null
  return (<Card className="col-span-12">
      <CardHeader title="③ A 배치 묶음 vs B 배치 묶음" desc={`A ${dr.group.nA}개 vs B ${dr.group.nB}개${dr.group.note ? ' · ' + dr.group.note : ''}`} />
      <CardBody className="py-2">
        <MtBanner mt={dr.group.mt} />
        <table className="t" style={{ fontSize: 12 }}>
        <thead><tr><th style={{ textAlign: 'left' }}>변수</th><th>A</th><th>B</th><th>차이</th><th>p</th><th>판정</th></tr></thead>
        <tbody>{dr.group.rows.map(g => <tr key={g.col}><td style={{ textAlign: 'left', fontWeight: g.is_target ? 700 : 400 }}>{g.label}{g.is_target && <span className="ml-1 text-[10px] text-amber-600">(타깃)</span>}</td><td className="tabular-nums">{g.meanA ?? '–'}</td><td className="tabular-nums">{g.meanB ?? '–'}</td><td className="tabular-nums" style={{ color: g.significant ? 'var(--bad)' : 'var(--mute)' }}>{g.diff == null ? '–' : (g.diff > 0 ? '+' : '') + g.diff}</td><td className="tabular-nums">{g.p_value != null ? (g.significant ? <b className="text-primary-700">{g.p_value < 0.001 ? '<0.001' : g.p_value}</b> : g.p_value) : '–'}</td><td>{g.significant ? <QBadge q={g.q_value} confirmed={g.confirmed} /> : null}</td></tr>)}</tbody>
      </table></CardBody>
    </Card>)
}

function RelationSurface({ sf, zLabel }) {
  const cv = useRef(null)
  const view = useRef({ rot: -0.85, tilt: 0.74, drag: null, spin: true })

  useEffect(() => {
    const c = cv.current
    if (!c || !sf) return
    const css = getComputedStyle(document.documentElement)
    const paper = css.getPropertyValue('--chart-paper').trim() || '#ffffff'
    const ink = css.getPropertyValue('--chart-ink').trim() || '#1b2733'
    const faint = css.getPropertyValue('--chart-faint').trim() || '#98a4b3'
    const grid = css.getPropertyValue('--chart-grid').trim() || '#eef1f5'
    const N = sf.z.length
    const zAll = sf.z.flat()
    const z0 = Math.min(...zAll), z1 = Math.max(...zAll), zSpan = (z1 - z0) || 1
    const nx = i => -3 + 6 * i / (N - 1)
    const nz = v => 2.6 * (v - z0) / zSpan
    const vx = v => -3 + 6 * (v - sf.xs[0]) / ((sf.xs[N - 1] - sf.xs[0]) || 1)
    const vy = v => -3 + 6 * (v - sf.ys[0]) / ((sf.ys[N - 1] - sf.ys[0]) || 1)
    const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t))
    // 높이별 색 — 저채도 회색만 지나가면 면이 평평해 보인다. 낮은 곳은 짙은 파랑, 높은 곳은 주황으로
    //   확실히 갈라야 봉우리와 골이 눈에 들어온다. 색은 viz.js의 C(accent·prodB)와 같은 계열.
    const STOPS = [[0, [20, 62, 120]], [0.32, [0, 113, 227]], [0.58, [70, 197, 182]],
                   [0.80, [230, 200, 79]], [1, [224, 123, 57]]]
    const ramp = t => {
      t = Math.max(0, Math.min(1, t))
      for (let k = 1; k < STOPS.length; k++) {
        if (t <= STOPS[k][0]) return mix(STOPS[k - 1][1], STOPS[k][1], (t - STOPS[k - 1][0]) / (STOPS[k][0] - STOPS[k - 1][0]))
      }
      return STOPS[STOPS.length - 1][1]
    }
    // 면의 기울기로 명암을 준다 — 같은 높이라도 비탈면이 어두워야 입체로 읽힌다
    const shade = (q, k) => 'rgb(' + q.map(v => Math.max(0, Math.min(255, Math.round(v * k)))).join(',') + ')'
    const draw = () => {
      const rot = view.current.rot, tilt = view.current.tilt
      const dpr = window.devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight
      if (!W || !H) return
      c.width = W * dpr; c.height = H * dpr
      const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0)
      // 흰 바탕에 면만 덩그러니 떠 있으면 허전하고 봉우리가 얼마나 높은지도 가늠이 안 된다.
      //   옅은 그러데이션 위에 바닥판을 깔고 그 위에 면을 올린다 — 바닥이 있어야 높이가 읽힌다.
      const bg = g.createLinearGradient(0, 0, 0, H)
      bg.addColorStop(0, paper); bg.addColorStop(1, grid)
      g.fillStyle = bg; g.fillRect(0, 0, W, H)
      const cr = Math.cos(rot), sr = Math.sin(rot), ct = Math.cos(tilt), st = Math.sin(tilt)
      const s = Math.min(W / 8.6, H / 6.6)   // 세로에만 맞추면 가로가 텅 빈다 — 가로도 기준으로
      const pr = (x, y, z) => [W / 2 + (x * cr - y * sr) * s, H / 2 + 46 + ((x * sr + y * cr) * ct - z * st) * s]
      const dep = (x, y) => x * sr + y * cr
      const line = (a, b) => { g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke() }
      const CN = [[-3, -3], [3, -3], [3, 3], [-3, 3]]        // 바닥 네 귀퉁이(격자 좌표)
      const floor = () => { g.beginPath(); CN.map(a => pr(a[0], a[1], 0)).forEach((p, k) => k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath() }
      g.globalAlpha = 0.11; g.fillStyle = faint; floor(); g.fill()
      g.globalAlpha = 0.26; g.strokeStyle = faint; g.lineWidth = 1
      for (let k = 1; k < 6; k++) {
        const u = -3 + k
        line(pr(u, -3, 0), pr(u, 3, 0)); line(pr(-3, u, 0), pr(3, u, 0))
      }
      g.globalAlpha = 0.5; floor(); g.stroke(); g.globalAlpha = 1
      const quads = []
      for (let j = 0; j < N - 1; j++) {
        for (let i = 0; i < N - 1; i++) {
          const zc = sf.z[j][i], zr = sf.z[j][i + 1], zd = sf.z[j + 1][i]
          quads.push({
            d: dep(nx(i), nx(j)), t: (zc - z0) / zSpan,
            sh: 1 - 0.30 * Math.min(1, ((Math.abs(zr - zc) + Math.abs(zd - zc)) / zSpan) * 5),
            p: [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]
              .map(ab => pr(nx(ab[0]), nx(ab[1]), nz(sf.z[ab[1]][ab[0]]))),
          })
        }
      }
      quads.sort((a, b) => a.d - b.d)
      quads.forEach(q => {
        g.beginPath()
        q.p.forEach((pt, k) => k ? g.lineTo(pt[0], pt[1]) : g.moveTo(pt[0], pt[1]))
        g.closePath()
        const base = ramp(q.t)
        g.fillStyle = shade(base, q.sh); g.fill()
        g.strokeStyle = shade(base, q.sh * 0.82); g.lineWidth = 0.5; g.stroke()
      })
      g.fillStyle = 'rgba(27,39,51,.55)'
      sf.pts.forEach(pt => {
        const x = vx(pt.x), y = vy(pt.y)
        if (Math.abs(x) > 3.1 || Math.abs(y) > 3.1) return
        const p = pr(x, y, nz(pt.z))
        g.globalAlpha = dep(x, y) > 0.4 ? 0.26 : 0.7
        g.beginPath(); g.arc(p[0], p[1], 2.1, 0, 7); g.fill()
      })
      g.globalAlpha = 1
      const marks = [[sf.cur, ink, 4.6, false, '현재 운전'], [sf.opt, '#d66a2c', 6.2, true, '모델 최적']]
      marks.forEach(m => {
        const x = vx(m[0].x), y = vy(m[0].y), p = pr(x, y, nz(m[0].z))
        if (m[3]) {
          const b = pr(x, y, 0)
          g.setLineDash([4, 4]); g.strokeStyle = 'rgba(214,106,44,.8)'; g.lineWidth = 1.6
          g.beginPath(); g.moveTo(b[0], b[1]); g.lineTo(p[0], p[1]); g.stroke(); g.setLineDash([])
        }
        g.globalAlpha = dep(x, y) > 0.4 ? 0.45 : 1
        g.beginPath(); g.arc(p[0], p[1], m[2], 0, 7); g.fillStyle = m[1]; g.fill()
        g.strokeStyle = '#ffffff'; g.lineWidth = 1.6; g.stroke(); g.globalAlpha = 1
        g.font = '700 12px Pretendard Variable, Pretendard, sans-serif'
        g.fillStyle = m[1]; g.textAlign = p[0] > W * 0.6 ? 'right' : 'left'
        g.fillText(m[4], p[0] + (p[0] > W * 0.6 ? -m[2] - 7 : m[2] + 7), p[1] - m[2] - 4)
        g.textAlign = 'left'
      })
      // 축 — 어디가 무슨 값이고 높이가 얼마부터 얼마까지인지 없으면 그림일 뿐이다
      let far = 0, near = 0
      CN.forEach((a, k) => {
        if (dep(a[0], a[1]) < dep(CN[far][0], CN[far][1])) far = k
        if (dep(a[0], a[1]) > dep(CN[near][0], CN[near][1])) near = k
      })
      const dz = zSpan >= 10 ? 0 : zSpan >= 1 ? 1 : 2
      const b0 = pr(CN[far][0], CN[far][1], 0), b1 = pr(CN[far][0], CN[far][1], nz(z1))
      g.globalAlpha = 0.55; g.strokeStyle = faint; g.lineWidth = 1; line(b0, b1); g.globalAlpha = 1
      g.font = '10.5px Pretendard Variable, Pretendard, sans-serif'
      g.fillStyle = faint; g.textAlign = 'right'
      g.fillText(z0.toFixed(dz), b0[0] - 6, b0[1] + 3)
      g.fillText(z1.toFixed(dz), b1[0] - 6, b1[1] + 3)
      // 앞쪽 두 모서리에 축 이름과 범위 — 가로/안쪽이 각각 무슨 변수인지
      g.textAlign = 'center'
      ;[(near + 1) % 4, (near + 3) % 4].forEach(k => {
        const o = CN[near], t = CN[k], isX = o[1] === t[1]
        const mid = pr((o[0] + t[0]) / 2, (o[1] + t[1]) / 2, 0)
        const vs = isX ? sf.xs : sf.ys
        g.fillText((isX ? sf.x_label : sf.y_label) + '  ' + vs[0] + ' ~ ' + vs[N - 1], mid[0], mid[1] + 17)
      })
      g.textAlign = 'left'
      // 미니 등고선 — 3D는 각도마다 봉우리 자리가 달라 보인다. 위에서 본 같은 면을 옆에 둔다.
      g.save()
      const M = 96, ox = W - M - 14, oy = 14, cw = M / N
      g.globalAlpha = 0.94; g.fillStyle = paper
      g.beginPath(); g.rect(ox - 6, oy - 6, M + 12, M + 24); g.fill()
      g.globalAlpha = 0.45; g.strokeStyle = faint; g.lineWidth = 1; g.stroke(); g.globalAlpha = 1
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          g.fillStyle = shade(ramp((sf.z[j][i] - z0) / zSpan), 1)
          g.fillRect(ox + i * cw, oy + M - (j + 1) * cw, cw + 0.6, cw + 0.6)
        }
      }
      const ip = (px, py) => [ox + (vx(px) + 3) / 6 * M, oy + M - (vy(py) + 3) / 6 * M]
      const pc = ip(sf.cur.x, sf.cur.y), po = ip(sf.opt.x, sf.opt.y)
      g.setLineDash([3, 3]); g.strokeStyle = '#ffffff'; g.lineWidth = 1.4
      line(pc, po); g.setLineDash([])
      ;[[pc, ink, 3.4], [po, '#d66a2c', 4.4]].forEach(m => {
        g.beginPath(); g.arc(m[0][0], m[0][1], m[2], 0, 7); g.fillStyle = m[1]; g.fill()
        g.strokeStyle = '#ffffff'; g.lineWidth = 1.4; g.stroke()
      })
      g.fillStyle = faint; g.font = '10px Pretendard Variable, Pretendard, sans-serif'
      g.textAlign = 'center'; g.fillText('위에서 본 면', ox + M / 2, oy + M + 14)
      g.restore()
      g.fillStyle = faint
      g.font = '11px Pretendard Variable, Pretendard, sans-serif'
      g.fillText('높이 = ' + zLabel, 10, H - 9)
    }
    draw()
    const id = setInterval(() => { if (view.current.spin) { view.current.rot += 0.005; draw() } }, 45)
    const down = e => { view.current.drag = [e.clientX, e.clientY]; view.current.spin = false; c.setPointerCapture(e.pointerId) }
    const move = e => {
      const d = view.current.drag
      if (!d) return
      view.current.rot += (e.clientX - d[0]) * 0.009
      view.current.tilt = Math.max(0.12, Math.min(1.35, view.current.tilt + (e.clientY - d[1]) * 0.006))
      view.current.drag = [e.clientX, e.clientY]
      draw()
    }
    const up = () => { view.current.drag = null }
    c.addEventListener('pointerdown', down)
    c.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('resize', draw)
    return () => {
      clearInterval(id)
      c.removeEventListener('pointerdown', down)
      c.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('resize', draw)
    }
  }, [sf, zLabel])

  if (!sf) return null
  const gain = sf.opt.z - sf.cur.z
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1fr_320px]">
      <canvas ref={cv} className="rounded-lg border border-border"
        style={{ width: '100%', height: 470, display: 'block', cursor: 'grab', touchAction: 'none' }} />
      <div className="space-y-2.5">
        <div className="rounded-lg border border-border p-3">
          <div className="mb-1.5 text-[13px] font-semibold text-slate-500">두 축</div>
          <div className="flex justify-between gap-2 py-1 text-[14px]"><span className="text-slate-500">가로</span><b className="text-right">{sf.x_label}</b></div>
          <div className="flex justify-between gap-2 py-1 text-[14px]"><span className="text-slate-500">안쪽</span><b className="text-right">{sf.y_label}</b></div>
        </div>
        <div className="rounded-lg border border-border p-3">
          <div className="mb-1.5 text-[13px] font-semibold text-slate-500">{zLabel}</div>
          <div className="flex justify-between py-1 text-[14px]"><span className="text-slate-500">현재(중앙값)</span><b className="tabular-nums">{sf.cur.z}</b></div>
          <div className="flex justify-between py-1 text-[14px]"><span className="text-slate-500">모델 최적</span><b className="tabular-nums" style={{ color: '#d66a2c' }}>{sf.opt.z}</b></div>
          <div className="flex justify-between py-1 text-[14px]"><span className="text-slate-500">차이</span><b className="tabular-nums">{gain > 0 ? '+' : ''}{gain.toFixed(3)}</b></div>
          <div className="mt-1.5 text-[12.5px] leading-relaxed text-slate-400">최적 조합 = {sf.x_label} {sf.opt.x} · {sf.y_label} {sf.opt.y}</div>
          <div className="mt-1 text-[12.5px] leading-relaxed text-slate-400">
            면의 높이 범위 <b className="tabular-nums text-slate-500">{Math.min(...sf.z.flat()).toFixed(3)} ~ {Math.max(...sf.z.flat()).toFixed(3)}</b></div>
        </div>
      </div>
    </div>
  )
}

function DataTab({ H, S, openBatch, showToast }) {
  const [bl, setBl] = useState(null)        // 배치 목록·변수 목록·정제 단계 축·제조사 원재료·기본 타깃(서버 /api/analysis/batches)
  const [err, setErr] = useState(null)      // 오류 메시지
  const [purpose, setPurpose] = useState('fail')     // 지금 그리는 분석(서버 쪽 이름)
  const [colSearch, setColSearch] = useState('')     // 입력 변수 검색
  const [fr, setFr] = useState(null)                 // fr = 배치 비교 결과(조건·결과의 편차)
  const [busy, setBusy] = useState(false)            // 서버 계산 중인지(버튼 잠금·로딩 표시)
  const [hasRun, setHasRun] = useState(false)        // 사용자가 '분석 실행'을 눌렀는지(자동분석 X)
  const [view, setView] = useState('home')           // 'home'=분석 홈 / 'analysis'=선택된 분석
  const [aKey, setAKey] = useState(null)             // 선택된 분석 키(ANALYSES)
  // 제조사 비교(maker)·정제 단계(purif) 입력·결과
  const [mkMat, setMkMat] = useState('')              // 제조사 비교에서 볼 원재료(제조사가 둘 이상인 것만 — 서버 목록)
  const [mk, setMk] = useState(null)                  // mk = 제조사별 비교 결과
  const [pfAxis, setPfAxis] = useState('')            // 정제 단계의 축 — 품질(분석 지점) / 정제 수지(차수)
  const [pfMetric, setPfMetric] = useState('all')     // 'all' = 그 축의 지표 전부를 한 표로
  const [pfS1, setPfS1] = useState(''); const [pfS2, setPfS2] = useState('')   // 비교할 두 단계
  const [pf, setPf] = useState(null)                  // pf = 정제 단계 결과
  const [ch, setCh] = useState(null)                  // ch = 전후 비교 결과(전 항목 스캔)
  const [preSet, setPreSet] = useState(new Set()); const [postSet, setPostSet] = useState(new Set())  // 전/후 배치 개별 선택
  const [chL1, setChL1] = useState('전체')           // 전후 비교 대상 구분(원재료/공정/품질/결과)
  const [chL2, setChL2] = useState('전체')           // 품질을 고른 경우의 분석 지점
  const [chPick, setChPick] = useState('pre')        // 배치 클릭 시 어느 그룹에 담을지(전/후)
  const [hlMetric, setHlMetric] = useState(''); const [hlPct, setHlPct] = useState(30)   // 높은 쪽·낮은 쪽 비교에서 볼 지표와 상·하위 몇 %
  const [hlMode, setHlMode] = useState('value'); const [hlThr, setHlThr] = useState(''); const [hl, setHl] = useState(null)  // 비교 방식(값 기준/상하위 %) · 기준값 · 결과
  const [pickSet, setPickSet] = useState(new Set())  // 배치 비교 — 고른 배치(시작 순 번호)
  const [hlStats, setHlStats] = useState(null)       // 고른 지표의 분포 미리보기(참고용)
  const [mkCols, setMkCols] = useState(new Set())    // 제조사 비교 — 비교할 지표(1=단일 상세·2+=지표별 표)
  const [mkL1, setMkL1] = useState('전체'); const [mkL2, setMkL2] = useState('전체'); const [mkSearch, setMkSearch] = useState('')   // 제조사 비교의 지표 고르기
  const [excl, setExcl] = useState(new Set())        // 영향 요인에서 빼고 다시 돌릴 변수
  // 계층형 변수 선택 — 범주(원재료/공정/품질/결과) → 묶음(원재료 이름·공정 이름·분석 지점). 서버가 열마다 l1·l2 를 붙여 준다
  const [inL1, setInL1] = useState('전체'); const [inL2, setInL2] = useState('전체')     // 입력 변수 고르기
  const [tgtL1, setTgtL1] = useState('전체'); const [tgtL2, setTgtL2] = useState('전체')   // 타깃 고르기
  const [tgtSel, setTgtSel] = useState(new Set())    // 타깃 다중 선택(비면 tgtMetric 1개) — 2개 이상=다중 타깃 요약
  const [inCols, setInCols] = useState(new Set())    // 선택 입력 변수(비면 원인 후보 전체)
  const [inFrom, setInFrom] = useState(null); const [inTo, setInTo] = useState(null)   // 분석에 쓸 배치 범위(시작 순 번호)
  const [tgtMetric, setTgtMetric] = useState('')     // 타깃 지표 1개(기본 = 수율, 없으면 첫 결과 지표)
  const [tgtSearch, setTgtSearch] = useState('')     // 타깃 변수 검색
  const [tgtFrom, setTgtFrom] = useState(null); const [tgtTo, setTgtTo] = useState(null)   // 타깃 쪽 배치 범위
  const [dr, setDr] = useState(null)                 // dr = 영향 요인 결과
  const [savedN, setSavedN] = useState(0)            // DB에 저장된 분석 리포트 수
  const [saving, setSaving] = useState('')           // 지금 저장 중인 리포트 종류(비면 저장 중 아님)
  useEffect(() => { getAnalysisReports().then(j => setSavedN((j.reports || []).length)).catch(() => {}) }, [])
  // 지금 보고 있는 분석 결과를 서버에 리포트로 저장
  const saveReport = (kind, title, summary, result) => {
    setSaving(kind)
    saveAnalysisReport({ kind, title, summary, result })
      .then(j => { setSaving(''); if (j.ok) { setSavedN(j.count); showToast && showToast('분석 리포트 저장 완료', 'ok', `DB(analysis_reports/)에 ${j.file} 저장 · 총 ${j.count}건`) } })
      .catch(() => { setSaving(''); showToast && showToast('리포트 저장 실패', 'error') })
  }

  // 최초: 배치 목록·변수 목록·기본값만 세팅 — 자동 분석하지 않음(사용자가 선택 후 '분석 실행')
  useEffect(() => {
    getAnalysisBatches().then(lb => {
      if (lb.error) { setErr(lb.error); return }
      setBl(lb)
      setInFrom(lb.min); setInTo(lb.max); setTgtFrom(lb.min); setTgtTo(lb.max)
      const t = (lb.defaults || {}).target || ''
      setTgtMetric(t); setHlMetric(t)
      const ax = ((lb.purif || {}).axes || [])[0]
      if (ax) { setPfAxis(ax.key); const st = ax.stages || []; setPfS1(st[0] ? st[0].key : ''); setPfS2(st.length ? st[st.length - 1].key : '') }
      setMkMat((lb.mats || [])[0] || '')
    }).catch(() => setErr('분석 로드 실패'))
  }, [])
  const colsAll = (bl && bl.relation && bl.relation.all_cols) || []
  const L1S = (bl && bl.relation && bl.relation.l1s) || []
  const l2sFor = l1 => ((bl && bl.relation && bl.relation.l2s) || {})[l1] || []
  const hierPool = (l1, l2) => colsAll.filter(c => l1 === '전체' || (c.l1 === l1 && (l2 === '전체' || c.l2 === l2)))
  const labelOf = key => (colsAll.find(c => c.key === key) || {}).label || key
  const batchOf = num => ((bl && bl.batches) || []).find(b => b.num === num)
  const bname = num => (batchOf(num) || {}).label || `#${num}`
  // 타깃 구분(범주·묶음) 바뀌면 풀 밖 선택 제거 + 단일 타깃 보정
  useEffect(() => { if (!bl) return; const pool = hierPool(tgtL1, tgtL2); const keys = new Set(pool.map(c => c.key)); setTgtSel(prev => new Set([...prev].filter(k => keys.has(k)))); if (pool.length && !pool.some(c => c.key === tgtMetric)) setTgtMetric(pool[0].key) }, [tgtL1, tgtL2, bl])
  // 높은 쪽·낮은 쪽 비교 — 고른 지표의 분포 미리보기(값 기준을 잡을 때 참고). 지표·범위 바뀌면 다시.
  useEffect(() => { if (purpose !== 'hilo' || !bl || !hlMetric) return; let live = true; setHlStats(null); getStats({ metric: hlMetric, from: inFrom, to: inTo }).then(s => { if (!live) return; setHlStats(s)
      if (s && s.median != null) setHlThr(String(s.median)) }).catch(() => {}); return () => { live = false } }, [purpose, hlMetric, inFrom, inTo, bl])

  // ── 실행 — 각 분석의 '분석 실행' 버튼이 부르는 함수 ──
  const runRelation = (exclSet = excl) => {
    const tsel = tgtSel.size ? [...tgtSel] : [tgtMetric]
    const pool = hierPool(inL1, inL2).map(c => c.key).filter(k => !tsel.includes(k) && !exclSet.has(k))
    let cols = (inCols.size ? [...inCols].filter(k => !tsel.includes(k)) : (inL1 === '전체' ? [] : pool)).filter(k => !exclSet.has(k))   // []는 '서버가 원인 후보 전체'
    if (!cols.length && exclSet.size) cols = colsAll.filter(c => c.l1 === '원재료' || c.l1 === '공정').map(c => c.key).filter(k => !tsel.includes(k) && !exclSet.has(k))
    setBusy(true)
    if (tsel.length >= 2)
      return getMulti({ inCols: cols, tgts: tsel, from: inFrom, to: inTo }).then(r => { setDr(r); setHasRun(true) }).finally(() => setBusy(false))
    return getRelation({ inStep: 'all', inCols: cols, inFrom, inTo, tgtStep: 'all', tgtMetric: tsel[0], tgtFrom, tgtTo }).then(r => { setDr(r); setHasRun(true) }).finally(() => setBusy(false))
  }
  const toggleTgt = k => setTgtSel(s => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); if (n.size) setTgtMetric([...n][0]); return n })
  const runMaker = () => { const cols = [...mkCols]; if (!cols.length) return; const metrics = cols.length >= 2 ? cols : []; setBusy(true); return getMaker({ mat: mkMat, metric: cols[0], metrics, from: inFrom, to: inTo }).then(r => { setMk(r); setHasRun(true) }).finally(() => setBusy(false)) }
  const runPurif = () => { setBusy(true); return getPurif({ axis: pfAxis, metric: pfMetric, s1: pfS1, s2: pfS2, from: inFrom, to: inTo }).then(r => { setPf(r); setHasRun(true) }).finally(() => setBusy(false)) }
  const runChange = () => { const cols = chL1 === '전체' ? [] : hierPool(chL1, chL1 === '품질' ? chL2 : '전체').map(c => c.key); setBusy(true); return getChange({ preNums: [...preSet], postNums: [...postSet], cols }).then(r => { setCh(r); setHasRun(true) }).finally(() => setBusy(false)) }
  const runHilo = () => { setBusy(true); return getHilo({ metric: hlMetric, pct: hlPct, thr: hlMode === 'value' ? hlThr : null, from: inFrom, to: inTo }).then(r => { setHl(r); setHasRun(true) }).finally(() => setBusy(false)) }
  const runBatchcause = () => { const nums = [...pickSet]; if (!nums.length) return; setBusy(true); return getFail(bname(nums[0])).then(r => { setFr(r); setHasRun(true) }).finally(() => setBusy(false)) }
  const apply = () => purpose === 'chain' ? runRelation() : purpose === 'batchcause' ? runBatchcause() : purpose === 'maker' ? runMaker() : purpose === 'purif' ? runPurif() : purpose === 'change' ? runChange() : purpose === 'hilo' ? runHilo() : null
  const toggleInCol = c => setInCols(s => { const n = new Set(s); n.has(c) ? n.delete(c) : n.add(c); return n })
  // 칩 공용 스타일(입력=파랑). on = 선택된 상태인지 · tone='gray' = 전후 비교의 '전'
  const chip = (on, tone) => cn('rounded-full px-2 py-0.5 text-[11.5px] font-semibold transition', on ? cn('border border-[var(--line)] text-white', tone === 'gray' ? 'bg-slate-500' : 'bg-primary-600') : 'border border-border bg-white text-slate-600 hover:bg-muted')
  // 배치 범위 — 시작 순 번호를 고르되 화면에는 배치 이름(b = 배치 1개). 숫자 칸은 두 해(25#·26#)가 섞이면 뜻이 없다
  const rangePick = (from, setFrom, to, setTo) => <span className="inline-flex items-center gap-1">
    <select value={from ?? ''} onChange={e => setFrom(+e.target.value)}>{(bl.batches || []).map(b => <option key={b.num} value={b.num}>{b.label}</option>)}</select>
    <span className="text-slate-400">~</span>
    <select value={to ?? ''} onChange={e => setTo(+e.target.value)}>{(bl.batches || []).map(b => <option key={b.num} value={b.num}>{b.label}</option>)}</select></span>
  // 지표를 '어느 범주·어느 지점에서 잰 값인가'로 묶는다 — 품질은 분석 지점 이름으로, 그 외는 범주 이름으로
  const metricGroups = () => {
    const g = {}
    colsAll.forEach(c => { const name = c.l1 === '품질' ? c.l2 : c.l1; (g[name] = g[name] || []).push(c) })
    const order = [...l2sFor('품질'), ...L1S]
    return Object.keys(g).sort((a, b) => { const ia = order.indexOf(a), ib = order.indexOf(b); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) }).map(k => [k, g[k]])
  }
  // 묶음 → 지표 2단 선택기. 묶음을 바꾸면 그 묶음의 첫 지표로 자동 이동한다
  const stagePicker = (value, onChange) => {
    const groups = metricGroups()
    const cur = groups.find(([, cs]) => cs.some(c => c.key === value)) || groups[0] || ['', []]
    return <>
      <select value={cur[0]} onChange={e => { const g = groups.find(x => x[0] === e.target.value); if (g && g[1][0]) onChange(g[1][0].key) }}>
        {groups.map(([n]) => <option key={n} value={n}>{n}</option>)}
      </select>
      <select value={value} onChange={e => onChange(e.target.value)}>
        {cur[1].map(c => <option key={c.key} value={c.key}>{c.label.replace(cur[0] + ' ', '')}</option>)}
      </select>
    </>
  }
  // 공용 지표 선택기 — 범주 → 묶음 → 지표 칩(다중/단일)
  const catPicker = ({ sel, setSel, l1, setL1, l2, setL2, search, setSearch, single = false, exclude = null }) => {
    const pool = hierPool(l1, l2).filter(c => c.key !== exclude)
    const shown = pool.filter(c => search ? (c.label + c.key).toLowerCase().includes(search.toLowerCase()) : true)
    const toggle = k => single ? setSel(new Set([k])) : setSel(s => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n })
    return <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5"><span className="w-9 shrink-0 text-[11.5px] font-bold text-slate-400">구분</span>
        <button onClick={() => { setL1('전체'); setL2('전체') }} className={chip(l1 === '전체')}>전체</button>
        {L1S.map(l => <button key={l} onClick={() => { setL1(l); setL2('전체') }} className={chip(l1 === l)}>{l}</button>)}
        </div>
      {l1 !== '전체' && <div className="flex flex-wrap items-center gap-1.5"><span className="w-9 shrink-0 text-[11.5px] font-bold text-slate-400">묶음</span>
        <button onClick={() => setL2('전체')} className={chip(l2 === '전체')}>전체</button>
        {l2sFor(l1).map(l => <button key={l} onClick={() => setL2(l)} className={chip(l2 === l)}>{l}</button>)}</div>}
      <div className="flex flex-wrap items-center gap-1.5"><span className="w-9 shrink-0 text-[11.5px] font-bold text-slate-400">지표</span>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="지표 검색" className="min-w-[200px] flex-1 rounded-lg border border-border bg-white px-2.5 py-1 text-[12.5px]" /></div>
      <div className="flex flex-wrap items-center gap-1 pl-[42px]">
        {!single && (() => { const vis = shown.slice(0, CHIP_MAX).map(c => c.key), allOn = vis.length > 0 && vis.every(k => sel.has(k))
          return <button onClick={() => setSel(allOn ? new Set() : new Set(vis))}
            className={cn('rounded px-1.5 py-0.5 text-[11px] font-bold ring-1 transition',
              allOn ? 'bg-primary-600 text-white ring-primary-600' : 'text-primary-700 ring-primary-300 hover:bg-primary-50')}>{allOn ? '전체 해제' : '전체 선택'}</button> })()}
        {shown.slice(0, CHIP_MAX).map(c => { const on = sel.has(c.key)
          return <button key={c.key} onClick={() => toggle(c.key)} title={c.n != null ? `값이 있는 배치 ${c.n}개` : ''} className={cn('rounded px-1.5 py-0.5 text-[11px] font-medium transition', on ? 'bg-primary-600 text-white' : 'border border-border bg-white text-slate-600 hover:bg-muted')}>{c.label}</button> })}
        {shown.length > CHIP_MAX && <span className="text-[11px] text-slate-500">외 {shown.length - CHIP_MAX}개</span>}
        {shown.length === 0 && <span className="text-[11px] text-slate-400">해당 구분에 지표 없음</span>}
      </div>
    </div>
  }

  // 카드를 눌러 분석을 고르면 — 그 분석 화면으로 전환하고 이전 결과·선택을 전부 비운다(k = 분석 키)
  const pick = k => { const a = ANALYSES[k] || {}; setAKey(k); setView('analysis'); setPurpose(a.purpose || 'fail'); setHasRun(false); setDr(null); setFr(null); setMk(null); setPf(null); setCh(null); setHl(null); setExcl(new Set()); setPreSet(new Set()); setPostSet(new Set()); setMkCols(new Set()); setPickSet(new Set()) }
  const show = s => aKey === 'effect' ? s === purpose : (ANALYSES[aKey]?.secs || []).includes(s)

  if (err) return <div className="card" style={{ color: 'var(--bad)' }}>데이터 분석 비활성 — {err}</div>   // 서버 쪽 분석 기능이 꺼져 있으면(scikit-learn 없음) 안내만
  if (!bl) return <div className="card hint">배치 데이터 불러오는 중…</div>

  // ── 분석 홈 — 카드 다섯 ──
  if (view === 'home') {
    return (
      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-slate-500">
          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">데이터 분석</span>
          <span className="text-[11.5px] text-slate-400">배치 {bl.n}개 · 변수 {bl.n_cols}개{bl.note ? ` · ${bl.note}` : ''}</span>
          {savedN > 0 && <span className="ml-auto rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600"><Save className="inline size-3 shrink-0 align-[-0.1em]" aria-hidden="true" /> 저장된 리포트 {savedN}건 (DB)</span>}
        </div>
        <div className="col-span-12 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {/* 카드 하나 = 질문 하나(k = 분석 키, label = 이름, q = 질문, icon) */}
          {ACARDS.map(([k, label, q, Icon]) => (
            <button key={k} onClick={() => pick(k)} className="an-card group relative flex flex-col gap-1.5 rounded-xl border border-border bg-surface p-3.5 text-left">
              <div className="flex items-center gap-2">
                <span className="grid size-8 shrink-0 place-items-center rounded-[3px] text-[var(--accent-ink)]" style={{ background: `color-mix(in srgb, ${VOLT} 12%, transparent)` }}><Icon className="size-4" aria-hidden="true" /></span>
                <span className="font-display text-[16px] text-slate-800">{label}</span>
                <span className="ml-auto text-[15px] text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-slate-500">›</span>
              </div>
              <div className="text-[12px] leading-snug text-slate-500">{q}</div>
            </button>))}
        </div>
      </div>
    )
  }
  // ── ① 결론 먼저 — 분석별 결과를 쉬운 한 문장으로 ──
  const conclusion = (() => {
    if (!hasRun) return null
    if (purpose === 'chain' && dr && !dr.error && dr.multi) return { text: dr.conclusion, sub: `신뢰도 ${dr.trust} · 분석 배치 ${dr.n}개 · 타깃 ${dr.tgt_results.length}개` }
    if (purpose === 'chain' && dr && !dr.error && dr.paired) {
      const f0 = (dr.paired.features || [])[0]
      // 짝지은 배치가 모자라면 변수 목록이 비는데 — 빈 카드만 두면 고장으로 읽힌다. 서버의 안내문을 결론 자리에 그대로
      if (!f0) return { text: dr.paired.note || '입력 변수와 타깃 값이 함께 있는 배치가 부족합니다.', sub: `분석 배치 ${dr.paired.n}개` }
      const trust = dr.paired.r2 == null ? '참고' : dr.paired.r2 >= 0.6 ? '높음' : dr.paired.r2 >= 0.3 ? '보통' : '낮음'
      // 결론은 보정을 넘은 것만 말한다 — 중요도 1위가 '우연 가능'인데 '영향이 가장 큼'이라 적으면 바로 아래 배지·설명력 판정과 다른 말을 한다
      if (f0.confirmed === false) return { text: <><b>{dr.tgt_metric_label}</b>을(를) 움직이는 뚜렷한 요인을 찾지 못했습니다 — 중요도 1위 <b className="text-primary-700">{f0.label}</b>도 우연일 수 있습니다.</>, sub: `신뢰도 ${trust} · 분석 배치 ${dr.paired.n}개` }
      return { text: <><b className="text-primary-700">{f0.label}</b>이(가) <b>{dr.tgt_metric_label}</b>에 영향이 가장 큼. {f0.label}이(가) 높을수록 {dr.tgt_metric_label}이(가) <b className="text-primary-700">{f0.corr > 0 ? '높아지는' : '낮아지는'}</b> 경향.</>, sub: `신뢰도 ${trust} · 분석 배치 ${dr.paired.n}개` }
    }
    if (purpose === 'batchcause' && fr && !fr.error) {
      const d0 = fr.drivers[0]
      return { text: <><b>{fr.batch}</b>{fr.rework ? ' (재처리)' : ''} — {fr.bad.length
          ? <>나쁜 쪽으로 벗어난 결과 <b className="text-rose-600">{fr.bad.map(b => b.label).join(' · ')}</b>.</>
          : <>결과가 다른 배치와 비슷함.</>}{d0 && <> 평소와 가장 다른 조건은 <b className="text-primary-700">{d0.label}</b>(평소 {d0.mean} → {d0.value}, {d0.z > 0 ? '+' : ''}{d0.z}σ).</>}</>,
        sub: `다른 배치 ${fr.n_other}개와 비교` }
    }
    if (purpose === 'maker' && mk && !mk.error) return { text: mk.conclusion, sub: `신뢰도 ${mk.trust} · 분석 배치 ${mk.n}개${mk.multi ? '' : ` (제조사 혼합 ${mk.n_mixed}개)`}` }
    if (purpose === 'purif' && pf && !pf.error) return { text: pf.conclusion, sub: `신뢰도 ${pf.trust} · 분석 배치 ${pf.n}개` }
    if (purpose === 'change' && ch && !ch.error) return { text: ch.conclusion, sub: `신뢰도 ${ch.trust} · 전 ${ch.nA}개 vs 후 ${ch.nB}개 · 항목 ${ch.n_sig + ch.n_other}개 스캔` }
    if (purpose === 'hilo' && hl && !hl.error) return { text: hl.conclusion, sub: `신뢰도 ${hl.trust} · ${hl.split.mode === 'value' ? `기준 ${hl.split.thr} — 초과 ${hl.nHi}개 vs 이하 ${hl.nLo}개` : `상위 ${hl.pct}% ${hl.nHi}개 vs 하위 ${hl.pct}% ${hl.nLo}개`}` }
    return null
  })()
  const batchChip = (b, on, onClick, tone) => <button key={b.num} onClick={onClick} title={b.rework ? '재처리·블렌딩 배치(합성 기록 없음)' : ''}
    className={cn('rounded px-1.5 py-0.5 text-[11px] font-semibold tabular-nums transition', on ? (tone === 'gray' ? 'bg-slate-500 text-white' : 'bg-primary-600 text-white') : cn('border border-border bg-white hover:bg-muted', b.rework ? 'text-slate-400' : 'text-slate-600'))}>{b.label}</button>
  const pfAxes = (bl.purif && bl.purif.axes) || []
  const pfAx = pfAxes.find(a => a.key === pfAxis) || pfAxes[0]

  return (
    <div className="grid grid-cols-12 gap-4">
      {/* ── 분석 홈 복귀 + 현재 분석 ── */}
      <div className="col-span-12 flex items-center gap-2">
        <button onClick={() => setView('home')} className="btn sm">← 분석 홈</button>
        <span className="text-[12.5px] font-semibold text-slate-500">{ALABEL[aKey] || ''}</span>
        {savedN > 0 && <span className="ml-auto rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600"><Save className="inline size-3 shrink-0 align-[-0.1em]" aria-hidden="true" /> 저장된 리포트 {savedN}건 (DB)</span>}
      </div>
      {/* ── 분석 조건 ── */}
      <Card className="col-span-12">
        <CardHeader title={ALABEL[aKey] || '분석 조건'} />
        <CardBody className="space-y-3 py-3">
          {/* 영향 요인의 두 모드 — 같은 질문을 다른 방법으로: 연속 모델(중요도·계수) / 높은 쪽·낮은 쪽 비교 */}
          {aKey === 'effect' && <div className="flex items-center gap-1.5">
            {[['chain', '무엇이 좌우하나 (모델)'], ['hilo', '높은 배치 vs 낮은 배치']].map(([k, l]) =>
              <button key={k} onClick={() => { if (purpose !== k) { setPurpose(k); setHasRun(false); setDr(null); setHl(null) } }}
                className={cn('rounded-lg px-3 py-1.5 text-[12px] font-bold transition', purpose === k ? 'bg-primary-600 text-white' : 'border border-border bg-white text-slate-600 hover:bg-muted')}>{l}</button>)}
          </div>}
          {purpose === 'batchcause' ? <div className="space-y-2 border-t border-border pt-2.5">
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <span className="font-bold text-slate-600">배치:</span>
              <span className="rounded-md px-2 py-0.5 text-[11px] font-semibold" style={{ background: `color-mix(in srgb, ${VOLT} 22%, transparent)`, color: 'var(--ink)' }}>{pickSet.size ? bname([...pickSet][0]) : '배치 미선택'}</span>
              <button className="btn primary ml-auto" onClick={apply} disabled={busy || pickSet.size !== 1}>{busy ? '분석 중…' : '비교'}</button>
            </div>
            <div className="flex max-h-[92px] flex-wrap gap-1 overflow-auto rounded-lg border border-border bg-surface p-2">
              {bl.batches.map(b => batchChip(b, pickSet.has(b.num), () => setPickSet(new Set([b.num]))))}
            </div>
          </div> : purpose === 'chain' ? <div className="space-y-3 border-t border-border pt-3">
            {/* ── 입력 변수(A) ── */}
            <div className="rounded-xl border border-primary-200 bg-primary-50/40 p-3">
              <div className="mb-2 flex items-center gap-2"><span className="grid size-5 place-items-center rounded bg-primary-600 text-[10.5px] font-bold text-white">A</span><b className="text-[13px] font-bold text-primary-700">입력 변수</b><span className="text-[11px] text-slate-500">안 고르면 원재료·공정 전부</span></div>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5"><span className="w-9 shrink-0 text-[11.5px] font-bold text-slate-400">구분</span>
                  <button onClick={() => { setInL1('전체'); setInL2('전체'); setInCols(new Set()) }} className={chip(inL1 === '전체')}>전체</button>
                  {L1S.map(l => <button key={l} onClick={() => { setInL1(l); setInL2('전체'); setInCols(new Set()) }} className={chip(inL1 === l)}>{l}</button>)}</div>
                {inL1 !== '전체' && <div className="flex flex-wrap items-center gap-1.5"><span className="w-9 shrink-0 text-[11.5px] font-bold text-slate-400">묶음</span>
                  <button onClick={() => { setInL2('전체'); setInCols(new Set()) }} className={chip(inL2 === '전체')}>전체</button>
                  {l2sFor(inL1).map(l => <button key={l} onClick={() => { setInL2(l); setInCols(new Set()) }} className={chip(inL2 === l)}>{l}</button>)}</div>}
                <div className="flex flex-wrap items-center gap-1.5"><span className="w-9 shrink-0 text-[11.5px] font-bold text-slate-400">변수</span>
                  <input value={colSearch} onChange={e => setColSearch(e.target.value)} placeholder="변수 검색" className="min-w-[220px] flex-1 rounded-lg border border-border bg-white px-2.5 py-1 text-[12.5px]" />
                  {inCols.size > 0 && <button className="btn sm" onClick={() => setInCols(new Set())}>선택 해제</button>}</div>
                {(() => {
                  const pool = hierPool(inL1, inL2).filter(c => c.key !== tgtMetric && (colSearch ? (c.label + c.key).toLowerCase().includes(colSearch.toLowerCase()) : true))
                  return <div className="flex flex-wrap items-center gap-1 pl-[42px]">
                    {(() => { const vis = pool.slice(0, CHIP_MAX).map(c => c.key), allOn = vis.length > 0 && vis.every(k => inCols.has(k))
                      return <button onClick={() => setInCols(allOn ? new Set() : new Set(vis))}
                        className={cn('rounded px-1.5 py-0.5 text-[11px] font-bold ring-1 transition',
                          allOn ? 'bg-primary-600 text-white ring-primary-600' : 'text-primary-700 ring-primary-300 hover:bg-primary-50')}>{allOn ? '전체 해제' : '전체 선택'}</button> })()}
                    {pool.slice(0, CHIP_MAX).map(c => { const on = inCols.has(c.key)
                      return <button key={c.key} onClick={() => toggleInCol(c.key)} title={c.n != null ? `값이 있는 배치 ${c.n}개` : ''} className={cn('rounded px-1.5 py-0.5 text-[11px] font-medium transition', on ? 'bg-primary-600 text-white' : 'border border-border bg-white text-slate-600 hover:bg-muted')}>{c.label}</button> })}
                    {pool.length > CHIP_MAX && <span className="text-[11px] text-slate-500">외 {pool.length - CHIP_MAX}개</span>}
                  </div>
                })()}
                <div className="flex items-center gap-1.5 text-[12.5px]"><span className="w-9 shrink-0 font-bold text-slate-400">배치</span>{rangePick(inFrom, setInFrom, inTo, setInTo)}</div>
              </div>
            </div>
            {/* ── 타깃 지표(B) ── */}
            <div className="rounded-xl border border-primary-200 bg-primary-50/40 p-3">
              <div className="mb-2 flex items-center gap-2"><span className="grid size-5 place-items-center rounded bg-primary-600 text-[10.5px] font-bold text-white">B</span><b className="text-[13px] font-bold text-primary-700">타깃 지표</b></div>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5"><span className="w-9 shrink-0 text-[11.5px] font-bold text-slate-400">구분</span>
                  <button onClick={() => { setTgtL1('전체'); setTgtL2('전체') }} className={chip(tgtL1 === '전체')}>전체</button>
                  {L1S.map(l => <button key={l} onClick={() => { setTgtL1(l); setTgtL2('전체') }} className={chip(tgtL1 === l)}>{l}</button>)}</div>
                {tgtL1 !== '전체' && <div className="flex flex-wrap items-center gap-1.5"><span className="w-9 shrink-0 text-[11.5px] font-bold text-slate-400">묶음</span>
                  <button onClick={() => setTgtL2('전체')} className={chip(tgtL2 === '전체')}>전체</button>
                  {l2sFor(tgtL1).map(l => <button key={l} onClick={() => setTgtL2(l)} className={chip(tgtL2 === l)}>{l}</button>)}</div>}
                <div className="flex flex-wrap items-center gap-1.5"><span className="w-9 shrink-0 text-[11.5px] font-bold text-slate-400">변수</span>
                  <input value={tgtSearch} onChange={e => setTgtSearch(e.target.value)} placeholder="타깃 변수 검색" className="min-w-[220px] flex-1 rounded-lg border border-border bg-white px-2.5 py-1 text-[12.5px]" />
                  <span className="text-[11px] font-semibold text-primary-700">{tgtSel.size >= 2 ? '다중 요약' : `선택: ${labelOf([...tgtSel][0] || tgtMetric) || '없음'}`}</span>
                  {tgtSel.size > 0 && <button className="btn sm" onClick={() => setTgtSel(new Set())}>해제</button>}</div>
                {(() => {
                  const pool = hierPool(tgtL1, tgtL2).filter(c => tgtSearch ? (c.label + c.key).toLowerCase().includes(tgtSearch.toLowerCase()) : true)
                  return <div className="flex flex-wrap items-center gap-1 pl-[42px]">
                    {pool.slice(0, CHIP_MAX).map(c => { const on = tgtSel.size ? tgtSel.has(c.key) : c.key === tgtMetric
                      return <button key={c.key} onClick={() => toggleTgt(c.key)} title={c.n != null ? `값이 있는 배치 ${c.n}개` : ''} className={cn('rounded px-1.5 py-0.5 text-[11px] font-medium transition', on ? 'bg-primary-600 text-white' : 'border border-border bg-white text-slate-600 hover:bg-muted')}>{c.label}</button> })}
                    {pool.length > CHIP_MAX && <span className="text-[11px] text-slate-500">외 {pool.length - CHIP_MAX}개</span>}
                  </div>
                })()}
                <div className="flex items-center gap-1.5 text-[12.5px]"><span className="w-9 shrink-0 font-bold text-slate-400">배치</span>{rangePick(tgtFrom, setTgtFrom, tgtTo, setTgtTo)}</div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500"><button className="btn primary" onClick={apply} disabled={busy}>{busy ? '분석 중…' : '분석 실행'}</button></div>
          </div> : purpose === 'maker' ? <div className="space-y-2.5 border-t border-border pt-2.5">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              {/* 제조사가 둘 이상인 원재료만 고를 수 있다(m = 원재료 하나) — 한 곳뿐이면 비교할 것이 없다 */}
              <label className="text-[12.5px]"><b className="whitespace-nowrap font-bold text-slate-600">기준 원재료</b> <select value={mkMat} onChange={e => setMkMat(e.target.value)}>{(bl.mats || []).map(m => <option key={m} value={m}>{m}</option>)}</select></label>
              <label className="text-[12.5px]">배치 범위 {rangePick(inFrom, setInFrom, inTo, setInTo)}</label>
              <button className="btn primary" onClick={apply} disabled={busy || mkCols.size === 0 || !mkMat}>{busy ? '분석 중…' : '분석 실행'}</button>
              {!(bl.mats || []).length && <span className="text-[11px] text-amber-700">제조사가 둘 이상인 원재료 없음 — 창고 › 원재료 투입의 Lot 으로 제조사를 읽습니다</span>}
            </div>
            <div className="rounded-xl border border-primary-200 bg-primary-50/40 p-3">
              <div className="mb-2 flex items-center gap-2"><b className="text-[12.5px] font-bold text-primary-700">비교할 지표</b></div>
              {catPicker({ sel: mkCols, setSel: setMkCols, l1: mkL1, setL1: setMkL1, l2: mkL2, setL2: setMkL2, search: mkSearch, setSearch: setMkSearch })}
            </div>
          </div> : purpose === 'purif' ? <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border pt-2.5">
            {!pfAx ? <span className="text-[12px] text-slate-500">단계별로 잰 값이 없음 — 품질 엑셀(분류별 분석값)이나 정제 무게수지가 들어오면 열립니다</span> : <>
              {/* 축이 둘(품질 분석 지점 / 정제 수지 차수)이면 고른다. 축을 바꾸면 단계·지표를 그 축의 것으로 */}
              {pfAxes.length > 1 && <label className="text-[12.5px]"><b className="whitespace-nowrap font-bold text-slate-600">무엇을</b> <select value={pfAx.key} onChange={e => { const ax = pfAxes.find(a => a.key === e.target.value); if (!ax) return; setPfAxis(ax.key); setPfMetric('all'); setPfS1(ax.stages[0].key); setPfS2(ax.stages[ax.stages.length - 1].key) }}>{pfAxes.map(a => <option key={a.key} value={a.key}>{a.label}</option>)}</select></label>}
              <label className="text-[12.5px]"><b className="whitespace-nowrap font-bold text-slate-600">지표</b> <select value={pfMetric} onChange={e => setPfMetric(e.target.value)}>
                <option value="all">전체 지표 (요약)</option>
                {(pfAx.metrics || []).map(m => <option key={m.key} value={m.key}>{m.label}</option>)}</select></label>
              {/* 시작 단계는 마지막을 뺀 것, 끝 단계는 시작 뒤의 것만(앞→뒤 순서 보장) */}
              {(() => { const st = pfAx.stages || []; const i1 = Math.max(0, st.findIndex(s => s.key === pfS1))
                return <label className="text-[12.5px]"><b className="whitespace-nowrap font-bold text-slate-600">구간</b> <select value={pfS1} onChange={e => { const v = e.target.value; setPfS1(v); const i = st.findIndex(s => s.key === v); if (st.findIndex(s => s.key === pfS2) <= i) setPfS2(st[Math.min(i + 1, st.length - 1)].key) }}>{st.slice(0, -1).map(s => <option key={s.key} value={s.key}>{s.label}</option>)}</select> → <select value={pfS2} onChange={e => setPfS2(e.target.value)}>{st.slice(i1 + 1).map(s => <option key={s.key} value={s.key}>{s.label}</option>)}</select></label> })()}
              <label className="text-[12.5px]">배치 범위 {rangePick(inFrom, setInFrom, inTo, setInTo)}</label>
              <button className="btn primary" onClick={apply} disabled={busy}>{busy ? '분석 중…' : '분석 실행'}</button></>}
          </div> : purpose === 'change' ? <div className="space-y-2 border-t border-border pt-2.5">
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <span className="font-bold text-slate-600">배치 클릭 → 담기:</span>
              <button onClick={() => setChPick('pre')} className={chip(chPick === 'pre', 'gray')}>전 ({preSet.size})</button>
              <button onClick={() => setChPick('post')} className={chip(chPick === 'post')}>후 ({postSet.size})</button>
              <button className="btn sm" onClick={() => { setPreSet(new Set()); setPostSet(new Set()) }}>모두 해제</button>
            </div>
            <div className="flex max-h-[92px] flex-wrap gap-1 overflow-auto rounded-lg border border-border bg-surface p-2">
              {/* '전체' — 지금 담기 대상 그룹에, 반대 그룹에 담긴 것 말고 전부 */}
              <button onClick={() => { const other = chPick === 'pre' ? postSet : preSet
                const rest = new Set(bl.batches.map(b => b.num).filter(n => !other.has(n)))
                ;(chPick === 'pre' ? setPreSet : setPostSet)(rest) }}
                className="rounded px-1.5 py-0.5 text-[11px] font-bold text-primary-700 ring-1 ring-primary-300 transition hover:bg-primary-50">전체</button>
              {bl.batches.map(b => { const inPre = preSet.has(b.num), inPost = postSet.has(b.num)
                return batchChip(b, inPre || inPost, () => { const grp = chPick === 'post' ? 'post' : 'pre'; const Z = grp === 'pre' ? [preSet, setPreSet, postSet, setPostSet] : [postSet, setPostSet, preSet, setPreSet]; const [cur, setCur, other, setOther] = Z; const n = new Set(cur); if (n.has(b.num)) n.delete(b.num); else { n.add(b.num); if (other.has(b.num)) { const o = new Set(other); o.delete(b.num); setOther(o) } } setCur(n) }, inPre ? 'gray' : '') })}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="text-[11.5px]"><span className="mr-1 inline-block size-2.5 rounded-sm bg-slate-500 align-middle"></span>전 {preSet.size}개 · <span className="mx-1 inline-block size-2.5 rounded-sm bg-primary-600 align-middle"></span>후 {postSet.size}개</span>
              <span className="inline-flex items-center gap-1.5 text-[12px]"><b className="whitespace-nowrap font-bold text-slate-600">비교 대상</b>
                <button onClick={() => { setChL1('전체'); setChL2('전체') }} className={chip(chL1 === '전체')}>전체</button>
                {L1S.map(l => <button key={l} onClick={() => { setChL1(l); setChL2('전체') }} className={chip(chL1 === l)}>{l}</button>)}</span>
              {/* 품질은 분석 지점마다 같은 이름의 값이 따로 있으므로 어느 지점인지까지 고른다 */}
              {chL1 === '품질' && <span className="inline-flex items-center gap-1.5 text-[12px]"><b className="whitespace-nowrap font-bold text-slate-600">지점</b>
                <button onClick={() => setChL2('전체')} className={chip(chL2 === '전체')}>전체</button>
                {l2sFor('품질').map(l => <button key={l} onClick={() => setChL2(l)} className={chip(chL2 === l)}>{l}</button>)}</span>}
              <button className="btn primary" onClick={apply} disabled={busy || postSet.size < 3 || preSet.size < 3}>{busy ? '분석 중…' : '분석 실행'}</button>
              {(postSet.size < 3 || preSet.size < 3) && <span className="text-[11px] font-semibold text-amber-600">전·후 각 3개 이상 필요 (전 {preSet.size}·후 {postSet.size})</span>}
            </div>
          </div> : purpose === 'hilo' ? <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border pt-2.5">
            <label className="inline-flex items-center gap-1.5 text-[12.5px]"><b className="whitespace-nowrap font-bold text-slate-600">지표</b>
              {stagePicker(hlMetric, setHlMetric)}</label>
            <span className="inline-flex items-center gap-1.5 text-[12.5px]"><b className="whitespace-nowrap font-bold text-slate-600">기준</b>
              <button onClick={() => setHlMode('value')} className={chip(hlMode === 'value')}>값 지정</button>
              <button onClick={() => setHlMode('pct')} className={chip(hlMode === 'pct')}>상·하위 %</button></span>
            {hlMode === 'value'
              ? <label className="text-[12.5px]">이 값 <input type="number" step="any" value={hlThr} onChange={e => setHlThr(e.target.value)} className="rounded border border-border px-1.5 py-0.5" style={{ width: 70 }} /> <b>초과=높음 / 이하=낮음</b></label>
              : <label className="text-[12.5px]"><select value={hlPct} onChange={e => setHlPct(+e.target.value)}>{[20, 25, 30, 40].map(p => <option key={p} value={p}>각 {p}%</option>)}</select></label>}
            <label className="text-[12.5px]">배치 범위 {rangePick(inFrom, setInFrom, inTo, setInTo)}</label>
            <button className="btn primary" onClick={apply} disabled={busy || (hlMode === 'value' && hlThr === '')}>{busy ? '분석 중…' : '분석 실행'}</button>
            {/* ── 지표 분포 참고 — 값 기준을 잡을 때 실제 데이터를 보면서 정하도록 ── */}
            <div className="w-full">{hlStats && !hlStats.error && (() => {
              const s = hlStats, span = Math.max(s.max - s.min, 1e-9), mx = Math.max(...s.hist.map(h => h.c), 1)
              const thr = hlMode === 'value' && hlThr !== '' ? parseFloat(hlThr) : null
              const pos = thr != null ? Math.min(100, Math.max(0, (thr - s.min) / span * 100)) : null
              let loN = 0, hiN = 0; if (thr != null) s.hist.forEach(h => { ((h.x0 + h.x1) / 2 <= thr ? (loN += h.c) : (hiN += h.c)) })
              const fill = [['최소', s.min], ['Q1', s.q1], ['중앙값', s.median], ['Q3', s.q3], ['최대', s.max]]
              return <div className="tile mt-1 rounded-lg border border-border bg-surface px-3 py-2">
                <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px]">
                  <b className="text-slate-600">{s.label} 분포</b><span className="text-slate-400">배치 {s.n}개 · {s.better === 'low' ? '낮을수록 좋음' : s.better === 'high' ? '높을수록 좋음' : '방향 없음'}</span>
                  <span className="text-slate-500">범위 <b className="tabular-nums text-slate-700">{s.min} ~ {s.max}</b></span>
                  <span className="text-slate-500">평균 <b className="tabular-nums text-slate-700">{s.mean}</b> · 중앙값 <b className="tabular-nums text-slate-700">{s.median}</b> · Q1 {s.q1} · Q3 {s.q3}</span>
                </div>
                <div className="relative h-[46px]">
                  <div className="flex h-full items-end gap-px">{s.hist.map((h, i) => { const mid = (h.x0 + h.x1) / 2
                    const col = thr != null ? (mid <= thr ? V.C.planBar : 'var(--blue)') : V.C.planBar
                    return <div key={i} title={`${h.x0}~${h.x1}: ${h.c}개`} className="flex-1 rounded-t-sm" style={{ height: Math.max(2, h.c / mx * 44), background: col }} /> })}</div>
                  {pos != null && <div className="absolute inset-y-0" style={{ left: pos + '%' }}><div className="h-full w-px bg-rose-500" /><span className="absolute -top-0.5 left-0.5 whitespace-nowrap text-[9.5px] font-bold text-rose-600">기준 {hlThr}</span></div>}
                </div>
                {hlMode === 'value' && <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px]">
                  <span className="text-slate-400">빠른 입력:</span>
                  {fill.map(([lb, v]) => <button key={lb} onClick={() => setHlThr(String(v))} className="rounded border border-border bg-white px-1.5 py-0.5 font-semibold text-slate-600 hover:bg-muted">{lb} {v}</button>)}
                  {thr != null && <span className="ml-1 text-slate-500"><b className="text-slate-700">높음 {hiN}개 · 낮음 {loN}개</b></span>}
                </div>}
              </div>
            })()}{hlStats === null && <div className="mt-1 text-[11px] text-slate-400">분포 불러오는 중…</div>}</div>
          </div> : null}
        </CardBody>
      </Card>

      {/* 아직 '분석 실행'을 안 눌렀거나, 고른 분석의 결과가 아직 없으면 안내문만 */}
      {!hasRun || (purpose === 'chain' && !dr) || (purpose === 'batchcause' && !fr) || (purpose === 'maker' && !mk) || (purpose === 'purif' && !pf) || (purpose === 'change' && !ch) || (purpose === 'hilo' && !hl) ? <div className="col-span-12 card hint">분석 결과 없음</div> : <>
      {/* ── ① 결론 먼저 — 쉬운 문장 + 신뢰도 ── */}
      {conclusion && <div className={cn('col-span-12 flex flex-wrap items-start gap-4 rounded-xl border border-primary-200 bg-primary-50/60 px-4 py-3.5',
        purpose === 'chain' && dr && !dr.error && !dr.multi && 'lg:col-span-5')}>
        <div className="min-w-0">
          <div className="text-[10.5px] font-extrabold tracking-wide text-primary-400">① 결론</div>
          <div className="mt-1 text-[15.5px] font-bold leading-relaxed text-slate-800">
            {typeof conclusion.text === 'string'
              ? conclusion.text.split(/(?<=\.)\s+(?=[가-힣A-Za-z])/).filter(Boolean).map((ln, i) => <div key={i}>{ln}</div>)
              : conclusion.text}
          </div>
          {conclusion.sub && <span className="mt-1.5 inline-block rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">✓ {conclusion.sub}</span>}
          {purpose === 'chain' && dr && !dr.error && !dr.multi && <RelationTrust dr={dr} />}
          {purpose === 'chain' && dr && !dr.error && !dr.multi && <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-primary-200/70 pt-2.5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[12px] font-bold text-primary-800"><Link2 className="inline size-3.5 shrink-0 align-[-0.15em]" aria-hidden="true" /> 입력 {dr.in_label}({dr.in_cols.length}개) → 타깃 {dr.tgt_metric_label}
                {!dr.same_batches && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-bold text-amber-700">입력·타깃 배치 범위 다름</span>}</div>
              <div className="mt-0.5 text-[11px] text-slate-600">입력 A {dr.aFromLabel}~{dr.aToLabel}({dr.group.nA}) · 타깃 B {dr.bFromLabel}~{dr.bToLabel}({dr.group.nB}) · 짝지은 배치 <b>{dr.paired.n}개</b></div>
            </div>
            <button onClick={() => saveReport('영향 요인', `${dr.in_label}→${dr.tgt_metric_label}`, `배치 ${dr.paired.n}개${dr.paired.r2 != null ? ` · R²=${dr.paired.r2}` : ''} · 상위 ${(dr.paired.features[0] || {}).label || '-'}`, dr)} disabled={saving === '영향 요인'}
              className="shrink-0 rounded-lg bg-slate-800 px-3 py-1.5 text-[12px] font-semibold text-white transition hover:bg-slate-900 disabled:opacity-50" title="이 분석 결과를 DB(analysis_reports/)에 저장">
              {saving === '영향 요인' ? '저장 중…' : <><Save className="inline size-3.5 shrink-0 align-[-0.15em]" aria-hidden="true" /> 리포트 저장 (DB)</>}</button>
          </div>}
        </div>
        {/* 배치 하나를 비교한 결과라면 그 배치 리포트를 결론 옆에서 바로 연다 */}
        {purpose === 'batchcause' && fr && !fr.error && H && !V.batchData(H, S, fr.batch, null) &&
          <div className="shrink-0 rounded-lg border border-dashed border-border px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
            <b className="text-[12px] text-foreground">배치 리포트 없음</b> · 스케줄 밖 배치
          </div>}
        {purpose === 'batchcause' && fr && !fr.error && H && V.batchData(H, S, fr.batch, null) &&
          <button onClick={() => openBatch(fr.batch)} className="shrink-0 rounded-lg border border-primary-300 bg-white px-3 py-2 text-left transition hover:border-primary-500 hover:bg-primary-50">
            <span className="block text-[12.5px] font-bold text-primary-800"><ClipboardList className="inline size-3.5 shrink-0 align-[-0.15em]" aria-hidden="true" /> {fr.batch} 배치 리포트</span>
          </button>}
      </div>}
      {/* ── 영향 요인 결과 — 오류 / 타깃 여러 개 요약표 / 타깃 1개 상세 ── */}
      {show('chain') && (dr && dr.error
        ? <div className="col-span-12 card hint" style={{ color: 'var(--bad)' }}>{dr.error}</div>
        : dr && dr.multi ? <>
          <Card className="col-span-12">
            <CardHeader title={`② 타깃별 영향 변수 TOP (타깃 ${dr.tgt_results.length}개)`} />
            <CardBody className="py-2"><table className="t" style={{ fontSize: 12 }}>
              <thead><tr><th style={{ textAlign: 'left' }}>타깃</th><th>배치</th><th>R²</th><th style={{ textAlign: 'left' }}>영향 TOP3 (r=상관)</th></tr></thead>
              <tbody>{dr.tgt_results.map(t => <tr key={t.tgt}>
                <td style={{ textAlign: 'left', fontWeight: 700 }}>{t.label}</td>
                <td className="tabular-nums">{t.n}</td>
                <td className="tabular-nums font-bold" style={{ color: t.r2 == null ? 'inherit' : t.r2 >= 0.6 ? 'var(--good)' : t.r2 >= 0.3 ? 'var(--warn)' : 'var(--bad)' }}>{t.r2 ?? '–'}</td>
                <td style={{ textAlign: 'left' }}>{t.top.slice(0, 3).map(f => <span key={f.col} className="mr-1.5 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">{f.label} <b style={{ color: f.corr > 0 ? 'var(--good)' : 'var(--bad)' }}>r={f.corr > 0 ? '+' : ''}{f.corr}</b></span>)}</td></tr>)}</tbody>
            </table></CardBody>
          </Card>
          <Card className="col-span-12">
            <CardHeader title="③ 입력 × 타깃 상관표" />
            <CardBody className="overflow-x-auto py-2"><table className="t" style={{ fontSize: 12 }}>
              <thead><tr><th style={{ textAlign: 'left' }}>입력 변수</th>{dr.tgt_results.map(t => <th key={t.tgt}>{t.label}</th>)}</tr></thead>
              <tbody>{dr.matrix.map(m => <tr key={m.col}>
                <td style={{ textAlign: 'left', fontWeight: 600 }}>{m.label}</td>
                {m.r.map((v, i) => <td key={i} className="tabular-nums" style={{ color: v > 0 ? 'var(--good)' : 'var(--bad)', fontWeight: Math.abs(v) >= 0.5 ? 800 : 400, opacity: Math.abs(v) < 0.2 ? 0.4 : 1 }}>{v > 0 ? '+' : ''}{v}</td>)}</tr>)}</tbody>
            </table></CardBody>
          </Card>
        </> : dr && !dr.paired.features.length ? <GroupCard dr={dr} /> : dr && <>
          <div className={cn('col-span-12 space-y-3', conclusion && 'lg:col-span-7')}>
          <Card>
            <CardHeader title={`① 입력 → 타깃 (배치 ${dr.paired.n}개)`} />
            <CardBody className="space-y-2 py-2">
              {dr.paired.features.length > 0 && (() => { const top = dr.paired.features.slice(0, 4); const mx = Math.max(...top.map(x => x.importance), 0.001); return top.map((f, i) => (
                <div key={f.col} className="tile rounded-lg border border-border bg-surface px-2.5 py-1.5">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-700">{f.label}
                      <button title="이 변수를 빼고 다시 분석 (중요도가 엉뚱하게 나올 때)" onClick={() => { const n = new Set(excl); n.add(f.col); setExcl(n); runRelation(n) }} className="rounded-full border border-rose-200 bg-rose-50 px-1.5 py-px text-[10px] font-bold text-rose-600 hover:bg-rose-100">✕ 빼고 재분석</button></span>
                    <span className="flex items-center gap-2 text-[11px] tabular-nums"><span style={{ color: f.corr > 0 ? 'var(--good)' : 'var(--bad)' }}>r={f.corr > 0 ? '+' : ''}{f.corr}</span><span className="text-slate-400">n={f.n}</span>{f.significant ? <QBadge q={f.q_value} confirmed={f.confirmed} /> : <span className="text-[10.5px] text-slate-400">미미 · p={f.p_value != null ? f.p_value : '–'}</span>}</span></div>
                  <div className="flex items-center gap-2"><div className="relative h-[13px] flex-1 overflow-hidden rounded bg-slate-100"><div className="absolute inset-y-0 left-0 rounded" style={{ width: (100 * f.importance / mx) + '%', background: i === 0 ? 'var(--blue)' : V.C.planBar }} /></div><span className="w-9 shrink-0 text-right text-[11px] font-bold tabular-nums text-slate-700">{f.importance.toFixed(3)}</span></div>
                  {f.beta != null && <div className="mt-1 flex items-baseline gap-2 text-[11px] tabular-nums">
                    <span className="text-slate-500">부분 계수 β</span>
                    <b style={{ color: f.beta === 0 ? 'var(--pewter)' : f.beta > 0 ? 'var(--good)' : 'var(--bad)' }}>{f.beta > 0 ? '+' : ''}{f.beta}</b>
                    {f.beta_raw != null && f.beta !== 0 && <span className="text-slate-500">1단위당 <b className="text-slate-700">{f.beta_raw > 0 ? '+' : ''}{f.beta_raw}</b></span>}
                    {Math.abs(f.corr) >= 0.25 && f.beta === 0 && <span className="rounded bg-amber-50 px-1.5 text-[10px] font-bold text-amber-700">간접 효과</span>}
                  </div>}
                  {f.dup_of && <div className="mt-0.5 text-[11px] text-slate-400">{f.dup_of}와(과) 사실상 같은 변수</div>}
                </div>)) })()}
              {/* 동반 결과 — 입력에 넣지 않은 품질·결과값이 타깃과 얼마나 같이 움직였나(조치 지점이 아니라 참고) */}
              {(dr.paired.outcome || []).length > 0 && <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5">
                <div className="mb-1 text-[11px] font-bold text-slate-600">동반 결과 (참고)</div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] tabular-nums">
                  {dr.paired.outcome.slice(0, 8).map(o => <span key={o.col} className="flex items-center gap-1">
                    <span className="text-slate-600">{o.label}</span>
                    <b style={{ color: o.corr > 0 ? 'var(--good)' : 'var(--bad)' }}>r={o.corr > 0 ? '+' : ''}{o.corr}</b>
                    {o.confirmed && <span className="text-[10px] text-emerald-700">✓</span>}
                  </span>)}
                </div>
              </div>}
              {excl.size > 0 && <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-rose-100 bg-rose-50/50 px-2.5 py-1.5 text-[11px]">
                <span className="font-bold text-rose-700">제외 중 {excl.size}개:</span>
                {[...excl].map(k => <button key={k} onClick={() => { const n = new Set(excl); n.delete(k); setExcl(n); runRelation(n) }} className="rounded-full bg-white px-2 py-0.5 font-semibold text-slate-600 hover:bg-rose-100" title="다시 포함">{labelOf(k)} ✕</button>)}
                <button onClick={() => { setExcl(new Set()); runRelation(new Set()) }} className="ml-1 font-semibold text-rose-600 underline">모두 되돌리기</button>
              </div>}
            </CardBody>
          </Card>
          </div>
          {dr.paired.surface && <Card className="col-span-12">
            <CardHeader title="② 반응 곡면 (상위 두 변수 × 타깃)" />
            <CardBody className="py-2">
              <RelationSurface sf={dr.paired.surface} zLabel={dr.tgt_metric_label} />
            </CardBody>
          </Card>}
          {dr.paired.features.some(f => f.points && f.points.length) && <Card className="col-span-12">
            <CardHeader title="중요 변수 산점도 (변수 vs 타깃)" />
            <CardBody className="py-2"><div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {dr.paired.features.filter(f => f.points && f.points.length).slice(0, 4).map(f => (
                <div key={f.col} className="rounded-lg border border-border p-1.5">
                  <div className="mb-0.5 flex items-center justify-between px-1 text-[11.5px]"><b className="text-slate-700">{f.label}</b><span className="tabular-nums" style={{ color: f.corr > 0 ? 'var(--good)' : 'var(--bad)' }}>r={f.corr > 0 ? '+' : ''}{f.corr}</span></div>
                  <Html html={V.scatterChart(f.points, { xlabel: f.label, ylabel: dr.tgt_metric_label, w: 300, h: 180 })} />
                </div>))}
            </div></CardBody>
          </Card>}
          {dr.boxes && dr.boxes.length > 0 && <Card className="col-span-12">
            <CardHeader title="주요 변수 분포 (상자그림)" />
            <CardBody className="overflow-x-auto py-2"><Html html={V.boxplotSVG(dr.boxes, { w: 1100 })} />
            </CardBody>
          </Card>}
          <GroupCard dr={dr} />
        </>)}
      {/* ── 배치 비교 결과 — ① 결과(품질·수율·시간)의 편차 ② 조건(원재료·공정)의 편차 ── */}
      {show('fail') && (fr && fr.error
        ? <div className="col-span-12 card hint" style={{ color: 'var(--bad)' }}>{fr.error}</div>
        : fr && <>
          <Card className="col-span-12 lg:col-span-5">
            <CardHeader title={`① 결과 — ${fr.batch} vs 다른 배치 평균`} />
            <CardBody className="py-2">{fr.outcomes.length === 0 ? <div className="py-4 text-center text-[13px] text-slate-400">견줄 결과값 없음</div> : <table className="t" style={{ fontSize: 12 }}>
              <thead><tr><th style={{ textAlign: 'left' }}>항목</th><th>이 배치</th><th>평균</th><th>편차(σ)</th><th>판정</th></tr></thead>
              {/* 결과값 하나씩(x) — 좋은 방향이 정해진 항목은 나쁜 쪽으로 1.5σ 넘게 벗어나면 주황 */}
              <tbody>{fr.outcomes.map(x => { const bad = fr.bad.some(b => b.col === x.col)
                return <tr key={x.col}><td style={{ textAlign: 'left' }}>{x.label}</td><td className="tabular-nums font-semibold">{x.value}</td><td className="tabular-nums text-slate-500">{x.mean}</td>
                  <td className="tabular-nums" style={{ fontWeight: Math.abs(x.z) >= 1.5 ? 700 : 400 }}>{x.z > 0 ? '+' : ''}{x.z}</td>
                  <td>{bad ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-bold text-amber-700">나쁜 쪽</span> : Math.abs(x.z) >= 1.5 ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-600">벗어남</span> : <span className="text-[10.5px] text-slate-400">비슷</span>}</td></tr> })}</tbody>
            </table>}</CardBody>
          </Card>
          <Card className="col-span-12 lg:col-span-7">
            <CardHeader title="② 조건 — 평소와 다른 순 (원재료·공정)" />
            <CardBody className="space-y-1.5 py-2">
              {fr.drivers.length === 0 ? <div className="py-4 text-center text-[13px] text-slate-400">견줄 조건값 없음</div> : (() => { const mx = Math.max(...fr.drivers.map(x => Math.abs(x.z)), 0.5); return fr.drivers.map(x => (
                <div key={x.col} className="flex items-center gap-2">
                  <div className="w-44 shrink-0 truncate text-right text-[11.5px] font-semibold text-slate-700" title={x.label}>{x.label}</div>
                  <div className="relative h-[16px] flex-1 overflow-hidden rounded bg-slate-100"><div className="absolute inset-y-0 left-0 rounded" style={{ width: (100 * Math.abs(x.z) / mx) + '%', background: (fr.is_fail && Math.abs(x.z) >= 1.5) ? V.C.bad : Math.abs(x.z) >= 1.3 ? V.C.warnLine : V.C.planBar }} /></div>
                  <div className="w-40 shrink-0 text-[11px] tabular-nums text-slate-600">{x.z > 0 ? '+' : ''}{x.z}σ <span className="text-slate-400">({x.value} · 평균 {x.mean})</span></div>
                </div>)) })()}
            </CardBody>
          </Card>
          <div className={cn('col-span-12 flex items-start gap-3 rounded-xl border px-4 py-3', fr.is_fail ? 'border-amber-200 bg-amber-50/60' : 'border-emerald-200 bg-emerald-50/60')}>
            <div className="text-[14px] font-bold" style={{ color: fr.is_fail ? 'var(--warn)' : 'var(--good)' }}><ClipboardList className="inline size-3.5 shrink-0 align-[-0.15em]" aria-hidden="true" /> {fr.batch} — {fr.is_fail ? `나쁜 쪽으로 벗어난 결과 ${fr.n_fail}개` : '결과가 다른 배치와 비슷'}</div>
            <button onClick={() => saveReport('배치 비교', fr.batch, fr.is_fail ? `나쁜 쪽 ${fr.n_fail}개(${fr.bad.map(f => f.label).join('·')})` : '결과 비슷', fr)} disabled={saving === '배치 비교'}
              className="ml-auto shrink-0 rounded-lg bg-slate-800 px-3 py-1.5 text-[12px] font-semibold text-white transition hover:bg-slate-900 disabled:opacity-50" title="이 배치 비교를 DB(analysis_reports/)에 저장">
              {saving === '배치 비교' ? '저장 중…' : <><Save className="inline size-3.5 shrink-0 align-[-0.15em]" aria-hidden="true" /> 리포트 저장 (DB)</>}</button>
          </div>
        </>)}
      {/* ── 제조사 비교 결과 — 오류 / 지표 여러 개(비교표) / 지표 1개 상세 ── */}
      {show('maker') && (mk && mk.error
        ? <div className="col-span-12 card hint" style={{ color: 'var(--bad)' }}>{mk.error}</div>
        : mk && <>
          {(mk.auto || []).length > 0 && <Card className="col-span-12">
            <CardHeader title="② 제조사 간 차이가 큰 지표 — 자동 탐색" />
            <CardBody className="py-2">
              <MtBanner mt={mk.auto_mt} />
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-3">
                {mk.auto.map(a => <div key={a.metric} className="rounded-lg border border-border p-1.5">
                  <div className="mb-0.5 flex items-center justify-between gap-1 px-1">
                    <b className="min-w-0 truncate text-[11.5px] text-slate-700">{a.label}</b>
                    <span className="flex items-center gap-1"><MakerDiff spread={a.spread} eta2={a.eta2} p={a.p_value} />{qBadgeOf(a)}</span>
                  </div>
                  <Html html={V.boxSwarm(a.dist || [], { w: 400, best: a.best, worst: a.worst, wmeans: a.means })} />
                </div>)}
              </div>
            </CardBody>
          </Card>}
          <Card className="col-span-12">
            <CardHeader title={mk.multi ? '③ 선택한 지표 — 제조사별 분포 (차이 큰 순)' : `③ 제조사별 ${mk.metric_label} 분포`} desc={`${mk.mat} 기준`} />
            <CardBody className="py-2">
              {mk.multi && <MtBanner mt={mk.cell_mt} />}
              <div className={cn('grid grid-cols-1 gap-3', mk.multi && 'lg:grid-cols-2')}>
                {(mk.multi ? mk.cells : [{ metric: mk.metric, label: mk.metric_label, better: mk.better, dist: mk.dist, spread: mk.spread, eta2: mk.eta2, p_value: mk.p_value, best: mk.better ? mk.best : null, worst: mk.better ? mk.worst : null, means: Object.fromEntries(mk.makers.map(m => [m.maker, m.wmean])) }]).map(c => (
                  <div key={c.metric} className="rounded-lg border border-border p-1.5">
                    <div className="mb-0.5 flex items-center justify-between gap-1 px-1">
                      <b className="min-w-0 truncate text-[11.5px] text-slate-700">{c.label} <span className="text-[10px] font-normal text-slate-400">{c.better === 'low' ? '(낮을수록↑)' : c.better === 'high' ? '(높을수록↑)' : ''}</span></b>
                      <span className="flex shrink-0 items-center">
                        <MakerDiff spread={c.spread} eta2={c.eta2} p={c.p_value} />
                        {mk.multi && qBadgeOf(c)}
                      </span>
                    </div>
                    <Html html={V.boxSwarm(c.dist || [], { w: mk.multi ? 420 : 620, best: c.best, worst: c.worst, wmeans: c.means })} />
                  </div>))}
              </div>
            </CardBody>
          </Card>
          {mk.multi && <Card className="col-span-12">
            <CardHeader title="④ 제조사별 지표 비교표 (투입비중 가중)" desc={`${mk.mat} 기준`} />
            <CardBody className="overflow-x-auto py-2">
              <MtBanner mt={mk.cell_mt} />
              <table className="t" style={{ fontSize: 12.5 }}>
              <thead><tr><th style={{ textAlign: 'left' }}>지표</th><th>차이(σ)</th><th>제조사 설명력</th><th>p</th><th>판정</th>{mk.makers_all.map(m => <th key={m}>{m}</th>)}<th>방향</th></tr></thead>
              <tbody>{mk.cells.map(c => <tr key={c.metric}>
                <td style={{ textAlign: 'left', fontWeight: 600 }}>{c.label}</td>
                <td className="tabular-nums" style={{ fontWeight: 700, color: c.spread >= 0.5 ? 'var(--bad)' : 'var(--mute)' }}>{c.spread}σ</td>
                <td className="tabular-nums" style={{ fontWeight: 700, color: (c.p_value != null && c.p_value < 0.05) ? 'var(--warn)' : 'var(--mute)' }}>{c.eta2 != null ? Math.round(c.eta2 * 100) + '%' : '–'}</td>
                <td className="tabular-nums" style={{ color: (c.p_value != null && c.p_value < 0.05) ? 'var(--warn)' : 'var(--mute)' }}>{c.p_value != null ? (c.p_value < 0.001 ? '<0.001' : c.p_value) : '–'}</td>
                <td>{qBadgeOf(c)}</td>
                {mk.makers_all.map(m => <td key={m} className="tabular-nums" style={{ fontWeight: (c.best === m || c.worst === m) ? 700 : 400, color: c.best === m ? 'var(--good)' : c.worst === m ? 'var(--bad)' : 'inherit' }}>{c.means[m] != null ? c.means[m] : '–'}</td>)}
                <td className="text-[11px] text-slate-400">{c.better === 'low' ? '낮을수록↑' : c.better === 'high' ? '높을수록↑' : '방향없음'}</td></tr>)}</tbody>
            </table></CardBody>
          </Card>}
        </>)}
      {/* ── 높은 배치 vs 낮은 배치 결과 ── */}
      {show('hilo') && (hl && hl.error
        ? <div className="col-span-12 card hint" style={{ color: 'var(--bad)' }}>{hl.error}</div>
        : hl && <>
          {(() => {
            const tbl = list => <table className="t" style={{ fontSize: 12 }}>
              <thead><tr><th style={{ textAlign: 'left' }}>항목</th><th>구분</th><th>{hl.label} 낮은 쪽</th><th>{hl.label} 높은 쪽</th><th>차이(σ)</th><th>p</th><th>판정</th></tr></thead>
              <tbody>{list.map(r => <tr key={r.col}>
                <td style={{ textAlign: 'left', fontWeight: 600 }}>{r.label}</td>
                <td>{catBadge(r.cat)}</td>
                <td className="tabular-nums">{r.meanA}</td><td className="tabular-nums font-semibold">{r.meanB}</td>
                <td className="tabular-nums">{r.effect}</td>
                <td className="tabular-nums">{r.p_value != null ? (r.p_value < 0.001 ? '<0.001' : r.p_value) : '–'}</td>
                <td><QBadge q={r.q_value} confirmed={r.confirmed} /></td></tr>)}</tbody>
            </table>
            const cause = hl.cause_rows || []
            const outcome = hl.outcome_rows || []
            return <>
              <Card className="col-span-12">
                <CardHeader title="② 원인 후보 — 원재료·공정 조건의 차이" />
                <CardBody className="py-2">
                  <MtBanner mt={hl} />
                  <div className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-[11.5px]">
                    <span className="text-slate-500">높은 쪽: <b className="text-slate-700">{hl.hi_batches.join(', ')}</b></span>
                    <span className="text-slate-500">낮은 쪽: <b className="text-slate-700">{hl.lo_batches.join(', ')}</b></span>
                  </div>
                  {cause.length === 0
                    ? <div className="py-4 text-center text-[13px] text-slate-400">원재료·공정 조건 차이 없음</div>
                    : <>
                      <div className="mb-1 text-[11.5px] font-bold text-slate-600">조건별 낮은 쪽 vs 높은 쪽 분포</div>
                      <Html html={V.boxPairs(cause.slice(0, 8).map(r => ({ label: r.label, a: r.boxA, b: r.boxB })), { aName: '낮은 쪽', bName: '높은 쪽' })} />
                      <div className="mt-3">{tbl(cause)}</div></>}
                  {cause[0] && <div className="hint pt-1">우선 확인: <b>{cause[0].label}</b>이(가) {cause[0].diff > 0 ? '높을' : '낮을'}수록 {hl.label}가 높음</div>}
                </CardBody>
              </Card>
              {outcome.length > 0 && <Card className="col-span-12">
                <CardHeader title="③ 동반 결과 (참고)" />
                <CardBody className="py-2">{tbl(outcome)}</CardBody>
              </Card>}
            </>
          })()}
        </>)}
      {/* ── 전후 비교 결과 ── */}
      {show('change') && (ch && ch.error
        ? <div className="col-span-12 card hint" style={{ color: 'var(--bad)' }}>{ch.error}</div>
        : ch && <>
          {ch.rows.length > 0 && <Card className="col-span-12">
            <CardHeader title="② 전 → 후 분포 비교" />
            <CardBody className="py-2"><Html html={V.boxPairs(ch.rows.slice(0, 10).map(r => ({
              label: r.label, a: r.boxA, b: r.boxB,
              color: r.verdict === '개선' ? 'var(--good)' : r.verdict === '악화' ? 'var(--bad)' : 'var(--blue)',
            })), { aName: '전', bName: '후' })} /></CardBody>
          </Card>}
          <Card className="col-span-12">
            <CardHeader title={`${ch.rows.length > 0 ? '③' : '②'} 후에 달라진 항목 (보정 통과 ${ch.n_confirmed}개 / 보정 전 ${ch.n_sig}개)`} desc={`차이 없는 ${ch.n_other}개 생략`} />
            <CardBody className="py-2">
              <MtBanner mt={ch} />
              <div className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-[11.5px]">
                <span className="text-slate-500">전({ch.pre_batches?.length}): <b className="text-slate-700">{(ch.pre_batches || []).join(', ')}</b></span>
                <span className="text-slate-500">후({ch.post_batches?.length}): <b className="text-slate-700">{(ch.post_batches || []).join(', ')}</b></span>
              </div>
              {ch.rows.length === 0
              ? <div className="py-6 text-center text-[13px] text-slate-400">달라진 항목 없음</div>
              : <table className="t" style={{ fontSize: 12 }}>
                <thead><tr><th style={{ textAlign: 'left' }}>항목</th><th>구분</th><th>전</th><th>후</th><th>변화</th><th>변화(σ)</th><th>p</th><th>판정</th></tr></thead>
                <tbody>{ch.rows.map(r => <tr key={r.col}>
                  <td style={{ textAlign: 'left', fontWeight: 600 }}>{r.label}</td>
                  <td>{catBadge(r.cat)}</td>
                  <td className="tabular-nums">{r.meanA}</td><td className="tabular-nums font-semibold">{r.meanB}</td>
                  <td className="tabular-nums" style={{ color: r.verdict === '개선' ? 'var(--good)' : r.verdict === '악화' ? 'var(--bad)' : 'inherit' }}>{r.diff > 0 ? '+' : ''}{r.diff}</td>
                  <td className="tabular-nums">{r.effect}</td>
                  <td className="tabular-nums">{r.p_value != null ? (r.p_value < 0.001 ? '<0.001' : r.p_value) : '–'}</td>
                  <td>{r.verdict === '개선' ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10.5px] font-bold text-emerald-700">개선</span>
                    : r.verdict === '악화' ? <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10.5px] font-bold text-rose-700">악화</span>
                    : <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-600">변화</span>}
                    <QBadge q={r.q_value} confirmed={r.confirmed} /></td></tr>)}</tbody>
              </table>}
            </CardBody>
          </Card>
        </>)}
      {/* ── 정제 단계 결과 — 오류 / 전체 지표 요약 / 지표 1개 깊게 ── */}
      {show('purif') && (pf && pf.error
        ? <div className="col-span-12 card hint" style={{ color: 'var(--bad)' }}>{pf.error}</div>
        : pf && pf.all ? <>
          <Card className="col-span-12">
            <CardHeader title={`② 지표별 전후 요약 — ${pf.s1_label} → ${pf.s2_label}`} />
            <CardBody className="py-2"><table className="t" style={{ fontSize: 12.5 }}>
              <thead><tr><th style={{ textAlign: 'left' }}>지표</th><th>배치</th><th>{pf.s1_label} 평균</th><th>{pf.s2_label} 평균</th><th>개선량</th><th>개선률</th><th>판정</th></tr></thead>
              {/* 지표 이름을 누르면 그 지표만 깊게 다시 본다(r = 지표 1개) */}
              <tbody>{pf.rows.map(r => <tr key={r.metric}>
                <td style={{ textAlign: 'left', fontWeight: 600 }}><button className="text-primary-700 hover:underline" onClick={() => { setPfMetric(r.metric); setBusy(true); getPurif({ axis: pf.axis, metric: r.metric, s1: pfS1, s2: pfS2, from: inFrom, to: inTo }).then(x => setPf(x)).finally(() => setBusy(false)) }}>{r.label}</button></td>
                <td className="tabular-nums">{r.n}</td>
                <td className="tabular-nums">{r.v1}</td><td className="tabular-nums">{r.v2}</td>
                <td className="tabular-nums">{r.imp}</td>
                <td className="tabular-nums font-bold" style={{ color: r.improved ? 'var(--good)' : 'var(--bad)' }}>{r.imp_pct}%</td>
                <td>{r.improved ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700">개선</span> : <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700">개선 없음</span>}</td></tr>)}</tbody>
            </table></CardBody>
          </Card>
        </> : pf && <>
          <Card className="col-span-12 lg:col-span-7">
            <CardHeader title={`② 단계별 ${pf.metric_label} — 평균 추이 & ${pf.rm_label || '제거율'}`} desc={`${pf.stages[0].label} → ${pf.stages[pf.stages.length - 1].label}`} />
            <CardBody><Html html={V.lineChart(pf.stages.map(s => ({ label: s.label, v: s.mean })), [{ k: 'v', color: 'var(--blue)', name: pf.metric_label }], { h: 175, w: 700, smooth: true, fill: true })} />
              <table className="t mt-2" style={{ fontSize: 12 }}>
                <thead><tr><th style={{ textAlign: 'left' }}>단계</th><th>배치</th><th>평균</th><th>단계 {pf.rm_label || '제거율'}</th><th>누적 {pf.rm_label || '제거율'}</th></tr></thead>
                <tbody>{pf.stages.map((s, i) => <tr key={s.stage || i}>
                  <td style={{ textAlign: 'left', fontWeight: 600 }}>{s.label}</td>
                  <td className="tabular-nums">{s.n}</td>
                  <td className="tabular-nums">{s.mean}</td>
                  <td className="tabular-nums" style={{ color: i === 0 ? 'var(--mute)' : (s.rm_step > 0 ? 'var(--good)' : s.rm_step < 0 ? 'var(--bad)' : 'inherit') }}>{i === 0 ? '기준' : (s.rm_step != null ? s.rm_step + '%' : '–')}</td>
                  <td className="tabular-nums font-bold" style={{ color: i === 0 ? 'var(--mute)' : (s.rm_cum > 0 ? 'var(--good)' : 'inherit') }}>{i === 0 ? '–' : (s.rm_cum != null ? s.rm_cum + '%' : '–')}</td></tr>)}</tbody>
              </table>
              <div className="hint pt-1">평균 개선 {pf.imp_mean} ({Math.abs(pf.imp_pct)}%) · 배치 {pf.n}개</div></CardBody>
          </Card>
          <Card className="col-span-12 lg:col-span-5">
            <CardHeader title={`③ ${pf.rm_label || '제거율'} 낮은 배치 TOP 5`} />
            <CardBody className="py-2"><table className="t" style={{ fontSize: 12.5 }}>
              <thead><tr><th style={{ textAlign: 'left' }}>배치</th><th>{pf.stages[0].label}</th><th>{pf.stages[pf.stages.length - 1].label}</th><th>{pf.rm_label || '제거율'}(%)</th></tr></thead>
              {/* 배치명을 누르면 배치 리포트. 끝값이 전체 평균보다 나쁘면 빨강 */}
              <tbody>{(pf.worst || []).map(w => <tr key={w.num}>
                <td style={{ textAlign: 'left' }}><button className="font-bold text-primary-700 hover:underline" onClick={() => openBatch(w.batch)}>{w.batch}</button></td>
                <td className="tabular-nums">{w.v1}</td>
                <td className="tabular-nums" style={pf.better === 'low' && w.v2 > pf.v2_mean ? { color: 'var(--bad)', fontWeight: 700 } : null}>{w.v2}</td>
                <td className="tabular-nums font-bold" style={{ color: w.rate <= 0 ? 'var(--bad)' : 'var(--warn)' }}>{w.rate}%</td></tr>)}</tbody>
            </table></CardBody>
          </Card>
        </>)}
      </>}
    </div>
  )
}

export default function App() {
  const [H, setH] = useState(null)         // H = 서버에서 받아온 화면 데이터 전체(실적·계획·재고·설비·달력 등이 다 들어있다). 아직 안 왔으면 null
  const [tab, setTab] = useState('prod')   // 첫 탭 = 생산관리
  const [reportReq, setReportReq] = useState(null)   // 세부 그래프의 '배치 리포트' 단추 → 공정 데이터 › 배치 리포트 탭에서 그 배치({id} — 누를 때마다 새 객체)
  // 처음 온 사람에게는 다크로 연다 — 저장된 값이 있으면 그 사람이 고른 쪽이 이긴다
  const [dark, setDark] = useState(() => { try { return (localStorage.getItem('fp_theme') || 'light') === 'dark' } catch { return false } })   // 다크 모드인지 — 기본은 라이트, 전에 고른 값이 있으면 그것
  // 다크 여부가 바뀌면 화면 전체에 dark 표시를 켜고/끄고, 다음에도 기억하도록 저장
  useEffect(() => { document.documentElement.classList.toggle('dark', dark); try { localStorage.setItem('fp_theme', dark ? 'dark' : 'light') } catch { /* ignore */ } }, [dark])
  const [target, setTarget] = useState(1500)   // 이번(선택) 달의 생산계획 목표 kg
  const [targetStr, setTargetStr] = useState('1500')   // 입력칸 표시용(문자열 — 자유 입력, 적용 버튼으로만 반영)
  const [mode, setMode] = useState('target')   // 시뮬 모드 — 'target'=생산계획에 맞춰 짜기 / 'fullcap'=설비를 최대로 돌렸을 때
  const [simMonth, setSimMonth] = useState(null)   // 시뮬에서 계획 세울 대상 월(null=당월)
  const [snapOpen, setSnapOpen] = useState(false)   // 과거 시점 스냅샷 모달 열림 여부
  const shiftOn = true   // 교대조는 스케줄에 항상 표시
  const [curP, setCurP] = useState(0)   // 생산관리 탭에서 보고 있는 달(0=1월). 'cur'=지금 보는 달 번호
  const [curS, setCurS] = useState(0)   // 생산계획 탭에서 보고 있는 달
  const [S, setS] = useState(null)              // 저장(확정)된 계획 = 생산관리가 보는 것
  const [simPreview, setSimPreview] = useState(null)   // Simulation 프리뷰 = 생산계획 탭에서만 보이고, ‘저장’ 눌러야 S에 반영
  const [busy, setBusy] = useState(false)         // 서버가 계획을 계산하는 중인지
  // 주기 갱신이 '지금 저장 중인지'를 보려면 상태가 아니라 ref 여야 한다 — 타이머 안의 클로저는
  //   걸릴 때의 상태를 그대로 붙잡고 있어, 상태로 보면 늘 처음 값(false)만 보인다.
  const busyRef = useRef(false)
  useEffect(() => { busyRef.current = busy }, [busy])
  const [busySec, setBusySec] = useState(0)       // 계산이 몇 초째인지 — 멈춘 건지 도는 건지 알려 준다
  // 계산이 도는 동안 1초마다 숫자를 올린다. 끝나면 0으로 되돌린다.
  useEffect(() => { if (!busy) { setBusySec(0); return }
    const t0 = Date.now(), id = setInterval(() => setBusySec(Math.round((Date.now() - t0) / 1000)), 250)
    return () => clearInterval(id) }, [busy])
  const [, setTick] = useState(0)                 // 1분마다 숫자만 바꿔 화면을 새로 그리게 하는 용도(현재시각 선·진행률 갱신)
  const [maskOn, setMaskOn] = useState(true)      // 마스킹 — 켜져 있으면 공정·설비·원재료가 일반 명칭으로 보인다
  const [maskDemo, setMaskDemo] = useState(false) // 공개 데모 — 마스킹이 잠겨 있고 토글 버튼을 아예 안 그린다
  const [modal, setModal] = useState(null)        // 지금 떠 있는 팝업 이름 — 'work'(작업지시서) | 'cfg'(설정). null이면 없음
  const [batch, setBatch] = useState(null)        // 배치 리포트 팝업 대상 {id: 배치번호, t: 시각}
  const [whMat, setWhMat] = useState(null)        // 선택 원재료 id
  const [perfM, setPerfM] = useState(null)        // 생산 실적(링) 카드에서 보는 달
  const [dayM, setDayM] = useState(null)          // 일별 생산량 카드에서 보는 달 — 카드마다 제 ◀ ▶ 로 따로 움직인다(현장)
  const [pqcAll, setPqcAll] = useState(null)      // 품질 데이터(PQC) — 머리줄 경보의 SPC 이탈을 낸다
  const [ackKeys, setAckKeys] = useState([])      // 사람이 보고 해제한 경보 열쇠(서버 저장소)
  useEffect(() => { loadPqc().then(setPqcAll).catch(() => {}); getAlarmAck().then(j => setAckKeys(j.keys || [])).catch(() => {}) }, [])
  const [unitM, setUnitM] = useState(null)        // 배치별 원단위 카드에서 보는 달
  const [year, setYear] = useState(null)          // 전역 연도(연도별 데이터)
  const [toast, setToast] = useState(null)        // 하단 알림
  const [procCard, setProcCard] = useState(null)  // 현재현황 배치 세부공정 그래프
  const [planEd, setPlanEd] = useState(null)      // 계획 막대 편집 대상 {id, lane, start, end, carry, …} — 간트의 계획(옅은) 막대를 누르면
  const [whSub, setWhSub] = useState('stock')      // 원재료 재고 내부 탭: stock | bom
  const [prodView, setProdView] = useState('sum')
  const [cumMode, setCumMode] = useState(false)   // 월별 생산량 그래프를 누적으로 볼지
  const [yldDraft, setYldDraft] = useState({})    // 연도별 목표 수율(%) 수정 중인 값
  const [scoreSel, setScoreSel] = useState(null)  // 월 성적표에서 고른 달 ('2026|7' 꼴). 연도까지 담아야 1월에 작년 12월을 고를 수 있다  // 생산관리 탭: 생산 실적 / 설비
  const [scoreHow, setScoreHow] = useState(null)  // 월 성적표에서 누른 점수(축 열쇠 · '_t'=종합) — 그 점수를 어떻게 셌는지 팝업. ScoreTab 은 그릴 때마다 새로 서서 거기 두면 1분 시계에 닫힌다
  const KPI_ZOOM_MIN = 0.62                        // 실적·그래프 묶음 축소 하한 — 이보다 작으면 파이·꺾은선의 숫자가 안 읽힌다.
  //   현장: "실적 카드는 작게, 스케줄 카드는 크게" — 간트 줄을 키운 만큼 이 묶음이 더 줄 수 있어야 한 화면에 들어간다
  const CAL_ROW_MIN = 17                           // 간트 줄 높이 하한(px) — 이보다 낮으면 막대 안 배치 이름이 안 읽힌다.
  //   여기서 더 줄이느니 스크롤이 낫다 — 한 화면에 넣겠다고 글씨를 못 읽게 만들면 화면의 쓸모가 없다.
  const FLOW_ZOOM_MIN = 0.6                        // 설비 흐름도 축소 하한 — 14px 설비명이 8.4px까지(배율 150% 화면이면 실제 12.6px). 첫 화면에 다 들어오는 것이 먼저다
  const FLOW_ZOOM_MAX = 1.3                        // 설비 흐름도 확대 상한 — 옆 칸(메모·작업허가)을 좁힌 만큼 탱크 카드가 커진다
  const flowRef = useRef(); const [flowZ, setFlowZ] = useState(1)   // 설비 탭 흐름도 배율
  const [flowCardW, setFlowCardW] = useState(FLOW_CARD_W)            // 설비 카드 폭(배율 1 기준) — 높이가 먼저 차서 폭이 남을 때만 넓어진다
  const kpiRef = useRef()                          // 생산 실적·그래프 묶음(간트 위쪽) — 한 화면에 맞추려고 이 블록만 줄인다
  const [kpiZ, setKpiZ] = useState(1)              // 그 묶음의 배율(1=원래 크기)
  const [kpiH, setKpiH] = useState(0)              // 축소 전 원래 높이(px) — 줄인 만큼 자리도 줄이려면 필요
  const CAL_ROW = 23                               // 생산관리 간트 줄 높이의 기본값(px). 예전 값 30 은 viz 가 23 에서 잘라 실제로는 23 으로 그려졌다 —
  //   기본을 실제와 맞추고(실적 묶음 크기가 그대로), 화면이 남을 때만 CAL_ROW_MAX 까지 키운다
  const CAL_ROW_MAX = 46                           // 남는 높이가 있으면 간트 줄을 여기까지 키운다(현장: "생산 스케줄은 최대한 화면에 맞게 크게 — 밑에 여백이 있네")
  const [calRow, setCalRow] = useState(CAL_ROW)    // 생산관리 간트 줄 높이 — 화면이 짧으면 여기까지 줄여 한 화면에 넣는다
  const [manual, setManual] = useState([])         // 사람이 직접 꽂은 배치(계획 커스터마이징)
  const manualRef = useRef([])                     // 같은 값의 '지금 최신' 사본 — 저장 왕복 중에 온 조작이 옛 목록을 근거로 삼지 않게 한다
  const lastDropRef = useRef([])                   // 마지막 수동 행 저장에서 서버가 거른 것(사유) — 생산관리에서 고쳐 바로 저장할 때 토스트가 함께 말한다
  const [pinLate, setPinLate] = useState({})       // {배치이름: 실제 착수시각} — 꽂은 시각보다 늦게 서는 고정(나중 고정이 앞 고정을 밀어낼 수 있다)
  const [whPick, setWhPick] = useState(null)       // 보관 구역 카드에서 고른 창고 이름(null이면 전체)
  const toastT = useRef(null)
  // 우측 하단 알림을 띄우는 함수 — 이전 알림 타이머는 지우고, 설명이 있으면 4.2초 없으면 2.8초 뒤 자동으로 사라진다
  const showToast = (msg, kind = 'ok', sub = null) => { setToast({ msg, kind, sub }); if (toastT.current) clearTimeout(toastT.current); toastT.current = setTimeout(() => setToast(null), sub ? 4200 : 2800) }
  // 알림(toast) 시연 버튼(헤더 🔔): '지금 대시보드의 실제 값'으로 알림 생성 — 가동 중 배치·재고 경보와 일치.
  // (자동 발생 없음 — 데모 때 버튼 클릭으로만 뜸)
  const demoIdx = useRef(0)
  const demoToast = () => {
    const msgs = []
    ;(V.statusCards(H, S) || []).forEach(c => msgs.push({ msg: `${c.lab} · ${c.step} 단계 진행/완료`, sub: `${c.tank} · 현재 가동 중`, kind: 'ok' }))   // 지금 가동 중인 설비마다 알림 문구를 하나씩 만든다(c = 가동 중 설비 1개)
    ;(H.wh?.alerts || []).forEach(a => msgs.push({ msg: `재고 ${a.kind === 'out' ? '결품 예상' : '안전재고 미달'} — ${a.mat}`, sub: `${a.when}${a.shortfall ? ' · 부족 ' + a.shortfall : ''} · 발주 검토`, kind: a.kind === 'out' ? 'error' : 'ok' }))   // 재고 경보도 문구로(a = 경보 1건). 결품이면 빨간 알림
    if (!msgs.length) msgs.push({ msg: '현재 특이 알림 없음', sub: '정상 운전 중', kind: 'ok' })   // 아무 일도 없으면 '정상' 문구 하나
    const s = msgs[demoIdx.current++ % msgs.length]   // 버튼을 누를 때마다 다음 문구로 돌아가며 보여준다
    showToast(s.msg, s.kind, s.sub)
  }
  const [maintMode, setMaintMode] = useState(false)   // 달력에서 Event(설비 사용불가) 구간을 드래그로 그리는 모드인지
  // Event 종류 — 'block'=설비를 세운다(뒤 배치가 밀림) / 'rec'=기록만(계획 불변).
  //   잠깐 손보고 껐다 같은 일은 배치를 밀 이유가 없는데 계획에 넣으면 없던 지연이 생긴다.
  const [evKind, setEvKind] = useState('block')
  const [evDraft, setEvDraft] = useState(null)   // 달력에서 끌어 잡은 Event 초안 — 사유를 받는 카드가 뜨는 동안만 산다
  const [blackouts, setBlackouts] = useState([])      // 지금 지정된 Event 구간 목록(설비·시작·끝)
  const [evM, setEvM] = useState(null)                // 칩 목록에서 보고 있는 달(null=이번 달 · 'all'=전체)
  const [evEdit, setEvEdit] = useState(null)          // 고치는 중인 Event 묶음(sig)
  const sessionSigs = useRef(new Set())               // 이번 세션에서 실제로 걸었던 Event들 — 지웠을 때 이력을 '해제'로 뒤집을 대상
  const [eventLog, setEventLog] = useState(() => { try { return JSON.parse(localStorage.getItem('fp_event_log') || '[]') } catch { return [] } })   // 브라우저에 쌓아둔 Event 등록 이력(깨져 있으면 빈 목록)
  const clearEventLog = () => { localStorage.setItem('fp_event_log', '[]'); setEventLog([]) }   // 이력 전체 지우기
  // 서버에서 무언가 고친 뒤(배치 정리 · 배치 기록 번호 · 특이사항 표의 번호 정정) 자료를 다시 받는다 — 계획 미리보기는 낡았으므로 버리고,
  //   저장 계획은 서버가 지금 실적과 대조해 준 것(saved_plan)으로 다시 세운다(처음 켤 때와 같은 자 — 비우면 생산관리 간트의 계획이 새로고침 전까지 사라진다)
  const reloadAfterEdit = () => { setBusy(true); return getHistory().then(h => { V.setProcessSpec(h.process_spec); setH(h); setS(h.saved_plan && h.saved_plan.fwd ? h.saved_plan : null); setSimPreview(null); setBusy(false) }).catch(() => setBusy(false)) }
  // 품질·출하 엑셀을 올린 뒤 — 화면 자료(감춘 자리 · 생산량·출하 자동값)만 조용히 다시 받는다. 계획은 안 바뀌므로 저장 계획·미리보기는 그대로 두고,
  //   '계산 중' 가림도 띄우지 않는다(현장 2026-10-28: "올린 뒤 느리고 버벅인다" — 올릴 때마다 전체 계획 가림 + 미리보기 버림이 걸려 있었다)
  const refreshAfterUpload = () => getHistory().then(h => { V.setProcessSpec(h.process_spec); setH(h) }).catch(() => {})
  // 이력 한 줄 ↔ 지금 걸려 있는 Event 묶음을 잇는다 — 사유를 고치면 그 묶음의 Event 전부를 고친다.
  //   고치고 나면 위 효과가 새 사유로 이력을 다시 쓴다(옛 줄은 빠진다).
  //   **지난 세션에 등록한 줄은 못 고친다** — 그때 걸었던 Event 가 지금 화면에 없어서 고칠 대상이 없다.
  const editEventReason = (sig, reason) => {
    const g = evGroups(H, blackouts).find(x => x.sig === sig)
    if (!g) return false
    setBlackouts(bs => bs.map((b, i) => (g.idx.includes(i) ? { ...b, reason } : b)))
    return true
  }
  const deleteEventLog = sig => { const nx = (eventLog || []).filter(x => x.sig !== sig); localStorage.setItem('fp_event_log', JSON.stringify(nx)); setEventLog(nx) }   // sig(그 기록의 고유 표시)가 같은 한 건만 빼고 다시 저장
  const [selBox, setSelBox] = useState(null)          // Event를 드래그하는 동안 보이는 선택 사각형
  // 설정 화면에서 바꾼 공정 조건(스텝 시간 등). 저장은 서버가 한다(/api/cfg → cfg_override.json) —
  //   여기 값은 '이번 화면에서 방금 바꾼 것'일 뿐이라 새로고침하면 비고, 서버가 저장분을 이미 반영해 돌려준다.
  const [cfgOver, setCfgOver] = useState({})
  const [cfgDraft, setCfgDraft] = useState({})        // 설정 팝업에서 수정 중인 임시 값
  const [salesDraft, setSalesDraft] = useState({})    // 월별 생산계획 수정 중인 임시 값
  const [sellDraft, setSellDraft] = useState({})      // 월별 판매계획 수정 중인 임시 값(앞으로 팔 양)
  const [soldDraft, setSoldDraft] = useState({})      // 월별 판매실적 수정 중인 임시 값(이미 판 양)
  const calRef = useRef(); const [calW, setCalW] = useState(1240)   // 달력 영역을 가리키는 손잡이 + 그 가로 폭(창 크기에 맞춰 그래프 폭을 정한다)
  const simWrapRef = useRef(); const dragRef = useRef(null)         // 시뮬 달력 영역 손잡이 + 드래그 시작 지점 기억
  const prodCalRef = useRef(null)                  // 생산관리 간트(계획 막대 끌기 좌표) — 훅이라 '불러오는 중' 조기 반환보다 위에 둔다
  const bDragRef = useRef(null)                    // 배치 막대를 끌고 있는 중인지(어느 배치를 몇 시부터 잡았는지)
  const [bDrag, setBDrag] = useState(null)         // 끄는 동안 화면에 띄울 안내(배치명·옮겨질 시각)
  const justDraggedRef = useRef(false)             // 방금 드래그를 끝냈는지 — mouseup 뒤에 오는 click이 리포트를 열지 않게
  const downAtRef = useRef(null)                   // 간트를 누른 자리 — 누른 채 움직였으면(끌기) 놓을 때 팝업을 띄우지 않는다

  // 앱이 처음 뜰 때 딱 한 번 — 서버에서 전체 데이터를 받아 화면 기본값(보는 달·연도·목표)을 맞춘다
  // 이름표는 둘 중 하나 — 가릴 때는 일반명(terms), 안 가릴 때는 현장 이름(site).
  //   서버도 같은 갈래로 고르므로 화면의 고정 이름표와 서버가 준 값이 늘 같은 이름이 된다.
  useEffect(() => { getMask().then(m => { setMaskOn(!!m.on); setMaskDemo(!!m.demo); applyMaskLocal(m.on ? m.terms : m.site) }).catch(() => {})
    .then(() => getHistory()).then(h => { V.setProcessSpec(h.process_spec); V.setByy(h.byy, !!(h.real_src && h.real_src.schedule)); V.setBom(h.bom_rows); setH(h); setCurP(h.cur_month); setCurS(h.cur_month); setPerfM(h.cur_month); setDayM(h.cur_month); setUnitM(h.cur_month); setYear(h.dash.year); const sp = h.prod_plan || {}; const t = +sp[h.cur_month]; if (t > 0) setTarget(t)
    // 저장해 둔 확정 계획이 있으면 복원 — 계획 간트·KPI가 저장 시점 그대로, Event도 계획과 함께 돌아온다
    if (h.saved_plan && h.saved_plan.fwd) { setS(h.saved_plan)
      if (Array.isArray(h.saved_plan.blk) && h.saved_plan.blk.length) {
        // 저장된 Event 중 '정지'가 이미 지난 구간이거나 실적이 그 설비에서 실제로 돌았던 구간이면 기록(정지X)으로 내린다.
        //   지난 시간을 세울 수는 없고, '세웠다'는 표시와 '돌았다'는 실적이 한 줄에 겹치면 화면이 스스로 모순된다.
        const nh = V.nowH(h)
        setBlackouts(h.saved_plan.blk.map(b => { if (b.rec) return b
          const past = b.end_h <= nh
          const ran = (h.hist_actual || []).some(a => a.lane === b.lane && a.start < b.end_h && a.end > b.start_h)
          return (past || ran) ? { ...b, rec: true, auto: past ? 'past' : 'ran' } : b })) } } }) }, [])   // h = 서버가 준 전체 데이터. 이번 달 계획값이 있으면 목표로 가져온다
  // 아래 생산 스케줄 간트는 위 카드들의 달을 따라가지 않는다 — 제 ◀ ▶(curP)로 따로 움직인다(현장: "생산 스케줄은 같이 움직이지 말고 독립적으로")
  // 시뮬 계획 대상 월 바뀌면 그 달 목표를 입력값으로 로드
  useEffect(() => { if (!H || simMonth == null) return; const t = +(H.prod_plan?.[simMonth]); setTarget(t > 0 ? t : 1500) }, [simMonth, H])   // 그 달 계획이 없으면 1500을 기본으로
  useEffect(() => { setTargetStr(target ? String(target) : '') }, [target])   // 계획값 바뀌면 입력칸도 갱신(월 이동·로드 시)
  // 시뮬 = 전역(연말까지) 계획 — 각 배치 충진이 그 달 계획에 떨어지게 스케줄(수요 역산). 비용이 커서
  //   정비 외 설정(월계획·모드·cfg)은 자동 재계산, 정비는 '시작' 버튼으로 반영(그림 여러 번 그리는 것 방지).
  // 계획 실행 → 프리뷰만 갱신(생산관리 미반영). 첫 실행 때만 저장계획(S)도 시드(생산관리가 빈 화면이 아니도록).
  // 요청 순번 — Event를 걸고 바로 지우면 '캐시에 있는 빈 계획'이 먼저 오고 '느린 새 계산'이 나중에 와서
  //   지운 Event가 반영된 계획이 화면·저장에 남았다. 돌아온 순번이 최신이 아니면 버린다.
  const runSeq = useRef(0)
  const runGlobal = () => { if (!H) return Promise.resolve(null)
    const my = ++runSeq.current
    setBusy(true)
    return getPlanGlobal({ mode, blk: blackouts, cfg: cfgOver })
      .then(j => { if (my !== runSeq.current) return null                 // 옛 요청 — 더 새 요청이 이미 나갔다. 값을 돌려주면 호출부가 낡은 계획으로 안내를 만든다
        if (j && j.stuck && j.stuck.length) showToast('계획이 끝까지 못 간 배치', 'warn', j.stuck.join(', ') + ' — 설비를 든 채로 서로 기다립니다(교착). 수동 배치의 시작 공정·합치기를 확인하세요')
        setSimPreview(j); setS(prev => prev ?? j); setBusy(false); return j })
      .catch(() => { if (my === runSeq.current) setBusy(false); return null }) }
  const saveSim = () => { if (!simPreview) return
    // 서버 파일로도 저장 — 메모리에만 두면 새로고침 한 번에 확정 계획·Event가 통째로 사라진다
    // b_pending·waits 도 함께 — 서버가 화이트리스트에 두고 있어도 화면이 안 보내면 null 로 굳는다.
    //   b_pending 이 빠지면 '제품B 미발동' 경보가, waits 가 빠지면 간트의 계획 대기선이 새로고침 뒤 사라진다
    savePlan({ fwd: simPreview.fwd, monthly: simPreview.monthly, wip: simPreview.wip, pre_util: simPreview.pre_util,
      mode: simPreview.mode, cur_month: simPreview.cur_month, blk: blackouts, manual,
      b_pending: simPreview.b_pending, waits: simPreview.waits, stuck: simPreview.stuck, carry_old: simPreview.carry_old })
      .then(() => { setS(simPreview); showToast('생산관리 계획에 반영', 'ok', '저장됨 — 새로고침해도 유지') })
      .catch(() => showToast('저장 실패', 'warn', '서버 확인 필요')) }
  // '적용' — 입력한 생산계획값 + 현재 Event를 함께 반영해 계획. (값 변경 시 설정에도 저장 후 재생성 → 계획, 값 동일하면 Event만 반영해 계획)
  const applyPlan = () => {
    if (!H) return   // 데이터가 아직 없으면 아무것도 안 함
    const s = simMonth ?? H.cur_month   // 지금 계획을 세우는 달(따로 안 골랐으면 이번 달)
    const cur = +(H.prod_plan?.[s] || 0)   // 그 달의 현재 계획값
    const raw = String(targetStr ?? '').trim()
    // 입력은 '양의 정수 kg' 만 — 1650.5·-100·1e3 을 글자만 지워 16505·100·13 으로 만들면 계획 전체가 엉뚱한 목표로 다시 짜인다
    if (!/^\d+$/.test(raw) || +raw <= 0) { setTargetStr(String(cur)); showToast && showToast('목표는 1 이상의 정수(kg)로', 'warn', raw ? `'${raw}' 은 쓸 수 없어 ${cur} kg 으로 되돌렸습니다` : '빈칸은 적용되지 않습니다'); return }
    const nv = +raw   // 입력칸에 적은 새 목표값
    if (nv !== cur && nv > 0) {   // 실제로 바뀐 게 있으면 → 서버에 저장하고 데이터를 다시 받아온다
      const p = {}; Object.keys(H.prod_plan || {}).forEach(k => { const v = +H.prod_plan[k]; if (v > 0) p[k] = Math.round(v) })   // 기존 월별 계획을 그대로 옮긴다(k = 달)
      p[s] = nv   // 이 달만 새 값으로
      setBusy(true); setSales(p).then(() => getHistory()).then(h => { setH(h); setYldDraft({}); setTarget(nv); setBusy(false); showToast && showToast(`${H.month_labels[s]} 생산계획 ${nv} kg 적용`, 'ok', '설정 반영 · Event 포함 계획') }).catch(() => { setBusy(false); showToast && showToast('적용 실패', 'error') })
    } else {   // 바뀐 게 없음 → 저장할 필요 없이 지금 조건(Event 등)으로만 다시 계산
      runGlobal(); showToast && showToast('계획 적용', 'ok', '현재 생산계획 · Event 반영')   // 값 동일 → Event만 반영
    }
  }
  // 프리뷰가 저장된 계획과 **내용**이 다르면 = 아직 저장 안 한 변경이 있다는 뜻.
  //   객체 동일성(!==)으로 재면 새로고침 직후 다시 계산한 같은 계획도 '미저장'으로 떠 저장 버튼이 켜졌다.
  const planSig = p => p ? JSON.stringify([p.mode, p.fwd, p.monthly]) : ''
  const simUnsaved = useMemo(() => !!simPreview && (!S || planSig(simPreview) !== planSig(S)), [simPreview, S])
  // Event(blackouts)까지 의존성에 포함 → 스케줄에 Event를 그리면 바로 계획(프리뷰)에 반영된다.
  // 생산관리 첫 화면은 '생산 스케줄까지' 잘리지 않고 한 번에 보여야 한다.
  //   간트 줄을 낮추면 배치 이름이 안 읽히므로, 위쪽 실적·그래프 묶음만 넘친 만큼 축소한다(한두 번에 수렴).
  // 다시 맞출 때 — 글꼴이 다 내려와 글자 높이가 바뀐 뒤 · 실적 묶음 자체의 크기가 바뀐 뒤(그림·표가 늦게 차는 경우).
  //   아래 맞춤은 그리기마다 돌지만, 그 뒤로 아무것도 다시 안 그리면 1분 시계가 돌 때까지 1px 넘친 채 스크롤바가 남았다
  const [, setFitTick] = useState(0)
  useEffect(() => { let alive = true
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (alive) setFitTick(t => t + 1) })
    return () => { alive = false } }, [])
  useEffect(() => { const el = kpiRef.current; if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setFitTick(t => t + 1)); ro.observe(el); return () => ro.disconnect() }, [tab, prodView, H])
  useLayoutEffect(() => {
    const el = kpiRef.current; if (!el || tab !== 'prod' || prodView !== 'sum') return
    const main = el.closest('main'); if (!main) return
    const over = main.scrollHeight - main.clientHeight, nat = el.offsetHeight   // nat = 축소 전 원래 높이(transform은 offsetHeight에 안 잡힌다)
    const lanes = (H.lanes || []).length || 11
    if (nat <= 0) return
    // 1px 이라도 넘치면 맞춘다 — 2px 까지 봐 주면 1707×843(배율 150%)에서 2px 넘친 채 본문 스크롤바가 남았다
    if (over <= 0) {
      // 남는 높이는 **간트 줄이 먼저** 쓴다 — 화면 바닥이 비지 않게 줄을 키워 채운다(최대 CAL_ROW_MAX). 실적 묶음은 그대로 둔다
      //   (현장: "생산 스케줄은 최대한 화면에 맞게 크게, 실적 카드는 이 정도면 됨"). 줄 하나(설비 수 × 1px)만큼도 안 남으면 그대로.
      //   남는 높이는 **화면 바닥 − 내용 끝**으로 잰다 — scrollHeight 는 내용이 짧아도 clientHeight 밑으로 안 내려가 늘 0 이었다.
      const mr = main.getBoundingClientRect()
      const end = Math.max(...[...main.children].map(c => c.getBoundingClientRect().bottom))
      const slack = Math.floor(mr.bottom - (parseFloat(getComputedStyle(main).paddingBottom) || 0) - end)
      if (slack >= lanes && calRow < CAL_ROW_MAX) { setCalRow(r => Math.min(CAL_ROW_MAX, r + Math.floor(slack / lanes))); return }
      // 줄이 최대인데도 넉넉히 남으면 실적 묶음을 되살린다(40px 여유 — 줄었다 컸다 떨리지 않게)
      if (slack > 40 && kpiZ < 1) setKpiZ(z => Math.min(1, z + slack / nat / 2))
      return
    }
    if (nat !== kpiH) setKpiH(nat)
    // 넘치면 — 남는 높이로 키워 둔 간트 줄부터 기본(CAL_ROW)까지 되돌리고, 그다음 실적 묶음, 그다음 간트 줄(기본 아래)
    if (calRow > CAL_ROW) { setCalRow(Math.max(CAL_ROW, calRow - Math.ceil(over / lanes))); return }
    const want = Math.max(KPI_ZOOM_MIN, kpiZ - Math.max(over, 3) / nat)   // 넘친 높이만큼만 줄인다(최소 3px — 소수 배율의 반올림으로 1px 이 남아도 한 번에 끝난다 · 너무 작으면 글씨를 못 읽으니 하한)
    if (want < kpiZ - 0.004) { setKpiZ(want); return }
    // 위 묶음을 하한까지 줄였는데도 넘치면 간트 줄 높이를 낮춘다 — 설비 11줄이라 1px만 낮춰도 11px가 준다.
    //   두 가지를 한 번에 줄이지 않는 이유: 글씨가 읽히는 쪽(간트 막대 이름)을 최대한 늦게 건드린다.
    const nextRow = Math.max(CAL_ROW_MIN, calRow - Math.ceil(over / lanes))
    if (nextRow < calRow) setCalRow(nextRow)
  })
  useEffect(() => { const f = () => { setKpiZ(1); setFlowZ(1); setCalRow(CAL_ROW) }; window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [])   // 창이 커지면 원래 크기부터 다시 맞춘다
  // 설비 탭 흐름도 — **첫 화면에 다 들어오는** 데까지 키운다(현장: "탱크 카드가 커진 건 좋은데 한 화면에 다 들어오게").
  //   높이 한계 = 화면(main) 높이 − 흐름도 위쪽(탭 줄·카드 여백) − 아래 여백(카드·화면 바닥). 폭 한계 = 옆 칸(공정 메모·작업허가)
  //   최소 폭을 뺀 폭, 최대 FLOW_ZOOM_MAX. 16:9 화면에서는 대개 높이가 먼저 차므로 남는 폭은 탱크 카드를 **옆으로** 넓혀 쓴다
  //   (키는 그대로라 높이 한계가 안 바뀐다 — 남는 폭이 오른쪽 빈칸으로 남지 않게). 한계는 모두 배율·카드 폭과 무관한 값으로
  //   재므로 키웠다 줄였다를 되풀이하지 않는다. 옆 칸이 아래로 내려가는 좁은 화면이면 그 칸은 셈에서 뺀다(어차피 내려 본다).
  useLayoutEffect(() => {
    const el = flowRef.current; if (!el || tab !== 'prod' || prodView !== 'flow') return
    const main = el.closest('main'), row = el.parentElement, body = row && row.parentElement, card = body && body.parentElement
    if (!main || !row || !card) return
    const r = el.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return
    const natW = r.width / flowZ, natH = r.height / flowZ                     // 배율 1 일 때의 크기
    const fixW = natW - FLOW_COLS * flowCardW                                 // 카드 다섯 칸을 뺀 폭(화살표·간격) — 카드 폭과 무관
    const side = row.children[1]
    // 옆 칸은 **최소 폭**만 잡고 잰다 — 옆 칸이 남는 폭을 채우는(flex-1) 칸이라 지금 폭으로 재면 흐름도가 영영 못 커진다
    const sideW = side && getComputedStyle(row).flexDirection === 'row' ? (parseFloat(getComputedStyle(side).minWidth) || side.getBoundingClientRect().width) + 16 : 0
    const room = row.clientWidth - sideW - 2                                  // 흐름도가 쓸 수 있는 폭
    const zW = room / (fixW + FLOW_COLS * FLOW_CARD_W)                        // 카드가 기본 폭일 때 폭이 차는 배율
    const px = (e, k) => parseFloat(getComputedStyle(e)[k]) || 0
    const top = r.top - main.getBoundingClientRect().top + main.scrollTop    // 흐름도 윗변까지(화면 맨 위에서) — 흐름도 배율과 무관
    let below = px(body, 'paddingBottom') + px(card, 'borderBottomWidth') + px(main, 'paddingBottom')   // 흐름도 아래로 남겨야 하는 여백
    for (let e = card; e && e !== main; e = e.parentElement) below += px(e, 'marginBottom') + (e === card ? 0 : px(e, 'paddingBottom') + px(e, 'borderBottomWidth'))
    const zH = (main.clientHeight - top - below) / natH                       // 첫 화면에 다 드는 한계
    const want = Math.max(FLOW_ZOOM_MIN, Math.min(FLOW_ZOOM_MAX, zW, zH))
    const cw = Math.round(Math.max(FLOW_CARD_W, Math.min(FLOW_CARD_W_MAX, (room / want - fixW) / FLOW_COLS)))
    if (Math.abs(want - flowZ) > 0.01) setFlowZ(want)
    if (Math.abs(cw - flowCardW) >= 2) setFlowCardW(cw)
  })
  useEffect(() => { getManual().then(j => { const r = j.rows || []; manualRef.current = r; setManual(r) }).catch(() => {}) }, [])   // 사람이 꽂아 둔 배치 불러오기
  // 꽂은 자리가 실제로 언제 서는지 — 요청보다 6h 넘게 늦으면 '밀린 것'으로 본다(설비가 차 있거나 뒤에 꽂은 고정이 앞을 밀어낸 경우)
  const latePins = (rows, res) => (rows || []).filter(m => (m.kind || 'batch') === 'batch').map(m => {   // 시각을 꽂은 배치만 — 늦춤·새 이름·뺌·합침은 시각을 꽂은 것이 아니다
    const st = Math.min(...res.fwd.filter(x => String(x.batch) === String(m.name) && !x.carry).map(x => x.start), Infinity)
    return isFinite(st) && st - m.t > 6 ? { name: m.name, t: m.t, st } : null
  }).filter(Boolean)
  // 수동 배치를 저장하고 곧바로 계획을 다시 짠다 — 그 자리는 고정, 나머지가 옆으로 비켜난다
  // 계획이 새로 나올 때마다 다시 잰다 — 새로고침 직후나 Event·목표를 바꿔 계획이 달라졌을 때도
  //   칩이 '요청 시각'만 보여 주면 실제로 밀린 것을 알 수 없다.
  useEffect(() => {
    if (!simPreview || !simPreview.fwd) return
    setPinLate(Object.fromEntries(latePins(manual, simPreview).map(x => [x.name, x.st])))
  }, [simPreview, manual])
  // 계획 막대 편집을 반영한다 — 생산계획 탭은 미리보기(💾 저장해야 생산관리), **생산관리 탭은 그 자리에서 저장까지**(보고 있는 계획을 고친 것이라).
  //   생산계획 탭에 저장 안 한 미리보기가 있으면 생산관리에서 고쳐도 저장하지 않는다 — 저장하면 그 미리보기(Event 등)까지 함께 확정된다.
  const afterPlanEdit = (res, fromProd, wasClean) => {
    if (!res || !res.fwd || !fromProd) return res
    if (!wasClean) { showToast('미리보기에만 반영', 'warn', '생산계획 탭에 저장 안 한 계획이 있어 생산관리에는 아직입니다 — 생산계획 탭에서 저장'); return res }
    return savePlan({ fwd: res.fwd, monthly: res.monthly, wip: res.wip, pre_util: res.pre_util, mode: res.mode, cur_month: res.cur_month,
      blk: blackouts, manual: manualRef.current || [], b_pending: res.b_pending, waits: res.waits, stuck: res.stuck, carry_old: res.carry_old })
      .then(() => { setS(res); const dr = lastDropRef.current || []   // 서버가 거른 것이 있으면 그 사유를 같이(토스트 한 칸이라 따로 띄우면 덮인다)
        if (dr.length) showToast(`계획을 고쳐 저장 · ${dr.length}건 제외`, 'warn', dr.map(x => `${x.name} — ${x.why}`).join(' / '))
        else showToast('계획을 고쳐 저장했습니다', 'ok', '생산관리 스케줄에 반영됐습니다'); return res })
      .catch(() => { showToast('저장 실패', 'warn', '서버 확인 필요'); return res })
  }
  const planEditManual = (rows, fromProd) => { const wasClean = !simUnsaved; setPlanEd(null)
    return applyManual(rows).then(res => afterPlanEdit(res, fromProd, wasClean)) }
  const planEditDrain = (keys, why, fromProd) => { const wasClean = !simUnsaved; setPlanEd(null); lastDropRef.current = []
    return setDrained(keys, why).then(() => getHistory()).then(h => { setH(h); return runGlobal() })
      .then(res => { if (!fromProd && res && res.fwd) showToast('끝내기 반영', 'ok', '미리보기에 반영 — 저장해야 생산관리에 반영'); return afterPlanEdit(res, fromProd, wasClean) })
      .catch(() => showToast('반영 실패', 'warn', '서버 확인 필요')) }
  const applyManual = rows => { manualRef.current = rows   // 응답을 기다리는 동안 들어오는 조작도 이 목록을 이어받게 한다
    return saveManual(rows).then(j => { const kept = j.rows || []; manualRef.current = kept; setManual(kept)
    // 서버가 뺀 자리(같은 이름 중복·이월 배치)는 사유까지 보여준다 — 조용히 사라지면 왜 안 보이는지 알 수 없다
    const drop = j.dropped || []
    lastDropRef.current = drop                               // 생산관리에서 고쳐 바로 저장할 때 저장 토스트가 이 사유를 함께 말한다
    // 토스트는 슬롯이 하나라 연달아 두 번 부르면 앞것이 보이기 전에 덮인다 — 한 번으로 합친다.
    const n = kept.length
    if (drop.length) showToast(`직접 정한 계획 ${n}건 · ${drop.length}건 제외`, 'warn',
      drop.map(x => `${x.name} — ${x.why}`).join(' / '))
    else if (n === 0) showToast('고정 전부 해제', 'ok', '자동 계획으로 되돌렸습니다')
    else showToast(`직접 정한 계획 ${n}건`, 'ok', '미리보기에 반영 — 저장해야 생산관리·작업지시서에 반영')
    // 계획이 돌아오면 **꽂아 둔 자리 전부**를 다시 본다 — 방금 끈 것만 보면, 뒤에 꽂은 고정이
    //   먼저 꽂아 둔 배치를 밀어냈을 때 아무도 그 사실을 말해 주지 않는다.
    return runGlobal().then(res => {
      if (!res || !res.fwd) return res                       // 옛 요청의 결과이거나 실패 — 이 계획으로 안내하면 안 된다
      const late = latePins(kept, res)
      setPinLate(Object.fromEntries(late.map(x => [x.name, x.st])))
      // 시작 시각을 정한 공정이 그보다 늦게 섰으면 — 앞 공정이 끝나고 설비가 비는 때가 그 뒤다
      const lateD = (kept || []).filter(m => m.kind === 'delay').map(m => {
        const names = new Set([String(m.name), ...(kept || []).filter(x => x.kind === 'rename' && x.from === m.name).map(x => String(x.name))])
        const st = Math.min(...res.fwd.filter(x => names.has(String(x.batch)) && edKind(x.lane) === m.step).map(x => x.start), Infinity)
        return isFinite(st) && st - m.t > 1 ? { name: m.name, step: m.step, t: m.t, st } : null }).filter(Boolean)
      if (late.length) showToast(late.length === 1 ? `${late[0].name} — 설비 점유 중` : `고정 ${late.length}건이 뒤로 밀렸습니다`, 'warn',
        late.map(x => `${x.name} ${V.fmtDT(H, x.t)} → ${V.fmtDT(H, x.st)}`).join(' / '))
      else if (lateD.length) showToast(`정한 시각보다 늦게 시작 ${lateD.length}건`, 'warn',
        lateD.map(x => `${x.name} ${V.STEPNM[x.step] || V.STEPNM[x.step + '_A'] || x.step} ${V.fmtDT(H, x.t)} → ${V.fmtDT(H, x.st)}(앞 공정·설비가 비는 때)`).join(' / '))
      return res
    }) }) }
  useEffect(() => { if (H) runGlobal() }, [H, mode, cfgOver, blackouts])
  // Event 입력 = note로 기록(localStorage) → 배치 리포트 특이사항에 자동 연동(viz.batchData가 읽음)
  useEffect(() => {
    if (!H) return   // 데이터가 없으면 기록할 것도 없다
    try {
      // Event 구간을 사람이 읽을 수 있는 형태(설비 이름·'7/1~7/3')로 바꾼다(b = Event 구간 1건)
      const evs = blackouts.map(b => { const s = V.dateAt(H, b.start_h), e = V.dateAt(H, b.end_h - 1)   // 시작·끝 시각을 날짜로 변환
        return { lane: b.lane, laneLabel: (H.lanes.find(l => l.id === b.lane) || {}).label || b.lane, start_h: b.start_h, end_h: b.end_h,
                 when: `${s.getMonth() + 1}/${s.getDate()}~${e.getMonth() + 1}/${e.getDate()}`, reason: b.reason || '', rec: !!b.rec,
                 y: s.getFullYear(), m: s.getMonth() + 1 } })   // 연·월 — 이력을 연도별·월별로 걸러 보려면 기간 문자열만으로는 부족하다
      localStorage.setItem('fp_events', JSON.stringify(evs))   // 배치리포트 연동용 스냅샷
      // 영구 누적 로그 — 날짜 범위별로 그룹핑(설비 무관, 같은 기간 여러 설비=1건). 신규만 append.
      let log = []; try { log = JSON.parse(localStorage.getItem('fp_event_log') || '[]') } catch { log = [] }   // 기존 이력 읽기(깨져 있으면 빈 목록부터)
      const sigs = new Set(log.map(x => x.sig)); let added = false   // 이미 기록된 것들의 고유 표시 모음 = 중복 기록 방지용
      // 묶음마다 이력 한 줄씩 — **칩과 같은 자로 묶는다**(evGroups). 두 곳이 다른 자로 묶으면
      //   이력에서 고친 것이 어느 Event 인지 못 찾는다.
      const curSigs = new Set()   // 지금 계획에 실제로 걸려 있는 Event들의 고유 표시
      evGroups(H, blackouts).forEach(g => { const laneStr = g.lanes.join(', ')
        curSigs.add(g.sig); sessionSigs.current.add(g.sig)
        if (sigs.has(g.sig)) return
        log.unshift({ sig: g.sig, ts: stampNow(), period: g.when, lanes: laneStr, reason: g.reason || '(내용 미입력)', action: '등록', y: g.y, m: g.m, rec: g.rec }); added = true })   // 최신 기록이 맨 위로
      // 계획에서 지운 Event는 이력에서도 지운다 — 화면 칩에서 뺀 것이 이력에 취소선으로 남으면 헷갈린다.
      //   Event 지정(blackouts)은 새로고침하면 비므로, 이번 세션에서 실제로 걸었던 것(sessionSigs)만 지워야
      //   지난 세션 기록까지 잘못 사라지지 않는다.
      const nBefore = log.length
      log = log.filter(x => !sessionSigs.current.has(x.sig) || curSigs.has(x.sig))
      if (log.length !== nBefore) added = true
      if (added) { log = log.slice(0, 200); localStorage.setItem('fp_event_log', JSON.stringify(log)); setEventLog([...log]) }   // 바뀐 게 있을 때만 저장(최대 200건까지)
    } catch { /* ignore */ }
  }, [blackouts, H])
  // 1분마다 화면을 새로 그린다 — 간트의 '현재 시각' 선과 진행률이 시간에 따라 움직이도록. 화면을 떠나면 타이머 정리
  useEffect(() => { const t = setInterval(() => setTick(x => x + 1), 60000); return () => clearInterval(t) }, [])
  /* 실데이터를 볼 때만 주기적으로 다시 받는다 — 사내 수집이 10분마다 구간을 갱신하므로
     그대로 두면 화면이 '처음 연 시각의 세상'에 머문다(사람이 새로고침해야 최신이 보인다).
     **연습(더미) 모드에서는 걸지 않는다**: 바뀌는 것이 없는데 계획 계산만 되풀이된다.
     사람이 무언가 저장하는 중(busy)에는 건너뛴다 — 방금 보낸 값이 옛 응답으로 덮이지 않게. */
  const live = !!(H && H.mes)
  // **값이 바뀌었을 때만 받아 온다.** 예전에는 5분마다 자료를 통째로 다시 받아 화면을 새로 그렸는데,
  //   대부분의 회차는 같은 값이라 다시 그릴 이유가 없었다 — 그러면서 입력 중이던 칸만 되돌아갔다.
  //   지금은 작은 표시(`/api/stamp` · 실적 파일이 바뀐 시각)만 1분마다 묻고, 그것이 달라진 회차에만
  //   자료를 받는다. 실적은 수집이 돌 때만 바뀌므로 화면이 흔들리는 일이 거의 없다.
  const stampRef = useRef(null)
  useEffect(() => {
    if (!live) return
    const t = setInterval(() => {
      if (busyRef.current) return
      getStamp().then(s => {
        if (!s || s.src == null) return
        const v = `${s.src}|${s.db}`                                     // 실적 파일 · 저장소 둘 다
        if (stampRef.current == null) { stampRef.current = v; return }   // 처음 본 값은 기준으로만 둔다
        if (v === stampRef.current) return                               // 안 바뀌었으면 아무 일도 안 한다
        stampRef.current = v
        return getHistory().then(h => setH(h))
      }).catch(() => { /* 잠깐 못 받아도 화면은 그대로 둔다 */ })
    }, 60 * 1000)
    return () => clearInterval(t)
  }, [live])
  // 창 크기가 바뀌면 달력 폭을 다시 재서 그래프 가로 크기를 맞춘다(useLayoutEffect = 화면에 그려지기 직전에 실행)
  useLayoutEffect(() => { const f = () => { if (calRef.current) setCalW(calRef.current.clientWidth) }; f(); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) })

  if (!H) return <div style={{ padding: 60, color: 'var(--silver)' }}>불러오는 중…</div>   // 서버 데이터가 아직 안 왔으면 아무것도 안 그림(로딩 중)
  const curYear = H.dash.year, selYear = year ?? curYear   // 실제 올해 / 화면에서 보고 있는 연도(안 고르면 올해)
  const D = (H.dash_by_year && H.dash_by_year[selYear]) || H.dash, MONTHS = H.month_labels   // D = 보고 있는 연도의 대시보드 숫자들, MONTHS = 월 이름 목록
  const setYearAndMonth = y => { setYear(y); const dd = (H.dash_by_year && H.dash_by_year[y]) || H.dash; setPerfM(dd.cur_month); setDayM(dd.cur_month); setUnitM(dd.cur_month) }   // 연도를 바꾸면 위 카드들은 그 연도의 기준 달로(간트는 제 달 그대로)
  const mv = (which, n) => { const set = which === 'prod' ? setCurP : setCurS, v = which === 'prod' ? curP : curS; set(Math.max(0, Math.min(MONTHS.length - 1, v + n))) }   // ◀▶ 달 이동. 1월 앞·12월 뒤로는 못 넘어가게 제한
  const calOpt = (cur, extra) => ({ cur, width: calW, ...extra })   // 달력 그리기 옵션 만들기(cur = 보여줄 달, extra = 추가 옵션)
  // 시뮬 캘린더 창 = 계획월(simMonth)을 따라감. 당월이면 **그 달 1일(−5일)부터** 오늘 +31일(적어도 그 달 끝 +5일)까지, 다른 달이면 그 달 전체 ± 5일.
  //   전에는 당월을 오늘 −10일부터만 보여 줘서 달 후반에 지난 정비(예: 28일에 20일 정비)를 그릴 자리가 없었다(현장 2026-10-28). 지난 구간도 그릴 수 있어야 한다(기록용).
  // 줄 높이는 생산관리 간트와 같은 값(calRow) — 현장: "생산관리 탭 생산 스케줄 그래프 정도 크기 · 생산계획 그래프는 너무 뚱뚱함"(따로 남는 높이까지 키우지 않는다)
  const simCalOpt = (extra = {}) => { const _sm = simMonth ?? H.cur_month
    if (_sm !== H.cur_month) return calOpt(_sm, { padL: 5, padR: 5, row: calRow, ...extra })
    const td = Math.floor(H.today_h / 24), m0 = Math.floor((H.ms[H.cur_month] || 0) / 24), m1 = Math.ceil((H.ms[H.cur_month + 1] || 0) / 24)
    return calOpt(curS, { fromTodayDays: Math.max(31, m1 + 5 - td), fromTodayBack: Math.max(10, td - m0 + 5), row: calRow, ...extra }) }
  // 누른 자리 — 막대 위였는지도 적는다(못 옮기는 막대를 끌었는지 놓을 때 판정한다)
  const downAt = e => { const r = e.target.closest && e.target.closest('[data-bid]')
    return { x: e.clientX, y: e.clientY, bar: !!r && r.getAttribute('data-bid') !== '정비' } }
  // 못 옮기는 막대(실적·이미 시작한 공정)를 끌어 다른 자리에서 놓았을 때 — 클릭은 두 자리의 공통 조상에 떨어져 막대를 못 찾으므로
  //   (onCalClick 의 토스트가 안 뜨던 자리) 놓는 순간 알린다. 뒤따르는 클릭은 삼킨다
  const noMoveUp = e => { const da = downAtRef.current
    if (!da || !da.bar || Math.hypot(e.clientX - da.x, e.clientY - da.y) < MOVE_MIN_PX) return false
    downAtRef.current = null; justDraggedRef.current = true; setTimeout(() => { justDraggedRef.current = false }, 350)
    showToast('옮길 수 없는 막대', 'warn', '실적·이미 시작한 공정은 그대로입니다'); return true }
  // 간트 막대를 클릭했을 때 — 그 배치의 리포트 팝업을 연다
  const onCalClick = e => { if (maintMode) return
    if (justDraggedRef.current) { justDraggedRef.current = false; return }   // 드래그를 놓은 자리에 다른 막대가 있어도 리포트를 열지 않는다
    const da = downAtRef.current; downAtRef.current = null
    const r = e.target.closest('[data-bid]'); if (!r) return; const id = r.getAttribute('data-bid'); if (id === '정비') return
    // 누른 채 움직였다 = 끌기. 못 옮기는 막대(실적·지금 도는 공정)를 끌었어도 팝업은 띄우지 않는다(현장: "막대 옮기는 건 팝업 없이")
    if (da && Math.hypot(e.clientX - da.x, e.clientY - da.y) >= MOVE_MIN_PX) { showToast('옮길 수 없는 막대', 'warn', '실적·이미 시작한 공정은 그대로입니다'); return }
    // 생산관리 탭에서는 **세부 공정 그래프**를 바로 연다 — 리포트를 거쳐 한 번 더 누르는 수고를 던다. 그래프 안
    //   '배치 리포트' 카드가 리포트로 간다. 생산계획 탭은 그대로 리포트(거기선 막대를 끌어 옮기는 일이 주다).
    // **계획 막대(옅은 막대)는 편집** — 배치 번호 바꾸기 · 계획 제외(시각은 끌어서). 실적 막대는 전처럼 그래프·리포트
    const _pb = planBarOf(id, r.getAttribute('data-lane') || '', +(r.getAttribute('data-s') || r.getAttribute('data-t'))); if (_pb) { setPlanEd(_pb); return }
    if (tab === 'prod') { const card = graphCardOf(id, r.getAttribute('data-lane') || '', +(r.getAttribute('data-s') || r.getAttribute('data-t')), +(r.getAttribute('data-e') || 0), r.getAttribute('data-stm') || ''); if (card) { setProcCard([card]); return } }
    setBatch({ id, t: +r.getAttribute('data-t') }) }
  // 계획 막대인가 — 지금 탭이 그리는 계획(생산계획 탭은 미리보기, 생산관리는 저장 계획)에서 그 막대를 찾는다. 실적 막대면 null
  const planBarOf = (id, lane, s0) => {
    if (!lane || !id || id === '정비') return null
    const src = (tab === 'sim' ? ((simPreview && simPreview.fwd) || (S && S.fwd)) : (S && S.fwd)) || []
    const blk = src.find(b => ('' + b.batch) === id && b.lane === lane && Math.abs(b.start - s0) < 1.01 && !b.inproc && b.kind !== 'maint')
    if (!blk) return null
    const bl = src.filter(b => ('' + b.batch) === id)
    const fill = bl.find(b => b.lane === 'FILL')
    return { id, lane, stream: blk.stream || '', start: blk.start, end: blk.end, carry: !!blk.carry, merge: !!blk.merge,
      isB: V.isRec({ batch: id }), t0: Math.min(...bl.map(b => b.start)), fillEnd: fill ? fill.end : null, tab }
  }
  // 막대 하나를 세부 공정 그래프 카드로 — 실적·계획에서 그 막대를 찾아 정확한 시작·끝·라인을 쓴다(막대의 시각은 반올림돼 있다)
  const graphCardOf = (id, lane, s0, e0, stm) => {
    if (!lane) return null
    const nh = V.nowH(H)
    const blk = [...(H.hist_actual || []), ...(S && S.fwd ? S.fwd : [])].find(b => ('' + b.batch) === id && b.lane === lane && Math.abs(b.start - s0) < 1.01)
    return cardFromBlock(H, blk || { batch: id, lane, stream: stm || '', start: s0, end: e0 || s0 })
  }   // Event 그리는 중이면 무시 / 막대가 아닌 곳이면 무시 / 정비 막대는 리포트가 없으니 무시
  // 마우스 위치(화면 좌표)를 달력의 '몇째 날 · 몇 번째 설비 줄'로 바꿔주는 함수
  const cellFromEvent = e => {
    const svg = simWrapRef.current && simWrapRef.current.querySelector('svg'); if (!svg) return null   // 달력 그림이 없으면 계산 불가
    const r = svg.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top   // 그림 왼쪽 위를 기준으로 한 좌표
    const g = V.calGeom(H, simCalOpt({ shiftOn }))   // g = viz.js가 알려주는 달력의 치수(칸 너비·행 높이·머리글 높이 등)
    let day = Math.floor((x - g.LBL) / g.cw) + g.d0; day = Math.max(g.d0, Math.min(g.d1 - 1, day))   // 가로 위치 → 며칠째. 달력 밖으로 나가지 않게 자른다
    const lane = Math.max(0, Math.min(g.nLanes - 1, Math.floor((y - g.HD) / g.ROW)))   // 세로 위치 → 몇 번째 설비 줄. 역시 범위 밖으로 안 나가게
    // hr = 시간 단위 연속 위치(1h 스냅) — Event를 날짜 통째가 아니라 '10시~18시'처럼 시간까지 고를 수 있게
    const hr = Math.round(Math.max(g.d0, Math.min(g.d1, (x - g.LBL) / g.cw + g.d0)) * 24)
    return { day, lane, x, y, hd: g.HD, hr }
  }
  // ── 계획 막대를 끌어 옮기기 ──────────────────────────────────────────
  //   새 배치 — 끌어 놓으면 그 배치의 착수 시각을 '사람이 꽂은 자리'로 고정하고(manual), 서버가 나머지 계획을 그 자리에 맞춰 다시 짠다.
  //   진행 중 배치의 남은 공정·제품B(T-H055 재처리) — 끈 **그 공정의 시작 시각**을 정한다(kind 'delay' — 앞 공정이 끝나고 설비가 비어야
  //   시작하므로 그보다 이른 시각은 가장 빠른 때가 된다). 실적 막대·지금 도는 공정은 못 옮긴다.
  const MOVE_MIN_PX = 4                            // 누른 채 이만큼 움직이면 '끌기'(팝업 없이 옮긴다), 그보다 덜 움직였으면 '클릭'(편집 팝업).
  //   옛 기준(6h·12px 미만은 클릭)은 생산관리 간트처럼 하루 칸이 좁은 곳에서 끌어도 팝업이 떴다(현장: "막대 옮기는 건 팝업 없이 그냥 옮겨지게")
  // 끌기의 자 — 생산계획 간트(미리보기)와 생산관리 간트(저장 계획)는 달력 창이 다르다
  const dragGeom = which => which === 'prod' ? V.calGeom(H, calOpt(curP, { shiftOn, padL: 5, padR: 5, row: calRow })) : V.calGeom(H, simCalOpt({ shiftOn }))
  const dragPt = (e, which) => { const wrap = which === 'prod' ? prodCalRef.current : simWrapRef.current
    const svg = wrap && wrap.querySelector('svg'); if (!svg) return null
    const r = svg.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
  const batchAt = (e, which) => {                  // 커서 밑에 '옮길 수 있는 계획 막대'가 있으면 그 정보
    const r = e.target.closest && e.target.closest('[data-bid]')
    if (!r) return null
    const id = r.getAttribute('data-bid')
    if (!id || id === '정비') return null
    const lane = r.getAttribute('data-lane') || '', s0 = +(r.getAttribute('data-s') || r.getAttribute('data-t'))
    const src = (which === 'prod' ? (S && S.fwd) : ((simPreview && simPreview.fwd) || (S && S.fwd))) || []   // 생산관리 = 저장 계획, 생산계획 = 미리보기(없으면 저장 계획)
    const blk = src.find(x => String(x.batch) === id && x.lane === lane && Math.abs(x.start - s0) < 1.01 && !x.inproc && x.kind !== 'maint')
    if (!blk || blk.merge) return null               // 실적 막대·지금 도는 공정·합친 배치(원배치가 끝나는 때 선다)는 못 옮긴다
    if (blk.carry || V.isRec(blk)) {                 // 진행 중 배치·제품B — 그 공정의 시작 시각(이름을 바꾼 막대면 원배치 이름으로 건다)
      const rw = (manualRef.current || []).find(m => m.kind === 'rename' && m.name === id)
      const src0 = rw ? rw.from : id, nh = V.nowH(H)
      // 그 배치가 이미 들어간 공정까지는 시각을 못 정한다(서버 `_manual_clean` '이미 ○○ 을 시작했다'와 같은 자 — 한 라인이라도 시작했으면).
      //   A 는 끝나고 B 만 남은 용매제거 막대를 끌면 서버가 걸렀는데 화면은 '저장했습니다'만 말했다 — 못 옮기는 막대로 다룬다
      const reached = Math.max(-1, ...(H.hist_actual || []).filter(a => String(a.batch) === src0 && a.kind !== 'maint' && a.start < nh).map(a => ED_ORDER.indexOf(edKind(a.lane))))
      if (reached >= ED_ORDER.indexOf(edKind(lane))) return null
      return { id, mode: 'step', src: src0, step: edKind(lane), t0: blk.start }
    }
    const t0 = Math.min(...src.filter(x => String(x.batch) === id).map(x => x.start))   // 새 배치 — 그 배치가 시작하는 시각 = 옮길 기준점
    return { id, mode: 'batch', t0, kind: 'batch' }
  }
  const onBatchDown = (e, which = 'sim') => {
    if (which === 'sim' && maintMode) return false
    const b = batchAt(e, which); if (!b) return false
    const c = dragPt(e, which); if (!c) return false
    e.preventDefault()
    const g = dragGeom(which)
    bDragRef.current = { ...b, which, grabX: c.x, grabY: c.y, grabDay: (c.x - g.LBL) / g.cw }
    return true
  }
  const onBatchMove = e => {
    const d = bDragRef.current; if (!d) return false
    const g = dragGeom(d.which), c = dragPt(e, d.which); if (!c) return false
    const dayNow = (c.x - g.LBL) / g.cw
    const dh = Math.round((dayNow - d.grabDay) * 24)          // 끈 거리(시간) — 시간 단위로 스냅
    setBDrag({ id: d.id, which: d.which, step: d.mode === 'step' ? d.step : '', t: d.t0 + dh, dh, px: c.x - d.grabX, py: c.y - d.grabY, x: c.x, y: c.y })
    return true
  }
  const onBatchUp = e => {
    const d = bDragRef.current; if (!d) return false
    bDragRef.current = null
    const cur = bDrag; setBDrag(null)
    if (!cur || Math.hypot(cur.px || 0, cur.py || 0) < MOVE_MIN_PX) return false    // 거의 안 움직였으면 클릭으로 넘긴다(편집 팝업)
    const apply = rows => d.which === 'prod' ? planEditManual(rows, true) : applyManual(rows)   // 생산관리는 보고 있는 계획을 고친 것이라 바로 저장
    justDraggedRef.current = true                              // mouseup 뒤에 오는 click이 리포트를 열지 않게
    setTimeout(() => { justDraggedRef.current = false }, 350)  // click이 안 오는 경로(간트 밖에서 놓음)로 빠져도 다음 클릭을 잡아먹지 않게
    if (!cur.dh) return true                                   // 끌었지만 한 시간이 안 되면 그대로 — 팝업도 안 띄운다
    const nt = Math.round(cur.t * 10) / 10
    if (nt <= V.nowH(H) + 1) { showToast('옮길 수 없음', 'warn', '지금 이후로만 옮길 수 있습니다'); return true }
    if (d.mode === 'step') {                                   // 진행 중 배치·제품B — 그 공정의 시작 시각
      const next = (manualRef.current || []).filter(m => !(m.kind === 'delay' && m.name === d.src && m.step === d.step))
      next.push({ kind: 'delay', name: d.src, step: d.step, t: nt })
      apply(next)
      return true
    }
    let next = (manualRef.current || []).filter(m => m.name !== d.id)     // 같은 배치를 또 옮기면 이전 자리를 갈아끼운다
    next.push({ t: nt, name: d.id, kind: d.kind, step: 'R1' })
    apply(next)                                                // 밀림 안내는 applyManual 한 곳에서 — 꽂아 둔 자리 전부를 최신 계획으로 본다
    return true
  }
  // 끄는 동안 어디로 가는지 — 세로선 + 날짜 쪽지(두 간트가 같은 모양)
  const dragTip = which => { if (!bDrag || bDrag.which !== which) return null
    const g = dragGeom(which), x = g.LBL + (bDrag.t / 24 - g.d0) * g.cw
    return <><div style={{ position: 'absolute', left: x, top: g.HD - 6, bottom: 0, width: 2, background: 'var(--sky)', pointerEvents: 'none', zIndex: 6 }} />
      <div style={{ position: 'absolute', left: x + 6, top: Math.max(2, bDrag.y - 26), background: 'var(--sky)', color: 'var(--ink-on-tint)', border: '1.5px solid var(--line)', boxShadow: 'var(--shadow-hard-sm)', borderRadius: 6, padding: '3px 8px', fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', pointerEvents: 'none', zIndex: 7 }}>
        {bDrag.id}{bDrag.step ? ' ' + (V.STEPNM[bDrag.step] || V.STEPNM[bDrag.step + '_A'] || bDrag.step) : ''} → {V.fmtDT(H, bDrag.t)} ({bDrag.dh > 0 ? '+' : ''}{Math.round(bDrag.dh / 24 * 10) / 10}일)</div></> }
  // 드래그 시작 — Event 모드가 아니거나 머리글 위를 눌렀으면 무시. 등록 카드가 떠 있으면 새 드래그를 받지 않는다(앞 초안을 말없이 덮지 않게)
  const onMaintDown = e => { if (!maintMode || evDraft) return; const c = cellFromEvent(e); if (!c || c.y < c.hd) return; e.preventDefault(); dragRef.current = c; setSelBox({ x: c.x, y: c.y, w: 0, h: 0 }) }
  // 드래그 중 — 선택 사각형 + 시작·끝 시각(1h 스냅)을 함께 보여준다(배치 끌기의 날짜 쪽지와 같은 감각)
  const onMaintMove = e => { if (!dragRef.current) return; const c = cellFromEvent(e); if (!c) return; const s = dragRef.current; setSelBox({ x: Math.min(s.x, c.x), y: Math.min(s.y, c.y), w: Math.abs(c.x - s.x), h: Math.abs(c.y - s.y), hs: Math.min(s.hr, c.hr), he: Math.max(s.hr, c.hr) }) }
  // 드래그 끝 — 선택된 날짜×설비 범위를 Event(설비 사용불가)로 등록한다.
  //   지난 구간도 그릴 수 있다 — 실적·계획은 안 바뀌고, 미리 기록 못 해 누락된 작업을 남기는 '기록용'.
  const onMaintUp = e => { if (!dragRef.current) return; const c = cellFromEvent(e) || dragRef.current, s = dragRef.current; dragRef.current = null; setSelBox(null)
    const la = Math.min(s.lane, c.lane), lb = Math.max(s.lane, c.lane)   // 어느 방향으로 끌었든 작은 값→큰 값 순으로 정리
    let hs = Math.min(s.hr, c.hr), he = Math.max(s.hr, c.hr)   // 선택 구간(1h 스냅) — '10시~18시'처럼 시간까지 고른다
    // 거의 안 끌었으면(2h 미만) 그 날 하루 전체 — 짧은 클릭으로 하루를 통째로 잡던 감각 유지
    if (he - hs < 2) { const d0 = Math.floor(hs / 24); hs = d0 * 24; he = (d0 + 1) * 24 }
    const nowh = V.nowH(H)
    const allPast = he <= nowh   // 전부 과거 = 기록만 가능(계획 시뮬은 오늘부터라 어차피 안 닿는다)
    // 사유·종류를 받는 카드를 띄운다 — 종류는 카드에서 바꿀 수 있고, 등록을 눌러야 목록에 들어간다
    setEvDraft({ la, lb, hs, he, allPast, kind: (evKind === 'rec' || allPast) ? 'rec' : 'block' }) }
  // 초안 + 종류 → 실제로 등록할 구간과 막힌 설비. 카드가 종류를 바꿀 때마다 다시 계산한다
  const evBuild = (d, kind) => { const nowh = V.nowH(H), rec = kind === 'rec' || d.allPast, add = [], blocked = []
    for (let i = d.la; i <= d.lb; i++) { const lane = H.lanes[i].id, lab = H.lanes[i].label
      // 기록 전용·지난 구간은 그린 범위 그대로 — 계획을 안 건드리므로 자르거나 막을 이유가 없다
      if (rec) { add.push({ lane, start_h: d.hs, end_h: d.he }); continue }
      const st = Math.max(d.hs, Math.ceil(nowh))                      // 걸친 구간의 정비(계획 반영)는 오늘 이후만
      // 그 설비에 '지금 반응 중'인 실적이 정비 구간과 겹치면 세울 수 없다(용액이 들어가 있다)
      const busy = H.hist_actual.some(b => b.lane === lane && b.start < nowh && b.end > nowh && b.end > st)
      if (busy) { blocked.push(lab); continue }
      add.push({ lane, start_h: st, end_h: d.he }) }
    const when = add.length ? `${V.fmtDT(H, add[0].start_h)} ~ ${V.fmtDT(H, Math.max(...add.map(x => x.end_h)))}` : `${V.fmtDT(H, d.hs)} ~ ${V.fmtDT(H, d.he)}`
    return { add, blocked, rec, when } }
  // 등록 카드에서 '등록' — 초안을 Event 목록에 붙인다. 취소는 초안만 버린다(아무것도 등록하지 않는다)
  const commitEvDraft = (reason, kind) => { const d = evDraft; if (!d) return
    const { add, blocked, rec } = evBuild(d, kind)
    if (!add.length) { showToast('등록할 설비가 없습니다', 'error', blocked.length ? '반응 중인 설비는 세울 수 없습니다 — 정비(정지X)로 바꾸면 기록으로 남길 수 있습니다' : ''); return }
    setEvDraft(null)
    setBlackouts(bs => [...bs, ...add.map(x => ({ ...x, reason, rec }))])   // 기존 Event 목록 뒤에, 방금 잡은 구간들에 사유·종류를 붙여 덧붙인다(x = 구간 1건)
    // 칩 목록은 달마다 보여 주므로, 다른 달을 보는 중이면 방금 만든 것이 안 보인다 — 그 달로 옮긴다
    if (add.length) setEvM(V.dateAt(H, add[0].start_h).getMonth() + 1)
    if (rec) showToast('정비(정지X) 등록', 'ok', '배치는 밀리지 않습니다 — 간트 표시·이력·배치 리포트 특이사항에만 남습니다(저장해야 유지)')
    else showToast('정비(정지) 등록' + (blocked.length ? ` · ${blocked.join(', ')} 제외(반응 중)` : ''), 'ok', '겹치는 배치가 뒤로 밀립니다 — 적용으로 계획을 다시 돌리고 저장해야 유지됩니다') }

// ════════ [17-b] 월 성적표 — 한 달을 다섯 축으로 점수화 ════════
// **점수는 요약이지 근거가 아니다.** 그래서 이 화면은 레이더 옆에 늘 실제 값과 산식을 같이 놓는다.
//   정규화 구간(0점/10점이 되는 지점)을 화면에 적어 두는 이유도 같다 — 구간을 좁게 잡으면 점수가
//   과장되고 넓게 잡으면 아무 달이나 만점이 된다. 판단은 사람이 하고, 그러려면 기준이 보여야 한다.
// 목표가 있는 지표(생산·수율·병목)는 **목표를 넘기면 만점**이다 — 목표는 이미 계획에서 정한
//   기준이라, 성적표가 그 위에 또 다른 잣대를 세우면 두 숫자가 서로 다른 답을 낸다.
//   목표가 없는 지표(품질 이탈·재공)는 0이 만점이고, 0점이 되는 지점만 실측 분포에서 잡는다.
// 레이더 한 변의 크기. 월 성적표 카드는 세로선으로 반씩 갈리고(반칸 ≈314) 그 안에 오각형이
//   가운데 놓이므로, 이 값이 곧 좌우 여백을 정한다(≈25씩). 지난달·이번달·연간 셋이 같은
//   크기라야 오각형 넓이를 서로 견줄 수 있다 — 레이더는 넓이로 읽는 그림이다.
const RAD = 230
// color = 면·스파크라인용 파스텔, text = 이름표 글씨용 시맨틱 토큰 — 파스텔을 11px 글씨에 쓰면 크림 위에서 안 읽힌다
// 재공 0점 기준(h) — 2026-10-24 부터 총 대기는 대기한 시간을 모두 센다(전에는 합류 전 A·B 라인 대기를 절반씩 · 그때 250h).
//   합류 전 대기가 두 배로 잡히므로 기준도 두 배로 둬 점수 눈금을 그대로 둔다(합류 뒤 대기는 전에도 다 셌으니 그만큼만 점수가 조금 오른다).
const WIP_ZERO = 500
const scoreAxes = yTgt => ([
  { key: 'ach', label: '생산 달성', color: V.C.good, text: 'var(--good)', lo: 0, hi: 100, rule: '100%=10점 · 0%=0점' },
  { key: 'yld', label: '수율', color: V.C.batches[2], text: 'var(--info)', lo: Math.max(0, yTgt - 10), hi: yTgt, rule: `${yTgt}%=10점 · ${Math.max(0, yTgt - 10)}%=0점` },
  // 이탈률만 보면 이탈 없는 달이 전부 만점이라 달끼리 구분이 안 된다. 규격(3σ) 안이면 9점을 깔고,
  //   그 위 1점은 **중심에서 얼마나 떨어져 있나**로 가른다(평균 0σ→10.0 · 1σ→9.7 · 3σ→9.0).
  //   이탈이 있으면 9점 밑으로 — 이탈률 6%에서 0점.
  { key: 'qc', label: '품질', color: V.C.lilac, text: 'color-mix(in srgb, var(--lilac) 45%, var(--ink))', raw: 'sigma', rule: '여유 0σ=10점 · 3σ=9점 · 이탈 6%=0점' },
  { key: 'wip', label: '재공', color: V.C.prodB, text: 'var(--warn)', lo: WIP_ZERO, hi: 0, rule: `0h=10점 · ${WIP_ZERO}h=0점` },
  // 병목 점유율은 축으로 쓰지 않는다 — 목표가 작은 달에 분모가 같이 작아져 값이 터지고(실측 234%),
  //   대부분의 달이 100%를 넘겨 만점으로 눌려 달끼리 구분이 안 됐다. 대신 **배치가 계획한 속도로
  //   흘렀나**를 본다: 분모가 그 배치의 실제 소요라 목표 크기에 휘둘리지 않는다.
  { key: 'lead', label: '리드타임', color: V.C.batches[7], text: 'var(--info)', lo: 70, hi: 100, rule: '계획=10점 · 1.4배=0점' },
])
// 값 → 0~10. lo가 hi보다 크면 '낮을수록 좋은' 지표(이탈률·대기)로 자동 처리된다.
function axScore(v, a) {
  // sigma 축은 값이 객체({bad, z, n})다 — isNaN 검사를 먼저 하면 객체가 NaN으로 판정돼 통째로 null이 된다
  if (a.raw === 'sigma') {
    // v = {bad: 이탈 비율(%), z: 규격 안 측정치의 평균 |z|}
    if (!v || v.n === 0) return null
    if (v.bad > 0) return Math.max(0, 9 * (1 - Math.min(1, v.bad / 6)))
    return 9 + Math.max(0, Math.min(1, 1 - (v.z || 0) / 3))
  }
  if (v == null || isNaN(v)) return null
  return Math.max(0, Math.min(10, (v - a.lo) / ((a.hi - a.lo) || 1) * 10))
}

  // ════════ [17-c] 월 성적표 화면 ════════
  // 한 달 마감 때 '어느 축이 무너졌나'를 한 장으로 본다. 레이더는 모양만 보고, 판단은 옆의 값 표로.
  const ScoreTab = () => {
    // 달별 원값은 **서버가 연도별로 쌓아 둔 기록**(score_hist)에서 읽는다. 화면에서 계산하면 해가
    //   바뀌는 순간 지난해 성적을 다시 만들 수 없다 — 1월에 작년 12월과 나란히 보려면 기록이 필요하다.
    //   기록에는 원값만 있고 점수(0~10) 환산은 여기서 한다: 기준을 바꿔도 지난 기록을 그대로 쓴다.
    const SH = H.score_hist || {}
    // 연도·달을 시간순으로 편 목록 — 연도 경계는 여기서 자연히 이어진다
    // 훅을 쓰지 않는다 — 이 함수는 ProdTab 처럼 **함수 호출**(`ScoreTab()`)로 그린다. `<ScoreTab />` 로 그리면 App 이 다시 그릴 때마다
    //   (1분 시계·티커·토스트) 새 컴포넌트로 취급돼 탭 전체가 다시 서고, 열려 있던 산정 팝업이 새로고침되듯 깜빡였다(현장 2026-10-21)
    const seq = (() => {
      const out = []
      Object.keys(SH).sort().forEach(y => Object.keys(SH[y]).map(Number).sort((a, b) => a - b)
        .forEach(m => { const r = SH[y][m]
          if (r && (r.ach != null || r.yld != null || r.wip != null)) out.push({ y: +y, m, raw: r }) }))
      return out
    })()
    const AX = scoreAxes(D.yield_target)
    // 기록의 열쇠는 (연도, 그 해의 달 0~11)이다 — 달력 칸 번호(H.ms·H.month_labels 의 자리)는 달력 시작에서 센다
    const [sy0, sm0] = String(H.start_date || '').split('-').map(Number)
    const calIdx = e => sy0 ? (e.y - sy0) * 12 + e.m - ((sm0 || 1) - 1) : e.m
    const scoreOfEntry = e => {
      if (!e) return null
      // **진행 중인 달의 달성은 '진행 대비'로 본다.** 월중 실적을 한 달 계획에 그대로 대면 매달
      //   초에 0점이 찍힌다 — 지금까지 지난 만큼의 계획과 견줘야 '잘 가고 있는지'가 나온다.
      //   (병목은 서버가 창을 오늘에서 끊어 이미 같은 방식으로 낸다.)
      const ci = calIdx(e)
      const el = e.raw.part && H.ms[ci + 1] != null
        ? Math.max(0.05, Math.min(1, (H.today_h - H.ms[ci]) / (H.ms[ci + 1] - H.ms[ci]))) : 1
      const raw = e.raw.part && e.raw.ach != null ? Object.assign({}, e.raw, { ach: e.raw.ach / el }) : e.raw
      const sc = {}
      AX.forEach(a => { sc[a.key] = axScore(raw[a.key], a) })
      const got = AX.map(a => sc[a.key]).filter(v => v != null)
      return { raw, raw0: e.raw, el, sc, y: e.y, m: e.m, part: !!e.raw.part,
               total: got.length ? got.reduce((x, y2) => x + y2, 0) / got.length : null }
    }
    // 고른 달 — 기본은 이번 달(기록의 마지막). 칩으로 고른 달이 기록에 있으면 그 달.
    const iPick = scoreSel ? seq.findIndex(e => (e.y + '|' + e.m) === scoreSel) : -1
    const iSel = iPick >= 0 ? iPick : seq.length - 1        // 고른 적이 없으면 기록의 마지막(=이번 달)
    const cur = scoreOfEntry(seq[iSel])
    const prev = scoreOfEntry(seq[iSel - 1])          // 바로 앞 달 — 1월이면 작년 12월이 여기로 온다
    // 추이 — 고른 달을 끝으로 최근 8개월(연도를 넘어가도 그대로 이어진다)
    const trend = seq.slice(Math.max(0, iSel - 7), iSel + 1)
    // 연간(YTD) — 고른 달이 속한 해의 마감된 달을 합산. 원값의 합이라 생산이 많은 달이 무겁게 반영된다.
    const yearOf = cur ? cur.y : D.year
    const yr = (() => {
      const ms = seq.filter(e => e.y === yearOf && !e.raw.part)
      const sumP = ms.reduce((a, e) => a + (+e.raw.plan || 0), 0), sumA = ms.reduce((a, e) => a + (+e.raw.prod || 0), 0)
      const yl = sumA > 0 ? ms.reduce((a, e) => a + (+e.raw.yld || 0) * (+e.raw.prod || 0), 0) / sumA : null
      const qn = ms.reduce((a, e) => a + ((e.raw.qc && e.raw.qc.n) || 0), 0)
      const qb = ms.reduce((a, e) => a + ((e.raw.qc && e.raw.qc.bad != null ? e.raw.qc.bad * e.raw.qc.n / 100 : 0)), 0)
      // z는 규격 안 측정치의 평균이라 그 수(zn)로 가중해야 한다 — 전체 수로 가중하면 이탈이 많은
      //   달이 부당하게 무거워진다(기록에 zn이 없던 옛 기록은 n으로 대신한다).
      const zn = ms.reduce((a, e) => a + ((e.raw.qc && (e.raw.qc.zn != null ? e.raw.qc.zn : e.raw.qc.n)) || 0), 0)
      const zs = ms.reduce((a, e) => a + ((e.raw.qc && e.raw.qc.z != null
        ? e.raw.qc.z * ((e.raw.qc.zn != null ? e.raw.qc.zn : e.raw.qc.n) || 0) : 0)), 0)
      const wips = ms.map(e => e.raw.wip).filter(v => v != null)
      const uts = ms.map(e => e.raw.lead).filter(v => v != null)
      const raw = { ach: sumP > 0 ? 100 * sumA / sumP : null, yld: yl,
        qc: qn ? { bad: 100 * qb / qn, z: zn ? zs / zn : null, n: qn } : null,
        wip: wips.length ? wips.reduce((a, b2) => a + b2, 0) / wips.length : null,
        lead: uts.length ? uts.reduce((a, b2) => a + b2, 0) / uts.length : null }
      const sc = {}; AX.forEach(a => { sc[a.key] = axScore(raw[a.key], a) })
      const got = AX.map(a => sc[a.key]).filter(v => v != null)
      return { raw, sc, total: got.length ? got.reduce((x, y2) => x + y2, 0) / got.length : null }
    })()
    const loading = !seq.length
    // 이름표 — 같은 해면 '8월', 다른 해면 '25/12'처럼 연도를 붙인다(1월에 작년 12월이 옆에 온다)
    const labOf = e => !e ? '—' : (e.y === D.year ? (e.m + 1) + '월' : `${String(e.y).slice(2)}/${e.m + 1}`)
    const shortOf = e => !e ? '' : (e.y === D.year ? String(e.m + 1) : `${String(e.y).slice(2)}.${e.m + 1}`)
    const keyOf = e => e ? e.y + '|' + e.m : ''
    // 진행 중인 달의 경과 비율 — 설명줄에 '지금까지 지난 만큼과 견준다'를 적기 위해서다
    const elapsed = cur && cur.part && H.ms[calIdx(cur) + 1] != null
      ? Math.max(0, Math.min(1, (H.today_h - H.ms[calIdx(cur)]) / (H.ms[calIdx(cur) + 1] - H.ms[calIdx(cur)]))) : 1
    const fmt = (k, v) => v == null ? '—'
      : k === 'qc' ? (v.bad > 0 ? `이탈 ${v.bad.toFixed(1)}%` : `여유 ${(v.z == null ? 0 : v.z).toFixed(2)}σ`)
      : k === 'wip' ? Math.round(v) + 'h' : Math.round(v) + '%'
    // 점수 색은 두 벌 — 글씨는 시맨틱 글씨 토큰(크림·밤 양쪽에서 읽히는 진한 톤), 게이지 호는 파스텔 면 색
    const scol = v => v == null ? 'var(--pewter)' : v >= 8 ? 'var(--good)' : v >= 5 ? 'var(--warn)' : 'var(--bad)'
    const sfill = v => v == null ? V.C.planBar : v >= 8 ? V.C.good : v >= 5 ? V.C.warn : V.C.bad
    // 기록이 하나도 없는 경우(첫 달이 아직 시작 전) — 계속 '불러오는 중'으로 두면 고장으로 보인다
    // 점수를 누르면 그 점수를 어떻게 셌는지 — 고른 달의 실제 값을 산식에 넣어 보인다(현장: "점수마다 누르면 어떻게 산정하는지").
    //   기준은 표의 '점수 기준'과 같은 축 정의(scoreAxes·axScore)에서 나오고, val 은 깎기(0~10) 전 값이다
    const n1 = v => (Math.round(v * 10) / 10).toFixed(1)
    const howOf = k => {
      if (!cur) return null
      const r = cur.raw, r0 = cur.raw0, s = k === '_t' ? cur.total : cur.sc[k]
      const a = AX.find(x => x.key === k)
      const none = rule => ({ title: a.label, rows: [['값', '기록 없음 — 종합에서 뺀다']], rule, s })
      if (k === '_t') {
        const got = AX.filter(x => cur.sc[x.key] != null)
        return { title: '종합', rows: AX.map(x => [x.label, cur.sc[x.key] == null ? '기록 없음(빼고 셈)' : n1(cur.sc[x.key]) + '점']),
          rule: '다섯 축 점수의 평균 · 기록 없는 축은 빼고 셈',
          calc: got.length ? `(${got.map(x => n1(cur.sc[x.key])).join(' + ')}) ÷ ${got.length}` : null, val: s, s }
      }
      if (k === 'ach') {
        if (r0.ach == null) return none('100% 이상 10점 · 0% 0점 · 사이 비례')
        const rows = [['생산', `${Math.round(r0.prod || 0).toLocaleString()} kg`], ['계획', `${Math.round(r0.plan || 0).toLocaleString()} kg`], ['달성률', `${Math.round(r0.ach)}%`]]
        if (cur.part) rows.push(['진행 중', `경과 ${Math.round(cur.el * 100)}% — 지난 만큼의 계획과 견줌 · ${Math.round(r0.ach)}% ÷ ${cur.el.toFixed(2)} = ${Math.round(r.ach)}%`])
        return { title: a.label, rows, rule: '100% 이상 10점 · 0% 0점 · 사이 비례', calc: `${Math.round(r.ach)} ÷ 10`, val: r.ach / 10, s }
      }
      if (k === 'yld') {
        const rule = `목표 ${a.hi}% 이상 10점 · ${a.lo}% 이하 0점 · 사이 비례`
        if (r.yld == null) return none(rule)
        return { title: a.label, rows: [['수율', `${n1(r.yld)}% (생산량 ÷ 이론 생산량)`], ['목표', `${a.hi}% (설정 › 계획·공정 조건)`]],
          rule, calc: `(${n1(r.yld)} − ${a.lo}) ÷ ${a.hi - a.lo} × 10`, val: (r.yld - a.lo) / ((a.hi - a.lo) || 1) * 10, s }
      }
      if (k === 'qc') {
        const q = r.qc, rule = '관리한계 = 공정 단계 × 항목마다 평균 ± 3σ · 이탈 없으면 9점 + 중심에 가까울수록 최대 1점 · 이탈 있으면 9점에서 깎아 이탈 6%에 0점'
        if (!q || !q.n) return none(rule)
        const rows = [['분석', `${q.n}건`], ['관리한계 밖', `${n1(q.bad || 0)}%`]]
        if (!(q.bad > 0)) rows.push(['중심에서', `평균 ${(q.z || 0).toFixed(2)}σ`])
        return { title: a.label, rows, rule,
          calc: q.bad > 0 ? `9 × (1 − ${n1(q.bad)} ÷ 6)` : `9 + (1 − ${(q.z || 0).toFixed(2)} ÷ 3)`,
          val: q.bad > 0 ? 9 * (1 - q.bad / 6) : 9 + Math.max(0, Math.min(1, 1 - (q.z || 0) / 3)), s }
      }
      if (k === 'wip') {
        if (r.wip == null) return none(`0h 10점 · ${WIP_ZERO}h 이상 0점 · 사이 비례`)
        return { title: a.label, rows: [['총 대기', `${Math.round(r.wip)}h — 그 달 안에 실제로 생긴 대기 합(공정 데이터 'WIP'와 같은 값)`]],
          rule: `0h 10점 · ${WIP_ZERO}h 이상 0점 · 사이 비례`, calc: `10 × (1 − ${Math.round(r.wip)} ÷ ${WIP_ZERO})`, val: 10 * (1 - r.wip / WIP_ZERO), s }
      }
      if (k === 'lead') {
        const rule = '계획 ÷ 실제 100%(계획대로) 10점 · 70%(계획의 약 1.4배 걸림) 0점 · 사이 비례'
        if (r.lead == null) return { title: a.label, rows: [['값', '그 달 충진을 끝낸 배치 없음 — 종합에서 뺀다']], rule, s }
        const LH = D.lead_h || (H.dash && H.dash.lead_h)
        return { title: a.label, rule, s,
          rows: [['계획 리드타임', LH ? `${Math.round(LH)}h (설정 배치타임의 합)` : '설정 배치타임의 합'],
                 ['끝낸 배치', `${r0.lead_n || 0}개 — 첫 시작부터 충진 끝까지`], ['계획 ÷ 실제', `배치별 평균 ${n1(r.lead)}%`]],
          calc: `(${n1(r.lead)} − 70) ÷ 30 × 10`, val: (r.lead - 70) / 30 * 10 }
      }
      return null
    }
    const how = scoreHow ? howOf(scoreHow) : null
    if (loading) return <div className="hint">성적 기록 없음</div>
    return (
      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[12px] font-semibold text-muted-foreground">달 선택</span>
          {seq.slice(-14).map(e => { const sc = scoreOfEntry(e), on = keyOf(e) === keyOf(cur)
            return (
              <button key={keyOf(e)} onClick={() => setScoreSel(keyOf(e))}
                className={cn('rounded-lg border px-2.5 py-1 text-[12px] font-semibold transition',
                  on ? 'border-primary-600 bg-primary-600 text-white' : 'border-border bg-card text-muted-foreground hover:text-foreground')}>
                {labOf(e)}<span className="ml-1 tabular-nums opacity-80">{(sc.total || 0).toFixed(1)}</span>
              </button>) })}
        </div>
        {/* 종합 하나만 크게 그리면 '어느 축이 흐름을 끌어내렸나'가 안 보인다. 종합과 다섯 축을
            같은 눈금의 작은 그래프로 나란히 둔다 — 나쁜 축의 모양이 바로 눈에 걸린다. */}
        <Card className="col-span-12 lg:col-span-8">
          <CardHeader title="점수 추이" desc={`${labOf(trend[0])}~${labOf(cur)}`} />
          <CardBody className="py-1">
            {/* 선만 여섯 줄 늘어놓으면 '지금 몇 점인지'와 '지난달보다 나아졌는지'를 그림에서 읽어내야 한다.
                카드마다 지금 점수를 큰 글씨로, 지난달 대비 증감을 배지로, 실제 값을 한 줄로 적고
                흐름은 그 아래 작은 선이 맡는다. 색은 두 가지만 — 종합이 진한 파랑, 다섯 축은 옅은 톤. */}
            {/* 왼쪽에 종합을 계기판으로 크게, 오른쪽에 다섯 축을 카드로. 숫자 하나가 주인공인 자리라
                막대나 선보다 계기판이 먼저 읽히고, 0~10 사이 어디쯤인지가 각도로 바로 보인다. */}
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="scorebox flex w-full shrink-0 flex-col items-center justify-center rounded-xl border border-border px-3 py-3 sm:w-[214px]"
                   role="button" tabIndex={0} title="누르면 산정 방법" onClick={() => setScoreHow('_t')} onKeyDown={e => { if (e.key === 'Enter') setScoreHow('_t') }}>
                <div className="text-[11.5px] font-semibold text-muted-foreground">종합 점수</div>
                <div className="relative mt-1 w-full">
                  <Html html={V.gaugeArc(cur.total, 10, { color: sfill(cur.total), w: 186 })} />
                  <div className="pointer-events-none absolute inset-x-0 bottom-[16%] flex flex-col items-center">
                    <div className="flex items-baseline gap-1">
                      <span className="font-display text-[40px] leading-none" style={{ color: scol(cur.total) }}>{cur.total == null ? '—' : cur.total.toFixed(1)}</span>
                      <span className="text-[13px] font-semibold text-muted-foreground">/ 10</span>
                    </div>
                    {(() => { const w0 = prev ? prev.total : null
                      const d = (cur.total == null || w0 == null) ? null : cur.total - w0
                      const dc = d == null || Math.abs(d) < 0.05 ? 'var(--pewter)' : d > 0 ? 'var(--good)' : 'var(--bad)'
                      return <div className="mt-0.5 text-[11px] font-bold tabular-nums" style={{ color: dc }}>
                        {d == null ? `${labOf(prev)} 기록 없음` : `${labOf(prev)} 대비 ${Math.abs(d) < 0.05 ? '변동 없음' : (d > 0 ? '▲ ' : '▼ ') + Math.abs(d).toFixed(1)}`}</div> })()}
                  </div>
                </div>
              </div>
              <div className="grid min-w-0 flex-1 grid-cols-2 gap-2 lg:grid-cols-3">
                {[{ key: '_t', label: '종합', color: V.C.accent, text: 'var(--info)' }, ...AX].map(a => {
                  const now = a.key === '_t' ? cur.total : cur.sc[a.key]
                  const was = !prev ? null : (a.key === '_t' ? prev.total : prev.sc[a.key])
                  const d = (now == null || was == null) ? null : now - was
                  const dc = d == null || Math.abs(d) < 0.05 ? 'var(--pewter)' : d > 0 ? 'var(--good)' : 'var(--bad)'
                  const seq = trend.map(e => a.key === '_t' ? scoreOfEntry(e).total : scoreOfEntry(e).sc[a.key]).filter(v => v != null)
                  const avg = seq.length ? seq.reduce((x, y) => x + y, 0) / seq.length : null
                  return (
                    <div key={a.key} className="scorebox rounded-xl border border-border px-2.5 pb-1 pt-2"
                         role="button" tabIndex={0} title="누르면 산정 방법" onClick={() => setScoreHow(a.key)} onKeyDown={e => { if (e.key === 'Enter') setScoreHow(a.key) }}>
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-[11.5px] font-bold" style={{ color: a.text }}>{a.label}</span>
                        <span className="shrink-0 text-[10.5px] font-bold tabular-nums" style={{ color: dc }}>
                          {d == null ? '—' : Math.abs(d) < 0.05 ? '변동 없음' : `${d > 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(1)}`}</span>
                      </div>
                      <div className="mt-0.5 flex items-baseline gap-1">
                        <span className="font-display text-[26px] leading-none tabular-nums text-foreground">{now == null ? '—' : now.toFixed(1)}</span>
                        <span className="text-[11px] font-semibold text-muted-foreground">/ 10</span>
                      </div>
                      <div className="mt-0.5 truncate text-[10.5px] text-muted-foreground">
                        {a.key === '_t' ? `${labOf(prev)} ${was == null ? '—' : was.toFixed(1)}점` : `실제 ${fmt(a.key, cur.raw[a.key])}`}{avg == null ? '' : ` · 평균 ${avg.toFixed(1)}`}</div>
                      <Html html={V.miniTrend(trend.map(e => ({ label: shortOf(e), value: a.key === '_t' ? scoreOfEntry(e).total : scoreOfEntry(e).sc[a.key] })),
                        { color: a.color, key: a.key, w: 210, h: 58, noval: true, avg: true })} />
                    </div>)
                })}
              </div>
            </div>
          </CardBody>
        </Card>
        {/* 연간(YTD) — 같은 다섯 축을 그 해 마감된 달 전체로 잰다. 한 달만 놓고 보면 그 달이 나쁜
            것인지 원래 그런 것인지 알 수 없어, 옆에 연간을 같이 둔다(점선=고른 달). */}
        <Card className="col-span-12 flex flex-col lg:col-span-4">
          <CardHeader title={`${yearOf}년 성적표`} desc={`점선=${labOf(cur)}`} />
          <CardBody className="flex flex-1 items-center justify-center py-1">
            <Html html={V.radarChart(AX.map(a => ({ label: a.label })),
              [{ name: labOf(cur), color: V.C.planBar, ghost: true, values: AX.map(a => cur.sc[a.key] || 0) },
               { name: '연간', color: V.C.good, values: AX.map(a => yr.sc[a.key] || 0) }], { size: RAD })} />
          </CardBody>
        </Card>
        {/* 두 달을 한 카드 안에 — 왼쪽이 지난달, 오른쪽이 지금 보는 달(주인공이라 크게). 사이를
            넉넉히 띄운다: 붙여 놓으면 두 오각형이 한 그림처럼 읽힌다. */}
        <Card className="col-span-12 lg:col-span-6">
          <CardHeader title={`${labOf(cur)} 성적표`}
            desc={cur.part ? `진행 중 · 경과 ${Math.round(elapsed * 100)}%` : undefined}
            right={<div className="flex items-end gap-4 text-right">
              <div><div className="text-[10.5px] text-muted-foreground">{labOf(cur)}</div>
                <div className="font-display text-[23px] leading-none tabular-nums" style={{ color: scol(cur.total) }}>{cur.total == null ? '—' : cur.total.toFixed(1)}<span className="text-[11px] font-semibold text-muted-foreground"> / 10</span></div></div>
            </div>} />
          <CardBody className="py-1">
            {/* 두 달은 **같은 크기**여야 한다 — 레이더는 넓이로 읽는 그림이라, 칸이 다르면 어느 달이
                넓은지 눈으로 견줄 수가 없다. 사이에 세로선을 넣어 '두 장을 나란히 놓고 견주는 것'임을
                보인다(간격만으로는 두 오각형이 한 그림처럼 읽힌다). 크기는 카드 안폭에서 선·간격을
                뺀 값을 반으로 나눈 것이고, 연간 성적표도 같은 크기를 쓴다. */}
            {/* 세로선이 카드를 반으로 가르고, 각 칸(flex-1)이 자기 오각형을 가운데 놓는다.
                SVG는 preflight에서 display:block이라 text-center로는 안 가운데 온다(items-center로 잡는다).
                간격(gap)으로 벌리면 바깥 여백과 안쪽 간격이 달라져 오각형이 칸 한가운데를 벗어난다 —
                칸을 반씩 나누면 카드 폭이 바뀌어도 가운데가 유지된다. */}
            <div className="flex items-stretch">
              {prev && <div className="flex flex-1 flex-col items-center text-center">
                <div className="flex h-5 items-center justify-center text-[12px] font-bold text-muted-foreground">{labOf(prev)}</div>
                <Html html={V.radarChart(AX.map(a => ({ label: a.label })), [{ name: labOf(prev), color: V.C.planBar, values: AX.map(a => prev.sc[a.key] || 0) }], { size: RAD })} />
              </div>}
              {prev && <div className="w-px shrink-0 bg-border" />}
              <div className="flex flex-1 flex-col items-center text-center">
                <div className="flex h-5 items-center justify-center text-[12px] font-bold" style={{ color: 'var(--info)' }}>{labOf(cur)}</div>
                <Html html={V.radarChart(AX.map(a => ({ label: a.label })), [{ name: labOf(cur), color: V.C.accent, values: AX.map(a => cur.sc[a.key] || 0) }], { size: RAD })} />
              </div>
            </div>
          </CardBody>
        </Card>
        <Card className="col-span-12 lg:col-span-6">
          <CardHeader title="지표별 실제 값과 점수" />
          <CardBody className="py-1">
            <table className="w-full text-[12px]">
              <thead><tr className="text-left text-muted-foreground">
                <th className="py-1 font-semibold">지표</th><th className="font-semibold">{labOf(cur)}</th>
                {prev && <th className="font-semibold">{labOf(prev)}</th>}
                <th className="font-semibold">{yearOf}년</th>
                <th className="font-semibold">점수</th><th className="font-semibold">점수 기준</th></tr></thead>
              <tbody>{AX.map(a => (
                <tr key={a.key} className="scorerow border-t border-border" title="누르면 산정 방법" onClick={() => setScoreHow(a.key)}>
                  <td className="py-2 font-semibold text-foreground">{a.label}</td>
                  <td className="tabular-nums">{fmt(a.key, cur.raw[a.key])}</td>
                  {prev && <td className="tabular-nums text-muted-foreground">{fmt(a.key, prev.raw[a.key])}</td>}
                  <td className="tabular-nums text-muted-foreground">{fmt(a.key, yr.raw[a.key])}<span className="ml-1 text-[10.5px]" style={{ color: scol(yr.sc[a.key]) }}>({yr.sc[a.key] == null ? '—' : yr.sc[a.key].toFixed(1)})</span></td>
                  <td className="font-bold tabular-nums" style={{ color: scol(cur.sc[a.key]) }}>{cur.sc[a.key] == null ? '—' : cur.sc[a.key].toFixed(1)}</td>
                  <td className="text-[11px] text-muted-foreground">{a.rule}</td>
                </tr>))}</tbody>
            </table>
          </CardBody>
        </Card>
        {how && <div className="mask" onClick={e => { if (e.target.className === 'mask') setScoreHow(null) }}>
          <div className="modal" style={{ maxWidth: 500 }}>
            <div className="mhead"><span className="t">{how.title} 점수 · {labOf(cur)}</span>
              <button className="x" onClick={() => setScoreHow(null)} aria-label="닫기">×</button></div>
            <div className="mbody">
              <table className="scorehow"><tbody>
                {how.rows.map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}
                <tr><th>기준</th><td>{how.rule}</td></tr>
                {how.calc && how.val != null && <tr><th>계산</th><td className="tabular-nums">{how.calc} = {n1(how.val)}{how.val > 10 ? ' → 10 (최대)' : how.val < 0 ? ' → 0 (최소)' : ''}</td></tr>}
                <tr className="tot"><th>점수</th><td><b className="tabular-nums" style={{ color: scol(how.s) }}>{how.s == null ? '—' : n1(how.s)}</b> / 10</td></tr>
              </tbody></table>
            </div>
          </div>
        </div>}
      </div>)
  }

  // ════════ [17] App 내부 — 생산관리 탭(ProdTab) 화면 정의 ════════
  // 사이드바 첫 탭(기본 화면). 생산실적 카드+그래프, 생산 스케줄 간트, 가동 중 설비 흐름도를 그린다.
  // App의 상태(H·S·perfM·curP 등)를 그대로 클로저로 참조하는 내부 함수라서 별도 props 없이 호출된다.
  const ProdTab = () => {
    // 첫 화면은 '생산 스케줄까지' 한 눈에 — 가동 중 설비는 따로 탭으로 뺀다(한 화면에 다 쌓으면 스크롤이 길다)
    const ach = D.prod_month_plan > 0 ? Math.round(100 * D.prod_month / D.prod_month_plan) : 0   // 이번 달 달성률(%). 계획이 0이면 나눌 수 없어 0으로
    // 경보용 '미달 예상' = 월중 실적(ach)이 아니라 계획 시뮬의 '월말 예상 달성'(S.monthly)로 판단 — 월초엔 당연히 낮은 월중실적으로 오경보 방지
    // 연간 실적 = 누적(YTD) 실적 ÷ '연간 전체 계획'(=연중 진행률). 6월이면 ~50%가 정상(절반 경과).
    const fyPlan = D.prod_fullyear_plan || D.prod_year_plan   // 연간 전체 계획(없으면 대체값)
    const achY = fyPlan > 0 ? Math.round(100 * D.prod_year / fyPlan) : 0   // 올해 누적 달성률(%)
    // 수율 색: 목표 이상 초록 / 3%p 이내 주황 / 그 아래 빨강. ring=링 호(파스텔 면 색, 헥사여야 한다) · text=이름표 글씨(시맨틱 토큰)
    // 수율의 목표 대비 — 링은 늘 수율 색(노랑)이고, 목표를 넘었는지는 링 옆 '목표 95% · −3%p' 의 차이 글씨 색이 말한다
    //   (넘으면 초록 · 3%p 안쪽 주황 · 그 아래 빨강 — 전에는 링 자체를 이 색으로 칠해 목표 밑이면 링이 누렇게 됐다. 현장 2026-12-03: "수율 누런색도 좀 더 좋은 색")
    const ygap = v => { const d = Math.round((v - D.yield_target) * 10) / 10
      return <> · <span style={{ color: d >= 0 ? 'var(--good)' : d >= -3 ? 'var(--warn)' : 'var(--bad)', fontWeight: 600 }}>{(d >= 0 ? '+' : '−') + Math.abs(d)}%p</span></> }
    const active = V.statusCards(H, S).slice(0, 6)   // 지금 가동 중인 설비 최대 6개
    const mp = D.month_perf || []   // 월별 실적 목록
    const sel = mp.find(x => x.m === perfM) || mp[mp.length - 1] || { m: D.cur_month, label: D.cur_label, prod: D.prod_month, plan: D.prod_month_plan, ach, yld: D.yield_month }   // 고른 달의 실적. 없으면 마지막 달, 그것도 없으면 현재 값으로 임시 구성
    // 티커에 실을 값 — 전부 이 화면이 이미 쓰고 있는 값이라 카드와 숫자가 어긋나지 않는다.
    //   가동 설비는 앞의 두 대만 싣는다(줄이 길어지면 한 바퀴가 느려져 뒤쪽 항목을 못 본다).
    const tickItems = (() => {
      const g = V.C.good, w = V.C.warn, b = 'var(--accent)'
      // **지금 공정이 어떻게 흐르고 있는지**만 싣는다. 재고·발주·대기는 각자 제 화면에 자리가 있고,
      //   한 줄에 종류가 섞이면 눈이 어디를 봐야 할지 모른다.
      // 공정 묶음별로 색을 달리한다 — 다 같은 색이면 어느 단계가 도는지 한눈에 안 갈린다.
      //   순서대로 파랑(합성) → 금색(여과·용제제거) → 초록(정제·충진)이라 색만 봐도 흐름이 읽힌다.
      const GRP = { R1_A: 0, R1_B: 0, R2_A: 0, R2_B: 0, FILTER: 1, DRYER: 1, PRE: 2, D1: 2, D2: 2, D3: 2, FILL: 2 }
      // 파랑 → 금색 → 초록. 틸과 초록은 나란히 두면 거의 같은 색으로 보여 구분이 안 된다(그래서 합성은 틸이 아니라 파랑).
      const GC = [V.C.info, V.C.warnLine, V.C.good]
      const GC_T = ['var(--info)', 'var(--warn)', 'var(--good)']   // 태그 글씨 — 점은 그림 색, 글씨는 틴트 위에서 읽히는 시맨틱 토큰
      const out = [{ k: '가동 설비', v: `${active.length}대`, dot: active.length ? g : w }]
      // 진행률은 statusCards가 주는 '지난 시간/걸리는 시간'으로 낸다 — 탱크 카드가 쓰는 값과 같은 출처
      active.forEach(c => { const pc = c.totDes > 0 ? Math.min(100, Math.round(100 * c.totRun / c.totDes)) : null
        const gi = GRP[c.lane]
        // 색은 **설비 태그**에만 — 배치·단계는 읽는 글이라 색을 입히면 오히려 눈이 분산된다
        out.push({ tag: c.tank, k: c.lab, v: pc == null ? c.status : `${c.status} ${pc}%`,
                   dot: gi == null ? b : GC[gi], vc: gi == null ? 'var(--info)' : GC_T[gi] }) })
      return out
    })()
    // 카드 머리의 ◀ 달 ▶ — ms = 고를 수 있는 달(오름차순), cur = 지금 달, set = 그 카드의 달을 바꾸는 함수
    const cardMonthNav = (ms, cur, set) => { const i = ms.indexOf(cur)
      return <span className="mnav"><button type="button" className="mnav-b" onClick={() => i > 0 && set(ms[i - 1])} disabled={i <= 0} aria-label="이전 달">◀</button>
        <b>{MONTHS[cur]}</b><button type="button" className="mnav-b" onClick={() => i >= 0 && i < ms.length - 1 && set(ms[i + 1])} disabled={i < 0 || i >= ms.length - 1} aria-label="다음 달">▶</button></span> }
    const ylMap = {}; (D.yield_series || []).forEach(y => ylMap[y.label] = y.act)   // 월 이름 → 그 달 수율 로 바로 찾을 수 있게 정리(y = 월별 수율 1건)
    // **고른 해의 열두 달만** 그린다. 달력이 두 해에 걸쳐도 이 그래프는 그 해 성적표이고,
    //   지난해는 머리줄 연도 선택에서 본다. 창은 서버가 정한다(연간 KPI 와 같은 창).
    const yFrom = D.prod_year_from ?? 0
    const yTo = D.prod_year_to ?? D.prod_series.length
    const ySer = D.prod_series.slice(yFrom, yTo)
    const curRel = D.cur_month - yFrom                     // 그 창 안에서 이번 달이 몇 번째인가
    const comboRows = ySer.map(p => ({ label: p.label, plan: p.plan, act: p.act, line: ylMap[p.label] ?? null }))   // 계획+실적 두 막대 + 수율 선(미래월=실적 없음). p = 한 달치 생산 데이터
    // 누적 보기 — 연초부터 쌓아 올린 계획·실적과 '누적 달성률' 선.
    //   실적은 **이번 달까지만** 쌓는다. 아직 오지 않은 달을 0으로 이어 붙이면 누적선이 평평해져
    //   '생산이 멈춘 것'처럼 보인다(월별 보기에서 미래 달 막대를 안 그리는 것과 같은 이유).
    //   쌓는 것도 **그 해 안에서** — '연초부터 누적'이라 달력 전체로 쌓으면 작년 몫이 올해에 얹힌다.
    const cumRows = (() => { let cp = 0, ca = 0
      return ySer.map((p, i) => { cp += (+p.plan || 0)
        const fut = i > curRel
        if (!fut) ca += (+p.act || 0)
        return { label: p.label, plan: Math.round(cp), act: fut ? null : Math.round(ca),
                 line: fut || cp <= 0 ? null : Math.round(100 * ca / cp) } }) })()
    const cumNow = cumRows[curRel] || cumRows[cumRows.length - 1] || { plan: 0, act: 0 }
    const cumGap = Math.round((cumNow.act || 0) - (cumNow.plan || 0))            // 지금 누적 격차(음수=뒤처짐)
    const monLeft = ySer.length - 1 - curRel                                      // 그 해에 남은 달 수
    const cumTotal = D.prod_series.reduce((a, p) => a + (+p.plan || 0), 0)        // 연간 계획 총량
    const needPer = monLeft > 0 ? Math.round((cumTotal - (cumNow.act || 0)) / monLeft) : null   // 남은 달에 월 얼마씩
    // 데이터 키(k)도 함께 바꾼다 — 서버가 이미 바꿔 보내므로 이름만 바꾸면 값이 안 붙는다
    // 오른쪽 축(SV-90)은 점선(dim) — 좁은 축이라 작은 변화도 크게 출렁이니 다른 선과 같은 굵기로 세우지 않는다
    const UNIT_KEYS = [['RB-20', V.C.mat[0]], ['AD-30', V.C.mat[1]], ['MX-40', V.C.mat[2]],
                       ['CV-10', V.C.mat[3]], ['SV-90', V.C.mat[4]]].map(([k, color]) => ({ k: V.mk(k), color, name: V.mk(k), dim: k === 'SV-90' }))
    const _td = new Date(V.startMs(H) + H.today_h * 3600000)   // today_h = 오늘이 스케줄 시작점에서 몇 시간째인지 → 실제 날짜로 변환(3600000 = 1시간을 밀리초로)
    const todayISO = `${_td.getFullYear()}-${String(_td.getMonth() + 1).padStart(2, '0')}-${String(_td.getDate()).padStart(2, '0')}`   // 'YYYY-MM-DD' 형태로
    const todayWP = (H.work_permits || []).filter(w => w.date === todayISO)   // 전체 작업허가 중 오늘 것만(w = 허가 1건)
    // 작업시간(더미) — 허가번호로 결정론적 생성(예: 08:00~13:00). 같은 허가번호면 늘 같은 시간이 나온다
    // 이 화면의 숫자가 아직 예시인가 — 판정은 서버가 한다(real_src)
    const dumOut = !!(H.real_src && H.real_src.schedule && !H.real_src.output) && !H.hide_demo   // 사내 실적의 생산량은 사람이 적은 값이다
    const wpTime = w => { let hsh = 0; for (const c of (w.no || '')) hsh = (hsh * 31 + c.charCodeAt(0)) >>> 0; const st = 7 + hsh % 9, en = st + 2 + (hsh >>> 3) % 5; const f = x => String(x).padStart(2, '0') + ':00'; return f(st) + '~' + f(en) }   // 허가번호 글자를 하나씩 섞어 숫자로 → 시작 7~15시, 종료는 2~6시간 뒤
    return (
      <>
      {/* 생산량·달성률·수율은 **충진 기록**이 있어야 센다 — 그 표가 아직 안 오면 여기 숫자는 예시다.
          공정 현황은 구간 표와 탱크 실측으로 채워지므로 이 표를 달지 않는다.
          표는 **하위 탭 줄 안에** 둔다 — 줄을 따로 쓰면 칩 하나 때문에 한 화면에 들어가던 것이
          아래로 밀린다(이 화면은 간트까지 한 번에 보이는 것이 설계다). */}
      <SubTabs className="mb-2.5 -mt-2" value={prodView} onChange={setProdView} compact
        items={[['sum', '생산 실적'], ['flow', '공정 현황'], ['score', '월 성적표']]}
        right={<div className="flex min-w-0 flex-1 items-center gap-2">
          {prodView !== 'flow' && <DummyChip H={H} k="output" />}
          <TickerBar items={tickItems} />
        </div>} />
      {prodView === 'sum' ? <div className={cn('grid grid-cols-12 gap-4', dumOut && 'dummy-zone')}>
        {/* 실적·그래프 묶음은 화면이 넘칠 때 이 블록만 줄인다 — 아래 생산 스케줄 간트는 원래 크기를 지킨다 */}
        <div className="col-span-12" style={kpiZ < 1 ? { marginBottom: -kpiH * (1 - kpiZ) } : undefined}>
        <div ref={kpiRef} style={kpiZ < 1 ? { transform: `scale(${kpiZ})`, transformOrigin: 'top left', width: `${100 / kpiZ}%` } : undefined}>
        <div className="grid grid-cols-12 gap-4">
        {/* ── 생산 실적 — 위=월 파이(생산량+수율), 아래=연 파이(생산량+수율), 실선 구분 ── */}
        {/* 카드 제목('생산 실적')은 없다 — 하위 탭 이름과 같은 말이다(현장). 그 줄만큼 링을 키운다 */}
        <Card className="col-span-12 lg:col-span-4 flex flex-col">
          <CardBody className="flex flex-1 flex-col justify-center gap-2 py-2">
            {(() => { const RG = { size: 96, sw: 10, bigFs: 20 }, PROD = { ring: V.C.prod }, YLD = { ring: V.C.yield }   // RG = 도넛(링) 크기 / 링 색은 지표마다 하나 — 생산 = 남색(일별·월별·누적 실적과 같은 색) · 수율 = 노랑(월별 수율 선과 같은 색). 현장 2026-12-03 시안에서 고름
              // 링 하나 = 링(왼쪽) + 이름·수치(오른쪽). 글씨를 옆으로 빼면 그 세로만큼 링을 키울 수 있다
              // 카드가 좁아지면 링과 이름표가 함께 줄어야 한다. 둘 중 하나라도 안 줄면
              //   내용이 타일보다 넓어져 링이 옆 글자를 덮는다(좁은 창에서 실제로 겪은 것).
              //   링은 최대 RG.size 까지만 크고 그 아래로는 자유롭게 줄고, 이름표도 줄바꿈을 허용한다.
              const one = (lab, col, val, txt, sub) => (
                <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5">
                  <div className="min-w-0 shrink" style={{ flexBasis: RG.size, maxWidth: RG.size }}>
                    <Html html={V.ring(val, col.ring, txt, RG)} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-bold text-slate-700">{lab}</div>
                    <div className="text-[12px] leading-snug text-slate-500 tabular-nums">{sub}</div>
                  </div>
                </div>)
              // seg = '생산량 링 + 수율 링' 한 세트를 그리는 함수. 월간·연간 두 번 재사용한다
              const seg = (title, a1, a1b, a2ok, a2, a2c, a2b) => (   // a1~=생산량 링 값·설명, a2~=수율 링 값·색·설명
                <div className="tile flex flex-1 flex-col justify-center rounded-xl bg-muted/40 px-1.5 py-1">
                  <div className="pl-1 text-[13px] font-bold text-slate-700">{title}</div>
                  <div className="flex items-center justify-around gap-1">
                    {one('생산', PROD, a1, a1 + '%', a1b)}
                    <div className="w-px shrink-0 self-stretch bg-slate-200" />
                    {/* 아직 생산이 없는 달이면 수율 링을 '—'(회색)으로 비워 둔다 */}
                    {a2ok ? one('수율', a2c, a2, a2 + '%', a2b) : one('수율', { ring: V.C.planBar, text: 'var(--mute)' }, 0, '—', a2b)}
                  </div>
                </div>)
              // 달 고르기 — 달 이름 양옆 ◀ ▶(현장: "맨 윗줄의 월 고르기는 지우고, 여기 10월 양옆에 화살표로"). 이 카드(링)만 — 옆 카드·간트는 제 달
              const mi = mp.findIndex(x => x.m === sel.m)
              const stepM = d => { const x = mp[mi + d]; if (x) setPerfM(x.m) }
              const monthNav = <span className="mnav">
                <button type="button" className="mnav-b" onClick={() => stepM(-1)} disabled={mi <= 0} aria-label="이전 달">◀</button>
                <b>{sel.label}</b>
                <button type="button" className="mnav-b" onClick={() => stepM(1)} disabled={mi < 0 || mi >= mp.length - 1} aria-label="다음 달">▶</button></span>
              return <>
                {seg(<>{monthNav} <span className="font-normal text-slate-500">· 월간</span></>, sel.ach,
                  <>계획 {sel.plan.toLocaleString()}<br />생산 {sel.prod.toLocaleString()}</>,
                  sel.prod > 0, sel.yld, YLD, sel.prod > 0 ? <>목표 {D.yield_target}%{ygap(sel.yld)}</> : `생산 전 · 목표 ${D.yield_target}%`)}
                <div className="mx-1 border-t border-slate-200" />
                {seg(<>연간 <span className="font-normal text-slate-500">· 누적</span></>, achY,
                  <>계획 {fyPlan.toLocaleString()}<br />생산 {D.prod_year.toLocaleString()}</>,
                  true, D.yield_year, YLD, <>목표 {D.yield_target}%{ygap(D.yield_year)}</>)}
              </> })()}
          </CardBody>
        </Card>
        {/* ── 오른쪽: 2×2 조밀 그리드 — (좌열) 일별 생산량·월별 생산량/수율, (우열) 이번달 배치별 원단위·월간 원단위 추세 ── */}
        <div className="col-span-12 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-8">
          {/* 고른 달의 일별 생산량 막대그래프. _pm = 보고 있는 달, _dm = 그 달의 일별 데이터, _lab = 그 달 이름 */}
          {/* 계획 막대는 두지 않는다 — 지나간 날은 계획이 남아 있지 않아 절반만 서고(계획은 오늘부터
              다시 짠다), 달마다 계획의 출처가 달라져 기준이 섞인다. 계획 대비는 아래 '월별 생산량·수율'이 맡는다. */}
          {(() => { const _pm = dayM ?? D.cur_month, _dm = (D.daily_by_month && D.daily_by_month[_pm]) || D.daily_prod || []
            // 고를 수 있는 달 = 그 해 안 · 이번 달까지 · 일별 자료가 있는 달
            const ms = D.daily_by_month ? Object.keys(D.daily_by_month).map(Number).filter(m => m >= yFrom && m <= D.cur_month).sort((a, b) => a - b) : []
            return <Card><CardHeader title={<>{ms.length > 1 ? cardMonthNav(ms, _pm, setDayM) : (MONTHS[_pm] || D.cur_label)} 일별 생산량 <span className="text-[11px] font-normal text-muted-foreground">kg</span></>} /><CardBody className="py-1"><Html html={V.barChart(_dm.map(x => ({ label: '' + x.day, value: x.kg })), { color: V.C.prod, w: 430, h: 80, showval: true, fill: true })} /></CardBody></Card> })()}
          {/* 배치별 원단위(제품 1kg 만드는 데 쓴 원재료 kg) 꺾은선. b = 배치 1개 */}
          {(() => { const ub = D.unit_by_batch_by_month, _um = ub ? (unitM ?? D.cur_month) : D.cur_month
            // 달마다 배치별 원단위가 있을 때만 화살표 — 없으면(지난 연도 화면) 이번 달 한 장
            const ms = ub ? Object.keys(ub).map(Number).filter(m => m >= yFrom && m <= D.cur_month).sort((a, b) => a - b) : []
            const rows = (ub && ub[_um]) || (_um === D.cur_month ? D.unit_by_batch : []) || []
            return <Card><CardHeader title={<>{ms.length > 1 ? cardMonthNav(ms, _um, setUnitM) : (MONTHS[_um] || D.cur_label)} 배치별 원단위 <span className="text-[11px] font-normal text-muted-foreground">kg/kg</span></>} /><CardBody className="py-1">{rows.length
              ? <Html html={V.lineChart(rows.map(b => ({ ...b, label: b.batch })), UNIT_KEYS, { w: 430, h: 80, rightKeys: [V.mk('SV-90')], fill: true })} />
              : <div className="flex h-[80px] items-center justify-center text-[12px] text-slate-400">충진한 배치 없음</div>}</CardBody></Card> })()}
          {/* 월별 생산량·수율 콤보 그래프(막대 2개 + 수율 선) */}
          {/* 전환 버튼은 줄바꿈되지 않게 고정 폭으로 — 설명이 길어지면 버튼이 아래로 내려가
              카드가 한 줄 더 높아지고, 옆 카드와 높이가 어긋난다 */}
          <Card><CardHeader title={cumMode ? '누적 생산량' : '월별 생산량 · 수율'}
            desc={cumMode
              ? `지금 ${cumGap >= 0 ? '+' : ''}${cumGap.toLocaleString()}kg${needPer != null ? ` · 남은 ${monLeft}개월 월 ${needPer.toLocaleString()}kg` : ''}`
              : undefined}
            right={<div className="seg seg-sub shrink-0 whitespace-nowrap text-[11px]">
              {[['month', '월별'], ['cum', '누적']].map(([k, t]) => (
                <button key={k} onClick={() => setCumMode(k === 'cum')} className={(cumMode === (k === 'cum')) ? 'on' : ''}>{t}</button>))}
            </div>} />
            {/* 누적은 막대를 그리지 않는다 — 누적값은 달마다 커지기만 해서 막대로 보면 뒤쪽 달만
                크게 보이고 '계획을 따라가고 있나'가 안 읽힌다. 두 꺾은선의 벌어짐이 그 답이다.
                그림 크기는 월별 보기와 같게 둬 전환할 때 카드가 들썩이지 않게 한다. */}
            <CardBody className="py-1"><Html html={cumMode
              // 계획선은 흐리게 — 이 그림의 주인공은 실적이고, 계획은 '어디까지 가야 하나'를 알려 주는 배경이다
              ? V.lineChart(cumRows, [{ k: 'plan', color: 'var(--chart-faint)', name: '누적 계획', dim: true }, { k: 'act', color: V.C.prod, name: '누적 실적' }], { w: 430, h: 80, fill: true, areaKey: 'act' })
              : V.barLineChart(comboRows, { planColor: V.C.planBar, barColor: V.C.prod, lineColor: V.C.yield, lineText: 'var(--yield-ink)', w: 430, h: 80, fill: true })} /></CardBody></Card>
          {/* 월간 원단위 추세(u = 한 달치 원재료별 원단위) */}
          <Card><CardHeader title={<>월간 원단위 <span className="text-[11px] font-normal text-muted-foreground">kg/kg</span></>} /><CardBody className="py-1"><Html html={V.lineChart((D.unit_year_mat || []).map(u => ({ ...u })), UNIT_KEYS, { w: 430, h: 80, rightKeys: [V.mk('SV-90')], fill: true })} /></CardBody></Card>
        </div>
        </div></div></div>

        {/* 생산 스케줄 — 가동 중 설비 위쪽 · 실적 + 생산계획(생산계획 탭에서 저장한 계획 반영) */}
        <Card className="col-span-12">
          {/* 월 선택기는 제목 바로 옆 — 오른쪽 끝에 있으면 제목과 눈이 멀어진다 */}
          <CardHeader className="py-1.5"
            title={<span className="inline-flex items-center gap-1">생산 스케줄 — 실적 + 생산계획
              <span className="ml-2 inline-flex items-center gap-0.5">
                <Button size="sm" variant="ghost" onClick={() => mv('prod', -1)}>◀</Button>
                <span className="font-display min-w-[46px] text-center text-[14px] text-[var(--info)]">{MONTHS[curP]}</span>
                <Button size="sm" variant="ghost" onClick={() => mv('prod', 1)}>▶</Button>
              </span>
            </span>}
            right={<Button size="sm" variant="ghost" title="과거 시점의 공장 상태 보기" onClick={() => setSnapOpen(true)}><History className="size-4" aria-hidden="true" /></Button>} />
          <CardBody className="pt-1 pb-1.5">
            <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px]">
              {/* 이 간트는 현재선 왼쪽=실적, 오른쪽=계획이라 둘이 겹칠 일이 없다 — 켜고 끄는 체크박스가 필요 없다 */}
              <span className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
                <span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-3.5 rounded-sm" style={{ background: V.C.accent, border: '1px solid var(--line)' }} />실적</span>
                <span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-3.5 rounded-sm" style={{ background: V.C.accent, opacity: .42, border: '1px solid var(--line)' }} />계획(예정)</span>
                <span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-3.5 rounded-sm" style={{ background: V.C.prodB }} />제품 B</span>
                <span className="inline-flex items-center gap-1" title="오늘 이전에 시작해 아직 안 끝난 배치 — 원료가 이미 들어가 옮길 수 없습니다"><i className="inline-block h-3 w-5 rounded-sm" style={{ background: V.C.accent, border: '1.8px solid var(--chart-ink)' }} />이월(고정)</span><span className="inline-flex items-center gap-1" title="설비를 세우는 정비 — 빗금 = 이 자리는 막혔다는 뜻"><i className="inline-block h-3 w-5" style={evSty({ rec: false })} />Event(정지)</span>
                <span className="inline-flex items-center gap-1" title="기록용 — 설비를 세우지 않아 배치가 밀리지 않습니다"><i className="inline-block h-3 w-5" style={evSty({ rec: true })} />Event(정지X)</span>
                <span className="inline-flex items-center gap-1"><i className="inline-block h-3 w-[3px]" style={{ background: V.C.prodB }} />현재</span>
                <span className="inline-flex items-center gap-1" title="다음 설비를 못 잡아 앞 설비에 머문 구간 — 같은 설비를 쓰는 A·B 라인은 위(A)·아래(B)로 나눠 그립니다"><i className="inline-block h-[2px] w-4" style={{ background: V.C.bad }} />대기</span>
              </span>
            </div>
            {/* 생산 스케줄 간트 — viz.js가 저장된 계획(S)과 실적으로 SVG를 만들고, 막대를 클릭하면 배치 리포트가 열린다 */}
            <div className="overflow-x-auto rounded-md border border-border" ref={el => { calRef.current = el; prodCalRef.current = el }} onClick={e => { if (bDrag) return; onCalClick(e) }}
              onMouseDown={e => { downAtRef.current = downAt(e); onBatchDown(e, 'prod') }} onMouseMove={onBatchMove} onMouseUp={e => { if (onBatchUp(e)) return; noMoveUp(e) }} onMouseLeave={() => { bDragRef.current = null; setBDrag(null) }}>
              <GanttHtml html={V.calendarSVG(H, S, 'prod', calOpt(curP, { shiftOn, padL: 5, padR: 5, row: calRow }))}>
                {dragTip('prod')}
                {/* 기록용 Event(설비를 안 세우는 정비)는 계획 블록에 안 들어간다 — 일정을 밀지 않으니까.
                    그래서 이 화면에는 아예 안 보였고, "이 Event가 설비를 세우는 건가"를 막대만 보고는 알 수 없었다.
                    계획 달력과 똑같은 모양(옅은 채움 + 점선)으로 여기에도 얹는다. 설비를 세우는 Event는
                    이미 계획 블록에 빗금으로 그려지므로 겹쳐 그리지 않는다. */}
                {(() => { const o = calOpt(curP, { shiftOn, padL: 5, padR: 5, row: calRow }), g = V.calGeom(H, o)
                  return (blackouts || []).filter(b => !evDrawn(S && S.fwd, b) && b.rec).map((b, i) => {   // 저장 계획이 이미 막대로 그린 Event는 건너뛴다. 저장 안 한 '정지'도 안 그린다 — 확정 계획엔 그 정지가 없어 배치가 그대로 지나간다. 정지X(기록)만 덧그린다
                    const li = H.lanes.findIndex(l => l.id === b.lane); if (li < 0) return null
                    const x = g.LBL + (b.start_h / 24 - g.d0) * g.cw, w = (b.end_h - b.start_h) / 24 * g.cw, R = g.LBL + (g.d1 - g.d0) * g.cw   // R = 표시 구간 오른쪽 끝
                    if (x + w < g.LBL || x > R) return null   // 보이는 날짜 범위(d0~d1) 밖이면 안 그림
                    const nm = (H.lanes.find(l => l.id === b.lane) || {}).label || b.lane
                    const dt = [`Event · ${nm} · ${b.rec ? '정비(정지X) · 일정 영향 없음' : '정비(정지)'}`, V.fmtDT(H, b.start_h), V.fmtDT(H, b.end_h),
                                `${Math.round(b.end_h - b.start_h)}h`, (b.reason || '(내용 미입력)')].join('|').replace(/"/g, "'")
                    const lx = Math.max(g.LBL, x), lw = Math.max(3, Math.min(R, x + w) - lx)   // 양끝을 표시 구간에서 자른다
                    // 빗금은 클릭을 통과시킨다(밑의 배치 막대가 눌려야 한다) — 툴팁은 왼쪽 손잡이 띠가 맡는다
                    return <div key={'rblk' + i} data-tip={dt} onClick={evPass} style={{ position: 'absolute', left: lx, top: g.HD + li * g.ROW + 4, width: lw, height: g.ROW - 8, zIndex: 4, ...evSty(b) }} /> }) })()}
              </GanttHtml>
            </div>
          </CardBody>
        </Card>

      </div> : prodView === 'score' ? <div className={cn(dumOut && 'dummy-zone')}>{ScoreTab()}</div> : <div className="grid grid-cols-12 gap-4">
        {/* 가동 중 설비 — 왼쪽 흐름도 + 오른쪽 사이드바(공정 메모 + 작업허가) */}
        {/* 카드 머리('가동 중 설비 — 공정 흐름 · N대 가동')는 뺐다 — 하위 탭 이름과 티커(가동 설비 N대)가 같은 말을 하고, 그 46px 만큼 탱크 카드가 커진다 */}
        <Card className="col-span-12">
          <CardBody>
            <div className="flex flex-col gap-4 xl:flex-row">
              {/* 흐름도 배율 flowZ·카드 폭 flowCardW — 옆 칸을 뺀 폭을 채우고, 내려 보면 전체가 한 화면에 드는 데까지(위 useLayoutEffect) */}
              <div ref={flowRef} className="min-w-0 shrink-0 overflow-x-auto" style={{ zoom: flowZ, '--tankw': flowCardW + 'px' }}><TankFlowBoard H={H} flow={tankFlowData(H, S, V.nowH(H), V.nowH(H) + 48)} onTank={c => setProcCard(c)} /></div>
              {/* 오른쪽 칸 — 공정 메모 + 작업허가(같은 높이). 최소 폭만 잡고 남는 폭은 탱크 흐름도가 먼저 쓴다(현장: "작업현황·공정 메모는 작게, 탱크 카드는 크게").
                  카드가 최대 폭까지 넓어지고도 남는 폭(아주 넓은 화면)만 이 칸이 받는다 — 빈칸으로 남기지 않는다 */}
              <div className="flex w-full flex-col gap-3 xl:min-w-[290px] xl:flex-1">
                {/* 메모는 사람이 적는 자리라 '예시'가 아니다 — 다만 **기본으로 깔린 글**은 예시다.
                    같은 카드 안에서 그것만 갈라 보일 수가 없어 카드째로 표를 단다. */}
                <DummyBox H={H} k="memo" className="min-h-[150px] flex-1">
                  <NotePanel storageKey="fp_status_note" title="공정 메모" defaultText={H.hide_demo ? '' : statusNoteDefault()} rows={4} showToast={showToast} withDate />
                </DummyBox>
                {/* 작업허가 — 작업명 옆 작업시간 포함. 허가 원천이 아직 없어 예시다. */}
                <DummyBox H={H} k="permit" className="tile flex min-h-[150px] flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70">
                  <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2.5">
                    <div className="flex min-w-0 items-center gap-1.5 text-[13px] font-bold text-slate-700"><span className="inline-flex shrink-0 items-center gap-1"><ClipboardCheck className="inline size-3.5 shrink-0 align-[-0.15em]" aria-hidden="true" />작업허가</span><span className="truncate text-[11px] font-normal text-slate-400">{todayISO} · {todayWP.length}건</span>
                      <DummyChip H={H} k="permit" /></div>
                    <button onClick={() => setModal('wp')} className="shrink-0 text-[11.5px] font-semibold text-primary-600 hover:underline">더보기 ›</button>
                  </div>
                  <div className="flex-1 divide-y divide-slate-100 overflow-auto">
                    {/* 오늘 작업허가를 최대 6건까지 한 줄씩(w = 허가 1건). 없으면 안내문 */}
                    {todayWP.length ? todayWP.slice(0, 6).map((w, i) => (
                      <div key={i} className="flex items-center gap-2 px-3 py-1.5 hover:bg-white">
                        <span className="shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-bold" style={{ background: w.type === '화기작업' ? 'var(--color-error-bg)' : 'var(--ash)', color: w.type === '화기작업' ? 'var(--bad)' : 'var(--pewter)' }}>{w.type === '화기작업' ? '화기' : '일반'}</span>
                        {/* 작업 장소가 적혀 있을 때만 이름 뒤에 붙여 보여준다 */}
                        <span className="min-w-0 flex-1 truncate text-[11.5px] text-slate-700" title={`${w.name}${w.place ? ' · ' + w.place : ''}`}>{w.name}{w.place ? <span className="text-slate-400"> · {w.place}</span> : null}</span>
                        <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-slate-500">{wpTime(w)}</span>
                      </div>
                    )) : <div className="py-6 text-center text-[12px] text-slate-400">금일 작업허가 없음</div>}
                  </div>
                </DummyBox>
              </div>
            </div>
          </CardBody>
        </Card>
      </div>}
      </>
    )
  }

  // ════════ [18] App 내부 — 생산계획 탭(SimTab) 화면 정의 ════════
  // '▶ Simulation' 프리뷰(simPreview)와 Event(정비) 드래그 달력, 월별 KPI 카드를 그린다.
  // '저장' 버튼을 눌러야 이 프리뷰가 S(저장계획)로 반영돼 생산관리 탭에 나타난다.
  const SimTab = () => {
    const P = simPreview   // 생산계획 탭은 프리뷰를 본다(저장 전). ※생산관리 탭은 저장된 계획 S를 본다
    const sel = simMonth ?? H.cur_month   // 지금 보고 있는 달(따로 안 골랐으면 이번 달)
    const mr = P && P.monthly ? P.monthly.find(x => x.m === sel) : null   // mr = 그 달의 계획 결과(예상 생산량·달성률 등). 아직 계산 전이면 null
    const shortKg = shortOf(mr)
    // ◀▶로 달 이동. 달력 밖으로는 못 나간다(과거 달도 열람 가능, 계획은 늘 오늘 이후).
    //   **끝을 11로 박으면 안 된다** — 달력이 두 해에 걸치면 칸이 24개라, 26년 9월(20번 칸)에서
    //   ▶를 눌러도 11로 깎여 25년 12월로 튀고, ▶ 단추는 아예 잠긴다(20 >= 11).
    const lastM = (H.month_labels || []).length - 1
    const stepMonth = d => setSimMonth(m => Math.max(0, Math.min(lastM, (m ?? H.cur_month) + d)))
    return (
    <>
      <div className="card simkpi-wrap">
        {/* 그 달의 계획 결과가 나왔을 때만 KPI 칸을 보여준다. 부족 없음 초록 / 부족 있고 달성률 90%↑ 노랑 / 그 아래 빨강 */}
        {mr && <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SimKpi lab={`예상 월 생산량(${mr.label})`} val={`${mr.plan} kg`} sub={`계획 ${mr.target} kg · 달성 ${mr.achieve}%${shortKg > 0 ? ` · 부족 ${shortKg} kg` : ''}`} accent={shortKg <= 0 ? 'var(--good)' : mr.achieve >= 90 ? 'var(--warn)' : 'var(--bad)'} />
          {/* '계획은 그중 N%' 는 붙이지 않는다 — fullcap = max(최대가동 참조런, 계획) 이라 계획이
              참조런보다 크면 그 값이 늘 100%가 되어 아무 말도 안 한다. 진짜 여유는 옆의 병목 가동률이 말한다. */}
          <SimKpi lab="Full Capacity" val={`${mr.fullcap} kg`} accent="var(--pewter)" />
          {/* 아래 두 칸도 '보고 있는 달' 값 — 지난 달은 계획 시뮬 대상이 아니고,
              그 달에 충진까지 끝나는 신규 배치가 없으면 재공을 잴 대상 자체가 없다 */}
          {/* 병목은 달마다 옮겨 다닌다(보통 Pre정제, 정제가 몰리는 달엔 3차정제) — 그 달 실제 병목 설비 이름을 함께 보여준다 */}
          {/* 지난 달은 계획 대상이 아니지만 '그 달에 실제로 어땠나'는 기록에 있다(score_hist).
              값을 비워 두면 과거 달을 열었을 때 화면이 통째로 '—'가 되어 아무것도 못 본다. */}
          {(() => { const pst = mr.past ? ((H.score_hist || {})[D.year] || {})[sel] : null
            const pu = mr.past ? (pst && pst.util != null ? Math.round(pst.util) : null) : mr.pre_util
            return <SimKpi lab="병목 가동률" val={pu == null ? '—' : `${pu}%`}
              sub={mr.past ? (pu == null ? '그 달 기록 없음' : `실적 · ${mr.label}`)
                : `${V.STEPNM[mr.bot_lane] || '정제'} · ${mr.label}`}
              accent="var(--good)" /> })()}
          {/* 총 대기 — 그 달 안에 **실제로 발생한** 대기를 전 배치에서 더한다.
            * 간트에 보이는 빈칸과 숫자가 같아야 화면을 보며 따질 수 있다. 배치가 언제 끝나는지는 상관없다
            * (8월에 기다리다 9월에 끝나는 배치도 8월 몫은 8월에 잡힌다).
            * 종류별 내역(mr.wip_by)은 화면에 적지 않는다 — 설명 글을 줄이라는 현장 요청. */}
          {(() => { const past = mr.past ? ((H.score_hist || {})[D.year] || {})[sel] : null
            const pw = mr.past ? (past && past.wip != null ? Math.round(past.wip) : null) : mr.wip
            return <SimKpi lab="총 대기(WIP)" val={pw == null ? '—' : `${pw} h`}
            sub={mr.past ? (pw == null ? '그 달 기록 없음' : `실적 · ${mr.label}`) : mr.label} accent="var(--pewter)" /> })()}
        </div>}
      </div>
      <div className="card">
        {/* 계획을 '바꾸는' 손잡이는 전부 이 카드에 모은다 — 위 카드는 결과(KPI)만, 여기는 조작+타임테이블.
            제목줄 아래에 조작줄을 따로 둔다(한 줄에 몰면 눈이 화면 끝까지 왔다갔다 한다) */}
        <div className="nav" style={{ display: 'block' }}>
          {/* 월 선택기는 제목 바로 옆 — 오른쪽 끝에 있으면 제목과 눈이 멀어진다 */}
          <div className="t" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            생산 계획 설정
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <button className="btn sm" onClick={() => stepMonth(-1)} disabled={sel <= 0} title="이전 달">◀</button>
              {/* 달은 이 카드의 기준값 — 라벨과 다른 색·글꼴로 세워 한눈에 잡히게 */}
              <span className="font-display" style={{ minWidth: 52, textAlign: 'center', fontSize: 16, color: 'var(--info)' }}>{H.month_labels[sel]}</span>
              <button className="btn sm" onClick={() => stepMonth(1)} disabled={sel >= lastM} title="다음 달">▶</button>
            </span>
          </div>
          <div className="row" style={{ margin: '12px 0 0' }}>
            {/* 시뮬 모드 토글 2개(m = 내부 이름, t = 화면 글자). 지금 모드만 눌린 상태로 */}
            <div className="seg seg-sub">{[['target', 'Production Plan'], ['fullcap', 'Full Capacity']].map(([m, t]) => <button key={m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>{t}</button>)}</div>
            {/* 선택 월의 생산계획 인라인 입력 — 기본값=설정의 그 달 prod_plan, blur 시 저장 → 설정과 동기화 */}
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }} title="선택한 달의 생산계획(kg). 여기 바꾸면 ⚙설정의 그 달 계획도 함께 저장.">
              <span style={{ color: 'var(--pewter)' }}><b>{H.month_labels[sel]}</b> 생산계획</span>
              {/* 숫자만 입력받고(숫자 아닌 글자는 지움), Enter를 누르면 바로 적용 */}
              <input type="text" inputMode="numeric" value={targetStr} onChange={e => setTargetStr(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') applyPlan() }}
                style={{ width: 88, textAlign: 'right' }} />
              <span style={{ color: 'var(--silver)' }}>kg</span>
            </label>
            <button className="btn sm" style={maintMode ? { borderColor: 'var(--blue)', color: 'var(--blue)' } : null} onClick={() => setMaintMode(m => !m)}><Wrench className="inline size-3.5 shrink-0 align-[-0.15em]" aria-hidden="true" />Event{maintMode ? ' ✓' : ''}</button>
            {/* Event 모드일 때만 — 설비를 세울지(배치가 밀림) 기록만 남길지 고른다 */}
            {maintMode && <div className="seg seg-sub">{[['block', '정비(정지)'], ['rec', '정비(정지X)']].map(([k, t]) => (
              <button key={k} className={evKind === k ? 'on' : ''} onClick={() => setEvKind(k)}
                title={k === 'block' ? '해당 구간 설비를 세움 — 겹치는 배치는 뒤로 이동' : '작업 사실만 기록 — 배치 이동 및 계획 변경 없음'}>{t}</button>))}</div>}
            {/* 옮긴 배치가 있을 때만 — 전부 풀고 자동 계획으로 복원 */}
            {(manual || []).length > 0 && <button className="btn sm" style={{ borderColor: 'var(--warn)', color: 'var(--warn)', fontWeight: 700 }}
              onClick={() => applyManual([])}>↺ 원래대로</button>}
            <button className="btn sm" onClick={applyPlan} disabled={busy} style={{ whiteSpace: 'nowrap', fontWeight: 700, borderColor: 'var(--blue)', color: 'var(--blue)' }}><Check className="inline size-3.5 shrink-0 align-[-0.15em]" aria-hidden="true" />적용</button>
            <button className="btn sm" onClick={saveSim} disabled={!simUnsaved} style={{ whiteSpace: 'nowrap', borderColor: simUnsaved ? 'var(--good)' : undefined, color: simUnsaved ? 'var(--good)' : undefined, fontWeight: 700 }}><Save className="inline size-3.5 shrink-0 align-[-0.15em]" aria-hidden="true" />저장</button>
            {/* 서버가 계산 중일 때만 안내 문구 */}
            {/* 첫 계산은 시뮬레이션이 아니라 분석 라이브러리를 올리는 시간이 대부분이다(공개 데모는 10초쯤).
                누르자마자 그 사실을 알려 줘야 '멈췄나' 싶지 않다. 한 번 돌고 나면 1초 안쪽이다. */}
            {busy && <span className="busy">전체 계획 계산 중… {busySec}초</span>}
          </div>
        </div>
        <>
        {/* 저장하지 않은 변경이 있을 때만 초록 표시 */}
        {simUnsaved && <div className="hint" style={{ color: 'var(--good)', margin: '2px 0 8px' }}><SigDot c="green" />미저장 계획 (생산관리 미반영)</div>}
        <div className="legend"><span><i style={{ background: V.C.accent }} />실적(진한)</span><span><i style={{ background: V.C.accent, opacity: .42 }} />오늘 이후 계획</span><span><i style={{ background: V.C.prodB }} />제품 B</span><span title="오늘 이전에 시작해 아직 안 끝난 배치 — 원료가 이미 들어가 옮길 수 없습니다"><i style={{ background: V.C.accent, border: '1.8px solid var(--chart-ink)' }} />이월(고정)</span><span title="설비를 세우는 정비 — 겹치는 배치가 뒤로 밀립니다. 빗금 = 이 자리는 막혔다는 뜻"><i style={evSty({ rec: false })} />Event(정지)</span><span title="기록용 — 설비를 세우지 않아 배치가 밀리지 않습니다"><i style={evSty({ rec: true })} />Event(정지X)</span><span><i style={{ background: V.C.prodB, height: 13, width: 3, borderRadius: 0, border: 'none' }} />현재시각</span><span title="다음 설비를 못 잡아 앞 설비에 머무는 구간 — 총 대기(WIP)를 만드는 자리. 같은 설비를 쓰는 A·B 라인은 위(A)·아래(B)로 나눠 깔립니다"><i style={{ background: V.C.bad, height: 2, width: 16, borderRadius: 0, border: 'none' }} />대기</span></div>
        <div className="calwrap" style={{ position: 'relative', cursor: maintMode ? 'crosshair' : 'default' }} ref={el => { calRef.current = el; simWrapRef.current = el }} onClick={e => { if (bDrag) return; onCalClick(e) }}
          onMouseDown={e => { downAtRef.current = downAt(e); if (onBatchDown(e, 'sim')) return; onMaintDown(e) }}
          onMouseMove={e => { if (onBatchMove(e)) return; onMaintMove(e) }}
          onMouseUp={e => { if (onBatchUp(e)) return; if (!maintMode && noMoveUp(e)) return; onMaintUp(e) }}
          onMouseLeave={e => { bDragRef.current = null; setBDrag(null); onMaintUp(e) }}>
          <GanttHtml className="cal" html={V.calendarSVG(H, P, 'sim', simCalOpt({ shiftOn }))}>
            {/* Event 빗금은 간트 막대와 같은 툴팁을 써야 하므로 GanttHtml 안에 둔다(좌표는 calwrap 기준 그대로) */}
            {(() => { const g = V.calGeom(H, simCalOpt({ shiftOn })); return blackouts.map((b, i) => { const li = H.lanes.findIndex(l => l.id === b.lane); if (li < 0) return null
              if (evDrawn(P && P.fwd, b)) return null   // 미리보기가 그 Event를 이미 막대(🔧 빗금)로 그렸으면 겹쳐 덧칠하지 않는다 — 두 화면의 Event 그림이 같아야 한다   // li = 그 설비가 몇 번째 줄인지. 못 찾으면 안 그림
              const x = g.LBL + (b.start_h / 24 - g.d0) * g.cw, w = Math.max(3, (b.end_h - b.start_h) / 24 * g.cw), y = g.HD + li * g.ROW   // 시간을 화면 좌표(x·너비·y)로 환산. 너무 얇으면 안 보이니 최소 3px
              // SVG 막대와 같은 클립 — 표시 구간(d0~d1) 밖은 안 그리고, 걸친 것은 이름칸·오른쪽 끝에서 자른다(안 자르면 이름칸 위에 빗금이 덮이고 가로 스크롤이 생긴다)
              const R = g.LBL + (g.d1 - g.d0) * g.cw; if (x + w <= g.LBL || x >= R) return null
              const x0 = Math.max(g.LBL, x), x1 = Math.min(R, x + w)
              // 툴팁 내용 — 간트 막대와 같은 '이름|시작|끝|소요|사유' 형식. 사유는 화면이 맨 위에 그린다
              const nm2 = (H.lanes.find(l => l.id === b.lane) || {}).label || b.lane
              const dt = [`Event · ${nm2} · ${b.rec ? '정비(정지X) · 일정 영향 없음' : '정비(정지)'}`, V.fmtDT(H, b.start_h), V.fmtDT(H, b.end_h),
                          `${Math.round(b.end_h - b.start_h)}h`, (b.reason || '(내용 미입력)')].join('|').replace(/"/g, "'")
              // 기록만인 Event는 설비를 세운 게 아니므로 빗금 대신 옅은 점선 테두리로 — 한눈에 구분된다
              const sty = evSty(b)   // 생산관리 덧칠과 같은 모양
              // 세로 치수는 SVG 막대(y+4 · ROW-8)와 같게 — 줄 전체를 덮으면 막대 위아래로 삐져나와 두 겹으로 보인다
              // 빗금은 클릭을 통과시킨다 — 밑에 깔린 배치 막대가 눌려야 리포트가 열린다. 툴팁은 왼쪽 손잡이 띠가 맡는다
              return <div key={'blk' + i} data-tip={dt} onClick={evPass} style={{ position: 'absolute', left: x0, top: y + 4, width: Math.max(3, x1 - x0), height: g.ROW - 8, zIndex: 4, ...sty }} /> }) })()}
          </GanttHtml>
          {/* 끄는 동안 어디로 가는지 — 세로선 + 날짜 쪽지 */}
          {dragTip('sim')}
          {/* 드래그 중일 때만 점선 선택 사각형 + 시작·끝 시각 쪽지(배치 끌기와 같은 감각) */}
          {selBox && <div style={{ position: 'absolute', left: selBox.x, top: selBox.y, width: selBox.w, height: selBox.h, background: 'rgba(255,215,106,.22)', border: '1.5px dashed var(--warn)', pointerEvents: 'none', zIndex: 5 }} />}
          {selBox && selBox.he != null && <div style={{ position: 'absolute', left: selBox.x + selBox.w + 6, top: Math.max(2, selBox.y - 26), background: V.C.maint, color: 'var(--ink-on-tint)', border: '1.5px solid var(--line)', borderRadius: 6, padding: '3px 8px', fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', pointerEvents: 'none', zIndex: 7 }}>
            {V.fmtDT(H, selBox.hs)} ~ {V.fmtDT(H, selBox.he)} ({Math.round((selBox.he - selBox.hs))}h)</div>}
        </div>
        {/* 달력에서 구간을 끌고 나면 사유·종류를 받는 등록 카드 — 등록을 눌러야 blackouts에 들어간다 */}
        {evDraft && <EventDraftCard d={evDraft} H={H} build={k => evBuild(evDraft, k)} onCommit={commitEvDraft} onCancel={() => setEvDraft(null)} />}
        {/* 사람이 정한 계획 — 옮김·늦춤·새 이름·뺌·합침(옛 행) · 여기서 끝(블렌딩·드레인). 하나씩 × 로 되돌리고, 옮김·늦춤·새 이름·뺌은 '원래대로'로 한꺼번에 */}
        {(() => {
          const ends = (H.drains || []).map(String).filter(k => (H.drain_why || {})[k])   // 계획 막대 편집으로 찍은 끝 — 배치 정리에서 찍은 드레인은 거기서 본다
          if (!(manual || []).length && !ends.length) return null
          const sn = k => V.STEPNM[k] || V.STEPNM[k + '_A'] || k
          const chip = (key, body, title, onX, tint) => <span key={key} style={{ display: 'inline-block', background: tint ? 'var(--lemon)' : 'var(--ash)', color: tint ? 'var(--ink-on-tint)' : undefined, borderRadius: 6, padding: '3px 9px', margin: '3px 4px 0 0', fontSize: 12 }} title={title}>
            {body}<span style={{ cursor: 'pointer', color: 'var(--bad)', fontWeight: 600, marginLeft: 6 }} onClick={onX}>×</span></span>
          const dropRow = m => applyManual((manualRef.current || []).filter(x => JSON.stringify(x) !== JSON.stringify(m)))
          return <div style={{ marginTop: 8, fontSize: 12.5 }}><b>직접 정한 계획</b> <span style={{ color: 'var(--silver)' }}>{(manual || []).length + ends.length}건</span>
            {(manual || []).length > 0 && <button className="btn sm" style={{ marginLeft: 8 }} onClick={() => applyManual([])} title={`옮김·시작 시각·새 이름·뺌을 전부 풀고 자동 계획으로 — 여기서 끝(${V.mk('블렌딩')}·드레인)은 그대로 두고 칩의 × 로 하나씩 푼다`}>↺ 원래대로</button>}
            <div style={{ marginTop: 5 }}>
              {(manual || []).map((m, i) => {
                const k = m.kind || 'batch'
                if (k === 'merge') return chip('m' + i, <><Link2 className="inline size-3 shrink-0 align-[-0.1em]" aria-hidden="true" /> <b>{m.name}</b> ← {(m.from || []).join(' · ')} <span style={{ color: 'var(--pewter)' }}>· {sn(m.step)}부터</span></>,
                  `${(m.from || []).join(' 과 ')} 의 물질을 합쳐 ${sn(m.step)}부터 ${m.name} 하나로 돕니다(예전 '배치 합치기'로 넣은 것)`, () => dropRow(m), true)
                if (k === 'delay') return chip('m' + i, <><Clock className="inline size-3 shrink-0 align-[-0.1em]" aria-hidden="true" /> {m.name} · {sn(m.step)} {V.fmtDT(H, m.t)} 시작</>, `${m.name} 의 ${sn(m.step)} 시작 — 앞 공정이 끝나고 설비가 비어야 시작(그때까지 앞 설비에 든 채로)`, () => dropRow(m))
                if (k === 'rename') return chip('m' + i, <>✎ {m.from} → <b>{m.name}</b> · {sn(m.step)}부터</>, `${m.from} 의 ${sn(m.step)}부터는 ${m.name} 이라는 독립된 배치로 기록합니다(${V.mk('블렌딩')}·재처리로 번호가 바뀌는 자리)`, () => dropRow(m))
                if (k === 'skip') return chip('m' + i, <>✕ {m.name} 빼기 · {V.dateAt(H, m.t).getMonth() + 1}월 계획 −1배치</>, '그 달 계획 목표를 한 배치만큼 낮춰 다시 짰습니다 — 그 달은 원래 목표보다 그만큼 모자라게 보입니다', () => dropRow(m))
                return chip('m' + i, <>{m.name} · {V.fmtDT(H, m.t)}{pinLate[m.name] ? <span style={{ color: 'var(--warn)', fontWeight: 700 }}> → {V.fmtDT(H, pinLate[m.name])}</span> : null}</>,
                  pinLate[m.name] ? `꽂은 시각 ${V.fmtDT(H, m.t)} · 설비가 차 있어 실제로는 ${V.fmtDT(H, pinLate[m.name])}에 시작합니다` : '꽂은 시각에 그대로 시작합니다', () => dropRow(m))
              })}
              {ends.map(key => { const [b, ln] = key.split('|')
                return chip('d' + key, <>⏹ {b} · {sn(ln)}에서 끝({(H.drain_why || {})[key]})</>, '이 배치를 이 공정에서 끝냈습니다 — 뒤 공정을 계획하지 않습니다(설정 > 배치 정리의 드레인과 같은 표시)',
                  () => planEditDrain((H.drains || []).filter(x => x !== key), null, false)) })}
            </div></div>
        })()}
        {/* Event 목록 — **달마다 보여 준다.** 한 해치를 통째로 늘어놓으면 칩이 수십 개가 되어
            스케줄 밑이 읽을 수 없게 된다. 기본은 이번 달이고(없으면 가장 이른 달), 달 단추의
            숫자가 어느 달에 무엇이 있는지 말해 준다. */}
        {blackouts.length > 0 && (() => {
          const fdt = h => { const d = V.dateAt(H, h); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:00` }
          // 같은 기간·같은 사유·같은 종류는 한 칩으로 묶는다 — 하루 정비로 설비 전부를 세우면 열한 칩이 늘어선다.
          //   시각까지 열쇠에 넣는다(evGroups 의 날짜 단위와 다르다) — 같은 날 두 번 세운 것을 한 칩으로 뭉치면 안 된다.
          const groups = []
          blackouts.forEach((b, i) => { const k = `${b.start_h}|${b.end_h}|${b.reason || ''}|${!!b.rec}`
            let g = groups.find(x => x.k === k); if (!g) { g = { k, b, idx: [], lanes: [] }; groups.push(g) }
            g.idx.push(i); g.lanes.push((H.lanes.find(l => l.id === b.lane) || {}).label || b.lane) })
          groups.sort((a, c) => a.b.start_h - c.b.start_h)
          const mOf = g => V.dateAt(H, g.b.start_h).getMonth() + 1
          const cnt = {}; groups.forEach(g => { const m = mOf(g); cnt[m] = (cnt[m] || 0) + 1 })
          const ms = Object.keys(cnt).map(Number).sort((a, c) => a - c)
          const curM = V.dateAt(H, V.nowH(H)).getMonth() + 1
          const shown = evM === 'all' ? null : (evM || (cnt[curM] ? curM : (ms[0] || curM)))
          const list = shown == null ? groups : groups.filter(g => mOf(g) === shown)
          const ed = evEdit && groups.find(g => g.k === evEdit)
          // 고친 값을 그 묶음의 Event 전부에 넣는다. 기간을 바꿨으면 자동 표시(지난 구간·실적과 겹침)는 뗀다 — 그때 판정이라 더는 맞지 않는다.
          const applyEdit = (g, p) => { const moved = p.start_h !== g.b.start_h || p.end_h !== g.b.end_h
            setBlackouts(bs => bs.map((b, j) => (g.idx.includes(j)
              ? { ...b, reason: p.reason, rec: p.rec, start_h: p.start_h, end_h: p.end_h, ...(moved ? { auto: undefined } : {}) } : b)))
            setEvEdit(null) }
          return <div style={{ marginTop: 8, fontSize: 12.5 }}>
            <b>Event/사용불가</b> <span style={{ color: 'var(--silver)' }}>{groups.length}건</span>{' '}
            <ArmButton className="btn sm" onConfirm={() => setBlackouts([])} armLabel="한 번 더 누르면 전부 지움">모두 지우기</ArmButton>
            <div className="evmonths" style={{ marginTop: 5 }}>
              <button type="button" className={'evq' + (shown == null ? ' on' : '')} onClick={() => setEvM('all')}>전체 <span className="evq-n">{groups.length}</span></button>
              {ms.map(m => <button key={m} type="button" className={'evq' + (shown === m ? ' on' : '')} onClick={() => setEvM(m)}>{m}월 <span className="evq-n">{cnt[m]}</span></button>)}
            </div>
            {ed && <EventEditCard g={{ ...ed, rec: !!ed.b.rec, reason: ed.b.reason || '' }} H={H}
              onApply={p => applyEdit(ed, p)} onCancel={() => setEvEdit(null)} />}
            <div style={{ marginTop: 5 }}>{list.map(g => { const b = g.b, s2 = V.dateAt(H, b.start_h), e2 = V.dateAt(H, b.end_h - 1)
              // 하루 경계에 딱 맞지 않는(시간 단위로 그린) Event는 시각까지 보여준다
              const part = (b.start_h % 24 !== 0) || (b.end_h % 24 !== 0)
              const period = part ? `${fdt(b.start_h)}~${fdt(b.end_h)}` : `${s2.getMonth() + 1}/${s2.getDate()}~${e2.getMonth() + 1}/${e2.getDate()}`
              const allL = H.lanes.length > 0 && g.lanes.length >= H.lanes.length
              const who = allL ? `전 설비 ${g.lanes.length}` : g.lanes.length > 2 ? `${g.lanes.slice(0, 2).join(' · ')} 외 ${g.lanes.length - 2}` : g.lanes.join(' · ')
              // 정지(설비를 세움)와 정지X(기록만)는 색으로 가른다 — 같은 회색 칩이면 어느 쪽이 계획을 바꾸는지 안 보인다
              return <span key={g.k} className={'evchip ' + (b.rec ? 'rec' : 'block') + (evEdit === g.k ? ' on' : '')} title={`${g.lanes.join(', ')}${b.reason ? '\n내용: ' + b.reason : ''}`}>
                <span className="evchip-k">{b.rec ? '정지X' : '정지'}</span><b>{who}</b><span className="evchip-p">{period}</span>
                {b.reason && <span className="evchip-r">{b.reason}</span>}
                {b.auto && <span className="evchip-r" title={b.auto === 'past' ? '지난 구간이라 기록으로만 남습니다' : '그 시간에 실적이 돌았으므로 세운 것으로 볼 수 없어 기록으로만 남깁니다'}>{b.auto === 'past' ? '지난 구간' : '실적과 겹침'}</span>}
                <button type="button" className="evchip-x" aria-label="이 Event 고치기" title="종류·내용·기간을 고칩니다" onClick={() => setEvEdit(evEdit === g.k ? null : g.k)}>✎</button>
                <button type="button" className="evchip-x" aria-label="이 Event 묶음 빼기" onClick={() => setBlackouts(bs => bs.filter((_, j) => !g.idx.includes(j)))}>×</button></span> })}</div>
          </div> })()}
        </>
      </div>
    </>
    )
  }

  const applyWh = nw => setH(h => ({ ...h, wh: nw }))   // 서버에서 받은 새 재고 데이터(nw)만 전체 데이터 H에 갈아끼운다
  // ════════ [20] App 내부 — 원재료 탭(WhTab) 화면 정의 ════════
  // '원재료' 사이드바 탭의 3개 서브탭(원재료 재고 / 제품 재고 / BOM)을 스위칭해서 보여준다.
  // '원재료 재고' 서브탭 안에는 보관 구역 카드(WhZones)·원재료 현황 표·재고 추이 그래프가 들어간다.
  const WhTab = () => {
    const W = H.wh   // W = 재고 데이터(원재료 목록·경보·추이)
    if (!W) return <div className="card" style={{ color: 'var(--mute)' }}>재고 데이터 없음</div>   // 재고 데이터가 없으면 안내만
    const LOC = ['저온창고', '비위험물창고', '냉동창고', '4류 위험물저장소']   // 보관 장소 표시 순서
    const byLoc = {}; W.materials.forEach(m => { (byLoc[m.loc] = byLoc[m.loc] || []).push(m) })   // 원재료를 보관 장소별로 묶는다(m = 원재료 한 종류)
    const SUBS = [['stock', '원재료 재고', `${W.low_count ? W.low_count + '종 주의' : '정상'}`], ['product', '제품 재고', '완제품'], ['bom', '원재료 투입', '입력·검색']]
    const whHid = (H.hidden || []).includes('warehouse')   // 사내 실적 — 원재료 재고는 예시라 감췄다(원재료 투입·제품 재고는 실제)   // 서브탭 3개 [내부 이름, 화면 글자, 부가 설명]
    return (
      <>
        {/* 탭 줄 아래 여백은 다른 탭과 같은 자(약 10px) */}
        <div className="tabbar mb-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="subtabs mb-0 flex flex-wrap gap-1.5" style={{ marginBottom: 0 }}>
            {/* 서브탭 버튼(k = 내부 이름, lab = 화면 글자). 재고 경보가 있으면 '원재료 재고' 탭에 빨간 숫자 배지 */}
            {SUBS.map(([k, lab]) => <button key={k} onClick={() => setWhSub(k)} className={cn('subtab rounded-lg px-3.5 py-1.5 text-[13px] font-semibold transition-all', whSub === k ? 'on' : 'text-slate-500 hover:text-slate-800')}>{lab}{k === 'stock' && W.alerts.length > 0 && <span className="ml-1.5 rounded-full bg-rose-100 px-1.5 text-[11px] text-rose-600">{W.alerts.length}</span>}</button>)}
          </div>
          {!whHid && <span className="text-[12px] text-muted-foreground">관리 원재료 <b className="text-slate-700">{W.mat_count}종</b> · {W.cur_label}</span>}
        </div>

        {/* 고른 서브탭에 따라 아래 화면이 달라진다: BOM 입력 / 제품 재고 / (그 외) 원재료 재고 본화면 */}
        {whSub === 'bom' ? <BomSection refreshWh={() => getHistory().then(setH)} showToast={showToast} />
         : whSub === 'product' ? <ProductStockSection ps={H.product_stock} />
         : whHid ? <div className="card text-[13px] text-muted-foreground" title="원재료 재고를 채울 사내 원천이 아직 연결되지 않았습니다 — 예시 값은 보이지 않습니다">원재료 재고 기록 없음</div>
         : <>
        {/* 보관 구역 | 원재료 현황 → 재고 추이 그래프. 넓은 화면은 두 단, 좁으면 위아래(.whtop).
            창고를 고르는 일은 보관 구역 카드가 맡고, 고르면 옆 표·아래 그래프가 그 창고로 좁혀진다 */}
        <div className="whtop">
        {WhZones()}

        <div className="card" style={{ padding: 12 }}><h2 style={{ marginTop: 0, marginBottom: 8, display: 'flex', alignItems: 'baseline', gap: 8 }}>원재료 현황
          <span style={{ fontWeight: 400, color: 'var(--silver)', fontSize: 12 }}>
            {whPick ? `— ${whPick}` : ''}</span>
          <span style={{ marginLeft: 'auto', fontWeight: 400, fontSize: 12, color: 'var(--silver)' }}>안전재고 미만 <b style={{ color: W.low_count ? 'var(--bad)' : 'var(--good)' }}>{W.low_count || 0}종</b></span></h2>
          <div className="overflow-x-auto"><table className="t tight" style={{ whiteSpace: 'nowrap' }}><tbody>
            <tr><th>원재료</th><th>현재고</th><th style={{ textAlign: 'left' }}>재고 수준</th><th>일분</th><th>재주문점</th>
              <th style={{ textAlign: 'left' }}>발주 시점</th><th>안전재고 소진 예상</th><th></th></tr>
            {/* 발주가 급한 순으로 한 줄씩(m = 원재료 한 종류, r = 그 원재료의 발주 계산 결과).
                보관 구역에서 창고를 골랐으면 그 창고 것만 남긴다 */}
            {[...W.materials].filter(m => !whPick || m.loc === whPick).sort((a, b) => a.reorder.order_in_days - b.reorder.order_in_days).map(m => { const r = m.reorder
              const urgent = r.order_urgent, soon = !urgent && r.order_in_days <= 7   // urgent = 이미 발주 시점을 넘김 / soon = 일주일 안에 발주해야 함
              return <Frag key={m.id}>
                <tr className="matrow" onClick={() => setWhMat(m.id)}>
                  {/* 창고 이름은 적지 않는다 — 바로 옆 보관 구역 카드가 창고별로 같은 원재료를 보여 준다(같은 말 두 번) */}
                  <td><span className="dot" style={{ background: DOTC[m.light] }} /><b style={{ color: 'var(--ink)' }}>{m.name}</b>
                    {/* 제조사별 재고는 줄을 따로 늘리지 않고 이름 아래 한 줄로 접는다 */}
                    {whPick && m.brands.length > 0 && <div style={{ fontSize: 11, color: 'var(--silver)', fontWeight: 400, marginTop: 1 }}>
                      {m.brands.map(b => b.brand + ' ' + b.stock.toLocaleString()).join('  ·  ')}</div>}</td>
                  <td style={{ fontWeight: 500 }}>{m.stock.toLocaleString()} {m.unit}</td>
                  <td style={{ textAlign: 'left' }}><Html style={{ display: 'inline-block' }} html={V.stockBar(m, 120)} /></td>
                  <td>{m.days}일분</td>
                  <td style={{ color: 'var(--silver)' }}>{r.rop.toLocaleString()} {m.unit}</td>
                  {/* 급하면 빨강 '지금 발주', 곧이면 노랑 'N일 내', 여유 있으면 초록 */}
                  <td style={{ textAlign: 'left', fontWeight: 600, color: urgent ? 'var(--bad)' : soon ? 'var(--warn)' : 'var(--good)' }}>
                    {urgent ? <><SigDot c="red" />발주 필요 (납기 초과)</> : soon ? <><SigDot c="amber" />{r.order_in_days}일 내 발주 (~{r.order_by})</> : <><SigDot c="green" />여유 {r.order_in_days}일 (~{r.order_by} 까지)</>}</td>
                  <td style={{ color: 'var(--silver)' }}>{r.deplete_when} <span style={{ fontSize: 11 }}>(D-{r.deplete_in_days})</span></td>
                  <td style={{ color: 'var(--blue)', textAlign: 'left' }}>상세 ›</td>
                </tr>
              </Frag> })}
          </tbody></table></div>
        </div>
        </div>

        <div className="card"><h2 style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>재고 추이{whPick && <span style={{ fontWeight: 400, color: 'var(--silver)', fontSize: 12 }}> — {whPick}</span>}
          {/* 범례는 여기 한 번 — 그래프마다 같은 줄이 다섯 번 서 있었다 */}
          <span style={{ marginLeft: 'auto', fontWeight: 400, fontSize: 11.5, color: 'var(--silver)' }}>채움=실적 · 빗금=예상 · ▶깃발=발주 · ▲=입고 · 띠=주의/부족 구간</span></h2>
          {/* 3열 + 낮은 판형 — 원재료 5종이 보관 구역·원재료 현황과 함께 한 화면에. 그림은 칸 폭대로 그려(WidthHtml) 좁아져도 눈금 글자 크기는 그대로다 */}
          <div className="grid grid-cols-1 gap-x-4 gap-y-2 md:grid-cols-2 xl:grid-cols-3">
            {/* 원재료마다 재고 추이 그래프를 하나씩(m = 원재료 한 종류). 실선=지금까지, 점선=앞으로의 계획 소비 */}
            {W.materials.filter(m => !whPick || m.loc === whPick).map(m => <div key={m.id} className="min-w-0">
              <div style={{ fontSize: 12.5, fontWeight: 500, margin: '0 0 2px', display: 'flex', alignItems: 'center', gap: 6 }}><span className="dot" style={{ background: DOTC[m.light], margin: 0 }} />{m.name} <span style={{ color: 'var(--silver)', fontWeight: 400 }}>현재 {m.stock.toLocaleString()} {m.unit}</span></div>
              <WidthHtml render={w => V.whChart(H, m, { compact: true, w, h: 158, noLegend: true })} deps={[H, m]} /></div>)}
          </div></div>
        </>}
      </>
    )
  }

  // 보관 구역 — 창고마다 카드 한 장(테두리 = 그 창고의 최저 신호등), 안에 원재료와 현재고를 한 줄씩. 예전 양식이다.
  //   부지 배치도 그림은 뺐다(2026-10) — 움직이는 것이 많아 보기 번거롭고, 같은 말을 표가 더 빨리 한다.
  //   카드를 누르면 아래 원재료 현황 표와 재고 추이 그래프가 그 창고로 좁혀진다(다시 누르면 전체).
  const WhZones = () => {
    const W = H.wh
    if (!W) return null
    const LOC = ['저온창고', '비위험물창고', '냉동창고', '4류 위험물저장소']
    const byLoc = {}; W.materials.forEach(m => { (byLoc[m.loc] = byLoc[m.loc] || []).push(m) })
    const worstOf = ms => ms.some(m => m.light === 'red') ? 'red' : ms.some(m => m.light === 'amber') ? 'amber' : 'green'
    const locs = LOC.filter(l => byLoc[l]).concat(Object.keys(byLoc).filter(l => !LOC.includes(l)))
    return (
      <div className="card" style={{ padding: 12, marginTop: 0 }}>
        {/* 신호등 범례는 제목 줄 안에 — 따로 한 줄을 차지하면 카드가 그만큼 길어진다 */}
        <h2 style={{ marginTop: 0, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>보관 구역
          <span className="legend" style={{ margin: 0, fontWeight: 400 }}><span><span className="dot" style={{ background: DOTC.green }} />충분</span><span><span className="dot" style={{ background: DOTC.amber }} />주의</span><span><span className="dot" style={{ background: DOTC.red }} />부족</span></span>
          {whPick && <button className="btn sm" style={{ marginLeft: 'auto' }} onClick={() => setWhPick(null)}>전체 보기</button>}</h2>
        <div className="whzones grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {locs.map(loc => { const worst = worstOf(byLoc[loc]), on = whPick === loc
            return <div key={loc} data-wh={loc} className={'whzone' + (on ? ' on' : '')} style={{ borderColor: DOTC[worst] }}
              role="button" tabIndex={0} aria-pressed={on} title={on ? '다시 누르면 전체 보기' : '누르면 이 창고로 좁힙니다'}
              onClick={() => setWhPick(p => p === loc ? null : loc)}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { setWhPick(p => p === loc ? null : loc); e.preventDefault() } }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}><b style={{ fontSize: 13 }}>{loc}</b>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--silver)' }}>{byLoc[loc].length}종<span className="dot" style={{ background: DOTC[worst], margin: 0 }} /></span></div>
              {/* 그 창고 안의 원재료를 한 줄씩(m = 원재료 한 종류). **눌러도 팝업은 없다** — 카드를 누르면 아래 원재료 현황 표가 그 창고로
                  좁혀지고, 상세(입출고 · Lot/IQC · MSDS)는 그 표의 줄을 눌러 연다(현장: "카드의 원재료를 누르면 뜨는 팝업은 없애고, 카드에
                  들어가서 나오는 항목에서 누르게"). 이름과 숫자 사이는 점선으로 이어 눈이 따라가게 한다 */}
              {byLoc[loc].map(m => <div key={m.id}
                style={{ display: 'flex', alignItems: 'baseline', gap: 6, padding: '2px 0', fontSize: 12.5 }}>
                <span className="dot" style={{ background: DOTC[m.light], margin: 0, width: 9, height: 9, alignSelf: 'center' }} />
                <span style={{ whiteSpace: 'nowrap' }}>{m.name}</span>
                <span style={{ flex: 1, borderBottom: '1px dotted var(--cloud)', minWidth: 8 }} />
                <span style={{ color: 'var(--ink)', fontWeight: 600, whiteSpace: 'nowrap' }}>{m.stock.toLocaleString()} {m.unit}</span>
                <span style={{ color: 'var(--silver)', fontSize: 11, whiteSpace: 'nowrap' }}>{m.days}일분</span></div>)}
            </div> })}
        </div>
      </div>
    )
  }

  // 사이드바 '예시 데이터 재생성' — 서버에서 더미 데이터를 새로 만들고 화면을 초기화한다
  function onRegen() {
    setBusy(true); regen().then(() => getHistory()).then(h => { setH(h); setS(null); setSimPreview(null); setBusy(false); showToast('예시 데이터 재생성 완료') }).catch(() => setBusy(false))   // 데이터가 바뀌었으니 저장계획·프리뷰도 비운다
  }
  // 시뮬 월 생산목표 → 설정 생산계획(선택 월)에 저장(persist + 재생성)

  // 경보용 '미달 예상' = 계획 시뮬의 '월말 예상 달성'(S.monthly)로 판단 — 월중 실적으로 보면 월초엔 늘 낮아 오경보
  const projMG = (S?.monthly || []).find(x => x.m === D.cur_month)
  const projShort = shortOf(projMG)   // 경보는 달성률이 아니라 부족 kg으로 켠다
  const alarms = H.wh?.alerts || []
  // SPC 이탈 — 해제한 것(ackKeys)은 뺀다
  const _tdS = new Date(V.startMs(H) + H.today_h * 3600000)
  const _todayISO = `${_tdS.getFullYear()}-${String(_tdS.getMonth() + 1).padStart(2, '0')}-${String(_tdS.getDate()).padStart(2, '0')}`
  const _fmtQ = v => Math.abs(v) >= 100 ? v.toFixed(1) : v.toFixed(4)
  const spcRows = spcAlarmRows(pqcAll, _todayISO).filter(a => !ackKeys.includes(a.key))
  // 이번 달~연말 중 생산 목표가 없는 달 — 목표가 없으면 계획기가 새 배치를 안 넣어 이월 배치만 그려진다(사내: "계획이 이월만 나오고 없다").
  //   계산이 느린 것처럼 보이므로 이유를 경보로 말한다
  const _noTgt = []
  for (let m = H.cur_month; m < (H.dash?.prod_year_to ?? 0); m++) if (!(+(H.prod_plan?.[m]) > 0)) _noTgt.push(String((H.month_labels || [])[m] || '').replace(/^\d+년\s*/, ''))
  // 예외·경보 목록 — 헤더 ‘경보’ 배지 클릭 시 모달로 표시
  const alarmRows = [
    ...(_noTgt.length ? [{ s: 'warning', t: '생산 목표 없음', d: `${_noTgt.join('·')} — 이월 배치만 계획`, tab: 'settings', tabLabel: '설정' }] : []),
    ...alarms.map(a => ({ s: a.kind === 'out' ? 'error' : 'warning', t: `${a.mat} ${a.kind === 'out' ? '결품 예상' : '안전재고 미달'}`, d: `${a.when}${a.batch ? ' · 배치 ' + ('' + a.batch).replace(/^\d\d#/, '#') : ''} · 부족 ${a.shortfall}`, tab: 'wh', tabLabel: '창고' })),   // 재고 경보(a = 경보 1건) — '보기' 누르면 원재료 탭으로 이동
    ...(projMG && projMG.target > 0 && projShort > 0 ? [{ s: 'warning', t: '생산 목표 미달 예상', d: `${D.cur_label} 예상 달성률 ${projMG.achieve}% (예상 ${projMG.plan}/${projMG.target} kg · 부족 ${projShort} kg)`, tab: 'sim', tabLabel: '생산계획' }] : []),   // 월말 예상 생산이 목표에 1kg이라도 못 미치면
    // 사람이 꽂았지만 부산물 탱크가 발동 기준을 안 넘어 끝내 안 나온 제품B — 예약만 남고 계획엔 없다.
    //   조용히 사라지면 자기가 꽂은 배치가 왜 화면에 없는지 알 수 없다.
    ...((S?.b_pending || []).map(nm => ({ s: 'warning', t: `제품B 미발동 — ${nm}`, d: '부산물 탱크 발동 기준(B_TRIGGER) 미달 — 계획 미포함', tab: 'sim', tabLabel: '생산계획' }))),
    // 끝까지 못 간 배치(교착) — 설비를 든 채로 서로 기다려 뒤 공정이 계획에 없다. 조용히 비면 왜 비었는지 알 수 없다
    ...((S?.stuck || []).length ? [{ s: 'error', t: `계획이 끝까지 못 간 배치 — ${S.stuck.join(', ')}`, d: '설비 교착 — 뒤 공정 계획 없음', tab: 'sim', tabLabel: '생산계획' }] : []),
    // 마지막 기록이 대기 기준보다 오래전인데 계획이 남은 공정을 잇는 배치(자동 드레인 끔) — 끝난 배치면 그 막대를 눌러 '계획 제외'
    ...((S?.carry_old || []).length ? [{ s: 'warning', t: `멈춘 배치 이어 계획 — ${S.carry_old.map(x => x.batch).join(', ')}`, d: S.carry_old.map(x => `${x.batch} ${x.step} 뒤 ${x.days}일`).join(' · ') + ' — 끝난 배치면 계획 막대 → 계획 제외', tab: 'sim', tabLabel: '생산계획' }] : []),
    // 저장한 뒤 시간이 흘러 이월 재생이 실적과 어긋난 계획 — 서버가 그 막대를 빼고 내려보낸다.
    //   빼고 말 안 하면 계획이 왜 비어 보이는지 알 수 없다.
    ...(S?.stale > 0 ? [{ s: 'warning', t: '저장된 계획이 오래됨', d: `계획 막대 ${S.stale}건 실적과 어긋나 제외`, tab: 'sim', tabLabel: '생산계획' }] : []),
    ...(blackouts.length ? [{ s: 'info', t: `Event ${blackouts.length}건 설정됨`, d: simUnsaved ? '미리보기에만 반영 (미저장)' : '생산계획에 반영됨', tab: 'sim', tabLabel: '생산계획' }] : []),   // Event가 있을 때만
    // SPC 이탈(품질) — 보고 '확인'을 누르면 사라진다(key)
    ...spcRows.map(a => a.pat
      ? ({ s: 'warning', key: a.key, t: `SPC 패턴 — ${V.mk(a.cat)} · ${a.name}`, d: `${a.pat} · ${a.batch} · ${a.date}`, tab: 'pqc', tabLabel: '품질 데이터' })
      : ({ s: 'warning', key: a.key, t: `SPC 이탈 — ${V.mk(a.cat)} · ${a.name}`, d: `${a.batch} · ${a.date} · ${_fmtQ(a.v)} (${a.hi ? '상한' : '하한'} ${_fmtQ(a.hi ? a.ucl : a.lcl)}${a.man ? '' : ' · 3σ'})`, tab: 'pqc', tabLabel: '품질 데이터' })),
  ]
  // 경보 배지 심각도 = 최악 항목 기준(결품=빨강 / 주의·안전재고 미달=노랑 / 없음=회색)
  const alarmSev = alarmRows.some(a => a.s === 'error') ? 'error' : alarmRows.some(a => a.s === 'warning') ? 'warning' : null   // 하나라도 심각한 게 있으면 빨강, 주의만 있으면 노랑, 없으면 회색
  const activeN = V.statusCards(H, S).length   // 지금 가동 중인 설비 대수
  const now = new Date()   // 현재 시각(헤더 시계·날씨에 사용)
  const evActiveN = new Set(blackouts.filter(b => b.end_h > V.nowH(H)).map(b => `${b.start_h}_${b.end_h}`)).size   // 공정 데이터 › Event 하위 탭 옆 숫자
  const navItems = [
    ['prod', '생산관리', <Deep icon={LayoutDashboard} className="size-4" />],
    ['sim', '생산계획', <Deep icon={CalendarRange} className="size-4" />],
    ['wh', '창고', <Deep icon={Boxes} className="size-4" />],
    ['canister', '캐니스터', <IsoCanTwo className="size-4 flex-none" />],
    ['ship', '출하', <Deep icon={Truck} className="size-4" />],
    ['pqc', '품질 데이터', <Deep icon={LineChartIcon} className="size-4" />],
    ['stepdata', '공정 데이터', <Deep icon={LineChartIcon} className="size-4" />],
    ['data', '데이터 분석', <Deep icon={Activity} className="size-4" />],
    ['settings', '설정', <Deep icon={SettingsIcon} className="size-4" />],
  ]
  // 설정 탭이 쓰는 값 한 묶음 — 월별 계획·판매·공정 조건과 그 저장 동작.
  //   예전에는 헤더 팝업에 인라인으로 붙어 있었다. 탭으로 옮기면서 한 곳에 모아 둔다.
  const settingsProps = {
    H, draft: cfgDraft, setDraft: setCfgDraft, salesDraft, setSalesDraft,
    sellDraft, setSellDraft, soldDraft, setSoldDraft,
    yldDraft, setYldDraft,
    // '공정 조건 저장' — 기본값과 실제로 달라진 항목만 골라 저장한다(s = 설정 항목 1개, v = 입력값)
    onApply: () => { const o = {}; H.cfg_spec.forEach(s => { const b = s.dflt != null ? s.dflt : s.val; const v = cfgDraft[s.key] != null ? cfgDraft[s.key] : s.val; if (!isNaN(+v) && v !== '' && +v !== +b) o[s.key] = +v }); setBusy(true); setCfg(o).then(() => getHistory()).then(h => { setH(h); setCfgDraft({}); setCfgOver(o); setBusy(false); runGlobal(); showToast && showToast('공정 조건 저장', 'ok', '서버에 저장 — 다른 PC에서도 같은 값 표시') }).catch(() => setBusy(false)) },
    // '기본값으로' — 저장해 둔 설정을 지우고 기본값으로 되돌린다
    onReset: () => { setBusy(true); setCfg({}).then(() => getHistory()).then(h => { setH(h); setCfgDraft({}); setCfgOver({}); setBusy(false); runGlobal(); showToast && showToast('기본값으로', 'ok', '공정 조건을 기본값으로 되돌림') }).catch(() => setBusy(false)) },
    // 월별 생산계획 저장 — 숫자로 제대로 적힌 값만 추려 서버에 보내고, 데이터를 다시 받아 계획까지 실행(k = 달)
    onApplySales: () => {
      const p = {}; Object.keys(salesDraft).forEach(k => { const v = +salesDraft[k]; if (!isNaN(v) && v > 0) p[k] = Math.round(v) })
      const sl = {}; Object.keys(sellDraft).forEach(k => { const v = +sellDraft[k]; if (!isNaN(v) && v >= 0) sl[k] = Math.round(v) })
      const sa = {}; Object.keys(soldDraft).forEach(k => { const v = +soldDraft[k]; if (!isNaN(v) && v >= 0) sa[k] = Math.round(v) })
      // 목표 수율은 **연도**가 열쇠다(달이 아니다). 0~100 밖이면 서버가 거절하므로 여기서 먼저 거른다.
      const yl = {}; Object.keys(yldDraft).forEach(k => { const v = +yldDraft[k]; if (!isNaN(v) && v > 0 && v <= 100) yl[k] = v })
      const badY = Object.keys(yldDraft).filter(k => yldDraft[k] !== '' && (isNaN(+yldDraft[k]) || +yldDraft[k] <= 0 || +yldDraft[k] > 100))
      if (badY.length) { showToast('목표 수율은 0~100 사이로', 'warn', badY.map(k => `${k}년: '${yldDraft[k]}'`).join(' · ')); return }
      setBusy(true)
      setSales(p, Object.keys(sl).length ? sl : null, Object.keys(sa).length ? sa : null, Object.keys(yl).length ? yl : null)
        .then(() => getHistory())
        .then(h => { setH(h); setSalesDraft({}); setSellDraft({}); setSoldDraft({}); setBusy(false); runGlobal(); showToast && showToast('월별 계획 저장', 'ok', '생산계획·판매계획·판매실적 저장 — 오늘 이후 재계획 완료') })
        .catch(() => setBusy(false))
    },
    onClose: () => {},   // 탭 안에서는 닫을 것이 없다(팝업으로 쓸 때만 쓰이는 자리)
  }
  const PAGE_TITLE = { prod: '생산관리 대시보드', sim: '생산계획 시뮬레이션', wh: '창고', canister: 'Canister List', ship: '출하', pqc: '품질 데이터', stepdata: '공정 데이터', data: '데이터 분석', settings: '설정' }
  // ════════ [21] App 내부 — 최상위 화면 레이아웃(사이드바 셸 + 헤더 + 선택된 탭 + 모달 전부 조립) ════════
  // 여기서부터가 실제로 화면에 그려지는 부분. 왼쪽 <aside>=사이드바, 오른쪽=헤더+본문(tab에 따라 다른
  // 탭 컴포넌트 호출), 그 아래에 batch/procCard/modal 등 상태에 따라 조건부로 뜨는 모달들을 나열한다.
  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      {/* ── 좌측 사이드바 ── */}
      <aside className="flex w-60 flex-shrink-0 flex-col border-r border-slate-800 bg-slate-900 text-white">
        <div className="flex items-center gap-3 border-b border-slate-800 px-5 py-[18px]">
          <div className="brand-tile"><BrandMark /></div>
          <div><div className="font-display text-[17px] leading-tight">제조 AI 플랫폼</div><div className="text-[10.5px] text-slate-400">Smart Manufacturing Hub</div></div>
        </div>
        <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-5">
          {/* 사이드바 메뉴(k = 탭 내부 이름, label = 글자, icon = 아이콘). 지금 탭만 파랑 면 */}
          {navItems.map(([k, label, icon]) => (
            <button key={k} onClick={() => setTab(k)}
              className={cn('navb flex w-full items-center gap-3 rounded-lg px-4 py-2.5 text-[13px] font-medium',
                tab === k ? 'navb-on' : 'text-slate-400')}>
              {icon}<span>{label}</span>
              {/* 원재료 메뉴에만, 재고 경보가 있을 때 개수 배지를 붙인다 */}
              {k === 'wh' && alarms.length > 0 && <span className="ml-auto rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-400">{alarms.length}</span>}
            </button>
          ))}
        </nav>
        <div className="space-y-2 border-t border-slate-800 bg-slate-950/40 px-4 py-4 text-[11px] text-slate-400">
          <div className="flex justify-between"><span>라인 상태</span><span className="font-semibold text-emerald-400">● 가동중</span></div>
          <div className="flex justify-between"><span>가동설비</span><span className="font-mono">{activeN}대</span></div>
          {/* 실적이 예시일 때만 보인다 — MES 실적을 보는 중에는 다시 만들 것이 없다(서버도 막는다) */}
          {H.dummy_src !== false && (
          <ArmButton onConfirm={onRegen} className="mt-1 block w-full rounded border border-slate-700 py-1.5 text-center font-medium transition-colors hover:border-slate-500 hover:text-white" armLabel="한 번 더 누르면 재생성(수 초)">
            <RefreshCw className={cn('mr-1 inline size-3', busy && 'animate-spin')} />예시 데이터 재생성
          </ArmButton>)}
        </div>
      </aside>

      {/* ── 우측 본문 ── */}
      <div className="flex flex-1 flex-col overflow-hidden">
        <header className="flex h-16 flex-shrink-0 items-center justify-between gap-4 border-b border-border bg-card px-6 shadow-sm">
          <div className="flex min-w-0 items-center gap-5">
            <h2 className="font-display min-w-0 truncate whitespace-nowrap text-[21px] text-slate-900" title={PAGE_TITLE[tab]}>{PAGE_TITLE[tab]}</h2>
            <DummyChip H={H} k={tab === 'wh' && whSub !== 'stock' ? null : TAB_SRC[tab]} />
          </div>
          <div className="flex flex-nowrap items-center justify-end gap-2 text-[12px]">
            {/* 실데이터를 볼 때만 — 연습(더미)에는 수집 서비스가 없다 */}
            <LiveBadge mes={H.mes} />
            {/* OS 가 움직임을 껐을 때만 뜬다 */}
            <MotionToggle />
            {/* 연도/월 — 라이트·다크 토글 바로 왼쪽 */}
            {/* 제목이 긴 탭에서 머리줄이 좁아지면 '연도' 두 글자가 세로로 꺾인다 — 줄바꿈을 막고 줄이는 몫은 제목이 진다 */}
            <label className="hdr-ctl inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-border bg-card px-2 py-1 text-[12px]" title="전역 연도 — 모든 생산 데이터가 이 연도 기준">
              <span className="text-muted-foreground">연도</span>
              <select className="bg-transparent font-semibold text-foreground focus:outline-none" value={selYear} onChange={e => setYearAndMonth(+e.target.value)}>
                {/* 데이터가 있는 연도들(y = 연도 하나) */}
                {(H.years || [curYear]).map(y => <option key={y} value={y}>{y}년</option>)}
              </select>
            </label>
            {/* 생산관리의 '월' 고르기는 머리줄이 아니라 생산 실적 카드의 달 이름 양옆 ◀ ▶ 로 옮겼다(현장 요청) */}
            {/* 생산계획의 달은 '생산 계획 설정' 카드의 ◀ 10월 ▶ 하나로 — 머리줄 '월' 고르기는 같은 값을 바꾸는 두 번째 입구라 걷어냈다 */}
            {/* 마스킹 — 공정·설비·원재료 이름을 사외용 일반 명칭으로. 이름표를 제자리에서 바꾸는
                방식이라 껐다 켜면 화면을 다시 읽어야 한다(반쯤 바뀐 화면을 남기지 않는다). */}
            {!maskDemo && <button onClick={() => setMask(!maskOn).then(() => location.reload()).catch(() => showToast('마스킹 전환 실패', 'error'))}
              title={maskOn ? '실제 이름 보기' : '사외용 일반 명칭으로 가리기'}
              className={cn('hdr-ctl inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-[12px] font-semibold transition',
                maskOn ? 'border-primary-600 bg-primary-600 text-white' : 'border-border bg-card text-muted-foreground hover:bg-muted')}>
              {maskOn ? <><Lock className="inline size-3.5 shrink-0 align-[-0.15em]" aria-hidden="true" />마스킹</> : <><LockOpen className="inline size-3.5 shrink-0 align-[-0.15em]" aria-hidden="true" />실제 이름</>}</button>}
            {/* 라이트/다크 모드 — 2칸 세그먼트 */}
            <div className="hdr-ctl inline-flex overflow-hidden rounded-lg border border-border font-semibold" role="group" aria-label="테마 전환">
              <button onClick={() => setDark(false)} aria-pressed={!dark} title="라이트 모드" className={cn('inline-flex items-center gap-1 whitespace-nowrap px-3 py-1.5 transition', !dark ? 'bg-primary-600 text-white' : 'bg-card text-muted-foreground hover:bg-muted')}><Sun className="inline size-3.5 shrink-0 align-[-0.15em]" aria-hidden="true" />라이트</button>
              <button onClick={() => setDark(true)} aria-pressed={dark} title="다크 모드" className={cn('inline-flex items-center gap-1 whitespace-nowrap border-l border-border px-3 py-1.5 transition', dark ? 'bg-primary-600 text-white' : 'bg-card text-muted-foreground hover:bg-muted')}><Moon className="inline size-3.5 shrink-0 align-[-0.15em]" aria-hidden="true" />다크</button>
            </div>
            {/* 날짜·시각 + 날씨(온도·습도·상태) */}
            {/* 헤더 오른쪽 시계 + 날씨. wd = 오늘 요일 글자, wx = 오늘 날씨(더미) */}
            {(() => { const wd = ['일', '월', '화', '수', '목', '금', '토'][now.getDay()], wx = weatherFor(now)
              return <span className="hdr-ctl hidden items-center gap-2 whitespace-nowrap rounded-lg bg-muted px-3 py-1.5 font-semibold tabular-nums text-slate-600 sm:inline-flex" title={H.hide_demo ? '현재 일시' : '현재 일시 · 날씨(예시)'}>
                <Clock className="size-3.5 text-slate-400" /> {now.getMonth() + 1}/{now.getDate()}({wd}) {String(now.getHours()).padStart(2, '0')}:{String(now.getMinutes()).padStart(2, '0')}
                {!H.hide_demo && <><span className="text-slate-300">|</span>
                <span className="not-tabular-nums inline-flex items-center gap-1"><wx.icon className="inline size-3.5 shrink-0 align-[-0.15em]" aria-hidden="true" />{wx.cond}</span>
                <span className="text-slate-500">{wx.temp}°C</span>
                <span className="inline-flex items-center gap-0.5 text-sky-600"><Droplets className="inline size-3 shrink-0 align-[-0.1em]" aria-hidden="true" />{wx.humidity}%</span></>}
              </span> })()}
            {/* 경보 배지 — 심각도에 따라 빨강/노랑/회색. 누르면 경보 목록 팝업 */}
            <button onClick={() => setModal('alerts')} title="클릭하면 예외·경보 목록 열기" className={cn('hdr-ctl inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 font-semibold transition hover:brightness-95 hover:ring-2 hover:ring-current/20', alarmSev === 'error' ? 'bg-[var(--color-error-bg)] text-[var(--color-error)]' : alarmSev === 'warning' ? 'bg-[var(--color-warning-bg)] text-[var(--color-warning)]' : 'bg-muted text-muted-foreground')}><AlertTriangle className="size-3.5" /> {alarmSev === 'warning' ? '주의' : '경보'} {alarmRows.length}</button>
            {/* Event 는 머리줄 단추가 아니라 왼쪽 메뉴(설정 위)로 옮겼다 — 걸려 있는 개수는 메뉴 옆 노란 숫자 */}
            {!H.hide_demo && <Button size="sm" variant="ghost" className="whitespace-nowrap" onClick={demoToast} title="알림(toast) 기능 시연 — 클릭할 때마다 공정완료·분석값 업데이트 등 대표 알림 표시"><Bell className="inline size-3.5 shrink-0 align-[-0.15em]" aria-hidden="true" />알림 시연</Button>}
            <Button size="sm" variant="default" className="whitespace-nowrap" onClick={() => setModal('work')}><FileText className="size-4" />작업지시서</Button>
            {/* 설정은 팝업이 아니라 탭이다 — 고치는 입구가 둘이면 어느 쪽이 진짜인지 헷갈린다 */}
            <Button size="sm" variant="default" className="whitespace-nowrap" onClick={() => setTab('settings')}><SettingsIcon className="size-4" />설정</Button>
          </div>
        </header>
        {/* 움직임이 멈춰 있으면 **왜 멈췄는지 화면이 먼저 말한다.** 머리줄 스위치만 두면 단추가
            열 개 넘게 늘어선 줄에 섞여 아무도 못 찾는다 — 실제로 "애니메이션이 안 움직인다"는
            말이 여러 번 나왔다. 한 번 고르면 다시 안 뜬다. */}
        <MotionNotice />
        {/* 오른쪽 여백은 40px — 화면 오른쪽 끝 '교대조' 탭(28px)이 카드 오른쪽 테두리·그림자를 가렸다(검수). 클래스(px-6)는 그대로 둔다 —
            화면 검사 스크립트가 '.px-6.overflow-y-auto' 로 본문을 찾는다 */}
        <main style={{ paddingRight: 40 }} className={cn('flex-1 overflow-y-auto px-6 py-3',
          // 이 탭의 숫자가 아직 예시면 숫자를 기울여 둔다 — 위의 표와 짝이다
          !H.hide_demo && H.real_src && H.real_src.schedule && TAB_SRC[tab] && !H.real_src[TAB_SRC[tab]] && 'dummy-zone')}>
          {/* 지금 고른 탭 하나만 그린다(나머지는 아예 화면에 없다) */}
          {tab === 'prod' && ProdTab()}
          {tab === 'sim' && SimTab()}
          {tab === 'wh' && WhTab()}   {/* ProdTab·SimTab처럼 함수 호출로 — <WhTab />로 그리면 App이 다시 그릴 때마다(1분 시계 포함) 새 컴포넌트로 취급돼 BOM 팝업 등 내부 상태가 날아간다 */}
          {tab === 'canister' && <CanisterTab hide={(H.hidden || []).includes('canister')} />}
          {tab === 'ship' && <ShipTabM H={H} openBatch={id => setBatch({ id, t: null })} showToast={showToast} onChanged={refreshAfterUpload} />}
          {tab === 'data' && <DataTab H={H} S={S} openBatch={id => setBatch({ id, t: null })} showToast={showToast} />}
          {tab === 'stepdata' && <StepDataTab H={H} S={S} year={selYear} openGraph={c => setProcCard([c])} openReport={id => setBatch({ id, t: null })}
            showToast={showToast} blackouts={blackouts} eventLog={eventLog} onClear={clearEventLog} onDelete={deleteEventLog} onEditReason={editEventReason} evActiveN={evActiveN} onChanged={reloadAfterEdit} reportReq={reportReq} />}
          {tab === 'settings' && <SettingsTab H={H}
            settingsProps={{ ...settingsProps, year: selYear }}
            cleanProps={{ H, openBatch: id => setBatch({ id, t: null }), showToast, onChanged: reloadAfterEdit }} />}
          {tab === 'pqc' && <QualityTabM showToast={showToast} hide={(H.hidden || []).includes('quality')} onChanged={refreshAfterUpload} year={selYear} />}
        </main>
      </div>

      {/* 아래는 전부 팝업(모달) — 해당 상태에 값이 들어갔을 때만 화면에 나타난다 */}
      {whMat && <MaterialModal H={H} mat={(H.wh.materials.find(m => m.id === whMat))} onUpdate={applyWh} onClose={() => setWhMat(null)} />}{/* 원재료 상세 */}
      {batch && <BatchModal H={H} S={tab === 'sim' && simPreview ? simPreview : S} id={batch.id} t={batch.t} onClose={() => setBatch(null)} showToast={showToast} onChanged={reloadAfterEdit} />}{/* 배치 리포트 — 생산계획 탭에서는 막대와 같은 미리보기 기준 */}
      {procCard && <ProcGraphModal H={H} S={S} cards={procCard} onClose={() => setProcCard(null)} onReport={id => { setProcCard(null); setTab('stepdata'); setReportReq({ id }) }} />}{/* 설비 온도·유량 그래프 */}
      {planEd && <PlanBarEditor H={H} ed={planEd} manual={manual} mode={mode} onClose={() => setPlanEd(null)}
        onManual={rows => planEditManual(rows, planEd.tab === 'prod')} onDrain={(keys, why) => planEditDrain(keys, why, planEd.tab === 'prod')}
        onReport={id => { setPlanEd(null); setBatch({ id, t: null }) }} />}{/* 계획 막대 편집 */}
      {modal === 'work' && <WorkOrder H={H} S={S} onClose={() => setModal(null)} />}
      {/* 경보 목록 — '보기' 버튼을 누르면 팝업을 닫고 그 탭으로 이동(t = 이동할 탭 이름) */}
      {modal === 'alerts' && <AlertsModal rows={alarmRows} onGo={t => { setModal(null); setTab(t) }} onClose={() => setModal(null)}
        onAck={keys => ackAlarms(keys).then(j => { setAckKeys(j.keys || []); showToast(`경보 ${keys.length}건 확인`, 'ok') }).catch(() => showToast('저장 실패', 'error'))} />}
      {modal === 'events' && <EventLogModal log={eventLog} H={H} onClear={clearEventLog} onDelete={deleteEventLog} onEditReason={editEventReason} onClose={() => setModal(null)} />}
      {modal === 'wp' && <WorkPermitModal permits={H.work_permits || []} onClose={() => setModal(null)} />}

      {snapOpen && <SnapshotModal H={H} onClose={() => setSnapOpen(false)} />}
      <ShiftSidebar H={H} />
      {/* 알림(toast) — 알림이 있을 때만 우하단에 뜬다. 클릭하면 바로 닫힘(자동 사라짐 타이머도 취소) */}
      {toast && (
        <div onClick={() => { if (toastT.current) clearTimeout(toastT.current); setToast(null) }} title="클릭하면 닫힘" className="fixed bottom-5 right-5 z-[80] flex max-w-[340px] cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xl animate-[slidein_.25s_ease-out]">
          <span className={cn('mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-[var(--ink-on-tint)]', toast.kind === 'error' ? 'bg-[var(--coral)]' : toast.kind === 'warn' ? 'bg-[var(--lemon)]' : 'bg-[var(--grass)]')}>{toast.kind === 'error' || toast.kind === 'warn' ? '!' : '✓'}</span>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-bold text-slate-800">{toast.msg}</div>
            {/* 부가 설명이 있을 때만 둘째 줄 */}
            {toast.sub && <div className="mt-0.5 text-[11.5px] text-slate-500">{toast.sub}</div>}
          </div>
          <button className="-mr-1 -mt-0.5 shrink-0 rounded p-0.5 text-slate-300 hover:text-slate-500" aria-label="닫기">✕</button>
        </div>
      )}
    </div>
  )
}

/* 공정 그래프 위의 마우스 — **그 시점의 온도·유량과 시각**을 짚어 준다.
 * 그림만으로는 봉우리가 몇 도였는지 눈금으로 어림해야 하고, 가로축에는 눈금 자체가 없어
 *   '언제'는 아예 읽을 수 없었다. 세로 선 하나와 두 점으로 그 자리를 찍고, 옆에 값을 적는다.
 * viz는 viewBox 좌표(늘어나기 전 좌표)로 점을 주므로, 여기서 실제 배율(k)을 재어 px로 바꾼다.
 * props: pg = viz.processGraph 결과, H = 서버 데이터(시각 환산용), t0·t1 = 이 스텝의 시작·끝(시간 좌표) */
// 범례의 흐린 칸 — 그 계기 선이 왜 없는지(짧게 · 마우스 상자에 길게)
const PG_MISS = { nodb: ['DB 없음', '사내 DB 에서 이 태그를 못 찾음 — 설정 › 기타 › 설비 태그 이름의 "사내 DB" 칸'],
  slow: ['못 읽음', '표가 늦게 답해 이번 수집에서 못 읽음 — 다음 수집(10분) 때 다시 읽는다'],
  empty: ['값 없음', '이 시간 동안 이 계기 값이 없음'] }
function ProcGraphView({ pg, H, t0, t1, gauges, toggle, limits, onLimits, missing, guessed }) {
  const box = useRef(null)
  const [hit, setHit] = useState(null)   // {p, left, top, k} — 없으면 아무것도 안 얹는다
  const pts = pg.pts || []
  const onMove = e => {
    const svg = box.current && box.current.querySelector('svg')
    if (!svg || !pts.length) return setHit(null)
    const r = svg.getBoundingClientRect(), br = box.current.getBoundingClientRect()
    const k = r.width / pg.geo.w                       // viewBox 한 칸이 화면에서 몇 px인지
    if (!(k > 0)) return setHit(null)
    const vx = (e.clientX - r.left) / k                // 화면 x → viewBox x
    if (vx < pg.geo.padL - 2 || vx > pg.geo.w - pg.geo.padR + 2) return setHit(null)   // 그림 바깥(자 눈금 자리)은 짚지 않는다
    // 구간 경계 가까이(그림 6칸 안)면 그 경계의 근거를 — 왜 여기서 끝나고 시작했나(현장: "경계에 마우스를 대면 근거 — 검토해 볼 수 있게")
    const nb = (pg.bounds || []).reduce((m, b) => (!m || Math.abs(b.x - vx) < Math.abs(m.x - vx)) ? b : m, null)
    if (nb && Math.abs(nb.x - vx) <= 6) return setHit({ b: nb, left: r.left - br.left + nb.x * k, top: r.top - br.top, k })
    let best = pts[0]
    for (const p of pts) if (Math.abs(p.x - vx) < Math.abs(best.x - vx)) best = p
    setHit({ p: best, left: r.left - br.left + best.x * k, top: r.top - br.top, k })
  }
  const tAt = f => (t0 != null && t1 != null && t1 > t0) ? t0 + (t1 - t0) * f : null
  const B = hit && hit.b
  const fmtV = v => v == null ? '—' : (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1))
  // 마우스로 짚은 자리의 값은 **그래프 밖 위쪽 한 줄**에 적는다 — 그래프 위에 띄운 상자가 곡선을 가렸다(현장 2026-10-23). 한 줄을 넘는 글은 줄임표,
  //   전체는 마우스 상자(title). 짚지 않을 때도 자리를 둔다(그래프가 위아래로 흔들리지 않게)
  const line = B ? [
      B.kind === 'start' ? '배치 시작 · ' + B.next : B.kind === 'end' ? B.prev + ' 끝' + (B.next ? ' → ' + B.next : '') : B.prev + ' → ' + B.next,
      tAt(B.t) != null ? V.fmtDT(H, tAt(B.t)) : '', B.durH != null ? `${B.prev} ${B.durH}h` : '',
      (B.kind === 'start' ? '시작 신호 ' : '전환 조건 ') + (B.cond || '없음'),
      (B.kind === 'start' ? '시작 ' : '끝 ') + (B.by || (B.src === 'design' ? '설계 비율로 나눈 자리' : 'MES 판정 DB')),
      ...(B.ev || []).map(g => `${g.tag} ${fmtV(g.v0)}→${fmtV(g.v1)}${g.unit ? ' ' + g.unit : ''}`)].filter(Boolean)
    : null
  return (
    <div className="pgwrap">
      <div className="pgmain" onMouseLeave={() => setHit(null)}>{/* 짚은 점은 이 묶음(값 한 줄 + 그림)을 벗어날 때 지운다 — 그림에서만 지우면 줄임표가 붙은 줄의 전체 글·관리범위(마우스 상자)를 읽으려 줄 위로 올리는 순간 줄이 비었다 · 값 한 줄 + 그림을 세로로 — pgwrap 은 그림과 범례를 가로로 놓는 줄이라, 거기 바로 두면 글이 찰 때 그림이 옆으로 밀렸다 */}
      <div className={'pg-line' + (B ? ' b' : '')} title={B ? line.join(' · ') : hit && hit.p ? [hit.p.ph, tAt(hit.p.t) != null ? V.fmtDT(H, tAt(hit.p.t)) : '', ...(hit.p.vals || []).map(g => `${g.tag || g.name} ${g.v == null ? '—' : g.v} ${g.unit || ''}${g.out ? ' 이탈' : ''}`)].join(' · ') : ''}>
        {B ? line.map((x, i) => <span key={i} className={i === 0 ? 'h' : ''}>{x}</span>)
          : hit && hit.p ? <>
            <span className="t">{tAt(hit.p.t) != null ? V.fmtDT(H, tAt(hit.p.t)) : `${Math.round(hit.p.t * 100)}%`}</span>
            <span className="h">{hit.p.ph}</span>
            {(hit.p.vals || []).map(g => <span key={g.key} className={'v' + (g.out ? ' out' : '')} title={g.lo != null ? `관리범위 ${g.lo}~${g.hi}${g.out ? ' · 이탈' : ''}` : undefined}>
              <i style={{ background: g.col }} />{g.tag || g.name} <b>{g.v == null ? '—' : g.v}</b>{g.unit ? ' ' + g.unit : ''}</span>)}
          </> : null}
      </div>
      <div ref={box} className="pgplot" onMouseMove={onMove}>
        <Html html={pg.svg} />
        {B && <div className="pg-cross bound" style={{ left: hit.left, top: hit.top + pg.geo.padT * hit.k, height: (pg.geo.h - pg.geo.padT - pg.geo.padB) * hit.k }} />}
        {hit && hit.p && <>
          <div className="pg-cross" style={{ left: hit.left, top: hit.top + pg.geo.padT * hit.k, height: (pg.geo.h - pg.geo.padT - pg.geo.padB) * hit.k }} />
          {(hit.p.vals || []).filter(g => g.y != null).map(g => <div key={g.key} className="pg-dot" style={{ left: hit.left, top: hit.top + g.y * hit.k, background: g.col }} />)}
        </>}
      </div>
      </div>
      {gauges && gauges.length > 0 && <div className="pglegend">
        {gauges.map(g => (
          <button key={g.key} type="button" className={'pglg' + (g.on ? ' on' : '')} onClick={() => toggle(g.key)} title={g.name + (g.tag ? ' · ' + g.tag : '')}>
            <i style={{ background: g.col, opacity: g.on ? 1 : 0.3 }} /><span>{g.tag || g.name}</span>{g.unit ? <em>[{g.unit}]</em> : null}</button>))}
        {onLimits && pg.hasLim && <button type="button" className={'pglg lim' + (limits ? ' on' : '')} onClick={onLimits} title="구간별 관리범위(설정 > 기타 > 관리범위)">
          <i /><span>관리범위</span></button>}
        {(missing || []).map(m => { const w = PG_MISS[m.why] || [m.why, m.why]
          return <span key={'x' + m.tag} className="pglg miss" title={(m.name || m.tag) + ' · ' + w[1]}><i /><span>{m.tag}</span>{m.unit ? <em>[{m.unit}]</em> : null}<b>{w[0]}</b></span> })}
        {guessed && <span className="pglg miss" title="이 기록은 호기(A·B)를 몰라 호기별 계기(온도·LT·압력·유량)를 안 읽음"><i /><span>호기 모름</span><b>안 읽음</b></span>}
      </div>}
    </div>
  )
}

// ════════ [22] 공정 그래프 모달 — 가동 설비 카드를 클릭하면 뜨는 온도·유량 그래프 팝업 ════════
// 현재현황 카드 클릭 → 세부공정(온도/유량 + UCL/LCL) 그래프 + 점수
/* cards(하나 또는 여러 배치의 공정 이력)를 받아 그 설비 스텝의 온도·유량 추이를 SVG로 그린다
 * (viz.processGraph). 여러 배치가 그 설비를 거쳤으면 ◀뒤로/다음▶으로 과거 배치도 넘겨볼 수 있다. */
// props: H = 서버 데이터 전체, cards = 볼 공정 이력(하나 또는 여러 개), onClose = 닫기
/* 세부 공정 그래프 한 장의 재료 — 교대조 띠·실측 곡선 받기·계기 켜고 끄기·그래프 계산.
 *   팝업(ProcGraphModal)과 배치 리포트 탭의 모아 보기 카드(ProcGraphCard)가 같은 훅을 쓴다 —
 *   따로 두면 곡선을 고르는 규칙이 두 벌이 되어 한쪽만 고쳐진다. */
// 세부 공정 그래프 범례에서 고른 것 — 공정마다(그리고 '관리범위' 한 값) 브라우저에 둔다. 못 읽거나 못 써도(사생활 모드) 그림은 기본값으로 그대로 돈다
const PG_ON_DOC = 'fp_pg_on'
function pgOnLoad(k) {
  try { const v = JSON.parse(localStorage.getItem(PG_ON_DOC) || '{}'); return (v && Object.prototype.hasOwnProperty.call(v, k)) ? v[k] : null } catch { return null }
}
const PG_ON_SUBS = new Set()   // 지금 떠 있는 그래프들 — 범례에서 고르면 같은 공정의 그래프가 한꺼번에 따라 그린다
function pgOnSave(k, val) {
  try { const v = JSON.parse(localStorage.getItem(PG_ON_DOC) || '{}') || {}; v[k] = val; localStorage.setItem(PG_ON_DOC, JSON.stringify(v)) } catch { /* 기억 못 해도 그림은 그대로 */ }
  PG_ON_SUBS.forEach(f => { try { f(k, val) } catch { /* 한 그래프가 못 받아도 나머지는 그린다 */ } })
}
function useProcGraph(c, H, size) {
  // 시간대별 교대조(주간/야간) 스트립 — 그 스텝 구간을 12h 단위로
  const mkShift = (s0, e0) => {
    if (s0 == null || e0 == null || e0 <= s0) return []   // 시작·끝 시각이 없으면 스트립을 못 그린다
    const dur = e0 - s0, segs = []   // dur = 이 스텝의 총 소요 시간
    let hh = s0, guard = 0   // hh = 지금 계산 중인 시각, guard = 혹시 모를 무한반복 방지 카운터
    const [D0, D1] = V.shiftBounds(H)   // 주간이 시작·끝나는 시각(근무표에서 읽는다)
    while (hh < e0 && guard++ < 40) {   // 스텝 끝에 닿을 때까지 주간·야간 구간을 하나씩 잘라 나간다(최대 40번)
      const dayIdx = Math.floor(hh / 24), hod = ((hh % 24) + 24) % 24, isDay = hod >= D0 && hod < D1   // dayIdx = 며칠째, hod = 그날 몇 시
      const segEnd = Math.min(e0, isDay ? dayIdx * 24 + D1 : (hod < D0 ? dayIdx * 24 + D0 : (dayIdx + 1) * 24 + D0))   // 이 구간이 끝나는 시각(주간이면 주간 끝, 야간이면 다음 주간 시작). 스텝 끝을 넘지 않게
      // 야간은 자정을 넘어가지만 근무표에서는 **시작한 날**의 조가 이어 맡는다 — 0시~주간시작은 전날 조
      const pat = V.shiftPat(H, V.startMs(H) + (hod < D0 ? dayIdx - 1 : dayIdx) * 86400000)   // 그날의 [주간조, 야간조]
      segs.push({ x0: (hh - s0) / dur, x1: (segEnd - s0) / dur, isDay, label: (isDay ? '주 ' : '야 ') + pat[isDay ? 0 : 1] })   // 그래프 가로 0~1 위치로 환산해 저장
      hh = segEnd   // 다음 구간으로
    }
    return segs
  }
  // 설비 태그 이력에서 온 **실측 곡선**. 팝업을 열 때만 받아 온다(초기 로딩에 안 실려 있다).
  //   undefined = 아직 물어보는 중 · null = 그 배치·설비의 태그 이력이 없음.
  //   **어느 곡선인지 고르는 규칙은 서버에만 있다** — 여기에도 적으면 한쪽만 고쳤을 때
  //   엉뚱한 회차의 곡선이 붙는다. 화면은 '무엇을 보고 있는지'만 알려 준다.
  const [series, setSeries] = useState(undefined)
  // 계기 정의(이름·태그·단위·어느 축) — 한 공정에 계기가 열 개가 넘어 무엇을 켤지 고르게 해야 한다
  const [meta, setMeta] = useState(null)
  // 구간 칸(가로 너비)도 같이 받는다 — 실제로 그 구간에 머문 시간으로 나눠야 곡선이 제자리에 선다
  const [phases, setPhases] = useState(null)
  // 켠 계기. null = 아직 사람이 안 골랐다(정의의 기본값을 쓴다). **공정마다 기억한다**(브라우저 저장 `fp_pg_on` — 공정 열쇠는 설비에서 호기를 뗀 것:
  //   R1·R2·FILTER·…) — 현장: "범례에서 한 번 눌러 놓으면 다른 배치로 넘어가도 계속 켜져 있게". 공정이 바뀌면 계기 자체가 달라지므로 공정마다 따로 둔다
  //   (A·B 호기는 계기 열쇠가 같아 한 공정으로 본다).
  const pgKey = c.lane ? String(c.lane).replace(/_[AB]$/, '') : String(c.step || c.status || '')
  const [on, setOn] = useState(() => pgOnLoad(pgKey))
  // 그림의 양 끝 시각(/api/trend 의 t0w·t1)과 앞서 읽은 몫(lead). 왼쪽 끝은 구간 시작보다 앞서 읽은 만큼 앞이고, 진행 중이면 오른쪽 끝은
  //   카드의 예정 끝이 아니라 **지금**이다 — 교대 띠와 마우스로 짚은 시각이 그 축을 써야 어긋나지 않는다(서버가 안 주면 카드의 시작·끝).
  const [win, setWin] = useState(null)
  const L = (win && win.lead > 0 && win.lead < 0.9) ? win.lead : 0
  const t1x = (win && win.t1 != null && c.start != null && win.t1 > c.start) ? win.t1 : c.end
  const t0x = (win && win.t0w != null && t1x != null && win.t0w < t1x) ? win.t0w
    : (c.start != null && t1x != null && t1x > c.start && L) ? c.start - (L / (1 - L)) * (t1x - c.start) : c.start
  const shift = mkShift(t0x, t1x)
  // 실측 곡선 없이 예시로 그리는 **진행 중** 배치 — 지금 뒤는 아직 오지 않은 구간이라 그림이 흐리게 가리고 판정하지 않는다
  //   (현장: "아직 Heat-Up 중인데 그래프엔 초류·본류까지 다 나온다")
  const _nh = V.nowH(H)
  const nowFrac = (series === null && t0x != null && t1x > t0x && _nh > t0x && _nh < t1x) ? (_nh - t0x) / (t1x - t0x) : null
  useEffect(() => {
    let live = true
    setSeries(undefined); setPhases(null); setMeta(null); setOn(pgOnLoad(pgKey)); setWin(null)
    if (c.start == null) { setSeries(null); return }
    // 설비를 모르고 연 그래프(배치 리포트의 공정 막대)는 공정 이름을 함께 보낸다 — 서버가 그 공정의 설비 한 회차 구간만 준다
    //   (전에는 그 배치의 다른 설비 구간까지 받아, 1차정제가 Heat-Up 중인데 Pre정제의 초류·본류 칸이 함께 그려졌다)
    getTrend(c.bid || c.lab, c.lane || '', c.stream || '', c.start, c.lane ? '' : (c.step || c.status || ''))
      .then(r => { if (live) { setSeries((r && r.series) || null); setMeta((r && r.meta) || null); setPhases((r && r.phases) || null)
        setWin(r ? { lead: +r.lead || 0, t0w: r.t0w, t1: r.t1, open: !!r.open, post: r.post || null, miss: r.miss || [], guessed: !!r.guessed } : null) } })
      .catch(() => { if (live) setSeries(null) })
    return () => { live = false }
  }, [c.bid, c.lab, c.lane, c.stream, c.start, c.step, c.status, pgKey])
  // 범례의 '관리범위' — 켠 계기의 구간별 관리범위를 그린다(처음엔 꺼짐 — 선만). 이것도 기억한다(공정과 무관한 한 값)
  const [limits, setLimitsRaw] = useState(() => pgOnLoad('__limits') === true)
  // 다른 그래프(공정 분석 범례·다른 카드)에서 고른 것을 따라간다 — 같은 공정이면 켠 계기, '관리범위'는 모두
  useEffect(() => { const f = (k, val) => { if (k === pgKey) setOn(val); else if (k === '__limits') setLimitsRaw(val === true) }
    PG_ON_SUBS.add(f); return () => { PG_ON_SUBS.delete(f) } }, [pgKey])
  const setLimits = f => setLimitsRaw(v => { const nv = typeof f === 'function' ? f(v) : f; pgOnSave('__limits', !!nv); return nv })
  const pg = V.processGraph(c.num, c.status, { w: (size && size.w) || 940, h: (size && size.h) || 332, minW: size && size.minW, shift, series, meta, phases, on, lead: L, post: win && win.post, nowFrac,
    t0: t0x, t1: t1x, H, limits, noEx: !!(H && H.hide_demo) })   // viz.js가 온도·유량 그래프(SVG)와 점수를 계산해 준다
  const gauges = pg.series || []
  // 단추를 누르면 그때 켜져 있던 것을 그대로 옮겨 담고 하나만 뒤집는다 — 기본값에서 출발해야
  //   처음 누른 한 번에 나머지가 다 꺼지지 않는다.
  const toggle = k => setOn(v => {
    const cur = new Set(v || gauges.filter(g => g.on).map(g => g.key))
    if (cur.has(k)) cur.delete(k); else cur.add(k)
    pgOnSave(pgKey, [...cur])
    return [...cur]
  })
  // 빠진 계기(사내 DB 에 없음 · 표가 늦어 못 읽음 · 이 기간 값 없음)와 호기를 몰라 안 읽은 것 — 범례가 흐리게 보인다
  const missing = (win && win.miss) || [], guessed = !!(win && win.guessed)
  return { pg, series, gauges, toggle, shift, t0x, t1x, limits, setLimits, missing, guessed, pgKey }
}

/* 막대 하나 → 세부 공정 그래프 카드. 생산관리 간트·공정 현황·배치 리포트·그래프 팝업의 앞뒤 배치가 **같은 카드**를 만든다 —
 *   설비·호기·시각이 같으면 같은 그래프다(배치 리포트에서 연 그래프와 간트에서 연 그래프가 다르게 나오던 것). */
function cardFromBlock(H, b) {
  const nh = V.nowH(H), id = '' + b.batch, st = V.STEPNM[b.lane] || b.lane
  return { num: parseInt(id.split('#').pop()) || 7, status: st, lab: id, bid: id, step: st, tank: V.TANK[b.lane] || '', lane: b.lane,
    stream: b.stream || '', start: b.start, end: b.end, color: V.isRec(b) ? V.C.prodB : V.C.accent, cur: b.start <= nh && nh < b.end }
}

/* 계획 막대 편집 — 간트에서 **계획(옅은) 막대**를 누르면 뜬다. 할 일은 둘뿐이다(현장: "막대를 눌렀을 때 배치 번호 바꾸는 거랑
 *   뺄지 말지만 — 빼기는 설명 없이 '계획 제외', 누르면 지워지게"). 시각은 팝업이 아니라 막대를 끌어서 정한다.
 *   배치 번호 — 진행 중 배치·제품B(T-H055 재처리)는 **이 공정부터** 그 번호(수동 행 'rename' — 블렌딩·재처리로 번호가 바뀌는 자리,
 *              여기부터 독립된 배치), 새 배치(자동 계획)는 그 번호로 지금 착수 시각에 고정(수동 행 'batch').
 *   계획 제외 — 진행 중 배치·제품B는 **이 공정부터 뒤 계획을 지운다**(드레인 열쇠 `배치|앞 공정|`, 사유 '계획 제외'),
 *              새 배치는 그 배치를 뺀다(수동 행 'skip' — 그 달 계획 목표를 한 배치만큼 낮추고, 그 번호는 건너뛰어 매긴다).
 *   고친 것은 이 팝업의 '걸린 편집'과 생산계획 탭의 '직접 정한 계획' 칩에서 되돌린다. */
const ED_ORD = ['R1', 'R2', 'FILTER', 'DRYER', 'PRE', 'D1', 'D2', 'D3', 'FILL']
const edKind = ln => (ln.endsWith('_A') || ln.endsWith('_B')) ? ln.slice(0, -2) : ln
const ED_ORDER = ['R1', 'R2', 'FILTER', 'DRYER', 'PRE', 'D1', 'D2', 'D3', 'FILL']   // 공정 순서(서버 _DRAIN_ORDER 와 같다)
function PlanBarEditor({ H, ed, manual, mode, onClose, onManual, onDrain, onReport }) {
  const nh = V.nowH(H)
  const sn = k => V.STEPNM[k] || V.STEPNM[k + '_A'] || k
  const ORD = ed.isB ? ['PRE', 'D1', 'D2', 'D3', 'FILL'] : ED_ORD   // 제품B 는 Pre정제부터
  const kind = edKind(ed.lane), ki = ORD.indexOf(kind), prevKind = ki > 0 ? ORD[ki - 1] : null
  const rows = manual || []
  const renamedFrom = rows.find(m => m.kind === 'rename' && m.name === ed.id)   // 이 막대가 이름을 바꾼 뒤의 것이면 원배치로 고친다
  const src = renamedFrom ? renamedFrom.from : ed.id
  const mine = rows.filter(m => ((m.kind === 'delay' || (m.kind || 'batch') === 'batch' || m.kind === 'skip') && m.name === ed.id) || (m.kind === 'rename' && (m.from === src || m.name === ed.id)))
  const ends = (H.drains || []).map(String).filter(k => k.split('|')[0] === src)
  const [newName, setNewName] = useState(ed.id)
  const [err, setErr] = useState('')
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  const without = x => rows.filter(m => !same(m, x))
  const step = ed.carry || ed.isB                                  // 진행 중 배치·제품B — 이 공정부터
  const doRename = () => { const nm = newName.trim().toUpperCase()
    if (!nm || nm === ed.id || nm === src || /\+$/.test(nm)) { setErr('사용할 수 없는 번호'); return }
    if (step) { onManual([...rows.filter(m => !(m.kind === 'rename' && m.from === src)), { kind: 'rename', name: nm, from: src, step: kind, t: Math.round(ed.start * 10) / 10 }]); return }
    if (ed.t0 <= nh + 1) { setErr('곧 시작하는 배치 — 번호 변경 불가'); return }
    onManual([...rows.filter(m => m.name !== ed.id && m.name !== nm), { t: Math.round(ed.t0 * 10) / 10, name: nm, kind: 'batch', step: 'R1' }]) }
  // 계획 제외 — 못 하는 자리(제품B 첫 공정·충진이 연말 밖·Full Capacity)는 단추를 끄고 까닭은 마우스 상자로만
  const noDrop = step ? (!prevKind ? '첫 공정은 제외할 수 없습니다' : '') : ed.fillEnd == null ? '연말 안에 충진이 없는 배치입니다' : mode === 'fullcap' ? 'Full Capacity 모드는 목표를 안 봐서 뺄 수 없습니다' : ''
  const doDrop = () => { if (noDrop) return
    if (step) { const key = `${src}|${prevKind}|`; onDrain([...(H.drains || []).map(String).filter(k => k.split('|')[0] !== src), key], { [key]: '계획 제외' }); return }
    onManual([...rows.filter(m => m.name !== ed.id || (m.kind || 'batch') !== 'batch'), { kind: 'skip', name: ed.id, t: Math.round(ed.fillEnd * 10) / 10 }]) }
  return (
    <div className="mask" onClick={e => { if (e.target.className === 'mask') onClose() }}>
      <div className="modal pbed" style={{ maxWidth: 440 }}>
        <div className="mhead"><div className="flex min-w-0 items-center gap-2"><span className="t">{ed.id}</span><span className="tag" style={{ background: 'var(--ash)', color: 'var(--ink)' }}>{sn(ed.lane)}{ed.stream ? ' ' + ed.stream : ''}</span></div>
          <button className="x" onClick={onClose} aria-label="닫기">×</button></div>
        <div className="mbody">
          <div className="text-[12.5px] tabular-nums text-slate-500">{V.fmtDT(H, ed.start)} → {V.fmtDT(H, ed.end)}{renamedFrom ? ` · 원배치 ${renamedFrom.from}` : ''}</div>
          {ed.merge ? <div className="pbed-row">예전 '배치 합치기' 배치</div> : <>
            <div className="pbed-row"><span className="pbed-k">배치 번호</span>
              <input className="inp" value={newName} onChange={e => { setNewName(e.target.value); setErr('') }} onKeyDown={e => { if (e.key === 'Enter') doRename() }} style={{ width: 150 }} aria-label="배치 번호" />
              <button className="btn sm primary" onClick={doRename}>바꾸기</button></div>
            <div className="pbed-row"><button className="btn sm danger" disabled={!!noDrop} title={noDrop || undefined} onClick={doDrop}>계획 제외</button></div>
          </>}
          {err && <div className="hint" style={{ color: 'var(--bad)', marginTop: 8 }}>{err}</div>}
          {(mine.length > 0 || ends.length > 0) && <div className="pbed-log">
            <div className="pbed-k">걸린 편집</div>
            {mine.map((m, i) => <div key={i} className="pbed-li">
              <span>{m.kind === 'delay' ? `${sn(m.step)} ${V.fmtDT(H, m.t)} 시작` : m.kind === 'rename' ? `${sn(m.step)}부터 ${m.name}` : m.kind === 'skip' ? '계획 제외' : `${m.name} 시작 ${V.fmtDT(H, m.t)} 고정`}</span>
              <button className="btn sm" onClick={() => onManual(without(m))}>되돌리기</button></div>)}
            {ends.map(k => <div key={k} className="pbed-li">
              <span>{sn(k.split('|')[1])} 뒤 {(H.drain_why || {})[k] || '계획 제외'}</span>
              <button className="btn sm" onClick={() => onDrain((H.drains || []).map(String).filter(x => x !== k), null)}>되돌리기</button></div>)}
          </div>}
          <div className="flex items-center justify-between" style={{ marginTop: 14 }}>
            <button className="btn sm" onClick={() => onReport(ed.id)}>배치 리포트</button>
            <button className="btn sm" onClick={onClose}>닫기</button></div>
        </div>
      </div>
    </div>
  )
}

function ProcGraphModal({ H, S, cards, onClose, onReport }) {
  const list = Array.isArray(cards) ? cards : [cards]   // 하나만 넘어와도 목록처럼 다루려고 배열로 통일
  const [pick, setPick] = useState(null)   // 같은 설비의 다른 배치로 옮겨 본 카드(‹ ›·목록) — 없으면 받은 카드
  useEffect(() => { setPick(null) }, [cards])
  const c0 = list[0]
  const c = pick || c0   // c = 지금 보고 있는 공정 이력 1건
  const nh = V.nowH(H)
  // **같은 설비를 거친(거칠) 배치 전부** — 실적 + 저장 계획, 시작 순. 이 안에서 앞·뒤 배치의 같은 공정 그래프로 옮겨 본다
  const c0lane = c0 && c0.lane
  const laneList = useMemo(() => { const ln = c0lane; if (!ln) return []
    const seen = new Set()
    return [...(H.hist_actual || []), ...((S && S.fwd) || [])].filter(b => b.lane === ln && b.kind !== 'maint' && !/^nan/i.test('' + b.batch))
      .sort((a, b) => a.start - b.start)
      .filter(b => { const k = b.batch + '|' + Math.round(b.start); if (seen.has(k)) return false; seen.add(k); return true }) }, [H, S, c0lane])
  const li = laneList.findIndex(b => ('' + b.batch) === (c.bid || c.lab) && Math.abs(b.start - c.start) < 1.01)
  const go = k => { const b = laneList[k]; if (b) setPick(cardFromBlock(H, b)) }
  const { pg, series, gauges, toggle, t0x, t1x, limits, setLimits, missing, guessed } = useProcGraph(c, H, { w: 940, h: 332 })
  const sc = pg.score
  const scoreCol = sc == null ? 'var(--mute)' : sc >= 95 ? 'var(--good)' : sc >= 85 ? 'var(--warn)' : 'var(--bad)'
  const scoreBg = sc == null ? 'var(--card-2)' : sc >= 95 ? 'var(--good-bg)' : sc >= 85 ? 'var(--warn-bg)' : 'var(--bad-bg)'
  const lnOf = b => (/_([AB])$/.exec(b.lane || '') || [])[1] || b.stream || ''
  // 배치 이름 + 호기(26#38 + A → 26#38A, 옛 그래프와 같은 표기). **이름에 이미 호기가 붙어 오면(사내 26#39A) 또 붙이지 않는다** — '26#39AA' 가 됐다
  const nmOf = b => { const n = '' + (b.batch || b.lab || ''), l = lnOf(b); return l && !/[AB]$/i.test(n) ? n + l : n }
  const st = c.cur ? ['현재 진행', 'var(--grass)', undefined] : c.start > nh ? ['예정', 'var(--ash)', 'var(--ink)'] : ['과거', V.C.planBar, undefined]
  return (
    <div className="mask" onClick={e => { if (e.target.className === 'mask') onClose() }}>
      <div className="modal" style={{ maxWidth: 1240 }}>
        <div className="mhead pghead">
          <div className="pghead-l"><span className="t">세부 공정 그래프</span>
            <span className="tag" style={{ background: c.color }}>{c.step}</span>
            <span className="tag" style={{ background: st[1], color: st[2] }}>{st[0]}</span>
            {series === undefined ? null : pg.real ? <span className="tag" style={{ background: 'var(--good-bg)', color: 'var(--good)' }}>실측</span> : (pg.noEx ? <span className="tag" style={{ background: 'var(--ash)', color: 'var(--pewter)' }}>곡선 없음</span> : <span className="dummy-chip">예시</span>)}
            {sc != null && <span className="pgscore" style={{ background: scoreBg, color: scoreCol }} title={`관리범위 안 ${pg.ptN - pg.outN}/${pg.ptN}`}>{sc}점</span>}
          </div>
          <div className="pgnav">
            {laneList.length > 1 ? <>
              <button type="button" className="btn sm pgarrow" onClick={() => go(li - 1)} disabled={li <= 0} title="앞 배치" aria-label="앞 배치">‹</button>
              {/* 칸 안에는 배치 이름만 — 날짜는 칸 밖에 따로(현장: "텍스트 칸 안에 둘 다 적어 놓으니 이상함") */}
              <select className="inp" value={li} onChange={e => go(+e.target.value)}>
                {li < 0 && <option value={-1}>{nmOf({ ...c, batch: c.lab })}</option>}
                {laneList.map((b, k) => <option key={k} value={k}>{nmOf(b)}</option>)}
              </select>
              <button type="button" className="btn sm pgarrow" onClick={() => go(li + 1)} disabled={li < 0 || li >= laneList.length - 1} title="다음 배치" aria-label="다음 배치">›</button>
            </> : <b className="pgnav-one">{nmOf({ ...c, batch: c.lab })}</b>}
            {c.start != null && <span className="pgnav-dt">{V.fmtDT(H, c.start)}{c.start > nh ? ' · 계획' : ''}</span>}
          </div>
          <div className="pghead-r">
            {onReport && <button type="button" className="btn sm" onClick={() => onReport(c.bid || c.lab)}><FileText className="size-4" /> 배치 리포트</button>}
            <button className="x" onClick={onClose}>×</button>
          </div>
        </div>
        <div className="mbody">
          <div className={(pg.real || pg.noEx || series === undefined) ? '' : 'dummy-zone'}>
            <ProcGraphView pg={pg} H={H} t0={t0x} t1={t1x} gauges={gauges} toggle={toggle} limits={limits} onLimits={() => setLimits(v => !v)} missing={missing} guessed={guessed} />
          </div>
        </div>
      </div>
    </div>
  )
}

// ════════ [23] 배치 리포트 모달 — 생산 스케줄에서 배치 막대를 클릭하면 뜨는 '배치 리포트' 팝업 ════════
/* 배치 하나(id)의 전체 이력을 트레이서빌리티 마인드맵+공정 진행 막대+분석값+특이사항으로 보여주는,
 * 이 앱에서 가장 정보 밀도가 높은 모달. viz.batchData가 그 배치의 모든 데이터를 한데 모아준다. */
// props: H = 서버 데이터 전체, S = 저장된 생산계획, id = 배치번호, t = 클릭한 시각, onClose = 닫기, showToast = 알림
function BatchModal({ H, S, id, t, onClose, showToast, onChanged }) {
  return (
    <div className="mask" onClick={e => { if (e.target.className === 'mask') onClose() }}>
      <div className="modal" style={{ maxWidth: 1560 }}>
        <BatchReportBody H={H} S={S} id={id} t={t} showToast={showToast} onClose={onClose} onChanged={onChanged} />
      </div>
    </div>
  )
}

/* 배치 리포트 본문 — 팝업(BatchModal)과 '배치 리포트' 탭이 같이 쓴다. onClose 가 있으면 팝업 머리줄(× 단추)을 그린다. */
/* 배치 리포트 — 공정 표. 옛 '공정 진행' 막대(위 가로) · '공정 단계별 상태' 표 · '공정 소요시간' 알약을 표 하나로 합쳤다(현장 요청).
 *   줄 = 공정(합류 전 1차합성~Pre정제는 A·B 줄을 나눈다 — 라인이 따로 돈다), 칸 = 상태 · 시작 · 끝 · 소요 · 설계 · 진행 막대.
 *   줄을 누르면 그 공정(라인)의 세부 공정 그래프(onClick = 리포트의 onBarClick — data-step·data-line 을 읽는다). 맨 아래 = 합계(지금까지).
 *   기록이 없는 공정(가운데 구멍을 설계시간으로 메운 자리 proj)은 '기록 없음'. 아직 안 온 공정은 흐리게. */
function BatchStepTable({ H, d, onClick }) {
  const nh = V.nowH(H)
  const rows = []
  ;(d.steps || []).forEach(st => {
    const ls = st.lines ? st.lines.filter(l => l.s != null) : []
    if (ls.length) ls.forEach(l => rows.push({ st, line: l.line, s: l.s, e: l.e, work: l.work }))
    else rows.push({ st, line: '', s: st.s, e: st.e, work: st.work })
  })
  if (!rows.length) return <div className="bstep"><div className="bstep-h">공정</div><div className="hint">기록 없음</div></div>
  const h = v => v == null ? '' : Math.round(v) + 'h'
  const t0 = Math.min(...rows.map(r => r.s)), t1 = Math.max(...rows.map(r => r.e))
  const total = (t1 <= nh ? t1 : nh) - t0
  const nOver = (d.steps || []).filter(st => st.over).length
  return <div className="bstep">
    <div className="bstep-h">공정{nOver > 0 ? <span className="bstep-sum warn">⚠ 이상 {nOver}</span> : <span className="bstep-sum ok">✓ 정상</span>}</div>
    <div className="overflow-x-auto"><table className="mtab bsteptab" onClick={onClick}>
      <thead><tr><th className="mth-m">공정</th><th className="l">상태</th><th>시작</th><th>끝</th><th>소요</th><th>설계</th><th className="bar" /></tr></thead>
      <tbody>{rows.map((r, i) => {
        const done = r.e <= nh, run = r.s <= nh && nh < r.e, fut = r.s > nh
        const pct = done ? 100 : run ? Math.min(99, Math.floor(100 * (nh - r.s) / Math.max(1e-6, r.e - r.s))) : 0   // 도는 중은 99% 까지(반올림 100% 가 '끝남'으로 읽혔다)
        const used = done ? (r.work != null ? r.work : r.e - r.s) : run ? nh - r.s : null
        const over = r.st.over
        // 이상은 이유를 짧게 — '⚠ 이상'만 두면 이유를 보려고 마우스를 올려야 한다(전체 문장은 마우스 상자)
        const why = !over ? '' : /온도/.test(r.st.reason || '') ? '온도 ' + (((r.st.reason || '').match(/[+-]?\d+(\.\d+)?℃/) || [''])[0]) : /배치타임|초과/.test(r.st.reason || '') ? '시간 초과' : '이상'
        // 상태 칸은 **예외만** 적는다 — 완료·진행·예정은 오른쪽 막대와 시각이 말한다(현장: "진행 중 이런 말은 굳이 없어도").
        //   그 줄(라인)의 시각이 먼저다: 아직 안 한 줄은 비우고(공정 단위 이상이 걸려도 — A 는 끝나고 B 가 도는 공정에서 B 줄까지
        //   '⚠ 온도'로 적혀 끝난 줄처럼 읽혔다), 시작한 줄만 ⚠ 사유. 도는 줄은 막대 옆에 % 만
        const state = r.st.proj ? '기록 없음' : fut ? '' : over ? `⚠ ${why}` : ''
        const cls = r.st.proj ? 'proj' : fut ? 'fut' : run ? 'run' : over ? 'over' : 'done'
        return <tr key={i} className={cls} data-step={r.st.name} data-line={r.line} title={over ? r.st.reason : '누르면 세부 공정 그래프'}>
          <td className="mth-m">{r.st.name}{r.line && <i className="ln"> {r.line}</i>}</td>
          <td className="l st">{state}</td>
          <td>{r.st.proj ? '' : V.fmtDT(H, r.s).replace(/\([^)]*\)\s?/, ' ')}</td>
          <td>{r.st.proj ? '' : V.fmtDT(H, r.e).replace(/\([^)]*\)\s?/, ' ')}</td>
          <td>{fut || r.st.proj ? '' : h(used)}</td>
          <td className="des">{h(r.st.des)}</td>
          <td className="bar"><span className="bstep-bar"><i style={{ width: pct + '%' }} /></span>{run && <b className="bstep-pct">{pct}%</b>}</td>
        </tr> })}
      </tbody>
      <tfoot><tr><td className="mth-m">합계</td><td className="l" /><td /><td /><td><b>{h(total)}</b></td><td /><td /></tr></tfoot>
    </table></div>
  </div>
}

/* 배치 리포트 — 공정별 분석값 표(품질 데이터의 주요 항목: Cp2Hf·TDMAHf·EA·2.42·2.837·Butoxy). 줄 = 항목, 칸 = 공정
 *   (현장: "분석 카드는 합성·용매제거·Pre정제·1·2·3차정제 분석값을 표로"). 합류(1차정제) 전 단계는 A·B 라인을 따로 뜬다.
 *   같은 배치·공정을 다시 분석했으면 가장 최근 값. 품질 원천이 아직 예시면 '예시 데이터' 표를 단다. */
let _pqcP = null
const loadPqc = () => (_pqcP = _pqcP || getPqc().catch(e => { _pqcP = null; throw e }))
const resetPqcCache = () => { _pqcP = null }   // 품질 엑셀을 올린 뒤 — 배치 리포트 분석값·SPC 경보가 새 값을 받게(화면 전체를 새로고침하지 않는다)
const QC_STAGES = [['FP 합성', '합성', true], ['용매제거', '용매제거', true], ['Pre 정제 본류', 'Pre정제', true],
  ['1차 정제 본류', '1차정제', false], ['2차 정제 본류', '2차정제', false], ['3차 정제 본류', '3차정제', false]]
function BatchQcTable({ H, id }) {
  const [pq, setPq] = useState(null)
  useEffect(() => { let live = true
    loadPqc().then(j => { if (live) setPq(j) }).catch(() => { if (live) setPq({ rows: [], key: [] }) })
    return () => { live = false } }, [])
  const head = <div className="rpqc-h">분석값 <span className="rpqc-u">%</span><DummyChip H={H} k="quality" /></div>
  if (!pq) return <div className="rpqc">{head}<div className="hint">불러오는 중…</div></div>
  const key = pq.key || [], nm = pq.nmr_name || {}
  const cols = QC_STAGES.flatMap(([cat, , ab]) => ab ? [[cat, 'A'], [cat, 'B']] : [[cat, '']])
  const got = cols.map(([cat, ln]) => (pq.rows || []).find(r => (r.cat_std || r.cat) === cat && r.batchNo === id + ln))   // 올린 엑셀은 분류 글자가 엑셀 그대로라 표준 분류(cat_std)로 찾는다   // rows 는 최근 분석일 순
  const fmt = v => v == null ? '' : (+v).toFixed(4)
  return <div className="rpqc">
    {head}
    {!got.some(Boolean) ? <div className="hint">분석값 없음</div> : <div className="overflow-x-auto"><table className="mtab rpqct">
      <thead>
        <tr><th rowSpan={2} className="mth-m">항목</th>{QC_STAGES.map(([cat, lab, ab]) => <th key={cat} colSpan={ab ? 2 : 1} rowSpan={ab ? 1 : 2} className="stg">{V.mk(lab)}</th>)}</tr>
        <tr>{QC_STAGES.filter(x => x[2]).flatMap(([cat]) => [<th key={cat + 'A'} className="ln">A</th>, <th key={cat + 'B'} className="ln">B</th>])}</tr>
      </thead>
      <tbody>{key.map(k => <tr key={k.k}><td className="mth-m" title={(k.of || []).length > 1 ? k.of.map(x => nm[x] || x).join(' + ') : undefined}>{k.name}</td>
        {got.map((r, i) => <td key={i}>{r ? fmt(r[k.k]) : ''}</td>)}</tr>)}</tbody>
    </table></div>}
  </div>
}

/* 배치 리포트 관계도의 특이사항 칸 — 늘 열린 입력칸 + 저장(현장: "팝업 말고 그냥 바로 입력하고 저장 버튼").
 *   저장하면 서버 메모에 한 건 쌓인다(공정 데이터 '특이사항' 탭이 그 최근 기록을 모아 본다). 적어 둔 것이 없으면 리포트가 모은 것으로 시작한다 */
function NoteInline({ storageKey, defaultText = '', events = [], showToast, onSaved }) {
  const [txt, setTxt] = useState(defaultText)
  const [at, setAt] = useState('')                // 마지막으로 저장한 때
  const [dirty, setDirty] = useState(false)
  useEffect(() => { let live = true
    getMemo(storageKey).then(j => { if (!live) return; const r = (j.rows || [])[0]
      if (r) { setTxt(String(r.text || '')); setAt(r.ts || '') }; setDirty(false) }).catch(() => {})
    return () => { live = false } }, [storageKey])
  const save = () => addMemo(storageKey, txt).then(j => { const r = (j.rows || [])[0]; setAt(r ? r.ts || '' : ''); setDirty(false)
    if (showToast) showToast('특이사항 저장', 'ok'); if (onSaved) onSaved() }).catch(() => { if (showToast) showToast('저장 실패', 'error') })
  return <div className="mmnote-in-b">
    {events.length > 0 && <div className="mmnote-ev">{events.map((x, i) => <div key={i} title={`${x.where}: ${x.text}`}><b>{x.where}</b>{x.text}</div>)}</div>}
    <textarea value={txt} placeholder="특이사항" onChange={e => { setTxt(e.target.value); setDirty(true) }} />
    <div className="mmnote-in-f"><span>{at}</span>
      <button type="button" onClick={save} className={cn('rounded-lg px-2.5 py-1 text-[11.5px] font-bold text-white', dirty ? 'bg-primary-600 hover:bg-primary-700' : 'bg-slate-300 hover:bg-slate-400')}>저장</button></div>
  </div>
}

function BatchReportBody({ H, S, id, t, showToast, onClose, onChanged }) {
  const [noteVer, setNoteVer] = useState(0)        // 특이사항을 저장할 때마다 1씩 늘려 메모 영역을 새로 그리게 하는 표시
  const [procStep, setProcStep] = useState(null)   // 클릭한 공정 스텝(온도/유량 그래프)
  // 특이사항은 **왼쪽 관계도의 그 칸 안에서 바로** 적는다 — 늘 열린 입력칸 + 저장(현장: "팝업 말고 그냥 바로 입력하고 저장 버튼").
  //   관계도는 그림이라 칸 안에 입력칸을 직접 둘 수 없어, 그 칸 몸통 자리에 입력칸을 얹는다(관계도 상자 안 — 잘리지 않는다).
  //   자리는 **그림 좌표의 비율(%)** 로 잡는다 — 화면에서 재면 그림이 늦게 커지거나 줄 때(글꼴·폭) 6px 어긋난 채 남았다. 비율이면 그림 크기와 함께 간다.
  const mapRef = useRef(null)
  const [noteBox, setNoteBox] = useState(null)     // 특이사항 칸 몸통 자리 {left, top, width, height}(%) — 관계도 그림 기준
  const d = V.batchData(H, S, id, t)   // d = 이 배치의 모든 데이터(원재료·공정·특이사항)를 viz.js가 한데 모아준 것
  const did = d ? d.id : null
  // 한 화면 — 탭 안(공정 데이터 › 배치 리포트)에서는 관계도 칸 폭을 '남는 높이 × 그림 가로세로 비'까지 줄여 리포트가 화면 아래를 넘지 않게 한다.
  //   관계도는 칸 폭대로 늘어나는 그림이라 폭이 곧 높이다. 팝업으로 연 리포트(onClose 있음)는 제 상자 안에서 스크롤하므로 그대로 둔다.
  const [mapW, setMapW] = useState(0)
  const [, setRpTick] = useState(0)
  useEffect(() => { const f = () => setRpTick(x => x + 1); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [])
  useLayoutEffect(() => {
    const m = mapRef.current, svg = m && m.querySelector('svg'), main = m && !onClose && m.closest('main'), grid = m && m.parentElement
    if (!svg || !main || !grid) return
    const vb = svg.viewBox && svg.viewBox.baseVal; if (!vb || !vb.width || !vb.height) return
    const r = svg.getBoundingClientRect(), g = grid.getBoundingClientRect(), mb = main.getBoundingClientRect()
    const pb = parseFloat(getComputedStyle(main).paddingBottom) || 0
    let end = -Infinity; for (const c of main.children) { const cr = c.getBoundingClientRect(); if (cr.height) end = Math.max(end, cr.bottom) }
    const below = Math.max(0, end - g.bottom)                       // 리포트 묶음 아래에 붙는 것(카드 아래 여백) — 그림 크기와 무관
    const avail = mb.bottom - pb - below - (r.top + main.scrollTop)
    const want = Math.round(Math.max(360, Math.min(g.width * 0.52, avail * vb.width / vb.height)))
    if (Math.abs(want - r.width) > 2 && want !== mapW) setMapW(want)
  })
  // 관계도 초류·블렌딩 칸의 번호(작업자가 설비 화면에 적은 배치 번호)를 그 자리에서 고친다(현장 2026-10-23: "초류·블렌딩 칸에서").
  //   칸의 data-ent = batchEntries 순번 → 그 기록의 열쇠(설비|구분|처음 적힌 때)로 저장. 자리는 관계도 상자 기준 비율(%) — 특이사항 입력칸과 같은 자
  const inRef = useRef(null)
  const [entEd, setEntEd] = useState(null)         // {k, v, orig, left, top}
  useEffect(() => { setEntEd(null) }, [did])
  const onMapClick = e => { const el = e.target.closest('[data-ent]'), box = inRef.current; if (!el || !box || !d) return
    const en = V.batchEntries(H, d.id)[+el.getAttribute('data-ent')]; if (!en) return
    const b = box.getBoundingClientRect(), r = el.getBoundingClientRect()
    setEntEd({ k: `${en.lane || ''}|${en.kind || ''}|${String(en.at || '').slice(0, 16)}`, v: en.batch_no || '', orig: en.batch_no || '',
      left: 100 * (r.left - b.left) / b.width, top: 100 * (r.top - b.top) / b.height }) }
  const saveEnt = () => { const x = entEd; setEntEd(null); if (!x) return
    const v = (x.v || '').trim()
    if (v.toUpperCase() === String(x.orig).toUpperCase()) return
    fixEntry(x.k, v).then(() => { if (showToast) showToast('배치 기록 번호 정정', 'ok', v ? `${x.orig || '—'} → ${v.toUpperCase()}` : '적힌 번호로 되돌림'); if (onChanged) onChanged() })
      .catch(() => { if (showToast) showToast('정정 실패', 'error') }) }
  useLayoutEffect(() => { const m = mapRef.current; if (!m) return
    const place = () => { const c = m.querySelector('[data-mm="note"]'), svg = m.querySelector('svg'), fo = c && c.parentElement
      const vb = svg && svg.viewBox && svg.viewBox.baseVal
      if (!c || !fo || !vb || !vb.width || !vb.height) { setNoteBox(null); return }
      const x = +fo.getAttribute('x'), y = +fo.getAttribute('y'), w = +fo.getAttribute('width'), h = +fo.getAttribute('height')
      // 칸 머리 높이 — 그림 좌표 단위로(화면 높이 ÷ 그림 배율, 소수까지 — offsetHeight 는 정수로 깎여 1px 머리에 겹쳤다). 좌우는 칸 테두리 안쪽 2
      const sc = svg.getBoundingClientRect().width / vb.width || 1
      const hh = c.firstElementChild ? c.firstElementChild.getBoundingClientRect().height / sc : 31
      const nb = { left: 100 * (x + 2) / vb.width, top: 100 * (y + hh + 1) / vb.height, width: 100 * (w - 4) / vb.width, height: 100 * Math.max(40, h - hh - 4) / vb.height }
      setNoteBox(b => b && ['left', 'top', 'width', 'height'].every(k => Math.abs(b[k] - nb[k]) < 0.01) ? b : nb) }
    place()   // 머리 높이는 글꼴을 따른다 — 글꼴이 다 온 뒤 한 번 더
    let alive = true; if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (alive) place() })
    return () => { alive = false } }, [did])
  if (!d) return null   // 그 배치를 못 찾으면 아무것도 안 그림
  const tc = { '일반': V.C.accent, '제품 B': V.C.prodB }[d.type] || V.C.accent   // 배치 종류별 색(모르는 종류면 기본색)
  const num = parseInt(('' + d.id).split('#').pop()) || 7   // '26#58' → 58 (배치 번호 숫자만)
  // 특이사항 입력칸의 처음 글 — 적어 둔 것(서버 메모)이 있으면 그것, 없으면 리포트가 모아 둔 기록(d.notes). Event 는 입력칸 위에 따로(d.events — 읽기 전용)
  const noteDefault = (d.notes || []).map(n => `${n[0]}: ${n[1]}`).join('\n')   // n = 특이사항 1건 [제목, 내용]
  // 공정 막대 클릭 → 그 공정(두 줄 칸이면 그 라인)의 세부 공정 그래프 — 생산관리 간트에서 연 것과 **같은 카드**(설비·호기·시각이 같다)
  const onBarClick = e => { const el = e.target.closest('[data-step]'); if (!el) return
    const nm = el.getAttribute('data-step'), ln = el.getAttribute('data-line') || ''
    const st = (d.steps || []).find(s => s.name === nm); if (!st) return
    const lb = ln && st.lines ? st.lines.find(l => l.line === ln) : null
    const b = (lb && lb.blk) || st.blk, nh = V.nowH(H)
    setProcStep(b ? cardFromBlock(H, b) : { num, status: nm, lab: d.id, bid: d.id, step: nm, tank: '', start: st.s, end: st.e, color: tc, cur: st.s <= nh && nh < st.e }) }
  return (
    <>
        <div className="mhead"><div><span className="t">배치 리포트 — {d.id}</span><span className="tag" style={{ background: tc }}>{d.type}</span></div>{onClose ? <button className="x" onClick={onClose}>×</button> : null}</div>
        <div className="mbody">
          {/* 왼쪽 = 관계도(원재료·초류·블렌딩·특이사항·충진 — 특이사항 칸을 누르면 그 자리에서 적고 저장) · 오른쪽 = 왼쪽에 없는 것만 —
              공정 표(옛 공정 진행 막대·단계별 상태·소요시간을 하나로, 줄을 누르면 그 공정 그래프) · 분석값(현장: "왼쪽에 있는 건 오른쪽에
              또 안 적어도 된다 · 공정 진행 막대는 지우고 단계별 상태에 넣고 누르면 그래프") */}
          <div className="rplay" style={mapW && !onClose ? { gridTemplateColumns: `${mapW}px minmax(0,1fr)` } : undefined}>
            <div className="rpmap" ref={mapRef}><div className="rpmap-in" ref={inRef} onClick={onMapClick}>{/* 그림과 같은 크기의 상자 — 입력칸 자리(%)의 기준 */}
              <Html html={V.mindmapSVG(d, { portrait: true, noAnal: true, noteEdit: true, entEdit: true })} />
              {entEd && <div className="mment-ed" style={{ left: entEd.left + '%', top: entEd.top + '%' }} onClick={e => e.stopPropagation()}>
                <input className="inp" autoFocus value={entEd.v} aria-label="배치 번호" onChange={e => setEntEd({ ...entEd, v: e.target.value })}
                  onKeyDown={e => { if (e.key === 'Enter') saveEnt(); if (e.key === 'Escape') setEntEd(null) }} />
                <button type="button" className="btn sm" onClick={saveEnt}>저장</button>
                <button type="button" className="btn sm" onClick={() => setEntEd(null)} aria-label="닫기">×</button>
              </div>}
              {noteBox && <div className="mmnote-in" style={{ left: noteBox.left + '%', top: noteBox.top + '%', width: noteBox.width + '%', height: noteBox.height + '%' }}>
                <NoteInline key={d.id + '|' + noteVer} storageKey={`fp_batch_note_${d.id}`} defaultText={noteDefault} events={d.events || []} showToast={showToast} onSaved={() => setNoteVer(v => v + 1)} />
              </div>}
            </div></div>
            <div className="rpside">
              <BatchStepTable H={H} d={d} onClick={onBarClick} />
              <BatchQcTable H={H} id={d.id} />
            </div>
          </div>
        </div>
      {procStep && <ProcGraphModal H={H} S={S} cards={[procStep]} onClose={() => setProcStep(null)} />}
    </>
  )
}

// ════════ [24] 공정 흐름도 탱크 보드 — 생산관리 탭 '가동 중 설비' + 작업지시서 공용 컴포넌트 ════════
// ═══════════ 공정 흐름도 탱크 보드 (업무지시서 · 가동현황 공용) ═══════════
// 화면 쪽 고정 이름표를 서버 용어표로 바꾼다 — viz.js와 같은 규칙을 쓰므로 두 곳이 갈라지지 않는다.
//   색 표는 **키를 덧붙인다**(원래 키를 지우지 않음) — 지우면 마스킹을 끄기 전에 그려진 화면이 색을 잃는다.
function applyMaskLocal(terms) {
  V.applyMask(terms)
  if (!terms || !terms.length) return
  for (const k in TANK_KR) TANK_KR[k] = V.mk(TANK_KR[k])
  for (const k in COND_TXT) COND_TXT[k] = V.mk(COND_TXT[k])
  for (const tbl of [_NEXT_LANE_STEP]) for (const k in tbl) tbl[k] = V.mk(tbl[k])
  for (const arr of [CAN_FILTERS]) arr.forEach((v, i) => { arr[i] = V.mk(v) })   // 수입검사 하위 탭 이름은 서버 자료(mats[].name)에서 와 서버가 가린다
  // 분석 카드의 이름·질문도 화면에 그대로 뜬다 — 같이 가린다(변수 이름·묶음·지점은 서버 자료라 서버가 가린다)
  ACARDS.forEach(c => { c[1] = V.mk(c[1]); c[2] = V.mk(c[2]) })
  for (const k in ALABEL) ALABEL[k] = V.mk(ALABEL[k])
  for (const tbl of [CAN_CAT_COLORS, PQC_CAT_C]) {
    Object.keys(tbl).forEach(k => { const m = V.mk(k); if (m !== k) tbl[m] = tbl[k] })
  }
}
const COND_TXT = { PRE: '초류/후류 컷 조건(추후 입력)', D1: '초류/후류 컷 조건(추후 입력)', D2: '초류/후류 컷 조건(추후 입력)', D3: '초류/후류 컷 조건(추후 입력)' }
const TANK_KR = { R1_A: '반응기1 A', R1_B: '반응기1 B', R2_A: '반응기2 A', R2_B: '반응기2 B', FILTER: 'Filter', DRYER: '용매제거', PRE: 'Pre정제', D1: '1차정제', D2: '2차정제', D3: '3차정제', FILL: '충진' }
const _REFINE_LANES = { PRE: 1, D1: 1, D2: 1, D3: 1 }   // 정제 4스텝 = 초류→본류 세부스텝
// 설비 이름을 넣으면 그 설비의 세부 스텝 목록을 돌려준다. 1차합성이면 R1용, 2차합성이면 R2용, 정제면 정제용, 그 외는 세부스텝 없음(null)
const _subList = lane => lane.indexOf('R1') === 0 ? V.SUBSTEPS.R1 : lane.indexOf('R2') === 0 ? V.SUBSTEPS.R2 : (lane in _REFINE_LANES ? V.SUBSTEPS.REFINE
  : lane === 'FILL' ? V.SUBSTEPS.FILL : null)   // lane = 설비 한 대
// 다음 '대표 스텝'(설비 흐름상 다음 단계) — 반응기 세부스텝의 마지막/단일스텝 설비에서 다음에 갈 공정.
const _NEXT_LANE_STEP = { R1_A: '2차합성', R1_B: '2차합성', R2_A: '필터', R2_B: '필터', FILTER: '용매제거', DRYER: 'Pre 정제', PRE: '1차정제', D1: '2차정제', D2: '3차정제', D3: '충진', FILL: null }
// 현재 '세부 스텝'명 + 다음 세부스텝(또는 다음 공정). 단일스텝 설비는 현 세부스텝=설비명, 다음=다음 공정.
const _pc = v => Math.round(100 * Math.min(1, Math.max(0, v)))   // 0~1 비율을 0~100% 정수로(범위를 벗어나면 잘라낸다)
// 지금 이 설비가 세부적으로 어느 단계에 있는지 계산한다. lane = 설비, el = 시작 후 지난 시간, dur = 그 스텝 총 소요시간
const _subStep = (lane, el, dur) => {
  const ss = _subList(lane)   // ss = 세부 스텝 목록 [이름, 비중]
  if (!ss) return { name: V.STEPNM[lane] || lane, next: _NEXT_LANE_STEP[lane] || null, pct: _pc(dur > 0 ? el / dur : 1) }   // 세부 스텝이 없는 설비면 설비 이름 그대로 + 전체 진행률
  const des = ss.reduce((a, b) => a + b[1], 0), sc = dur > 0 ? dur / des : 1; let acc = 0   // des = 세부 스텝 비중의 합, sc = 실제 소요시간에 맞춘 배율, acc = 여기까지 누적 시간
  // 세부 스텝을 앞에서부터 훑으며 지난 시간(el)이 어느 구간에 들어가는지 찾는다
  for (let i = 0; i < ss.length; i++) { const w = ss[i][1] * sc; if (el < acc + w || i === ss.length - 1) { return { name: ss[i][0], next: i + 1 < ss.length ? ss[i + 1][0] : (_NEXT_LANE_STEP[lane] || null), pct: _pc(w > 0 ? (el - acc) / w : 1) } } acc += w }   // w = 이 세부 스텝의 실제 길이. 마지막 스텝이면 무조건 여기로 / 다음은 다음 세부스텝, 없으면 다음 공정
}
// 사내 실적 — 지금 구간은 MES 구간 표(H.mes_segments)가 말한다. 설계 비율로 어림하면 앞 구간이 설계보다 길었던 배치가
//   막 시작한 구간에서 이미 78% 로 보인다(현장: "021A 에서 HfCl4 Warm Aging 시작인데 벌써 78% · 전체 92%"). 그 회차(설비·호기·
//   막대 시작 뒤)에서 지금까지 시작한 마지막 구간을 고르고, 구간 진행 = 그 구간에 머문 시간 ÷ 설계 시간(진행 중이면 99% 까지),
//   전체 = (앞 구간들의 설계 시간 + 지금 구간의 진행분) ÷ 설계 합. 구간 표에 그 회차가 없으면 null — 전처럼 어림한다.
const _segStep = (H, lane, on, nH) => {
  const segs = H && H.mes_segments
  const ss = _subList(lane)
  if (!segs || !segs.length || !ss) return null
  const stm = /_A$/.test(lane) ? 'A' : /_B$/.test(lane) ? 'B' : ''
  // 세부 목록에 없는 이름의 구간(재판정 꼬리·모르는 이름)은 건너뛰고, 아는 구간 중 마지막으로 시작한 것을 지금 구간으로
  const mine = segs.filter(g => String(g.batch) === String(on.batch) && g.lane === lane && (!stm || !g.stream || g.stream === stm)
    && g.t0 >= on.start - 1 && g.t0 <= nH && ss.some(x => x[0] === g.phase)).sort((a, b) => a.t0 - b.t0)
  const cur = mine[mine.length - 1]
  const i = cur ? ss.findIndex(x => x[0] === cur.phase) : -1
  if (i < 0) return null
  const w = ss[i][1], tot = ss.reduce((a, b) => a + b[1], 0), before = ss.slice(0, i).reduce((a, b) => a + b[1], 0)
  const el = Math.max(0, nH - cur.t0), done = !cur.open && cur.t1 <= nH
  const f = done ? 1 : Math.min(0.99, w > 0 ? el / w : 0)
  return { name: ss[i][0], next: i + 1 < ss.length ? ss[i + 1][0] : (_NEXT_LANE_STEP[lane] || null), seg: cur,
    stepPct: _pc(f), pct: Math.max(1, Math.min(99, Math.round(100 * (before + f * w) / (tot || 1)))) }
}
// 정제·충진 카드의 '지금 하는 일'과 % — **탱크에 든 무게가 말하는 것이 이긴다**(현장 2026-10-21: "2차정제는 지금 본류 중 — 초류 다 받고 본류
//   101.4kg 받고 있는데 초류 정제라 나온다 · 정제 쪽 % 가 안 맞는다 · 충진도 차 있는데 안 찬 것처럼"). 구간 표·설계 비율은 시간으로 어림한 것이다.
//   정제 — 본류탱크에 무게가 들기 시작했으면 '본류 정제', 진행 = 본류 ÷ 본류 목표(FEED − 초류 − 후류 설정) · 초류 정제면 진행 = 초류 ÷ 초류 설정.
//   충진 — '충진 중' 진행 = (꼭대기 − 지금) ÷ (꼭대기 − 빈 탱크), 탱크 액면 = 지금 ÷ 꼭대기(담을수록 낮아진다).
//   전체 % 는 구간 설계 비중으로(앞 구간 + 지금 구간 진행분). 무게가 안 오면 손대지 않는다.
//   **Pre정제 B분은 본류 무게를 안 본다** — Pre정제 페어는 한 유닛이라 A분 본류가 본류탱크(T-H057)에 든 채 B분을 돌린다(§2-9). 그 무게로는
//   B분이 승온인지 본류인지 가를 수 없다(A분 본류가 목표만큼 차 있어 첫 시각부터 '본류 99%'가 된다).
const FILL_EMPTY_KG = 5   // process.FILL_RULE.empty_kg — 이보다 가벼우면 빈 탱크
const weighOn = (on, lane, cut, fillKg) => {
  if (!on || on.wip) return on
  const ss = _subList(lane)
  if (!ss) return on
  const tot = ss.reduce((a, b) => a + b[1], 0)
  const at = (i, f) => {
    const g = Math.max(0, Math.min(0.99, f)), before = ss.slice(0, i).reduce((a, b) => a + b[1], 0)
    return { work: ss[i][0], stepPct: _pc(g), pct: Math.max(1, Math.min(99, Math.round(100 * (before + g * ss[i][1]) / (tot || 1)))), byWeight: true }
  }
  if (lane in _REFINE_LANES && cut && cut.cut) {
    const c = cut.cut, main = cut.main ? cut.main.kg : null, lead = cut.lead ? cut.lead.kg : null
    const mainT = (c.feed != null && c.lead != null && c.main != null) ? c.feed - c.lead - c.main : null
    if (main != null && mainT > 0 && main >= Math.max(1, mainT * 0.01) && !(lane === 'PRE' && on.stream === 'B')) return { ...on, ...at(2, main / mainT) }
    if (on.work === ss[1][0] && lead != null && c.lead > 0) return { ...on, ...at(1, lead / c.lead) }
    return on
  }
  if (lane === 'FILL') {
    const kg0 = on.seg && on.seg.kg0, now = fillKg ? fillKg.kg : null
    if (!(kg0 > FILL_EMPTY_KG) || now == null) return on
    const level = Math.max(0, Math.min(100, 100 * now / kg0))
    return on.work === ss[1][0] ? { ...on, ...at(1, (kg0 - now) / (kg0 - FILL_EMPTY_KG)), level } : { ...on, level }
  }
  return on
}
// 레인별 현재 진행 + 다음 1배치. horizon 이후 시작하는 예정은 표시 안 함(정제는 2일+라 예정 없을 수 있음)
/* TankFlowBoard가 그릴 데이터를 계산하는 함수(화면을 그리진 않음). 설비(lane)마다 "지금 뭐가 돌고
 * 있는지 · 대기 중인지 · 다음엔 뭐가 들어올지"를 스케줄 블록에서 뽑아 정리해 돌려준다. */
// H = 서버 데이터 전체, S = 저장된 생산계획, nH = 지금이 시작점에서 몇 시간째인지, horizon = '다음 배치'를 몇 시간 앞까지 볼지
function tankFlowData(H, S, nH, horizon = nH + 48) {
  const blocks = (H.hist_actual || []).concat(S ? S.fwd : [])   // 지금까지의 실적 + 저장된 계획(오늘 이후)을 이어붙인 전체 설비 점유 기록. b/blk = 점유 기록 1건 = 간트 막대 하나
  const colOf = b => V.isRec(b) ? V.C.prodB : b.kind === 'maint' ? V.C.maint : V.C.accent   // 막대 색: 부산물 재처리=제품B색 / Event / 그 외 일반 배치
  const labOf = b => V.isRec(b) ? '제품 B-' + V.pnum(b) : b.kind === 'maint' ? 'Event'
    : (V.bNo(b.batch) + V.streamSuffix(b))   // 라인(A/B)까지 — 간트·작업지시서 표와 같은 이름이라야 눈으로 짝지어진다
  const bnum = b => parseInt(('' + b.batch).split('#').pop()) || 7   // '26#58' → 58
  // 라인(A·B) — 합성은 설비 이름 꼬리, 공유 설비는 기록의 stream, 합류 뒤는 '' (두 라인 모두)
  const lineOf = b => { const m = /_(A|B)$/.exec(b.lane || ''); return m ? m[1] : (b.stream || '') }
  const sameLine = (l0, b) => !l0 || !lineOf(b) || lineOf(b) === l0
  const res = {}   // 설비별 결과
  Object.keys(TANK_KR).forEach(lane => {   // 설비를 하나씩(lane = 설비 한 대)
    const ls = blocks.filter(b => b.lane === lane)   // 이 설비의 점유 기록만
    const on = ls.find(b => b.start <= nH && nH < b.end)   // on = 지금 이 설비에서 돌고 있는 배치(없으면 undefined)
    // 대기: 이 설비에서 **마지막으로 끝난** 기록의 배치(라인)가 아직 다음 공정을 시작 안 했으면 여기 있다 → '대기' 100%. 설비는 다음 설비를 잡을 때까지
    //   비지 않는다(§2-9 — 간트의 대기 띠와 같은 자). 다음 설비가 비어 있어도 그렇다(1차합성 쿨링 뒤 2차합성으로 옮기기 전 — 현장: "40도 되면
    //   쿨링 마무리 짓고 대기"). 라인마다 본다 — A분이 반응기에서 기다리는 동안 B분은 아직 1차합성 중인 자리가 흔하다(A·B 텀).
    let held = null
    if (!on) {   // 지금 돌고 있는 게 없을 때만 '대기 중인 배치'가 있는지 따져본다
      const ended = ls.filter(b => b.end <= nH && b.kind !== 'maint').sort((a, b) => b.end - a.end)[0]   // 이 설비에서 가장 최근에 끝난 기록
      if (ended && (nH - ended.end) <= 96) {   // 끝난 지 4일(96시간) 넘은 것은 대기로 안 본다
        const ln0 = lineOf(ended)
        const moved = blocks.some(b => b.batch === ended.batch && b.lane !== lane && b.kind !== 'maint' && b.start >= ended.end - 0.01 && b.start <= nH && sameLine(ln0, b))   // 그 라인이 이미 다음 공정을 시작했다
        const nb = blocks.filter(b => b.batch === ended.batch && b.start > nH && b.lane !== lane && sameLine(ln0, b)).sort((a, b) => a.start - b.start)[0]   // nb = 그 라인이 다음에 갈 설비의 예정 블록
        if (!moved && nb) held = { blk: ended, waitFor: nb }
      }
    }
    const curBatch = on ? on.batch : held ? held.blk.batch : null   // 지금 이 설비를 차지하고 있는 배치(진행 중이거나 대기 중)
    // 다음 = 이 탱크에 새로 들어올 '다른 배치'(현재/대기 중인 그 배치 자신은 제외 → 현재=다음 중복 방지)
    const nx = ls.filter(b => b.start > nH && b.batch !== curBatch).sort((a, b) => a.start - b.start)[0]   // 앞으로 들어올 것 중 가장 빠른 것
    const next = nx && nx.start <= horizon ? nx : null   // 너무 먼 미래(기본 48시간 밖)면 표시하지 않는다
    // 이 설비를 거친(=이미 시작한) 배치 이력 — 최신순. 클릭 시 현재(최신) 먼저, ‘뒤로’로 과거 배치 그래프 열람.
    const hist = ls.filter(b => b.kind !== 'maint' && b.start <= nH).sort((a, b) => b.start - a.start)   // Event는 빼고, 이미 시작한 것만, 최신순
      .map(b => ({ num: bnum(b), status: V.STEPNM[lane] || lane, step: V.STEPNM[lane] || lane, lab: labOf(b), bid: b.batch, tank: V.TANK[lane], lane, stream: b.stream || '', start: b.start, end: b.end, color: colOf(b), cur: (b.start <= nH && nH < b.end) }))
    // 이 설비의 결과를 담는다 — 이력 / 지금 상태(진행 중이면 세부스텝·진행률, 대기면 '대기' 100%) / 다음 배치
    res[lane] = {
      hist,
      on: on ? (() => { const seg = _segStep(H, lane, on, nH); if (seg) return { lab: labOf(on), color: colOf(on), endH: on.end, work: seg.name, stepPct: seg.stepPct, lane, start: on.start, num: bnum(on), pct: seg.pct, seg: seg.seg, stream: lineOf(on) }
        const sub = _subStep(lane, nH - on.start, on.end - on.start); return { lab: labOf(on), color: colOf(on), endH: on.end, work: sub.name, stepPct: sub.pct, lane, start: on.start, num: bnum(on), stream: lineOf(on), pct: Math.round(100 * Math.min(1, Math.max(0.03, (nH - on.start) / ((on.end - on.start) || 1)))) } })()
        : held ? { lab: labOf(held.blk), color: V.C.warn, endH: held.waitFor.start, work: '대기', wip: true, stepPct: 100, lane, start: held.blk.start, num: bnum(held.blk), pct: 100 } : null,
      next: next ? { lab: labOf(next), t: next.start, work: next.kind === 'maint' ? 'Event' : (V.STEPNM[lane] || lane) + ' 시작' } : null,
    }
  })
  return res
}
const FlowArrow = () => <svg width="16" height="12" className="shrink-0 text-slate-300" viewBox="0 0 16 12"><line x1="0" y1="6" x2="10" y2="6" stroke="currentColor" strokeWidth="1.6" /><path d="M8 2 L14 6 L8 10" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
// 설비 카드 폭(배율 1 기준). 공정 현황은 화면 높이가 먼저 차면 남는 폭만큼 카드를 넓힌다(--tankw) — 최대 216(약 1.3배)까지,
//   그보다 넓으면 카드 안이 휑하다. 흐름도 한 줄에 카드가 다섯 칸(합성 줄: 반응기1·반응기2·Filter·용매제거·설비3 / 정제 줄: Pre~충진).
const FLOW_CARD_W = 164, FLOW_CARD_W_MAX = 216, FLOW_COLS = 5
const flowCardStyle = { width: `var(--tankw, ${FLOW_CARD_W}px)` }
// 설비 카드 몸통 높이(배율 1 기준) — 내용과 무관하게 고정. 정제 줄은 CUT 판(FEED·초류·본류)이 한 장이라도 서면 그 줄 카드 전부를
//   그만큼 높인다(한 줄에 선 카드는 크기가 같다). 흐름도는 화면 높이에 맞춰 통째로 키우므로, 카드를 줄이면 배율이 그만큼 커져
//   안의 글자도 도로 커진다 — 여백은 카드 크기를 두고 안쪽(그림·글자)을 줄여서 낸다.
const FLOW_BODY_H = 168, FLOW_BODY_H_C = 150, FLOW_CUT_H = 58
// 몸통 아래 상태 칸(지금 하는 일·% 막대 + 전체 진행) 높이 — 도는 카드·대기 카드·설비3 이 같은 값이라 그림 줄이 한 줄에서 같은 높이에 선다
const FLOW_STAT_H = 64, FLOW_STAT_H_C = 58
// 설비 한 대를 카드로 그리는 부품. props: lane = 설비 이름, cell = 그 설비의 현재 상태(tankFlowData 결과), onTank = 클릭 시 할 일

/* 설비 카드의 진행 막대 — 글자 뒤를 색으로 채우면 채움 경계가 글자 한가운데를 가로질러 '이음매'처럼 보이고,
   3~5% 같은 작은 값은 카드의 둥근 모서리에 먹혀 얼룩으로 읽힌다(실측: 공정5 Heat-Up 5%).
   그래서 글자는 글자대로 두고 **아래에 가는 띠**를 따로 깐다 — 좌우를 띄워 모서리와 부딪히지 않게 하고,
   채움은 옅은 틴트가 아니라 배치색 그대로 써서 짧아도 또렷하게 보이게 한다. */
function TankGauge({ pct, color, left, right, h, live }) {
  const w = Math.max(0, Math.min(100, pct || 0))
  return (
    <div className="relative border-t" style={{ borderColor: 'var(--line-soft)', height: h }}>
      <div className="flex items-center justify-between gap-1 px-2" style={{ height: h - 10 }}>
        <span className="truncate text-[12px] font-bold" style={{ color: 'var(--ink)' }}>{left}</span>
        <span className="shrink-0 text-[11px] font-bold tabular-nums" style={{ color: 'var(--ink-2)' }}>{right}</span>
      </div>
      {/* 트랙은 카드 안쪽으로 8px 물려 둔다 — 카드가 rounded-xl 이라 끝까지 그리면 모서리에서 잘린다 */}
      <div className="absolute bottom-[3px] left-2 right-2 h-[8px] overflow-hidden rounded-full" style={{ background: 'var(--line-soft)' }}>
        <div className={cn('h-full rounded-full', live && 'flow-run')} style={{ width: w + '%', background: color, minWidth: w > 0 ? 3 : 0 }} />
      </div>
    </div>
  )
}

/* 설비 탱크 그림 — 공정 현황 카드의 가운데. DCS 화면의 반응기 심볼을 카툰 타운 결(잉크 외곽선 + 파스텔 면)로 그린다:
 *   위아래 경판(둥근 머리) · 재킷(이중벽) · 상부 노즐 · 하부 배출 노즐 · 교반기(모터·축·날개).
 *   props: on = tankFlowData가 준 '지금 이 설비의 배치'(없으면 대기), lane = 설비 코드
 *   액면 = on.level(LT·무게로 낸 %, 없으면 상태로 어림) · **교반 회전 = 교반기 계기 값(agit, RPM)** — 0.5 넘으면 돈다(배치가 없어도),
 *     계기가 없는 설비(합성 반응기·용매제거)는 배치가 돌 때 돈다(현장 2026-10-21: "교반은 교반 tag 켜져 있음 돌아가는 건가?").
 *   충진 탱크(FILL)·부산물 탱크(BYP, 화면명 후류탱크)는 교반기가 없다. 필터(FILTER)는 가운데 여과판. */
// **설비마다 재는 것이 다르다.** 합성 반응기·필터·용매제거에는 레벨 계기(LT %)가 달려 있고
//   (LIH021A·LIH031·LIH051 …), 정제 4단계·충진·부산물은 레벨이 아니라 **무게(kg)** 로 잰다
//   (WIH061·T-H055 …). 그림에 전부 'LT n%' 를 적으면 **없는 계기의 값을 있는 것처럼** 말하게 된다.
const LEVEL_LANES = new Set(['R1_A', 'R1_B', 'R2_A', 'R2_B', 'FILTER', 'DRYER'])
function TankArt({ on, lane, compact, kg, kgLab, idleLevel, agit }) {   // idleLevel = 배치가 없는 탱크의 계기 LT·무게(%) — 비어 보이지 않게 회색 액면으로 · agit = 교반기 RPM(없으면 null)
  const W = 126, H = 84
  const hasAgit = lane !== 'FILL' && lane !== 'BYP'   // 충진 탱크·부산물 탱크(설비3)는 교반기가 없다
  const isFilter = lane === 'FILTER'
  const running = !!on && !on.wip
  const held = !!on && !!on.wip
  const feeding = !!on && /feed/i.test(on.work || '')
  const level = !on ? (idleLevel != null ? idleLevel : 0) : on.level != null ? on.level : held ? 100 : feeding ? Math.max(12, on.stepPct || 0) : 78
  const spin = hasAgit && (agit != null ? agit > 0.5 : !!on)
  const liquid = on ? on.color : (idleLevel != null ? 'var(--mute)' : 'var(--card-2)')
  // 몸통 — 경판 반지름 ry, 직선 구간 by0~by1. 재킷은 몸통을 3px 바깥으로 한 번 더 두른다
  const bx = 26, bw = 60, ry = 9, by0 = 22, by1 = 62, cx = bx + bw / 2   // 탱크를 왼쪽에 붙여 오른쪽 LT 글자와 사이를 둔다
  const body = `M${bx},${by0} A${bw / 2},${ry} 0 0 1 ${bx + bw},${by0} V${by1} A${bw / 2},${ry} 0 0 1 ${bx},${by1} Z`
  const jacket = `M${bx - 3},${by0} A${bw / 2 + 3},${ry + 2} 0 0 1 ${bx + bw + 3},${by0} V${by1} A${bw / 2 + 3},${ry + 2} 0 0 1 ${bx - 3},${by1} Z`
  const lvY = by1 + ry - (by1 + ry - (by0 - ry) - 4) * (level / 100)   // 액면 y — 아래 경판 바닥에서 위 경판 아래까지
  const uid = 'tk' + lane
  // 물결 — 파장 20·진폭 1.5의 사인 곡선을 x0에서 폭 w만큼. bottom을 주면 아래를 닫아 면으로 만든다
  // 액면 — 교반이 도는 동안만 물결이 진다. 멈춘 탱크(대기·충진·설비3)는 잔잔한 수면이라 직선으로 긋는다.
  const wave = (x0, y, w, bottom) => {
    let d = `M${x0},${y}`
    if (spin) { for (let x = x0; x < x0 + w; x += 20) d += ` q5,-3 10,0 t10,0` }
    else d += ` H${x0 + w}`
    return bottom == null ? d : d + ` V${bottom} H${x0} Z`
  }
  return (
    <svg viewBox={`18 0 76 ${H}`} width="100%" style={{ height: compact ? 48 : 58, display: 'block' }} aria-hidden="true">
      <defs><clipPath id={uid}><path d={body} /></clipPath></defs>
      {/* 다리(스커트) */}
      <rect x={bx + 9} y={by1 + 6} width="6" height="9" fill="var(--pewter)" stroke="var(--chart-ink)" strokeWidth="1.5" />
      <rect x={bx + bw - 15} y={by1 + 6} width="6" height="9" fill="var(--pewter)" stroke="var(--chart-ink)" strokeWidth="1.5" />
      {/* 하부 배출 노즐 */}
      <path d={`M${cx},${by1 + ry - 1} v7`} stroke="var(--chart-ink)" strokeWidth="2.2" strokeLinecap="round" />
      <rect x={cx - 5} y={by1 + ry + 4} width="10" height="4" rx="1.5" fill="var(--pewter)" stroke="var(--chart-ink)" strokeWidth="1.4" />
      {/* 재킷(이중벽) — 바깥 윤곽만 얇게 */}
      <path d={jacket} fill="none" stroke="var(--chart-ink)" strokeWidth="1.4" strokeDasharray="0" opacity=".55" />
      {/* 몸통 */}
      <path d={body} fill="var(--card-2)" stroke="var(--chart-ink)" strokeWidth="2.2" strokeLinejoin="round" />
      {/* 액체 — 배치가 없어도 계기 LT 가 있으면 그 높이로(회색·잔잔한 수면) — 비어 있지 않은 탱크를 비어 보이게 그리지 않는다 */}
      {(on || idleLevel != null) && <g clipPath={`url(#${uid})`}>
        {/* 액체 = 물결 윗선을 가진 면. 폭을 몸통의 두 배로 그려 옆으로 흘려도 빈 데가 안 생긴다.
            교반이 돌면(물결이 흐르면) 액이 움직여 보이고, 서 있으면 멈춘다. */}
        <g className={cn('tk-liq', spin && 'on', held && 'slow')}>
          <path d={wave(bx - 60, lvY, bw * 2 + 60, by1 + ry + 4)} fill={liquid} opacity=".9" />
          <path d={wave(bx - 60, lvY, bw * 2 + 60, null)} fill="none" stroke="var(--chart-ink)" strokeWidth="1.1" strokeOpacity=".45" />
        </g>
      </g>}
      {/* 값은 그림 안에 적지 않는다 — 7px 글자는 아무도 못 읽었다. 옆 칸(TankVals)이 12px 로 적는다 */}
      {/* 여과판 */}
      {isFilter && <line x1={bx + 4} y1={(by0 + by1) / 2} x2={bx + bw - 4} y2={(by0 + by1) / 2} stroke="var(--chart-ink)" strokeWidth="1.5" strokeDasharray="3 2.5" opacity=".6" />}
      {/* 상부 노즐 두 개 */}
      <rect x={bx + 10} y={by0 - ry - 4} width="7" height="6" rx="1" fill="var(--pewter)" stroke="var(--chart-ink)" strokeWidth="1.3" />
      <rect x={bx + bw - 17} y={by0 - ry - 4} width="7" height="6" rx="1" fill="var(--pewter)" stroke="var(--chart-ink)" strokeWidth="1.3" />
      {/* 교반기 */}
      {hasAgit && <>
        <rect x={cx - 8} y="1" width="16" height="10" rx="2.5" fill="var(--pewter)" stroke="var(--chart-ink)" strokeWidth="1.6" />
        <line x1={cx} y1="11" x2={cx} y2={by1 - 6} stroke="var(--chart-ink)" strokeWidth="2.4" strokeLinecap="round" />
        <g className={cn('tk-imp', spin && 'on', held && 'slow')} style={{ transformOrigin: `${cx}px ${by1 - 8}px` }}>
          <rect x={cx - 15} y={by1 - 11} width="30" height="5.5" rx="2.5" fill={on ? 'var(--ink-on-tint)' : 'var(--pewter)'} stroke="var(--chart-ink)" strokeWidth="1.4" />
        </g>
      </>}
    </svg>
  )
}

/* 설비 옆 '지금 값'(서버 H.live) — 정제(Pre·1·2·3차)는 **정제기 무게 · 온도 · 유량**, 반응기·필터·용매제거는 **LT · 온도 · 압력**.
 *   진행 중이면 그 구간 곡선의 끝값, 배치가 없으면 계기의 지금 값(수집기 now_tags — 최근 몇 시간 안의 마지막 표본)이다(현장:
 *   "반응기 1B 는 LT 가 떠 있는데 대기로 비어 보인다"). 정의된 계기인데 값이 안 왔으면 '—' — 계기가 없는 것(필터의 온도)과 값이
 *   안 온 것을 가른다. 지어내지 않는다. 본류탱크 무게로 대신 채우던 것은 뺐다(2차정제만 '본류'가 떠서 무엇의 무게인지 헷갈렸다).
 *   수집이 한 시간 넘게 멈춘 값은 흐리게. 글자는 그림 안이 아니라 옆 칸에 12px — 그림 안 7px 는 아무도 못 읽었다. */
const PURIFY_LANES = new Set(['PRE', 'D1', 'D2', 'D3'])
const VAL_ROWS = {
  purify: [['정제기', 'mass', 'kg'], ['온도', 'temp', '℃'], ['유량', 'flow', 'kg/h']],
  level: [['LT', 'level', '%'], ['온도', 'temp', '℃'], ['압력', 'press', '']],
  filter: [['LT', 'level', '%'], ['LT2', 'level2', '%'], ['압력', 'press', '']],
}
function TankVals({ H, lane, fillKg }) {
  const lv = (H && H.live && H.live[lane]) || null
  const vals = (lv && lv.vals) || []
  const fmt = v => Math.abs(v) >= 100 ? Math.round(v).toLocaleString() : String(Math.round(v * 10) / 10)
  const spec = PURIFY_LANES.has(lane) ? VAL_ROWS.purify : lane === 'FILTER' ? VAL_ROWS.filter : LEVEL_LANES.has(lane) ? VAL_ROWS.level : []
  const rows = []
  if (lv) spec.forEach(([lab, key, u]) => {
    const g = vals.find(x => x.key === key) || (key === 'press' ? vals.find(x => x.axis === 'press') : null)
    if (!g) return                                     // 그 설비에 그 계기가 없다 — 줄을 안 만든다
    rows.push([lab, g.v == null ? '—' : fmt(g.v), g.v == null ? '' : (u || g.unit || '')])
  })
  // 충진 탱크 — 계기의 지금 값(곡선 끝값·지금 값·예시 값)이 먼저, 없으면 현재값 캐시(MNTR_VALUE T-H101). 계기 정의는 있는데 값이 안 왔으면 '—'
  if (lane === 'FILL') {
    const g = vals.find(x => x.key === 'mass')
    const v = g && g.v != null ? g.v : (fillKg && fillKg.kg != null ? +fillKg.kg : null)
    if (v != null || g) rows.push(['탱크', v == null ? '—' : fmt(v), v == null ? '' : 'kg'])
  }
  if (!rows.length) return null
  const stale = !!(lv && lv.age_h != null && lv.age_h > 1)
  const tip = !lv ? '현재값 캐시(충진 탱크 무게)'
    : lv.src === 'curve' ? `진행 중 구간 곡선의 끝값 · ${V.withLine(lv.batch, lv.stream)} ·${V.fmtDT(H, lv.at)}${stale ? ` (수집이 ${Math.round(lv.age_h)}시간 전에 멈춘 값)` : ''} — 곡선에 없는 계기는 계기의 지금 값`
    : lv.src === 'now' ? `배치 없음 — 계기의 지금 값(수집 때 읽은 최근 표본)${lv.at != null ? ' · ' + V.fmtDT(H, lv.at) : ''}${stale ? ` (${Math.round(lv.age_h)}시간 전 값)` : ''}`
    : lv.src === 'demo' ? `예시 값 — ${lv.batch || '배치 없음'}(시연 데이터에는 계기 값이 없다)`
    : '계기 값이 아직 안 왔습니다 — 다음 실적 가져오기부터 계기의 지금 값을 적습니다'
  return (
    <div className="tkvals" title={tip}>
      {rows.map(([k, v, u]) => <div key={k} className={cn('tkv', (stale || v === '—') && 'stale')}><span className="tkk">{k}</span><b>{v}</b><i>{u}</i></div>)}
    </div>
  )
}

/* 정제 카드 아래 CUT 판 — 설정값과 지금 탱크에 든 무게를 나란히.
 *
 * 읽는 법: 왼쪽이 **설정값**, 괄호 안이 **(지금 탱크에 든 무게 / 목표)**.
 *   본류 목표는 FEED 에서 설정된 초류·후류를 뺀 값이다 — 그만큼 나와야 정상이다.
 * 계측기가 없는 자리는 **비워 둔다.** Pre정제 초류탱크에는 계량이 아예 없고, Pre정제 정제기·
 * 본류탱크는 아직 수집 목록에 없다 — 0 으로 채우면 '비었다'는 거짓을 말하게 된다.
 * ※ props: t = 서버가 준 그 차수의 탱크·CUT 묶음 */
const cutHas = t => !!(t && t.cut && (t.cut.feed != null || t.cut.lead != null || t.cut.main != null))
function CutPanel({ t }) {
  if (!cutHas(t)) return null
  const c = t.cut
  const mainTarget = (c.feed != null && c.lead != null && c.main != null)
    ? (c.feed - c.lead - c.main) : null
  const n = v => (v == null ? '—' : Math.round(v * 10) / 10)
  const Row = ({ lab, set, tank, target, none }) => (
    <div className="flex items-baseline justify-between gap-1.5">
      <span className="shrink-0 text-muted-foreground">{lab}</span>
      <span className="tabular-nums">
        <b className="text-foreground">{n(set)}</b> kg
        {none ? <span className="ml-1 text-muted-foreground">(계측 없음)</span>
          : <span className="ml-1 text-muted-foreground"
                  title={tank && tank.at ? '잰 시각 ' + tank.at : ''}>
              ({tank && tank.kg != null ? n(tank.kg) : '—'} / {n(target)})
            </span>}
      </span>
    </div>
  )
  return (
    <div className="mt-0.5 rounded-md border border-border bg-[var(--sunk)] px-1.5 py-0.5 text-[10.5px] leading-[1.35]">
      <div className="flex items-baseline justify-between">
        <span className="text-muted-foreground">FEED</span>
        <span className="tabular-nums"><b className="text-foreground">{n(c.feed)}</b> kg</span>
      </div>
      <Row lab="초류" set={c.lead} tank={t.lead} target={c.lead} none={!t.tags || !t.tags.lead} />
      <Row lab="본류" set={c.main} tank={t.main} target={mainTarget} none={!t.tags || !t.tags.main} />
    </div>
  )
}

/* 설비3(가칭) — 부산물 탱크. 정제가 끝날 때마다 쌓이고 발동 기준(B_TRIGGER)을 넘으면 제품B가 자동으로 도는 그 탱크.
 * 공정 흐름의 한 단계가 아니라 잔량을 보는 카드라 화살표 없이 따로 둔다. LT = 잔량 ÷ 발동 기준. */
function ByproductCard({ H, compact }) {
  // 실측이 오면 **그것이 이긴다.** 이 탱크는 정제가 끝날 때마다 후류가 모이는 곳이고, 계량이
  //   붙어 있어 지금 몇 kg 인지 설비가 안다. 계산으로 이어 온 값보다 잰 값이 맞다 —
  //   계산은 기록에 없는 반입·이관을 모른다.
  const meas = H?.tanks && H.tanks.byp
  const kg = meas && meas.kg != null ? +meas.kg : +(H?.tank_now_kg ?? 0)
  const trig = +(H?.b_trigger || 360)
  const pct = Math.max(0, Math.min(100, trig > 0 ? kg / trig * 100 : 0))
  const on = { level: pct, color: V.C.prodB, wip: false }
  const src = H?.tank_src === 'meas' ? '실측 무게' : H?.tank_src === 'tail' ? '계산(후류 합산)' : H?.tank_src === 'demo' ? '예시 값' : '추정'
  return (
    <div className="shrink-0" style={flowCardStyle}>
      <div className="tankcard overflow-hidden rounded-xl border-2 bg-white" style={{ borderColor: V.C.prodB }}>
        {/* 머리 = 지금 든 양(크게) 위 · '후류탱크'(작게) 아래 — 다른 설비 카드의 '배치번호 위 · 설비 이름 아래'와 같은 꼴(현장 2026-10-22: 설비3 → 후류탱크) */}
        <div className={cn('tkh border-b px-2', compact ? 'h-[34px]' : 'h-[42px]')} style={{ borderColor: 'var(--line-soft)' }}
             title={meas && meas.at ? '부산물 탱크 잔량 — 설비가 잰 값 · ' + meas.at : '부산물 탱크 잔량 — 실적으로 이어 계산한 값'}>
          <span className="tkh-in2"><b className="tkh-b">{Math.round(kg).toLocaleString()} kg</b><span className="tkh-n">후류탱크</span></span>
        </div>
        <div className="flex flex-col" style={{ height: compact ? FLOW_BODY_H_C : FLOW_BODY_H }}>
          {/* 그림 줄은 상태 칸 위 남는 높이의 가운데 — 옆 설비 카드와 같은 자리(FlowTank 와 같은 짜임) */}
          <div className="flex min-h-0 flex-1 items-center gap-2 px-2">
            <div className="shrink-0" style={{ width: compact ? 44 : 52 }}><TankArt on={on} lane="BYP" compact={compact} kg={kg} /></div>
            <div className="tkvals" title={H?.tank_src === 'meas' ? 'T-H055 계량값(kg) — LT(%)가 아니라 무게다' : H?.tank_src === 'tail' ? '계량값이 안 와서 정제마다 잰 후류 무게를 더해 계산한 값' : H?.tank_src === 'demo' ? '예시 값 — 시연 데이터에는 계량이 없어 실적으로 이어 계산한 잔량(사내에서는 T-H055 계량값)' : '계량값이 안 와서 평균 적립량으로 어림한 값'}>
              <div className="tkv"><span className="tkk">잔량</span><b>{Math.round(pct)}</b><i>%</i></div>
              <div className="tkv"><span className="tkk" /><i>{src}</i></div>
            </div>
          </div>
          <div className="flex shrink-0 flex-col justify-end" style={{ height: compact ? FLOW_STAT_H_C : FLOW_STAT_H }}>
            <TankGauge pct={pct} color={V.C.prodB} live={false} h={compact ? 28 : 30}
              left={`기준 ${Math.round(trig)} kg`} right={kg >= trig ? '제품B 발동' : `${Math.round(trig - kg)} kg 남음`} />
          </div>
        </div>
      </div>
      {/* 설비 카드가 아래에 두는 '다음 배치' 자리와 같은 높이로 비워 둔다 — 다르면 가운데 정렬에서 옆 카드와 높이가 어긋난다 */}
      {!compact && <div className="mt-1 h-[18px]" />}
    </div>
  )
}

function FlowTank({ H, lane, cell, onTank, compact, cutRow }) {
  const next = cell && cell.next, hist = (cell && cell.hist) || []   // next = 다음 배치, hist = 이 설비를 거친 배치 이력
  // 이 설비의 실측 — 충진 탱크는 무게 하나, 정제기는 CUT 설정값과 초류·본류 탱크 무게
  const TK = H && H.tanks
  const _lv = (H && H.live && H.live[lane]) || null
  const _lval = key => (_lv && (_lv.vals || []).find(g => g.key === key)) || null
  const _fm = lane === 'FILL' ? _lval('mass') : null
  const fillKg = lane !== 'FILL' ? null : (TK && TK.fill && TK.fill.kg != null) ? TK.fill : (_fm && _fm.v != null ? { kg: _fm.v } : null)
  const cut = TK && (TK.purify || []).find(x => x.lane === lane)
  // on = 지금 돌고 있는/대기 중인 배치 — 정제·충진은 탱크 무게로 지금 구간과 % 를 다시 본다(weighOn)
  const on = weighOn(cell && cell.on, lane, cut, fillKg)
  // 지금 값(곡선 끝값)이 있으면 레벨 계기의 LT 로 액면을 그린다 — 없으면 진행률에서 어림한 높이 그대로(충진은 weighOn 이 무게로 정한다)
  const _lt = LEVEL_LANES.has(lane) ? _lval('level') : null
  const onLive = (on && _lt && _lt.v != null) ? { ...on, level: Math.max(0, Math.min(100, _lt.v)) } : on
  // 배치는 없지만 탱크에 무언가 들어 있다 — LT 가 있으면 그 높이, 충진 탱크는 무게(마지막 충진의 꼭대기 무게 대비)로 회색 액면(현장: "LT 는 떠 있는데
  //   비어 보인다" · "충진도 차 있는데 안 찬 것처럼")
  const _fillRef = lane === 'FILL' ? ((H && H.mes_segments) || []).filter(g => g.lane === 'FILL' && g.kg0 > 0).sort((a, b) => b.t0 - a.t0)[0] : null
  const idleLevel = on ? null : (_lt && _lt.v != null) ? Math.max(0, Math.min(100, _lt.v))
    : (fillKg && fillKg.kg > FILL_EMPTY_KG) ? Math.max(8, Math.min(100, 100 * fillKg.kg / Math.max(fillKg.kg, (_fillRef && _fillRef.kg0) || 0))) : null
  const _rpm = _lval('rpm')
  const agit = _rpm && _rpm.v != null ? _rpm.v : null   // 교반기 계기(RPM) — 있으면 그림의 교반이 그 값을 따른다
  // 대기(가동중 아님) 탱크도 과거 배치 이력이 있으면 클릭 가능 → 그 설비를 거친 배치들 그래프 열람
  const clickable = onTank && hist.length > 0
  const openGraph = () => { if (clickable) onTank(hist) }   // 클릭 가능할 때만 그래프 팝업을 연다
  return (
    <div className="shrink-0" style={flowCardStyle}>
      <div onClick={openGraph} className={cn('tankcard overflow-hidden rounded-xl border-2 bg-white transition duration-150', clickable && 'cursor-pointer')} style={{ borderColor: on ? on.color : 'var(--line)' }}>
        {/* 머리 한 줄 = 설비 이름(작게) + 지금 든 배치(크게). 현장: "배치번호를 설비 이름 자리에 같이 — 설비 이름은 작게(자리로 안다)" */}
        {/* 머리 = 지금 든 배치(크게) 위 · 설비 이름(작게) 아래(현장 2026-10-22: "탱크명은 배치넘버 아래 작게"). 배치가 없으면 설비 이름만 */}
        <div className={cn('tkh border-b px-2', compact ? 'h-[34px]' : 'h-[42px]')} style={{ borderColor: 'var(--line-soft)' }} title={V.TANK[lane]}>
          <span className="tkh-in2">{on && <b className="tkh-b">{on.lab}</b>}<span className="tkh-n">{TANK_KR[lane]}</span></span>
        </div>
        {/* 몸통은 높이가 정해져 있다 — 내용이 적은 카드(대기)가 짧아지면 한 줄에 선 카드의 크기가 들쭉날쭉하다(현장: "내용이 없어도
            그 크기 유지 — 옆 카드랑 크기가 달라지면 보기 안 좋다"). 남는 높이는 그림과 진행 막대 사이 여백이 된다. CUT 판이 서는 줄(cutRow)은
            판 자리를 모든 카드 바닥에 같이 둔다 — 판이 없는 카드(충진)도 진행 막대가 옆 카드와 같은 높이에 선다. */}
        <div className="flex flex-col" style={{ height: (compact ? FLOW_BODY_H_C : FLOW_BODY_H) + (cutRow ? FLOW_CUT_H : 0) }}>
          {/* 왼쪽 그림(작은 아이콘 크기로 고정) + 오른쪽 '지금 값'(H.live — 정제기 무게·LT·온도·압력, 곡선이 없으면 현재값 캐시의 무게).
              레벨 계기가 있는 설비는 액면도 그 LT 를 따른다. **아래 상태 칸을 뺀 높이의 가운데에 선다** — 남는 높이가 그림 위아래로 고르게
              나뉜다(배치 이름 줄을 머리로 옮긴 뒤 그 자리만 비어 보였다 — 현장). 상태 칸은 대기 카드도 같은 높이라 그림 줄이 한 줄에 맞는다 */}
          <div className="flex min-h-0 flex-1 items-center gap-2 px-2">
            <div className="shrink-0" style={{ width: compact ? 44 : 52 }}><TankArt on={onLive} lane={lane} compact={compact} idleLevel={idleLevel} agit={agit} /></div>
            <TankVals H={H} lane={lane} fillKg={fillKg} />
          </div>
          <div className="flex shrink-0 flex-col justify-end" style={{ height: compact ? FLOW_STAT_H_C : FLOW_STAT_H }}>
          {on ? <>
            {/* 지금 하는 일 + 그 진행률을 한 줄에(막대가 이 줄의 그림). 다음 설비가 막혀 서 있는 배치면 노란 WIP 표시 */}
            <div className={cn('px-2', compact ? 'pb-1' : 'pb-1.5')}
                 title={on.byWeight ? (lane === 'FILL' ? '충진 탱크 무게로 낸 진행 — 꼭대기 무게에서 줄어든 만큼' : '탱크 무게로 낸 진행 — 본류는 본류탱크 ÷ 본류 목표, 초류는 초류탱크 ÷ 초류 설정')
                   : on.seg ? '구간 표(판정 DB)의 지금 구간 — 진행은 머문 시간 ÷ 설계 시간' : undefined}>
              <div className="flex items-center gap-1.5 text-[12px] font-bold leading-tight text-slate-700">{on.wip && <span className="rounded bg-amber-100 px-1 text-[9px] font-bold text-amber-700">WIP</span>}
                <span className="min-w-0 flex-1 truncate">{on.work}</span><span className="shrink-0 tabular-nums text-slate-500">{on.stepPct}%</span></div>
              <div className="mt-1 h-[7px] w-full overflow-hidden rounded-full" style={{ background: 'var(--line-soft)' }}>
                <div className={cn('h-full rounded-full', !on.wip && 'flow-run')} style={{ width: Math.max(0, Math.min(100, on.stepPct || 0)) + '%', background: on.color, minWidth: on.stepPct > 0 ? 3 : 0 }} />
              </div>
            </div>
            {/* 배치 전체 진행 — 막혀 있는 배치면 '대기', 정상 진행이면 '전체 N%'와 끝나는 시각 */}
            <TankGauge pct={on.pct} color={on.color} live={!on.wip} h={compact ? 28 : 30}
              left={`${on.wip ? '대기' : '전체'} ${on.pct}%`}
              right={on.wip ? '다음탱크 대기' : '~' + V.fmtDT(H, on.endH).replace(/\([^)]*\)\s?/, ' ')} />
          </> : <div className={cn('flex flex-1 items-center justify-center font-semibold text-slate-400', compact ? 'text-[12px]' : 'text-[13px]')}>대기</div>}
          </div>
          {cutRow && <div className="shrink-0 px-1.5" style={{ height: FLOW_CUT_H }}><CutPanel t={cut} /></div>}
        </div>
      </div>
      {/* 작업지시서(compact)에서는 이 줄을 접는다 — 옆의 시간축 간트와 작업 순서 표가 이미
          같은 것을 보여 주므로, 그 자리를 설비 카드를 키우는 데 쓰는 편이 낫다 */}
      {!compact && <div className="mt-1 flex h-[18px] items-center justify-center gap-1.5 px-0.5 text-[11.5px] leading-none" title={next ? `${next.lab} · ${V.fmtDT(H, next.t)} 시작` : undefined}>
        {/* 카드 아래 = 앞으로 48시간 안에 이 설비에 들어올 배치. 없으면 **아무것도 적지 않는다** —
            '다음 배치 없음'은 무엇이 없다는 건지(영영 없다는 건지, 48시간 안에 없다는 건지)
            읽는 사람이 알 수 없고, 빈 줄이 설비 수만큼 늘어서면 그것대로 소음이다.
            자리(높이)는 그대로 둬야 카드 아래 끝이 서로 맞는다. */}
        {next && <>
          <b className="min-w-0 truncate text-[12px] text-slate-800">{next.lab}</b>
          <span className="shrink-0 tabular-nums text-slate-500">{V.fmtDT(H, next.t).replace(/\([^)]*\)\s?/, ' ')} 시작</span>
        </>}
      </div>}
    </div>
  )
}
/* 설비(탱크) 카드를 화살표로 이어붙인 흐름도 전체 — 생산관리 탭 '가동 중 설비' 카드와
 * 작업지시서 모달에서 공용으로 쓴다. flow는 tankFlowData()가 만든 설비별 현재 상태. */
function TankFlowBoard({ H, flow, onTank, compact }) {   // props: flow = 설비별 현재 상태(tankFlowData 결과), onTank = 설비 카드 클릭 시 할 일, compact = 카드 세로를 줄인 모드
  const pur = (H && H.tanks && H.tanks.purify) || []
  const cutRow = !compact && ['PRE', 'D1', 'D2', 'D3'].some(l => cutHas(pur.find(x => x.lane === l)))   // 정제 줄에 CUT 판이 한 장이라도 서나
  const T = (lane, cr = false) => <FlowTank H={H} lane={lane} cell={flow[lane]} onTank={onTank} compact={compact} cutRow={cr} />   // 설비 카드 한 장(lane = 설비 이름, cr = CUT 판 자리를 둘 줄)
  return (
    // 줄 이름('합성 → Filter → 용매제거' · '정제 → 충진')은 뺐다 — 화살표와 설비 이름이 흐름을 말하고, 두 줄(약 50px)만큼
    //   카드가 커진다(현장: "탱크 카드는 크게, 한 화면에 다")
    <div className="space-y-2.5">
      <div>
        <div className="flex w-max items-center gap-2 pl-0.5 pr-2 pt-1">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">{T('R1_A')}<FlowArrow />{T('R2_A')}</div>
            <div className="flex items-center gap-2">{T('R1_B')}<FlowArrow />{T('R2_B')}</div>
          </div>
          <FlowArrow />{T('FILTER')}<FlowArrow />{T('DRYER')}
          {/* 설비3(부산물 탱크 잔량) — 흐름의 한 단계가 아니라 화살표 없이 공정4 오른쪽 빈 자리에 둔다 */}
          <div className="invisible"><FlowArrow /></div><ByproductCard H={H} compact={compact} />
        </div>
      </div>
      <div>
        <div className="flex w-max items-center gap-2 pl-0.5 pr-2 pb-1">
          {T('PRE', cutRow)}<FlowArrow />{T('D1', cutRow)}<FlowArrow />{T('D2', cutRow)}<FlowArrow />{T('D3', cutRow)}<FlowArrow />{T('FILL', cutRow)}
        </div>
      </div>
    </div>
  )
}

const WO_NOTE_KEY = 'fp_wo_note'
// 처음 보여줄 예시 지시사항 — 맨 윗줄에 오늘 날짜를 찍어 '언제 내린 지시인지'가 글 안에 남게 한다
const woNoteDefault = () => V.mk(`• 명일 고객사 방문 예정 — 현장 정리정돈 및 라벨 정비 진행\n• 반응기2 B 압력계 점검 요청 (계장팀 협조)\n• 야간 충진 작업 시 안전관리자 입회 필수\n• SV-90 드럼 잔량 확인 후 부족 시 익일 발주 요청`)
// 흐름도 배율 한계. 아래를 0.6 까지 열어 두면 탱크 카드가 읽기 어려울 만큼 작아진다 —
//   Time table 이 세로를 덜 먹게 고친 뒤로는 그만큼 줄일 일이 없으므로 하한을 올린다.
const WO_NOTE_MIN = 132, WO_NOTE_MIN_LOW = 76   // 지시 사항 입력칸 최소 높이 — 평소 · 흐름도가 최소 배율에 닿은 낮은 화면
const WO_ZOOM_MAX = 1.15, WO_ZOOM_MIN = 0.82   // 흐름도 배율 한계 — 위로 열어 두면 자동 맞춤이 왼쪽
//   칸을 키워 오른쪽 간트를 먹는다(세로만 보고 줄이므로). 아래는 이보다 작으면 글씨를 못 읽는 선.
// ════════ [25] 작업지시서 모달 — 헤더 '작업지시서' 버튼이 여는 인쇄용 팝업 ════════
/* 오늘 밤~내일 아침(다음 영업일 오전 9시)까지 예정된 작업을 시간순 표로 뽑아 인쇄할 수 있게 보여준다.
 * 위쪽엔 TankFlowBoard 축소판, 아래엔 작업 순서 표, 맨 아래엔 편집 가능한 지시사항 메모가 있다. */
function WorkOrder({ H, S, onClose }) {   // props: H = 서버 데이터 전체, S = 저장된 생산계획, onClose = 닫기
  // 지시사항도 저장할 때마다 서버에 한 건씩 쌓인다 — '언제 무슨 지시를 내렸는지'가 남아야 한다
  const [log, setLog] = useState([])              // 지시사항 이력(최신이 앞)
  const [draft, setDraft] = useState('')          // 지금 입력칸에 들어 있는 글(입력칸은 늘 열려 있다)
  const [dirty, setDirty] = useState(false)       // 마지막 저장 이후 손을 댔는지
  const [openLog, setOpenLog] = useState(false)   // 지난 지시 목록을 펼쳤는지
  // 지시 날짜 — 오늘이 기본값. 어제 내린 지시를 뒤늦게 적는 경우가 있어 달력으로 바꿀 수 있게 둔다
  const [noteDate, setNoteDate] = useState(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` })
  const noteDefault = H && H.hide_demo ? '' : woNoteDefault()   // 사내 실적이면 예시 지시 글 없이 빈 칸으로 시작
  useEffect(() => { getMemo(WO_NOTE_KEY).then(j => { const rs = j.rows || []
    setLog(rs); setDraft(rs.length ? rs[0].text : noteDefault); setDirty(false) }).catch(() => {}) }, [noteDefault])
  // Time table 이 들어갈 칸의 실제 폭 — 그림의 viewBox 폭으로 그대로 넘긴다(배율 1).
  //   상수로 두면 넓은 화면에서 글자까지 통째로 커지고 좁은 화면에서는 안 읽힌다.
  const ttBox = useRef(null)
  const [ttW, setTtW] = useState(430)
  useLayoutEffect(() => {
    const el = ttBox.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const f = () => { const w = el.clientWidth - 18   // px-2 좌우 여백
      if (w > 120) setTtW(v => (Math.abs(v - w) > 2 ? Math.round(w) : v)) }
    f()
    const ro = new ResizeObserver(f); ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // 흐름도 배율 — 지시서는 열자마자 흐름도·작업 순서·지시사항이 한 화면에 다 보여야 한다.
  //   화면 높이는 사람마다 다르므로 상수로 어림잡지 않고, 그려진 뒤 '남는 높이'를 재서 넘치는 만큼만 줄인다(한두 번에 수렴).
  const [fz, setFz] = useState(WO_ZOOM_MAX)
  // 지시 기간 — null이면 기본값(지금 → 다음 영업일 오전 9시)을 쓴다. 조를 어떻게 짜느냐에 따라
  //   보고 싶은 구간이 달라서(야간 인수인계용/주간 하루치) 사람이 직접 정할 수 있어야 한다.
  const [win, setWin] = useState(null)
  const flowRef = useRef(null)
  // 지시 사항 입력칸의 최소 높이 — 평소 132px. 흐름도가 최소 배율에 닿고도 넘치는 낮은 화면에서만 세 줄 남짓(76px)까지 줄인다
  //   (현장 2026-10-21: 1820×795 화면에서 왼쪽 열이 넘쳐 "지시사항에 텍스트가 넘쳐 있음")
  const [taMin, setTaMin] = useState(WO_NOTE_MIN)
  const noteRef = useRef(null)
  useLayoutEffect(() => { const el = flowRef.current, col = el && el.parentElement; if (!col) return
    // over = 왼쪽 열에서 넘쳐 잘린 높이 — 지시 사항 카드 안에서 넘친 것도 센다(카드가 줄어 입력칸이 카드 아래 테두리를 덮는다) · cur = 지금 배율로 그려진 높이
    const nt = noteRef.current, ta = nt && nt.querySelector('textarea')
    const cramp = ta ? ta.getBoundingClientRect().bottom + parseFloat(getComputedStyle(nt).paddingBottom || 0) - nt.getBoundingClientRect().bottom + 1 : 0
    const over = Math.max(col.scrollHeight - col.clientHeight, cramp), cur = el.getBoundingClientRect().height
    if (over <= 2 || cur <= 0) return                                      // 안 잘리면 그대로 둔다(넘친 만큼만 줄이므로 한두 번에 딱 맞는다)
    const next = Math.max(WO_ZOOM_MIN, fz * Math.max(0, cur - over) / cur)
    if (next < fz - 0.005) { setFz(next); return }
    if (taMin > WO_NOTE_MIN_LOW) setTaMin(Math.max(WO_NOTE_MIN_LOW, taMin - over)) })
  useEffect(() => { const f = () => { setFz(WO_ZOOM_MAX); setTaMin(WO_NOTE_MIN) }; window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [])   // 창 크기가 바뀌면 최대 배율부터 다시 맞춘다
  const cur = log.length ? log[0] : null           // 가장 최근에 저장한 기록
  const saveNote = () => { addMemo(WO_NOTE_KEY, draft).then(j => { setLog(j.rows || []); setDirty(false) }) }
  if (!S) return null   // 저장된 계획이 없으면 지시서를 만들 수 없다
  const now = new Date(); const end = new Date(now); end.setDate(end.getDate() + 1); end.setHours(9, 0, 0, 0)   // 기본 종료 = 내일 오전 9시
  while (end.getDay() === 0 || end.getDay() === 6) end.setDate(end.getDate() + 1)   // 끝나는 날이 토·일이면 다음 평일까지 미룬다
  const sMs = V.startMs(H), nH = (Date.now() - sMs) / 3600000   // nH = 지금이 스케줄 시작점에서 몇 시간째인지
  const dtIn = h => { const d = V.dateAt(H, h), z = n => String(n).padStart(2, '0')   // datetime-local 입력칸이 쓰는 글자꼴
    return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}` }
  const hOf = v => (new Date(v).getTime() - sMs) / 3600000
  const def = { s: dtIn(nH), e: dtIn((end.getTime() - sMs) / 3600000) }
  const w = win || def
  // 끝이 시작보다 앞서면 그리는 쪽이 전부 깨진다 — 최소 1시간은 벌려 둔다
  const wS = hOf(w.s), eH = Math.max(wS + 1, hOf(w.e))
  const COND = COND_TXT   // 정제 스텝에 붙는 작업 조건 문구(마스킹이 닿게 모듈 상수로 둔다)
  const subList = lane => lane.indexOf('R1') === 0 ? V.SUBSTEPS.R1 : lane.indexOf('R2') === 0 ? V.SUBSTEPS.R2 : null   // 합성 설비만 세부 스텝 목록이 있다(정제·충진은 없음)
  // 진행 중 배치는 hist_actual(현재 단계) + S.fwd carry(그 배치의 '다음 단계들'), 신규 배치는 fwd non-carry.
  //   carry를 포함해야 진행중 배치의 다음 단계(예: 제품 B-15 오늘밤 2차정제 시작)가 작업 순서에 들어온다.
  const woBlocks = (H.hist_actual || []).concat(S.fwd || [])   // 실적 + 계획을 이어붙인 전체 설비 점유 기록(b = 기록 1건 = 간트 막대 하나)
  let evs = []   // evs = 지시서에 넣을 작업 항목들
  woBlocks.forEach(b => { if (b.end <= wS || b.start >= eH) return   // 지시 기간 밖에서 끝나거나 시작하는 것은 제외
    // 라인(A/B)을 이름에 붙인다 — 합성은 설비 이름에서, 여과·용제제거·Pre정제는 설비가 한 대라
    //   기록의 stream에서 뽑는다. 안 붙이면 같은 배치의 A분·B분이 같은 이름·같은 설비·같은 작업이
    //   되어 아래 중복 제거가 **B라인 행을 통째로 지워 버린다**(간트에서도 두 막대가 겹친다).
    const lab = V.isRec(b) ? '제품 B-' + V.pnum(b) : b.kind === 'maint' ? 'Event'
      : (V.bNo(b.batch) + V.streamSuffix(b))   // 화면에 쓸 이름 — 제품B 도 번호까지(달력·공정 현황과 같은 표기. 번호가 없으면 아래 중복 제거가 다른 배치를 지운다)
    const col = V.isRec(b) ? V.C.prodB : b.kind === 'maint' ? V.C.maint : V.C.accent   // 간트 막대 색 — 생산계획 간트와 같은 규칙
    const ss = subList(b.lane)   // ss = 이 설비의 세부 스텝 목록(없으면 null)
    if (ss && b.kind !== 'maint') { const des = ss.reduce((x, c) => x + c[1], 0), sc = (b.end - b.start) / des; let acc = b.start   // 합성 설비면 세부 스텝별로 쪼개 넣는다. des = 비중 합, sc = 실제 시간 배율
      ss.forEach(([nm, hh]) => { const s0 = acc, s1 = acc + hh * sc; acc = s1; if (s1 > wS && s0 < eH) evs.push({ t: s0, e: s1, lane: b.lane, lab, color: col, work: V.STEPNM[b.lane] + ' · ' + nm, ongoing: s0 <= nH && nH < s1, cond: '' }) }) }   // nm = 세부 스텝 이름. 기간에 걸치는 것만 담는다
    else evs.push({ t: b.start, e: b.end, lane: b.lane, lab, color: col, work: (V.STEPNM[b.lane] || b.lane) + (b.kind === 'maint' ? ' (Event)' : ' 시작'), ongoing: b.start <= nH && nH < b.end, cond: COND[b.lane] || '' }) })   // 세부 스텝이 없는 설비는 통째로 한 줄
  evs.sort((a, b) => a.t - b.t)   // 시간 순으로 정렬
  // hist_actual과 carry가 같은 (배치·설비·단계)를 겹쳐 넣을 수 있어 중복 제거(가장 이른 것 유지)
  { const seen = new Set(); evs = evs.filter(e => { const k = e.lab + '|' + e.lane + '|' + e.work; if (seen.has(k)) return false; seen.add(k); return true }) }   // k = 배치+설비+작업을 이어붙인 고유 표시. 이미 본 것이면 버린다
  return (
    <div className="mask" onClick={e => { if (e.target.className === 'mask') onClose() }}>
      <div className="modal wo-modal" style={{ maxWidth: 1900, height: 'calc(100vh - 48px)', maxHeight: 'none' }}>{/* 지시서는 위쪽까지 써서 지시 사항 입력칸을 크게 둔다 */}
        <div className="mhead"><div><span className="t">작업 지시서</span></div>
          <div><button className="btn sm" onClick={() => window.print()}><Printer className="inline size-3.5 shrink-0 align-[-0.15em]" aria-hidden="true" />인쇄</button> <button className="x" onClick={onClose}>×</button></div></div>
        <div className="mbody flex flex-col">
          {/* 왼쪽 = 기간·요약 + 공정 흐름도, 오른쪽 = 작업 순서 표.
              기간·요약을 왼쪽 열 안에 두어야 오른쪽 표의 머리가 그 줄과 같은 높이에서 시작한다.
              행 높이는 '왼쪽 열(설비 박스)'이 정한다 — 오른쪽 표는 absolute라 높이 계산에 끼어들지 않는다.
              그래서 작업이 아무리 많아도 표는 설비 박스 아래끝에서 멈추고, 그 안에서만 스크롤된다.
              (flex-1로 늘리면 표가 화면 끝까지 자라 아래 지시사항이 밀려나 안 보인다) */}
          <div className="flex min-h-0 flex-1 items-stretch gap-4">
            <div className="flex min-h-0 shrink-0 flex-col overflow-auto">{/* 왼쪽 열 = 흐름도 + 지시 사항. 오른쪽 작업 순서는 이 열의 높이까지 내려온다 */}
              {/* 기간 선택은 오른쪽 Time table 제목 옆으로 옮겼다 — 왼쪽은 설비 카드만 두고
                  세로 자리를 전부 카드와 지시사항에 준다 */}
              {/* 흐름도는 zoom으로 줄여 모달 안에 잘림 없이 넣는다(화면 높이에 따라 배율이 조금씩 달라진다) */}
              <div ref={flowRef} style={{ zoom: fz }}><TankFlowBoard H={H} flow={tankFlowData(H, S, nH, eH)} compact /></div>
          <div ref={noteRef} className="tile mt-3 flex min-h-0 flex-1 flex-col rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="mb-2 flex items-center justify-between">
              {/* 오늘 날짜를 제목 옆에 띄워 둔다 — 지시서를 연 날이 곧 지시 날짜 */}
              <div className="flex items-center gap-2 text-[13px] font-bold text-slate-700"><NotebookPen className="inline size-3.5 shrink-0 align-[-0.15em]" aria-hidden="true" /> 지시 사항
                {/* 날짜를 바꾸면 본문 첫 줄의 [날짜]도 같이 고친다 — 저장되는 글 안에 날짜가 남아야 한다 */}
                <input type="date" value={noteDate} onChange={e => { const v = e.target.value; setNoteDate(v)
                  const d = new Date(v + 'T00:00:00')
                  // 지난 기록을 불러오면 본문 첫 줄에 [날짜]가 남아 있을 수 있다 — 그때만 같이 고친다(기본 문구에는 날짜가 없다)
                  if (!isNaN(d)) setDraft(t => /^\[[^\]]*\]/.test(t) ? t.replace(/^\[[^\]]*\]/, `[${todayStr(d)}]`) : t)
                  setDirty(true) }}
                  style={{ width: 148, padding: '3px 8px' }}
                  className="rounded-md border border-slate-200 bg-white text-[11.5px] font-semibold text-slate-600" />
                {/* 저장된 기록이 있을 때만 '지난 지시' 열기 단추 */}
                {log.length > 0 && <button onClick={() => setOpenLog(v => !v)} className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-500 ring-1 ring-slate-200 hover:bg-slate-50">기록 {log.length}건 {openLog ? '▲' : '▼'}</button>}</div>
              {/* 저장은 늘 눌러 둘 수 있게 — 손댄 뒤에만 진하게 */}
              <button onClick={saveNote} className={cn('rounded-lg px-3 py-1.5 text-[12px] font-bold text-white', dirty ? 'bg-primary-600 hover:bg-primary-700' : 'bg-slate-300 hover:bg-slate-400')}>저장</button>
            </div>
            {/* 입력칸은 늘 열어 둔다 — 지시를 적고 바로 저장하는 화면이라 '수정' 단계가 한 번 더 있으면 기록을 안 남기게 된다 */}
            {/* 최소 높이(taMin)는 위 맞춤이 정한다 — 남는 세로는 flex-1 로 이 칸이 받는다 */}
            <textarea value={draft} onChange={e => { setDraft(e.target.value); setDirty(true) }} rows={3} style={{ minHeight: taMin }} className="w-full flex-1 rounded-lg border border-slate-200 bg-white p-2.5 text-[13px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-primary-500" placeholder="지시사항" />
            {/* 지난 지시 — 저장할 때마다 한 건씩 쌓인 기록(m = 기록 1건) */}
            {openLog && <div className="mt-2 max-h-44 overflow-auto rounded-lg border border-slate-200 bg-white p-2">
              {log.map((m, i) => (
                <div key={i} className="border-b border-slate-100 py-1.5 last:border-0">
                  <div className="flex items-center gap-2"><div className="text-[11px] font-semibold text-slate-400">{m.ts}</div>
                    <button onClick={() => { setDraft(m.text); setDirty(true) }} className="text-[10.5px] text-primary-600 hover:underline">불러오기</button></div>
                  <div className="whitespace-pre-wrap text-[12px] leading-snug text-slate-600">{m.text}</div>
                </div>))}
            </div>}
            {/* 저장한 적이 있을 때만 최종 저장 시각 표시 */}
            {cur && <div className="mt-2 text-[12px] text-slate-500">최종 저장 · 담당 엔지니어 {cur.ts} · 기록 {log.length}건{dirty ? ' · 저장 안 된 변경 있음' : ''}</div>}
          </div>
            </div>
            {/* 작업 순서 — 현재 진행 단계 + 이어질(다음) 단계까지 시간순 */}
            <div className="relative min-w-0 flex-1">
            <div className="wo-side absolute inset-0 flex flex-col">
            {/* 표와 같은 목록을 간트로 한 번 더 — 표는 '언제 무엇을'에, 간트는 '무엇이 무엇과
                겹치는지'에 답한다. 어느 설비가 비는지·어디가 몰리는지는 시간축 위에서만 보인다. */}
            {evs.length > 0 && <div className="mb-2 shrink-0">
              <div className="mb-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12.5px] font-bold text-slate-700">Time table
                <input type="datetime-local" value={w.s} onChange={ev => setWin({ ...w, s: ev.target.value })}
                  className="rounded border border-slate-200 bg-white px-1 py-0 text-[10.5px] font-semibold text-slate-600" />
                <span className="font-normal text-slate-400">→</span>
                <input type="datetime-local" value={w.e} onChange={ev => setWin({ ...w, e: ev.target.value })}
                  className="rounded border border-slate-200 bg-white px-1 py-0 text-[10.5px] font-semibold text-slate-600" />
                {win && <button onClick={() => setWin(null)} className="rounded-md bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-500 ring-1 ring-slate-200 hover:bg-slate-50">기본값</button>}
              </div>
              {/* 칸 폭을 재서 넘긴다 — 안 넘기면 넓은 화면에서 글자까지 통째로 커진다(위 woGantt 주석) */}
              <div ref={ttBox} className="tile rounded-xl border border-slate-200 bg-white px-2 py-1">
                <Html html={V.woGantt(H, evs, wS, eH, { now: nH, w: ttW })} /></div>
              {/* 색이 무엇을 뜻하는지는 적어 둔다 — 진한/연한의 차이는 보면 알지만 무엇의 차이인지는 알 수 없다 */}
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10.5px] text-slate-500">
                <span className="flex items-center gap-1"><i className="inline-block h-2 w-3 rounded-sm" style={{ background: V.C.accent }} />진행 중</span>
                <span className="flex items-center gap-1"><i className="inline-block h-2 w-3 rounded-sm" style={{ background: V.C.accent, opacity: 0.42 }} />예정</span>
                <span className="flex items-center gap-1"><i className="inline-block h-2 w-3 rounded-sm" style={{ background: V.C.prodB }} />제품 B</span>
                <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-0.5" style={{ background: V.C.warn }} />현재 시각</span>
              </div>
            </div>}
            <div className="mb-1.5 flex items-center gap-2 text-[12.5px] font-bold text-slate-700"><ListOrdered className="inline size-3.5 shrink-0 align-[-0.15em]" aria-hidden="true" /> 작업 순서 <span className="font-normal text-slate-400">{evs.length}건</span></div>
            {/* 이 기간에 할 일이 없으면 안내문, 있으면 시간순 표 */}
            {evs.length === 0 ? <div className="rounded-lg border border-slate-200 bg-slate-50 py-3 text-center text-[12.5px] text-slate-400">해당 구간에 예정된 작업 없음</div>
              : <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-slate-200">
                {/* 표는 작게 — 같은 목록을 위 간트가 이미 보여 준다. 여기서는 시각·설비·작업을 확인만 한다 */}
                <table className="w-full text-[11.5px]">
                  <thead className="sticky top-0 bg-slate-50 text-slate-600"><tr><th className="px-2 py-1 text-left font-semibold">시각</th><th className="px-1.5 text-left font-semibold">설비</th><th className="px-1.5 text-left font-semibold">BATCH NO</th><th className="px-1.5 text-left font-semibold">작업(단계)</th><th className="px-2 text-center font-semibold">상태</th></tr></thead>
                  <tbody>
                    {/* 작업을 한 줄씩(e = 작업 1건). 지금 진행 중인 줄은 파란 배경으로 강조 */}
                    {evs.map((e, i) => (
                      <tr key={i} className={cn('border-t border-slate-100', e.ongoing ? 'bg-primary-50/70' : 'hover:bg-slate-50')}>
                        <td className="whitespace-nowrap px-2 py-0.5 font-medium tabular-nums text-slate-600">{V.fmtDT(H, e.t).replace(/\([^)]*\)\s?/, ' ')}</td>
                        <td className="px-1.5 font-semibold text-slate-700">{TANK_KR[e.lane] || e.lane}</td>
                        <td className="px-1.5 font-semibold text-slate-800">{e.lab}</td>
                        <td className="px-1.5 text-slate-700">{e.work}</td>
                        {/* 지금 하고 있는 일이면 '진행중' 배지, 아직이면 회색 '예정' */}
                        <td className="px-2 text-center">{e.ongoing ? <span className="rounded-full bg-primary-600 px-1.5 py-0.5 text-[10.5px] font-bold text-white">진행중</span> : <span className="text-[11px] font-semibold text-slate-500">예정</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>}
            </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// ════════ [26] 원재료 상세 모달 — 원재료 재고 탭에서 원재료 이름을 클릭하면 뜨는 팝업 ════════
/* 원재료 하나(mat)의 입출고 등록·이력, 공병(빈 용기) 관리, 재고 추이, MSDS(안전정보)를 서브탭 4개로 보여준다.
 * 입고 등록(whTxn)·안전재고 기준 수정(whLimit)도 여기서 서버에 반영한다. */
// props: mat = 클릭한 원재료 1종, onUpdate = 재고가 바뀌면 화면에 반영, onClose = 닫기
function MaterialModal({ H, mat, onUpdate, onClose }) {
  const [sub, setSub] = useState('io')          // 서브탭(입출고 / 공병 / 재고 추이 / MSDS)
  const [showSet, setShowSet] = useState(false) // '기준 수정' 입력줄이 펼쳐져 있는지
  const [ioPage, setIoPage] = useState(0)       // 입출고 표에서 보고 있는 쪽 번호(0부터)
  const [ioSize, setIoSize] = useState(10)     // 한 쪽에 몇 건씩 볼지
  const [busy, setBusy] = useState(false)       // 서버에 저장 중인지
  const todayISO = new Date(V.startMs(H) + H.today_h * 3600000).toISOString().slice(0, 10)   // 오늘 날짜를 'YYYY-MM-DD' 형태로
  const [f, setF] = useState({ brand: '', qty: '', date: todayISO, lot: '', note: '' })   // f = 입고 등록 입력폼 내용
  const [lim, setLim] = useState({ safety: '', warn: '', lead: '' })   // 안전재고·주의재고·납기 수정 입력값
  // 공병 = 출고(소비)된 용기가 자동으로 공병으로. 반출하면 그 공병(Lot)을 반출일과 함께 기록(이 기기 저장).
  const [boOutMap, setBoOutMap] = useState({})     // { bottleId: 반출일 }
  const [boDate, setBoDate] = useState(todayISO)    // 반출일 기본=접속일
  // 다른 원재료를 열 때마다 그 원재료의 공병 반출 기록을 브라우저에서 다시 읽어온다(형식이 이상하면 빈 값으로)
  useEffect(() => { if (!mat) return; let p = {}; try { const j = JSON.parse(localStorage.getItem('fp_boOut_' + mat.id) || '{}'); if (j && typeof j === 'object' && !Array.isArray(j)) p = j } catch { p = {} } setBoOutMap(p); setBoDate(todayISO) }, [mat && mat.id, todayISO])
  useEffect(() => { setIoPage(0) }, [mat && mat.id])   // 다른 원재료를 열면 첫 쪽부터. 아래 `if (!mat)`보다 위여야 한다 — 훅은 매 렌더 같은 개수로 불려야 하므로
  const markBottleOut = id => { const next = { ...boOutMap, [id]: boDate }; setBoOutMap(next); localStorage.setItem('fp_boOut_' + mat.id, JSON.stringify(next)) }   // 공병 하나를 '반출됨'으로 기록
  const unmarkBottleOut = id => { const next = { ...boOutMap }; delete next[id]; setBoOutMap(next); localStorage.setItem('fp_boOut_' + mat.id, JSON.stringify(next)) }   // 반출 기록 취소
  if (!mat) return null   // 원재료가 안 넘어왔으면 아무것도 안 그림
  const dot = DOTC[mat.light]   // 이 원재료의 신호등 색
  const ltxt = mat.light === 'red' ? '부족' : mat.light === 'amber' ? '주의' : '충분'   // 신호등을 말로
  // '입고' 버튼 — 서버에 입고를 등록하고, 돌아온 새 재고를 화면에 반영한다
  const submitIn = () => {
    if (!(+f.qty > 0)) { alert('수량 입력 필요'); return }   // 수량이 없으면 등록하지 않는다
    setBusy(true)
    whTxn({ mat: mat.name, brand: f.brand || mat.all_brands[0], type: '입고', qty: f.qty, date: f.date, lot: f.lot, note: f.note || '수동입고' })   // 제조사를 안 골랐으면 첫 번째 제조사로
      .then(j => { if (j.ok) { onUpdate(j.wh); setF({ ...f, qty: '', lot: '', note: '' }) } setBusy(false) }).catch(() => setBusy(false))   // 성공하면 입력칸을 비운다
  }
  // 안전재고·주의재고·납기 기준 저장 — 실제로 적은 항목만 서버에 보낸다
  const saveLim = () => {
    const p = { mat: mat.id }; if (lim.safety !== '') p.safety = lim.safety; if (lim.warn !== '') p.warn = lim.warn; if (lim.lead !== '') p.lead = lim.lead
    setBusy(true); whLimit(p).then(j => { if (j.ok) onUpdate(j.wh); setShowSet(false); setBusy(false) }).catch(() => setBusy(false))
  }
  const ioPages = Math.max(1, Math.ceil((mat.txns || []).length / ioSize))   // 전체 쪽 수
  const SUBS = [['io', '입출고'], ['bottle', '공병'], ['trend', '재고 추이'], ['msds', 'MSDS']]   // Lot별 수입검사(IQC)는 품질 데이터 탭에 있어 여기 두면 같은 표가 두 곳에 생긴다
  return (
    <div className="mask" onClick={e => { if (e.target.className === 'mask') onClose() }}>
      <div className="modal" style={{ maxWidth: 760 }}>
        <div className="mhead">
          <div><span className="t"><span className="dot" style={{ background: dot, width: 13, height: 13 }} />{mat.name}</span>
            <div style={{ fontSize: 12.5, color: 'var(--pewter)', marginTop: 4 }}>{mat.loc} · 현재고 <b style={{ color: dot }}>{mat.stock.toLocaleString()} {mat.unit}</b> ({ltxt}) · 주의 {mat.warn.toLocaleString()} 미만 · 안전재고 {mat.safety.toLocaleString()} 미만 · 약 {mat.days}일분</div>
            {/* 발주 계산 결과가 있을 때만. 이미 늦었으면 빨간 글씨로 강조 */}
            {mat.reorder && <div style={{ fontSize: 12, color: mat.reorder.order_urgent ? 'var(--bad)' : 'var(--pewter)', marginTop: 3, fontWeight: mat.reorder.order_urgent ? 600 : 400 }}>
              발주: {mat.reorder.order_urgent ? <><SigDot c="red" />발주 필요(납기 초과)</> : `${mat.reorder.order_in_days}일 내(~${mat.reorder.order_by})`} · 납기 {mat.reorder.lead}일 · 재주문점 {mat.reorder.rop.toLocaleString()} {mat.unit}</div>}
            <button className="btn sm" style={{ marginTop: 7 }} onClick={() => { setLim({ safety: mat.safety, warn: mat.warn, lead: mat.reorder ? mat.reorder.lead : '' }); setShowSet(s => !s) }}><SettingsIcon className="inline size-3.5 shrink-0 align-[-0.15em]" aria-hidden="true" />안전·주의·납기 기준 수정</button></div>
          <button className="x" onClick={onClose}>×</button>
        </div>
        {/* ⚙ 버튼을 눌렀을 때만 기준 수정 입력줄이 펼쳐진다 */}
        {showSet && <div style={{ margin: '14px 22px 0', padding: 12, background: 'var(--ash)', borderRadius: 8 }}>
          <div className="row">
            <label>안전재고(빨강) <input type="number" value={lim.safety} onChange={e => setLim({ ...lim, safety: e.target.value })} /></label>
            <label>주의재고(노랑) <input type="number" value={lim.warn} onChange={e => setLim({ ...lim, warn: e.target.value })} /></label>
            <label>납기(일) <input type="number" value={lim.lead} onChange={e => setLim({ ...lim, lead: e.target.value })} /></label>
            <button className="btn primary sm" disabled={busy} onClick={saveLim}>기준 저장</button>
          </div></div>}
        <div className="mbody">
          {/* 서브탭 버튼(k = 내부 이름, t = 화면 글자) */}
          <SubTabs value={sub} onChange={setSub} items={SUBS} className="mb-2.5" />

          {/* ── 서브탭 ①: 입출고 — 입고 등록 → 월별 입출고 · 최근 이력 → 재고 추이 그래프 순서.
                 자주 쓰는 '등록'이 맨 위, 참고용 그래프가 맨 아래 ── */}
          {sub === 'io' && <>
            <div className="sectit">입고 등록</div>
            {/* 입력 순서 = 실제 기록 순서: 날짜 → 제조사 → Lot → 수량 */}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input type="date" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} style={{ padding: 7, font: 'inherit', minWidth: 150 }} />
              {/* 제조사가 둘 이상일 때만 고르는 칸을 보여준다(b = 제조사 1곳) */}
              {mat.all_brands.length > 1 && <select value={f.brand} onChange={e => setF({ ...f, brand: e.target.value })} style={{ padding: 8 }}>
                {mat.all_brands.map(b => <option key={b} value={b}>{b}</option>)}</select>}
              <input type="text" placeholder="Lot(선택)" value={f.lot} onChange={e => setF({ ...f, lot: e.target.value })} style={{ padding: 8, font: 'inherit', width: 120 }} />
              <input type="number" placeholder={`수량(${mat.unit})`} value={f.qty} onChange={e => setF({ ...f, qty: e.target.value })} />
              <button className="btn primary sm" disabled={busy} onClick={submitIn}>입고</button>
            </div>
            {/* 재고 추이 그래프는 여기 안 둔다 — 창이 좁으면 아래로 밀려 잘리고, '재고 추이' 탭에서 크게 볼 수 있다 */}
            <div style={{ display: 'flex', gap: 40, flexWrap: 'wrap', marginTop: 16, alignItems: 'flex-start' }}>
              <div style={{ flex: '0 1 auto', minWidth: 300 }}>
                {/* 한 표에서 페이지로 넘겨 본다 — 아래로 또 펼치는 방식(상세)은 같은 표가 두 번 나와 헷갈린다 */}
                <div className="sectit" style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 32, margin: '0 0 8px' }}>입출고
                  <span className="hint" style={{ fontWeight: 400 }}>전체 {mat.txns.length}건</span>
                  <select value={ioSize} onChange={e => { setIoSize(+e.target.value); setIoPage(0) }}
                    style={{ padding: '2px 6px', font: 'inherit', fontSize: 12 }}>
                    {[10, 20, 50].map(n => <option key={n} value={n}>{n}개씩</option>)}
                  </select>
                </div>
                <table className="t compact snug"><tbody>
                  <tr><th>날짜</th><th>구분</th><th>브랜드</th><th>수량</th><th>배치/Lot</th></tr>
                  {/* 이력 한 줄씩(t = 이력 1건). ✎ 표시는 사람이 직접 등록한 건 */}
                  {mat.txns.slice(ioPage * ioSize, ioPage * ioSize + ioSize).map((t, i) => <tr key={i}>
                    <td>{t.date}</td><td style={{ color: t.type === '입고' ? 'var(--good)' : 'var(--warn)' }}>{t.type}{t.user ? ' ✎' : ''}</td>
                    <td>{t.brand || '—'}</td><td>{t.qty.toLocaleString()} {mat.unit}</td>
                    <td style={{ color: 'var(--pewter)' }}>{t.batch ? ('배치 ' + ('' + t.batch).replace(/^\d\d#/, '#')) : (t.lot || t.note || '—')}</td></tr>)}
                  {!mat.txns.length && <tr><td colSpan={5} style={{ color: 'var(--mute)' }}>입출고 기록 없음</td></tr>}
                </tbody></table>
                {/* 페이지 번호 — 5쪽이 넘으면 현재 쪽 주변만(양끝은 항상) */}
                {ioPages > 1 && (() => {
                  const shown = Array.from({ length: ioPages }, (_, i) => i)
                    .filter(i => i === 0 || i === ioPages - 1 || Math.abs(i - ioPage) <= 2)
                  return <div style={{ display: 'flex', gap: 4, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
                    <button className="btn sm" disabled={ioPage === 0} onClick={() => setIoPage(p => Math.max(0, p - 1))}>‹</button>
                    {shown.map((i, k) => <span key={i} style={{ display: 'flex', gap: 4 }}>
                      {k > 0 && i - shown[k - 1] > 1 && <span style={{ color: 'var(--silver)', fontSize: 12, padding: '0 2px' }}>…</span>}
                      <button className={'btn sm' + (i === ioPage ? ' primary' : '')} onClick={() => setIoPage(i)}>{i + 1}</button>
                    </span>)}
                    <button className="btn sm" disabled={ioPage >= ioPages - 1} onClick={() => setIoPage(p => Math.min(ioPages - 1, p + 1))}>›</button>
                  </div>
                })()}
              </div>
              {/* 왼쪽 입출고 표와 눈이 덜 벌어지게 조금 넓힌다(같은 폭까지는 아니고) */}
              <div style={{ flex: '1 1 240px', minWidth: 240, maxWidth: 400 }}>
                <div className="sectit" style={{ display: 'flex', alignItems: 'center', minHeight: 32, margin: '0 0 8px' }}>월별 입·출고 ({mat.unit})</div>
                <table className="t compact snug" style={{ width: '100%' }}><tbody>
                  <tr><th>월</th><th>입고</th><th>출고(소비)</th></tr>
                  {/* 월별 입·출고를 한 줄씩(r = 한 달치). 입고는 초록 +, 출고는 노랑 − */}
                  {mat.monthly.length ? mat.monthly.map(r => <tr key={r.label}><td>{r.label}</td><td style={{ color: 'var(--good)' }}>+{r.in.toLocaleString()}</td><td style={{ color: 'var(--warn)' }}>−{r.out.toLocaleString()}</td></tr>)
                    : <tr><td colSpan={3} style={{ color: 'var(--mute)' }}>데이터 없음</td></tr>}
                </tbody></table>
              </div>
            </div>
          </>}

          {/* ── 서브탭 ②: 공병 — 다 쓴 빈 용기 관리 ── */}
          {sub === 'bottle' && (() => {
            // 공병 = '그 Lot을 다 쓴 순간' 생긴다. 출고 기록에는 Lot이 없고(어느 배치에 썼는지만 남는다)
            //   입고 기록에만 Lot이 있으므로, 선입선출로 입고 Lot을 순서대로 까 내려가며
            //   잔량이 0이 되는 시점을 그 Lot 용기가 비는 시점으로 본다.
            const bottles = (() => {
              const asc = [...(mat.txns || [])].sort((x, y) => (x.h || 0) - (y.h || 0))   // 오래된 것부터
              const q = asc.filter(t => t.type === '입고').map(t => ({ lot: t.lot || '(Lot 미상)', brand: t.brand || '', left: t.qty, inDate: t.date }))
              const out = []
              let i = 0
              for (const o of asc.filter(t => t.type === '출고')) {
                let need = o.qty
                while (need > 0 && i < q.length) {
                  const take = Math.min(need, q[i].left)
                  q[i].left -= take; need -= take
                  if (q[i].left <= 1e-6) { out.push({ id: q[i].lot + '_' + o.date, lot: q[i].lot, brand: q[i].brand, date: o.date, inDate: q[i].inDate, batch: o.batch }); i++ }
                  else break   // 이 Lot이 아직 남았으면 다음 출고에서 이어서 쓴다
                }
              }
              return out.reverse()   // 최근에 빈 것부터
            })()
            const outN = bottles.filter(b => boOutMap[b.id]).length, keep = bottles.length - outN   // 반출된 개수 / 아직 보관 중인 개수
            return <>
              <div className="kgrid">
                <Kpi lab="보관 중 공병" val={`${keep} 개`} sub={`다 쓴 Lot ${bottles.length} · 반출 ${outN}`} />
                <Kpi lab="반출 완료" val={`${outN} 개`} sub={`전체 ${bottles.length}개 중`} color="#d85a30" />
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 16, flexWrap: 'wrap' }}>
                <div className="sectit" style={{ margin: 0 }}>공병 반출</div>
                <span style={{ fontSize: 12, color: 'var(--pewter)' }}>반출일</span>
                <input type="date" value={boDate} onChange={e => setBoDate(e.target.value)} style={{ padding: 7, font: 'inherit', minWidth: 150 }} />
              </div>
              <table className="t" style={{ marginTop: 8 }}><tbody>
                <tr><th>사용일시</th><th>Lot</th><th>제조사</th><th>입고일</th><th>상태</th></tr>
                {/* 공병을 한 줄씩(b = 공병 1개). 이미 반출했으면 반출일과 '취소', 아직이면 '반출' 버튼 */}
                {bottles.length ? bottles.map(b => { const out = boOutMap[b.id]; return <tr key={b.id}>{/* out = 반출일(없으면 아직 보관 중) */}
                  <td>{b.date}</td><td style={{ color: 'var(--ink)', fontWeight: 500 }}>{b.lot}</td>
                  <td style={{ color: 'var(--pewter)' }}>{b.brand || '—'}</td><td style={{ color: 'var(--silver)' }}>{b.inDate}</td>
                  <td>{out ? <span style={{ color: 'var(--warn)', fontWeight: 500 }}>반출 {out} <span onClick={() => unmarkBottleOut(b.id)} style={{ cursor: 'pointer', color: 'var(--bad)', marginLeft: 6, fontWeight: 600 }}>취소</span></span>
                    : <button className="btn primary sm" onClick={() => markBottleOut(b.id)}>반출</button>}</td></tr> })
                  : <tr><td colSpan={5} style={{ color: 'var(--mute)' }}>사용 완료 Lot 없음</td></tr>}
              </tbody></table>
            </> })()}

          {/* ── 서브탭 ③: 재고 추이 — 이 원재료 하나의 추이를 크게(전체 비교는 원재료 탭 '재고 추이') ── */}
          {sub === 'trend' && <>
            <div className="sectit">재고 추이 <span className="hint" style={{ fontWeight: 400 }}>현재 {mat.stock.toLocaleString()} {mat.unit}</span></div>
            <Html html={V.whChart(H, mat)} />
          </>}

          {/* ── 서브탭 ④: MSDS — 이 원재료의 안전 정보(유해성·보관·보호구 등) ── */}
          {sub === 'msds' && <>
            <div style={{ fontSize: 13.5, lineHeight: 1.7 }}>
              <p style={{ margin: '0 0 8px' }}><b style={{ color: 'var(--bad)' }}>신호어: {mat.msds.sig}</b></p>
              {/* 유해·위험 문구를 목록으로(x = 문구 한 줄) */}
              <div className="sectit">유해·위험</div><ul style={{ margin: '0 0 10px', paddingLeft: 18, color: 'var(--ink)' }}>{mat.msds.haz.map((x, i) => <li key={i}>{x}</li>)}</ul>
              <div className="sectit">인화점/발화</div><div style={{ marginBottom: 10 }}>{mat.msds.flash}</div>
              <div className="sectit">보관</div><div style={{ marginBottom: 10 }}>{mat.msds.store}</div>
              <div className="sectit">보호구</div><div style={{ marginBottom: 10 }}>{mat.msds.ppe.join(' · ')}</div>
              <div className="sectit">응급조치</div><div style={{ marginBottom: 10 }}>{mat.msds.aid}</div>
              <div className="sectit">혼재 금지(피해야 할 물질)</div><div>{mat.msds.inc}</div>
            </div>
            <p className="hint" style={{ marginTop: 12 }}>※ 임시 일반정보 — SDS 원문 확인 필요</p>
          </>}
        </div>
      </div>
    </div>
  )
}

// ════════ [27] 설정 모달 — 헤더 '⚙ 설정' 버튼이 여는 팝업(월별 생산계획·공정 조건값 편집) ════════
/* 월별 생산계획(kg)·판매계획·엔진 공정 조건값(H.cfg_spec)을 편집하는 폼.
 * '적용'을 누르면 setSales/로컬 오버라이드로 저장되고, App이 이 값들로 계획(runGlobal)을 다시 돌린다. */
// props: draft/salesDraft = 각각 공정조건·월별계획의 '수정 중인 임시 값',
//        onApply·onApplySales = 저장, onReset = 기본값으로, onClose = 닫기
function Settings({ H, draft, setDraft, salesDraft, setSalesDraft, sellDraft, setSellDraft, soldDraft, setSoldDraft, yldDraft, setYldDraft, onApply, onReset, onApplySales, onClose, inline, year }) {
  // **열쇠는 날짜("2026-09")다.** 달 번호는 달력이 바뀌면 뜻이 바뀐다 — 해가 넘어가 달력이 2026~2027 이
  //   되면 같은 번호가 다른 달을 가리키고, 달력 밖의 해(내년)는 번호 자체가 없어 미리 적을 수 없다.
  //   저장소 원본(H.plan_docs)이 날짜 열쇠고, 달력 안의 달은 서버가 달 번호로도 풀어 준다(H.prod_plan —
  //   값이 없는 달은 같은 달의 가까운 해 값이 깔린다).
  const PD = H.plan_docs || {}
  const docP = PD.prod_plan || {}, docS = PD.sales_plan || {}
  const sPlan = H.sales_plan || {}, sAct = H.sales_actual || {}
  const y0 = +String(H.start_date || '').slice(0, 4) || new Date().getFullYear()
  const nCal = (H.month_labels || []).length
  const calYears = [...new Set(Array.from({ length: nCal }, (_, m) => y0 + Math.floor(m / 12)))]
  const docYears = [...new Set([...Object.keys(docP), ...Object.keys(docS)].map(k => +k.slice(0, 4)).filter(Boolean))]
  const [extraYears, setExtraYears] = useState([])   // '＋ 다음 해'로 연 해 — 저장하면 원본에 들어가 다음부터는 저절로 보인다
  const [selY, setSelY] = useState(null)
  const allYears = [...new Set([...calYears, ...docYears, ...extraYears])].sort((a, b) => a - b)
  // 보는 해 하나 — 여기서 고른 것 > 머리의 연도 > 마지막 해. 두 해를 한 표에 늘어놓으면 스물넉 줄이라 고치려는 달을 찾기 어렵다.
  const shownY = selY && allYears.includes(selY) ? selY : (allYears.includes(year) ? year : allYears[allYears.length - 1])
  const years = shownY ? [shownY] : []
  const mk = (y, mm) => `${y}-${String(mm).padStart(2, '0')}`
  const idxOf = k => { const i = (+k.slice(0, 4) - y0) * 12 + (+k.slice(5) - 1); return i >= 0 && i < nCal ? i : null }
  const byYear = Object.fromEntries(allYears.map(y => [y, Array.from({ length: 12 }, (_, i) => mk(y, i + 1))]))
  // 칸의 값 — 그 달에 적은 값 > 달력 안이면 서버가 풀어 준 값 > 빈 칸
  // 달력 밖의 해(＋ 다음 해)는 서버가 풀어 주지 않는다 — 같은 달의 가까운 해 값을 화면이 깐다.
  //   그 해가 달력에 들어오면 서버도 같은 규칙으로 깔기 때문에, 지금 보이는 값이 그때의 값이다.
  const near = (doc, k) => {
    const mm = k.slice(5), y = +k.slice(0, 4)
    const ys = Object.keys(doc).filter(x => x.slice(5) === mm).map(x => +x.slice(0, 4))
    if (!ys.length) return null
    ys.sort((a, b) => Math.abs(a - y) - Math.abs(b - y) || a - b)
    return doc[`${ys[0]}-${mm}`]
  }
  const vP = k => (docP[k] != null ? docP[k] : (idxOf(k) != null ? H.prod_plan?.[idxOf(k)] : near(docP, k)))
  const vS = k => (docS[k] != null ? docS[k] : (idxOf(k) != null ? sPlan[idxOf(k)] : near(docS, k)))
  const mLabel = k => `${+k.slice(5)}월`
  const addYear = () => { const ny = (allYears[allYears.length - 1] || new Date().getFullYear()) + 1; setExtraYears(x => [...x, ny]); setSelY(ny) }
  // 공정 조건 참고치 — 실적 최근 6배치에서 크게 벗어난 값을 뺀 평균(V.cfgRefs). 칸 옆에 흐리게, 누르면 그 값을 칸에 넣는다(현장 2026-10-21)
  const refs = useMemo(() => V.cfgRefs(H), [H])
  const r1 = v => String(Math.round(v * 10) / 10)
  // 공정 조건 묶음 — 서버가 준 **순서 그대로** 모은다(이름으로 정렬하면 배치타임이 뒤로 간다).
  //   묶음이 없는 옛 서버에서도 화면이 안 비게 '기타'로 받는다.
  const cfgGroups = (H.cfg_spec || []).reduce((a, s2) => {
    const g = s2.group || '기타'
    const hit = a.find(x => x[0] === g)
    if (hit) hit[1].push(s2); else a.push([g, [s2]])
    return a
  }, [])
  // 그 해에 사람이 넣은 값의 합 — 열두 칸을 눈으로 더하지 않게 표 맨 아래에 적는다
  const sumOf = (ms, get) => ms.reduce((a, m) => a + (+get(m) || 0), 0)
  // 같은 폼을 팝업으로도, 설정 탭 안에서도 쓴다 — 내용을 두 벌 적으면 한쪽만 고쳐져 값이 갈라진다
  const body = (
        <div className={inline ? 'setgrid' : 'mbody setgrid'}>

          {/* ───── 왼쪽: 월별 계획 (저장 = 저장소 + 계획 다시 짜기) ─────
              네 값을 **한 표에 나란히** 둔다. 예전에는 값마다 24칸을 따로 늘어놓아 같은 달을 보려면
              화면을 네 번 훑어야 했고, 24개월이라 달 이름이 두 번씩 반복돼 어느 해인지도 흐렸다.
              한 줄이 한 달이면 '9월에 얼마 만들고 얼마 파나'가 한눈에 들어온다. */}
          <section className="setcol setplan">
            <div className="sectit">월별 계획</div>
            {/* 해 고르기 — 달력에 든 해 + 적어 둔 해 + '＋ 다음 해'. 내년 계획을 미리 적어 두면 해가 바뀌어도 그대로 선다 */}
            <div className="evmonths mtyears">
              {allYears.map(yy => <button key={yy} type="button" className={'evq' + (yy === shownY ? ' on' : '')} onClick={() => setSelY(yy)}>{yy}년</button>)}
              <button type="button" className="evq" title="다음 해 계획을 미리 적습니다 — 저장하면 그 해가 목록에 남습니다" onClick={addYear}>＋ 다음 해</button>
            </div>
            {years.map(y => (
              <div key={y} className="mtwrap">
                {/* 목표 수율은 달이 아니라 **해** 단위다 — 월 성적표의 수율 축이 이 값을 만점
                    기준으로 쓴다. 해마다 바뀌는 값이라 코드에 박아 두면 안 된다. 표와 같은 글꼴·입력칸이다. */}
                <div className="mtyear mtyear-row">
                  <span>{y}년{!calYears.includes(y) && <i className="mt-note"> · 달력 밖</i>}</span>
                  <label className="mt-yld" title="월 성적표의 수율 축에서 만점이 되는 기준입니다. 10%p 아래가 0점.">
                    목표 수율
                    <input type="number" step={0.5} min={1} max={100}
                      value={yldDraft?.[y] != null ? yldDraft[y] : ((H.yield_targets || {})[y] ?? H.yield_target_dflt ?? 95)}
                      onChange={e => setYldDraft({ ...(yldDraft || {}), [y]: e.target.value })} />
                    <span>%</span>
                  </label>
                </div>
                <table className="mtab mplan">
                  <thead>
                    <tr>
                      <th className="mth-m">월</th>
                      <th>생산계획<i>kg</i></th>
                      <th>판매계획<i>kg</i></th>
                    </tr>
                  </thead>
                  <tbody>
                    {byYear[y].map(m => (
                      <tr key={m}>
                        <td className="mth-m">{mLabel(m)}</td>
                        <td><input type="number" step={50} min={0}
                          value={salesDraft[m] != null ? salesDraft[m] : (vP(m) ?? 1500)}
                          onChange={e => setSalesDraft({ ...salesDraft, [m]: e.target.value })} /></td>
                        <td><input type="number" step={50} min={0}
                          value={sellDraft[m] != null ? sellDraft[m] : (vS(m) ?? 0)}
                          onChange={e => setSellDraft({ ...sellDraft, [m]: e.target.value })} /></td>
                      </tr>))}
                  </tbody>
                  {/* 연 합계 — 월 목표를 고칠 때 '올해 다 해서 얼마'가 바로 보여야 한다 */}
                  <tfoot>
                    <tr className="mtsum">
                      <td className="mth-m">합계</td>
                      <td>{sumOf(byYear[y], m => (salesDraft[m] != null ? salesDraft[m] : (vP(m) ?? 1500))).toLocaleString()}</td>
                      <td>{sumOf(byYear[y], m => (sellDraft[m] != null ? sellDraft[m] : (vS(m) ?? 0))).toLocaleString()}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>))}

            <div className="setbtns"><button className="btn primary" onClick={onApplySales}>월별 계획 저장</button></div>
          </section>

          {/* ───── 오른쪽: 공정 조건 (저장 = 서버 파일, 다음 시뮬부터 반영) ───── */}
          <section className="setcol">
            <div className="sectit">공정 조건</div>
{/* 묶음별로 나눠 적는다 — 열여덟 칸을 한 벌로 늘어놓으면 어느 값이 어느 값과 관련된
                것인지 화면만 봐서는 알 수 없다. 묶음 이름과 순서는 **서버가 정한다**(cfg_spec.group). */}
            {cfgGroups.map(([g, items]) => (
              <div key={g} className="cfgsec">
                <div className="cfgsectit">{g}</div>
                <div className="cfggrid">
                  {items.map(s => {
                    // 적는 값이 아니라 **설비가 잰 값**(제품B탱크 잔량 = T-H055 무게)은 읽기 전용으로 보여 준다
                    if (s.ro) return (
                      <label key={s.key} className="cfgrow cfgro" title={s.note || ''}>
                        <span className="cfglab">{s.label}</span>
                        <span className="cfgval"><b>{s.val}</b><i>{s.unit}</i></span>
                      </label>)
                    const v = draft[s.key] != null ? draft[s.key] : s.val
                    const rf = refs[s.key]
                    const base = s.dflt != null ? s.dflt : s.val        // 기본값(서버가 함께 내려줌)
                    const ch = +v !== +base                              // 기본값과 달라졌으면 표시
                    return (
                      <label key={s.key} className="cfgrow" title={`기본 ${base}${s.unit}`}>
                        <span className="cfglab">{s.label}</span>
                        <span className="cfgval">
                          {rf && <button type="button" className="cfgref" onClick={e => { e.preventDefault(); setDraft({ ...draft, [s.key]: r1(rf.v) }) }}
                            title={`참고치 — 최근 ${s.key === 'B_KG' ? '6배치 정제 후류' : '6배치 실적'} ${rf.n + rf.out}개 평균${rf.out ? ` (크게 벗어난 ${rf.out}개 뺌)` : ''} · 쓴 값 ${r1(rf.lo)}~${r1(rf.hi)}${s.unit} — 누르면 이 값을 넣음`}>
                            참고 {r1(rf.v)}</button>}
                          <input type="number" step="any" value={v}
                                 style={ch ? { borderColor: 'var(--blue)', fontWeight: 700 } : undefined}
                                 onChange={e => setDraft({ ...draft, [s.key]: e.target.value })} />
                          <i>{s.unit}</i>
                        </span>
                      </label>) })}
                </div>
              </div>))}
            <div className="setbtns">
              <button className="btn primary" onClick={onApply}>공정 조건 저장</button>
              <button className="btn" onClick={onReset}>기본값으로</button>
            </div>
          </section>

        </div>)
  if (inline) return body
  return (
    <div className="mask" onClick={e => { if (e.target.className === 'mask') onClose() }}>
      <div className="modal setmodal">
        <div className="mhead">
          <div><span className="t">설정</span></div>
          <button className="x" onClick={onClose}>×</button>
        </div>
        {body}
      </div>
    </div>
  )
}
