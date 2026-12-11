import { formatoMonetario as formatoDinero } from './precios.mjs'
import { camposPrecio, mostrarPrecio } from './precios.mjs'
import { mensajeApi as obtenerMensaje, mensajeExcepcion, resultadoIncierto } from './mensajesApi.mjs'

import { useEffect, useRef, useState } from 'react'
import { useModoDemostracion } from './relojDemo.mjs'
import AvisoPoliticaCancelacionE3 from './AvisoPoliticaCancelacionE3.jsx'
import { mostrarAvisoPolitica, mostrarBloquePolitica, claveAvisoPolitica } from './avisoPoliticaCancelacionE3.mjs'
import CuentaReceptoraOrganizacion from './CuentaReceptoraOrganizacion.jsx'
import './CuentaReceptoraOrganizacion.css'

const estiloCampo = {
  width: '100%',
  padding: '13px',
  border: '1px solid var(--sk-borde)',
  borderRadius: '10px',
  boxSizing: 'border-box',
}

const estiloBoton = {
  padding: '13px 18px',
  border: 'none',
  borderRadius: '10px',
  background: 'var(--sk-primario)',
  color: '#fff',
  fontWeight: 700,
  cursor: 'pointer',
}



/**
 * Presenta la fecha en la zona local del navegador, conservando valores inválidos.
 * @param {string|null} valor Fecha o marca temporal recibida.
 * @returns {string} Fecha y hora, valor original inválido o «No registrada».
 */
function formatoFecha(valor) {
  if (!valor) return 'No registrada'

  const fecha = new Date(valor)

  if (Number.isNaN(fecha.getTime())) {
    return String(valor)
  }

  return fecha.toLocaleString('es-CL', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

/**
 * Envía el token por POST a la ventana de integración tras validar el destino HTTPS del proveedor.
 * @param {Object} datos URL, identificador del intento y token de integración.
 * @param {Window} ventana Ventana preparada durante la acción de la organización.
 * @throws {Error} Si falta el token o el destino no es el origen de integración permitido.
 */
function abrirWebpay(datos, ventana) {
  if (typeof datos.url !== 'string' || typeof datos.token !== 'string' || !datos.token) {
    throw new Error(resultadoIncierto)
  }
  const destino = new URL(datos.url)
  if (destino.protocol !== 'https:' || destino.origin !== 'https://webpay3gint.transbank.cl' || destino.username || destino.password) {
    throw new Error(resultadoIncierto)
  }
  // La credencial viaja en el cuerpo del formulario para que no figure en la URL de navegación.
  ventana.name = 'skilly_webpay_' + datos.id_intento
  ventana.opener = null
  const formulario = ventana.document.createElement('form')
  formulario.method = 'POST'; formulario.action = destino.toString()
  const campo = ventana.document.createElement('input')
  campo.type = 'hidden'; campo.name = 'token_ws'; campo.value = datos.token
  formulario.appendChild(campo); ventana.document.body.appendChild(formulario)
  formulario.submit()
}

/**
 * Solicita al servidor una consulta o la continuación de un intento concreto de Webpay.
 * @param {string} referencia Referencia privada de seguimiento.
 * @param {boolean} [continuar] Solicita continuar un intento recuperable.
 * @param {AbortSignal} [signal] Control de cancelación de la consulta.
 * @param {number} [idIntento] Intento al que pertenece la operación.
 * @returns {Promise<Object>} Estado conciliado e indicaciones de continuación.
 * @throws {Error} Si la sesión CSRF o la respuesta del servidor impiden la operación.
 */
async function revisarIntento(referencia, continuar = false, signal, idIntento) {
  const csrf = await fetch('/api/acceso/csrf/', { cache: 'no-store', signal })
  const { csrfToken } = await csrf.json()
  if (!csrf.ok || !csrfToken) throw new Error('Actualiza el seguimiento antes de consultar.')
  const r = await fetch(`/api/pagos/empresa/${encodeURIComponent(referencia)}/webpay/estado/`, {
    method: 'POST', signal, headers: { 'X-CSRFToken': csrfToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ accion: continuar ? 'CONTINUAR' : 'CONSULTAR', id_intento: idIntento }),
  })
  const datos = await r.json()
  if (!r.ok) throw new Error(obtenerMensaje(datos, r.status))
  return datos
}

/**
 * Describe el estado registrado, distinguiendo operaciones de integración y simuladas.
 * @param {string} estado Estado de pago recibido del servidor.
 * @returns {string} Descripción para la organización.
 */
function descripcionPago(estado) {
  switch (estado) {
    case 'RETENIDO':
      return 'El pago está retenido por SKILLY y todavía no ha sido liberado al profesional.'

    case 'REVERSA_SIMULADA':
      return 'SIMULACIÓN ACADÉMICA: se registró una devolución de prueba. No representa una transferencia ni un reembolso bancario real.'

    case 'LIBERADO':
      return 'El pago figura como liberado en SKILLY.'

    case 'PENDIENTE_WEBPAY':
      return 'Webpay inició el intento. Aún no hay una retención confirmada.'

    case 'RETENIDO_REVISION_AGENDA':
      return 'Webpay confirmó pago de integración; SKILLY debe regularizar el horario antes de continuar.'

    case 'WEBPAY_RECHAZADO':
      return 'Transbank rechazó el intento de pago.'
    case 'WEBPAY_ABANDONADO':
      return 'El intento de integración caducó sin autorización. Puedes iniciar otro con la misma prestación.'
    case 'WEBPAY_ANULADO':
      return 'El intento fue anulado en Webpay.'

    case 'WEBPAY_REVISION_MANUAL':
      return 'La respuesta de Webpay requiere conciliación antes de continuar.'

    case 'PENDIENTE_VERIFICACION':
      return 'La transferencia fue informada. SKILLY debe verificarla antes de confirmar la contratación.'

    default:
      return 'Este es el estado actual registrado por SKILLY.'
  }
}

/**
 * Reinicia el estado interno del pago cuando cambia la referencia empresarial.
 * @param {Object} props Propiedades del seguimiento.
 * @param {string} props.referencia Referencia privada de la solicitud.
 * @param {Object} props.prestacion Prestación con estado y condiciones comunicadas.
 * @returns {import('react').ReactElement} Panel de pago asociado a esa referencia.
 */
export default function PagoEmpresaSeguimiento({
  referencia,
  prestacion, precio, servicio,
}) {
  return <PagoEmpresa key={referencia} servicio={servicio} referencia={referencia} prestacion={prestacion} precio={precio} />
}

/**
 * Consulta pago, política y cuenta receptora para la referencia empresarial.
 * Separa cerrar el aviso de política de registrar su aceptación expresa.
 * @param {Object} props Propiedades del panel.
 * @param {string} props.referencia Referencia privada para las consultas y escrituras.
 * @param {Object} props.prestacion Estado y condiciones que habilitan el formulario.
 * @returns {import('react').ReactElement} Estado de pago y operaciones disponibles.
 */
function PagoEmpresa({ referencia, prestacion, precio, servicio }) {
  const [pago, setPago] = useState(null)
  const [sinPago, setSinPago] = useState(false)
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const ventanaWebpay = useRef(null)
  const [idIntento, setIdIntento] = useState(null)
  const [puedeContinuar, setPuedeContinuar] = useState(false)
  const [aviso, setAviso] = useState('')
  const [revision, setRevision] = useState(0)
  const [politica, setPolitica] = useState(null)
  const [politicaError, setPoliticaError] = useState('')
  const [acepto, setAcepto] = useState(false)
  const [aceptando, setAceptando] = useState(false)
  const [resolucionCancelacion, setResolucionCancelacion] = useState(null)
  const [claveAvisoCerrado, setClaveAvisoCerrado] = useState('')
  const [claveAvisoAbierto, setClaveAvisoAbierto] = useState('')


  const [comprobante, setComprobante] = useState(null)
  const modoDemostracion = useModoDemostracion()
  const [metodoSeleccionado, setMetodoElegido] = useState('TRANSFERENCIA')
  const extranjera = camposPrecio(precio).moneda !== 'CLP'
  const metodoElegido = extranjera ? 'TRANSFERENCIA' : metodoSeleccionado
  const [referenciaTransaccion, setReferenciaTransaccion] =
    useState('')
  const [consultaCuenta, setConsultaCuenta] = useState(null)

  const condicionesComunicadas =
    prestacion?.condiciones_comunicadas === true ||
    (typeof prestacion?.condiciones_comunicadas === 'string' &&
      prestacion.condiciones_comunicadas.trim().length > 0)

  const pendienteContratacion =
    prestacion?.estado === 'PENDIENTE_CONTRATACION'

  const habilitarFormulario =
    (!extranjera || modoDemostracion) && sinPago &&
    condicionesComunicadas &&
    pendienteContratacion

  const clavePolitica = politica?.version ? claveAvisoPolitica(referencia, politica.version) : ''
  const avisoPoliticaVisible = mostrarAvisoPolitica({ referencia, habilitarFormulario, cargando, politica }) &&
    (claveAvisoCerrado !== clavePolitica || claveAvisoAbierto === clavePolitica)
  const consultarCuenta = Boolean(referencia && habilitarFormulario && !cargando && metodoElegido === 'TRANSFERENCIA')
  const cuentaConsultada = consultaCuenta?.revision === revision
  const cuentaReceptora = consultarCuenta && cuentaConsultada ? consultaCuenta.cuenta : null
  const avisoBancario = consultarCuenta && cuentaConsultada ? consultaCuenta.mensaje : ''
  const cargandoCuenta = consultarCuenta && !cuentaConsultada

  /**
   * Recuerda el cierre del aviso para esta referencia y versión durante el montaje.
   * No registra por sí mismo la aceptación de la política.
   * @returns {void}
   */
  function cerrarAvisoPolitica() { setClaveAvisoCerrado(clavePolitica); setClaveAvisoAbierto('') }
  /**
   * Cambia el método elegido e invalida la consulta previa de cuenta receptora.
   * @param {string} metodo Método seleccionado por la organización.
   * @returns {void}
   */
  function elegirMetodo(metodo) { setMetodoElegido(metodo); setConsultaCuenta(null) }
  /**
   * Descarta los datos consultados y solicita una nueva lectura mediante la revisión.
   * @returns {void}
   */
  function actualizarPago() {
    setCargando(true); setError(''); setPago(null); setSinPago(false)
    setPolitica(null); setPoliticaError(''); setAcepto(false); setConsultaCuenta(null)
    setRevision(actual => actual + 1)
  }

  useEffect(() => {
    // Lee la política vinculada a la referencia de la prestación.
    if (!referencia) return undefined
    const controller = new AbortController()
    fetch(`/api/seguimiento/empresa/${encodeURIComponent(referencia)}/politica-cancelacion/`, {
      credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
    }).then(async r => {
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(obtenerMensaje(d,r.status))
      return d
    }).then(d => { if (!controller.signal.aborted) setPolitica(d) })
      .catch(e => { if (!controller.signal.aborted) setPoliticaError(mensajeExcepcion(e, 'No se consultó la política.')) })
    return () => controller.abort()
  }, [referencia, revision])

  useEffect(() => {
    // Consulta el estado de cancelación que puede limitar las opciones de pago.
    if (!referencia) return undefined
    const controller = new AbortController()
    fetch(`/api/seguimiento/empresa/${encodeURIComponent(referencia)}/cancelaciones/estado/`, {
      credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
    }).then(r => r.ok ? r.json() : Promise.resolve({}))
      .then(d => { if (!controller.signal.aborted) setResolucionCancelacion(d.expediente || null) })
      .catch(() => {})
    return () => controller.abort()
  }, [referencia, revision])

  /**
   * Registra la aceptación expresa de la versión visible y exige su confirmación.
   * Los fallos se muestran junto a la política y el bloqueo se libera al terminar.
   * @returns {Promise<void>} Finalización del registro de aceptación.
   */
  async function aceptarPolitica() {
    if (!politica?.version || aceptando || !acepto) return
    setAceptando(true); setPoliticaError('')
    try {
      const csrfRespuesta = await fetch('/api/acceso/csrf/', {
        credentials:'same-origin', cache:'no-store', headers:{Accept:'application/json'},
      })
      const token = await csrfRespuesta.json().catch(() => ({}))
      if (!csrfRespuesta.ok || !token.csrfToken) throw new Error('No se obtuvo el token CSRF.')
      const r = await fetch(`/api/seguimiento/empresa/${encodeURIComponent(referencia)}/politica-cancelacion/`, {
        method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRFToken':token.csrfToken},
        body:JSON.stringify({acepto:true,version:politica.version,version_condiciones:politica.version_condiciones}),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(obtenerMensaje(d,r.status))
      if (d.aceptada !== true) throw new Error('No se confirmó la aceptación. Consulta el estado antes de continuar.')
      setPolitica(d); setAcepto(false); cerrarAvisoPolitica()
    } catch(e) { setPoliticaError(mensajeExcepcion(e, 'No se pudo registrar la aceptación.')) }
    finally { setAceptando(false) }
  }

  useEffect(() => {
    // Vincula la consulta de pago a la referencia y cancela respuestas anteriores.
    if (!referencia) return undefined

    const controlador = new AbortController()

    /**
     * Distingue el 404 de pago inexistente de otros errores de consulta.
     * Comprueba identificador y estado antes de mostrar el pago; ignora respuestas canceladas.
     * @returns {Promise<void>} Finalización de la consulta con errores visibles.
     */
    async function consultarPago() {
      try {
        const respuesta = await fetch(
          `/api/pagos/empresa/${encodeURIComponent(referencia)}/estado/`,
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

        const pagoNoExiste =
          respuesta.status === 404 &&
          typeof datos.mensaje === 'string' &&
          datos.mensaje.toLowerCase().includes(
            'no existe un pago',
          )

        if (pagoNoExiste) {
          if (!controlador.signal.aborted) {
            setSinPago(true)
          }
          return
        }

        if (!respuesta.ok) {
          throw new Error(
            obtenerMensaje(datos, respuesta.status),
          )
        }

        if (
          !datos.id_pago ||
          typeof datos.estado_pago !== 'string'
        ) {
          throw new Error(
            'La API devolvió información de pago incompleta.',
          )
        }

        if (!controlador.signal.aborted) {
          setPago(datos)
        }
      } catch (fallo) {
        if (!controlador.signal.aborted) {
          setError(
            mensajeExcepcion(fallo, 'No fue posible consultar el pago.'),
          )
        }
      } finally {
        if (!controlador.signal.aborted) {
          setCargando(false)
        }
      }
    }

    void consultarPago()

    return () => controlador.abort()
  }, [referencia, revision])

  useEffect(() => {
    // Consulta la cuenta receptora cuando está habilitada la transferencia.
    if (!referencia || !habilitarFormulario || cargando || metodoElegido !== 'TRANSFERENCIA') {
      return undefined
    }
    const controlador = new AbortController()
    fetch(`/api/pagos/empresa/${encodeURIComponent(referencia)}/transferencia/disponibilidad/`, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: controlador.signal,
    })
      .then(async (respuesta) => {
        const datos = await respuesta.json().catch(() => ({}))
        if (!respuesta.ok) throw new Error(obtenerMensaje(datos, respuesta.status))
        return datos
      })
      .then((datos) => {
        // Aplica la cuenta devuelta solo si la consulta corresponde a la revisión activa.
        if (controlador.signal.aborted) return
        if (datos.disponible && datos.cuenta) {
          setConsultaCuenta({ revision, cuenta: datos.cuenta, mensaje: '' })
        } else {
          setConsultaCuenta({ revision, cuenta: null, mensaje: datos.mensaje || 'Transferencia no disponible.' })
        }
      })
      .catch((fallo) => {
        if (!controlador.signal.aborted) {
          setConsultaCuenta({ revision, cuenta: null, mensaje: mensajeExcepcion(fallo, 'No fue posible consultar la cuenta receptora.') })
        }
      })
    return () => controlador.abort()
  }, [referencia, habilitarFormulario, cargando, revision, metodoElegido])

  // La pestaña se abre durante el clic. Transbank solo admite presentar el token una vez.
  /**
   * Prepara una ventana desde la interacción del usuario y evita duplicar un intento ya abierto.
   * @param {boolean} [recuperar] Indica que se está intentando recuperar una sesión previa.
   * @returns {?Window} Ventana utilizable o null si no debe abrirse otra.
   */
  function prepararVentana(recuperar = false) {
    if (recuperar && idIntento && !puedeContinuar) {
      const anterior = ventanaWebpay.current?.id === idIntento && !ventanaWebpay.current.ventana.closed ? ventanaWebpay.current.ventana
        : window.open('', 'skilly_webpay_' + idIntento)
      if (anterior) {
        try {
          if (anterior.location.href === 'about:blank') anterior.close()
          else anterior.focus()
        } catch {
          anterior.focus()
          ventanaWebpay.current = { id: idIntento, ventana: anterior }
        }
      }
      if (!anterior || anterior.closed) {
        setIdIntento(null)
        setAviso('No encontramos la pestaña original. Si sigue abierta, continúa allí. Si la cerraste, SKILLY verificará el vencimiento antes de habilitar otro intento.')
      }
      return null
    }
    const nueva = window.open('about:blank', '_blank')
    if (!nueva) setError('Permite abrir la pestaña de Webpay y vuelve a pulsar el botón.')
    return nueva
  }

  /**
   * Sincroniza el estado del intento y solo abre el formulario cuando se solicita continuar.
   * @param {boolean} [continuar] Petición expresa de continuar el intento.
   * @returns {Promise<void>} Actualización del estado del pago o aviso de conciliación.
   */
  async function consultarWebpay(continuar = false) {
    if (guardando) return
    const ventana = continuar === true ? prepararVentana(true) : null
    if (continuar === true && !ventana) return
    setGuardando(true)
    setError('')
    setAviso('')
    try {
      setPuedeContinuar(false)
      const datos = await revisarIntento(referencia, continuar === true, undefined, idIntento)
      if (datos.url && ventana) {
        abrirWebpay(datos, ventana)
        ventanaWebpay.current = { id: datos.id_intento, ventana }
        setIdIntento(datos.id_intento)
        return
      }
      ventana?.close()
      setIdIntento(datos.id_intento ?? null)
      setPuedeContinuar(datos.puede_continuar === true)
      setAviso(datos.mensaje)
      if (datos.estado_pago !== pago?.estado_pago) actualizarPago()
    } catch (fallo) {
      ventana?.close()
      setError(mensajeExcepcion(fallo, 'No se pudo consultar el intento. Puedes volver a intentarlo.'))
    } finally {
      setGuardando(false)
    }
  }

  useEffect(() => {
    /**
     * Revalida el pago si el navegador recuperó una página conservada en memoria.
     * @param {PageTransitionEvent} evento Evento pageshow del seguimiento.
     */
    function alVolver(evento) {
      if (evento.persisted) {
        setGuardando(false)
        actualizarPago()
      }
    }
    window.addEventListener('pageshow', alVolver)
    return () => window.removeEventListener('pageshow', alVolver)
  }, [])

  const pendienteWebpay = pago?.proveedor_pago === 'TRANSBANK_INTEGRACION' && pago.estado_pago === 'PENDIENTE_WEBPAY'
  const idPendiente = pendienteWebpay ? pago.id_pago : null
  useEffect(() => {
    if (!idPendiente) return undefined
    const controlador = new AbortController()
    let enCurso = false
    /**
     * Evita consultas simultáneas y evita sondear pestañas ocultas tras la primera lectura.
     * @param {boolean} [inicial] Permite la sincronización inicial con el proveedor a través de Django.
     * @returns {Promise<void>} Finalización de la consulta y actualización del estado visible.
     */
    async function sincronizar(inicial = false) {
      if (enCurso || (document.hidden && inicial !== true)) return
      enCurso = true
      try {
        const datos = await revisarIntento(referencia, false, controlador.signal)
        if (controlador.signal.aborted) return
        setIdIntento(datos.id_intento ?? null)
        setPuedeContinuar(datos.puede_continuar === true)
        setAviso(datos.mensaje)
        if (datos.estado_pago !== 'PENDIENTE_WEBPAY') actualizarPago()
      } catch {
        if (!controlador.signal.aborted) {
          setIdIntento(null)
          setPuedeContinuar(false)
          setAviso('No se pudo verificar el intento con Transbank. Puedes consultar otra vez.')
        }
      } finally {
        enCurso = false
      }
    }
    void sincronizar(true)
    window.addEventListener('focus', sincronizar)
    const intervalo = window.setInterval(sincronizar, 60000)
    return () => {
      controlador.abort()
      window.clearInterval(intervalo)
      window.removeEventListener('focus', sincronizar)
    }
  }, [referencia, idPendiente])

  /**
   * Inicia la integración para un pago local elegible tras comprobar la referencia y el
   * consentimiento visible.
   * @returns {Promise<void>} Preparación del formulario de integración o aviso de la condición pendiente.
   */
  async function iniciarWebpay() {
    if (extranjera) return
    if (guardando || cargando || !referencia) return
    if (!politica?.aceptada) { setError('Debes aceptar la política de cancelación antes de iniciar Webpay.'); return }
    const ventana = prepararVentana()
    if (!ventana) return
    setGuardando(true); setError(''); setAviso('')
    try {
      const csrfRespuesta = await fetch('/api/acceso/csrf/', {
        credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' },
      })
      const csrf = await csrfRespuesta.json().catch(() => ({}))
      if (!csrfRespuesta.ok || !csrf.csrfToken) throw new Error('No se obtuvo token CSRF.')
      const respuesta = await fetch(
        `/api/pagos/empresa/${encodeURIComponent(referencia)}/webpay/iniciar/`, {
          method: 'POST', credentials: 'same-origin',
          headers: { Accept: 'application/json', 'X-CSRFToken': csrf.csrfToken, 'Content-Type': 'application/json' },
          body: JSON.stringify({ preparar: true }),
        },
      )
      const datos = await respuesta.json().catch(() => ({}))
      if (!respuesta.ok) throw new Error(obtenerMensaje(datos, respuesta.status, { incierto: true }))
      const entrega = await revisarIntento(referencia, true, undefined, datos.id_intento)
      if (!entrega.url) throw new Error(entrega.mensaje || resultadoIncierto)
      abrirWebpay(entrega, ventana)
      ventanaWebpay.current = { id: entrega.id_intento, ventana }
      setIdIntento(entrega.id_intento)
      actualizarPago()
    } catch (fallo) {
      ventana.close()
      actualizarPago()
      setError(mensajeExcepcion(fallo, resultadoIncierto, { incierto: true }))
    } finally {
      setGuardando(false)
    }
  }

  /**
   * Valida referencia y comprobante antes de informar una transferencia pendiente.
   * Envía el archivo y la cuenta receptora en multipart, y exige un identificador de pago
   * para actualizar la vista. La verificación administrativa se realiza por separado.
   * @param {import('react').FormEvent<HTMLFormElement>} evento Envío del formulario.
   * @returns {Promise<void>} Finalización del registro con errores visibles.
   */
  async function informarTransferencia(evento) {
    evento.preventDefault()

    if (
      guardando ||
      cargando ||
      !habilitarFormulario ||
      !cuentaReceptora
    ) {
      return
    }

    if (!politica?.aceptada && !politica?.contrato_previo) { setError('Debes aceptar la política de cancelación antes de informar la transferencia.'); return }
    const textoReferencia = referenciaTransaccion.trim()

    if (!comprobante) {
      setError('Debes adjuntar tu comprobante PDF, JPG o PNG.')
      return
    }
    if (comprobante.size > 5 * 1024 * 1024 || comprobante.size === 0) {
      setError('El comprobante debe tener contenido y pesar como máximo 5 MB.')
      return
    }
    if (!/\.(pdf|jpe?g|png)$/i.test(comprobante.name)) {
      setError('Formato no permitido. Adjunta PDF, JPG o PNG.')
      return
    }

    if (textoReferencia.length > 255) {
      setError(
        'La referencia de transacción supera los 255 caracteres.',
      )
      return
    }

    setGuardando(true)
    setError('')
    setAviso('')

    try {
      const respuestaCsrf = await fetch(
        '/api/acceso/csrf/',
        {
          method: 'GET',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: {
            Accept: 'application/json',
          },
        },
      )

      const datosCsrf = await respuestaCsrf
        .json()
        .catch(() => ({}))

      if (
        !respuestaCsrf.ok ||
        !datosCsrf.csrfToken
      ) {
        throw new Error(
          'No se pudo obtener el token de seguridad CSRF.',
        )
      }

      const datosEnvio = new FormData()
      datosEnvio.append('metodo_pago', 'TRANSFERENCIA')
      datosEnvio.append('comprobante_transferencia', comprobante)
      datosEnvio.append('id_cuenta_receptora', String(cuentaReceptora.id_cuenta))
      if (textoReferencia) {
        datosEnvio.append('referencia_transaccion', textoReferencia)
      }

      const respuesta = await fetch(
        `/api/pagos/empresa/${encodeURIComponent(referencia)}/transferencia/`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            Accept: 'application/json',
            'X-CSRFToken': datosCsrf.csrfToken,
          },
          body: datosEnvio,
        },
      )

      const datos = await respuesta
        .json()
        .catch(() => ({}))

      if (!respuesta.ok) {
        throw new Error(
          obtenerMensaje(datos, respuesta.status, { incierto: true }),
        )
      }

      if (!datos.pago?.id_pago) {
        throw new Error(
          'No se pudo confirmar la respuesta del servidor. Consulta el estado del pago antes de intentar nuevamente.',
        )
      }

      setPago(datos.pago)
      setSinPago(false)
      setComprobante(null)
      setReferenciaTransaccion('')

      setAviso(
        datos.mensaje ||
        'La transferencia quedó informada a SKILLY.',
      )
    } catch (fallo) {
      setError(
        mensajeExcepcion(fallo, resultadoIncierto, { incierto: true }),
      )
    } finally {
      setGuardando(false)
    }
  }

  return (
    <section className="sg-tarjeta sg-panel-prestacion">
      <span className="sg-etiqueta">
        PAGO EMPRESARIAL
      </span>

      <h2>Estado del pago</h2>

      {precio && <p>Precio de contratación: <strong>{mostrarPrecio(precio)}</strong></p>}
      {extranjera && <p>Esta moneda admite comprobantes ficticios en la demostración ES4. Webpay solo admite pesos chilenos.</p>}
      <p>{extranjera ? 'Operación académica sin transferencia bancaria.' : modoDemostracion ? 'Demostración académica. Los medios de pago son académicos y no mueven dinero.' : 'Consulta el estado del pago. Puedes transferir a SKILLY o pagar con Webpay Plus en ambiente académico de pruebas.'}</p>

      <button
        type="button"
        style={estiloBoton}
        disabled={cargando || guardando}
        onClick={actualizarPago}
      >
        {cargando
          ? 'Consultando…'
          : '↻ Actualizar estado del pago'}
      </button>

      {cargando && (
        <p role="status">
          Consultando el estado del pago…
        </p>
      )}

      {error && (
        <div className="sg-error" role="alert">
          {error}
        </div>
      )}

      {aviso && (
        <div className="sg-nota" role="status">
          {aviso}
        </div>
      )}

      {!cargando && sinPago && (
        <div className="sg-nota">
          Todavía no existe un pago registrado
          para esta prestación.
        </div>
      )}

      {!cargando &&
        (!extranjera || modoDemostracion) && sinPago &&
        !condicionesComunicadas && (
          <div className="sg-nota">
            <strong>
              Transferencia todavía no habilitada.
            </strong>

            <p>
              SKILLY debe comunicar primero
              las condiciones de contratación.
              No se puede informar una transferencia
              mientras ese requisito esté pendiente.
            </p>
          </div>
        )}

      {!cargando &&
        (!extranjera || modoDemostracion) && sinPago &&
        condicionesComunicadas &&
        !pendienteContratacion && (
          <div className="sg-nota">
            Esta prestación no está pendiente de
            contratación. No se puede iniciar
            una transferencia desde este formulario.
          </div>
        )}

      {resolucionCancelacion && (
        <section className="ux-resolucion" aria-label="Resultado de cancelación">
          <div className="ux-meta"><h3>Solicitud de cancelación</h3><span className="ux-etiqueta">{resolucionCancelacion.estado}</span></div>
          <p>{resolucionCancelacion.mensaje}</p>
          {resolucionCancelacion.estado === 'RESUELTO' && <>
            <p><strong>Decisión:</strong> {resolucionCancelacion.decision}</p>
            <p><strong>Motivo de la decisión:</strong> {resolucionCancelacion.motivo_publico}</p>
            {resolucionCancelacion.fundamento_comunicado && <p>{resolucionCancelacion.fundamento_comunicado}</p>}
            <details className="ux-ficha" open>
              <summary>Desglose de la resolución</summary>
              <dl className="ux-importes">
                <div><dt>Porcentaje de tu contrato</dt><dd>{resolucionCancelacion.porcentaje_contratado}%</dd></div>
                <div><dt>Pago considerado</dt><dd>{formatoDinero(resolucionCancelacion.monto_total, resolucionCancelacion.moneda)}</dd></div>
                <div><dt>Trabajo acreditado</dt><dd>{formatoDinero(resolucionCancelacion.monto_trabajo, resolucionCancelacion.moneda)}</dd></div>
              </dl>
              {resolucionCancelacion.liquidacion ? <>
                <p><strong>{resolucionCancelacion.liquidacion.mensaje}</strong></p>
                <p>Cargo autorizado: {formatoDinero(resolucionCancelacion.liquidacion.cargo_autorizado, resolucionCancelacion.moneda)}</p>
                <p>Devolución según la liquidación: {formatoDinero(resolucionCancelacion.liquidacion.monto_devolucion, resolucionCancelacion.moneda)}</p>
                <p>Los importes corresponden a una operación académica sin transferencia de dinero.</p>
              </> : <>
              <p>Cargo calculado: {formatoDinero(resolucionCancelacion.cargo_teorico, resolucionCancelacion.moneda)} · <strong>Cargo realmente aplicado: {formatoDinero(resolucionCancelacion.cargo_aplicado, resolucionCancelacion.moneda)}</strong></p>
              <p>Devolución propuesta: {resolucionCancelacion.devolucion_propuesta === null ? 'No procede aún' : formatoDinero(resolucionCancelacion.devolucion_propuesta, resolucionCancelacion.moneda)}</p>
              <p>Una devolución propuesta no significa que el dinero haya sido reintegrado.</p>
              </>}
            </details>
          </>}
        </section>
      )}
      {mostrarBloquePolitica({ habilitarFormulario, cargando, politica }) && (
        <section className="sg-nota" style={{ display: 'grid', gap: 12, marginTop: 16 }} aria-label="Política de cancelación previa al pago">
          {politicaError && <p className="sg-error" role="alert">{politicaError}</p>}
          {!politica && !politicaError && <p role="status">Consultando las condiciones de cancelación…</p>}
          {politica?.contrato_previo && <p>{politica.mensaje}</p>}
          {politica && !politica.contrato_previo && (
            <>
              <strong>Antes de pagar</strong>
              <p>Revisa las condiciones de cancelación y registra tu aceptación.</p>
              <button type="button" style={estiloBoton} onClick={() => setClaveAvisoAbierto(clavePolitica)}>
                Ver y aceptar condiciones
              </button>
            </>
          )}
        </section>
      )}
      {avisoPoliticaVisible && habilitarFormulario && politica && !politica.contrato_previo && !politica.aceptada && (
        <AvisoPoliticaCancelacionE3
          politica={politica}
          acepto={acepto}
          onCambiarAceptacion={setAcepto}
          guardando={aceptando}
          error={politicaError}
          onAceptar={aceptarPolitica}
          onCerrar={cerrarAvisoPolitica}
        />
      )}
      {!cargando && habilitarFormulario && (
        <div className="sg-nota" style={{ display: 'grid', gap: 10, marginTop: 16 }}>
          <strong>Seleccionar medio de pago</strong>
          <label><input type="radio" name="metodo-e3" checked={metodoElegido === 'TRANSFERENCIA'}
            onChange={() => elegirMetodo('TRANSFERENCIA')} /> {modoDemostracion ? 'Comprobante académico simulado' : 'Transferencia bancaria a SKILLY'}</label>
          {!extranjera && <label><input type="radio" name="metodo-e3" checked={metodoElegido === 'WEBPAY_PLUS'}
            onChange={() => elegirMetodo('WEBPAY_PLUS')} /> Webpay Plus — Ambiente oficial de integración (pruebas)</label>}
        </div>
      )}
      {!cargando && habilitarFormulario && metodoElegido === 'WEBPAY_PLUS' && (
        <div className="sg-nota" style={{ display: 'grid', gap: 12, marginTop: 14 }}>
          <strong>Webpay Plus — Ambiente oficial de integración (pruebas)</strong>
          <p>{servicio} · {mostrarPrecio(precio)}</p>
          <p>Usa únicamente los datos de prueba oficiales de Transbank. No ingreses tarjetas reales.</p>
          <button type="button" style={estiloBoton} disabled={guardando || (!politica?.aceptada && !politica?.contrato_previo)} onClick={iniciarWebpay}>
            {guardando ? 'Conectando con Webpay…' : 'Continuar a Webpay Plus'}
          </button>
        </div>
      )}
      {!cargando && pago?.proveedor_pago === 'TRANSBANK_INTEGRACION' &&
        ['PENDIENTE_WEBPAY', 'WEBPAY_REVISION_MANUAL'].includes(pago.estado_pago) && (
        <section className="sg-nota" aria-labelledby="sg-webpay-pendiente">
          <h3 id="sg-webpay-pendiente">Pago Webpay pendiente de confirmación</h3>
          <p>Tu operación de Webpay no tiene un resultado confirmado. Puedes consultar su estado antes de intentar pagar nuevamente.</p>
          <button type="button" className="sk-boton" disabled={guardando} onClick={consultarWebpay}>
            {guardando ? 'Consultando Transbank…' : 'Consultar estado del pago'}
          </button>
          {pendienteWebpay && (puedeContinuar || idIntento) && <button type="button" className="sk-boton" disabled={guardando} onClick={() => consultarWebpay(true)}>Continuar en Webpay</button>}
          <p><a href="#sg-solicitud">Volver al seguimiento</a></p>
        </section>
      )}
      {!extranjera && !cargando && pago?.proveedor_pago === 'TRANSBANK_INTEGRACION' && ['WEBPAY_RECHAZADO','WEBPAY_ANULADO','WEBPAY_ABANDONADO'].includes(pago.estado_pago) && (
        <div className="sg-nota" style={{ display: 'grid', gap: 10, marginTop: 15 }}>
          <p>{descripcionPago(pago.estado_pago)}</p>
          <button type="button" style={estiloBoton} disabled={guardando || (!politica?.aceptada && !politica?.contrato_previo)} onClick={iniciarWebpay}>
            Iniciar nuevo intento en Webpay
          </button>
        </div>
      )}
      {!cargando && habilitarFormulario && metodoElegido === 'TRANSFERENCIA' && (
        <form
          onSubmit={informarTransferencia}
          style={{
            display: 'grid',
            gap: 12,
            marginTop: 22,
          }}
        >
          <h3>{modoDemostracion ? 'Registro de comprobante ficticio' : 'Transferencia bancaria'}</h3>
          {cargandoCuenta && <p role="status">Consultando la cuenta principal de SKILLY…</p>}
          {avisoBancario && <div className="sg-nota" role="status">{avisoBancario}</div>}
          {cuentaReceptora && !extranjera && <CuentaReceptoraOrganizacion cuentaFijada={cuentaReceptora} />}
          {cuentaReceptora && <h3>Adjuntar comprobante</h3>}

          {cuentaReceptora && <>
          <p>
            Adjunta el comprobante de transferencia para su revisión.
            SKILLY verificará posteriormente el pago.
          </p>

          <label htmlFor="comprobante-transferencia">
            Adjuntar comprobante PDF, JPG o PNG (máximo 5 MB) *
          </label>

          <input
            id="comprobante-transferencia"
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            required
            style={estiloCampo}
            disabled={guardando}
            onChange={(evento) =>
              setComprobante(evento.target.files?.[0] || null)
            }
          />

          <label htmlFor="referencia-transferencia">
            Referencia bancaria (opcional)
          </label>

          <input
            id="referencia-transferencia"
            type="text"
            maxLength={255}
            style={estiloCampo}
            value={referenciaTransaccion}
            disabled={guardando}
            placeholder="Código de operación bancaria"
            onChange={(evento) =>
              setReferenciaTransaccion(
                evento.target.value,
              )
            }
          />

          <button
            type="submit"
            style={estiloBoton}
            disabled={
              guardando ||
              !cuentaReceptora ||
              cargandoCuenta ||
              !comprobante ||
              !politica?.aceptada
            }
          >
            {guardando
              ? 'Informando transferencia…'
              : 'Enviar comprobante para verificación'}
          </button>
          </>}
        </form>
      )}

      {!cargando && pago && (
        <>
          <div
            className="sg-grilla"
            style={{ marginTop: 20 }}
          >
            <div>
              <span>Número de pago</span>
              <strong>#{pago.id_pago}</strong>
            </div>

            <div>
              <span>Estado actual</span>
              <strong>{pago.estado_pago}</strong>
            </div>

            <div>
              <span>Monto registrado</span>
              <strong>
                {formatoDinero(
                  pago.monto_total,
                  pago.moneda,
                )}
              </strong>
            </div>

            <div>
              <span>Fecha de pago</span>
              <strong>
                {formatoFecha(pago.fecha_pago)}
              </strong>
            </div>

            <div>
              <span>Fecha de retención</span>
              <strong>
                {formatoFecha(pago.fecha_retencion)}
              </strong>
            </div>

            <div>
              <span>Fecha de liberación</span>
              <strong>
                {formatoFecha(pago.fecha_liberacion)}
              </strong>
            </div>
          </div>

          <div className="sg-nota">
            {pago.proveedor_pago === 'SKILLY_ES4_LOCAL'
              ? `Webpay Plus · Simulación académica ES4. Estado registrado: ${pago.estado_pago}. Sin movimiento bancario.`
              : descripcionPago(pago.estado_pago)}
          </div>
        </>
      )}
    </section>
  )
}
