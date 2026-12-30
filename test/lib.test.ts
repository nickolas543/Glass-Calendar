import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addMonths, daysName, dn, dow, ds, dt, time, weekStart } from '../src/lib/dates.ts'
import { caret, merge } from '../src/lib/merge.ts'
import { quick } from '../src/lib/parse.ts'
import { alerts } from '../src/lib/remind.ts'
import { bars, begin, blocks, expand, flipDay, isDone, shiftAll, shiftTask, starts, taskDays } from '../src/lib/repeat.ts'
import type { Doc, EventData, Repeat, TaskData } from '../src/types.ts'

const d = dn
const list = (s: string, r: any, a: string, b: string) => starts(d(s), r, d(a), d(b)).map(ds)
const ev = (id: string, data: Partial<EventData>): Doc<'event'> => ({
  id, kind: 'event', owner: 'a', at: 1, shared: false,
  data: { title: id, allDay: false, start: '2026-12-21T09:00', end: '2026-12-21T10:00', ...data },
})

test('días y semanas', () => {
  assert.equal(dow(d('2026-12-23')), 3) // miércoles
  assert.equal(ds(weekStart(d('2026-12-23'), 1)), '2026-12-21')
  assert.equal(ds(weekStart(d('2026-12-20'), 1)), '2026-12-14')
  assert.equal(ds(weekStart(d('2026-12-23'), 0)), '2026-12-20')
  assert.equal(ds(addMonths(d('2027-01-31'), 1)), '2027-02-28')
  assert.equal(ds(addMonths(d('2027-01-31'), -2)), '2026-11-30')
  assert.equal(dt(d('2026-12-31'), 1450), '2027-01-01T00:10')
  assert.equal(time(0, true), '12 am'); assert.equal(time(750, true), '12:30 pm'); assert.equal(time(545, false), '09:05')
})

test('repeticiones', () => {
  assert.deepEqual(list('2026-12-01', { freq: 'day', interval: 3 }, '2026-12-05', '2026-12-12'), ['2026-12-07', '2026-12-10'])
  assert.deepEqual(list('2026-12-23', { freq: 'week', interval: 2, days: [1, 3] }, '2026-12-01', '2027-01-10'),
    ['2026-12-23', '2027-01-04', '2027-01-06'])
  assert.deepEqual(list('2026-10-31', { freq: 'month', interval: 1 }, '2026-11-01', '2027-02-28'),
    ['2026-11-30', '2026-12-31', '2027-01-31', '2027-02-28'])
  assert.deepEqual(list('2024-02-29', { freq: 'year', interval: 1 }, '2026-01-01', '2028-12-31'),
    ['2026-02-28', '2027-02-28', '2028-02-29'])
  assert.deepEqual(list('2026-12-01', { freq: 'day', interval: 1, until: '2026-12-02' }, '2026-12-01', '2026-12-30'), ['2026-12-01', '2026-12-02'])
})

test('excepciones y eventos de varios días', () => {
  const e = ev('a', { repeat: { freq: 'day', interval: 1 }, skip: ['2026-12-22'] })
  assert.deepEqual(expand([e], [], [], d('2026-12-21'), d('2026-12-23')).map((o) => ds(o.day)), ['2026-12-21', '2026-12-23'])
  const trip = ev('v', { allDay: true, start: '2026-12-18T00:00', end: '2026-12-22T00:00' })
  const o = expand([trip], [], [], d('2026-12-21'), d('2026-12-27'))
  assert.deepEqual(bars(o, d('2026-12-21'), 7, true).map((b) => [b.col, b.span, b.head, b.tail]), [[0, 2, false, true]])
})

test('los eventos que coinciden no se tapan', () => {
  const o = expand([
    ev('a', {}), ev('b', { start: '2026-12-21T09:30', end: '2026-12-21T11:00' }),
    ev('c', { start: '2026-12-21T10:00', end: '2026-12-21T10:30' }), ev('d', { start: '2026-12-21T11:00', end: '2026-12-21T12:00' }),
    ev('n', { start: '2026-12-21T23:00', end: '2026-12-22T01:00' }),
  ], [], [], d('2026-12-21'), d('2026-12-22'))
  const b = blocks(o, d('2026-12-21'), 2)
  assert.deepEqual(b.map((x) => [x.occ.id, x.day - d('2026-12-21'), x.lane, x.lanes]),
    [['a', 0, 0, 2], ['b', 0, 1, 2], ['c', 0, 0, 2], ['d', 0, 0, 1], ['n', 0, 0, 1], ['n', 1, 0, 1]])
})

test('mover toda la serie', () => {
  const orig = ev('a', { repeat: { freq: 'week', interval: 1, days: [1] }, skip: ['2026-12-28'] }).data
  const next = { ...orig, start: '2027-01-05T15:00', end: '2027-01-05T16:00' } // lunes 4 → martes 5
  const r = shiftAll(orig, d('2027-01-04'), next)
  assert.equal(r.start, '2026-12-22T15:00'); assert.deepEqual(r.repeat!.days, [2]); assert.deepEqual(r.skip, ['2026-12-29'])
})

test('tareas que se repiten', () => {
  const gym: TaskData = { title: 'Gym', done: false, week: '2026-12-21', order: 1, minutes: 60, date: '2026-12-22',
    repeat: { freq: 'week', interval: 1, until: '2027-01-12' }, skip: ['2026-12-29'], doneOn: ['2026-12-22'] }
  assert.deepEqual(taskDays(gym, d('2026-12-01'), d('2027-03-01')).map(ds), ['2026-12-22', '2027-01-05', '2027-01-12'])
  assert.ok(isDone(gym, d('2026-12-22'))); assert.ok(!isDone(gym, d('2027-01-05')))
  const o = expand([], [{ id: 'g', kind: 'task', owner: 'a', at: 1, shared: false, data: gym }], [], d('2027-01-04'), d('2027-01-10'))
  assert.deepEqual(o.map((x) => [x.key, x.repeats, x.done]), [[`g|${d('2027-01-05')}`, true, false]])
  const r = shiftTask(gym, d('2027-01-05'), { ...gym, date: '2027-01-06' }) // de martes a miércoles
  assert.deepEqual([r.date, r.week, r.skip, r.doneOn], ['2026-12-23', '2026-12-21', ['2026-12-30'], ['2026-12-23']])
})

test('elegir los días, como en una alarma', () => {
  const lun = d('2026-12-28'), week: Repeat = { freq: 'week', interval: 1, until: '2027-03-16' }
  const six = [2, 3, 4, 5, 6].reduce((r, k) => flipDay(r, lun, k), week)
  assert.deepEqual(six, { ...week, days: [1, 2, 3, 4, 5, 6] })
  assert.deepEqual(starts(lun, six, lun, lun + 8).map((n) => n - lun), [0, 1, 2, 3, 4, 5, 7, 8])
  assert.deepEqual([2, 3, 4, 5, 6].reduce((r, k) => flipDay(r, lun, k), six), week) // vuelve a ser solo los lunes
  assert.equal(flipDay(week, lun, 1), week) // siempre queda un día
  assert.deepEqual(begin(lun - 1, { ...week, days: [2, 4], until: '2026-12-27' }), [lun + 1, { ...week, days: [2, 4], until: '2026-12-29' }])
  assert.deepEqual([[1], [0], [1, 2, 3, 4, 5, 6], [1, 3, 5], [0, 6], [0, 5, 6], [1, 2, 4, 6], [0, 1, 2, 3, 4, 5, 6]].map(daysName),
    ['Todos los lunes', 'Todos los domingos', 'De lunes a sábado', 'Lunes, miércoles y viernes', 'Sábado y domingo', 'De viernes a domingo', 'Lun, mar, jue y sáb', 'Todos los días'])
  const t: TaskData = { title: 'MVP', done: false, week: '2026-12-28', order: 1, minutes: 60, date: '2026-12-28', repeat: six, doneOn: ['2026-12-28', '2026-12-29'] }
  const pick = (r: TaskData) => [r.date, r.repeat!.days, r.doneOn]
  // Empezar el miércoles no cambia los días ni lo ya hecho.
  assert.deepEqual(pick(shiftTask(t, lun, { ...t, date: '2026-12-30' })), ['2026-12-30', [1, 2, 3, 4, 5, 6], t.doneOn])
  // Quitar el lunes: la serie empieza el martes.
  assert.deepEqual(pick(shiftTask(t, lun, { ...t, repeat: flipDay(six, lun, 1) })), ['2026-12-29', [2, 3, 4, 5, 6], t.doneOn])
  // Arrastrar los martes al miércoles deja los jueves en su sitio.
  const two = { ...t, date: '2026-12-29', repeat: { ...week, days: [2, 4] }, doneOn: ['2026-12-29', '2026-12-31'] }
  assert.deepEqual(pick(shiftTask(two, lun + 8, { ...two, date: '2027-01-06' }, true)), ['2026-12-30', [3, 4], ['2026-12-30', '2026-12-31']])
})

test('la libreta conserva lo que escriben los dos', () => {
  assert.equal(merge('pan\nleche', 'pan\nleche\nhuevos', 'pan integral\nleche'), 'pan integral\nleche\nhuevos')
  assert.equal(merge('pan', 'pan y té', 'pan y café'), 'pan y té\n y café')
  assert.equal(merge('a', 'a b', 'a b c'), 'a b c')
  assert.equal(merge('uno dos', 'uno', 'uno dos tres'), 'uno tres')
  assert.equal(caret(5, 'hola tú', 'ay hola tú'), 8); assert.equal(caret(2, 'hola', 'hola 💙'), 2)
})

test('texto natural', () => {
  const now = d('2026-12-23') // miércoles
  const q = (t: string) => { const r = quick(t, now); return [r.title, ds(r.day), r.min, r.dur] }
  assert.deepEqual(q('Dentista mañana 4pm'), ['Dentista', '2026-12-24', 960, 60])
  assert.deepEqual(q('cena con mamá el viernes de 8 a 10 pm'), ['Cena con mamá', '2026-12-25', 1200, 120])
  assert.deepEqual(q('Examen 14 de febrero a las 9'), ['Examen', '2027-02-14', 540, 60])
  assert.deepEqual(q('estudiar hoy a las 5 por 2 horas'), ['Estudiar', '2026-12-23', 1020, 120])
  assert.deepEqual(q('Correr pasado mañana 7 de la mañana'), ['Correr 7', '2026-12-25', null, 60])
  assert.deepEqual(q('Correr mañana a las 7 de la mañana'), ['Correr', '2026-12-24', 420, 60])
  assert.deepEqual(q('Brunch sábado de 11 a 1 pm'), ['Brunch', '2026-12-26', 660, 120])
  assert.deepEqual(q('Comprar pan'), ['Comprar pan', '2026-12-23', null, 60])
  assert.deepEqual(q('Reunión 15:30'), ['Reunión', '2026-12-23', 930, 60])
  const y = quick('Yoga todos los lunes 7am', now)
  assert.deepEqual([y.title, ds(y.day), y.min, y.repeat], ['Yoga', '2026-12-28', 420, { freq: 'week', interval: 1, days: [1] }])
  const z = (t: string) => { const r = quick(t, now); return [r.title, ds(r.day), r.min, r.repeat?.days, r.repeat?.until] }
  assert.deepEqual(z('gym los martes 6pm'), ['Gym', '2026-12-29', 1080, [2], undefined])
  assert.deepEqual(z('Gym los martes y jueves'), ['Gym', '2026-12-24', null, [2, 4], undefined])
  assert.deepEqual(z('Gym todos los martes del 5 de enero al 2 de marzo'), ['Gym', '2027-01-05', null, [2], '2027-03-02'])
  assert.deepEqual(z('Curso cada lunes hasta el 15/2 a las 9'), ['Curso', '2026-12-28', 540, [1], '2027-02-15'])
  assert.ok(!quick('gym el martes', now).exact); assert.ok(quick('Examen 14 de febrero', now).exact)
})

test('recordatorios: qué se avisa y a qué hora', () => {
  const s = { remindEvents: 10, remindTasks: true, remindSpecials: true, remindAt: 8, h12: true } as any, from = d('2026-12-21')
  const plan = (events: Doc<'event'>[], tasks: Partial<TaskData>[] = [], specials: any[] = [], over = {}) => alerts(new Map(events.map((e) => [e.id, e])),
    tasks.map((t, i) => ({ id: `t${i}`, kind: 'task', owner: 'a', at: 1, shared: false, data: { title: `T${i}`, done: false, week: '2026-12-21', order: 1, minutes: 30, ...t } }) as Doc<'task'>),
    specials.map((x, i) => ({ id: `s${i}`, kind: 'special', owner: 'a', at: 1, shared: false, data: x }) as Doc<'special'>), { ...s, ...over }, from)
    .map((a) => [a.at, a.until, a.title, a.body])
  assert.deepEqual(plan([ev('Cita', { emoji: '☕', location: 'Café' })]), [['2026-12-21T08:50', '2026-12-21T09:00', '☕ Cita', 'Hoy a las 9 am · Café']])
  assert.deepEqual(plan([ev('Ya', { remind: 0 }), ev('No', { remind: -1 })]), [['2026-12-21T09:00', '2026-12-21T09:10', 'Ya', 'Empieza ahora · 9 am']])
  // Cruza la medianoche, y "a la 1" va en singular.
  assert.deepEqual(plan([ev('Vuelo', { start: '2026-12-23T00:05', end: '2026-12-23T03:00' })]).map((x) => [x[0], x[3]]), [['2026-12-22T23:55', 'Mañana a las 12:05 am']])
  assert.equal(plan([ev('Uno', { start: '2026-12-23T13:00', end: '2026-12-23T14:00' })])[0][3], 'Hoy a la 1 pm')
  assert.equal(plan([ev('Once', { start: '2026-12-23T11:00', end: '2026-12-23T12:00' })])[0][3], 'Hoy a las 11 am')
  assert.deepEqual(plan([ev('Viaje', { allDay: true, start: '2026-12-25T00:00', end: '2026-12-27T00:00', remind: 1440 })]).map((x) => [x[0], x[3]]), [['2026-12-24T08:00', 'Mañana, todo el día']])
  // Repetidos: uno por vez, sin los días quitados, y solo dentro de los próximos 60 días.
  const many = plan([ev('Gym', { repeat: { freq: 'day', interval: 1 }, skip: ['2026-12-22'] })])
  assert.equal(many.length, 59); assert.ok(!many.some((x) => x[0].startsWith('2026-12-22')))
  assert.deepEqual(plan([], [{ date: '2026-12-21' }, { date: '2026-12-21' }, { date: '2026-12-21', done: true }, { date: '2026-12-21', start: 600 }, {}]).map((x) => [x[0], x[2], x[3]]),
    [['2026-12-21T08:00', 'Hoy tienes 2 tareas', 'T0 · T1'], ['2026-12-21T10:00', 'T3', 'Es hora de tu tarea · 10 am']])
  assert.deepEqual(plan([], [], [{ title: 'Aniversario', emoji: '💍', date: '2024-12-24', yearly: true }]).map((x) => [x[0], x[3]]),
    [['2026-12-21T08:00', 'En 3 días · 24 de diciembre'], ['2026-12-24T08:00', '¡Es hoy!']])
  assert.deepEqual(plan([ev('Cita', {})], [{ date: '2026-12-21' }], [{ title: 'A', emoji: '', date: '2026-12-24', yearly: false }], { remindEvents: -1, remindTasks: false, remindSpecials: false }), [])
})
