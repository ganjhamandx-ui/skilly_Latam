/** @file Distingue errores de sesión, permisos, validación y escrituras con resultado incierto. */

import test from 'node:test'
import assert from 'node:assert/strict'
import { erroresDeCampos, mensajeApi, mensajeExcepcion, resultadoIncierto } from '../src/mensajesApi.mjs'

test('conserva detalles de negocio y distingue permiso de sesión finalizada', () => {
  assert.equal(mensajeApi({ mensaje: 'El documento está pendiente de revisión.' }, 409), 'El documento está pendiente de revisión.')
  assert.match(mensajeApi({}, 403), /permiso/)
  assert.match(mensajeApi({ detail: 'Las credenciales de autenticación no se proveyeron.' }, 403), /sesión ha finalizado/)
  assert.match(mensajeApi({}, 404), /No encontramos/)
})

test('presenta errores de campo con texto y descarta estructura y detalles internos', () => {
  const datos = { correo: ['Indica un correo válido.'], contrasena: { stack: 'Traceback' }, otro: ['HTTP 500'] }
  assert.deepEqual(erroresDeCampos(datos, ['correo', 'contrasena', 'otro']), { correo: 'Indica un correo válido.' })
  assert.equal(mensajeApi(datos, 400), 'Indica un correo válido.')
  assert.doesNotMatch(mensajeApi({ mensaje: 'Traceback en /home/app' }, 500), /500|Traceback|home/)
})

test('la pérdida de conexión en una escritura evita afirmar un resultado', () => {
  assert.match(mensajeExcepcion(new TypeError('Failed to fetch')), /conexión/)
  assert.equal(mensajeExcepcion(new TypeError('Network Error'), undefined, { incierto: true }), resultadoIncierto)
  assert.equal(mensajeApi({ detail: 'Internal Server Error' }, 502, { incierto: true }), resultadoIncierto)
})
