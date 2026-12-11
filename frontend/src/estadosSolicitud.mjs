/**
 * Presenta la etapa de la solicitud sin modificar el código que consumen las decisiones.
 * @param {?string} estado Estado del expediente o de la asociación.
 * @returns {string} Etiqueta definida o texto derivado del código recibido.
 */
export function nombreEstado(estado) {
  const nombres = {
    PENDIENTE_PROFESIONAL: 'Pendiente de aceptación',
    ACEPTADA_PROFESIONAL: 'Aceptada por el profesional',
    RECHAZO_POR_COMUNICAR: 'Rechazada · comunicación pendiente',
    RECHAZO_COMUNICADO: 'Rechazo comunicado',
    PENDIENTE_CONTRATACION: 'Pendiente de contratación',
  }
  const texto = String(estado || 'Sin estado').toLowerCase().replaceAll('_', ' ')
  return nombres[estado] || texto.charAt(0).toUpperCase() + texto.slice(1)
}
