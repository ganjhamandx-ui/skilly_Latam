/** @file Verifica el envío de decisiones con CSRF y la conservación del cuerpo multipart. */

import assert from 'node:assert/strict'
import test from 'node:test'
import { accionContrato } from '../src/accionContrato.mjs'

test('envía la decisión con sesión del mismo origen y el CSRF recibido', async t => {
  const fetch = t.mock.method(globalThis, 'fetch')
  fetch.mock.mockImplementationOnce(async () => Response.json({ csrfToken: 'csrf-de-prueba' }))
  fetch.mock.mockImplementationOnce(async () => Response.json({ estado: 'ACEPTADA_PROFESIONAL' }), 1)
  const datos = { accion: 'ACEPTAR' }
  const url = '/api/coordinacion/mis-oportunidades/7/decision/'
  assert.deepEqual(await accionContrato(url, datos), { estado: 'ACEPTADA_PROFESIONAL' })
  const [ruta, opciones] = fetch.mock.calls[1].arguments
  assert.equal(ruta, url)
  assert.equal(opciones.headers['X-CSRFToken'], 'csrf-de-prueba')
  assert.equal(opciones.credentials, 'same-origin')
  assert.deepEqual(JSON.parse(opciones.body), datos)
})

test('conserva el adjunto multipart y deja el límite MIME al navegador', async t => {
  const fetch = t.mock.method(globalThis, 'fetch')
  fetch.mock.mockImplementationOnce(async () => Response.json({ csrfToken: 'csrf-de-prueba' }))
  fetch.mock.mockImplementationOnce(async () => Response.json({ mensaje: 'Registrado' }, { status: 201 }), 1)
  const datos = new FormData()
  datos.append('evidencia', new Blob(['prueba']), 'ficticio.pdf')
  await accionContrato('/descargos/', datos)
  const opciones = fetch.mock.calls[1].arguments[1]
  assert.equal(opciones.body, datos)
  assert.equal(opciones.headers['Content-Type'], undefined)
})

test('interrumpe la decisión si el servidor no entrega CSRF', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({}, { status: 403 }))
  await assert.rejects(accionContrato('/decision/', { accion: 'RECHAZAR' }), /sesión/)
  assert.equal(fetch.mock.callCount(), 1)
})
