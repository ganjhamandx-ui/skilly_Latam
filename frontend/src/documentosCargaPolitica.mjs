/** Devuelve una acción de fila solo para un rechazo que SKILLY devolvió. */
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
