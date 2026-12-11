const mensajesEstado = {
  400: 'Revisa los campos señalados antes de continuar.',
  401: 'Tu sesión ha finalizado. Inicia sesión nuevamente para continuar.',
  403: 'No tienes permiso para realizar esta acción.',
  404: 'No encontramos la información solicitada.',
  409: 'La información cambió. Actualiza la sección e inténtalo nuevamente.',
  413: 'El archivo supera el tamaño permitido.',
  429: 'Hay demasiados intentos seguidos. Espera un momento antes de continuar.',
}

const errorServidor = 'No pudimos completar la operación en este momento. Inténtalo nuevamente.'
const errorConexion = 'No pudimos conectar con SKILLY. Comprueba tu conexión e inténtalo nuevamente.'
export const resultadoIncierto = 'No pudimos confirmar el resultado. Consulta el estado de la operación antes de volver a enviarla.'

const tecnico = /\b(?:traceback|internal server error|http\s*[45]\d\d|error\s+[45]\d\d|integrityerror|operationalerror|syntaxerror|python exception|json\.parse|unexpected token)\b|[a-z]:\\|\/(?:api|home|var|users|media)\/|<\/?(?:html|body|pre|script)\b|^\s*[{[]/i
const credencialesAusentes = /credenciales de autenticaci[oó]n no se proveyeron|authentication credentials were not provided/i
const falloConexion = /failed to fetch|network\s?error|load failed|connection (?:lost|refused)|error de red/i

/**
 * Descarta mensajes extensos o con detalles técnicos antes de mostrarlos al usuario.
 * @param {unknown} valor Valor de un campo de respuesta.
 * @returns {string} Mensaje recortado o cadena vacía.
 */
function textoSeguro(valor) {
  return typeof valor === 'string' && valor.trim().length <= 600 && !tecnico.test(valor)
    ? valor.trim()
    : ''
}

/**
 * Agrupa solo los errores de los campos conocidos del formulario.
 * @param {Object} datos Respuesta de validación.
 * @param {string[]} nombres Nombres asociados a controles visibles.
 * @returns {Object} Mensajes legibles indexados por campo.
 */
export function erroresDeCampos(datos, nombres) {
  return Object.fromEntries(nombres.flatMap((nombre) => {
    const valor = datos?.[nombre]
    const detalle = (Array.isArray(valor) ? valor : [valor]).map(textoSeguro).filter(Boolean).join(' ')
    return detalle ? [[nombre, detalle]] : []
  }))
}

/**
 * Elige el aviso de interfaz según la sesión, el código HTTP y los errores legibles de DRF.
 * @param {Object} datos Contenido de la respuesta, si está disponible.
 * @param {number} estado Estado HTTP.
 * @param {Object} [opciones] La opción incierto advierte de escrituras sin resultado confirmado.
 * @returns {string} Mensaje que puede presentarse al usuario.
 */
export function mensajeApi(datos, estado, { incierto = false } = {}) {
  if (estado >= 500) return incierto ? resultadoIncierto : errorServidor
  if (estado === 401) return mensajesEstado[401]
  const mensaje = textoSeguro(datos?.mensaje) || textoSeguro(datos?.detail)
  if (credencialesAusentes.test(mensaje)) return mensajesEstado[401]
  if (/\bCSRF\b/i.test(mensaje)) return 'No pudimos validar la sesión. Recarga la página e inténtalo nuevamente.'
  if (mensaje) return mensaje
  const general = erroresDeCampos(datos, ['non_field_errors']).non_field_errors
  if (general) return general
  if ((estado === 400 || estado === 422) && datos && typeof datos === 'object') {
    const validaciones = Object.keys(datos).filter((nombre) => Array.isArray(datos[nombre]))
    const detalles = [...new Set(Object.values(erroresDeCampos(datos, validaciones)))]
    if (detalles.length) return detalles.join(' ')
  }
  return mensajesEstado[estado] || errorServidor
}

/**
 * Traduce errores de red, cancelación o lectura sin revelar el diagnóstico interno.
 * @param {Error} error Excepción de la petición.
 * @param {string} [alternativa] Mensaje usado si no hay detalle publicable.
 * @param {Object} [opciones] La opción incierto distingue una escritura cuya respuesta se perdió.
 * @returns {string} Aviso para mostrar junto a la operación.
 */
export function mensajeExcepcion(error, alternativa = errorServidor, { incierto = false } = {}) {
  const mensaje = typeof error?.message === 'string' ? error.message : ''
  if (error?.name === 'AbortError') return alternativa
  if (falloConexion.test(mensaje)) return incierto ? resultadoIncierto : errorConexion
  if (/\bCSRF\b/i.test(mensaje)) return 'No pudimos validar la sesión. Recarga la página e inténtalo nuevamente.'
  if (/^(?:la api|django)\b|formato inesperado|respuesta inesperada/i.test(mensaje)) {
    return 'No pudimos leer la respuesta de SKILLY. Vuelve a consultar.'
  }
  return textoSeguro(mensaje) || alternativa
}
