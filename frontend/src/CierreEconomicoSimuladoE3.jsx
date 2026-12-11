import { formatoMonetario } from './precios.mjs'
import { mensajeApi, mensajeExcepcion, resultadoIncierto } from './mensajesApi.mjs'
import { useEffect, useState } from 'react'

/**
 * Formatea un importe para mostrar pesos chilenos sin decimales.
 * @param {string|number|null|undefined} n Importe decimal recibido de la API.
 * @returns {string} Texto monetario; los valores falsos se presentan como cero.
 */
const API = '/api/seguimiento/administracion/cancelaciones/'

/**
 * Previsualiza y confirma la distribución económica simulada de un expediente.
 * Nunca representa una transferencia o devolución bancaria real.
 *
 * @param {Object} props Propiedades de la sección administrativa.
 * @param {number|string} props.idExpediente Identificador usado en consultas y cierre.
 * @param {boolean} props.habilitado Permite consultar y mostrar el cierre.
 * @param {function(): void} [props.onCompletado] Notificación tras guardar el resultado;
 * su retorno no se espera.
 * @returns {import('react').ReactElement|null} Desglose y confirmación, o null si está deshabilitado.
 */
export default function CierreEconomicoSimuladoE3({ idExpediente, habilitado, onCompletado }) {
  const [cierre, setCierre] = useState(null)
  const [cargando, setCargando] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const [confirmado, setConfirmado] = useState(false)

  useEffect(() => {
    if (!idExpediente || !habilitado) return undefined
    // Cancela la consulta al desmontar o cambiar de expediente para evitar estado obsoleto.
    const control = new AbortController()
    /**
     * Lee el estado del cierre académico del expediente sin ejecutar su liquidación y descarta
     * consultas canceladas.
     * @returns {Promise<void>} Finalización de la consulta y actualización del estado visible.
     */
    async function consultar() {
      if (control.signal.aborted) return
      setCargando(true)
      setError('')
      await fetch(`${API}${idExpediente}/cierre-simulado/`, {
      credentials: 'same-origin', cache: 'no-store', signal: control.signal,
    })
      .then(async (r) => {
        const datos = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(mensajeApi(datos, r.status))
        return datos
      })
      .then((datos) => { if (!control.signal.aborted) setCierre(datos.cierre) })
      .catch((e) => { if (!control.signal.aborted) setError(mensajeExcepcion(e, 'No fue posible consultar el cierre.')) })
        .finally(() => { if (!control.signal.aborted) setCargando(false) })
    }
    queueMicrotask(() => { void consultar() })
    return () => control.abort()
  }, [idExpediente, habilitado])

  if (!habilitado) return null
  // El estado persistido impide mostrar de nuevo el botón después de registrar el cierre.
  const terminado = cierre?.estado === 'DISTRIBUIDO_SIMULADO'

  /**
   * Confirma la simulación con CSRF y actualiza el desglose devuelto por Django.
   * Omite envíos en curso, cierres terminados y confirmaciones no aceptadas.
   * Los fallos se muestran en el estado de error y siempre se libera el indicador de envío.
   * @returns {Promise<void>} Finalización del intento; los errores capturados no se propagan.
   */
  async function finalizar() {
    if (enviando || terminado || !confirmado) return
    if (!window.confirm('¿Confirmar el cierre económico y la distribución para las tres partes?')) return
    setEnviando(true)
    setError('')
    let enviado = false
    try {
      const csrfRespuesta = await fetch('/api/acceso/csrf/', { credentials: 'same-origin', cache: 'no-store' })
      const csrfDatos = await csrfRespuesta.json().catch(() => ({}))
      if (!csrfRespuesta.ok || !csrfDatos.csrfToken) throw new Error('No se pudo validar la sesión.')
      enviado = true
      const respuesta = await fetch(`${API}${idExpediente}/cierre-simulado/`, {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrfDatos.csrfToken },
        // Ambas confirmaciones son obligatorias: la operación no solicita transferencias reales.
        body: JSON.stringify({ confirmar_simulacion: true, confirmar_sin_dinero_real: true }),
      })
      const datos = await respuesta.json().catch(() => ({}))
      if (!respuesta.ok) {
        enviado = respuesta.status >= 500
        throw new Error(mensajeApi(datos, respuesta.status, { incierto: enviado }))
      }
      if (datos.cierre?.estado !== 'DISTRIBUIDO_SIMULADO') throw new Error(resultadoIncierto)
      setCierre(datos.cierre)
    } catch (e) {
      if (!enviado) {
        setError(mensajeExcepcion(e, 'No se pudo completar la simulación.'))
        return
      }
      const comprobacion = await fetch(`${API}${idExpediente}/cierre-simulado/`, {
        credentials: 'same-origin', cache: 'no-store',
      }).then((r) => r.ok ? r.json() : null).catch(() => null)
      if (comprobacion?.cierre?.estado !== 'DISTRIBUIDO_SIMULADO') {
        setError(resultadoIncierto)
        return
      }
      setCierre(comprobacion.cierre)
    } finally { setEnviando(false) }
    onCompletado?.()
  }

  return (
    <div>
      <h4>Distribución final del dinero</h4>
      <p>Revisa los montos de cada parte antes de confirmar el cierre.</p>
      {cargando && <p>Consultando distribución…</p>}
      {error && <p role="alert" className="adm-error">{error}</p>}
      {cierre && <>
        <div className="adm-nota" style={{ padding: 14 }}>
          <p><strong>Devolución a la organización:</strong> {formatoMonetario(cierre.organizacion, cierre.moneda)}</p>
          <p><strong>Neto para el profesional:</strong> {formatoMonetario(cierre.profesional_neto, cierre.moneda)}</p>
          <p><strong>Comisión SKILLY por el trabajo:</strong> {formatoMonetario(cierre.skilly_comision_trabajo, cierre.moneda)}</p>
          <p><strong>Cargo SKILLY por cancelación:</strong> {formatoMonetario(cierre.skilly_cargo_cancelacion, cierre.moneda)}</p>
          <p><strong>Total de SKILLY:</strong> {formatoMonetario(cierre.skilly_total, cierre.moneda)}</p>
          <p><strong>Total conciliado:</strong> {formatoMonetario(cierre.total, cierre.moneda)}</p>
        </div>
        {terminado ? <p role="status"><strong>Distribución registrada correctamente.</strong> El caso quedó cerrado en el prototipo.</p> : <>
          <label style={{ display: 'flex', alignItems: 'start', gap: 8, marginBottom: 10 }}>
            <input type="checkbox" checked={confirmado} disabled={enviando} onChange={(e) => setConfirmado(e.target.checked)} />
            Confirmo la distribución económica indicada para la organización, el profesional y SKILLY.
          </label>
          <button className="adm-accion" type="button" disabled={!confirmado || enviando}
            onClick={finalizar}>{enviando ? 'Registrando distribución…' : 'Finalizar distribución'}</button>
        </>}
      </>}
    </div>
  )
}
