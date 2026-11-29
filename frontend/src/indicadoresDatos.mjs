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
  return positivas.map(({ tono, valor }, indice) => {
    const inicio = acumulado / total * 100
    acumulado += valor
    const fin = indice === positivas.length - 1 ? 100 : acumulado / total * 100
    return `var(--grafico-${tono}) ${inicio}% ${fin}%`
  })
}
