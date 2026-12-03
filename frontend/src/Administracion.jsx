import { accionContrato } from './accionContrato.mjs'
import { formatoMonetario as formatoMonto, mostrarPrecio } from './precios.mjs'
import TarjetaSolicitud from './TarjetaSolicitud.jsx'
import MarcaSkilly from './MarcaSkilly.jsx'
import { mensajeApi as mensajeError, mensajeExcepcion, resultadoIncierto } from './mensajesApi.mjs'
import { enfocarContenido } from './navegarContenido.mjs'
import AdminNavegacion from './AdminNavegacion.jsx'
import { ReagendamientosAdministracion } from './ReagendamientosSkilly.jsx'
import ComunicarCondicionesAdministracion from './ComunicarCondicionesAdministracion.jsx'
import SeguimientoPrestacionAdministracion from './SeguimientoPrestacionAdministracion.jsx'
import AgendaPrestacionAdministracionE3 from './AgendaPrestacionAdministracionE3.jsx'
import VentanaAdministracion from './VentanaAdministracion.jsx'
import RegistroAbonoAdministracion from './RegistroAbonoAdministracion.jsx'
import GestionReversasPagoE3 from './GestionReversasPagoE3.jsx'
import { useCallback, useEffect, useState } from 'react'
import './Administracion.css'

const API = '/api'
const estadosCerrados = new Set([
  'RESUELTA', 'RESUELTO', 'CERRADA', 'CERRADO',
  'FINALIZADA', 'FINALIZADO', 'CANCELADA',
  'CANCELADO', 'RECHAZADA', 'RECHAZADO', 'RETIRADA', 'RECHAZO_COMUNICADO',
])

/**
 * Solicita el token vinculado a las cookies de la sesión administrativa.
 * @returns {Promise<string>} Token para la siguiente escritura.
 * @throws {Error} Si falla la conexión, se rechaza la consulta o falta el token.
 */
async function obtenerCsrf() {
  const respuesta = await fetch(`${API}/acceso/csrf/`, {
    credentials: 'same-origin',
    cache: 'no-store',
  })
  const datos = await respuesta.json().catch(() => ({}))
  if (!respuesta.ok || !datos.csrfToken) {
    throw new Error('No se pudo obtener el token de seguridad.')
  }
  return datos.csrfToken
}

/**
 * Consulta una ruta relativa a /api y convierte rechazos HTTP en errores.
 * Las opciones explícitas prevalecen sobre los valores predeterminados, incluidos headers.
 * @param {string} ruta Ruta que comienza con barra dentro de la API.
 * @param {RequestInit} [opciones={}] Opciones enviadas a fetch.
 * @returns {Promise<*>} JSON recibido, o un objeto vacío si el cuerpo no se puede interpretar.
 * @throws {Error} Si falla la conexión o se rechaza la respuesta HTTP.
 */
async function obtenerJson(ruta, opciones = {}, { incierto = false } = {}) {
  const respuesta = await fetch(`${API}${ruta}`, {
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'application/json', ...opciones.headers },
    ...opciones,
  })
  const datos = await respuesta.json().catch(() => ({}))
  if (!respuesta.ok) throw new Error(mensajeError(datos, respuesta.status, { incierto }))
  return datos
}





/**
 * Integra sesión, responsabilidad de solicitudes, coordinación y gestión de pagos.
 * Cada escritura comprueba su respuesta antes de actualizar el panel; el servidor
 * conserva la validación de permisos, transiciones y condiciones económicas.
 * @returns {import('react').ReactElement} Acceso o panel administrativo de la sesión.
 */
function GestionSolicitud({ directa, children }) {
  return directa ? <details><summary>Consultar expediente y gestiones administrativas</summary>{children}</details> : children
}

function Administracion() {
  const [usuario, setUsuario] = useState(null)
  const [vistaGestion, setVistaGestion] = useState('solicitudes')
  function abrirGestion(destino) {
    if (destino === vistaGestion) return
    setSeleccion(null)
    setBusqueda('')
    setPestana(destino === 'marketplace' ? 'todas' : 'sin')
    setVistaGestion(destino)
    window.requestAnimationFrame(() => enfocarContenido(document.getElementById(`adm-gestion-${destino}`), {
      soloFueraDeVista: true,
    }))
  }
  const [correo, setCorreo] = useState('')
  const [contrasena, setContrasena] = useState('')
  const [solicitudes, setSolicitudes] = useState([])
  const [bandejaConsultada, setBandejaConsultada] = useState(false)
  const [seleccion, setSeleccion] = useState(null)
  const [pestana, setPestana] = useState('sin')
  const [busqueda, setBusqueda] = useState('')
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [asignando, setAsignando] = useState(false)
  const [detalleCoordinacion, setCoordinacion] = useState(null)
  const [cargandoCoordinacion, setCargandoCoordinacion] = useState(false)
  const [errorCoordinacion, setErrorCoordinacion] = useState('')
  const [proponiendo, setProponiendo] = useState(false)
  const [confirmandoAsociacion, setConfirmandoAsociacion] = useState(false)
  const [preparandoPrestacion, setPreparandoPrestacion] = useState(false)
  const [agendandoPrimeraReunion, setAgendandoPrimeraReunion] = useState(false)

  const [pagos, setPagos] = useState([])
  const [cargandoPagos, setCargandoPagos] = useState(false)
  const [errorPagos, setErrorPagos] = useState('')
  const [filtroPagos, setFiltroPagos] = useState('pendientes')
  const [detallePago, setDetallePago] = useState(null)
  const [cargandoDetallePago, setCargandoDetallePago] = useState(false)
  const [errorDetallePago, setErrorDetallePago] = useState('')
  const [recepcionComprobada, setRecepcionComprobada] = useState(false)
  const [observacionVerificacion, setObservacionVerificacion] = useState('')
  const [verificandoPago, setVerificandoPago] = useState(false)
  const [liberandoPago, setLiberandoPago] = useState(false)
  const [observacionLiberacion, setObservacionLiberacion] = useState('')
  const [avisoPago, setAvisoPago] = useState('')




  /**
   * Consulta solicitudes y sus responsables, conservando los fallos de asignación por fila.
   * Reemplaza la selección por su versión actual si aún existe en la colección.
   * @returns {Promise<void>} Finalización de la carga con errores en la bandeja.
   */
  const cargar = useCallback(async () => {
    // Actualiza la bandeja junto con las asignaciones de sus solicitudes.
    setCargando(true)
    setError('')
    try {
      const ruta = '/coordinacion/administracion/solicitudes/'
      const [intermediadas, directas] = await Promise.all([
        obtenerJson(ruta), obtenerJson(ruta + '?canal=marketplace'),
      ])
      const lista = [...intermediadas.solicitudes, ...directas.solicitudes.map(item => ({ ...item, marketplace: true }))]
      setSolicitudes(lista)
      setBandejaConsultada(true)
      setSeleccion((anterior) => {
        if (!anterior) return null
        return lista.find((x) => x.id_solicitud === anterior.id_solicitud) ?? null
      })
    } catch (fallo) {
      setError(mensajeExcepcion(fallo))
    } finally {
      setCargando(false)
    }
  }, [setCargando, setError, setSolicitudes, setSeleccion, setBandejaConsultada])

  useEffect(() => {
    // Valida la sesión al montar el panel y descarta respuestas tardías al salir.
    const control = new AbortController()
    /**
     * Comprueba acceso a solicitudes y rol administrativo antes de cargar la bandeja.
     * Los fallos conservan disponible el formulario de acceso.
     * @returns {Promise<void>} Finalización de la comprobación y carga inicial.
     */
    async function verificar() {
      try {
        const sesion = await obtenerJson('/acceso/sesion-actual/', { signal: control.signal })
        if (control.signal.aborted || sesion.usuario?.rol !== 'ADMIN_SKILLY') return
        setUsuario(sesion.usuario)
        await cargar()
      } catch {
        // La pantalla de acceso se mantiene disponible.
      }
    }
    queueMicrotask(() => { if (!control.signal.aborted) void verificar() })
    return () => control.abort()
  }, [cargar])

  const idSolicitudSeleccionada = seleccion?.id_solicitud
  const coordinacion = idSolicitudSeleccionada &&
    detalleCoordinacion?.solicitud?.id_solicitud === idSolicitudSeleccionada &&
    detalleCoordinacion.solicitud.estado === seleccion.estado ? detalleCoordinacion : null
  const gestion = coordinacion?.gestion_precontractual
  const idResponsable = seleccion && responsable(seleccion)?.id_usuario
  const esResponsable = idResponsable != null && String(idResponsable) === String(usuario?.id_usuario)
  useEffect(() => {
    // Recarga la coordinación al cambiar la solicitud o el usuario en sesión.
    if (!idSolicitudSeleccionada || !usuario) return undefined

    let vigente = true

    /**
     * Consulta asociaciones, prestación y agenda para la solicitud seleccionada.
     * La marca de vigencia evita aplicar datos cuando cambia la selección o la sesión.
     * @returns {Promise<void>} Finalización de la lectura con errores en coordinación.
     */
    async function consultarCoordinacion() {
      setCoordinacion(null)
      setErrorCoordinacion('')
      setCargandoCoordinacion(true)

      try {
        const datos = await obtenerJson(
          `/coordinacion/administracion/solicitudes/${idSolicitudSeleccionada}/coordinacion/`,
        )
        if (vigente) setCoordinacion(datos)
      } catch (fallo) {
        if (vigente) setErrorCoordinacion(mensajeExcepcion(fallo))
      } finally {
        if (vigente) setCargandoCoordinacion(false)
      }
    }

    consultarCoordinacion()

    return () => { vigente = false }
  }, [idSolicitudSeleccionada, seleccion, usuario])





  /**
   * Recarga la colección de pagos y vacía la lista cuando la consulta falla.
   * @returns {Promise<void>} Finalización de la carga con errores en pagos.
   */
  const cargarPagos = useCallback(async () => {
    // Actualiza los pagos con un estado de consulta separado de las solicitudes.
    setCargandoPagos(true)
    setErrorPagos('')

    try {
      const datos = await obtenerJson('/pagos/administracion/')

      if (!Array.isArray(datos)) {
        throw new Error('La API devolvio un listado de pagos no valido.')
      }

      setPagos(datos)
    } catch (fallo) {
      setErrorPagos(mensajeExcepcion(fallo))
    } finally {
      setCargandoPagos(false)
    }
  }, [setCargandoPagos, setErrorPagos, setPagos])

  useEffect(() => {
    // Prepara la bandeja de pagos cuando existe una sesión administrativa.
    if (!usuario) return undefined

    let vigente = true

    /**
     * Consulta la colección de pagos al disponer de una sesión administrativa.
     * Descarta resultados cuando el efecto deja de estar vigente.
     * @returns {Promise<void>} Finalización de la lectura con errores en pagos.
     */
    async function consultarPagosIniciales() {
      try {
        const datos = await obtenerJson('/pagos/administracion/')

        if (!vigente) return

        if (!Array.isArray(datos)) {
          throw new Error('La API devolvio un listado de pagos no valido.')
        }

        setPagos(datos)
        setErrorPagos('')
      } catch (fallo) {
        if (vigente) {
          setErrorPagos(mensajeExcepcion(fallo))
        }
      }
    }

    consultarPagosIniciales()

    return () => { vigente = false }
  }, [usuario])



  /**
   * Exige comprobación de recepción y observación para verificar una transferencia pendiente.
   * Comprueba los estados RETENIDO y VERIFICADO antes de consultar detalle e historial.
   * @returns {Promise<void>} Finalización de la verificación con errores en el detalle.
   */
  async function verificarTransferencia() {
    const pago = detallePago?.pago
    if (!pago || verificandoPago || !recepcionComprobada) return

    const pendiente =
      pago.metodo_pago === 'TRANSFERENCIA' &&
      pago.estado_pago === 'PENDIENTE_VERIFICACION' &&
      pago.estado_verificacion === 'PENDIENTE'

    if (!pendiente) {
      setErrorDetallePago('El pago no admite verificación.')
      return
    }

    if (!observacionVerificacion.trim()) {
      setErrorDetallePago('Debes registrar una observación administrativa.')
      return
    }

    const confirmado = window.confirm(
      `Confirma que Skilly comprobó la recepción efectiva ` +
      `del dinero del pago #${pago.id_pago}. ` +
      'Esta operación retendrá el pago y activará la reserva. ' +
      'No contratará automáticamente la prestación.'
    )

    if (!confirmado) return

    setVerificandoPago(true)
    setErrorDetallePago('')
    setAvisoPago('')

    try {
      const token = await obtenerCsrf()

      const datos = await obtenerJson(
        `/pagos/administracion/${pago.id_pago}/`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRFToken': token,
          },
          body: JSON.stringify({
            accion: 'VERIFICAR_TRANSFERENCIA',
            observacion: observacionVerificacion.trim(),
          }),
        },
        { incierto: true },
      )

      if (
        datos.pago?.estado_pago !== 'RETENIDO' ||
        datos.pago?.estado_verificacion !== 'VERIFICADO'
      ) {
        throw new Error(resultadoIncierto)
      }

      setDetallePago((anterior) => anterior ? { ...anterior, pago: datos.pago } : anterior)
      setRecepcionComprobada(false)
      setObservacionVerificacion('')
      setAvisoPago('Transferencia verificada administrativamente.')
      try {
        const actualizado = await obtenerJson(`/pagos/administracion/${pago.id_pago}/`)
        if (actualizado.pago && Array.isArray(actualizado.historial)) setDetallePago(actualizado)
      } catch {
        setErrorDetallePago('La transferencia quedó verificada. Vuelve a abrir el pago para consultar el historial.')
      }
      await cargarPagos()
    } catch (fallo) {
      setErrorDetallePago(mensajeExcepcion(fallo, undefined, { incierto: true }))
    } finally {
      setVerificandoPago(false)
    }
  }

  /**
   * Confirma la liberación de un pago retenido y verificado.
   * Conserva el resultado confirmado aunque falle la recarga de su historial, e informa
   * ese fallo por separado para evitar confundirlo con un rechazo de la liberación.
   * @returns {Promise<void>} Finalización de la liberación y actualización del panel.
   */
  async function liberarPagoProfesional() {
    const pago = detallePago?.pago
    if (!pago || liberandoPago || verificandoPago) return

    const idPago = Number(pago.id_pago)
    if (!Number.isSafeInteger(idPago) || idPago <= 0) {
      setErrorDetallePago('El identificador del pago no es válido.')
      return
    }

    if (
      pago.estado_pago !== 'RETENIDO' ||
      pago.estado_verificacion !== 'VERIFICADO'
    ) {
      setErrorDetallePago('Solo se pueden liberar pagos verificados y retenidos.')
      return
    }

    const confirmado = window.confirm(
      `¿Confirmas liberar el pago #${idPago} al profesional?\n\n` +
      `Neto del profesional: ${formatoMonto(pago.monto_neto_profesional, pago.moneda)}.\n` +
      `Comisión de SKILLY: ${formatoMonto(pago.monto_comision, pago.moneda)}.\n\n` +
      'Se registrará la liberación y quedará constancia en el historial. ' +
      'El servidor comprobará las condiciones pendientes antes de autorizarla.'
    )

    if (!confirmado) return

    setLiberandoPago(true)
    setErrorDetallePago('')
    setAvisoPago('')

    try {
      const csrfToken = await obtenerCsrf()
      const respuesta = await obtenerJson(
        `/pagos/administracion/${idPago}/liberar/`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRFToken': csrfToken,
          },
          body: JSON.stringify({
            accion: 'LIBERAR_PAGO',
            observacion: observacionLiberacion.trim(),
          }),
        },
        { incierto: true },
      )

      if (respuesta.pago?.estado_pago !== 'LIBERADO') {
        throw new Error(resultadoIncierto)
      }

      // Reflejar el resultado confirmado sin esperar otra petición.
      setDetallePago((anterior) => anterior
        ? { ...anterior, pago: respuesta.pago }
        : anterior
      )
      setPagos((anteriores) => anteriores.map((item) =>
        Number(item.id_pago) === idPago ? respuesta.pago : item
      ))
      setObservacionLiberacion('')
      setAvisoPago('Pago liberado correctamente al profesional.')

      // Volver a consultar para mostrar la nueva entrada del historial.
      try {
        const actualizado = await obtenerJson(`/pagos/administracion/${idPago}/`)
        if (!actualizado.pago || !Array.isArray(actualizado.historial)) {
          throw new Error('Respuesta de historial no válida.')
        }
        setDetallePago(actualizado)
      } catch {
        setErrorDetallePago(
          'El pago quedó liberado, pero no se pudo actualizar su historial. ' +
          'Cierra el detalle y vuelve a abrirlo para consultar los movimientos.'
        )
      }
      await cargarPagos()
    } catch (fallo) {
      setErrorDetallePago(mensajeExcepcion(fallo, undefined, { incierto: true }))
    } finally {
      setLiberandoPago(false)
    }
  }

  /**
   * Reinicia el formulario de pago y exige detalle e historial válidos.
   * @param {number} idPago Identificador entero seguro y positivo.
   * @returns {Promise<void>} Finalización de la consulta con errores en el diálogo.
   */
  async function consultarDetallePago(idPago) {
    if (!Number.isSafeInteger(idPago) || idPago <= 0) {
      setErrorDetallePago('Identificador de pago no valido.')
      return
    }

    setRecepcionComprobada(false)
    setObservacionVerificacion('')
    setObservacionLiberacion('')
    setAvisoPago('')
    setCargandoDetallePago(true)
    setErrorDetallePago('')
    setDetallePago(null)

    try {
      const datos = await obtenerJson(
        `/pagos/administracion/${idPago}/`,
      )

      if (!datos.pago || !Array.isArray(datos.historial)) {
        throw new Error('La respuesta del detalle de pago no es valida.')
      }

      setDetallePago(datos)
    } catch (fallo) {
      setErrorDetallePago(mensajeExcepcion(fallo))
    } finally {
      setCargandoDetallePago(false)
    }
  }


  /**
   * Solicita agendar usando la reserva activa y el pago verificado de la prestación.
   * Comprueba la contratación y la reunión confirmadas por el servidor antes de recargar.
   * @returns {Promise<void>} Finalización de la operación con errores en coordinación.
   */
  async function agendarPrimeraReunion() {
    const prestacion = coordinacion?.prestacion

    if (!seleccion || !prestacion || agendandoPrimeraReunion) {
      return
    }

    const pagoValido = pagos.some((pago) =>
      Number(pago.id_prestacion) === Number(prestacion.id_prestacion) &&
      pago.estado_pago === 'RETENIDO' &&
      pago.estado_verificacion === 'VERIFICADO'
    )

    const reservaValida = (coordinacion.reservas ?? []).some(
      (reserva) =>
        reserva.estado === 'ACTIVA' &&
        reserva.disponibilidad?.estado === 'RESERVADA'
    )

    const reunionExistente = (coordinacion.reuniones ?? []).some(
      (reunion) => reunion.estado === 'AGENDADA'
    )

    if (
      prestacion.estado !== 'PENDIENTE_CONTRATACION' ||
      !pagoValido ||
      !reservaValida ||
      reunionExistente
    ) {
      setErrorCoordinacion(
        'No se cumplen las condiciones para agendar la primera reunión.'
      )
      return
    }

    const confirmado = window.confirm(
      `¿Confirmas agendar la primera reunión de la ` +
      `prestación #${prestacion.id_prestacion}? ` +
      'Se utilizará el horario ya reservado. ' +
      'Si el backend valida todas las condiciones, ' +
      'la prestación pasará a CONTRATADA.'
    )

    if (!confirmado) return

    setAgendandoPrimeraReunion(true)
    setErrorCoordinacion('')
    setAviso('')

    try {
      const csrfToken = await obtenerCsrf()

      const resultado = await obtenerJson(
        `/coordinacion/administracion/prestaciones/${prestacion.id_prestacion}/agenda/`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRFToken': csrfToken,
          },
          body: JSON.stringify({
            accion: 'AGENDAR_PRIMERA_REUNION',
          }),
        },
      )

      if (
        resultado.prestacion_contratada !== true ||
        resultado.prestacion?.estado !== 'CONTRATADA' ||
        resultado.reunion?.estado !== 'AGENDADA'
      ) {
        throw new Error(
          'La respuesta requiere revisión administrativa.'
        )
      }

      const actualizado = await obtenerJson(
        `/coordinacion/administracion/solicitudes/${seleccion.id_solicitud}/coordinacion/`,
      )

      setCoordinacion(actualizado)
      setAviso(
        'Primera reunión agendada. Prestación CONTRATADA.'
      )
    } catch (fallo) {
      setErrorCoordinacion(mensajeExcepcion(fallo))
    } finally {
      setAgendandoPrimeraReunion(false)
    }
  }

  /**
   * Confirma la preparación y exige que la prestación continúe pendiente de contratación.
   * @param {number} idProfesional Identificador entero seguro y positivo del profesional asociado.
   * @returns {Promise<void>} Finalización de la preparación y recarga de coordinación.
   */
  async function prepararPrestacion(idProfesional) {
    if (!seleccion || preparandoPrestacion || !coordinacion) return

    if (!Number.isSafeInteger(idProfesional) || idProfesional <= 0) {
      setErrorCoordinacion(
        'No se pudo identificar al profesional asociado.'
      )
      return
    }

    const id = seleccion.id_solicitud

    const aceptado = window.confirm(
      `Confirmas preparar la prestacion de la solicitud #${id} para el profesional #${idProfesional}? Permanecera pendiente de contratacion y no confirma pagos.`
    )

    if (!aceptado) return

    setPreparandoPrestacion(true)
    setErrorCoordinacion('')
    setAviso('')

    try {
      const csrfToken = await obtenerCsrf()

      const datos = await obtenerJson(
        `/coordinacion/administracion/solicitudes/${id}/profesionales/${idProfesional}/preparar-prestacion/`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRFToken': csrfToken,
          },
          body: JSON.stringify({}),
        },
      )

      if (datos.prestacion?.estado !== 'PENDIENTE_CONTRATACION') {
        throw new Error('La API no confirmo la preparacion.')
      }

      const actualizado = await obtenerJson(
        `/coordinacion/administracion/solicitudes/${id}/coordinacion/`,
      )

      setCoordinacion(actualizado)
      setAviso('Prestacion preparada. Sigue pendiente de contratacion.')
    } catch (fallo) {
      setErrorCoordinacion(mensajeExcepcion(fallo))
    } finally {
      setPreparandoPrestacion(false)
    }
  }

  /**
   * Solicita confirmar una asociación y exige el estado ACEPTADO en la respuesta.
   * @param {number} idProfesional Identificador entero seguro y positivo del profesional.
   * @returns {Promise<void>} Finalización de la confirmación y recarga de coordinación.
   */
  async function confirmarAsociacion(idProfesional) {
    if (!seleccion || confirmandoAsociacion || proponiendo) return

    if (!Number.isSafeInteger(idProfesional) || idProfesional <= 0) {
      setErrorCoordinacion(
        'No se pudo identificar al profesional asociado.'
      )
      return
    }

    const id = seleccion.id_solicitud

    const aceptado = window.confirm(
      `Confirmas la asociacion del profesional #${idProfesional} con la solicitud #${id}? Esta accion no confirma pagos ni contrataciones.`
    )

    if (!aceptado) return

    setConfirmandoAsociacion(true)
    setErrorCoordinacion('')
    setAviso('')

    try {
      const csrfToken = await obtenerCsrf()

      const datos = await obtenerJson(
        `/coordinacion/administracion/solicitudes/${id}/asociaciones/${idProfesional}/confirmar/`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRFToken': csrfToken,
          },
          body: JSON.stringify({}),
        },
      )

      if (datos.asociacion?.estado !== 'ACEPTADO') {
        throw new Error('La API no confirmo la asociacion.')
      }

      const actualizado = await obtenerJson(
        `/coordinacion/administracion/solicitudes/${id}/coordinacion/`,
      )

      setCoordinacion(actualizado)
      setAviso('Asociacion profesional confirmada correctamente.')
    } catch (fallo) {
      setErrorCoordinacion(mensajeExcepcion(fallo))
    } finally {
      setConfirmandoAsociacion(false)
    }
  }

  /**
   * Solicita crear la propuesta para la solicitud seleccionada y exige el estado PENDIENTE.
   * La propuesta y su confirmación se gestionan como operaciones separadas.
   * @returns {Promise<void>} Finalización de la propuesta y recarga de coordinación.
   */
  async function proponerAsociacion() {
    if (!seleccion || proponiendo || !coordinacion) return

    const id = seleccion.id_solicitud

    const confirmado = window.confirm(
      `Confirmas la propuesta de asociacion profesional para la solicitud #${id}? No confirma pago ni contratacion.`
    )

    if (!confirmado) return

    setProponiendo(true)
    setErrorCoordinacion('')
    setAviso('')

    try {
      const csrfToken = await obtenerCsrf()

      const datos = await obtenerJson(
        `/coordinacion/administracion/solicitudes/${id}/asociaciones/proponer/`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRFToken': csrfToken,
          },
          body: JSON.stringify({}),
        },
      )

      if (datos.asociacion?.estado !== 'PENDIENTE') {
        throw new Error('La API no confirmo la propuesta.')
      }

      const actualizado = await obtenerJson(
        `/coordinacion/administracion/solicitudes/${id}/coordinacion/`,
      )

      setCoordinacion(actualizado)
      setAviso('Asociacion profesional propuesta correctamente.')
    } catch (fallo) {
      setErrorCoordinacion(mensajeExcepcion(fallo))
    } finally {
      setProponiendo(false)
    }
  }

  /**
   * Autentica las credenciales y exige rol administrativo para habilitar el panel.
   * Borra la contraseña del estado local tanto al completar como al fallar la operación.
   * @param {import('react').FormEvent<HTMLFormElement>} evento Envío del formulario de acceso.
   * @returns {Promise<void>} Finalización del acceso y carga de solicitudes.
   */
  async function iniciarSesion(evento) {
    evento.preventDefault()
    setCargando(true)
    setError('')
    setAviso('')
    try {
      const csrfToken = await obtenerCsrf()
      const datos = await obtenerJson('/acceso/iniciar-sesion/', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRFToken': csrfToken,
        },
        body: JSON.stringify({
          correo: correo.trim(),
          contrasena,
        }),
      })
      setContrasena('')
      if (datos.usuario?.rol !== 'ADMIN_SKILLY') {
        throw new Error('Esta cuenta no tiene permisos de administración Skilly.')
      }
      setUsuario(datos.usuario)
      setAviso('Sesión administrativa iniciada.')
      await cargar()
    } catch (fallo) {
      setContrasena('')
      setError(mensajeExcepcion(fallo))
    } finally {
      setCargando(false)
    }
  }

  /**
   * Confirma la asunción de responsabilidad y exige una asignación ACTIVA.
   * @param {Object|null} solicitud Solicitud que asumirá el administrador de la sesión.
   * @returns {Promise<void>} Finalización de la asignación con errores en la bandeja.
   */
  async function autoasignar(solicitud) {
    if (asignando || !solicitud) return

    const id = solicitud.id_solicitud

    if (!window.confirm(
      `?Confirmas que deseas asumir la solicitud #${id} como responsable interno?`
    )) return

    setAsignando(true)
    setError('')
    setAviso('')

    try {
      const csrfToken = await obtenerCsrf()
      const datos = await obtenerJson(
        `/coordinacion/administracion/solicitudes/${id}/asignacion/`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRFToken': csrfToken,
          },
          body: JSON.stringify({ modo: 'AUTOASIGNAR' }),
        },
      )

      if (!datos.asignacion || datos.asignacion.estado !== 'ACTIVA') {
        throw new Error('La API no confirmó la asignación.')
      }

      const asignada = { ...solicitud, asignacion_actual: datos.asignacion }
      setSolicitudes(anteriores => anteriores.map(fila => fila.id_solicitud === id ? asignada : fila))
      setSeleccion(anterior => anterior?.id_solicitud === id ? asignada : anterior)
      setAviso(`Solicitud #${id} asignada correctamente.`)
      if (!solicitud.marketplace) setPestana('gestion')
    } catch (fallo) {
      setError(mensajeExcepcion(fallo))
    } finally {
      setAsignando(false)
    }
  }

  /**
   * Solicita cerrar la sesión y limpia las colecciones privadas después de la respuesta.
   * @returns {Promise<void>} Finalización del cierre con errores en el panel.
   */
  async function cerrarSesion() {
    setError('')
    try {
      const csrfToken = await obtenerCsrf()
      await obtenerJson('/acceso/cerrar-sesion/', {
        method: 'POST',
        headers: { 'X-CSRFToken': csrfToken },
      })
      setUsuario(null)
      setSolicitudes([])
      setBandejaConsultada(false)
      setSeleccion(null)
      setPagos([])
      setErrorPagos('')
      setDetallePago(null)
      setErrorDetallePago('')
      setAviso('')
    } catch (fallo) {
      setError(mensajeExcepcion(fallo))
    }
  }

  /**
   * Obtiene el responsable de la asignación actual consultada para una solicitud.
   * @param {Object} item Solicitud con identificador.
   * @returns {Object|null} Responsable recibido o null si no está disponible.
   */
  function responsable(item) {
    return item.asignacion_actual?.responsable ?? null
  }

  /**
   * Clasifica la solicitud mediante el conjunto de estados terminales de la bandeja.
   * @param {Object} item Solicitud cuyo estado se evalúa.
   * @returns {boolean} Si su estado está considerado cerrado en la interfaz.
   */
  function cerrada(item) {
    return estadosCerrados.has(String(item.estado_operativo ?? item.estado).toUpperCase())
  }


  const pagosVisibles = pagos.filter((pago) => {
    // Distingue las transferencias pendientes de verificación de los pagos en otros estados.
    const pendiente =
      pago.metodo_pago === 'TRANSFERENCIA' &&
      pago.estado_pago === 'PENDIENTE_VERIFICACION' &&
      pago.estado_verificacion === 'PENDIENTE'

    if (filtroPagos === 'pendientes') return pendiente
    if (filtroPagos === 'verificados') {
      return pago.estado_verificacion === 'VERIFICADO'
    }

    return true
  })

  const enMarketplace = vistaGestion === 'marketplace'
  const bandeja = solicitudes.filter(item => Boolean(item.marketplace) === enMarketplace)
  const sinResponsable = item => !item.id_prestacion && !item.asignacion_actual && item.estado !== 'COORDINADA' && !cerrada(item)
  const enGestion = item => (item.asignacion_actual || item.id_prestacion || item.estado === 'COORDINADA') && !cerrada(item)
  const visibles = bandeja.filter((item) => {
    const esMia = usuario?.id_usuario != null && String(responsable(item)?.id_usuario) === String(usuario.id_usuario)
    const coincide =
      pestana === 'todas' ||
      (pestana === 'rechazos' && item.estado === 'RECHAZO_POR_COMUNICAR') ||
      (pestana === 'sin' && sinResponsable(item)) ||
      (pestana === 'mias' && esMia && !cerrada(item)) ||
      (pestana === 'gestion' && enGestion(item)) ||
      (pestana === 'cerradas' && cerrada(item))

    const texto = [
      item.id_solicitud,
      item.empresa?.nombre_organizacion,
      item.servicio?.nombre,
      item.estado_prestacion,
      responsable(item)?.correo,
      item.objetivo,
      item.estado,
    ].join(' ').toLowerCase()

    return coincide && texto.includes(busqueda.toLowerCase().trim())
  })

  return (
    <div className="adm-pagina">
      <header className="adm-header">
        <MarcaSkilly />
        <nav>
          <a href="/#marketplace">Marketplace</a>
          <a href="/seguimiento">Seguimiento</a>
          {usuario && <button type="button" onClick={cerrarSesion}>Cerrar sesión</button>}
        </nav>
      </header>

      {usuario && <AdminNavegacion activo="solicitudes" />}

      <main className="adm-contenedor">
        <div className="adm-intro adm-intro-con-accion">
          <div>
          <span className="adm-eyebrow">BACK-OFFICE / SKILLY LATAM</span>
          <h1>Gestión de solicitudes</h1>
          <p>Control interno de solicitudes empresariales y responsables administrativos.</p>
          </div>
          {usuario && <a href="/administracion/indicadores" className="sk-boton sk-boton--secundario">
            Ver indicadores <span aria-hidden="true">↗</span>
          </a>}
        </div>

        {error && <div className="adm-error" role="alert">{error}</div>}
        {aviso && <div className="adm-aviso">{aviso}</div>}

        {!usuario ? (
          <section className="adm-login">
            <span className="adm-eyebrow">ACCESO RESTRINGIDO</span>
            <h2>Ingreso administrativo</h2>
            <p>Solo cuentas internas con rol ADMIN_SKILLY.</p>
            <form onSubmit={iniciarSesion}>
              <label>Correo institucional
                <input type="email" value={correo}
                  onChange={(e) => setCorreo(e.target.value)}
                  autoComplete="username" required />
              </label>
              <label>Contraseña
                <input type="password" value={contrasena}
                  onChange={(e) => setContrasena(e.target.value)}
                  autoComplete="current-password" required />
              </label>
              <button type="submit" disabled={cargando}>
                {cargando ? 'Ingresando...' : 'Ingresar al panel'}
              </button>
            </form>
          </section>
        ) : (
          <>
            <section className="adm-resumen" aria-busy={!bandejaConsultada && cargando} aria-label="Resumen de solicitudes">
              <div><span>Solicitudes de intermediación</span><strong>{bandejaConsultada ? solicitudes.filter(x => !x.marketplace).length : '—'}</strong></div>
              <div><span>Intermediadas sin asignar</span><strong>{bandejaConsultada ? solicitudes.filter(x => !x.marketplace && sinResponsable(x)).length : '—'}</strong></div>
              <div><span>Solicitudes del Marketplace</span><strong>{bandejaConsultada ? solicitudes.filter(x => x.marketplace).length : '—'}</strong></div>
            </section>


            <nav className="adm-accesos-gestion" aria-label="Secciones de gestión de solicitudes">
              <button type="button" className={`adm-acceso-gestion${vistaGestion === 'solicitudes' ? ' activa' : ''}`}
                aria-pressed={vistaGestion === 'solicitudes'} onClick={() => abrirGestion('solicitudes')}>
                <span className="adm-acceso-icono" aria-hidden="true">▤</span>
                <strong>Solicitudes empresariales</strong>
                <span>Coordinación, asignaciones y contratación</span>
              </button>
              <button type="button" className={'adm-acceso-gestion' + (enMarketplace ? ' activa' : '')}
                aria-pressed={enMarketplace} onClick={() => abrirGestion('marketplace')}>
                <span className="adm-acceso-icono" aria-hidden="true">◎</span>
                <strong>Seguimiento del Marketplace</strong>
                <span>Solicitudes directas e historial por servicio</span>
              </button>
              <button type="button" className={`adm-acceso-gestion${vistaGestion === 'pagos' ? ' activa' : ''}`}
                aria-pressed={vistaGestion === 'pagos'} onClick={() => abrirGestion('pagos')}>
                <span className="adm-acceso-icono" aria-hidden="true">$</span>
                <strong>Pagos y transferencias</strong>
                <span>Verificación, retenciones e historial</span>
              </button>
            </nav>

            <ReagendamientosAdministracion />

            <section className="adm-panel" id="adm-gestion-pagos" tabIndex={-1} data-destino-navegacion hidden={vistaGestion !== 'pagos'}>
              <div className="adm-panel-header">
                <div>
                  <span className="adm-eyebrow">
                    CONTROL ECONÓMICO
                  </span>
                  <h2>Pagos y transferencias</h2>
                </div>
                <button
                  type="button"
                  className="adm-secundario"
                  onClick={cargarPagos}
                  disabled={cargandoPagos}
                >
                  {cargandoPagos ? 'Consultando...' : '↻ Recargar pagos'}
                </button>
              </div>

              <p className="adm-nota">
                Las transferencias informadas requieren verificación
                administrativa. Solo administradores autorizados pueden verificar transferencias tras comprobar la recepción efectiva del dinero. La contratación requiere además agendar la primera reunión.
              </p>

              {errorPagos && (
                <div className="adm-error" role="alert">
                  No se pudieron consultar los pagos: {errorPagos}
                </div>
              )}


              <div className="adm-pestanas">
                {[
                  ['pendientes', 'Pendientes de verificación'],
                  ['verificados', 'Verificados'],
                  ['todos', 'Todos'],
                ].map(([clave, titulo]) => (
                  <button
                    key={clave}
                    type="button"
                    className={filtroPagos === clave ? 'activa' : ''}
                    onClick={() => setFiltroPagos(clave)}
                  >
                    {titulo}
                  </button>
                ))}
              </div>

              {!errorPagos && !cargandoPagos && pagosVisibles.length === 0 && (
                <p className="adm-vacio">
                  {filtroPagos === 'pendientes'
                    ? 'No hay transferencias pendientes de verificación.'
                    : filtroPagos === 'verificados'
                      ? 'No hay pagos verificados.'
                      : 'Todavía no existen pagos registrados.'}
                </p>
              )}

              {!errorPagos && pagosVisibles.length > 0 && (
                <div className="adm-lista">
                  {pagosVisibles.map((pago) => (
                    <article
                      key={pago.id_pago}
                      className="adm-item"
                      style={{ cursor: 'default' }}
                    >
                      <span className="adm-item-cuerpo">
                        <strong>
                          Pago #{pago.id_pago} | Prestación #{pago.id_prestacion}
                        </strong>

                        <span>
                          Total: {formatoMonto(pago.monto_total, pago.moneda)}
                        </span>

                        <span>
                          Comisión: {formatoMonto(pago.monto_comision, pago.moneda)}
                          {' | '}
                          Neto profesional: {formatoMonto(
                            pago.monto_neto_profesional,
                            pago.moneda,
                          )}
                        </span>

                        <span>
                          Método: {pago.metodo_pago || 'No informado'}
                          {' | '}
                          Verificación: {pago.estado_verificacion || 'No informada'}
                        </span>
                      </span>

                      <span className="adm-estado">
                        {pago.estado_pago}
                      </span>

                      <button
                        type="button"
                        className="adm-secundario"
                        disabled={cargandoDetallePago}
                        onClick={() => consultarDetallePago(pago.id_pago)}
                      >
                        Ver detalle
                      </button>
                    </article>
                  ))}
                </div>
              )}

              {(cargandoDetallePago || errorDetallePago || detallePago) && (
                <VentanaAdministracion abierta titulo="Detalle e historial del pago"
                  bloqueado={verificandoPago || liberandoPago}
                  onCerrar={() => { setDetallePago(null); setErrorDetallePago(''); setCargandoDetallePago(false) }}>
                <div className="adm-detalle-pago">
                  <div className="adm-panel-header">
                    <h3>Detalle e historial del pago</h3>
                    <button
                      type="button"
                      className="adm-secundario"
                      onClick={() => {
                        setDetallePago(null)
                        setErrorDetallePago('')
                      }}
                      disabled={verificandoPago || liberandoPago}
                    >
                      Cerrar detalle
                    </button>
                  </div>

                  {cargandoDetallePago && (
                    <p>Consultando detalle del pago...</p>
                  )}

                  {errorDetallePago && (
                    <div className="adm-error" role="alert">
                      {errorDetallePago}
                    </div>
                  )}

                  {detallePago && (
                    <>
                      <p>
                        <strong>Pago #{detallePago.pago.id_pago}</strong>
                        {' | '}
                        Prestación #{detallePago.pago.id_prestacion}
                      </p>
                      <p>
                        Estado: {detallePago.pago.estado_pago}
                        {' | '}
                        Verificación: {detallePago.pago.estado_verificacion}
                      </p>
                      <p>
                        Total: {formatoMonto(
                          detallePago.pago.monto_total,
                          detallePago.pago.moneda,
                        )}
                      </p>
                      <p>
                        Comisión: {formatoMonto(
                          detallePago.pago.monto_comision,
                          detallePago.pago.moneda,
                        )}
                        {' | '}
                        Neto profesional: {formatoMonto(
                          detallePago.pago.monto_neto_profesional,
                          detallePago.pago.moneda,
                        )}
                      </p>
                      <p>
                        Referencia: {
                          detallePago.pago.referencia_transaccion || 'No informada'
                        }
                      </p>
                      <section
                        aria-label="Comprobante de transferencia"
                        style={{
                          display: 'grid',
                          gap: 12,
                          margin: '20px 0',
                          padding: '18px 20px',
                          border: '1px solid #d7e4dc',
                          borderRadius: 14,
                          background: 'var(--sk-fondo-secundario)',
                        }}
                      >
                        <strong>Comprobante de transferencia</strong>
                        {detallePago.pago.comprobante_transferencia?.startsWith('comprobantes_transferencia_privados/') ? (
                          <a
                            className="adm-accion"
                            href={`/api/pagos/administracion/${detallePago.pago.id_pago}/comprobante/`}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 10,
                              width: 'fit-content',
                              minHeight: 46,
                              padding: '12px 20px',
                              border: '1px solid var(--sk-primario)',
                              borderRadius: 11,
                              background: 'var(--sk-primario)',
                              color: '#fff',
                              font: 'inherit',
                              fontWeight: 700,
                              textDecoration: 'none',
                              boxSizing: 'border-box',
                            }}
                          >
                            <span aria-hidden="true">↓</span>
                            Descargar comprobante adjunto
                          </a>
                        ) : (
                          <span>{detallePago.pago.comprobante_transferencia || 'No informado'}</span>
                        )}
                      </section>

                      {detallePago.pago.metodo_pago === 'TRANSFERENCIA' &&
                        detallePago.pago.estado_pago === 'PENDIENTE_VERIFICACION' &&
                        detallePago.pago.estado_verificacion === 'PENDIENTE' && (
                          <div
                            className="adm-verificacion"
                            style={{
                              display: 'grid',
                              gap: 18,
                              marginTop: 22,
                              padding: '20px',
                              border: '1px solid #d7e4dc',
                              borderRadius: 14,
                            }}
                          >
                            <h4 style={{ margin: 0 }}>Verificación administrativa</h4>

                            <p className="adm-nota" style={{ margin: 0 }}>
                              El comprobante informado no acredita por sí solo
                              la recepción del dinero. Confirma esta operación
                              solamente después de verificar la transferencia
                              mediante los registros financieros de Skilly.
                            </p>

                            <label style={{ display: 'grid', gap: 9, fontWeight: 600 }}>
                              Observación administrativa
                              <textarea
                                style={{
                                  display: 'block',
                                  width: '100%',
                                  minHeight: 110,
                                  padding: 12,
                                  border: '1px solid #b9d2c4',
                                  borderRadius: 10,
                                  font: 'inherit',
                                  boxSizing: 'border-box',
                                  resize: 'vertical',
                                }}
                                value={observacionVerificacion}
                                onChange={(evento) => setObservacionVerificacion(
                                  evento.target.value
                                )}
                                rows={3}
                                placeholder="Indica cómo se comprobó la recepción"
                              />
                            </label>

                            <label
                              style={{
                                display: 'flex',
                                alignItems: 'flex-start',
                                gap: 12,
                                padding: '14px 16px',
                                border: '1px solid #d7e4dc',
                                borderRadius: 10,
                                background: 'var(--sk-fondo-secundario)',
                                lineHeight: 1.5,
                                cursor: 'pointer',
                              }}
                            >
                              <input
                                style={{ marginTop: 4, flexShrink: 0 }}
                                type="checkbox"
                                checked={recepcionComprobada}
                                onChange={(evento) => setRecepcionComprobada(
                                  evento.target.checked
                                )}
                              />
                              <span>
                                Confirmo que comprobé la recepción efectiva
                                del dinero en los registros de Skilly.
                              </span>
                            </label>

                            <button
                              type="button"
                              className="adm-accion"
                              style={{
                                justifySelf: 'start',
                                minHeight: 44,
                                padding: '11px 20px',
                              }}
                              onClick={verificarTransferencia}
                              disabled={
                                verificandoPago ||
                                !recepcionComprobada ||
                                !observacionVerificacion.trim()
                              }
                            >
                              {verificandoPago
                                ? 'Verificando...'
                                : 'Verificar transferencia'}
                            </button>
                          </div>
                        )}

                      {detallePago.pago.estado_pago === 'RETENIDO' &&
                        detallePago.pago.estado_verificacion === 'VERIFICADO' && (
                          <section
                            aria-label="Liberación administrativa del pago"
                            style={{
                              display: 'grid',
                              gap: 16,
                              margin: '20px 0',
                              padding: '20px',
                              border: '1px solid #d7e4dc',
                              borderRadius: 14,
                              background: 'var(--sk-fondo-secundario)',
                            }}
                          >
                            <h4 style={{ margin: 0 }}>Liberación del pago al profesional</h4>
                            <p style={{ margin: 0, lineHeight: 1.5 }}>
                              Pago retenido y verificado. Neto a liberar:{' '}
                              <strong>
                                {formatoMonto(
                                  detallePago.pago.monto_neto_profesional,
                                  detallePago.pago.moneda,
                                )}
                              </strong>
                              . Comisión de SKILLY:{' '}
                              {formatoMonto(
                                detallePago.pago.monto_comision,
                                detallePago.pago.moneda,
                              )}.
                            </p>
                            <label style={{ display: 'grid', gap: 9, fontWeight: 600 }}>
                              Observación administrativa (opcional)
                              <textarea
                                value={observacionLiberacion}
                                onChange={(evento) => setObservacionLiberacion(evento.target.value)}
                                rows={3}
                                placeholder="Indica una observación para el historial"
                                disabled={liberandoPago}
                                style={{
                                  width: '100%',
                                  minHeight: 90,
                                  padding: 12,
                                  border: '1px solid #b9d2c4',
                                  borderRadius: 10,
                                  font: 'inherit',
                                  boxSizing: 'border-box',
                                  resize: 'vertical',
                                }}
                              />
                            </label>
                            <button
                              type="button"
                              className="adm-accion"
                              onClick={liberarPagoProfesional}
                              disabled={liberandoPago || verificandoPago}
                              style={{
                                justifySelf: 'start',
                                minHeight: 44,
                                padding: '11px 20px',
                              }}
                            >
                              {liberandoPago
                                ? 'Registrando liberación...'
                                : 'Liberar pago al profesional'}
                            </button>
                          </section>
                        )}

                      {detallePago.pago.estado_pago === 'LIBERADO' && (
                        <div className="adm-aviso" role="status" style={{ margin: '18px 0' }}>
                          Pago liberado al profesional.
                          {detallePago.pago.fecha_liberacion && (
                            <span style={{ display: 'block', marginTop: 6 }}>
                              Fecha de liberación:{' '}
                              {new Date(detallePago.pago.fecha_liberacion).toLocaleString('es-CL')}
                            </span>
                          )}
                        </div>
                      )}

                      {avisoPago && detallePago.pago.estado_pago !== 'LIBERADO' && (
                        <div className="adm-aviso" role="status">
                          {avisoPago}
                        </div>
                      )}

                      {detallePago.pago.estado_pago === 'LIBERADO' && (
                        <RegistroAbonoAdministracion pago={detallePago.pago} />
                      )}
                      <GestionReversasPagoE3
                        pago={detallePago.pago}
                        alActualizar={() => {
                          void consultarDetallePago(detallePago.pago.id_pago)
                          void cargarPagos()
                        }}
                      />
                      <h4>Historial de estados</h4>
                      {detallePago.historial.length === 0 ? (
                        <p className="adm-vacio">
                          No existen cambios de estado registrados.
                        </p>
                      ) : (
                        <div className="adm-lista">
                          {detallePago.historial.map((evento) => (
                            <div
                              key={evento.id_historial_pago}
                              className="adm-item"
                            >
                              <span className="adm-item-cuerpo">
                                <strong>
                                  {evento.estado_anterior || 'INICIAL'}
                                  {' | '}
                                  {evento.estado_nuevo}
                                </strong>
                                <span>
                                  {evento.fecha_cambio
                                    ? new Date(
                                      evento.fecha_cambio,
                                    ).toLocaleString('es-CL')
                                    : 'Sin fecha'}
                                </span>
                                <span>
                                  {evento.observacion || 'Sin observaciones'}
                                </span>
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
                </VentanaAdministracion>
              )}
            </section>

            <section className="adm-panel" id={enMarketplace ? 'adm-gestion-marketplace' : 'adm-gestion-solicitudes'} tabIndex={-1} data-destino-navegacion hidden={vistaGestion === 'pagos'}>
              <div className="adm-panel-header">
                <div>
                  <span className="adm-eyebrow">BANDEJA ADMINISTRATIVA</span>
                  <h2>{enMarketplace ? 'Seguimiento del Marketplace' : 'Solicitudes empresariales'}</h2>
                </div>
                <button type="button" className="adm-secundario"
                  onClick={cargar} disabled={cargando}>
                  {cargando ? 'Consultando...' : '↻ Recargar bandeja'}
                </button>
              </div>

              <div className="adm-pestanas">
                {(enMarketplace ? [
                  ['todas', 'Todas'], ['rechazos', 'Rechazos por comunicar'], ['cerradas', 'Resueltas / cerradas'],
                ] : [
                  ['sin', 'Sin asignar'],
                  ['mias', 'Asignadas a mí'],
                  ['gestion', 'En gestión'],
                  ['cerradas', 'Resueltas / cerradas'],
                  ['todas', 'Todas'],
                ]).map(([clave, titulo]) => (
                  <button key={clave} type="button"
                    className={pestana === clave ? 'activa' : ''}
                    onClick={() => setPestana(clave)}>
                    {titulo}
                  </button>
                ))}
              </div>

              <input className="adm-busqueda" value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar empresa, servicio, objetivo o estado..."
                aria-label="Buscar solicitudes" />

              {visibles.length === 0 ? (
                <p className="adm-vacio">No hay solicitudes en esta vista.</p>
              ) : (
                <div className="sk-solicitudes-grid">
                  {visibles.map(item => <TarjetaSolicitud key={item.id_solicitud} numero={item.id_solicitud}
                    organizacion={item.empresa?.nombre_organizacion} servicio={item.servicio?.nombre}
                    estado={item.estado} coordinacion={item.estado_coordinacion} onDetalle={() => setSeleccion(item)} />)}
                </div>
              )}
            </section>

            {seleccion && (
              <VentanaAdministracion abierta titulo={`Solicitud empresarial #${seleccion.id_solicitud}`}
                bloqueado={asignando || proponiendo || confirmandoAsociacion || preparandoPrestacion || agendandoPrimeraReunion}
                onCerrar={() => setSeleccion(null)}>
              <section className="adm-panel adm-detalle">
                <div className="adm-panel-header">
                  <div>
                    <span className="adm-eyebrow">DETALLE EMPRESARIAL</span>
                    <h2>Solicitud #{seleccion.id_solicitud}</h2>
                  </div>
                  <button className="adm-secundario" type="button"
                    onClick={() => setSeleccion(null)}>Cerrar detalle</button>
                </div>
                <div className="adm-datos">
                  <div><small>Empresa</small><strong>{seleccion.empresa?.nombre_organizacion || 'No indicada'}</strong></div>
                  <div><small>Servicio</small><strong>{seleccion.servicio?.nombre || 'No indicado'}</strong></div>
                  <div><small>Precio de contratación</small><strong>{mostrarPrecio(seleccion.referencia_presupuesto)}</strong></div>
                  <div><small>Contacto</small><strong>{seleccion.contacto?.nombre || 'No indicado'}</strong></div>
                  <div><small>Correo</small><strong>{seleccion.contacto?.correo || 'No indicado'}</strong></div>
                  <div><small>Estado de solicitud</small><strong>{seleccion.estado}</strong></div>
                  {seleccion.estado_prestacion && <div><small>Prestación #{seleccion.id_prestacion}</small><strong>{seleccion.estado_prestacion}</strong></div>}
                  {seleccion.fecha_cierre && <div><small>Fecha de cierre</small><strong>{new Date(seleccion.fecha_cierre).toLocaleString('es-CL')}</strong></div>}
                  {coordinacion?.profesional_titular && <div><small>Profesional titular del servicio</small><strong>{coordinacion.profesional_titular}</strong></div>}
                  <div><small>Responsable administrativo</small><strong>{responsable(seleccion)?.correo || 'Sin asignar'}</strong></div>
                </div>
                {seleccion.marketplace && <section aria-label="Historial del Marketplace">
                  <h3>Historial del Marketplace</h3>
                  {errorCoordinacion && <p role="alert">{errorCoordinacion}</p>}
                  {!coordinacion && !errorCoordinacion && <p role="status">Consultando historial…</p>}
                  <ol className="adm-historial-solicitud">{coordinacion?.historial_marketplace?.map((evento, indice) =>
                    <li key={indice}><time dateTime={evento.fecha}>{new Date(evento.fecha).toLocaleString('es-CL')}</time>
                      <strong>{evento.accion.replaceAll('_', ' ')}</strong>
                      {evento.detalle && <span>{evento.detalle}</span>}
                      <small>{evento.responsable || 'Sin responsable individual registrado'}</small>
                    </li>)}</ol>
                </section>}
                <GestionSolicitud directa={seleccion.marketplace}>
                <section className="adm-coordinacion">
                  <h3>Coordinación y contratación</h3>
                  <p>Consulta administrativa del avance de esta solicitud.</p>

                  {cargandoCoordinacion && (
                    <p>Consultando coordinación...</p>
                  )}

                  {errorCoordinacion && (
                    <p role="alert">
                      No se pudo consultar la coordinación: {errorCoordinacion}
                    </p>
                  )}

                  {coordinacion && (
                    <>
                      <div className="adm-datos">
                        <div>
                          <small>Profesionales asociados</small>
                          <strong>{coordinacion.asociaciones?.length ?? 0}</strong>
                        </div>
                        <div>
                          <small>Reservas registradas</small>
                          <strong>{coordinacion.reservas?.length ?? 0}</strong>
                        </div>
                        <div>
                          <small>Reuniones registradas</small>
                          <strong>{coordinacion.reuniones?.length ?? 0}</strong>
                        </div>
                        <div>
                          <small>Eventos de coordinación</small>
                          <strong>{coordinacion.historial_coordinacion?.length ?? 0}</strong>
                        </div>
                        <div>
                          <small>Prestación</small>
                          <strong>
                            {coordinacion.prestacion?.estado || 'No preparada'}
                          </strong>
                        </div>
                      </div>


                      {esResponsable && gestion === 'PROPONER' && (
                          <button
                            type="button"
                            className="adm-accion"
                            disabled={proponiendo}
                            onClick={proponerAsociacion}
                          >
                            {proponiendo
                              ? 'Registrando propuesta...'
                              : 'Proponer asociación'}
                          </button>
                        )}

                      {seleccion.estado === 'PENDIENTE_PROFESIONAL' && <p>En espera de la decisión del profesional titular.</p>}
                      {(coordinacion.asociaciones ?? []).map(
                        (asociacion, indice) => (
                          <div key={indice}>
                            {asociacion.decision_directa?.RETIRAR_SOLICITUD ? <div>
                              {asociacion.decision_directa.ACEPTAR_SOLICITUD && <p>El profesional titular aceptó la solicitud.</p>}
                              <p>La organización retiró la solicitud antes de la contratación.</p>
                            </div> : <p>
                              {asociacion.tipo_asociacion === 'DIRECTA' ? 'Decisión del profesional titular:' : 'Asociación histórica:'}
                              {' '}{asociacion.estado}
                            </p>}
                            {asociacion.decision_directa?.RECHAZAR_SOLICITUD && <div>
                              <p>Motivo interno · {asociacion.decision_directa.RECHAZAR_SOLICITUD.motivo}</p>
                              <p>{asociacion.decision_directa.RECHAZAR_SOLICITUD.observacion}</p>
                              {esResponsable && gestion === 'COMUNICAR_RECHAZO' && <form onSubmit={async e => {
                                e.preventDefault()
                                const texto = new FormData(e.currentTarget).get('texto')
                                if (!window.confirm('¿Publicar esta comunicación en el seguimiento privado de la organización?')) return
                                try {
                                  await accionContrato(`/api/coordinacion/administracion/solicitudes/${seleccion.id_solicitud}/comunicar-rechazo/`, { texto })
                                  setAviso('Rechazo comunicado a la organización.')
                                  await cargar()
                                } catch (error) { setErrorCoordinacion(error.message) }
                              }}>
                                <label>Comunicación oficial<textarea name="texto" required maxLength={2000} /></label>
                                <button className="adm-accion">Comunicar rechazo a organización</button>
                              </form>}
                              {asociacion.decision_directa.COMUNICAR_RECHAZO && <p>Comunicación publicada · {asociacion.decision_directa.COMUNICAR_RECHAZO.texto}</p>}
                            </div>}
                            {esResponsable && gestion === 'PREPARAR' && (
                                <button
                                  type="button"
                                  className="adm-accion"
                                  disabled={preparandoPrestacion}
                                  onClick={() => prepararPrestacion(
                                    asociacion.profesional?.id_profesional,
                                  )}
                                >
                                  {preparandoPrestacion
                                    ? 'Preparando...'
                                    : 'Preparar prestación'}
                                </button>
                              )}
                            {esResponsable && gestion === 'CONFIRMAR' && (
                                <button
                                  type="button"
                                  className="adm-accion"
                                  disabled={confirmandoAsociacion}
                                  onClick={() => confirmarAsociacion(
                                    asociacion.profesional?.id_profesional,
                                  )}
                                >
                                  {confirmandoAsociacion
                                    ? 'Confirmando...'
                                    : 'Confirmar asociación'}
                                </button>
                              )}
                          </div>
                        ),
                      )}


                      {!seleccion.marketplace && coordinacion.historial_coordinacion?.length > 0 && (
                        <details>
                          <summary>Movimientos registrados</summary>
                          <ul>
                            {(coordinacion.historial_coordinacion ?? []).map(h =>
                              <li key={h.id_coordinacion}>{h.detalle} · {new Date(h.fecha_registro).toLocaleString('es-CL')}</li>)}
                          </ul>
                        </details>
                      )}
                      {coordinacion.prestacion && (esResponsable || coordinacion.prestacion.condiciones_comunicadas) && (
                        <ComunicarCondicionesAdministracion
                          key={coordinacion.prestacion.id_prestacion}
                          idSolicitud={seleccion.id_solicitud}
                          prestacion={coordinacion.prestacion}
                          onRegistrado={(prestacionActualizada) => {
                            // Aplica la prestación actualizada solo si el panel conserva ese expediente seleccionado.
                            setCoordinacion((anterior) =>
                              anterior?.prestacion?.id_prestacion ===
                              prestacionActualizada.id_prestacion
                                ? {
                                    ...anterior,
                                    prestacion: prestacionActualizada,
                                  }
                                : anterior
                            )
                          }}
                        />
                      )}

                      {coordinacion.prestacion?.estado ===
                        'PENDIENTE_CONTRATACION' && (
                          <div className="adm-detalle-pago">
                            <h4>Estado del agendamiento inicial</h4>

                            {(coordinacion.reservas ?? []).some(
                              (reserva) =>
                                reserva.estado === 'ACTIVA' &&
                                reserva.disponibilidad?.estado === 'RESERVADA'
                            ) ? (
                              <p>
                                Existe una reserva activa. Antes de agendar
                                la primera reunión debe confirmarse que
                                el pago de esta prestación esté RETENIDO.
                                El backend verificará también el horario
                                y las demás condiciones.
                              </p>
                            ) : (
                              <p>
                                La primera reunión no puede agendarse
                                todavía. Se requiere pago verificado y
                                retenido, con reserva ACTIVA y horario
                                RESERVADA.
                              </p>
                            )}
                          </div>
                        )}

                      {coordinacion.prestacion?.estado === 'CONTRATADA' && (
                        <div className="adm-detalle-pago">
                          <h4>Contratación confirmada</h4>
                          <p>
                            La prestación figura CONTRATADA.
                            Revisa las reuniones registradas para consultar
                            su agendamiento.
                          </p>
                        </div>
                      )}


                      {coordinacion.prestacion?.estado ===
                        'PENDIENTE_CONTRATACION' &&
                        esResponsable && pagos.some((pago) =>
                          Number(pago.id_prestacion) ===
                            Number(coordinacion.prestacion.id_prestacion) &&
                          pago.estado_pago === 'RETENIDO' &&
                          pago.estado_verificacion === 'VERIFICADO'
                        ) &&
                        (coordinacion.reservas ?? []).some(
                          (reserva) =>
                            reserva.estado === 'ACTIVA' &&
                            reserva.disponibilidad?.estado === 'RESERVADA'
                        ) &&
                        !(coordinacion.reuniones ?? []).some(
                          (reunion) => reunion.estado === 'AGENDADA'
                        ) && (
                          <button
                            type="button"
                            className="adm-accion"
                            disabled={agendandoPrimeraReunion}
                            onClick={agendarPrimeraReunion}
                          >
                            {agendandoPrimeraReunion
                              ? 'Agendando primera reunión...'
                              : 'Agendar primera reunión'}
                          </button>
                        )}

                      {(coordinacion.reservas ?? []).map((reserva) => (
                        <p key={reserva.id_reserva}>
                          Reserva #{reserva.id_reserva}:
                          {' '}{reserva.estado}
                          {reserva.disponibilidad && ` · ${reserva.disponibilidad.fecha} · ${reserva.disponibilidad.hora_inicio}–${reserva.disponibilidad.hora_fin}`}
                        </p>
                      ))}

                      {!coordinacion.prestacion && (
                        <p className="adm-nota">
                          La solicitud todavía no posee una prestación
                          preparada. No hay contratación confirmada.
                        </p>
                      )}
                    </>
                  )}
                </section>

                <h3>Objetivo</h3>
                <p>{seleccion.objetivo}</p>
                <h3>Necesidad empresarial</h3>
                <p>{seleccion.descripcion_necesidad}</p>
                {coordinacion?.prestacion?.id_prestacion != null &&
                  ['CONTRATADA', 'POSTERGADA'].includes(coordinacion.prestacion.estado) && (
                    <AgendaPrestacionAdministracionE3
                      key={coordinacion.prestacion.id_prestacion}
                      idPrestacion={coordinacion.prestacion.id_prestacion}
                      estadoPrestacion={coordinacion.prestacion.estado}
                      onActualizado={async () => {
                        const actualizado = await obtenerJson(
                          `/coordinacion/administracion/solicitudes/${seleccion.id_solicitud}/coordinacion/`,
                        )
                        setCoordinacion(actualizado)
                      }}
                    />
                )}
                {coordinacion?.prestacion?.id_prestacion != null && (
                  <section
                    aria-label="Seguimiento del servicio"
                    style={{
                      marginTop: 24,
                      padding: '18px 20px',
                      border: '1px solid var(--sk-borde)',
                      borderRadius: 16,
                      background: 'var(--sk-fondo-secundario)',
                    }}
                  >
                    <h3 style={{ marginTop: 0 }}>Seguimiento del servicio</h3>
                    {coordinacion.prestacion.estado === 'PENDIENTE_CONTRATACION' ? (
                      <p style={{ marginBottom: 0, color: '#596e64' }}>
                        La prestación está preparada, pero todavía no contratada.
                        El seguimiento de avances se habilitará después de
                        confirmar el pago y la primera reunión.
                      </p>
                    ) : (
                      <SeguimientoPrestacionAdministracion
                        key={coordinacion.prestacion.id_prestacion}
                        idPrestacion={coordinacion.prestacion.id_prestacion}
                        estadoPrestacion={coordinacion.prestacion.estado}
                      />
                    )}
                  </section>
                )}
                {gestion && !seleccion.asignacion_actual && (
                    <div className="adm-nota">
                      <h4>Responsable de la solicitud</h4>
                      <p>Asume la gestión de este expediente para continuar.</p>
                      <button type="button" className="adm-accion" disabled={asignando}
                        onClick={() => autoasignar(seleccion)}>
                        {asignando ? 'Asignando...' : 'Asignarme esta solicitud'}
                      </button>
                    </div>
                  )}
                </GestionSolicitud>
              </section>
              </VentanaAdministracion>
            )}
          </>
        )}
      </main>
    </div>
  )
}

export default Administracion
