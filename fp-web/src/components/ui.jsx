// shadcn/ui 스타일 프리미티브 (Tailwind v4 토큰 사용) — 흰 틀 · 파랑
// 규칙: 1px 선 · 모서리 3~4px · 그림자 없음. 강조는 파랑 하나(면이면 흰 글씨).
import { cn } from '@/lib/utils'

/* ── Card ── */
export function Card({ className, ...p }) {
  // cardx = 탭을 열 때 카드가 순서대로 나타나는 움직임(index.css)
  return <div className={cn('cardx rounded-[4px] border border-[var(--line)] bg-card text-card-foreground', className)} {...p} />
}
export function CardHeader({ className, title, desc, right, ...p }) {
  return (
    <div className={cn('cardh flex items-center justify-between gap-2 border-b border-[var(--line-soft)] px-4 py-2.5', className)} {...p}>
      <div className="min-w-0">
        <div className="font-display truncate text-[15px] text-foreground">{title}</div>
        {desc && <div className="text-[11.5px] leading-snug text-muted-foreground">{desc}</div>}
      </div>
      {right}
    </div>
  )
}
export function CardBody({ className, ...p }) {
  return <div className={cn('cardb p-4', className)} {...p} />
}

/* ── Badge ── */
/* 옅은 시맨틱 면 + 진한 시맨틱 글씨. 선은 outline 만 */
const BADGE = {
  default: 'bg-muted text-foreground',
  primary: 'bg-[var(--color-info-bg)] text-[var(--color-info)]',
  success: 'bg-[var(--color-success-bg)] text-[var(--color-success)]',
  warning: 'bg-[var(--color-warning-bg)] text-[var(--color-warning)]',
  error: 'bg-[var(--color-error-bg)] text-[var(--color-error)]',
  outline: 'bg-card text-muted-foreground border-[var(--line)]',
}
export function Badge({ variant = 'default', className, ...p }) {
  return <span className={cn('inline-flex items-center gap-1 rounded-[3px] border border-transparent px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap', BADGE[variant], className)} {...p} />
}

/* ── 상태 점(신호등) ── */
const DOT = { success: 'bg-[var(--color-success)]', warning: 'bg-[var(--color-warning)]', error: 'bg-[var(--color-error)]', info: 'bg-[var(--color-info)]', muted: 'bg-muted-foreground' }
export function StatusDot({ s = 'muted', pulse, className }) {
  return <span className={cn('inline-block size-2 rounded-full', DOT[s], pulse && 'animate-pulse', className)} />
}

/* ── Button ── */
/* 1px 선 단추. primary = 파랑 면 + 흰 글씨. ghost는 선 없이 호버 면만 */
const BTN = {
  default: 'border border-[var(--line)] bg-card text-foreground hover:bg-accent hover:border-[var(--line-strong)]',
  primary: 'border border-[var(--accent-solid)] bg-[var(--accent-solid)] text-[var(--on-accent)] hover:bg-[var(--accent-solid-hover)]',
  ghost: 'text-muted-foreground hover:bg-[var(--card-2)] hover:text-foreground',
}
export function Button({ variant = 'default', size = 'md', className, ...p }) {
  const sz = size === 'sm' ? 'h-7 px-2.5 text-[12px]' : size === 'icon' ? 'size-8' : 'h-9 px-3.5 text-[13px]'
  return <button className={cn('inline-flex items-center justify-center gap-1.5 rounded-[3px] font-semibold transition disabled:opacity-40', BTN[variant], sz, className)} {...p} />
}
