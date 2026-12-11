import { useEffect, useState } from 'react'
import { mensajeApi, mensajeExcepcion } from './mensajesApi.mjs'

/**
 * Mantiene la bandeja del titular y cancela la consulta anterior al cambiar la revisión o la
 * habilitación.
 * @param {boolean} habilitada Autoriza consultar la bandeja desde el portal actual.
 * @returns {Object} Oportunidades, carga, error, recargar y actualizarDecision.
 */
export default function useOportunidadesProfesional(habilitada) {
  const [oportunidades, setOportunidades] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    if (!habilitada) return
    const controlador = new AbortController()

    /**
     * Consulta oportunidades y valida la lista antes de aplicarla si la petición sigue vigente.
     * @returns {Promise<void>} Conserva los resultados o muestra el error, ignorando abortos.
     */
    async function consultar() {
      setCargando(true)
      setError('')

      try {
        const respuesta = await fetch(
          '/api/coordinacion/mis-oportunidades/',
          {
            method: 'GET',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: {
              Accept: 'application/json',
            },
            signal: controlador.signal,
          },
        )

        const datos = await respuesta
          .json()
          .catch(() => ({}))

        if (!respuesta.ok) {
          throw new Error(mensajeApi(datos, respuesta.status))
        }

        if (!Array.isArray(datos.oportunidades)) {
          throw new Error(
            'La API no devolvió una lista válida de oportunidades.',
          )
        }

        if (!controlador.signal.aborted) {
          setOportunidades(datos.oportunidades)
        }
      } catch (fallo) {
        if (!controlador.signal.aborted) {
          setError(
            mensajeExcepcion(fallo, 'Error al consultar oportunidades.'),
          )
        }
      } finally {
        if (!controlador.signal.aborted) {
          setCargando(false)
        }
      }
    }

    void consultar()

    return () => controlador.abort()
  }, [revision, habilitada])

  /**
   * Solicita otra lectura de la bandeja incrementando la revisión del efecto.
   */
  function recargar() { setRevision(n => n + 1) }

  /**
   * Refleja la decisión confirmada en la oportunidad afectada y vuelve a consultar el servidor.
   * @param {number} numero Identificador de solicitud.
   * @param {string} estadoSolicitud Estado empresarial recibido.
   * @param {string} estadoAsociacion Estado del vínculo directo con el profesional.
   */
  function actualizarDecision(numero, estadoSolicitud, estadoAsociacion) {
    setOportunidades(lista => lista.map(item => item.id_solicitud === numero
      ? { ...item, estado: estadoAsociacion, estado_solicitud: estadoSolicitud } : item))
    recargar()
  }

  return { oportunidades, cargando, error, recargar, actualizarDecision }
}
