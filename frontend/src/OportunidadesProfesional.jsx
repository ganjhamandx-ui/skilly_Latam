import { mensajeApi, mensajeExcepcion } from './mensajesApi.mjs'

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

function Decision({ item, actualizar }) {
  const [rechazar, setRechazar] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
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

export default function OportunidadesProfesional() {
  const [oportunidades, setOportunidades] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [numero, setNumero] = useState(null)
  const tituloDetalle = useRef(null)
  const lista = useRef(null)
  const seleccionado = oportunidades.find(item => item.id_solicitud === numero)

  useEffect(() => { if (numero !== null) tituloDetalle.current?.focus() }, [numero])

  function volver() {
    setNumero(null)
    requestAnimationFrame(() => lista.current?.querySelector(`[aria-label="Ver detalle de la solicitud #${numero}"]`)?.focus())
  }

  useEffect(() => {
    // Cancela la lectura privada de oportunidades al salir del componente.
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
  }, [revision])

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
          setOportunidades(lista => lista.map(item => item.id_solicitud === numero
            ? { ...item, estado: estadoAsociacion, estado_solicitud: estadoSolicitud } : item))
          setRevision(n => n + 1)
        }} />}
    </section>
  }

  return <section className="pp-panel" ref={lista}>
    <div className="pp-servicios-cabecera">
      <button type="button" className="pp-boton" disabled={cargando} onClick={() => setRevision(n => n + 1)}>
        {cargando ? 'Consultando…' : '↻ Actualizar oportunidades'}
      </button>
    </div>
    {error && <p role="alert" className="pp-error">{error}</p>}
    {!cargando && !error && oportunidades.length === 0 && <p>No tienes oportunidades empresariales registradas.</p>}
    <div className="sk-solicitudes-grid" aria-busy={cargando}>
      {oportunidades.map(item => <TarjetaSolicitud key={item.id_solicitud} numero={item.id_solicitud}
        servicio={item.servicio?.nombre} organizacion={item.empresa?.nombre_organizacion}
        estado={item.estado_solicitud} coordinacion={item.estado_coordinacion?.estado}
        onDetalle={() => setNumero(item.id_solicitud)} />)}
    </div>
  </section>
}
