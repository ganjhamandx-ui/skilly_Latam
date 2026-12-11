import { useState } from 'react'
import { accionContrato } from './accionContrato.mjs'
import { mensajeExcepcion } from './mensajesApi.mjs'
import { datosRealizacion } from './realizacionReunion.mjs'

/**
 * Muestra el comprobante de la primera reunión o habilita la declaración del responsable.
 * La decisión depende de la elegibilidad devuelta por Django y queda vinculada a la reserva
 * consultada.
 * @param {Object} props Propiedades de RealizacionReunion.
 * @param {Object} props.coordinacion Prestación, citas y estado de acreditación.
 * @param {boolean} props.esResponsable La sesión coincide con la asignación vigente.
 * @param {boolean} props.ocupado Hay una operación de agenda en curso.
 * @param {Function} props.marcarOcupado Bloquea acciones simultáneas del expediente.
 * @param {Function} props.recargar Recupera la coordinación persistida tras la operación.
 * @returns {?React.ReactElement} Recibo, impedimento, formulario o ausencia de control.
 */
export default function RealizacionReunion({
  coordinacion, esResponsable, ocupado, marcarOcupado, recargar,
}) {
  const [fuente, setFuente] = useState('')
  const [folio, setFolio] = useState('')
  const [confirmo, setConfirmo] = useState(false)
  const [error, setError] = useState('')
  const [consultar, setConsultar] = useState(false)
  const control = coordinacion.realizacion
  if (!control) return null
  if (control.id_evento) {
    const fecha = new Date(control.fecha_registro).toLocaleString('es-CL', { timeZone: 'America/Santiago' })
    return <div role="status" className="adm-realizacion">
      <strong>Primera reunión realizada</strong>
      <p>Responsable #{control.id_responsable} · Evento #{control.id_evento}</p>
      <p>Registro en Santiago · {fecha}</p>
    </div>
  }
  if (!esResponsable) return null
  const reunion = coordinacion.reuniones.find(r => r.id_reunion === control.id_reunion)
  const datos = datosRealizacion(control, reunion, fuente, folio, confirmo)

  /**
   * Distingue una nueva declaración de la consulta del resultado de una escritura incierta.
   * @param {boolean} enviar Solicita confirmar antes de leer el expediente.
   * @returns {Promise<void>} Recarga de la coordinación o aviso para volver a verificar.
   */
  async function actualizar(enviar) {
    if (ocupado || (enviar && (!datos || consultar))) return
    marcarOcupado(true)
    setError('')
    try {
      if (enviar) {
        setConsultar(true)
        const id = coordinacion.prestacion.id_prestacion
        // Ante una respuesta interrumpida se exige consultar el registro antes de ofrecer otro envío.
        const resultado = await accionContrato(`/api/coordinacion/administracion/prestaciones/${id}/agenda/`, datos)
        if (resultado.estado !== 'REALIZADA' || resultado.id_reunion !== control.id_reunion || !resultado.id_evento) {
          throw new Error('Actualiza la reunión para verificar el registro.')
        }
      }
      await recargar()
      setConsultar(false)
    } catch (fallo) {
      setError(mensajeExcepcion(fallo))
    } finally {
      marcarOcupado(false)
    }
  }

  return <div className="adm-realizacion">
    <strong>Confirmación de la primera reunión</strong>
    {error && <p role="alert">{error}</p>}
    {control.impedimento || consultar ? <>
      <p>{control.impedimento || (ocupado ? 'Consultando el registro…' : 'Verifica el estado antes de continuar.')}</p>
      <button className="adm-accion" type="button" disabled={ocupado} onClick={() => actualizar(false)}>Actualizar reunión</button>
    </> : <form onSubmit={e => { e.preventDefault(); actualizar(true) }}>
      <label>Tipo de respaldo
        <select required value={fuente} onChange={e => setFuente(e.target.value)}>
          <option value="">Selecciona el respaldo revisado</option>
          <option value="ACTA">Acta</option>
          <option value="ASISTENCIA">Registro de asistencia</option>
          <option value="PARTES">Constancia de ambas partes</option>
        </select>
      </label>
      <label>Folio del respaldo
        <input required maxLength={48} minLength={4} value={folio} onChange={e => setFolio(e.target.value)}
          placeholder="Ej. ACTA-1234" aria-describedby="adm-ayuda-folio" />
      </label>
      <small id="adm-ayuda-folio">Usa de 4 a 48 letras, números o guiones. Empieza con una letra o número y omite datos personales.</small>
      <label className="adm-declaracion">
        <input type="checkbox" checked={confirmo} required onChange={e => setConfirmo(e.target.checked)} />
        Confirmo que la primera reunión se realizó y revisé el respaldo.
      </label>
      <button className="adm-accion" type="submit" disabled={ocupado || !datos}>Confirmar realización</button>
    </form>}
  </div>
}
