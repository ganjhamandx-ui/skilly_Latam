import assert from 'node:assert/strict'
import test from 'node:test'
import { prepararIndicadores, segmentosIndicador } from '../src/indicadoresDatos.mjs'

function resumen() {
  return {
    indicadores: { profesionales: 4, solicitudes: 1, prestaciones: 0, pagos: 2 },
    estados: { profesionales: [{ estado: 'PENDIENTE', cantidad: 3 }, { estado: 'APROBADO', cantidad: 1 }], solicitudes: [], prestaciones: [], pagos: [] },
    resumen_financiero: { monto_retenido_clp: '75000.50', monto_liberado_clp: '125000.00', comision_pagos_liberados_clp: '12500.00', neto_pagos_liberados_clp: '112500.00' },
    carga_operativa: { validaciones_abiertas: 3, propuestas_en_revision: 0, cancelaciones_abiertas: 1 },
  }
}

test('los gráficos usan estados, bandejas e importes de la respuesta vigente', () => {
  const respuesta = resumen()
  const inicial = prepararIndicadores(respuesta)
  assert.deepEqual(segmentosIndicador(inicial.profesionales), ['var(--grafico-azul) 0% 75%', 'var(--grafico-verde) 75% 100%'])
  assert.deepEqual(inicial.operaciones.map(fila => fila.valor), [3, 0, 1])
  assert.deepEqual(inicial.pagos.map(fila => fila.valor), [75000.5, 125000])

  respuesta.estados.profesionales = [{ estado: 'PENDIENTE', cantidad: 2 }, { estado: 'APROBADO', cantidad: 2 }]
  respuesta.carga_operativa.validaciones_abiertas = 2
  const actualizado = prepararIndicadores(respuesta)
  assert.deepEqual(segmentosIndicador(actualizado.profesionales), ['var(--grafico-azul) 0% 50%', 'var(--grafico-verde) 50% 100%'])
  assert.equal(actualizado.operaciones[0].valor, 2)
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
