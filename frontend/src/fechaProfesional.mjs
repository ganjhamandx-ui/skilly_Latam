/**
 * Conserva fechas civiles y presenta marcas temporales en la zona de Santiago.
 * @param {string|null} valor Fecha o marca temporal recibida.
 * @param {boolean} [conHora=false] Incluye horas y minutos para marcas temporales.
 * @returns {string} Fecha legible, texto original inválido o «No informada».
 */
export function formatearFechaChile(valor, conHora = false) {
  if (!valor) return 'No informada'
  const texto = String(valor)
  if (/^\d{4}-\d{2}-\d{2}$/.test(texto)) {
    const [anio, mes, dia] = texto.split('-')
    return `${dia}/${mes}/${anio}`
  }
  const fecha = new Date(texto)
  if (Number.isNaN(fecha.getTime())) return texto
  return new Intl.DateTimeFormat('es-CL', {
    timeZone: 'America/Santiago',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...(conHora ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}),
  }).format(fecha)
}

const relojChile = new Intl.DateTimeFormat('es-CL', {
  timeZone: 'America/Santiago', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
})

/**
 * Compara dos minutos civiles de Santiago sin depender de la zona del navegador.
 * @param {string} fecha Día local en formato AAAA-MM-DD.
 * @param {string} hora Inicio con horas y minutos de dos cifras.
 * @param {Date} [instante] Referencia absoluta para obtener la fecha y hora chilenas.
 * @returns {boolean} Indica si el minuto de inicio es estrictamente posterior.
 */
export function inicioFuturoChile(fecha, hora, instante = new Date()) {
  const partes = Object.fromEntries(relojChile.formatToParts(instante).map(p => [p.type, p.value]))
  const hoy = `${partes.year}-${partes.month}-${partes.day}`
  return fecha > hoy || (fecha === hoy && hora.slice(0, 5) > `${partes.hour}:${partes.minute}`)
}
