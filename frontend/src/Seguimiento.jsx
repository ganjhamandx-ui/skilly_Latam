import ListaProgresiva from './ListaProgresiva.jsx'
import { nombreEstado } from './estadosSolicitud.mjs'
import { accionContrato } from './accionContrato.mjs'
import { mensajeApi as mensajeDeApi, mensajeExcepcion } from './mensajesApi.mjs'
import { enfocarContenido } from './navegarContenido.mjs'
import MarcaSkilly from './MarcaSkilly.jsx'

import { useEffect, useRef, useState } from 'react'
import './Seguimiento.css'
import PagoEmpresaSeguimiento from './PagoEmpresaSeguimiento.jsx'
import { ReagendamientosOrganizacion } from './ReagendamientosSkilly.jsx'
import AdjuntosEntregaEmpresaE3 from './AdjuntosEntregaEmpresaE3.jsx'
import CondicionesPrestacionE3 from './CondicionesPrestacionE3.jsx'

/**
 * Convierte un dato a texto y sustituye valores nulos o cadenas vacías.
 * @param {*} valor Dato que se mostrará.
 * @param {string} [defecto='No informado'] Texto para datos ausentes.
 * @returns {string} Representación del dato o texto alternativo.
 */
function texto(valor, defecto = 'No informado') {
  if (valor === null || valor === undefined || valor === '') {
    return defecto
  }
  return String(valor)
}

/**
 * Invierte las partes de los primeros diez caracteres de una fecha civil.
 * No interpreta marcas temporales ni convierte zonas horarias.
 * @param {string|null} valor Fecha recibida.
 * @returns {string} Día-mes-año, prefijo original o «No informada».
 */
function formatoFecha(valor) {
  if (!valor) return 'No informada'
  const fecha = String(valor).slice(0, 10)
  const partes = fecha.split('-')
  if (partes.length !== 3) return fecha
  return `${partes[2]}-${partes[1]}-${partes[0]}`
}

/**
 * Ordena los avances y las entregas con los hitos de solicitud y cierre que tengan fecha.
 * @param {?Object} solicitud Solicitud de origen.
 * @param {?Object} prestacion Prestación consultada.
 * @param {Object[]} avances Avances registrados por el titular.
 * @param {Object[]} entregas Versiones entregadas.
 * @returns {Object[]} Secuencia cronológica de actividad para el seguimiento privado.
 */
function actividadRegistrada(solicitud, prestacion, avances, entregas) {
  const eventos = [
    ...avances.map(a => ({
      id: `avance-${a.id_avance}`, fecha: a.fecha_registro, titulo: nombreEstado(a.estado), detalle: a.detalle,
    })),
    ...entregas.map(e => ({
      id: `entrega-${e.id_entrega}`, fecha: e.fecha_entrega, titulo: `Entrega #${e.id_entrega} registrada`,
    })),
  ]
  if (solicitud?.fecha_solicitud) eventos.unshift({ id: 'solicitud', fecha: solicitud.fecha_solicitud, titulo: 'Solicitud recibida' })
  if (prestacion?.fecha_cierre) eventos.push({ id: 'cierre', fecha: prestacion.fecha_cierre, titulo: 'Cierre registrado' })
  /**
   * Sitúa después de los movimientos fechados los registros cuyo instante no se puede leer.
   * @param {string} fecha Fecha comunicada por el servidor.
   * @returns {number} Milisegundos desde la época Unix o infinito para ordenar al final.
   */
  const instante = fecha => Number.isFinite(Date.parse(fecha)) ? Date.parse(fecha) : Infinity
  return eventos.sort((a, b) => instante(a.fecha) - instante(b.fecha))
}

/**
 * Solicita el token asociado a las cookies de la sesión del navegador.
 * @returns {Promise<string>} Token para una escritura protegida.
 * @throws {Error} Si falla la consulta, se rechaza la respuesta o falta el token.
 */
async function tokenCsrf() {
  const respuesta = await fetch('/api/acceso/csrf/', {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  })

  const datos = await respuesta.json().catch(() => ({}))

  if (!respuesta.ok || !datos.csrfToken) {
    throw new Error('No se pudo obtener el token de seguridad CSRF.')
  }

  return datos.csrfToken
}

/**
 * Consulta una solicitud mediante su referencia privada y presenta su prestación.
 * Retira la referencia de la URL al capturarla y conserva por separado los errores
 * de prestación, revisión de entregas, reclamos y retroalimentación.
 * @returns {import('react').ReactElement} Consulta empresarial y operaciones habilitadas.
 */
function Seguimiento() {
  const [retorno] = useState(() => new URLSearchParams(window.location.search))
  const codigoInicial = retorno.get('referencia') || ''
  const [referencia, setReferencia] = useState(codigoInicial.length <= 500 ? codigoInicial : '')
  const formulario = useRef(null)
  const retornoProcesado = useRef(false)
  useEffect(() => {
    if (retornoProcesado.current || !retorno.has('referencia')) return
    retornoProcesado.current = true
    const limpia = new URL(window.location.href)
    limpia.searchParams.delete('referencia')
    limpia.searchParams.delete('webpay')
    window.history.replaceState(null, '', limpia.pathname + limpia.search + limpia.hash)
    if (retorno.has('webpay')) formulario.current?.requestSubmit()
  }, [retorno])

  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')
  const [resultado, setResultado] = useState(null)
  const [seguimientoPrestacion, setSeguimientoPrestacion] = useState(null)
  const [errorPrestacion, setErrorPrestacion] = useState('')
  const [sinPrestacion, setSinPrestacion] = useState(false)
  const [revisandoEntrega, setRevisandoEntrega] = useState(null)
  const [observandoEntrega, setObservandoEntrega] = useState(null)
  const [detalleObservacion, setDetalleObservacion] = useState('')
  const [errorRevision, setErrorRevision] = useState('')
  const [avisoRevision, setAvisoRevision] = useState('')

  const [referenciaConsultada, setReferenciaConsultada] = useState('')
  const [obligaciones, setObligaciones] = useState('')
  const [hitosCuestionados, setHitosCuestionados] = useState([])
  const [entregasDiscutidas, setEntregasDiscutidas] = useState([])
  const [motivoReclamo, setMotivoReclamo] = useState('')
  const [descripcionReclamo, setDescripcionReclamo] = useState('')
  const [evidenciaCancelacion, setEvidenciaCancelacion] = useState(null)
  const [enviandoReclamo, setEnviandoReclamo] = useState(false)
  const [errorReclamo, setErrorReclamo] = useState('')
  const [avisoReclamo, setAvisoReclamo] = useState('')
  const [reclamoEnviado, setReclamoEnviado] = useState(false)

  const [infoFeedback, setInfoFeedback] = useState(null)
  const [contenidoFeedback, setContenidoFeedback] = useState('')
  const [enviandoFeedback, setEnviandoFeedback] = useState(false)
  const [errorFeedback, setErrorFeedback] = useState('')
  const [avisoFeedback, setAvisoFeedback] = useState('')
  const [feedbackEnviado, setFeedbackEnviado] = useState(false)

  /**
   * Valida la referencia y consulta solicitud, prestación y habilitación de feedback.
   * Un fallo de una consulta secundaria conserva los datos de las etapas anteriores.
   * @param {import('react').FormEvent<HTMLFormElement>} evento Envío de la referencia.
   * @returns {Promise<void>} Finalización de las consultas con errores por sección.
   */
  async function consultar(evento) {
    evento.preventDefault()
    if (cargando) return

    const codigo = referencia.trim()

    setSeguimientoPrestacion(null)
    setErrorPrestacion('')
    setSinPrestacion(false)
    setObservandoEntrega(null)
    setDetalleObservacion('')
    setErrorRevision('')
    setAvisoRevision('')

    setReferenciaConsultada('')
    setMotivoReclamo('')
    setObligaciones('')
    setHitosCuestionados([])
    setEntregasDiscutidas([])
    setDescripcionReclamo('')
    setErrorReclamo('')
    setAvisoReclamo('')
    setReclamoEnviado(false)

    setInfoFeedback(null)
    setContenidoFeedback('')
    setErrorFeedback('')
    setAvisoFeedback('')
    setFeedbackEnviado(false)

    setResultado(null)
    setError('')

    if (!codigo || codigo.length > 500) {
      setError('Ingresa una referencia de seguimiento válida.')
      return
    }

    setCargando(true)

    try {
      const respuesta = await fetch(
        `/api/solicitudes/seguimiento/${encodeURIComponent(codigo)}/`,
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        },
      )

      const datos = await respuesta.json().catch(() => ({}))

      if (!respuesta.ok) {
        if (respuesta.status === 404) {
          throw new Error('La referencia no existe o no es válida.')
        }

        throw new Error(mensajeDeApi(datos, respuesta.status))
      }

      if (!datos.solicitud || typeof datos.solicitud !== 'object') {
        throw new Error('La API devolvió una respuesta inesperada.')
      }

      setResultado(datos)
      setReferenciaConsultada(codigo)
      window.requestAnimationFrame(() => enfocarContenido(
        document.getElementById('sg-solicitud'), { soloFueraDeVista: true },
      ))

      try {
        const respuestaPrestacion = await fetch(
          `/api/seguimiento/empresa/${encodeURIComponent(codigo)}/prestacion/`,
          {
            method: 'GET',
            headers: { Accept: 'application/json' },
            cache: 'no-store',
          },
        )

        if (respuestaPrestacion.status === 404) {
          setSinPrestacion(true)
        } else {
          const datosPrestacion = await respuestaPrestacion
            .json()
            .catch(() => ({}))

          if (!respuestaPrestacion.ok) {
            throw new Error(
              typeof datosPrestacion.mensaje === 'string'
                ? datosPrestacion.mensaje
                : 'No fue posible consultar la prestación.',
            )
          }

          if (
            !datosPrestacion.prestacion ||
            !Array.isArray(datosPrestacion.avances) ||
            !Array.isArray(datosPrestacion.entregas)
          ) {
            throw new Error(
              'La API devolvió datos de seguimiento incompletos.',
            )
          }

          setSeguimientoPrestacion(datosPrestacion)

          // Consultar la habilitación de retroalimentación.
          // Un fallo aquí no debe ocultar avances ni entregas.
          try {
            const respuestaFeedback = await fetch(
              `/api/retroalimentacion/empresa/${encodeURIComponent(codigo)}/`,
              {
                method: 'GET',
                cache: 'no-store',
                headers: { Accept: 'application/json' },
              },
            )

            const datosFeedback = await respuestaFeedback
              .json()
              .catch(() => ({}))

            if (!respuestaFeedback.ok) {
              throw new Error(
                mensajeDeApi(
                  datosFeedback,
                  respuestaFeedback.status,
                ),
              )
            }

            if (
              typeof datosFeedback.feedback_habilitado !== 'boolean'
            ) {
              throw new Error(
                'La API devolvió un estado de retroalimentación inesperado.',
              )
            }

            setInfoFeedback(datosFeedback)
          } catch (falloFeedback) {
            setErrorFeedback(
              falloFeedback.message ||
              'No se pudo consultar el feedback privado.',
            )
          }
        }
      } catch (errorSeguimiento) {
        setErrorPrestacion(
          mensajeExcepcion(errorSeguimiento, 'No fue posible consultar la prestación.'),
        )
      }
    } catch (err) {
      setError(
        mensajeExcepcion(err, 'No fue posible completar la consulta.'),
      )
    } finally {
      setCargando(false)
    }
  }

  /**
   * Confirma aceptación u observaciones de una entrega en estado ENTREGADA.
   * Usa la referencia escrita en el formulario y recarga el historial tras el registro.
   * Un fallo de recarga informa que la revisión ya fue registrada.
   * @param {Object} entrega Entrega con identificador y estado actual.
   * @param {'ACEPTAR'|'OBSERVAR'} accion Decisión de la organización.
   * @returns {Promise<void>} Finalización de la revisión y recarga.
   */
  async function revisarEntrega(entrega, accion) {
    if (
      revisandoEntrega !== null ||
      entrega.estado !== 'ENTREGADA'
    ) {
      return
    }

    const codigoReferencia = referencia.trim()

    if (!codigoReferencia) {
      setErrorRevision('No hay una referencia empresarial válida.')
      return
    }

    const detalle = detalleObservacion.trim()

    if (accion === 'OBSERVAR' && !detalle) {
      setErrorRevision(
        'Debes escribir las observaciones de la entrega.',
      )
      return
    }

    const mensajeConfirmacion = accion === 'ACEPTAR'
      ? `¿Confirmas que aceptas la entrega #${entrega.id_entrega}?`
      : `¿Confirmas que deseas enviar las observaciones de la entrega #${entrega.id_entrega}?`

    if (!window.confirm(mensajeConfirmacion)) return

    setRevisandoEntrega(entrega.id_entrega)
    setErrorRevision('')
    setAvisoRevision('')

    try {
      const respuestaCsrf = await fetch('/api/acceso/csrf/', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      })

      const datosCsrf = await respuestaCsrf
        .json()
        .catch(() => ({}))

      if (!respuestaCsrf.ok || !datosCsrf.csrfToken) {
        throw new Error(
          'No fue posible obtener la protección CSRF.',
        )
      }

      const respuesta = await fetch(
        `/api/seguimiento/empresa/${encodeURIComponent(codigoReferencia)}/entregas/${entrega.id_entrega}/`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRFToken': datosCsrf.csrfToken,
            Accept: 'application/json',
          },
          body: JSON.stringify({
            accion,
            ...(accion === 'OBSERVAR' ? { detalle } : {}),
          }),
        },
      )

      const datos = await respuesta.json().catch(() => ({}))

      if (!respuesta.ok) {
        throw new Error(mensajeDeApi(datos, respuesta.status))
      }

      setAvisoRevision(
        accion === 'ACEPTAR'
          ? 'Entrega aceptada correctamente.'
          : 'Observaciones registradas correctamente.',
      )

      setObservandoEntrega(null)
      setDetalleObservacion('')

      const respuestaActualizada = await fetch(
        `/api/seguimiento/empresa/${encodeURIComponent(codigoReferencia)}/prestacion/`,
        {
          method: 'GET',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        },
      )

      if (!respuestaActualizada.ok) {
        throw new Error(
          'La revisión fue registrada, pero no se pudo actualizar el listado.',
        )
      }

      const datosActualizados = await respuestaActualizada
        .json()
        .catch(() => ({}))

      if (
        !datosActualizados.prestacion ||
        !Array.isArray(datosActualizados.avances) ||
        !Array.isArray(datosActualizados.entregas)
      ) {
        throw new Error(
          'La revisión fue registrada, pero la respuesta de actualización es inválida.',
        )
      }

      setSeguimientoPrestacion(datosActualizados)
    } catch (errorAccion) {
      setErrorRevision(
        mensajeExcepcion(errorAccion, 'No fue posible completar la revisión.'),
      )
    } finally {
      setRevisandoEntrega(null)
    }
  }

  /**
   * Confirma y registra el reclamo para la referencia consultada.
   * El motivo de cancelación de la organización selecciona el endpoint de cancelaciones
   * y permite adjuntar evidencia; los demás motivos se envían como reclamo en JSON.
   * @param {import('react').FormEvent<HTMLFormElement>} evento Envío del formulario.
   * @returns {Promise<void>} Finalización del registro con errores en su sección.
   */
  async function registrarReclamo(evento) {
    evento.preventDefault()

    if (
      enviandoReclamo ||
      reclamoEnviado ||
      !referenciaConsultada ||
      !seguimientoPrestacion?.prestacion
    ) {
      return
    }

    const motivo = motivoReclamo.trim()
    const descripcion = descripcionReclamo.trim()

    if (!motivo || motivo.length > 120 || !descripcion) {
      setErrorReclamo(
        'Indica un motivo de hasta 120 caracteres y describe el reclamo.',
      )
      return
    }

    if (
      !window.confirm(
        '¿Confirmas que deseas presentar este reclamo a Skilly?',
      )
    ) {
      return
    }

    setEnviandoReclamo(true)
    setErrorReclamo('')
    setAvisoReclamo('')

    try {
      const csrf = await tokenCsrf()

      const incumplimiento = motivo === 'Incumplimiento de entregables o condiciones'
      const esCancelacion = incumplimiento || motivo === 'Cancelación solicitada por la organización'
      const formulario = new FormData()
      if (incumplimiento) {
        formulario.append('tipo', 'INCUMPLIMIENTO')
        formulario.append('obligaciones', obligaciones)
        hitosCuestionados.forEach(numero => formulario.append('hitos', numero))
        entregasDiscutidas.forEach(id => formulario.append('entregas', id))
      }
      formulario.append('motivo', motivo)
      formulario.append('descripcion', descripcion)
      if (esCancelacion && evidenciaCancelacion) formulario.append('evidencia', evidenciaCancelacion)
      const respuesta = await fetch(
        esCancelacion
          ? `/api/seguimiento/empresa/${encodeURIComponent(referenciaConsultada)}/cancelaciones/`
          : `/api/seguimiento/empresa/${encodeURIComponent(referenciaConsultada)}/reclamos/`,
        {
          method: 'POST', credentials: 'same-origin',
          headers: esCancelacion
            ? { 'X-CSRFToken': csrf, Accept: 'application/json' }
            : { 'Content-Type': 'application/json', 'X-CSRFToken': csrf, Accept: 'application/json' },
          body: esCancelacion ? formulario : JSON.stringify({ motivo, descripcion }),
        },
      )

      const datos = await respuesta.json().catch(() => ({}))

      if (!respuesta.ok) {
        throw new Error(
          mensajeDeApi(
            datos,
            respuesta.status,
            { incierto: true },
          ),
        )
      }

      setAvisoReclamo(
        datos.mensaje ||
        'Reclamo registrado para gestión de Skilly.',
      )

      setReclamoEnviado(true)
      setMotivoReclamo('')
      setDescripcionReclamo('')
      setEvidenciaCancelacion(null)
    } catch (fallo) {
      setErrorReclamo(
        mensajeExcepcion(fallo, 'No se pudo registrar el reclamo.', { incierto: true }),
      )
    } finally {
      setEnviandoReclamo(false)
    }
  }

  /**
   * Envía retroalimentación privada cuando la consulta informó que está habilitada.
   * Exige contenido y confirmación, y marca el envío local para impedir su repetición.
   * @param {import('react').FormEvent<HTMLFormElement>} evento Envío del formulario.
   * @returns {Promise<void>} Finalización del registro con errores en su sección.
   */
  async function registrarFeedback(evento) {
    evento.preventDefault()

    if (
      enviandoFeedback ||
      feedbackEnviado ||
      !referenciaConsultada ||
      !infoFeedback?.feedback_habilitado
    ) {
      return
    }

    const contenido = contenidoFeedback.trim()

    if (!contenido) {
      setErrorFeedback(
        'Escribe tu retroalimentación antes de enviarla.',
      )
      return
    }

    if (
      !window.confirm(
        '¿Confirmas enviar esta retroalimentación privada a Skilly?',
      )
    ) {
      return
    }

    setEnviandoFeedback(true)
    setErrorFeedback('')
    setAvisoFeedback('')

    try {
      const csrf = await tokenCsrf()

      const respuesta = await fetch(
        `/api/retroalimentacion/empresa/${encodeURIComponent(referenciaConsultada)}/`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRFToken': csrf,
            Accept: 'application/json',
          },
          body: JSON.stringify({ contenido }),
        },
      )

      const datos = await respuesta.json().catch(() => ({}))

      if (!respuesta.ok) {
        throw new Error(
          mensajeDeApi(
            datos,
            respuesta.status,
          ),
        )
      }

      setAvisoFeedback(
        datos.mensaje ||
        'Retroalimentación privada registrada correctamente.',
      )

      setFeedbackEnviado(true)
      setContenidoFeedback('')
    } catch (fallo) {
      setErrorFeedback(
        mensajeExcepcion(fallo, 'No se pudo enviar la retroalimentación.'),
      )
    } finally {
      setEnviandoFeedback(false)
    }
  }

  const solicitud = resultado?.solicitud
  const reserva = solicitud?.reserva
  const servicio = solicitud?.servicio
  const empresa = solicitud?.empresa

  const prestacion = seguimientoPrestacion?.prestacion
  const avances = seguimientoPrestacion?.avances ?? []
  const entregas = seguimientoPrestacion?.entregas ?? []
  const actividad = actividadRegistrada(solicitud, prestacion, avances, entregas)

  return (
    <div className="sg-pagina">
      <header className="sg-cabecera">
        <MarcaSkilly />

        <a href="/#marketplace" className="sg-volver">
          Volver al marketplace
        </a>
      </header>
      {retorno.has('webpay') && (
        <div className="sg-nota" role="status">
          Regreso de Webpay Plus. El apartado de pago muestra el estado registrado por SKILLY.
        </div>
      )}

      <main className="sg-contenido">
        <div className="sg-portada">
          <div className="sg-intro">
            <span className="sg-etiqueta sk-etiqueta">
              Seguimiento privado
            </span>

            <h1>Seguimiento de solicitudes</h1>

            <p>
              Consulta el estado de tu solicitud con la
              referencia entregada al registrarla.
              No necesitas crear una cuenta.
            </p>
          </div>

          <section className="sg-tarjeta sg-buscar sk-panel">
            <h2>Buscar una solicitud</h2>

            <form ref={formulario} onSubmit={consultar}>
              <label htmlFor="sg-referencia">
                Referencia de seguimiento
              </label>

              <div className="sg-fila">
                <input
                  id="sg-referencia"
                  name="referencia"
                  type="text"
                  value={referencia}
                  onChange={(evento) =>
                    setReferencia(evento.target.value)
                  }
                  maxLength={500}
                  placeholder="Pega tu referencia"
                  autoComplete="off"
                  required
                />

                <button className="sk-boton"
                  type="submit"
                  disabled={cargando}
                >
                  {cargando
                    ? 'Consultando...'
                    : 'Consultar estado'}
                </button>
              </div>
            </form>

            {error && (
              <div
                className="sg-error"
                role="alert"
              >
                {error}
              </div>
            )}
          </section>

        </div>

        {solicitud && (
          <nav className="sg-navegacion-resumen" aria-label="Secciones del seguimiento" onClick={evento => {
            const enlace = evento.target.closest('a[href^="#"]')
            if (!enlace || evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey) return
            const destino = document.getElementById(enlace.hash.slice(1))
            if (destino instanceof HTMLDetailsElement) destino.open = true
          }}>
            <a href="#sg-solicitud">Solicitud</a>
            {(prestacion || sinPrestacion || errorPrestacion) && <a href="#sg-servicio">Servicio</a>}
            {prestacion && referenciaConsultada && <a href="#sg-pago">Pago</a>}
            {prestacion && <a href="#sg-ayuda">Ayuda y opinión</a>}
          </nav>
        )}

        {solicitud && (
          <section
            id="sg-solicitud"
            tabIndex={-1}
            data-destino-navegacion
            className="sg-tarjeta sg-resultado"
            aria-live="polite"
          >
            <div className="sg-titulo-resultado">
              <div>
                <span className="sg-etiqueta">
                  SOLICITUD ENCONTRADA
                </span>

                <h2>Estado de tu solicitud</h2>
              </div>

              <span className="sg-estado" data-estado={solicitud.estado}>
                {nombreEstado(solicitud.estado)}
              </span>
            </div>

            {solicitud.comunicacion && <section className="ux-observacion"><h3>Comunicación oficial de SKILLY</h3>
              <p>{solicitud.comunicacion.texto}</p><p>{formatoFecha(solicitud.comunicacion.fecha)}</p>
              <a href={`/?relacionado=${servicio?.id_servicio}#marketplace`}>Consultar servicios relacionados disponibles</a></section>}
            {solicitud.permite_retiro && <button type="button" className="sk-boton sk-boton--secundario" onClick={async e => {
              if (!window.confirm('¿Retirar esta solicitud antes de contratar, sin cargos?')) return
              try {
                await accionContrato(`/api/coordinacion/empresa/${encodeURIComponent(referenciaConsultada)}/retiro/`, {})
                await consultar(e)
              } catch (fallo) { setError(fallo.message) }
            }}>Retirar solicitud sin cargos</button>}
            <div className="sg-grilla sg-ficha-solicitud">
              <div>
                <span>Referencia</span>

                <strong className="sg-codigo sg-codigo-seguro">Referencia validada</strong>
              </div>

              <div>
                <span>Servicio</span>
                <strong>
                  {texto(servicio?.nombre)}
                </strong>
              </div>

              <div>
                <span>Organización</span>
                <strong>
                  {texto(
                    empresa?.nombre_organizacion,
                  )}
                </strong>
              </div>

              <div>
                <span>Fecha de solicitud</span>
                <strong>
                  {formatoFecha(
                    solicitud.fecha_solicitud,
                  )}
                </strong>
              </div>

              <div className="sg-estado-reserva">
                <span>Estado de reserva</span>

                <strong>
                  {reserva
                    ? nombreEstado(reserva.estado)
                    : 'Sin reserva activa o pendiente'}
                </strong>
              </div>
              <div className="sg-objetivo">
                <span>Objetivo</span>
                <strong>{texto(solicitud.objetivo)}</strong>
              </div>
            </div>

            {reserva && (
              <div className="sg-reserva">
                <h3>{reserva.estado === 'HORARIO_SOLICITADO' ? 'Horario solicitado' : 'Primera reunión'}</h3>

                <p>
                  Fecha:{' '}
                  {formatoFecha(reserva.fecha)}
                </p>

                <p>
                  Horario:{' '}
                  {texto(reserva.hora_inicio)}
                  {' a '}
                  {texto(reserva.hora_fin)}
                </p>

                <p>
                  {solicitud.reunion_realizada
                    ? 'Primera reunión realizada · Confirmada por SKILLY'
                    : reserva.estado === 'HORARIO_SOLICITADO'
                    ? 'Horario indicado al enviar la solicitud. La reunión aún no está confirmada.'
                    : reserva.confirmada === true
                    ? 'Reserva confirmada'
                    : 'Reserva pendiente de confirmación'}
                </p>
              </div>
            )}

            {prestacion && referenciaConsultada && (
              <ReagendamientosOrganizacion referencia={referenciaConsultada} estadoPrestacion={prestacion.estado} />
            )}

            <div className="sg-nota">
              Una solicitud recibida o una reserva
              pendiente de pago no acreditan una
              contratación ni un pago realizado.
            </div>
          </section>
        )}

        {solicitud && sinPrestacion && (
          <section id="sg-servicio" className="sg-tarjeta sg-panel-prestacion">
            <h2>Prestación del servicio</h2>

            <p>
              Todavía no existe una prestación
              disponible para esta solicitud.
              Esto no confirma contratación ni pago.
            </p>
          </section>
        )}

        {solicitud && errorPrestacion && (
          <section id="sg-servicio" className="sg-tarjeta sg-panel-prestacion">
            <h2>Seguimiento de la prestación</h2>

            <div
              className="sg-error"
              role="alert"
            >
              {errorPrestacion}
            </div>
          </section>
        )}

        {solicitud && prestacion && (
          <details id="sg-servicio" className="sg-acordeon" open>
            <summary><span><small>02 · DETALLE</small> Servicio, condiciones y entregas</span><span className="sg-flecha">⌄</span></summary>
          <section className="sg-tarjeta sg-panel-prestacion">
            <span className="sg-etiqueta">
              SEGUIMIENTO EMPRESARIAL
            </span>

            <div className="ux-meta">
              <h2>Prestación del servicio #{prestacion.id_prestacion}</h2>
              <span className="ux-etiqueta">{nombreEstado(prestacion.estado)}</span>
            </div>
            <div className="sg-grilla sg-fechas">
              <div>
                <span>Fecha de inicio</span>
                <strong>
                  {formatoFecha(
                    prestacion.fecha_inicio,
                  )}
                </strong>
              </div>

              <div>
                <span>Fecha de término</span>
                <strong>
                  {formatoFecha(
                    prestacion.fecha_fin,
                  )}
                </strong>
              </div>

              <div>
                <span>Fecha de cierre</span>
                <strong>
                  {formatoFecha(
                    prestacion.fecha_cierre,
                  )}
                </strong>
              </div>
            </div>

            <div className="sg-bloque-listado">
              <h3>Condiciones de la prestación</h3>
              {typeof prestacion.condiciones_comunicadas === 'string' &&
              prestacion.condiciones_comunicadas.trim() ? (
                <CondicionesPrestacionE3 texto={prestacion.condiciones_comunicadas} />
              ) : (
                <p>
                  SKILLY todavía no ha publicado las condiciones
                  para esta solicitud. No corresponde informar
                  una transferencia hasta que estén disponibles.
                </p>
              )}
            </div>

            <div className="sg-actividad">
              <div className="sg-bloque-listado">
                <h3>Actividad del expediente <span className="sg-cantidad">{actividad.length}</span></h3>
                {actividad.length ? <ListaProgresiva as="ol" className="sg-listado sg-cronologia" items={actividad} nombre="movimientos">
                  {evento => <li key={evento.id} className="sg-elemento">
                    <div className="sg-elemento-cabecera"><strong>{evento.titulo}</strong>
                      <time dateTime={evento.fecha || undefined}>{formatoFecha(evento.fecha)}</time>
                    </div>
                    {evento.detalle && <details className="ux-ficha">
                      <summary>Detalle del avance</summary>
                      <p>{evento.detalle}</p>
                    </details>}
                  </li>}
                </ListaProgresiva> : <p className="ux-vacio">Aún no hay actividad registrada.</p>}
              </div>

              <div className="sg-bloque-listado">
                <h3>Entregas del servicio <span className="sg-cantidad">{entregas.length}</span></h3>

                {errorRevision && (
                  <div
                    className="sg-error"
                    role="alert"
                  >
                    {errorRevision}
                  </div>
                )}

                {avisoRevision && (
                  <div
                    className="sg-aviso"
                    role="status"
                  >
                    {avisoRevision}
                  </div>
                )}

                {entregas.length === 0 ? (
                  <p className="ux-vacio">Todavía no hay entregas registradas.</p>
                ) : (
                  <ListaProgresiva className="sg-listado" items={entregas} nombre="entregas"
                    paso={Math.max(6, entregas.findLastIndex(entrega => entrega.estado === 'ENTREGADA') + 1)}>
                    {entrega => (
                      <details open={entrega.estado === 'ENTREGADA'}
                        className="sg-elemento sg-entrega"
                        key={entrega.id_entrega}
                      >
                        <summary className="sg-elemento-cabecera">
                          <strong>
                            Entrega #{entrega.id_entrega}
                            {' — '}
                            Versión {texto(entrega.version)}
                          </strong>

                          <span className="sg-insignia" data-estado={entrega.estado}>{nombreEstado(entrega.estado)}</span>
                        </summary>

                        <p>
                          {texto(entrega.descripcion)}
                        </p>
                        <AdjuntosEntregaEmpresaE3
                          referencia={referenciaConsultada}
                          idEntrega={entrega.id_entrega}
                        />

                        <p>
                          <strong>
                            Referencia:
                          </strong>
                          {' '}
                          {texto(
                            entrega.referencia_entrega,
                          )}
                        </p>

                        <p>
                          <strong>
                            Fecha:
                          </strong>
                          {' '}
                          {formatoFecha(
                            entrega.fecha_entrega,
                          )}
                        </p>

                        {entrega.estado === 'ENTREGADA' && (
                          <div className="sg-acciones-entrega">
                            <button
                              type="button"
                              disabled={
                                revisandoEntrega !== null
                              }
                              onClick={() =>
                                revisarEntrega(
                                  entrega,
                                  'ACEPTAR',
                                )
                              }
                            >
                              {revisandoEntrega === entrega.id_entrega
                                ? 'Procesando...'
                                : 'Aceptar entrega'}
                            </button>

                            <button
                              type="button"
                              className="sg-boton-secundario"
                              disabled={
                                revisandoEntrega !== null
                              }
                              onClick={() => {
                                // Prepara la observación de la entrega elegida y limpia el error anterior.
                                setErrorRevision('')

                                setObservandoEntrega(
                                  observandoEntrega === entrega.id_entrega
                                    ? null
                                    : entrega.id_entrega,
                                )

                                setDetalleObservacion('')
                              }}
                            >
                              Registrar observaciones
                            </button>
                          </div>
                        )}

                        {entrega.estado === 'ENTREGADA' &&
                          observandoEntrega === entrega.id_entrega && (
                            <div className="sg-formulario-observacion">
                              <label
                                htmlFor={`sg-observacion-${entrega.id_entrega}`}
                              >
                                Detalle de las observaciones
                              </label>

                              <textarea
                                id={`sg-observacion-${entrega.id_entrega}`}
                                rows={4}
                                maxLength={3000}
                                value={detalleObservacion}
                                onChange={(evento) =>
                                  setDetalleObservacion(
                                    evento.target.value,
                                  )
                                }
                                disabled={
                                  revisandoEntrega !== null
                                }
                                placeholder="Describe las observaciones de la entrega"
                              />

                              <button
                                type="button"
                                disabled={
                                  revisandoEntrega !== null ||
                                  !detalleObservacion.trim()
                                }
                                onClick={() =>
                                  revisarEntrega(
                                    entrega,
                                    'OBSERVAR',
                                  )
                                }
                              >
                                Enviar observaciones
                              </button>
                            </div>
                          )}
                      </details>
                    )}
                  </ListaProgresiva>
                )}
              </div>

            </div>
            <div className="sg-nota">
              La visualización de una prestación no
              confirma por sí sola un pago realizado.
              La contratación requiere las condiciones
              verificadas por Skilly.
            </div>
          </section>
          </details>
        )}

        <div id="sg-ayuda" className="sg-grupo-ayuda">
        {/* NUEVO: formulario de reclamos empresariales. */}
        {solicitud && prestacion && (
          <details className="sg-acordeon">
            <summary><span><small>03 · AYUDA</small> Presentar un reclamo</span><span className="sg-flecha">⌄</span></summary>
          <section className="sg-tarjeta sg-panel-prestacion">
            <span className="sg-etiqueta">
              ATENCIÓN EMPRESARIAL
            </span>

            <h2>Formulario de reclamo</h2>

            <p>
              Si tienes un problema con la prestación,
              puedes enviar un reclamo para su revisión
              por Skilly. El reclamo no genera
              devoluciones automáticas.
            </p>

            {errorReclamo && (
              <div className="sg-error" role="alert">
                {errorReclamo}
              </div>
            )}

            {avisoReclamo && (
              <div className="sg-aviso" role="status">
                {avisoReclamo}
              </div>
            )}

            {!reclamoEnviado && (
              <form
                className="sg-formulario-observacion"
                onSubmit={registrarReclamo}
              >
                <label htmlFor="sg-motivo">
                  ¿Qué ocurrió con el servicio o la reunión?
                </label>

                <select
                  id="sg-motivo"
                  required
                  value={motivoReclamo}
                  onChange={(evento) => setMotivoReclamo(evento.target.value)}
                  disabled={enviandoReclamo}
                  style={{
                    width: '100%',
                    padding: 14,
                    border: '1px solid #ceded5',
                    borderRadius: 10,
                    font: 'inherit',
                  }}
                >
                  <option value="">Selecciona el motivo</option>
                  <option>Inasistencia del profesional a la reunión</option>
                  <option>Cancelación solicitada por la organización</option>
                  <option>Cancelación solicitada por el profesional</option>
                  <option>Solicitud de reprogramación de la reunión</option>
                  <option>Abandono o interrupción del servicio</option>
                  <option>Incumplimiento de entregables o condiciones</option>
                  <option>Otro incidente de la prestación</option>
                </select>
                <p className="sg-nota">
                  La solicitud de reprogramación o cancelación se envía
                  a revisión de Skilly: no modifica automáticamente la
                  agenda ni el estado del pago.
                </p>

                <label htmlFor="sg-descripcion-reclamo">
                  Descripción del problema
                </label>

                <textarea
                  id="sg-descripcion-reclamo"
                  required
                  rows={4}
                  value={descripcionReclamo}
                  onChange={(evento) =>
                    setDescripcionReclamo(
                      evento.target.value,
                    )
                  }
                  disabled={enviandoReclamo}
                  placeholder="Explica lo ocurrido para que Skilly pueda revisarlo."
                />

                {motivoReclamo === 'Incumplimiento de entregables o condiciones' && <fieldset>
                  <legend>Antecedentes de la controversia</legend>
                  {prestacion.hitos_contrato?.length > 0 && <fieldset>
                    <legend>Hitos pactados que se cuestionan</legend>
                    {prestacion.hitos_contrato.map((hito, indice) => {
                      const numero = indice + 1
                      return <label key={numero}><input type="checkbox" checked={hitosCuestionados.includes(numero)}
                        onChange={e => setHitosCuestionados(e.target.checked ? [...hitosCuestionados, numero] : hitosCuestionados.filter(n => n !== numero))} />
                        Hito {numero} · {hito.nombre} · {hito.criterio}</label>
                    })}
                  </fieldset>}
                  <label>Obligaciones contractuales cuestionadas<textarea required minLength={10} maxLength={2000} value={obligaciones}
                    onChange={e => setObligaciones(e.target.value)} /></label>
                  {entregas.map(x => <label key={x.id_entrega}><input type="checkbox" checked={entregasDiscutidas.includes(x.id_entrega)}
                    onChange={e => setEntregasDiscutidas(e.target.checked ? [...entregasDiscutidas, x.id_entrega] : entregasDiscutidas.filter(id => id !== x.id_entrega))} />
                    Entrega #{x.id_entrega} · versión {x.version} · {x.descripcion}</label>)}
                </fieldset>}
                {['Cancelación solicitada por la organización', 'Incumplimiento de entregables o condiciones'].includes(motivoReclamo) && (
                  <div className="sg-nota">
                    <label htmlFor="sg-evidencia-cancelacion">Documento justificativo (opcional, privado, PDF/JPG/PNG, máximo 5 MB)</label>
                    <input id="sg-evidencia-cancelacion" type="file" accept=".pdf,.jpg,.jpeg,.png"
                      disabled={enviandoReclamo}
                      onChange={(evento) => setEvidenciaCancelacion(evento.target.files?.[0] || null)} />
                    <p>SKILLY revisará la solicitud antes de cancelar o determinar reembolsos. No subas información médica sensible.</p>
                  </div>
                )}
                <button
                  type="submit"
                  disabled={
                    enviandoReclamo ||
                    !motivoReclamo.trim() ||
                    !descripcionReclamo.trim()
                  }
                >
                  {enviandoReclamo
                    ? 'Enviando…'
                    : 'Enviar reclamo a Skilly'}
                </button>
              </form>
            )}
          </section>
          </details>
        )}

        {/* NUEVO: retroalimentación privada empresarial. */}
        {solicitud && prestacion && (
          <details className="sg-acordeon">
            <summary><span><small>OPINIÓN PRIVADA</small> Retroalimentación privada</span><span className="sg-flecha">⌄</span></summary>
          <section className="sg-tarjeta sg-panel-prestacion">
            <span className="sg-etiqueta">
              OPINIÓN PRIVADA
            </span>

            <h2>Retroalimentación para Skilly</h2>

            <p>
              Tu comentario es privado: Skilly
              lo utiliza para revisar la prestación
              y generar recomendaciones internas.
              No se publica como calificación
              del profesional.
            </p>

            {errorFeedback && (
              <div
                className="sg-error"
                role="alert"
              >
                {errorFeedback}
              </div>
            )}

            {avisoFeedback && (
              <div
                className="sg-aviso"
                role="status"
              >
                {avisoFeedback}
              </div>
            )}

            {!infoFeedback && !errorFeedback && (
              <p role="status">
                Consultando si la prestación
                admite retroalimentación…
              </p>
            )}

            {infoFeedback &&
              !infoFeedback.feedback_habilitado && (
                <div className="sg-nota">
                  La retroalimentación se habilita
                  cuando la prestación esté FINALIZADA.

                  <p>
                    Estado actual:{' '}
                    <strong>
                      {texto(prestacion.estado)}
                    </strong>
                  </p>
                </div>
              )}

            {infoFeedback?.feedback_habilitado &&
              !feedbackEnviado && (
                <form
                  className="sg-formulario-observacion"
                  onSubmit={registrarFeedback}
                >
                  <label htmlFor="sg-feedback">
                    Comentario privado de la empresa
                  </label>

                  <textarea
                    id="sg-feedback"
                    required
                    rows={5}
                    value={contenidoFeedback}
                    onChange={(evento) =>
                      setContenidoFeedback(
                        evento.target.value,
                      )
                    }
                    disabled={enviandoFeedback}
                    placeholder="Describe tu experiencia y oportunidades de mejora."
                  />

                  <button
                    type="submit"
                    disabled={
                      enviandoFeedback ||
                      !contenidoFeedback.trim()
                    }
                  >
                    {enviandoFeedback
                      ? 'Enviando…'
                      : 'Enviar retroalimentación privada'}
                  </button>
                </form>
              )}
          </section>
          </details>
        )}
        </div>

        {solicitud && prestacion && referenciaConsultada && (
          <details id="sg-pago" className="sg-acordeon sg-acordeon-pago" open>
            <summary><span><small>04 · ECONOMÍA</small> Pago y transferencia</span><span className="sg-flecha">⌄</span></summary>
            <PagoEmpresaSeguimiento
              servicio={servicio?.nombre}
              precio={servicio?.precio_contratacion}
              referencia={referenciaConsultada}
              prestacion={prestacion}
            />
          </details>
        )}

        <footer className="sg-pie">
          Skilly - Plataforma de servicios profesionales
        </footer>
      </main>
    </div>
  )
}

export default Seguimiento
