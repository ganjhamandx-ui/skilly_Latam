import ListaProgresiva from './ListaProgresiva.jsx'

import { accionContrato } from './accionContrato.mjs'
import { useEffect, useRef, useState } from 'react'
import TarjetaSolicitud from './TarjetaSolicitud.jsx'
import { nombreEstado } from './estadosSolicitud.mjs'
import CondicionesPrestacionE3 from './CondicionesPrestacionE3.jsx'

/**
 * Presenta una fecha con formato chileno en la zona del navegador.
 * @param {string|null} valor Fecha del registro.
 * @returns {string} Fecha legible, texto original si es inválido o «No informada» si falta.
 */
function fecha(valor) {
  if (!valor) return 'No informada'

  const soloFecha = /^\d{4}-\d{2}-\d{2}$/.test(valor)
  const fechaConvertida = new Date(soloFecha ? valor + 'T12:00:00' : valor)

  if (Number.isNaN(fechaConvertida.getTime())) {
    return String(valor)
  }

  return fechaConvertida.toLocaleDateString('es-CL')
}

/**
 * Permite al titular aceptar la solicitud directa o fundamentar su rechazo, evitando envíos
 * simultáneos.
 * @param {Object} props Propiedades de Decision.
 * @param {Object} props.item Oportunidad que se está revisando.
 * @param {Function} props.actualizar Comunica a la bandeja los estados confirmados por la API.
 * @returns {import('react').ReactElement} Acciones de decisión y formulario de rechazo.
 */
function Decision({ item, actualizar }) {
  const [rechazar, setRechazar] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  /**
   * Envía la decisión del titular y actualiza la oportunidad cuando Django confirma el estado.
   * @param {Object} datos Acción y, para el rechazo, motivo y observación.
   * @returns {Promise<void>} Resultado reflejado en la bandeja o aviso de error.
   */
  async function enviar(datos) {
    if (ocupado) return
    setOcupado(true)
    setError('')
    try {
      const respuesta = await accionContrato(`/api/coordinacion/mis-oportunidades/${item.id_solicitud}/decision/`, datos)
      actualizar(respuesta.estado, datos.accion === 'ACEPTAR' ? 'ACEPTADO' : 'RECHAZADO')
    } catch (e) { setError(e.message) } finally { setOcupado(false) }
  }
  return <div>{error && <p role="alert">{error}</p>}
    {rechazar ? <form onSubmit={e => {
      e.preventDefault()
      void enviar({ accion: 'RECHAZAR', ...Object.fromEntries(new FormData(e.currentTarget)) })
    }}>
      <label>Motivo del rechazo<input name="motivo" required maxLength={120} /></label>
      <label>Observación para administración<textarea name="observacion" required maxLength={2000} /></label>
      <button disabled={ocupado}>Confirmar rechazo</button>
      <button type="button" disabled={ocupado} onClick={() => setRechazar(false)}>Cancelar</button>
    </form> : <>
      <button type="button" className="pp-boton" disabled={ocupado} onClick={() => {
        if (window.confirm('¿Aceptar la solicitud y continuar a la preparación contractual?')) void enviar({ accion: 'ACEPTAR' })
      }}>Aceptar solicitud</button>
      <button type="button" className="pp-boton" disabled={ocupado} onClick={() => setRechazar(true)}>Rechazar solicitud</button>
    </>}
  </div>
}

/**
 * Alterna la bandeja del titular y la lectura individual sin apilar ventanas.
 * @param {Object} props Propiedades de OportunidadesProfesional.
 * @param {Object} props.bandeja Estado, recarga y actualización del hook de oportunidades.
 * @returns {import('react').ReactElement} Listado progresivo, detalle o estado de la consulta.
 */
export default function OportunidadesProfesional({ bandeja }) {
  const { oportunidades, cargando, error, recargar, actualizarDecision } = bandeja
  const [numero, setNumero] = useState(null)
  const [limite, setLimite] = useState(12)
  const tituloDetalle = useRef(null)
  const lista = useRef(null)
  const seleccionado = oportunidades.find(item => item.id_solicitud === numero)

  useEffect(() => { if (numero !== null) tituloDetalle.current?.focus() }, [numero])

  /**
   * Restablece la lista y devuelve el foco al botón de la solicitud consultada.
   */
  function volver() {
    setNumero(null)
    requestAnimationFrame(() => lista.current?.querySelector(`[aria-label="Ver detalle de la solicitud #${numero}"]`)?.focus())
  }


  if (seleccionado) {
    const { necesidad, servicio, estado_coordinacion: coordinacion } = seleccionado
    const horario = necesidad?.horario
    return <section className="pp-panel">
      <button type="button" className="pp-volver-centro" onClick={volver}>← Volver a Mis oportunidades</button>
      <h3 ref={tituloDetalle} tabIndex={-1}>{servicio?.nombre || 'Detalle de la solicitud'}</h3>
      <p>Solicitud #{numero} · {seleccionado.empresa?.nombre_organizacion}</p>
      <p><strong>Estado de solicitud</strong> · {nombreEstado(seleccionado.estado_solicitud)}</p>
      <p><strong>Asociación</strong> · {nombreEstado(seleccionado.tipo_asociacion)} · {nombreEstado(seleccionado.estado)}</p>
      {coordinacion?.estado && <p><strong>Coordinación</strong> · {nombreEstado(coordinacion.estado)} · {fecha(coordinacion.fecha)}</p>}
      <dl className="pp-datos-oportunidad">
        {[
          ['Objetivo', necesidad?.objetivo], ['Necesidad empresarial', necesidad?.descripcion_necesidad],
          ['Modalidad', necesidad?.modalidad || servicio?.modalidad], ['Alcance del servicio', necesidad?.alcance],
          ['Fecha de solicitud', fecha(necesidad?.fecha_solicitud)], ['Fecha de asociación', fecha(seleccionado.fecha_asociacion)],
          ['Fecha preferida', fecha(necesidad?.fecha_preferida)], ['Precio publicado al solicitar', necesidad?.referencia_precio],
          ['Horario seleccionado', horario && [fecha(horario.id_disponibilidad__fecha), horario.id_disponibilidad__hora_inicio, '–', horario.id_disponibilidad__hora_fin].join(' ')],
        ].map(([etiqueta, valor]) => <div key={etiqueta}><dt>{etiqueta}</dt><dd>{valor || 'Sin registrar'}</dd></div>)}
      </dl>
      {necesidad?.condiciones && <CondicionesPrestacionE3 texto={necesidad.condiciones} />}
      {error && <p role="alert" className="pp-error">{error}</p>}
      {seleccionado.tipo_asociacion === 'DIRECTA' && seleccionado.estado === 'PENDIENTE' &&
        <Decision key={numero} item={seleccionado} actualizar={(estadoSolicitud, estadoAsociacion) => {
          actualizarDecision(numero, estadoSolicitud, estadoAsociacion)
        }} />}
    </section>
  }

  return <section className="pp-panel" ref={lista}>
    <div className="pp-servicios-cabecera">
      <button type="button" className="pp-boton" disabled={cargando} onClick={recargar}>
        {cargando ? 'Consultando…' : '↻ Actualizar oportunidades'}
      </button>
    </div>
    {error && <p role="alert" className="pp-error">{error}</p>}
    {!cargando && !error && oportunidades.length === 0 && <p>No tienes oportunidades empresariales registradas.</p>}
    <ListaProgresiva items={oportunidades} nombre="oportunidades" className="sk-solicitudes-grid" paso={12} aria-busy={cargando} limite={limite} onAmpliar={setLimite}>
      {item => <TarjetaSolicitud key={item.id_solicitud} numero={item.id_solicitud}
        servicio={item.servicio?.nombre} organizacion={item.empresa?.nombre_organizacion}
        estado={item.estado_solicitud} coordinacion={item.estado_coordinacion?.estado}
      onDetalle={() => setNumero(item.id_solicitud)} />}
    </ListaProgresiva>
  </section>
}
