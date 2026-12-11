import assert from 'node:assert/strict'
import test from 'node:test'
import { distribucionOportunidades, prepararIndicadores, segmentosIndicador } from '../src/indicadoresDatos.mjs'
import { geometriaSector } from '../src/geometriaAnillo.mjs'

/**
 * Combina importes decimales, estados vacíos y recuentos positivos para detectar pérdidas de precisión y actividad ficticia.
 * @returns {Object} Una respuesta sintética independiente por prueba.
 */
function resumen() {
  return {
    indicadores: { profesionales: 4, solicitudes: 1, prestaciones: 0, pagos: 2 },
    estados: { profesionales: [{ estado: 'PENDIENTE', cantidad: 3 }, { estado: 'APROBADO', cantidad: 1 }], solicitudes: [], prestaciones: [], pagos: [] },
    resumen_financiero: { monto_retenido_clp: '75000.50', monto_liberado_clp: '125000.00', comision_pagos_liberados_clp: '12500.00', neto_pagos_liberados_clp: '112500.00' },
    carga_operativa: { validaciones_abiertas: 3, propuestas_en_revision: 0, cancelaciones_abiertas: 1 },
  }
}

test('el anillo profesional cuenta cada asociación, incluidos estados históricos y ausentes', () => {
  const datos = ['ACEPTADO', 'PENDIENTE', 'ACEPTADO', null, 'RETIRADO'].map(estado => ({
    estado, estado_solicitud: 'RECIBIDA',
  }))
  const filas = distribucionOportunidades(datos)
  assert.deepEqual(Object.fromEntries(filas.map(fila => [fila.id, fila.valor])),
    { ACEPTADO: 2, PENDIENTE: 1, RETIRADO: 1, SIN_ESTADO: 1 })
  assert.deepEqual(distribucionOportunidades([]), [])
})

test('los gráficos usan estados, bandejas e importes de la respuesta vigente', () => {
  const respuesta = resumen()
  const inicial = prepararIndicadores(respuesta)
  const angulos = filas => segmentosIndicador(filas).map(({ inicio, fin }) => [inicio, fin])
  assert.deepEqual(angulos(inicial.profesionales), [[0, 270], [270, 360]])
  assert.deepEqual(inicial.operaciones.map(fila => fila.valor), [3, 0, 1])
  assert.deepEqual(inicial.pagos.map(fila => fila.valor), [75000.5, 125000])

  respuesta.estados.profesionales = [{ estado: 'PENDIENTE', cantidad: 2 }, { estado: 'APROBADO', cantidad: 2 }]
  respuesta.carga_operativa.validaciones_abiertas = 2
  const actualizado = prepararIndicadores(respuesta)
  assert.deepEqual(angulos(actualizado.profesionales), [[0, 180], [180, 360]])
  assert.equal(actualizado.operaciones[0].valor, 2)
})

test('la proyección elíptica conserva las paredes visibles en la unión, el frente y el fondo', () => {
  const frente = geometriaSector(122, 302)
  const fondo = geometriaSector(32, 120)
  assert.ok(frente.paredExterior)
  assert.equal(frente.paredInterior, '')
  assert.equal(fondo.paredExterior, '')
  assert.ok(fondo.paredInterior)
  for (const instrumento of [false, true]) {
    const vuelta = geometriaSector(0, 360, instrumento)
    assert.ok(vuelta.paredInterior && vuelta.paredExterior)
    assert.equal(vuelta.cara.match(/A /g).length, 4)
    assert.equal(/NaN|Infinity/.test(JSON.stringify(vuelta)), false)
  }
  const filas = [{ valor: 0 }, { valor: 1 }, { valor: 99999 }]
  const sectores = segmentosIndicador(filas)
  assert.equal(sectores.length, 2)
  assert.equal(sectores[0].fin, sectores[1].inicio)
  assert.equal(sectores[1].fin, 360)
})

test('un estado vacío produce un anillo sin segmentos y conserva un cero confirmado', () => {
  const respuesta = resumen()
  respuesta.indicadores.profesionales = 0
  respuesta.estados.profesionales = []
  respuesta.resumen_financiero.monto_retenido_clp = '0.00'
  const datos = prepararIndicadores(respuesta)
  assert.deepEqual(segmentosIndicador(datos.profesionales), [])
  assert.equal(datos.pagos[0].valor, 0)
})

test('un dato financiero ausente o un conteo inválido no se convierte en cero', () => {
  const respuesta = resumen()
  assert.throws(() => prepararIndicadores({ ...respuesta, carga_operativa: { ...respuesta.carga_operativa, validaciones_abiertas: -1 } }))
  respuesta.resumen_financiero.monto_retenido_clp = null
  assert.throws(() => prepararIndicadores(respuesta))
})
