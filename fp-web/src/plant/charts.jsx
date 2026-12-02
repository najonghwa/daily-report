/*
 * charts.jsx — 6공장 통합 현황의 그래프 한 벌(막대 · 쌓은 막대 · 꺾은선 · 오른쪽 보조축 · 주의선).
 *   CpHf 대시보드 그래프와 같은 결(점선 격자 · 옅은 1px 테두리 · 아래로 옅어지는 면 · 끝점)이고, 두 가지를 더 지킨다.
 *   ① 마우스 값은 그림 밖 위 한 줄 — 그림 위에는 세로선·점만 둔다(값 상자가 그림을 가리면 답답하다).
 *      마우스가 없을 때는 마지막 값을 적어 둔다(줄 높이가 늘 같아 그림이 들썩이지 않는다).
 *   ② 범례를 누르면 그 계열을 끄고 켠다 — 같은 열쇠(k)의 계열은 화면의 그래프 전부가 함께 바뀐다(HideCtx).
 *   그림은 칸 폭을 재서 그 픽셀 그대로 그린다 — viewBox 로 늘이면 넓은 화면에서 글자까지 커진다.
 */
import { createContext, useContext, useEffect, useId, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

// 꺼 둔 계열 열쇠 모음 — 화면(PlantApp)이 하나를 들고 그래프 전부가 본다
export const HideCtx = createContext({ hidden: new Set(), toggle: () => {} })

// 값 글자 — 1000 이상은 정수, 10 이상은 소수 한 자리, 그 아래는 두 자리까지(끝의 0 은 뗀다)
export const fv = (v, d) => {
  if (v == null || v === '' || isNaN(+v)) return '—'
  const a = Math.abs(+v), mx = d != null ? d : a >= 1000 ? 0 : a >= 10 ? 1 : 2
  return (+v).toLocaleString('ko-KR', { maximumFractionDigits: mx })
}
function niceMax(v) {
  if (!(v > 0)) return 1
  const p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p
  return (n <= 1 ? 1 : n <= 1.5 ? 1.5 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 3 ? 3 : n <= 4 ? 4 : n <= 5 ? 5 : n <= 6 ? 6 : n <= 8 ? 8 : 10) * p
}
// 칸 폭 재기 — 바뀔 때만 다시 그린다
function useWidth() {
  const ref = useRef(null), [w, setW] = useState(0)
  useEffect(() => {
    const el = ref.current; if (!el) return
    const ro = new ResizeObserver(es => { const cw = Math.floor(es[0].contentRect.width); setW(x => (Math.abs(x - cw) >= 1 ? cw : x)) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}
const PLAN_C = '#cdd2d9'   // 계획 막대(옅은 회색) — CpHf 그래프의 계획과 같은 색

/* Chart — props
 *   rows   = [{label, tip?, [열쇠]: 값}]  · label = x축 이름표, tip = 값 줄 머리(없으면 label)
 *   series = [{k, name, color, type: 'bar'|'line', axis: 'r'(오른쪽 축), unit, plan(계획 막대), area(선 아래 면)}]
 *   h = 그림 높이(px) · stack = 막대를 쌓는다 · limits = [{v, axis, color, label}] 주의선 · unit = 계열 단위가 없을 때
 *   legend = 범례(기본: 계열이 둘 이상일 때) · legendTop = 범례를 값 줄 오른쪽에(짧은 범례 — 그만큼 카드가 낮아진다)
 *   total = 쌓은 막대의 합을 값 줄에 · rMax = 오른쪽 축 상한 고정 · idle = 마우스가 없을 때 값 줄이 가리킬 칸(기본: 값이 있는 마지막 칸) */
export function Chart({ rows, series, h = 110, stack, limits = [], unit = '', legend, legendTop, total, className, xEvery, rMax, idle }) {
  const { hidden, toggle } = useContext(HideCtx)
  const [wrap, W] = useWidth()
  const [hov, setHov] = useState(null)
  const gid = 'pc' + useId().replace(/[^a-zA-Z0-9]/g, '')
  const vis = series.filter(s => !hidden.has(s.k))
  const n = rows.length
  const hasBar = series.some(s => s.type === 'bar')
  const padL = 36, padR = series.some(s => s.axis === 'r') ? 36 : 10, padT = 7, padB = 17
  const pw = Math.max(10, W - padL - padR), ph = Math.max(10, h - padT - padB)
  // 축 범위 — 막대가 있는 축은 0 부터, 선만 있는 축은 값 범위(위아래 12% 여유) · 주의선은 범위에 넣는다
  const axisRange = ax => {
    const ss = vis.filter(s => (s.axis === 'r') === (ax === 'r'))
    if (!ss.length) return null
    const lim = limits.filter(l => (l.axis === 'r') === (ax === 'r')).map(l => +l.v)
    if (ss.some(s => s.type === 'bar')) {
      let mx = 0
      rows.forEach(r => {
        if (stack) mx = Math.max(mx, ss.filter(s => s.type === 'bar').reduce((a, s) => a + (+r[s.k] || 0), 0))
        ss.forEach(s => { if (r[s.k] != null && (!stack || s.type !== 'bar')) mx = Math.max(mx, +r[s.k]) })
      })
      lim.forEach(v => { mx = Math.max(mx, v) })
      return [0, ax === 'r' && rMax ? rMax : niceMax(mx * 1.05)]
    }
    const all = []
    rows.forEach(r => ss.forEach(s => { if (r[s.k] != null && !isNaN(+r[s.k])) all.push(+r[s.k]) }))
    all.push(...lim)
    if (!all.length) return [0, 1]
    let lo = Math.min(...all), hi = Math.max(...all)
    const pd = (hi - lo) * 0.12 || Math.abs(hi) * 0.08 || 1
    lo = lo >= 0 ? Math.max(0, lo - pd) : lo - pd; hi += pd
    return [lo, hi]
  }
  const L = axisRange('l'), R = axisRange('r')
  const Y = (v, ax) => { const g = (ax === 'r' ? R : L) || [0, 1]; return padT + ph * (1 - (v - g[0]) / ((g[1] - g[0]) || 1)) }
  const band = hasBar
  const gw = n ? pw / n : pw
  const X = i => band ? padL + gw * (i + 0.5) : padL + (n < 2 ? pw / 2 : pw * i / (n - 1))
  // 값 줄 — 마우스가 가리키는 칸(없으면 값이 있는 마지막 칸)
  const lastIdx = (() => { for (let i = n - 1; i >= 0; i--) if (vis.some(s => rows[i][s.k] != null)) return i; return n - 1 })()
  const at = hov != null ? hov : idle != null && idle >= 0 && idle < n ? idle : lastIdx
  const row = rows[at]
  const valText = !row ? '' : (row.tip || row.label) + ' · ' + vis.map(s => `${s.name} ${fv(row[s.k])}${row[s.k] == null ? '' : (s.unit != null ? s.unit : unit)}`).join(' · ')
    + (total && stack && vis.length > 1 ? ` · 합 ${fv(vis.reduce((a, s) => a + (+row[s.k] || 0), 0))}${unit}` : '')
  const onMove = e => {
    if (!n) return
    const r = e.currentTarget.getBoundingClientRect()
    const x = (e.clientX - r.left) * (W / (r.width || W))   // 화면이 배율(zoom)로 줄어 있으면 그림 좌표로 되돌린다
    const i = band ? Math.floor((x - padL) / gw) : Math.round((x - padL) / (pw / Math.max(1, n - 1)))
    setHov(Math.max(0, Math.min(n - 1, i)))
  }
  // x축 이름표 — 글자가 닿지 않게 건너뛴다
  const step = xEvery || Math.max(1, Math.ceil(n / Math.max(1, Math.floor(pw / 30))))
  const ticks = ax => { const g = ax === 'r' ? R : L; if (!g) return []; return [0, 0.5, 1].map(f => g[0] + (g[1] - g[0]) * f) }
  const tfmt = (v, g) => { const sp = g[1] - g[0]; return sp >= 20 ? fv(v, 0) : sp >= 2 ? fv(v, 1) : fv(v, 2) }
  const bars = vis.filter(s => s.type === 'bar'), lines = vis.filter(s => s.type !== 'bar')
  const bw = stack ? Math.min(18, gw * 0.62) : Math.min(14, (gw * 0.72) / Math.max(1, bars.length))
  const showLegend = legend != null ? legend : series.length > 1
  const legendEl = showLegend && <div className={cn('pc-legend', legendTop && 'top')}>
    {series.map(s => <button key={s.k} type="button" onClick={() => toggle(s.k)} className={cn('pc-lg', hidden.has(s.k) && 'off')} title={hidden.has(s.k) ? '보이기' : '숨기기'}>
      <i style={{ background: s.plan ? PLAN_C : s.color }} className={s.type === 'bar' ? '' : 'ln'} />{s.name}{s.axis === 'r' ? ' (우축)' : ''}</button>)}
  </div>
  return (
    <div className={cn('pchart', className)}>
      <div className="pc-top"><div className="pc-val" title={valText}>{valText}</div>{legendTop && legendEl}</div>
      <div ref={wrap} style={{ height: h }} className="relative">
        {W > 0 && <svg width={W} height={h} onMouseMove={onMove} onMouseLeave={() => setHov(null)} style={{ display: 'block' }}>
          <defs>
            {series.map(s => <linearGradient key={s.k} id={`${gid}b${series.indexOf(s)}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={s.plan ? PLAN_C : s.color} stopOpacity="1" /><stop offset="1" stopColor={s.plan ? PLAN_C : s.color} stopOpacity={s.plan ? 0.7 : 0.55} /></linearGradient>)}
            {series.map(s => <linearGradient key={'a' + s.k} id={`${gid}a${series.indexOf(s)}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={s.color} stopOpacity="0.30" /><stop offset="1" stopColor={s.color} stopOpacity="0.02" /></linearGradient>)}
          </defs>
          {/* 격자 + 왼쪽·오른쪽 눈금 */}
          {L && ticks('l').map((v, i) => <g key={'gl' + i}>
            <line x1={padL} x2={W - padR} y1={Y(v, 'l')} y2={Y(v, 'l')} stroke="var(--chart-grid)" strokeDasharray="3 4" />
            <text x={padL - 4} y={Y(v, 'l') + 3} textAnchor="end" fontSize="9" fill="var(--chart-text)">{tfmt(v, L)}</text></g>)}
          {R && ticks('r').map((v, i) => <text key={'gr' + i} x={W - padR + 4} y={Y(v, 'r') + 3} fontSize="9" fill="var(--chart-text)">{tfmt(v, R)}</text>)}
          {/* 마우스 칸 */}
          {hov != null && band && <rect x={padL + gw * hov} y={padT} width={gw} height={ph} fill="var(--row-hover)" />}
          {/* 막대 — 쌓기 또는 나란히 */}
          {rows.map((r, i) => {
            if (stack) {
              let acc = 0
              return <g key={'b' + i}>{bars.map(s => {
                const v = +r[s.k] || 0; if (v <= 0) return null
                const y0 = Y(acc, s.axis), y1 = Y(acc + v, s.axis); acc += v
                return <rect key={s.k} x={X(i) - bw / 2} y={y1} width={bw} height={Math.max(0.5, y0 - y1)} rx="1.5" fill={`url(#${gid}b${series.indexOf(s)})`} stroke="var(--chart-ink-line)" strokeWidth="1" />
              })}</g>
            }
            return <g key={'b' + i}>{bars.map((s, j) => {
              const v = r[s.k]; if (v == null || +v <= 0) return null
              const x = X(i) - (bw * bars.length) / 2 + bw * j, y = Y(+v, s.axis)
              return <rect key={s.k} x={x + 0.5} y={y} width={Math.max(1, bw - 1)} height={Math.max(0.5, Y(0, s.axis) - y)} rx="1.5" fill={`url(#${gid}b${series.indexOf(s)})`} stroke="var(--chart-ink-line)" strokeWidth="1" />
            })}</g>
          })}
          {/* 선 — 값이 빈 칸에서는 끊는다 */}
          {lines.map(s => {
            const segs = []; let cur = []
            rows.forEach((r, i) => { if (r[s.k] == null || isNaN(+r[s.k])) { if (cur.length) segs.push(cur); cur = [] } else cur.push([X(i), Y(+r[s.k], s.axis)]) })
            if (cur.length) segs.push(cur)
            const last = segs.length ? segs[segs.length - 1][segs[segs.length - 1].length - 1] : null
            const base = Y(((s.axis === 'r' ? R : L) || [0])[0], s.axis)
            return <g key={s.k}>
              {s.area && segs.map((P, si) => P.length > 1 && <path key={'a' + si} d={`M${P[0][0]},${base} ` + P.map(p => `L${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ') + ` L${P[P.length - 1][0]},${base} Z`} fill={`url(#${gid}a${series.indexOf(s)})`} />)}
              {segs.map((P, si) => <polyline key={si} points={P.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')} fill="none" stroke={s.color} strokeWidth={s.dim ? 1.6 : 2} strokeDasharray={s.dim ? '5 3' : undefined} strokeLinejoin="round" strokeLinecap="round" />)}
              {n <= 45 && rows.map((r, i) => r[s.k] != null && !isNaN(+r[s.k]) && <circle key={i} cx={X(i)} cy={Y(+r[s.k], s.axis)} r={s.dim ? 1.4 : 2} fill={s.color} stroke="var(--chart-paper)" strokeWidth="1" />)}
              {s.area && last && <circle cx={last[0]} cy={last[1]} r="3.4" fill={s.color} stroke="var(--chart-paper)" strokeWidth="1.6" />}
            </g>
          })}
          {/* 주의선 — 이름표가 10px 안으로 붙으면 다음 것은 왼쪽 끝에(겹쳐 읽히지 않게) */}
          {(() => { let lr = -99, ll = -99
            return limits.filter(l => (l.axis === 'r' ? R : L)).map(l => ({ l, y: Y(+l.v, l.axis) })).sort((a, b) => a.y - b.y).map(({ l, y }, i) => {
              const left = y - lr < 10 && y - ll >= 10
              if (left) ll = y; else lr = y
              const c = l.color || 'var(--chart-limit)'
              return <g key={'lm' + i}>
                <line x1={padL} x2={W - padR} y1={y} y2={y} stroke={c} strokeWidth="1.2" strokeDasharray="4 3" />
                <text x={left ? padL + 3 : W - padR - 2} y={y - 3} textAnchor={left ? 'start' : 'end'} fontSize="9" fontWeight="600" fill={c} paintOrder="stroke" stroke="var(--chart-paper)" strokeWidth="3">{l.label}</text></g> }) })()}
          {/* 마우스 세로선 · 선 위의 점 */}
          {hov != null && !band && <line x1={X(hov)} x2={X(hov)} y1={padT} y2={padT + ph} stroke="var(--line-strong)" strokeDasharray="2 2" />}
          {hov != null && lines.map(s => rows[hov] && rows[hov][s.k] != null && <circle key={'h' + s.k} cx={X(hov)} cy={Y(+rows[hov][s.k], s.axis)} r="3.6" fill={s.color} stroke="var(--chart-paper)" strokeWidth="1.6" />)}
          {/* x축 이름표 */}
          {rows.map((r, i) => (i % step === 0 || (i === n - 1 && n - 1 - i < step && (n - 1) % step > step / 2)) && <text key={'x' + i} x={X(i)} y={h - 5} textAnchor="middle" fontSize="9" fill="var(--chart-text)">{r.label}</text>)}
        </svg>}
      </div>
      {!legendTop && legendEl}
    </div>
  )
}
