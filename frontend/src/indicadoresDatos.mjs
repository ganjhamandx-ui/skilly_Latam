const tonosProfesionales = {
  APROBADO: 'verde',
  PENDIENTE: 'azul',
  EN_REVISION: 'indigo',
  RECHAZADO: 'rojo',
}

export const numeroIndicador = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 })

export function etiquetaEstado(valor) {
  const texto = (valor || 'Sin estado').replaceAll('_', ' ').toLocaleLowerCase('es-CL')
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

export function prepararIndicadores(datos) {
  const { indicadores, estados, resumen_financiero: finanzas, carga_operativa: carga } = datos ?? {}
  const grupos = ['profesionales', 'solicitudes', 'prestaciones', 'pagos']
  if (!indicadores || !estados || !finanzas || !carga || grupos.some(clave =>
    !Number.isSafeInteger(indicadores[clave]) || indicadores[clave] < 0 || !Array.isArray(estados[clave]) ||
    estados[clave].some(fila => !fila || (fila.estado != null && typeof fila.estado !== 'string') ||
      !Number.isSafeInteger(fila.cantidad) || fila.cantidad < 0),
  )) throw new Error('No pudimos leer los indicadores. Vuelve a consultar.')

  const profesionales = estados.profesionales.map(({ estado, cantidad }) => ({
    id: estado ?? 'sin-estado', etiqueta: etiquetaEstado(estado), valor: cantidad,
    tono: tonosProfesionales[estado] || 'gris',
  }))
  const operaciones = [
    { id: 'validaciones', etiqueta: 'Validaciones abiertas', valor: carga.validaciones_abiertas, tono: 'azul' },
    { id: 'propuestas', etiqueta: 'Propuestas en revisión', valor: carga.propuestas_en_revision, tono: 'indigo' },
    { id: 'cancelaciones', etiqueta: 'Expedientes abiertos', valor: carga.cancelaciones_abiertas, tono: 'ambar' },
  ]
  const pagos = [
    { id: 'retenido', etiqueta: 'Retenido', valor: importe(finanzas.monto_retenido_clp), tono: 'azul' },
    { id: 'liberado', etiqueta: 'Liberado', valor: importe(finanzas.monto_liberado_clp), tono: 'verde' },
  ]
  if ([...profesionales, ...operaciones].some(({ valor }) => !Number.isSafeInteger(valor) || valor < 0) ||
      [...pagos.map(({ valor }) => valor), importe(finanzas.comision_pagos_liberados_clp), importe(finanzas.neto_pagos_liberados_clp)]
        .some(valor => !Number.isFinite(valor) || valor < 0)) {
    throw new Error('No pudimos leer los indicadores. Vuelve a consultar.')
  }

  return { ...datos, profesionales, operaciones, pagos }
}

function importe(valor) {
  return typeof valor === 'number' || (typeof valor === 'string' && valor.trim()) ? Number(valor) : NaN
}

export function segmentosIndicador(filas) {
  const positivas = filas.filter(({ valor }) => valor > 0)
  const total = positivas.reduce((suma, { valor }) => suma + valor, 0)
  let acumulado = 0
  return positivas.map((fila, indice) => {
    const inicio = acumulado / total * 360
    acumulado += fila.valor
    const fin = indice === positivas.length - 1 ? 360 : acumulado / total * 360
    return { ...fila, inicio, fin }
  })
}

export function distribucionOportunidades(oportunidades) {
  const cantidades = new Map()
  for (const item of oportunidades) {
    const estado = item.estado || 'SIN_ESTADO'
    cantidades.set(estado, (cantidades.get(estado) || 0) + 1)
  }
  const etiquetas = { PENDIENTE: 'Pendientes', ACEPTADO: 'Aceptadas', RECHAZADO: 'Rechazadas', RETIRADA: 'Retiradas' }
  const tonos = { PENDIENTE: 'ambar', ACEPTADO: 'verde', RECHAZADO: 'indigo' }
  return [...cantidades].sort(([a], [b]) => a.localeCompare(b)).map(([id, valor]) => ({
    id, etiqueta: etiquetas[id] || etiquetaEstado(id), valor, tono: tonos[id] || 'gris',
  }))
}
