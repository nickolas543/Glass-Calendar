import clsx from 'clsx'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { addMonths, day as mk, fmt, longDay, weekStart, ymd } from '../lib/dates.ts'
import { drop } from '../lib/drag.ts'
import { bars } from '../lib/repeat.ts'
import { draftEvent, set, useSettings, useStore } from '../store.ts'
import { colorOf, useOccs } from './hooks.ts'
import { AllDay } from './TimeGrid.tsx'

const ROW = 22, HEAD = 32

export default function Month({ peek }: { peek: boolean }) {
  const { firstDay } = useSettings(), cur = useStore((x) => x.day), live = useRef<HTMLDivElement>(null)
  const { y, m } = ymd(cur), first = weekStart(mk(y, m, 1), firstDay)
  useEffect(() => {
    let lit: Element | null = null
    const hide = () => { lit?.classList.remove('lit'); lit = null }
    drop.zone = {
      hit(x, y) {
        const c = document.elementsFromPoint(x, y).find((e) => e instanceof HTMLElement && e.dataset.cell) as HTMLElement | undefined
        return c ? { day: +c.dataset.cell!, min: null } : null
      },
      show(at) { hide(); lit = live.current!.querySelector(`[data-cell="${at.day}"]`); lit?.classList.add('lit') },
      hide, edge() {},
    }
    return () => { drop.zone = null }
  }, [])

  return (
    <div className="month">
      <div className="month-head">{Array.from({ length: 7 }, (_, i) => <span key={i}>{fmt(first + i, { weekday: 'short' })}</span>)}</div>
      <div className="month-pages" data-slide="" ref={live}>
        {(peek ? [-1, 0, 1] : [0]).map((k) => <Leaf key={y * 12 + m + k} cur={addMonths(mk(y, m, 1), k)} side={k} />)}
      </div>
    </div>
  )
}

function Leaf({ cur, side }: { cur: number; side: number }) {
  const s = useSettings()
  const now = useStore((x) => x.today), cats = useStore((x) => x.docs.category)
  const { y, m } = ymd(cur)
  const from = weekStart(mk(y, m, 1), s.firstDay)
  const weeks = Math.ceil((mk(y, m + 1, 1) - from) / 7)
  const occs = useOccs(from, from + weeks * 7 - 1)
  const rows = useMemo(() => Array.from({ length: weeks }, (_, w) => bars(occs, from + w * 7, 7, false)), [occs, from, weeks])
  const grid = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(3)

  useLayoutEffect(() => {
    const el = grid.current!, measure = () => setFit(Math.max(1, Math.floor((el.clientHeight / weeks - HEAD - 4) / ROW)))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [weeks])

  const open = (d: number) => set({ day: d, view: 'day' })
  return (
    <div className="month-grid" style={{ translate: `${side * 100}% 0` }} inert={side !== 0} ref={grid}>
      {rows.map((row, w) => {
        const max = row.reduce((k, b) => Math.max(k, b.lane + 1), 0)
        const show = max > fit ? fit - 1 : fit
        return (
          <div className="month-row" key={from + w * 7}>
            {Array.from({ length: 7 }, (_, i) => {
              const d = from + w * 7 + i, more = row.filter((b) => b.lane >= show && b.col <= i && i < b.col + b.span).length
              return (
                <div key={d} data-cell={d} className={clsx('cell', ymd(d).m !== m && 'other', d === now && 'today')}
                  onClick={(e) => (e.target as HTMLElement).dataset.cell && draftEvent(d, null, 60, e.currentTarget.getBoundingClientRect())}>
                  <button type="button" className="num" aria-label={longDay(d)} onClick={() => open(d)}>{ymd(d).d}</button>
                  {more > 0 && <button type="button" className="more" onClick={() => open(d)}>+{more}<span> más</span></button>}
                </div>
              )
            })}
            <div className="month-bars" style={{ '--n': 7 } as CSSProperties}>
              {row.filter((b) => b.lane < show).map((b) => <AllDay key={b.occ.key} b={b} color={colorOf(cats, b.occ)} month />)}
            </div>
          </div>
        )
      })}
    </div>
  )
}
