import { Dialog } from '@base-ui/react/dialog'
import { Drawer } from '@base-ui/react/drawer'
import { Popover } from '@base-ui/react/popover'
import clsx from 'clsx'
import { useLayoutEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { glide } from '../lib/motion.ts'
import { useMobile } from './hooks.ts'

const PATHS = {
  left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', down: 'M6 9l6 6 6-6', plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5', search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4',
  cal: 'M4 9.5h16M8 3.5v3M16 3.5v3M7 5h10a3 3 0 013 3v9a3 3 0 01-3 3H7a3 3 0 01-3-3V8a3 3 0 013-3z',
  list: 'M4 7l1.5 1.5L8 6M4 16l1.5 1.5L8 15M12 7.5h8M12 16.5h8',
  offline: 'M4 4l16 16M8.500 7.100A5.500 5.500 0 0117.200 10 4 4 0 0120 16.400M6.800 9.200A4.500 4.500 0 007.500 18H15',
  leaf: 'M5 19c0-9 5-14 14-14 0 9-5 14-14 14zM5 19l7-7',
  heart: 'M12 20s-7.5-4.4-7.5-10A4.2 4.2 0 0112 7.2 4.2 4.2 0 0119.500 10c0 5.600-7.500 10-7.500 10z',
  book: 'M7.500 4H17a1.500 1.500 0 011.500 1.500V20H8a2.500 2.500 0 01-2.500-2.500V6a2 2 0 012-2zM5.500 17.500A2.500 2.500 0 018 15h10.500M9.500 8h5',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.500a2.500 2.500 0 100-5 2.500 2.500 0 000 5zM9 19.500a2.500 2.500 0 100-5 2.500 2.500 0 000 5z',
  trash: 'M5 7h14M10 7V4.500h4V7M7 7l.8 12h8.400L17 7M10.500 11v5M13.500 11v5',
  bell: 'M6.500 16V11a5.500 5.500 0 0111 0v5l1.500 2H5zM10 20.500a2.200 2.200 0 004 0M12 5.500V3.500',
  repeat: 'M5 11V9.500A2.500 2.500 0 017.500 7H18M15 4l3 3-3 3M19 13v1.500a2.500 2.500 0 01-2.500 2.500H6M9 20l-3-3 3-3',
  pin: 'M12 21s6.500-5.600 6.500-11a6.500 6.500 0 10-13 0c0 5.400 6.500 11 6.500 11zM12 12.500a2.500 2.500 0 100-5 2.500 2.500 0 000 5z',
  panel: 'M7 5h10a3 3 0 013 3v8a3 3 0 01-3 3H7a3 3 0 01-3-3V8a3 3 0 013-3zM14.500 5v14',
  off: 'M5 5l14 14M8.500 6.200A9.500 9.500 0 0121 12a13 13 0 01-2 2.700M15 16.700A9.500 9.500 0 013 12a13 13 0 013-3.700',
} as const
export type IconName = keyof typeof PATHS
export const Icon = ({ n, size = 20 }: { n: IconName; size?: number }) => (
  <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={PATHS[n]} />
  </svg>
)

export function IconButton({ n, label, className, size, ...p }: { n: IconName; label: string; size?: number } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" aria-label={label} title={label} className={clsx('icon-btn', className)} {...p}><Icon n={n} size={size} /></button>
}

export function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange(v: T): void; label: string }) {
  const box = useRef<HTMLDivElement>(null), from = useRef<DOMRect | null>(null)
  useLayoutEffect(() => {
    const el = box.current!.querySelector('i')
    if (el && from.current) glide(el, from.current)
    from.current = null
  }, [value])
  const pick = (v: T, mouse: boolean) => {
    if (v === value) return
    if (mouse) from.current = box.current!.querySelector('i')?.getBoundingClientRect() ?? null
    onChange(v)
  }
  return (
    <div ref={box} className="seg" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} onClick={(e) => pick(v, e.detail > 0)}>{v === value && <i />}{text}</button>
      ))}
    </div>
  )
}

export const Toggle = ({ on, onChange, label }: { on: boolean; onChange(v: boolean): void; label: string }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={label} className="toggle" onClick={() => onChange(!on)}><i /></button>
)

export const Check = ({ on, onChange, label, className }: { on: boolean; onChange(): void; label: string; className?: string }) => (
  <button type="button" role="checkbox" aria-checked={on} aria-label={label} className={clsx('check', className)}
    onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onChange() }}>
    <Icon n="check" size={14} />
  </button>
)

export type CloseReason = 'escape' | 'outside'
interface SheetProps { open: boolean; onClose(r: CloseReason): void; title: string; anchor?: DOMRect; wide?: boolean; still?: boolean; className?: string; children: ReactNode }

/** Panel desde abajo en celular; junto a lo que se tocó, o centrado, en computadora. */
export function Sheet({ open, onClose, title, anchor, wide, still, className, children }: SheetProps) {
  const mobile = useMobile()
  const change = (o: boolean, d: { reason: string }) => { if (!o) onClose(d.reason === 'escape-key' ? 'escape' : 'outside') }
  if (mobile) return (
    <Drawer.Root open={open} onOpenChange={change}>
      <Drawer.Portal>
        <Drawer.Backdrop className={clsx('scrim slow', still && 'still')} />
        <Drawer.Viewport className="drawer-view">
          <Drawer.Popup className={clsx('drawer', still && 'still', className)}>
            <div className="grabber" />
            <Drawer.Content className="drawer-body"><Drawer.Title className="sr">{title}</Drawer.Title>{children}</Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  )
  if (anchor) return (
    <Popover.Root open={open} onOpenChange={change}>
      <Popover.Portal>
        <Popover.Positioner anchor={{ getBoundingClientRect: () => anchor }} side="right" align="center" sideOffset={10} collisionPadding={12} className="pop-pos">
          <Popover.Popup className={clsx('pop', className)}><Popover.Title className="sr">{title}</Popover.Title>{children}</Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
  return (
    <Dialog.Root open={open} onOpenChange={change}>
      <Dialog.Portal>
        <Dialog.Backdrop className={clsx('scrim', still && 'still')} />
        <Dialog.Popup className={clsx('dialog', wide && 'wide', still && 'still', className)}><Dialog.Title className="sr">{title}</Dialog.Title>{children}</Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

const EMOJI = '✨ 💙 🌷 ☁️ 📚 📝 💻 💼 🎓 🧪 🏃‍♀️ 🧘‍♀️ 💪 💊 🩺 🦷 🍽️ ☕ 🍰 🛒 🧺 🧹 🏠 🚗 ✈️ 🏖️ 🎬 🎧 🎨 🎁 🎂 🎉 💅 🛁 🐶 🐱 🌱 💸 📞 😴'.split(' ')
export function EmojiPick({ value, onChange, optional = true }: { value?: string; onChange(v: string | undefined): void; optional?: boolean }) {
  return (
    <Popover.Root>
      <Popover.Trigger className="emoji-btn" aria-label="Elegir emoji">{value || <Icon n="plus" size={16} />}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={8} align="start" collisionPadding={12} className="pop-pos over">
          <Popover.Popup className="pop emojis">
            <Popover.Title className="sr">Emoji</Popover.Title>
            {EMOJI.map((e) => <Popover.Close key={e} aria-label={e} onClick={() => onChange(e)}>{e}</Popover.Close>)}
            {optional && value && <Popover.Close className="none" onClick={() => onChange(undefined)}>Quitar emoji</Popover.Close>}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
