/*
 * PlantApp.jsx — 6공장 통합 현황(여러 제품을 한 화면에). 현장 일일 보고(Daily Report)를 화면으로 옮긴 것.
 *   메뉴 넷: 종합 현황(제품 카드 · 재고 · 원단위 · 일별 생산 · 추이) · 배치 진행 현황(사람이 적는 칸 — 일일 보고 양식) ·
 *   제품별 실적(배치 기록 표 · 생산·출하 달력) · 폐수·유틸리티(묶음 카드 · 일별 표).
 *   자료는 /api/plant(plant.py) 하나. 디자인은 CpHf 대시보드와 같다(index.css 토큰 · ui.jsx) — 나중에 CpHf 대시보드의 탭으로 합친다.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, Fragment as Frag } from 'react'
import { getMask, setMask, getPlant, apiUrl } from '../api'
import * as V from '../viz'
import { Card, CardHeader, CardBody, Button } from '@/components/ui'
import { cn } from '@/lib/utils'
import { BrandMark, Deep } from '@/components/iso'
import { HideCtx, Chart, fv } from './charts.jsx'
import './plant.css'
import { LayoutDashboard, ClipboardList, Boxes, Droplets, Sun, Moon, Clock, Lock, LockOpen, ArrowLeftRight, Save, RotateCcw, Download } from 'lucide-react'

// 제품 색 — 그래프의 제품 계열 · 제품 기호. D~H 는 재고만 보는 품목이라 회색
const PC = { A: '#0f766e', B: '#2b6cb0', C: '#7468c4' }
const pcol = c => PC[c] || 'var(--slate)'
const UC = ['#2b6cb0', '#0f766e', '#c9a227', '#7468c4', '#cf4b4b']   // 유틸리티 계열 색
const WD = ['일', '월', '화', '수', '목', '금', '토']
const n0 = v => fv(v, 0)
const fx = (v, d) => (v == null || isNaN(+v) ? '—' : (+v).toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d }))   // 자릿수 고정(표의 숫자 줄이 맞게)
const pc1 = v => (v == null ? '—' : fv(v, 1) + '%')
const md = s => { const d = new Date(s + 'T00:00:00'); return `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})` }
const Html = ({ html, className }) => <div className={className} dangerouslySetInnerHTML={{ __html: html }} />
const Code = ({ c }) => <span className="pl-code" style={{ background: pcol(c) }}>{c}</span>
// 수율 색 — 목표 이상 초록 · 3%p 안 호박 · 그 아래 빨강(CpHf 생산 실적 링과 같은 자)
const ycol = (v, t) => (v == null ? V.C.planBar : v >= t ? V.C.good : v >= t - 3 ? V.C.warn : V.C.bad)
const ytxt = (v, t) => (v == null ? '' : v >= t ? 'good' : v >= t - 3 ? 'warn' : 'bad')
// 원단위 달성 = 계획 ÷ 실적(적게 쓸수록 좋다) — 100 이상 초록 · 95 이상 호박 · 그 아래 빨강
const uach = (plan, act) => (act > 0 && plan > 0 ? 100 * plan / act : null)
const utxt = v => (v == null ? '' : v >= 100 ? 'good' : v >= 95 ? 'warn' : 'bad')

const SubTabs = ({ items, value, onChange, right, level = 1, className }) => (
  <div className={cn('subtabs flex flex-wrap items-center gap-1.5', level === 2 && 'subtabs-sub', className)}>
    {items.map(([k, t]) => (
      <button key={k} type="button" onClick={() => onChange(k)}
        className={cn('subtab rounded-lg font-semibold transition', level === 2 ? 'px-3 py-1 text-[12.5px]' : 'px-3 py-1 text-[12.5px]', value === k ? 'on' : 'text-slate-500 hover:text-slate-700')}>{t}</button>))}
    {right}
  </div>
)
function MonthNav({ P, m, set }) {
  return <span className="mnav"><button type="button" className="mnav-b" disabled={m <= 0} onClick={() => set(m - 1)} aria-label="이전 달">◀</button>
    <b className="min-w-[34px] text-center">{P.months[m]}</b>
    <button type="button" className="mnav-b" disabled={m >= P.cur} onClick={() => set(m + 1)} aria-label="다음 달">▶</button></span>
}
const Seg = ({ items, value, onChange }) => (
  <div className="seg seg-sub shrink-0 whitespace-nowrap text-[11px]">
    {items.map(([k, t]) => <button key={k} type="button" onClick={() => onChange(k)} className={value === k ? 'on' : ''}>{t}</button>)}
  </div>
)
const KgCan = ({ kg, can }) => (kg ? <><span className="tabular-nums">{n0(kg)}</span><span className="pl-can">{can}캔</span></> : <span className="text-muted-foreground">—</span>)

// ════════ 종합 현황 — 제품 카드 ════════
function RingStat({ v, color, big, lab, sub }) {
  return (
    <div className="pl-ring">
      <Html className="pl-ring-g" html={V.ring(Math.max(0, Math.min(100, v || 0)), color, big, { size: 60, sw: 10, bigFs: 19 })} />
      <div className="pl-ring-t"><b>{lab}</b><span>{sub}</span></div>
    </div>
  )
}
function ProductCard({ p, m }) {
  const x = p.months[m], y = p.year, t = y.yld_plan
  const rows = p.months.map(z => ({ label: String(z.m + 1), tip: z.label, plan: z.plan, act: z.prod }))
  return (
    <Card className="flex flex-col">
      <CardHeader className="py-2" title={<span className="inline-flex items-center gap-2"><Code c={p.code} />{p.name}</span>}
        right={<span className="pl-chip">재고 <b className="tabular-nums">{n0(p.stock.now)}</b> kg · {p.stock.now_can}캔</span>} />
      <CardBody className="flex flex-1 flex-col gap-1.5 pb-2 pt-2.5">
        <div className="pl-rings">
          <RingStat v={x.ach} color={V.C.good} big={x.ach == null ? '—' : Math.round(x.ach) + '%'} lab={`${x.label} 생산`} sub={<>{n0(x.prod)} / {n0(x.plan)} kg</>} />
          <RingStat v={x.yld} color={ycol(x.yld, t)} big={x.yld == null ? '—' : fv(x.yld, 1) + '%'} lab={`${x.label} 수율`} sub={`목표 ${fv(t, 1)}%`} />
          <div className="pl-rsep" />
          <RingStat v={y.ach} color={V.C.good} big={y.ach == null ? '—' : Math.round(y.ach) + '%'} lab="연간 생산" sub={<>{n0(y.prod)} / {n0(y.plan)} kg</>} />
          <RingStat v={y.yld} color={ycol(y.yld, t)} big={y.yld == null ? '—' : fv(y.yld, 1) + '%'} lab="연간 수율" sub={`목표 ${fv(t, 1)}%`} />
        </div>
        <Chart rows={rows} h={54} unit=" kg" legend legendTop idle={m}
          series={[{ k: 'plan', name: '계획', type: 'bar', plan: true }, { k: 'act', name: '실적', type: 'bar', color: pcol(p.code) }]} />
      </CardBody>
    </Card>
  )
}

function SumTab({ P, m, setM }) {
  const prods = P.products.filter(p => p.kind !== 'stock')
  const A = prods[0]
  const days = Array.from({ length: P.ndays[m] }, (_, i) => i)
  const dayRows = days.map(i => {
    const r = { label: String(i + 1), tip: md(`${P.year}-${String(m + 1).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`) }
    prods.forEach(p => { const c = p.days[m] && p.days[m][i]; r[p.code] = c ? c[0] : null })
    return r
  })
  const matSeries = A.mats.map((x, i) => ({ k: x.k, name: x.k, color: V.C.series[i % V.C.series.length], type: 'line', axis: i === 0 ? 'r' : undefined }))
  const ubRows = A.rows.filter(r => r.m === m && !r.rework).map(r => ({ label: r.id.replace(/^\d\d#/, ''), tip: `${r.id} · ${md(r.date)}`, ...r.units }))
  const umRows = A.months.filter(x => x.past).map(x => ({ label: x.label, ...x.units }))
  const yRows = P.months.map((lab, i) => { const r = { label: String(i + 1), tip: lab }; prods.forEach(p => { r[p.code] = p.months[i].yld }); return r })
  const xa = A.months[m]
  return (
    <>
      <div className="pl-bar"><MonthNav P={P} m={m} set={setM} /></div>
      <div className="grid grid-cols-3 gap-3">{prods.map(p => <ProductCard key={p.code} p={p} m={m} />)}</div>
      <div className="mt-3 grid grid-cols-12 gap-3">
        <Card className="col-span-12 xl:col-span-5">
          <CardHeader className="py-2" title={<>재고 현황 <span className="pl-unit">kg · 캔 · {P.year}년 누적</span></>} />
          <CardBody className="px-3 pb-2 pt-1.5">
            <table className="t tight pl-tab">
              <thead><tr><th>제품</th><th>전년 이월</th><th>충진</th><th>출하</th><th>재고</th></tr></thead>
              <tbody>{P.products.map(p => { const s = p.stock
                return <tr key={p.code}><td><span className="inline-flex items-center gap-1.5"><Code c={p.code} /><span className="text-[12px]">{p.name}</span></span></td>
                  <td><KgCan kg={s.carry} can={s.carry_can} /></td><td><KgCan kg={s.fill} can={s.fill_can} /></td>
                  <td><KgCan kg={s.ship} can={s.ship_can} /></td><td className="font-semibold"><KgCan kg={s.now} can={s.now_can} /></td></tr> })}</tbody>
            </table>
          </CardBody>
        </Card>
        <Card className="col-span-12 lg:col-span-6 xl:col-span-4">
          <CardHeader className="py-2" title={<>원단위 <span className="pl-unit">kg/kg</span></>} />
          <CardBody className="px-3 pb-2 pt-1.5">
            <table className="t tight pl-tab">
              <thead><tr><th>원재료</th><th>계획</th><th>{xa.label}</th><th title="계획 ÷ 실적 — 적게 쓸수록 높다">달성</th><th>연간</th><th title="계획 ÷ 실적 — 적게 쓸수록 높다">달성</th></tr></thead>
              {/* 제품마다 원재료 줄 — CpHf 는 주요 원재료 다섯, 정제품은 CRUDE 하나(크루드 kg ÷ 제품 kg) */}
              {prods.map(p => { const xm = p.months[m]
                return <tbody key={p.code} className="pl-ugrp">{p.mats.map((x, i) => { const a1 = uach(x.plan, xm.units && xm.units[x.k]), a2 = uach(x.plan, p.year.units[x.k])
                  return <tr key={x.k}><td className="font-semibold"><span className="flex items-center gap-1.5">{i === 0 ? <Code c={p.code} /> : <span className="inline-block h-[18px] w-[18px] shrink-0" />}{x.k}</span></td>
                    <td>{fv(x.plan, 2)}</td><td>{fv(xm.units && xm.units[x.k], 2)}</td>
                    <td className={cn('font-semibold', 'pl-' + utxt(a1))}>{pc1(a1)}</td><td>{fv(p.year.units[x.k], 2)}</td>
                    <td className={cn('font-semibold', 'pl-' + utxt(a2))}>{pc1(a2)}</td></tr> })}</tbody> })}
            </table>
          </CardBody>
        </Card>
        <Card className="col-span-12 lg:col-span-6 xl:col-span-3">
          <CardHeader className="py-2" title={<>{P.months[m]} 일별 생산 <span className="pl-unit">kg</span></>} />
          <CardBody className="px-3 pb-1.5 pt-1.5">
            <Chart rows={dayRows} h={172} stack total unit=" kg" legend
              series={prods.map(p => ({ k: p.code, name: p.name, color: pcol(p.code), type: 'bar' }))} />
          </CardBody>
        </Card>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-3">
        <Card><CardHeader className="py-2" title={<span className="inline-flex items-center gap-2"><Code c={A.code} />{P.months[m]} 배치별 원단위 <span className="pl-unit">kg/kg</span></span>} />
          <CardBody className="px-3 pb-1.5 pt-1.5">{ubRows.length ? <Chart rows={ubRows} series={matSeries} h={88} /> : <div className="pl-empty" style={{ height: 122 }}>충진한 배치 없음</div>}</CardBody></Card>
        <Card><CardHeader className="py-2" title={<span className="inline-flex items-center gap-2"><Code c={A.code} />월별 원단위 <span className="pl-unit">kg/kg</span></span>} />
          <CardBody className="px-3 pb-1.5 pt-1.5"><Chart rows={umRows} series={matSeries} h={88} idle={umRows.findIndex(r => r.label === P.months[m])} /></CardBody></Card>
        <Card><CardHeader className="py-2" title={<>월별 수율 <span className="pl-unit">%</span></>} />
          <CardBody className="px-3 pb-1.5 pt-1.5"><Chart rows={yRows} h={88} unit="%" idle={m}
            series={prods.map(p => ({ k: p.code, name: p.name, color: pcol(p.code), type: 'line' }))} /></CardBody></Card>
      </div>
    </>
  )
}

// ════════ 배치 진행 현황 — 사람이 적는 칸(일일 보고 '1-2) Batch 진행 현황' 양식) ════════
//   공정(설비)마다 배치 · 시작 ~ 종료 · 진행 사항. 설비 태그·구간 값을 아직 못 받아 그림 대신 빈칸이다.
//   바뀐 칸만 모아 저장한다(draft) — 마스킹을 켠 화면은 가린 글을 보고 있어, 안 고친 칸까지 보내면 원래 이름이 지워진다.
const PF = [['batch', '배치'], ['time', '시작 ~ 종료'], ['note', '진행 사항']]
// 칸 폭보다 긴 글은 다음 줄로 넘기고 높이를 글에 맞춘다 — CpHf 처럼 공정이 많은 줄은 칸이 좁아 '시작 ~ 종료'가 한 줄에 다 안 든다.
//   배치 · 시작 ~ 종료는 한 줄 자료라 줄바꿈 글자는 받지 않는다(보이는 줄만 넘어간다)
function GrowIn({ value, onChange, maxLength, oneLine, className }) {
  const r = useRef(null)
  const fit = useCallback(() => { const el = r.current; if (!el) return; el.style.height = 'auto'; el.style.height = el.scrollHeight + 2 + 'px' }, [])
  useLayoutEffect(fit, [value, fit])
  useEffect(() => {
    const el = r.current; if (!el) return
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit)
    if (!window.ResizeObserver) return
    let w = 0
    const ro = new ResizeObserver(es => { const cw = Math.round(es[0].contentRect.width); if (cw !== w) { w = cw; fit() } })
    ro.observe(el)
    return () => ro.disconnect()
  }, [fit])
  return <textarea ref={r} rows={1} className={className} value={value} maxLength={maxLength}
    onKeyDown={oneLine ? (e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.preventDefault() }) : undefined}
    onChange={e => onChange(oneLine ? e.target.value.replace(/[\r\n]+/g, ' ') : e.target.value)} />
}
function ProgRow({ row, cells, draft, edit, first, cols }) {
  const val = (k, f) => (draft[k] && draft[k][f] != null ? draft[k][f] : (cells[k] && cells[k][f]) || '')
  // 칸이 적은 줄(CpHf 2라인)은 윗줄의 같은 칸 폭으로 왼쪽에 붙인다 — 보고서처럼 1라인 합성 칸 바로 아래에 선다
  return (
    <table className="pl-prog" style={{ marginTop: first ? 0 : 10, width: row.length < cols ? `calc(78px + (100% - 78px) * ${row.length} / ${cols})` : '100%' }}>
      <colgroup><col style={{ width: 78 }} />{row.map(c => <col key={c.key} />)}</colgroup>
      <thead><tr><th className="pl-ph">공정</th>{row.map(c => <th key={c.key} title={c.tag}><b>{c.name}</b>{c.tag && <span>{c.tag}</span>}</th>)}</tr></thead>
      <tbody>{PF.map(([f, lab]) => (
        <tr key={f}><th className="pl-ph">{lab}</th>{row.map(c => { const dirty = draft[c.key] && draft[c.key][f] != null
          return <td key={c.key} className={cn(dirty && 'dirty')}>
            <GrowIn className={cn('pl-in pl-grow', f === 'note' && 'pl-ta')} value={val(c.key, f)} oneLine={f !== 'note'}
              maxLength={f === 'note' ? 200 : f === 'batch' ? 24 : 40} onChange={v => edit(c.key, f, v)} /></td> })}</tr>))}
      </tbody>
    </table>
  )
}
function ProgTab({ P, draft, setDraft, onSave, saving }) {
  const pr = P.progress, name = c => (P.products.find(p => p.code === c) || {}).name || c
  const n = Object.values(draft).reduce((a, o) => a + Object.keys(o).length, 0)
  const edit = (k, f, v) => setDraft(d => ({ ...d, [k]: { ...(d[k] || {}), [f]: v } }))
  const card = s => (
    <Card key={s.code} className="min-w-0">
      <CardHeader className="py-2" title={<span className="inline-flex items-center gap-2"><Code c={s.code} />{name(s.code)}</span>} />
      <CardBody className="px-3 pb-3 pt-2.5">{s.rows.map((row, i) => <ProgRow key={i} row={row} cells={pr.cells} draft={draft} edit={edit} first={i === 0} cols={Math.max(...s.rows.map(r => r.length))} />)}</CardBody>
    </Card>)
  const [a, ...rest] = pr.steps
  return (
    <>
      <div className="pl-bar">
        <span className="text-[12px] text-muted-foreground">{pr.at ? <>저장 <b className="tabular-nums text-foreground">{pr.at.slice(5).replace('-', '/')}</b></> : '저장 기록 없음'}</span>
        {n > 0 && <span className="pl-dirty">{n}칸 고침</span>}
        <span className="ml-auto inline-flex items-center gap-2">
          <Button size="sm" variant="ghost" disabled={!n || saving} onClick={() => setDraft({})}><RotateCcw className="size-3.5" />되돌리기</Button>
          <Button size="sm" variant="primary" disabled={!n || saving} onClick={onSave}><Save className="size-3.5" />{saving ? '저장 중' : '저장'}</Button>
        </span>
      </div>
      {card(a)}
      <div className="mt-3 grid gap-3" style={{ gridTemplateColumns: rest.map(s => Math.max(...s.rows.map(r => r.length)) + 'fr').join(' ') }}>{rest.map(card)}</div>
    </>
  )
}

// ════════ 제품별 실적 — 배치 기록(현장 제품별 시트) · 생산·출하 달력(현장 '생산 실적' 시트) ════════
function Kpi({ lab, val, sub, tone }) {
  return <div className="kpi pl-kpi"><div className="lab">{lab}</div><div className={cn('val', tone && 'pl-' + tone)}>{val}</div><div className="sub">{sub}</div></div>
}
function BatchView({ P, p, m, all }) {
  const x = p.months[m], isA = p.kind === 'synth', t = p.year.yld_plan
  const mats = p.mats, hf = p.hf
  const rows = all ? p.rows : p.rows.filter(r => r.m === m)
  const units = x.units || {}
  const syn = rows.filter(r => !r.rework)
  const yRows = syn.map(r => ({ label: r.id.replace(/^\d\d#/, ''), tip: `${r.id} · ${md(r.date)}`, yld: r.yld, fill_yld: r.fill_yld }))
  const mRows = p.months.map(z => ({ label: String(z.m + 1), tip: z.label, plan: z.plan, act: z.prod, yld: z.yld }))
  const sub = z => (  // 소계 줄(달 · 해)
    <tr className="pl-subt"><td colSpan={2}>{z.lab}</td>
      {mats.map(c => <td key={c.k}>{fx(z.inp && z.inp[c.k], 1)}</td>)}
      <td>{fx(z.prod, 1)}</td><td className={'pl-' + ytxt(z.yld, t)}>{pc1(z.yld)}</td><td>{fx(z.fill, 1)}</td><td>{pc1(z.fill_yld)}</td>
      {mats.map(c => <td key={c.k}>{fx(z.units && z.units[c.k], 3)}</td>)}</tr>)
  const line = r => (
    <tr key={r.id} className={cn(r.rework && 'pl-rw')}>
      <td className="whitespace-nowrap font-semibold">{r.id}{r.rework && <span className="pl-tag">재생품</span>}</td><td className="text-muted-foreground">{md(r.date)}</td>
      {mats.map(c => <td key={c.k}>{r.rework ? '—' : fx(r.inp[c.k], 1)}</td>)}
      <td>{fx(r.prod, 1)}</td><td className={'pl-' + ytxt(r.yld, t)}>{pc1(r.yld)}</td><td>{fx(r.fill, 1)}</td><td>{pc1(r.fill_yld)}</td>
      {mats.map(c => <td key={c.k}>{r.rework ? '—' : fx(r.units[c.k], 3)}</td>)}</tr>)
  const body = []
  if (all) {
    p.months.forEach(z => { const rr = rows.filter(r => r.m === z.m); if (!rr.length) return
      rr.forEach(r => body.push(line(r))); body.push(<Frag key={'s' + z.m}>{sub({ ...z, lab: `${z.label} 소계` })}</Frag>) })
    body.push(<Frag key="yr">{sub({ ...p.year, lab: `${P.year}년 합계` })}</Frag>)
  } else {
    rows.forEach(r => body.push(line(r)))
    if (rows.length) body.push(<Frag key="s">{sub({ ...x, lab: `${x.label} 소계` })}</Frag>)
  }
  return (
    <>
      <div className="grid grid-cols-12 gap-3">
        <div className="col-span-12 grid grid-cols-3 gap-2 xl:col-span-5">
          <Kpi lab="배치" val={x.batches ?? '—'} sub={isA ? `재생품 ${x.rework || 0}건 · ${n0(x.rework_kg)} kg` : `${mats[0].k} ${n0(x.inp && x.inp[hf])} kg`} />
          <Kpi lab="생산" val={<>{n0(x.prod)}<small> kg</small></>} sub={`계획 ${n0(x.plan)} · ${pc1(x.ach)}`} />
          <Kpi lab="수율" val={pc1(x.yld)} tone={ytxt(x.yld, t)} sub={`목표 ${fv(t, 1)}%`} />
          <Kpi lab="충전" val={<>{n0(x.fill)}<small> kg</small></>} sub={`충전 수율 ${pc1(x.fill_yld)}`} />
          <Kpi lab={`${hf} 원단위`} val={fv(units[hf], 3)} tone={utxt(uach((mats.find(c => c.k === hf) || {}).plan, units[hf]))} sub={`계획 ${fv((mats.find(c => c.k === hf) || {}).plan, 3)}`} />
          <Kpi lab="재고" val={<>{n0(p.stock.now)}<small> kg</small></>} sub={`${p.stock.now_can}캔 · 캔 ${fv(p.can_kg, 1)} kg`} />
        </div>
        <Card className="col-span-12 lg:col-span-6 xl:col-span-4">
          <CardHeader className="py-2" title={<>배치별 수율 <span className="pl-unit">{all ? `${P.year}년` : x.label} · %</span></>} />
          <CardBody className="px-3 pb-1.5 pt-1.5">{yRows.length ? <Chart rows={yRows} h={112} unit="%" limits={[{ v: t, label: `목표 ${fv(t, 1)}`, color: 'var(--warn)' }]}
            series={[{ k: 'yld', name: '수율', color: pcol(p.code), type: 'line' }, { k: 'fill_yld', name: '충전 수율', color: '#9aa1ab', type: 'line', dim: true }]} />
            : <div className="pl-empty" style={{ height: 146 }}>충진한 배치 없음</div>}</CardBody>
        </Card>
        <Card className="col-span-12 lg:col-span-6 xl:col-span-3">
          <CardHeader className="py-2" title={<>월별 생산 · 수율 <span className="pl-unit">kg · %</span></>} />
          <CardBody className="px-3 pb-1.5 pt-1.5"><Chart rows={mRows} h={112} idle={m}
            series={[{ k: 'plan', name: '계획', type: 'bar', plan: true, unit: ' kg' }, { k: 'act', name: '실적', type: 'bar', color: pcol(p.code), unit: ' kg' },
              { k: 'yld', name: '수율', type: 'line', axis: 'r', color: V.C.warnLine, unit: '%' }]} /></CardBody>
        </Card>
      </div>
      <Card className="mt-3">
        <CardBody className="px-3 pb-2 pt-2">
          <div className="qcscroll pl-bscroll">
            <table className="pl-btab">
              <thead>
                <tr><th rowSpan={2} className="l">배치</th><th rowSpan={2} className="l">충진</th><th colSpan={mats.length}>원료 투입 kg</th>
                  <th rowSpan={2}>생산 kg</th><th rowSpan={2}>수율</th><th rowSpan={2}>충전 kg</th><th rowSpan={2}>충전 수율</th><th colSpan={mats.length}>원단위 kg/kg</th></tr>
                <tr>{mats.map(c => <th key={'i' + c.k}>{c.k}</th>)}{mats.map(c => <th key={'u' + c.k}>{c.k}</th>)}</tr>
              </thead>
              <tbody>{body.length ? body : <tr><td colSpan={6 + mats.length * 2} className="pl-empty">충진한 배치 없음</td></tr>}
                <tr className="pl-plan"><td colSpan={2}>계획</td>{mats.map(c => <td key={c.k} />)}<td>{n0(x.plan)}</td><td>{pc1(t)}</td><td /><td />
                  {mats.map(c => <td key={c.k}>{fx(c.plan, 3)}</td>)}</tr></tbody>
            </table>
          </div>
        </CardBody>
      </Card>
    </>
  )
}

function CalView({ P, p }) {
  const nd = Math.max(...P.ndays), t = p.year.yld_plan
  const days = Array.from({ length: nd }, (_, i) => i + 1)
  const today = new Date(P.today + 'T00:00:00')
  // 월말 재고 = 이월 + 충진 누계 − 출하 누계(지난 달 · 이번 달만)
  let st = p.stock.carry || 0
  const endStock = p.months.map(z => { if (!z.past) return null; st += (z.fill || 0) - (z.ship || 0); return st })
  const wk = (mi, d) => (P.first_wd[mi] + d - 1) % 7 >= 5   // 서버 요일 = 월 0 … 일 6
  const isToday = (mi, d) => today.getFullYear() === P.year && today.getMonth() === mi && today.getDate() === d
  const x = p.year, mats = p.mats
  return (
    <>
      <Card>
        <CardBody className="px-3 pb-2 pt-2">
          <div className="qcscroll pl-calscroll">
            <table className="pl-cal">
              <thead><tr><th className="l" colSpan={2}>{P.year}년</th>{days.map(d => <th key={d}>{d}</th>)}
                <th className="sum">합계</th><th className="sum">계획</th><th className="sum">달성</th><th className="sum">배치</th><th className="sum">수율</th><th className="sum">월말 재고</th></tr></thead>
              <tbody>{p.months.map((z, mi) => {
                const cell = (d, k) => { const c = p.days[mi] && p.days[mi][d - 1]; const v = c ? c[k] : null
                  return <td key={d} className={cn(d > P.ndays[mi] && 'na', d <= P.ndays[mi] && wk(mi, d) && 'wk', isToday(mi, d) && 'now', v && (k ? 'sh' : 'pr'))}>{v ? n0(v) : ''}</td> }
                return <Frag key={mi}>
                  <tr className={cn('pr-row', mi === P.cur && 'cur')}><th rowSpan={2} className="l mon">{z.label}</th><td className="k">생산</td>{days.map(d => cell(d, 0))}
                    <td className="sum b">{z.past ? n0(z.prod) : ''}</td><td className="sum">{n0(z.plan)}</td><td className="sum">{z.past ? pc1(z.ach) : ''}</td>
                    <td className="sum">{z.past ? z.batches : ''}</td><td className={cn('sum', 'pl-' + ytxt(z.yld, t))}>{z.yld != null ? pc1(z.yld) : ''}</td>
                    <td rowSpan={2} className="sum b">{endStock[mi] != null ? n0(endStock[mi]) : ''}</td></tr>
                  <tr className={cn('sh-row', mi === P.cur && 'cur')}><td className="k">출하</td>{days.map(d => cell(d, 1))}<td className="sum b">{z.past ? n0(z.ship) : ''}</td><td className="sum" colSpan={4} /></tr>
                </Frag> })}</tbody>
              <tfoot><tr><th className="l" colSpan={2}>합계</th><td colSpan={nd} className="l">전년 이월 {n0(p.stock.carry)} kg · {p.stock.carry_can}캔 · 충진 {n0(p.stock.fill)} kg · 출하 {n0(p.stock.ship)} kg</td>
                <td className="sum b">{n0(x.prod)}</td><td className="sum">{n0(x.plan)}</td><td className="sum">{pc1(x.ach)}</td><td className="sum">{x.batches}</td>
                <td className={cn('sum', 'pl-' + ytxt(x.yld, t))}>{pc1(x.yld)}</td><td className="sum b">{n0(p.stock.now)}</td></tr></tfoot>
            </table>
          </div>
        </CardBody>
      </Card>
      <Card className="mt-3">
        <CardHeader className="py-2" title={<>원단위 — 계획 · 월별 실적 <span className="pl-unit">kg/kg</span></>} />
        <CardBody className="px-3 pb-2 pt-1.5">
          <table className="pl-cal pl-unitab">
            <thead><tr><th className="l">원재료</th><th className="sum">계획</th>{p.months.map(z => <th key={z.m}>{z.label}</th>)}<th className="sum">연간</th><th className="sum" title="계획 ÷ 실적 — 적게 쓸수록 높다">달성</th></tr></thead>
            <tbody>{mats.map(c => { const ya = uach(c.plan, x.units[c.k])
              return <tr key={c.k}><th className="l">{c.k}</th><td className="sum">{fx(c.plan, 3)}</td>
                {p.months.map(z => { const v = z.units && z.units[c.k]; return <td key={z.m} className={cn(v != null && 'pl-' + utxt(uach(c.plan, v)))}>{v != null ? fx(v, 3) : ''}</td> })}
                <td className="sum b">{fx(x.units[c.k], 3)}</td><td className={cn('sum b', 'pl-' + utxt(ya))}>{pc1(ya)}</td></tr> })}</tbody>
          </table>
        </CardBody>
      </Card>
    </>
  )
}

function ProdTab({ P, code, setCode, m, setM, view, setView, all, setAll }) {
  const prods = P.products.filter(p => p.kind !== 'stock')
  const p = prods.find(x => x.code === code) || prods[0]
  return (
    <>
      <SubTabs items={prods.map(x => [x.code, <span key={x.code} className="inline-flex items-center gap-1.5"><Code c={x.code} />{x.name}</span>])} value={p.code} onChange={setCode}
        right={<span className="ml-auto inline-flex items-center gap-3">
          {view === 'batch' && <><Seg items={[['m', '월'], ['y', '연간']]} value={all ? 'y' : 'm'} onChange={k => setAll(k === 'y')} />{!all && <MonthNav P={P} m={m} set={setM} />}</>}
          <Seg items={[['batch', '배치 기록'], ['cal', '생산 · 출하']]} value={view} onChange={setView} /></span>} />
      {view === 'batch' ? <BatchView P={P} p={p} m={m} all={all} /> : <CalView P={P} p={p} />}
    </>
  )
}

// ════════ 폐수 · 유틸리티 ════════
const judge = (d, v) => (!d || v == null ? '' : (d.hi != null && v > d.hi) || (d.lo != null && v < d.lo) ? 'bad' : '')
function UtilCard({ g, U, rows, m }) {
  const it = U.items, last = rows[rows.length - 1], prev = U.prev[String(m)] || {}
  const tiles = g.vals.map(k => ({ k, d: it[k], v: last ? last[k] : null }))
  ;(g.month_sum || []).forEach(k => tiles.push({ k: k + '_m', d: { name: it[k].name.replace(' 적산', '').replace('적산', '') + ' 이달', unit: it[k].unit }, v: last && prev[k] != null ? last[k] - prev[k] : null }))
  if (g.key === 'el') tiles.push({ k: 'e_m', d: { name: '이달 합계', unit: 'MWh' }, v: rows.length ? rows.reduce((a, r) => a + (r.e_total || 0), 0) / 1000 : null })
  const right = new Set(g.right || [])
  const series = g.chart.map((k, i) => ({ k, name: it[k].name, color: UC[i % UC.length], type: g.bars ? 'bar' : 'line', axis: right.has(k) ? 'r' : undefined, unit: it[k].unit ? ' ' + it[k].unit : '' }))
  const limits = []
  g.chart.forEach((k, i) => { const d = it[k], ax = right.has(k) ? 'r' : undefined
    if (d.hi != null) limits.push({ v: d.hi, axis: ax, label: `상한 ${d.hi}`, color: g.chart.length > 1 ? UC[i % UC.length] : undefined })
    if (d.lo != null) limits.push({ v: d.lo, axis: ax, label: `하한 ${d.lo}`, color: g.chart.length > 1 ? UC[i % UC.length] : undefined }) })
  const crow = rows.map(r => { const o = { label: String(+r.date.slice(8)), tip: md(r.date) }; g.chart.forEach(k => { o[k] = r[k] }); return o })
  return (
    <Card className="flex min-w-0 flex-col">
      <CardHeader className="py-2" title={g.name} right={<span className="truncate text-[11px] text-muted-foreground">{g.tags}</span>} />
      <CardBody className="flex flex-1 flex-col gap-1 px-3 pb-1.5 pt-2">
        <div className="pl-uvals">{tiles.map(x => <div key={x.k} className={cn('pl-uv', judge(x.d, x.v) && 'bad')} title={x.d.inst || ''}>
          <span>{x.d.name}</span><b className="tabular-nums">{fv(x.v)}<i>{x.d.unit}</i></b></div>)}</div>
        <Chart rows={crow} series={series} h={88} limits={limits} stack={!!g.stack} total={!!g.stack} unit={g.stack ? ' kWh' : ''} legend={series.length > 1} />
      </CardBody>
    </Card>
  )
}
function UtilTable({ U, rows, m }) {
  const it = U.items, prev = U.prev[String(m)] || {}, last = rows[rows.length - 1]
  if (!rows.length) return <Card><CardBody><div className="pl-empty">기록 없음</div></CardBody></Card>
  return (
    <Card>
      <CardBody className="px-3 pb-2 pt-2">
        <div className="qcscroll pl-uscroll">
          <table className="pl-ut">
            <thead><tr><th className="l">항목</th><th className="sum">전월 말</th>{rows.map(r => { const d = new Date(r.date + 'T00:00:00'); return <th key={r.date} className={cn((d.getDay() === 0 || d.getDay() === 6) && 'wk')}>{d.getDate()}</th> })}<th className="sum">이달</th></tr></thead>
            <tbody>{U.table.map(grp => <Frag key={grp.name}>
              <tr className="grp"><td colSpan={rows.length + 3}>{grp.name}</td></tr>
              {grp.keys.map(k => { const d = it[k], ctr = !!d.counter
                const vals = rows.map((r, i) => (ctr ? (r[k] != null ? r[k] - (i ? rows[i - 1][k] : (prev[k] != null ? prev[k] : r[k])) : null) : r[k]))
                const sum = ctr ? (last && prev[k] != null ? last[k] - prev[k] : null) : (vals.filter(v => v != null).reduce((a, v) => a + v, 0) / Math.max(1, vals.filter(v => v != null).length))
                return <tr key={k}><th className="l" title={d.inst || ''}>{d.name}{ctr && <em> · 일 사용</em>}{d.unit && <i>{d.unit}</i>}</th>
                  <td className="sum">{ctr && prev[k] != null ? fv(prev[k]) : ''}</td>
                  {vals.map((v, i) => <td key={i} className={cn(!ctr && judge(d, v))}>{fv(v)}</td>)}
                  <td className="sum b" title={ctr ? '이달 사용(마지막 − 전월 말)' : '이달 평균'}>{fv(sum)}</td></tr> })}
            </Frag>)}</tbody>
          </table>
        </div>
      </CardBody>
    </Card>
  )
}
function UtilTab({ P, m, setM, view, setView }) {
  const U = P.util, rows = U.rows.filter(r => r.m === m)
  return (
    <>
      <SubTabs items={[['card', '현황'], ['table', '일별 표']]} value={view} onChange={setView} right={<span className="ml-auto"><MonthNav P={P} m={m} set={setM} /></span>} />
      {view === 'card'
        ? <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">{U.groups.map(g => <UtilCard key={g.key} g={g} U={U} rows={rows} m={m} />)}</div>
        : <UtilTable U={U} rows={rows} m={m} />}
    </>
  )
}

// ════════ 셸 — CpHf 대시보드와 같은 사이드바 · 머리줄 ════════
const NAV = [
  ['sum', '종합 현황', LayoutDashboard], ['prog', '배치 진행 현황', ClipboardList],
  ['prod', '제품별 실적', Boxes], ['util', '폐수 · 유틸리티', Droplets],
]
const TITLE = { sum: '6공장 일일 현황', prog: '배치 진행 현황', prod: '제품별 실적', util: '폐수 · 유틸리티' }

export default function PlantApp() {
  const [P, setP] = useState(null)
  const [err, setErr] = useState(null)
  const [tab, setTab] = useState('sum')
  const [dark, setDark] = useState(() => { try { return (localStorage.getItem('fp_theme') || 'light') === 'dark' } catch { return false } })
  useEffect(() => { document.documentElement.classList.toggle('dark', dark); try { localStorage.setItem('fp_theme', dark ? 'dark' : 'light') } catch { /* 저장 못 해도 화면은 그대로 */ } }, [dark])
  const [maskOn, setMaskOn] = useState(true), [maskDemo, setMaskDemo] = useState(false)
  const [hidden, setHidden] = useState(() => new Set())
  const toggle = useCallback(k => setHidden(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n }), [])
  const hideVal = useMemo(() => ({ hidden, toggle }), [hidden, toggle])
  const [sumM, setSumM] = useState(null), [prodM, setProdM] = useState(null), [utilM, setUtilM] = useState(null)
  const [prodC, setProdC] = useState('A'), [prodView, setProdView] = useState('batch'), [allYear, setAllYear] = useState(false)
  const [utilView, setUtilView] = useState('card')
  const [draft, setDraft] = useState({}), [saving, setSaving] = useState(false)
  const [toast, setToast] = useState(null)
  const [, setTick] = useState(0)
  const load = useCallback(() => getPlant().then(j => { if (j.error) throw new Error(j.error); setP(j); setErr(null) }).catch(e => setErr(String(e.message || e))), [])
  useEffect(() => {
    getMask().then(m => { setMaskOn(!!m.on); setMaskDemo(!!m.demo) }).catch(() => {})
    load()
    const a = setInterval(load, 5 * 60 * 1000), b = setInterval(() => setTick(x => x + 1), 30 * 1000)
    return () => { clearInterval(a); clearInterval(b) }
  }, [load])
  // 저장 안 한 칸이 있으면 창을 닫기 전에 묻는다
  const dirty = Object.keys(draft).length > 0
  useEffect(() => { if (!dirty) return; const f = e => { e.preventDefault(); e.returnValue = '' }; window.addEventListener('beforeunload', f); return () => window.removeEventListener('beforeunload', f) }, [dirty])
  const showToast = (msg, kind = 'ok') => { setToast({ msg, kind }); setTimeout(() => setToast(null), 2600) }
  const saveProg = () => {
    setSaving(true)
    return fetch(apiUrl('/api/plant/progress'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cells: draft }) })
      .then(r => r.json()).then(j => { if (j.error) throw new Error(j.error); return load().then(() => { setDraft({}); showToast(`저장 ${String(j.at || '').slice(5).replace('-', '/')}`); return true }) })
      .catch(e => { showToast('저장 실패 — ' + (e.message || e), 'error'); return false }).finally(() => setSaving(false))
  }
  // 엑셀 — 현장 일일 보고 양식(시트 넷). 배치 진행 현황에 저장 안 한 칸이 있으면 먼저 저장한다(안 하면 엑셀에 빠진다)
  const [xlBusy, setXlBusy] = useState(false)
  const exportXlsx = () => {
    if (xlBusy) return
    setXlBusy(true)
    ;(dirty ? saveProg() : Promise.resolve(true)).then(ok => {
      if (!ok) return
      const a = document.createElement('a')
      a.href = apiUrl('/api/plant/xlsx')
      a.download = ''
      document.body.appendChild(a); a.click(); a.remove()
    }).finally(() => setTimeout(() => setXlBusy(false), 1500))
  }
  // 첫 화면에 다 — 한 화면짜리 보기(종합 · 배치 진행 · 생산·출하 달력 · 유틸리티 현황)는 넘치면 내용을 그만큼 줄인다(최소 0.8 —
  //   그보다 작으면 숫자를 못 읽는다). 표가 제 안에서 스크롤하는 보기(배치 기록 · 일별 표)는 줄이지 않는다
  const fitOn = !!P && (tab === 'sum' || tab === 'prog' || (tab === 'prod' && prodView === 'cal') || (tab === 'util' && utilView === 'card'))
  const fitRef = useRef(null)
  const [fz, setFz] = useState(1)
  const [, setFitTick] = useState(0)
  // 보기 · 달 · 자료가 바뀌거나 고친 칸이 생기고 없어질 때(첫 입력 · 되돌리기 · 저장) 원래 크기(1)부터 다시 잰다
  useEffect(() => { setFz(1) }, [tab, prodView, utilView, prodC, sumM, utilM, P, dirty])
  // 창 크기가 바뀌거나 글꼴을 다 받으면 원래 크기부터 다시 잰다 — 바뀐 크기가 자리 잡은 다음 프레임에 한 번 더 그린다.
  //   첫 측정은 내용 글꼴을 다 받기 전이라 내용이 더 높게 잡힐 때가 있고, 아래 맞춤은 줄이기만 하므로 다 받은 뒤(loadingdone) 1 부터 다시
  useEffect(() => {
    const f = () => { setFz(1); requestAnimationFrame(() => setFitTick(t => t + 1)) }
    window.addEventListener('resize', f)
    if (document.fonts) document.fonts.addEventListener('loadingdone', f)
    // 내용 높이가 나중에 바뀌어도(그래프 폭 재기 · 입력칸 줄바꿈) 다시 잰다
    let last = 0
    const ro = window.ResizeObserver && fitRef.current ? new ResizeObserver(es => { const hh = Math.round(es[0].contentRect.height); if (Math.abs(hh - last) >= 2) { last = hh; setFitTick(t => t + 1) } }) : null
    if (ro) ro.observe(fitRef.current)
    return () => { window.removeEventListener('resize', f); if (document.fonts) document.fonts.removeEventListener('loadingdone', f); if (ro) ro.disconnect() }
  }, [])
  // 넘치면 넘친 만큼 줄인다 — 줄이기만 한다. 배율을 바꾸면 글줄 높이가 화면 픽셀에 맞춰 반올림돼 내용 높이(nat)가 1~2% 들쭉날쭉해서,
  //   키우기도 하면 맞는 배율이 없는 창에서 두 값 사이를 끝없이 오간다(작은 배율에선 더 키우라 하고, 키우면 다시 줄이라 한다).
  //   키우는 것은 위의 '1 부터 다시 잴 때'뿐이다
  useLayoutEffect(() => {
    const el = fitRef.current; if (!el || !fitOn) return
    const main = el.parentElement, cs = getComputedStyle(main)
    const avail = main.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0) - 2
    const nat = el.getBoundingClientRect().height / fz
    const want = Math.max(0.8, Math.min(1, Math.floor((avail / nat) * 1000) / 1000))
    if (want < fz) setFz(want)
  })
  const now = new Date()
  const head = P && (
    <div className="flex flex-nowrap items-center justify-end gap-2 text-[12px]">
      {P.real && <span className="dummy-chip" title="CpHf 생산량·계획은 실적, 나머지(정제품·재고 품목·유틸리티·원료 투입)는 예시">예시 포함</span>}
      <Button size="sm" variant="default" className="whitespace-nowrap" onClick={exportXlsx} disabled={xlBusy}
        title="일일 보고 엑셀(Daily Report · Utility · 생산실적 · 배치 시트) — 지금 값으로"><Download className="size-3.5" />{xlBusy ? '만드는 중' : '엑셀'}</Button>
      {!maskDemo && <button type="button" onClick={() => setMask(!maskOn).then(() => location.reload()).catch(() => showToast('마스킹 전환 실패', 'error'))}
        title={maskOn ? '실제 이름 보기' : '사외용 일반 명칭으로 가리기'}
        className={cn('hdr-ctl inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-[12px] font-semibold transition',
          maskOn ? 'border-primary-600 bg-primary-600 text-white' : 'border-border bg-card text-muted-foreground hover:bg-muted')}>
        {maskOn ? <><Lock className="inline size-3.5 shrink-0" aria-hidden="true" />마스킹</> : <><LockOpen className="inline size-3.5 shrink-0" aria-hidden="true" />실제 이름</>}</button>}
      <div className="hdr-ctl inline-flex overflow-hidden rounded-lg border border-border font-semibold" role="group" aria-label="테마 전환">
        <button type="button" onClick={() => setDark(false)} aria-pressed={!dark} className={cn('inline-flex items-center gap-1 whitespace-nowrap px-3 py-1.5 transition', !dark ? 'bg-primary-600 text-white' : 'bg-card text-muted-foreground hover:bg-muted')}><Sun className="inline size-3.5 shrink-0" aria-hidden="true" />라이트</button>
        <button type="button" onClick={() => setDark(true)} aria-pressed={dark} className={cn('inline-flex items-center gap-1 whitespace-nowrap border-l border-border px-3 py-1.5 transition', dark ? 'bg-primary-600 text-white' : 'bg-card text-muted-foreground hover:bg-muted')}><Moon className="inline size-3.5 shrink-0" aria-hidden="true" />다크</button>
      </div>
      <span className="hdr-ctl inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-muted px-3 py-1.5 font-semibold tabular-nums text-slate-600">
        <Clock className="size-3.5 text-slate-400" /> {now.getMonth() + 1}/{now.getDate()}({WD[now.getDay()]}) {String(now.getHours()).padStart(2, '0')}:{String(now.getMinutes()).padStart(2, '0')}</span>
    </div>)
  return (
    <HideCtx.Provider value={hideVal}>
      <div className="flex h-screen overflow-hidden bg-background text-foreground">
        <aside className="flex w-60 flex-shrink-0 flex-col border-r border-slate-800 bg-slate-900 text-white">
          <div className="flex items-center gap-3 border-b border-slate-800 px-5 py-[18px]">
            <div className="brand-tile"><BrandMark /></div>
            <div><div className="font-display text-[17px] leading-tight">제조 AI 플랫폼</div><div className="text-[10.5px] text-slate-400">Smart Manufacturing Hub</div></div>
          </div>
          <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-5">
            {NAV.map(([k, label, Icon]) => (
              <button key={k} type="button" onClick={() => setTab(k)} className={cn('navb flex w-full items-center gap-3 rounded-lg px-4 py-2.5 text-[13px] font-medium', tab === k ? 'navb-on' : 'text-slate-400')}>
                <Deep icon={Icon} className="size-4" /><span>{label}</span>
                {k === 'prog' && dirty && <span className="ml-auto rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-400">{Object.keys(draft).length}</span>}
              </button>))}
          </nav>
          <div className="space-y-2 border-t border-slate-800 bg-slate-950/40 px-4 py-4 text-[11px] text-slate-400">
            {P && <div className="flex justify-between"><span>기준</span><span className="font-mono">{P.asof.slice(5).replace('-', '/')}</span></div>}
            {P && P.home !== 'plant' && <a href="/" className="mt-1 flex w-full items-center justify-center gap-1.5 rounded border border-slate-700 py-1.5 font-medium text-slate-300 transition-colors hover:border-slate-500 hover:text-white">
              <ArrowLeftRight className="size-3" aria-hidden="true" />CpHf 대시보드</a>}
          </div>
        </aside>
        <div className="flex flex-1 flex-col overflow-hidden">
          <header className="flex h-16 flex-shrink-0 items-center justify-between gap-4 border-b border-border bg-card px-6 shadow-sm">
            <h2 className="font-display min-w-0 truncate whitespace-nowrap text-[21px] text-slate-900">{TITLE[tab]}</h2>
            {head}
          </header>
          <main style={{ paddingRight: 40 }} className="flex-1 overflow-y-auto px-6 py-3">
            <div ref={fitRef} style={fitOn && fz < 1 ? { zoom: fz } : undefined}>
            {err ? <div className="pl-empty" style={{ height: 200 }}>불러오기 실패 — {err}</div>
              : !P ? <div className="pl-empty" style={{ height: 200 }}>불러오는 중</div>
              : tab === 'sum' ? <SumTab P={P} m={sumM ?? P.cur} setM={setSumM} />
              : tab === 'prog' ? <ProgTab P={P} draft={draft} setDraft={setDraft} onSave={saveProg} saving={saving} />
              : tab === 'prod' ? <ProdTab P={P} code={prodC} setCode={setProdC} m={prodM ?? P.cur} setM={setProdM} view={prodView} setView={setProdView} all={allYear} setAll={setAllYear} />
              : <UtilTab P={P} m={utilM ?? P.cur} setM={setUtilM} view={utilView} setView={setUtilView} />}
            </div>
          </main>
        </div>
        {toast && <div onClick={() => setToast(null)} className="fixed bottom-5 right-5 z-[80] flex max-w-[340px] cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xl">
          <span className={cn('inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-[var(--ink-on-tint)]', toast.kind === 'error' ? 'bg-[var(--coral)]' : 'bg-[var(--grass)]')}>{toast.kind === 'error' ? '!' : '✓'}</span>
          <div className="text-[13px] font-bold text-slate-800">{toast.msg}</div></div>}
      </div>
    </HideCtx.Provider>
  )
}
