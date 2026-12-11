/** @file Preparación de los indicadores administrativos y de la distribución de oportunidades. */

const tonosProfesionales = {
  APROBADO: 'verde',
  PENDIENTE: 'azul',
  EN_REVISION: 'indigo',
  RECHAZADO: 'rojo',
}

export const numeroIndicador = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 })

/**
 * Convierte un estado interno en una etiqueta de lectura local.
 * @param {?string} valor Estado registrado en la API.
 * @returns {string} Etiqueta de la serie o indicación de estado ausente.
 */
export function etiquetaEstado(valor) {
  const texto = (valor || 'Sin estado').replaceAll('_', ' ').toLocaleLowerCase('es-CL')
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

/**
 * Valida los conteos y los importes antes de construir las series del panel administrativo.
 * @param {Object} datos Indicadores, desglose de estados, carga operativa y resumen financiero.
 * @returns {Object} Respuesta enriquecida con profesionales, operaciones y pagos.
 * @throws {Error} Si falta un grupo o una magnitud no es válida para su serie.
 */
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

/**
 * Distingue un dato financiero ausente del cero registrado.
 * @param {unknown} valor Valor numérico o texto decimal.
 * @returns {number} Valor convertido o NaN para activar la validación del resumen.
 */
function importe(valor) {
  return typeof valor === 'number' || (typeof valor === 'string' && valor.trim()) ? Number(valor) : NaN
}

/**
 * Reparte la vuelta entre las filas positivas y fija el último extremo en 360 grados.
 * @param {Object[]} filas Series con valor y metadatos de presentación.
 * @returns {Object[]} Sectores con inicio y fin en grados. Una serie vacía produce un arreglo vacío.
 */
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

/**
 * Agrupa las oportunidades por el estado de la asociación del profesional.
 * @param {Object[]} oportunidades Oportunidades visibles de la sesión.
 * @returns {Object[]} Cantidades y etiquetas por estado, ordenadas por su código.
 */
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
