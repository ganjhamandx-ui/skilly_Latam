/**
 * Devuelve una acción de fila solo para un rechazo que SKILLY devolvió.
 * @param {Object} documento Versión cuyo estado de revisión se consulta.
 * @param {Object} politica Identificadores que la devolución habilitó para corrección.
 * @returns {?Object} Modo y etiqueta de sustitución o null si no procede editar la versión.
 */
export function accionCargaDocumento(documento, politica) {
  if (documento?.estado_revision === 'RECHAZADA' &&
      politica?.ids_rechazados?.includes(documento.id_documento)) {
    return {
      modo: 'CORREGIR_RECHAZADO',
      etiqueta: 'Adjuntar versión corregida',
    }
  }
  return null
}
