/** @file Contrasta los límites de la agenda en Santiago con fechas UTC de verano e invierno. */

import test from 'node:test'
import assert from 'node:assert/strict'
import { inicioFuturoChile } from '../src/fechaProfesional.mjs'

test('Santiago en verano excluye el minuto iniciado e incluye el siguiente', () => {
  const ahora = new Date('2026-12-11T12:00:23Z')
  assert.equal(inicioFuturoChile('2026-12-11', '09:00', ahora), false)
  assert.equal(inicioFuturoChile('2026-12-11', '09:01', ahora), true)
})

test('Santiago en invierno conserva el día local al cambiar el día UTC', () => {
  const ahora = new Date('2026-07-12T03:30:00Z')
  assert.equal(inicioFuturoChile('2026-07-11', '23:30', ahora), false)
  assert.equal(inicioFuturoChile('2026-07-11', '23:31', ahora), true)
  assert.equal(inicioFuturoChile('2026-07-12', '00:00', ahora), true)
  assert.equal(inicioFuturoChile('2026-07-10', '23:59', ahora), false)
})
