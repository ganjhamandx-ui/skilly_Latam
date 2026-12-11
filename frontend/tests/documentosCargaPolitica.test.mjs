// Cubre PRT-27: solo el documento rechazado indicado admite corrección.
import test from 'node:test'
import assert from 'node:assert/strict'

import { accionCargaDocumento } from '../src/documentosCargaPolitica.mjs'

test('solo el rechazado indicado ofrece una corrección de versión', () => {
  const politica = { nuevos_permitidos: false, ids_rechazados: [12] }
  assert.deepEqual(
    accionCargaDocumento({ id_documento: 12, estado_revision: 'RECHAZADA' }, politica, 0),
    { modo: 'CORREGIR_RECHAZADO', etiqueta: 'Adjuntar versión corregida' },
  )
  assert.equal(
    accionCargaDocumento({ id_documento: 13, estado_revision: 'RECHAZADA' }, politica, 0),
    null,
  )
  assert.equal(
    accionCargaDocumento({ id_documento: 12, estado_revision: 'APROBADA' }, politica, 0),
    null,
  )
})

test('la carga general nunca habilita acciones sobre documentos pendientes o aprobados', () => {
  const politica = { nuevos_permitidos: true, ids_rechazados: [] }
  for (const estado of ['PENDIENTE', 'APROBADA', 'REEMPLAZADA', 'RECHAZADA']) {
    assert.equal(accionCargaDocumento({ id_documento: 20, estado_revision: estado }, politica), null)
  }
})

test('una corrección pendiente consume su rechazo y no afecta a otro documento rechazado', () => {
  const politica = { nuevos_permitidos: false, ids_rechazados: [14] }
  assert.equal(accionCargaDocumento({ id_documento: 12, estado_revision: 'REEMPLAZADA' }, politica, 1), null)
  assert.equal(accionCargaDocumento({ id_documento: 15, estado_revision: 'PENDIENTE' }, politica, 0), null)
  assert.equal(accionCargaDocumento({ id_documento: 14, estado_revision: 'RECHAZADA' }, politica, 1)?.modo, 'CORREGIR_RECHAZADO')
})
