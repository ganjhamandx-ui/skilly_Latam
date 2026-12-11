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
