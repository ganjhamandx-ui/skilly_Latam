import test from 'node:test'
import assert from 'node:assert/strict'
import { datosRealizacion } from '../src/realizacionReunion.mjs'

const control = { id_reunion: 3, id_reserva: 8, impedimento: null }
const reunion = { id_reunion: 3, estado: 'AGENDADA', fecha_hora: '2026-12-14T09:00:00-03:00' }
/**
 * Prueba la acreditación con un folio que necesita normalización y una confirmación explícita.
 * @param {Object} c Control de realización devuelto por el servidor.
 * @param {Object} r Versión de la reunión visible en la interfaz.
 * @returns {Object|null} Datos que se enviarían o null si la reunión no es acreditable.
 */
const preparar = (c, r) => datosRealizacion(c, r, 'ACTA', ' ES4-10 ', true)

test('La confirmación identifica la versión reservada y omite la identidad del cliente', () => {
  assert.deepEqual(preparar({ ...control, id_responsable: 100 }, reunion), {
    accion: 'CONFIRMAR_REALIZACION', id_reunion: 3, id_reserva: 8,
    fecha_hora: reunion.fecha_hora, fuente: 'ACTA', folio: 'ES4-10', confirmo: true,
  })
})

test('Solo una reunión agendada, vigente y habilitada por el servidor admite confirmación', () => {
  for (const cambio of [{ impedimento: 'Futura' }, { id_reserva: null }, { id_evento: 4 }, { id_reunion: 5 }]) {
    assert.equal(preparar({ ...control, ...cambio }, reunion), null)
  }
  for (const estado of ['REALIZADA', 'POSTERGADA', 'CANCELADA']) {
    assert.equal(preparar(control, { ...reunion, estado }), null)
  }
})

test('Se requiere una fuente conocida, un folio válido y la declaración explícita', () => {
  for (const datos of [['', 'ES4-10', true], ['ACTA', ' ', true], ['PARTES', 'a@b.cl', true],
    ['ACTA', 'ES4-10', false], ['ASISTENCIA', 'ES4-10', 'true']]) {
    assert.equal(datosRealizacion(control, reunion, ...datos), null)
  }
})
