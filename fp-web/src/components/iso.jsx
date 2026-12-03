/*
 * iso.jsx — 사이드바·요약카드 아이콘.
 *
 * ① Deep — lucide 아이콘을 뒤로 몇 겹 깔아 두께를 만드는 틀. 지금 디자인은 평면이라
 *    CSS(.iso-deep)가 맨 앞장만 보인다 — 겹을 다시 살리려면 그 규칙만 걷으면 된다.
 *
 * ② BrandMark — 사이드바 브랜드 자리의 막대 셋.
 *
 * ③ 캐니스터 아이콘 — 통을 면 세 장(윗면·빛·그늘)의 투명도로 그린다.
 */

/* ════════ ① lucide 아이콘 두껍게 ════════ */
/*  icon  = lucide 컴포넌트 (예: Container)
 *  depth = 뒤에 깔 겹 수 — 3이면 충분하고 그 이상은 뭉개진다
 *  step  = 겹 사이 간격(px). 빛이 왼쪽 위에 있다고 보고 오른쪽 아래로 쌓는다  */
export function Deep({ icon: Icon, className, depth = 3, step = 1 }) {
  return (
    <span className={`iso-deep ${className || ''}`}>
      {Array.from({ length: depth }, (_, i) => (
        // --o = 이 겹이 밀려나는 거리. transform을 CSS에 두는 이유는, 선택된 탭에서 이 값을
        // 늘였다 줄이며 두께가 숨 쉬게 만들기 때문이다(인라인 transform이면 애니메이션이 덮어쓴다)
        <Icon key={i} aria-hidden="true" style={{ '--o': (depth - i) * step, opacity: 0.13 + i * 0.07 }} />
      ))}
      <Icon aria-hidden="true" />
    </span>
  )
}

/* ════════ ② 사이드바 브랜드 — 막대 셋 ════════ */
/* 생산량이 오르는 막대 셋. 파랑 타일(.brand-tile) 위에 글자색(흰색)으로 그린다 — favicon.svg 와 같은 모양 */
export function BrandMark({ className }) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="currentColor" aria-hidden="true">
      <rect x="1" y="11" width="4.6" height="8" rx="0.6" />
      <rect x="7.7" y="6.5" width="4.6" height="12.5" rx="0.6" />
      <rect x="14.4" y="1" width="4.6" height="18" rx="0.6" />
    </svg>
  )
}

/* ════════ ③ 캐니스터 탭 요약카드 — 같은 통의 세 가지 얼굴 ════════ */
/*  선 아이콘을 겹쳐 두께를 주는 방식(Deep)은 24px에서 선끼리 뭉개져 입체가 아니라
 *  인쇄가 어긋난 것처럼 보인다. 이 자리는 면을 채워 그린다.  */
const O_TOP = 1, O_LIT = 0.68, O_DARK = 0.40      // 윗면 / 빛 받는 면 / 그늘진 면

/* 원기둥 — 바닥 타원 중심 (cx, base), 반지름 r, 높이 h */
function can(cx, base, r, h, { open = false, o = 1, mouth = 0.62, k = '' } = {}) {
  const ry = r * 0.44, top = base - h
  return ([
    <path key={k + 'd'} opacity={O_DARK * o}
      d={`M ${cx - r} ${base} L ${cx - r} ${top} A ${r} ${ry} 0 0 1 ${cx + r} ${top}
          L ${cx + r} ${base} A ${r} ${ry} 0 0 1 ${cx - r} ${base} Z`} />,
    <path key={k + 'l'} opacity={O_LIT * o}
      d={`M ${cx - r} ${base} L ${cx - r} ${top} A ${r} ${ry} 0 0 1 ${cx} ${top - ry}
          L ${cx} ${base + ry} A ${r} ${ry} 0 0 1 ${cx - r} ${base} Z`} />,
    // 입이 열린 통은 윗면을 고리로 그린다 — 가운데를 실제로 뚫어야 어떤 색 위에 얹혀도 맞는다
    // (바탕색을 칠해 메우면 칩 색이 카드 색과 다른 자리에서 그 사각형이 그대로 드러난다)
    open
      ? <path key={k + 't'} fillRule="evenodd" opacity={O_TOP * o}
          d={`M ${cx - r},${top} a ${r},${ry} 0 1,0 ${2 * r},0 a ${r},${ry} 0 1,0 ${-2 * r},0
              M ${cx - r * mouth},${top} a ${r * mouth},${ry * mouth} 0 1,0 ${2 * r * mouth},0
                a ${r * mouth},${ry * mouth} 0 1,0 ${-2 * r * mouth},0`} />
      : <ellipse key={k + 't'} cx={cx} cy={top} rx={r} ry={ry} opacity={O_TOP * o} />,
  ])
}
/* 밸브 — 목 + 손잡이. 이게 있어야 물통이 아니라 캐니스터로 읽힌다 */
const valveTop = (cx, y, s = 1, k = '') => ([
  <rect key={k + 'n'} x={cx - 0.9 * s} y={y - 3.4 * s} width={1.8 * s} height={3.6 * s} opacity={O_LIT} />,
  <rect key={k + 'c'} x={cx - 2.6 * s} y={y - 4.9 * s} width={5.2 * s} height={1.7 * s} rx={0.6 * s} opacity={O_TOP} />,
])
const IcoSvg = ({ className, children }) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor"
    shapeRendering="geometricPrecision" aria-hidden="true">{children}</svg>
)

export const IsoCanTwo = ({ className }) => (     // 보유 캐니스터 — 통이 여럿
  <IcoSvg className={className}>
    {can(8.2, 17.4, 4.3, 9.6, { o: 0.62, k: 'a' })}{valveTop(8.2, 7.8, 0.82, 'a')}
    {can(15.3, 20.4, 5.0, 11.6, { k: 'b' })}{valveTop(15.3, 8.8, 1, 'b')}
  </IcoSvg>
)

export const IsoCanOpen = ({ className }) => (    // 사용가능 공캔 — 뚜껑을 연 빈 통
  <IcoSvg className={className}>
    {can(12, 19.6, 5.6, 11.4, { open: true, mouth: 0.72, k: 'o' })}
  </IcoSvg>
)

/* 저울 위에 얹힌 캔 — 총 보유 무게.
   캔의 면은 반투명(0.4·0.68)이라 판 위에 그냥 얹으면 뒤의 판이 그대로 비쳐서 캔이 뒤로 간 것처럼
   보인다. 판을 캔 실루엣만큼 도려낸(mask) 다음 그 자리에 캔을 놓는다.
   판 앞쪽을 캔 위에 덮는 방법은 쓰면 안 된다 — 판 위에 선 물건은 판보다 전부 앞이다 */
export function IsoCanScale({ className }) {
  const K = 2.55, cy0 = 18.9, PW = 1.62, PZ = 1.75, CR = 3.5, CH = 8.0
  const J = (x, y, z) => [12 + (x - y) * K * 0.866, cy0 + (x + y) * K * 0.5 - z * K]
  const P = a => a.map(q => J(...q).map(n => n.toFixed(2)).join(',')).join(' ')
  const tier = (w, z0, z1, o, k) => ([
    <polygon key={k + 't'} points={P([[-w, -w, z1], [w, -w, z1], [w, w, z1], [-w, w, z1]])} opacity={O_TOP * o} />,
    <polygon key={k + 'r'} points={P([[-w, w, z1], [w, w, z1], [w, w, z0], [-w, w, z0]])} opacity={O_DARK * o} />,
    <polygon key={k + 'l'} points={P([[-w, -w, z1], [-w, w, z1], [-w, w, z0], [-w, -w, z0]])} opacity={O_LIT * o} />,
  ])
  const py = J(0, 0, PZ)[1], ry = CR * 0.44, top = py - CH
  const sil = `M ${12 - CR} ${py} L ${12 - CR} ${top} A ${CR} ${ry} 0 0 1 ${12 + CR} ${top}
               L ${12 + CR} ${py} A ${CR} ${ry} 0 0 1 ${12 - CR} ${py} Z`
  return (
    <IcoSvg className={className}>
      <mask id="iso-scale-cut" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
        <rect width="24" height="24" fill="#fff" /><path d={sil} fill="#000" />
      </mask>
      <g mask="url(#iso-scale-cut)">
        {tier(1.35, 0, 0.4, 0.5, 'f')}{tier(0.45, 0.4, 1.32, 0.38, 'c')}{tier(PW, 1.32, PZ, 1, 'p')}
      </g>
      {can(12, py, CR, CH, { k: 'w' })}
      {valveTop(12, top, 0.8, 'w')}
    </IcoSvg>
  )
}
