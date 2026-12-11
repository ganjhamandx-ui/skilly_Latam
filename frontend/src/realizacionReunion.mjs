/**
 * Limita la declaración a la versión visible de la reunión habilitada por el servidor.
 * La API vuelve a comprobar el horario y resuelve la identidad desde la sesión.
 * @param {?Object} control Reserva, impedimento y posible evento de la consulta administrativa.
 * @param {?Object} reunion Reunión agendada con el inicio que vio el responsable.
 * @param {string} fuente Tipo de constancia revisada.
 * @param {string} folio Folio del respaldo externo.
 * @param {boolean} confirmo Declaración expresa del responsable.
 * @returns {?Object} Cuerpo de confirmación o null mientras falten requisitos.
 */
export function datosRealizacion(control, reunion, fuente, folio, confirmo) {
  if (!control?.id_reserva || control.impedimento !== null || control.id_evento ||
      reunion?.estado !== 'AGENDADA' || reunion.id_reunion !== control.id_reunion ||
      !reunion.fecha_hora || confirmo !== true ||
      !['ACTA', 'ASISTENCIA', 'PARTES'].includes(fuente) ||
      !/^[A-Za-z0-9][A-Za-z0-9_-]{3,47}$/.test(folio.trim())) return null

  return {
    accion: 'CONFIRMAR_REALIZACION',
    id_reunion: reunion.id_reunion,
    id_reserva: control.id_reserva,
    fecha_hora: reunion.fecha_hora,
    fuente,
    folio: folio.trim(),
    confirmo,
  }
}
