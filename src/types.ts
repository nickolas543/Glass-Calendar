export type Freq = 'day' | 'week' | 'month' | 'year'
export interface Repeat { freq: Freq; interval: number; days?: number[]; until?: string }

export interface EventData {
  title: string; allDay: boolean; start: string; end: string
  emoji?: string; category?: string; location?: string; notes?: string
  repeat?: Repeat; skip?: string[]
  /** Minutos antes de empezar en que avisa; -1 es no avisar. Si falta, vale lo elegido en Ajustes. */
  remind?: number
}
export interface TaskData {
  title: string; done: boolean; week: string; order: number; minutes: number
  date?: string; start?: number; emoji?: string; category?: string
  /** Con `repeat`, `date` es la primera vez y cada día hecho se anota en `doneOn`. */
  repeat?: Repeat; skip?: string[]; doneOn?: string[]
}
export interface CategoryData { name: string; color: Color; order: number }
export interface HabitData { name: string; emoji: string; color: Color; days: number[]; order: number }
export interface HabitLogData { habit: string; date: string }
export interface MoodData { date: string; value: number; note?: string }
export interface SpecialData { title: string; emoji: string; date: string; yearly: boolean }
export interface NoteData { text: string; emoji: string; date: string }
export interface PadData { title: string; text: string; edited: number }

export const COLORS = ['sky', 'blue', 'lilac', 'pink', 'coral', 'peach', 'butter', 'sage', 'teal', 'graphite'] as const
export type Color = (typeof COLORS)[number]
export const COLOR_NAMES: Record<Color, string> = {
  sky: 'Cielo', blue: 'Azul', lilac: 'Lila', pink: 'Rosa', coral: 'Coral',
  peach: 'Durazno', butter: 'Mantequilla', sage: 'Salvia', teal: 'Turquesa', graphite: 'Grafito',
}

export interface Settings {
  mode: 'auto' | 'light' | 'dark'
  theme: 'cielo' | 'lavanda' | 'rosa' | 'durazno' | 'salvia' | 'grafito'
  background: 'liso' | 'nubes' | 'amanecer' | 'pradera' | 'foto'
  photo: number
  font: 'sistema' | 'redonda' | 'suave' | 'clasica'
  solid: boolean
  firstDay: 0 | 1 | 6
  hour: 44 | 56 | 76
  h12: boolean
  dayStart: number
  weekend: boolean
  view: View
  remindEvents: number
  remindTasks: boolean
  remindSpecials: boolean
  /** Hora de los avisos de la mañana. */
  remindAt: number
}
export type View = 'day' | 'three' | 'week' | 'month' | 'agenda'
export type Page = 'cal' | 'tasks' | 'habits' | 'us'

export interface Kinds {
  event: EventData; task: TaskData; category: CategoryData; habit: HabitData; habitlog: HabitLogData
  mood: MoodData; special: SpecialData; note: NoteData; pad: PadData; settings: Partial<Settings>
}
export type Kind = keyof Kinds
export interface Doc<K extends Kind = Kind> {
  id: string; kind: K; owner: string; shared: boolean; data: Kinds[K]; visibleAt?: number
  /** Cuándo se cambió por última vez. Si dos equipos cambian lo mismo, gana el más nuevo. */
  at: number
}
export interface Person { id: string; name: string }

/** Una aparición concreta en el calendario: de un evento (quizá repetido), una tarea o una fecha especial. */
export interface Occ {
  key: string; id: string; type: 'event' | 'task' | 'special'
  day: number; min: number; endDay: number; endMin: number
  allDay: boolean; title: string; emoji?: string; category?: string
  shared: boolean; repeats: boolean; done?: boolean; location?: string
}
