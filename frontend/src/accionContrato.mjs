import { mensajeApi } from './mensajesApi.mjs'

/**
 * Obtiene CSRF y envía una operación contractual con la sesión del mismo origen.
 * @param {string} url Ruta local de la operación.
 * @param {Object} datos Cuerpo JSON o FormData cuando se adjunta evidencia.
 * @param {string} [method] Método HTTP de escritura.
 * @returns {Promise<Object>} Respuesta JSON después de comprobar el estado HTTP.
 * @throws {Error} Si falta CSRF, falla la petición o el servidor rechaza el cambio.
 */
export async function accionContrato(url, datos, method = 'POST') {
  const csrf = await fetch('/api/acceso/csrf/', { cache: 'no-store', credentials: 'same-origin' })
  const token = (await csrf.json()).csrfToken
  if (!csrf.ok || !token) throw new Error('No se pudo validar la sesión.')
  const formulario = datos instanceof FormData
  const respuesta = await fetch(url, {
    method, credentials: 'same-origin',
    headers: { 'X-CSRFToken': token, ...(formulario ? {} : { 'Content-Type': 'application/json' }) },
    body: formulario ? datos : JSON.stringify(datos),
  })
  const resultado = await respuesta.json()
  if (!respuesta.ok) throw new Error(mensajeApi(resultado, respuesta.status))
  return resultado
}
