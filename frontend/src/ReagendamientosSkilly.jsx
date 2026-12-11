import VentanaSkilly from './VentanaSkilly.jsx'
import { mensajeExcepcion } from './mensajesApi.mjs'
// Interfaz compartida del flujo bilateral para organización, profesional y administración.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useModoDemostracion } from './relojDemo.mjs'
import useCargaAsincrona from './useCargaAsincrona.js'
import { solicitudReagendamiento as solicitudHttp } from './reagendamientosApi.mjs'
import {
  estaAbierto,
  payloadAlternativas,
  puedeConfirmarAdministracion,
  puedeContraproponer,
  puedeEntregarDisponibilidad,
  puedeResponderPropuesta,
  puedeSeleccionarOrganizacion,
  tieneAlternativas,
} from './reagendamientosFlujo.mjs'
import './ReagendamientosSkilly.css'

const API = '/api/reagendamientos/'
// Ofrece una política de respaldo cuando la respuesta omite sus metadatos.
// El backend vuelve a validar esta versión antes de aceptar cualquier solicitud.
const POLITICA_FALLBACK = {
  version: 'PRT-33-35-v1-2026-11-17',
  texto: 'Al solicitar el reagendamiento de la primera reunión, quien inicia el procedimiento acepta que la nueva fecha se coordine conforme a la disponibilidad válida del profesional. SKILLY revisará la solicitud y coordinará un horario disponible. La solicitud no modifica inmediatamente la reserva ni genera cobros, sanciones o reembolsos automáticos.',
}
const ESTADOS = {
  PENDIENTE_ADMIN: 'Administración debe revisar el expediente',
  PENDIENTE_PROFESIONAL: 'Esperando la decisión del profesional',
  ESPERANDO_NUEVO_BLOQUE: 'Esperando disponibilidad adicional del profesional',
  PENDIENTE_ORGANIZACION: 'La organización debe seleccionar un horario',
  ESPERANDO_SELECCION: 'Pendiente de selección de horario',
  LISTO_CONFIRMAR: 'Listo para aplicación administrativa',
  CONFIRMADO: 'Reagendamiento confirmado',
  SIN_ACUERDO: 'Cerrado sin acuerdo; se conserva la reserva original',
  VENCIDA: 'Cerrado por vencimiento de la primera reunión',
}

/**
 * Describe la fecha y las horas civiles del bloque como horario de Santiago.
 * @param {Object|null} bloque Bloque con fecha y horas de inicio y término.
 * @returns {string} Horario descriptivo o indicación de ausencia.
 */
function mostrarHorario(bloque) {
  if (!bloque?.fecha) return 'Horario no disponible'
  const fecha = String(bloque.fecha).split('-').reverse().join('/')
  return `${fecha} · ${bloque.hora_inicio} a ${bloque.hora_fin} h (Santiago de Chile)`
}

/**
 * Presenta una marca temporal usando explícitamente la zona de Santiago.
 * @param {string} fecha Marca temporal del evento.
 * @returns {string} Fecha y hora locales, o cadena vacía si la fecha es inválida.
 */
function mostrarFechaEvento(fecha) {
  const valor = new Date(fecha)
  return Number.isNaN(valor.getTime()) ? '' : new Intl.DateTimeFormat('es-CL', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Santiago',
  }).format(valor)
}

/**
 * Crea un borrador independiente con una fila vacía para disponibilidad nueva.
 * @returns {{existentes: Array, nuevas: Object[]}} Selección inicial de alternativas.
 */
function alternativasVacias() {
  return { existentes: [], nuevas: [{ fecha: '', hora_inicio: '', hora_fin: '' }] }
}

/**
 * Edita referencias a bloques publicados y borradores de horarios nuevos.
 * La validación de disponibilidad y superposición corresponde al servidor.
 * @param {Object} props Propiedades del editor controlado.
 * @param {Object[]} [props.disponibles=[]] Bloques publicados que se pueden seleccionar.
 * @param {Object} props.valor Borrador con listas existentes y nuevas.
 * @param {function(Object): void} props.onChange Recibe el borrador completo actualizado.
 * @param {boolean} [props.disabled=false] Deshabilita los controles del editor.
 * @returns {import('react').ReactElement} Selector de bloques y filas de horarios nuevos.
 */
function EditorAlternativas({ disponibles = [], valor, onChange, disabled = false }) {
  const actual = valor || alternativasVacias()
  const modoDemostracion = useModoDemostracion()
  /**
   * Actualiza la selección de bloques publicados sin repetir identificadores.
   * @param {number|string} id Identificador del bloque.
   * @param {boolean} marcado Indica si el bloque debe quedar seleccionado.
   * @returns {void}
   */
  const cambiarExistente = (id, marcado) => {
    const ids = marcado
      ? [...new Set([...actual.existentes, id])]
      : actual.existentes.filter((item) => item !== id)
    onChange({ ...actual, existentes: ids })
  }
  /**
   * Actualiza un campo de un horario nuevo conservando las demás filas.
   * @param {number} indice Posición del horario en el borrador.
   * @param {string} campo Fecha u hora editada.
   * @param {string} nuevoValor Valor del control.
   * @returns {void}
   */
  const cambiarNueva = (indice, campo, nuevoValor) => {
    const nuevas = actual.nuevas.map((item, posicion) => (
      posicion === indice ? { ...item, [campo]: nuevoValor } : item
    ))
    onChange({ ...actual, nuevas })
  }
  return <fieldset className="rea-alternativas" disabled={disabled}>
    <legend>Horarios alternativos (puedes ofrecer varios)</legend>
    {disponibles.length > 0 && <div className="rea-lista-bloques">
      {disponibles.map((bloque) => <label key={bloque.id_disponibilidad} className="rea-opcion-bloque">
        <input type="checkbox" checked={actual.existentes.includes(bloque.id_disponibilidad)}
          onChange={(evento) => cambiarExistente(bloque.id_disponibilidad, evento.target.checked)} />
        <span>{mostrarHorario(bloque)}</span>
      </label>)}
    </div>}
    <p>{modoDemostracion ? 'Puedes agregar bloques nuevos sin superponerlos con otra disponibilidad.' : 'Puedes agregar bloques nuevos. Deben ser futuros y no superponerse con otra disponibilidad.'}</p>
    {actual.nuevas.map((bloque, indice) => <div className="rea-bloque-nuevo" key={`nuevo-${indice}`}>
      <label>Fecha
        <input type="date" value={bloque.fecha}
          onChange={(evento) => cambiarNueva(indice, 'fecha', evento.target.value)} />
      </label>
      <label>Inicio
        <input type="time" value={bloque.hora_inicio}
          onChange={(evento) => cambiarNueva(indice, 'hora_inicio', evento.target.value)} />
      </label>
      <label>Término
        <input type="time" value={bloque.hora_fin}
          onChange={(evento) => cambiarNueva(indice, 'hora_fin', evento.target.value)} />
      </label>
      {actual.nuevas.length > 1 && <button type="button" onClick={() => onChange({
        ...actual, nuevas: actual.nuevas.filter((_, posicion) => posicion !== indice),
      })}>Quitar bloque</button>}
    </div>)}
    {actual.nuevas.length < 10 && <button type="button" onClick={() => onChange({
      ...actual, nuevas: [...actual.nuevas, { fecha: '', hora_inicio: '', hora_fin: '' }],
    })}>Agregar otro bloque</button>}
  </fieldset>
}

/**
 * Gestiona una consulta cancelable y conserva sus datos, estado y error.
 * Una URL ausente se presenta como error de selección mediante el hook de carga.
 * @param {string|null} url Endpoint de la bandeja del actor.
 * @returns {{datos: Object|null, estado: string, error: string, cargar: Function}} Estado de lectura y recarga.
 */
function useBandejaReagendamientos(url) {
  const [lectura, setLectura] = useState(null)
  const [estado, setEstado] = useState('cargando')
  const [error, setError] = useState('')
  /**
   * Carga el expediente de la ruta activa del actor.
   * @param {AbortSignal} signal Cancela la lectura cuando cambia el contexto.
   * @returns {Promise<Object>} Lectura de agenda y expedientes de esa ruta.
   */
  const consultar = useCallback((signal) => {
    if (!url) return Promise.reject(new Error('No se ha seleccionado una prestación.'))
    return solicitudHttp(url, { signal })
  }, [url])
  const completar = useCallback((respuesta) => {
    setLectura({ url, datos: respuesta }); setEstado('lista'); setError('')
  }, [url])
  /**
   * Conserva la lectura anterior solo si pertenece al mismo expediente y actor.
   * @param {Error} fallo Error de la última consulta.
   */
  const fallar = useCallback((fallo) => {
    setLectura((actual) => ({ url, datos: actual?.url === url ? actual.datos : null }))
    setError(mensajeExcepcion(fallo, 'No se pudieron consultar los reagendamientos.'))
    setEstado('error')
  }, [url])
  const cargar = useCargaAsincrona(consultar, completar, fallar)
  return lectura?.url === url
    ? { datos: lectura.datos, estado, error, cargar }
    : { datos: null, estado: 'cargando', error: '', cargar }
}

/**
 * Actualiza cada treinta segundos y al recuperar visibilidad, salvo durante una pausa.
 * Limpia el intervalo y el listener cuando cambian sus dependencias o se desmonta.
 * @param {function(): Promise<*>} cargar Función de recarga de la bandeja.
 * @param {boolean} pausada Indica una operación que suspende las consultas periódicas.
 * @returns {void}
 */
function useActualizacionInterna(cargar, pausada) {
  useEffect(() => {
    // Realiza el sondeo solo con la pestaña visible y mientras no haya una acción en curso.
    /**
     * Actualiza la bandeja al volver a verla si la lectura automática no está en pausa.
     */
    const actualizar = () => {
      if (!pausada && document.visibilityState === 'visible') void cargar()
    }
    const intervalo = window.setInterval(actualizar, 30000)
    document.addEventListener('visibilitychange', actualizar)
    return () => {
      window.clearInterval(intervalo)
      document.removeEventListener('visibilitychange', actualizar)
    }
  }, [cargar, pausada])
}

/**
 * Presenta la espera de red o el error que permite volver a consultar.
 * @param {Object} props Estado de la consulta.
 * @param {string} props.estado Estado cargando, error o lista.
 * @param {string} props.error Mensaje del último fallo.
 * @returns {import('react').ReactElement|null} Mensaje de estado cuando corresponde.
 */
function EstadoConsulta({ estado, error }) {
  if (estado === 'cargando') return <p role="status">Consultando reagendamientos…</p>
  if (estado === 'error') return <p role="alert" className="rea-error">{error} Usa «Actualizar» para reintentar.</p>
  return null
}

/**
 * Presenta horarios, alternativas no descartadas y eventos del expediente.
 * Los datos de evidencia se muestran según el actor y la disponibilidad informados.
 * @param {Object} props Propiedades del resumen.
 * @param {Object} props.caso Expediente autorizado por la API para la consulta actual.
 * @param {string} props.actor Organización, profesional o administración.
 * @returns {import('react').ReactElement} Resumen del expediente.
 */
function TarjetaReagendamiento({ caso, actor, children }) {
  const alternativasVigentes = (caso.alternativas || []).filter(item => item.estado !== 'DESCARTADA')
  const disponibles = alternativasVigentes.filter(item => item.disponible).length
  const iniciador = { PROFESIONAL: 'Profesional', ORGANIZACION: 'Organización' }[caso.iniciador] || caso.iniciador || 'Sin registrar'
  const indicador = caso.estado === 'CONFIRMADO' ? 'Horario aplicado'
    : ['VENCIDA', 'SIN_ACUERDO'].includes(caso.estado) ? 'Reserva sin cambios'
    : `${disponibles} ${disponibles === 1 ? 'alternativa disponible' : 'alternativas disponibles'}`
  return <details className="rea-expediente">
    <summary>
      <span className="rea-numero">Solicitud #{caso.id}</span>
      <span className="rea-insignia-estado" data-estado={caso.estado}>{ESTADOS[caso.estado] || caso.estado}</span>
      <span className="rea-origen">Iniciada por: {iniciador}</span>
      {caso.fecha_creacion && <span className="rea-fecha">Creada el <time dateTime={caso.fecha_creacion}>{mostrarFechaEvento(caso.fecha_creacion)}</time></span>}
      <span className="rea-indicador">{indicador}</span>
    </summary>
    <div className="rea-detalle-caso">
      <p className="rea-dato"><b>Motivo:</b> {caso.motivo}</p>
      <div className="rea-horarios-caso">
        <p className="rea-dato"><b>Reunión original:</b> {mostrarHorario(caso.bloque_original)}</p>
        {caso.bloque_propuesto && <p className="rea-dato"><b>Nuevo horario:</b> {mostrarHorario(caso.bloque_propuesto)}</p>}
      </div>
      {caso.motivo_profesional && caso.iniciador !== 'PROFESIONAL' &&
        <p className="rea-dato"><b>Respuesta profesional:</b> {caso.motivo_profesional}</p>}
      {estaAbierto(caso.estado) && alternativasVigentes.length > 0 && <div className="rea-horarios-vigentes">
        <b>Alternativas vigentes:</b>
        <ul>{alternativasVigentes.map((item) => <li key={item.id_disponibilidad}>
          <span>{mostrarHorario(item)}</span><span className="rea-separador"> · </span>
          <span className="rea-disponibilidad" data-disponible={item.disponible}>{item.disponible ? 'Disponible' : 'Ya no disponible'}</span>
        </li>)}</ul>
      </div>}
      {actor === 'ADMINISTRACION' && caso.evidencia_disponible &&
        <p><b>Evidencia privada:</b> <a href={caso.evidencia_url}>Descargar para revisión</a></p>}
      {actor === 'PROFESIONAL' && caso.evidencia_disponible &&
        <p><b>Evidencia entregada:</b> {caso.evidencia_nombre}</p>}
      {caso.plazo_vencido && estaAbierto(caso.estado) &&
        <p className="rea-advertencia">El horario original ya transcurrió. No se presenta como reunión futura; administración debe gestionar el expediente.</p>}
      {caso.historial?.length > 0 && <details className="rea-historial"><summary tabIndex={actor === 'PROFESIONAL' ? 0 : undefined}>Historial del expediente</summary>
        <ol>{caso.historial.map((evento, indice) => <li key={`${indice}-${evento.fecha}`}>
          <b>{evento.actor}:</b> <time dateTime={evento.fecha}>{mostrarFechaEvento(evento.fecha)}</time> — {evento.detalle}
        </li>)}</ol>
      </details>}
      {children}
    </div>
  </details>
}

/**
 * Pagina los expedientes de seis en seis y limita la página a los registros disponibles.
 * @param {Object} props Propiedades de BandejaExpedientes.
 * @param {Object[]} props.items Expedientes devueltos por la consulta del actor.
 * @param {Function} props.children Renderiza cada expediente en su contexto.
 * @returns {import('react').ReactElement} Expedientes de la página actual y controles de navegación.
 */
function BandejaExpedientes({ items, children }) {
  const [pagina, setPagina] = useState(0)
  const porPagina = 6
  const paginas = Math.ceil(items.length / porPagina)
  const actual = Math.min(pagina, Math.max(0, paginas - 1))
  return <>
    <div className="rea-bandeja">{items.slice(actual * porPagina, (actual + 1) * porPagina).map(children)}</div>
    {paginas > 1 && <nav className="rea-paginacion" aria-label="Páginas de reagendamientos">
      <button type="button" disabled={!actual} onClick={() => setPagina(actual - 1)}>Anterior</button>
      <span aria-live="polite">Página {actual + 1} de {paginas}</span>
      <button type="button" disabled={actual + 1 >= paginas} onClick={() => setPagina(actual + 1)}>Siguiente</button>
    </nav>}
  </>
}

/**
 * Presenta la política y exige una selección expresa para habilitar continuar.
 * El hook del diálogo gestiona el foco y el cierre accesible.
 * @param {Object} props Propiedades del diálogo controlado.
 * @param {Object|null} props.politica Texto y versión; se usa el respaldo si faltan.
 * @param {boolean} props.aceptada Estado de la casilla de consentimiento.
 * @param {function(boolean): void} props.onAceptada Recibe el estado de la casilla.
 * @param {function(): void} props.onContinuar Avanza al formulario de solicitud.
 * @param {function(): void} props.onCerrar Cancela la lectura de la política.
 * @returns {import('react').ReactElement} Diálogo de política y consentimiento.
 */
function ModalPolitica({ politica, aceptada, onAceptada, onContinuar, onCerrar }) {
  return <VentanaSkilly abierta titulo="Política de reagendamiento" onCerrar={onCerrar}
    claseCuerpo="rea-politica-cuerpo">
      <p>{politica?.texto || POLITICA_FALLBACK.texto}</p>
      <p><small>Versión: {politica?.version || POLITICA_FALLBACK.version}</small></p>
      <label className="rea-politica-consentimiento">
        <input type="checkbox" checked={aceptada} onChange={(evento) => onAceptada(evento.target.checked)} />
        <span>He leído y acepto expresamente esta política.</span>
      </label>
      <div className="rea-politica-acciones">
        <button type="button" className="sk-boton sk-boton--secundario" onClick={onCerrar}>Cancelar</button>
        <button type="button" className="sk-boton" disabled={!aceptada} onClick={onContinuar}>Continuar</button>
      </div>
    </VentanaSkilly>
}

/**
 * Reinicia el flujo empresarial al cambiar su referencia privada.
 * @param {Object} props Propiedades del seguimiento.
 * @param {string} props.referencia Referencia de la solicitud empresarial.
 * @param {string} props.estadoPrestacion Estado de la prestación vinculada.
 * @returns {import('react').ReactElement} Panel de reagendamiento de la referencia.
 */
export function ReagendamientosOrganizacion({ referencia, estadoPrestacion }) {
  return <ReagendamientosOrganizacionContenido key={referencia}
    referencia={referencia} estadoPrestacion={estadoPrestacion} />
}

/**
 * Coordina consentimiento, solicitud y selección de horarios de la organización.
 * Las acciones se habilitan según el expediente y se serializan durante la escritura.
 * @param {Object} props Propiedades del flujo.
 * @param {string} props.referencia Referencia privada utilizada en el endpoint.
 * @param {string} props.estadoPrestacion Estado que condiciona iniciar una solicitud.
 * @returns {import('react').ReactElement} Expediente y acciones empresariales.
 */
function ReagendamientosOrganizacionContenido({ referencia, estadoPrestacion }) {
  const [motivo, setMotivo] = useState('')
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [politicaVisible, setPoliticaVisible] = useState(false)
  const [politicaAceptada, setPoliticaAceptada] = useState(false)
  const [formularioVisible, setFormularioVisible] = useState(false)
  const [seleccion, setSeleccion] = useState('')
  const escribiendo = useRef(false)
  const url = `${API}organizacion/${encodeURIComponent(referencia || '')}/`
  const bandeja = useBandejaReagendamientos(referencia ? url : null)
  const { cargar } = bandeja
  const items = bandeja.datos?.solicitudes || []
  const actual = items[0]
  const abierta = items.some((item) => estaAbierto(item.estado))
  const disponible = bandeja.estado === 'lista' && !cargando
  useActualizacionInterna(cargar, cargando)

  /**
   * Envía una acción empresarial y recarga la bandeja antes de limpiar el borrador.
   * Una referencia mutable evita envíos simultáneos antes del siguiente renderizado.
   * @param {Object} data Acción y campos exigidos por la transición solicitada.
   * @returns {Promise<void>} Finalización de la escritura con errores en el panel.
   */
  async function enviar(data) {
    if (escribiendo.current || !disponible) return
    escribiendo.current = true; setCargando(true); setError(''); setAviso('')
    try {
      const respuesta = await solicitudHttp(url, { method: 'POST', body: JSON.stringify(data) })
      setAviso(respuesta.mensaje); await cargar(); setMotivo(''); setSeleccion('')
      setFormularioVisible(false); setPoliticaAceptada(false)
    } catch (fallo) { setError(mensajeExcepcion(fallo)) } finally {
      escribiendo.current = false; setCargando(false)
    }
  }

  const alternativas = new Map()
  for (const bloque of [...(actual?.alternativas || []), ...(actual?.bloques_disponibles || [])]) {
    alternativas.set(bloque.id_disponibilidad, bloque)
  }
  return <section className="rea-panel" aria-label="Reagendamiento de primera reunión"
    aria-busy={bandeja.estado === 'cargando' || cargando}>
    <div className="rea-titulo"><h3>Reagendamiento de primera reunión</h3>
      <button type="button" disabled={cargando} onClick={() => void cargar()}>Actualizar estado</button></div>
    <p>La reserva solo cambia cuando administración aplica un horario autorizado.</p>
    <EstadoConsulta estado={bandeja.estado} error={bandeja.error} />
    {actual && <TarjetaReagendamiento key={actual.id} caso={actual} actor="ORGANIZACION">

      {puedeSeleccionarOrganizacion(actual) &&
        <div className="rea-controles">
          <h4>Selecciona un horario</h4>
          {[...alternativas.values()].map((bloque) => <label key={bloque.id_disponibilidad} className="rea-opcion-bloque">
            <input type="radio" name={`alternativa-${actual.id}`} value={bloque.id_disponibilidad}
              checked={String(seleccion) === String(bloque.id_disponibilidad)}
              disabled={!bloque.disponible && bloque.disponible !== undefined}
              onChange={(evento) => setSeleccion(evento.target.value)} />
            <span>{mostrarHorario(bloque)}</span>
          </label>)}
          <button type="button" disabled={!disponible || !seleccion}
            onClick={() => void enviar({ accion: 'SELECCIONAR', id: actual.id, id_disponibilidad: seleccion })}>
            Seleccionar este horario
          </button>
          {actual.estado === 'PENDIENTE_ORGANIZACION' && <button type="button" disabled={!disponible}
            onClick={() => void enviar({ accion: 'ESPERAR_SELECCION', id: actual.id })}>
            Ninguno me conviene por ahora
          </button>}
        </div>}

    </TarjetaReagendamiento>}

    {bandeja.estado === 'lista' && estadoPrestacion === 'CONTRATADA' && !abierta &&
      bandeja.datos?.permite_solicitar === true && !formularioVisible &&
      <button type="button" onClick={() => {
        setPoliticaAceptada(false)
        setPoliticaVisible(true)
      }}>
        Solicitar reagendamiento de primera reunión
      </button>}
    {formularioVisible && !abierta && <form onSubmit={(evento) => {
      evento.preventDefault()
      void enviar({
        accion: 'SOLICITAR', motivo, acepta_politica: true,
        politica_version: bandeja.datos?.politica?.version || POLITICA_FALLBACK.version,
      })
    }}>
      <label>Motivo del cambio (15 a 1000 caracteres)
        <textarea value={motivo} onChange={(evento) => setMotivo(evento.target.value)}
          minLength={15} maxLength={1000} required rows={4} />
      </label>
      <button type="submit" disabled={!disponible || motivo.trim().length < 15}>Enviar solicitud</button>
      <button type="button" onClick={() => {
        setFormularioVisible(false)
        setPoliticaAceptada(false)
      }}>Cancelar</button>
    </form>}
    {!abierta && bandeja.datos?.permite_solicitar === false && bandeja.datos?.motivo_no_disponible &&
      <p className="rea-advertencia">{bandeja.datos.motivo_no_disponible}</p>}
    {politicaVisible && <ModalPolitica politica={bandeja.datos?.politica}
      aceptada={politicaAceptada} onAceptada={setPoliticaAceptada}
      onContinuar={() => {
        setPoliticaVisible(false)
        setFormularioVisible(true)
        setPoliticaAceptada(false)
      }}
      onCerrar={() => { setPoliticaVisible(false); setPoliticaAceptada(false) }} />}
    {aviso && <p role="status" className="rea-exito">{aviso}</p>}
    {error && <p role="alert" className="rea-error">{error}</p>}
  </section>
}

/**
 * Presenta las acciones administrativas para los expedientes de reagendamiento.
 * Las decisiones se basan en estado y plazo, y su aplicación queda validada por la API.
 * @returns {import('react').ReactElement} Bandeja administrativa con selección y cierre.
 */
export function ReagendamientosAdministracion() {
  const [selecciones, setSelecciones] = useState({})
  const [motivosCierre, setMotivosCierre] = useState({})
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const escribiendo = useRef(false)
  const bandeja = useBandejaReagendamientos(`${API}administracion/`)
  const { cargar } = bandeja
  const items = bandeja.datos?.solicitudes || []
  const disponible = bandeja.estado === 'lista' && !cargando
  useActualizacionInterna(cargar, cargando)

  /**
   * Envía la decisión con el bloque y motivo capturados para ese expediente.
   * La aplicación del horario exige confirmación antes de escribir y recargar la bandeja.
   * @param {Object} item Expediente con identificador.
   * @param {string} accion Transición administrativa solicitada.
   * @returns {Promise<void>} Finalización de la operación con errores visibles.
   */
  async function accionar(item, accion) {
    if (escribiendo.current || !disponible) return
    if (accion === 'CONFIRMAR' && !window.confirm('¿Aplicar el horario seleccionado en la agenda segura?')) return
    escribiendo.current = true; setCargando(true); setError(''); setAviso('')
    try {
      const respuesta = await solicitudHttp(`${API}administracion/`, {
        method: 'POST', body: JSON.stringify({
          id: item.id, accion, id_disponibilidad: selecciones[item.id],
          motivo: motivosCierre[item.id] || '',
        }),
      })
      setAviso(respuesta.mensaje); await cargar()
    } catch (fallo) { setError(mensajeExcepcion(fallo)) } finally {
      escribiendo.current = false; setCargando(false)
    }
  }

  return <section className="rea-panel" aria-label="Bandeja de solicitudes de reagendamiento"
    aria-busy={bandeja.estado === 'cargando' || cargando}>
    <div className="rea-titulo"><h2>Solicitudes de reagendamiento</h2>
      <button type="button" disabled={cargando} onClick={() => void cargar()}>Actualizar bandeja</button></div>
    <EstadoConsulta estado={bandeja.estado} error={bandeja.error} />
    {bandeja.estado === 'lista' && items.length === 0 && <p>Sin solicitudes registradas.</p>}
    <BandejaExpedientes items={items}>{item => (
      <TarjetaReagendamiento key={item.id} caso={item} actor="ADMINISTRACION">
        {estaAbierto(item.estado) && item.plazo_vencido && <button type="button"
          onClick={() => void accionar(item, 'CERRAR_VENCIDA')}>Cerrar vencida sin modificar reserva</button>}
        {item.estado === 'PENDIENTE_ADMIN' && !item.plazo_vencido && item.iniciador === 'ORGANIZACION' &&
          <div className="rea-controles">
            <label>Bloque disponible del profesional
              <select value={selecciones[item.id] || ''}
                onChange={(evento) => setSelecciones((valor) => ({ ...valor, [item.id]: evento.target.value }))}>
                <option value="">Selecciona un bloque</option>
                {item.bloques_disponibles?.map((bloque) => <option key={bloque.id_disponibilidad}
                  value={bloque.id_disponibilidad}>{mostrarHorario(bloque)}</option>)}
              </select>
            </label>
            <button type="button" disabled={!selecciones[item.id]}
              onClick={() => void accionar(item, 'PROPONER')}>Proponer al profesional</button>
            <button type="button" onClick={() => void accionar(item, 'SOLICITAR_BLOQUE')}>Solicitar disponibilidad</button>
          </div>}
        {item.estado === 'PENDIENTE_ADMIN' && !item.plazo_vencido && item.iniciador === 'PROFESIONAL' &&
          <div className="rea-controles">
            <p>Revisa el motivo, la evidencia privada y los horarios antes de habilitarlos.</p>
            <button type="button" onClick={() => void accionar(item, 'VALIDAR_ALTERNATIVAS')}>
              Validar horarios y enviar a la organización
            </button>
            <button type="button" onClick={() => void accionar(item, 'SOLICITAR_BLOQUE')}>Solicitar nueva disponibilidad</button>
          </div>}
        {puedeConfirmarAdministracion(item) && <button type="button"
          onClick={() => void accionar(item, 'CONFIRMAR')}>Aplicar reagendamiento en agenda segura</button>}
        {estaAbierto(item.estado) && !item.plazo_vencido && <details className="rea-cierre">
          <summary>Cerrar expediente sin acuerdo</summary>
          <label>Motivo de cierre
            <textarea minLength={10} maxLength={500} value={motivosCierre[item.id] || ''}
              onChange={(evento) => setMotivosCierre((valor) => ({ ...valor, [item.id]: evento.target.value }))} />
          </label>
          <button type="button" disabled={(motivosCierre[item.id] || '').trim().length < 10}
            onClick={() => void accionar(item, 'CERRAR_SIN_ACUERDO')}>Cerrar sin modificar reserva</button>
        </details>}
      </TarjetaReagendamiento>
    )}</BandejaExpedientes>
    {aviso && <p role="status" className="rea-exito">{aviso}</p>}
    {error && <p role="alert" className="rea-error">{error}</p>}
  </section>
}

/**
 * Permite responder propuestas o iniciar un cambio por impedimento con evidencia.
 * Conserva borradores por expediente y pausa las consultas periódicas durante escrituras.
 * @param {Object} props Enlace con el estado de la ventana profesional.
 * @param {boolean} props.cargando Indica una operación en curso.
 * @param {Function} props.setCargando Actualiza el bloqueo compartido durante la petición.
 * @returns {import('react').ReactElement} Bandeja profesional y formulario de solicitud.
 */
export function ReagendamientosProfesional({ cargando, setCargando }) {
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [rechazos, setRechazos] = useState({})
  const [editores, setEditores] = useState({})
  const [inicioVisible, setInicioVisible] = useState(false)
  const [politicaVisible, setPoliticaVisible] = useState(false)
  const [politicaAceptada, setPoliticaAceptada] = useState(false)
  const [prestacionId, setPrestacionId] = useState('')
  const [motivoInicio, setMotivoInicio] = useState('')
  const [evidencia, setEvidencia] = useState(null)
  const [editorInicio, setEditorInicio] = useState(alternativasVacias())
  const escribiendo = useRef(false)
  const bandeja = useBandejaReagendamientos(`${API}profesional/`)
  const { cargar } = bandeja
  const items = bandeja.datos?.solicitudes || []
  const prestaciones = bandeja.datos?.prestaciones_disponibles || []
  const prestacionSeleccionada = prestaciones.find((item) => String(item.id_prestacion) === String(prestacionId))
  const disponible = bandeja.estado === 'lista' && !cargando
  useActualizacionInterna(cargar, cargando)

  /**
   * Envía una respuesta profesional y recarga los expedientes tras su registro.
   * @param {Object|null} item Expediente al que corresponde la respuesta.
   * @param {string} accion Acción profesional solicitada.
   * @param {Object} [campos={}] Datos adicionales incorporados después de id y acción.
   * @returns {Promise<void>} Finalización de la operación con errores en el panel.
   */
  async function enviarJson(item, accion, campos = {}) {
    if (escribiendo.current || !disponible) return
    escribiendo.current = true; setCargando(true); setError(''); setAviso('')
    try {
      const respuesta = await solicitudHttp(`${API}profesional/`, {
        method: 'POST', body: JSON.stringify({ id: item?.id, accion, ...campos }),
      })
      setAviso(respuesta.mensaje); await cargar()
    } catch (fallo) { setError(mensajeExcepcion(fallo)) } finally {
      escribiendo.current = false; setCargando(false)
    }
  }

  /**
   * Envía motivo, consentimiento, alternativas y evidencia opcional en multipart.
   * Normaliza las alternativas antes de escribir y limpia el formulario tras la recarga.
   * @param {import('react').FormEvent<HTMLFormElement>} evento Envío de la solicitud.
   * @returns {Promise<void>} Finalización del registro con errores en el panel.
   */
  async function solicitarComoProfesional(evento) {
    evento.preventDefault()
    if (escribiendo.current || !disponible) return
    const alternativas = payloadAlternativas(editorInicio)
    const datos = new FormData()
    datos.set('accion', 'SOLICITAR_PROFESIONAL')
    datos.set('id_prestacion', prestacionId)
    datos.set('motivo', motivoInicio)
    datos.set('acepta_politica', 'true')
    datos.set('politica_version', bandeja.datos?.politica?.version || POLITICA_FALLBACK.version)
    datos.set('alternativas_existentes', JSON.stringify(alternativas.alternativas_existentes))
    datos.set('alternativas_nuevas', JSON.stringify(alternativas.alternativas_nuevas))
    if (evidencia) datos.set('evidencia', evidencia)
    escribiendo.current = true; setCargando(true); setError(''); setAviso('')
    try {
      const respuesta = await solicitudHttp(`${API}profesional/`, { method: 'POST', body: datos })
      setAviso(respuesta.mensaje); await cargar(); setInicioVisible(false)
      setPrestacionId(''); setMotivoInicio(''); setEvidencia(null); setEditorInicio(alternativasVacias())
    } catch (fallo) { setError(mensajeExcepcion(fallo)) } finally {
      escribiendo.current = false; setCargando(false)
    }
  }

  return <section className="rea-panel" id="notificaciones-reagendamiento"
    aria-label="Notificaciones de reagendamiento profesional"
    aria-busy={bandeja.estado === 'cargando' || cargando}>
    <div className="rea-titulo">
      <p>Aquí puedes responder propuestas o iniciar formalmente un cambio por impedimento.</p>
      <button type="button" disabled={cargando} onClick={() => void cargar()}>Actualizar avisos</button></div>
    <EstadoConsulta estado={bandeja.estado} error={bandeja.error} />
    {!inicioVisible && prestaciones.length > 0 && <button type="button" disabled={cargando}
      onClick={() => {
        setPoliticaAceptada(false)
        setPoliticaVisible(true)
      }}>Solicitar reagendamiento por impedimento</button>}
    {inicioVisible && <form onSubmit={solicitarComoProfesional} className="rea-controles">
      <label>Prestación y primera reunión
        <select required value={prestacionId} onChange={(evento) => setPrestacionId(evento.target.value)}>
          <option value="">Selecciona una prestación</option>
          {prestaciones.map((item) => <option value={item.id_prestacion} key={item.id_prestacion}>
            #{item.id_prestacion} · {item.objetivo} · {mostrarHorario(item.bloque_original)}
          </option>)}
        </select>
      </label>
      <label>Motivo del impedimento
        <textarea required minLength={20} maxLength={2000} value={motivoInicio}
          onChange={(evento) => setMotivoInicio(evento.target.value)} />
      </label>
      <label>Evidencia justificativa privada (PDF/JPG/PNG, máximo 5 MB)
        <input required type="file" accept=".pdf,.jpg,.jpeg,.png"
          onChange={(evento) => setEvidencia(evento.target.files?.[0] || null)} />
      </label>
      <EditorAlternativas disponibles={prestacionSeleccionada?.bloques_disponibles || []}
        valor={editorInicio} onChange={setEditorInicio} disabled={cargando} />
      <button type="submit" disabled={cargando || !prestacionId || motivoInicio.trim().length < 20 || !evidencia || !tieneAlternativas(editorInicio)}>
        Enviar solicitud formal
      </button>
      <button type="button" disabled={cargando} onClick={() => {
        setInicioVisible(false)
        setPoliticaAceptada(false)
      }}>Cancelar</button>
    </form>}

    <BandejaExpedientes items={items}>{item => (
      <TarjetaReagendamiento key={item.id} caso={item} actor="PROFESIONAL">
        {puedeResponderPropuesta(item) && <div className="rea-controles">
          <button type="button" onClick={() => void enviarJson(item, 'ACEPTAR')}>Aceptar bloque propuesto</button>
          {puedeContraproponer(item) && <label>Motivo del rechazo excepcional
            <textarea minLength={10} maxLength={500} value={rechazos[item.id] || ''}
              onChange={(evento) => setRechazos((valor) => ({ ...valor, [item.id]: evento.target.value }))} />
          </label>}
          {puedeContraproponer(item) && <EditorAlternativas disponibles={item.bloques_disponibles || []}
            valor={editores[item.id] || alternativasVacias()}
            onChange={(valor) => setEditores((actual) => ({ ...actual, [item.id]: valor }))} />}
          {puedeContraproponer(item) && <button type="button" disabled={(rechazos[item.id] || '').trim().length < 10 || !tieneAlternativas(editores[item.id])}
            onClick={() => void enviarJson(item, 'RECHAZAR_CON_ALTERNATIVAS', {
              motivo: rechazos[item.id], ...payloadAlternativas(editores[item.id]),
            })}>Rechazar y enviar única contrapropuesta</button>}
        </div>}
        {puedeEntregarDisponibilidad(item) && <div className="rea-controles">
          <EditorAlternativas disponibles={item.bloques_disponibles || []}
            valor={editores[item.id] || alternativasVacias()}
            onChange={(valor) => setEditores((actual) => ({ ...actual, [item.id]: valor }))} />
          <button type="button" disabled={!tieneAlternativas(editores[item.id])}
            onClick={() => void enviarJson(item, 'OFRECER_ALTERNATIVAS', payloadAlternativas(editores[item.id]))}>
            Enviar disponibilidad adicional
          </button>
        </div>}
      </TarjetaReagendamiento>
    )}</BandejaExpedientes>
    {politicaVisible && <ModalPolitica politica={bandeja.datos?.politica}
      aceptada={politicaAceptada} onAceptada={setPoliticaAceptada}
      onContinuar={() => {
        setPoliticaVisible(false)
        setInicioVisible(true)
        setPoliticaAceptada(false)
      }}
      onCerrar={() => { setPoliticaVisible(false); setPoliticaAceptada(false) }} />}
    {aviso && <p role="status" className="rea-exito">{aviso}</p>}
    {error && <p role="alert" className="rea-error">{error}</p>}
  </section>
}
