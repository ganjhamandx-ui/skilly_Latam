import ValidacionProfesionalGrafico from './ValidacionProfesionalGrafico.jsx'
import GraficoEstadoFinanciero from './GraficoEstadoFinanciero.jsx'
import './AnilloDistribucion.css'
import { formatoMonetario } from './precios.mjs'
import { useCallback, useEffect, useRef, useState } from 'react'
import AdminNavegacion from './AdminNavegacion.jsx'
import MarcaSkilly from './MarcaSkilly.jsx'
import VentanaAdministracion from './VentanaAdministracion.jsx'
import { etiquetaEstado, numeroIndicador, prepararIndicadores } from './indicadoresDatos.mjs'
import { mensajeApi, mensajeExcepcion } from './mensajesApi.mjs'
import useCargaAsincrona from './useCargaAsincrona.js'
import './Administracion.css'
import './IndicadoresAdministracion.css'

const rutaIndicadores = '/api/backoffice/indicadores/'
const periodo = 60_000
const reloj = new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const tarjetas = [
  { clave: 'profesionales', titulo: 'Profesionales', detalle: 'Validación' },
  { clave: 'solicitudes', titulo: 'Solicitudes', detalle: 'Estados de solicitud' },
  { clave: 'prestaciones', titulo: 'Prestaciones', detalle: 'Estados del servicio' },
  { clave: 'pagos', titulo: 'Pagos', detalle: 'Estados y montos' },
]

const trazos = {
  profesionales: 'M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM2 21v-1a7 6 0 0 1 14 0v1ZM15 3a4 4 0 0 1 1 8m1 3q5 1 5 6h-2',
  solicitudes: 'M8 5H5v16h14V5h-3M9 3h6v4H9zM8 11h.5m3.5 0h4m-8 5h.5m3.5 0h4',
  prestaciones: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  pagos: 'M5 4h14q3 0 3 3v10q0 3-3 3H5q-3 0-3-3V7q0-3 3-3ZM2 9h20M6 15h5',
  actualizar: 'M21 4v6h-6M3 20v-6h6M4 9a8.5 8.5 0 0 1 14-3l3 4M3 14l3 4a8.5 8.5 0 0 0 14-3',
  validaciones: 'M4 12l5 5L20 5',
  propuestas: 'M12 3l9 9-9 9-9-9z',
  reclamos: 'M5 22V4c5-5 9 4 15 0v10c-6 4-10-5-15 0',
  expedientes: 'M3 20V5h7l2 3h9v12zM3 10h18',
  comision: 'M5 19 19 5M9 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0m11 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  cancelaciones: 'M5 12h14',
  cuentas: 'M3 4h18v16H3zM3 9h18m-5 4h5',
  indicadores: 'M3 20V11h3v9zm7 0V7h3v13zm7 0V3h3v17z',
  trazabilidad: 'M6 6h11a4 4 0 0 1 0 8H8a3 3 0 0 0 0 6h9M8 3 5 6l3 3m8 8 3 3-3 3',
  retroalimentacion: 'M3 5h18v14H3zM3 6l9 7 9-7',
  informacion: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 11v5m0-9v.4',
}

/**
 * Dibuja el pictograma asociado al indicador sin repetir su etiqueta accesible.
 * @param {Object} props Propiedades de IconoIndicador.
 * @param {string} props.nombre Nombre del icono de la tarjeta.
 * @returns {import('react').ReactElement} Icono decorativo.
 */
function IconoIndicador({ nombre }) {
  return <svg className="ind-icono" aria-hidden="true" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d={trazos[nombre]} />
  </svg>
}

/**
 * Aísla el degradado ornamental de cada tarjeta para evitar identificadores SVG compartidos.
 * @param {Object} props Propiedades de OndasKpi.
 * @param {string} props.clave Identificador de la métrica.
 * @returns {import('react').ReactElement} Motivo de fondo.
 */
function OndasKpi({ clave }) {
  const id = 'onda-' + clave
  return <svg className="ind-ondas" viewBox="0 0 120 100" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id={id} x1=".3" y1="0" x2=".8" y2="1">
        <stop stopColor="currentColor" />
        <stop offset=".7" stopColor="currentColor" stopOpacity=".56" />
        <stop offset="1" stopColor="currentColor" stopOpacity=".12" />
      </linearGradient>
    </defs>
    <path d="M0 100C61 85 48 28 120 2V100Z" fill="currentColor" opacity=".10" />
    <path d="M0 100C58 92 73 37 120 23V100Z" fill="currentColor" opacity=".19" />
    <path d="M0 100C55 94 76 66 120 53V100Z" fill={`url(#${id})`} />
    <path d="M0 100C55 94 76 66 120 53" fill="none" stroke="var(--sk-superficie)" strokeOpacity=".8" />
  </svg>
}

const vistas = {
  validaciones: '/administracion/validaciones',
  propuestas: '/administracion/propuestas',
  cancelaciones: '/administracion/expedientes-cancelacion',
}
/**
 * Aplica el formato numérico del panel a una magnitud.
 * @param {number} valor Valor del indicador.
 * @returns {string} Número localizado.
 */
const formatear = valor => numeroIndicador.format(valor)
/**
 * Expresa en pesos chilenos los importes del resumen financiero.
 * @param {number} valor Valor ya expresado en CLP.
 * @returns {string} Monto con su código de moneda.
 */
const moneda = valor => formatear(valor) + ' CLP'

/**
 * Consulta los indicadores sin caché y conserva el estado de los errores de acceso.
 * @param {string} ruta URL de consulta administrativa.
 * @param {AbortSignal} signal Cancelación de la lectura anterior.
 * @returns {Promise<Object>} Cuerpo JSON recibido.
 * @throws {Error} Si falla el transporte o la respuesta no es satisfactoria.
 */
async function leerIndicadores(ruta, signal) {
  const respuesta = await fetch(ruta, {
    credentials: 'same-origin', cache: 'no-store', signal,
    headers: { Accept: 'application/json' },
  })
  const dato = await respuesta.json().catch(() => null)
  if (!respuesta.ok) {
    const fallo = new Error(mensajeApi(dato, respuesta.status))
    fallo.estado = respuesta.status
    throw fallo
  }
  return dato
}

/**
 * Solicita la variante resumida y valida sus series antes de exponerlas al panel.
 * @param {AbortSignal} signal Señal de la lectura vigente.
 * @returns {Promise<Object>} Indicadores y series preparadas.
 * @throws {Error} Si falla la consulta o hay magnitudes inconsistentes.
 */
const consultarResumen = async signal => prepararIndicadores(await leerIndicadores(rutaIndicadores + '?resumen=1', signal))

/**
 * Pide el desglose únicamente al consultar el detalle de retenciones.
 * @param {AbortSignal} signal Señal de la consulta del detalle.
 * @returns {Promise<Object>} Respuesta que incluye detalle_retenciones.
 * @throws {Error} Si la consulta falla o el desglose no es un arreglo.
 */
async function consultarRetenciones(signal) {
  const datos = await leerIndicadores(rutaIndicadores, signal)
  if (!Array.isArray(datos?.detalle_retenciones)) throw new Error('No pudimos leer el desglose de fondos retenidos.')
  return datos
}

/**
 * Gestiona la carga y los avisos de la consulta detallada de fondos retenidos.
 * @returns {import('react').ReactElement} Detalle de retenciones o el estado de la consulta.
 */
function DetalleRetenciones() {
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const mostrarError = useCallback(fallo => setError(mensajeExcepcion(fallo)), [])
  const recargar = useCargaAsincrona(consultarRetenciones, setDatos, mostrarError)

  if (error) return <div className="ind-aviso">
    <p role="alert">{error}</p>
    <button className="sk-boton sk-boton--secundario" type="button" onClick={() => {
      setError('')
      void recargar()
    }}>Volver a consultar</button>
  </div>
  if (!datos) return <p role="status">Consultando fondos retenidos…</p>
  return <>
    <p className="adm-nota">Solo pagos con estado retenido. El neto del profesional se muestra por separado de los fondos liberados.</p>
    <dl className="ind-pie-financiero">
      <div><dt>Total retenido en CLP</dt><dd>{moneda(datos.resumen_financiero.monto_retenido_clp)}</dd></div>
      <div><dt>Operaciones retenidas</dt><dd>{formatear(datos.detalle_retenciones.length)}</dd></div>
    </dl>
    {datos.detalle_retenciones.length ? <ul className="ind-lista">
      {datos.detalle_retenciones.map(pago => <li key={pago.id_pago}>
        <strong>Pago #{pago.id_pago} · Prestación #{pago.id_prestacion}</strong>
        <span>Solicitud #{pago.id_solicitud} · Profesional #{pago.id_profesional}: {pago.profesional}</span>
        <span>Retenido: {formatoMonetario(pago.monto_total, pago.moneda)} · Comisión aplicada: {formatoMonetario(pago.monto_comision, pago.moneda)}</span>
        <span>Neto del profesional: {formatoMonetario(pago.monto_neto, pago.moneda)}</span>
      </li>)}
    </ul> : <p className="adm-vacio">No hay pagos retenidos.</p>}
  </>
}

/**
 * Compara magnitudes de revisión utilizando el mayor valor como escala común.
 * @param {Object} props Propiedades de ComparacionIndicadores.
 * @param {Object[]} props.filas Categorías de trabajo pendientes.
 * @param {string} props.vacio Mensaje cuando todas las cantidades son cero.
 * @returns {import('react').ReactElement} Valores, barras proporcionales y estado vacío.
 */
function ComparacionIndicadores({ filas, vacio }) {
  const maximo = Math.max(0, ...filas.map(({ valor }) => valor))
  return <>
    <dl className="ind-barras">
      {filas.map(({ id, etiqueta, valor, tono }) => <div key={id}>
        <dt>{vistas[id] ? <a href={vistas[id]}>{etiqueta} <span aria-hidden="true">↗</span></a> : etiqueta}</dt>
        <dd>{formatear(valor)}</dd>
        <dd className="ind-pista" aria-hidden="true">
          {valor > 0 && <span style={{ '--material': `var(--grafico-${tono})`, width: valor / maximo * 100 + '%' }} />}
        </dd>
      </div>)}
    </dl>
    {maximo === 0 && <p className="ind-vacio"><IconoIndicador nombre="informacion" />{vacio}</p>}
  </>
}

/**
 * Gestiona el resumen de administración y la apertura del detalle de indicadores.
 * Cancela lecturas obsoletas y retira los datos visibles si el servidor deniega el acceso.
 * @returns {import('react').ReactElement} Panel de indicadores, estados de consulta y desglose seleccionado.
 */
export default function IndicadoresAdministracion() {
  const [lectura, setLectura] = useState(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [detalle, setDetalle] = useState(null)
  const consulta = useRef(null)
  const accesoDenegado = useRef(false)

  /**
   * Impide lecturas simultáneas y suspende la actualización periódica si se pierde el permiso.
   * @param {boolean} [manual] Distingue un reintento explícito de la actualización periódica.
   * @returns {Promise<void>} Actualización del resumen, hora de lectura o aviso de error.
   */
  const recargar = useCallback(async (manual = false) => {
    if (consulta.current || (accesoDenegado.current && !manual)) return
    const control = new AbortController()
    consulta.current = control
    setCargando(true)
    try {
      const datos = await consultarResumen(control.signal)
      if (control.signal.aborted) return
      accesoDenegado.current = false
      setLectura({ datos, fecha: new Date() })
      setError('')
    } catch (fallo) {
      if (control.signal.aborted) return
      if ([401, 403].includes(fallo.estado)) {
        accesoDenegado.current = true
        setLectura(null)
        setDetalle(null)
      }
      setError(mensajeExcepcion(fallo))
    } finally {
      if (consulta.current === control) {
        consulta.current = null
        setCargando(false)
      }
    }
  }, [])

  useEffect(() => {
    let vigente = true
    /**
     * Evita consultas periódicas mientras el documento esté oculto.
     */
    const consultarVisible = () => {
      if (document.visibilityState !== 'hidden') void recargar()
    }
    queueMicrotask(() => { if (vigente) void recargar() })
    const intervalo = window.setInterval(consultarVisible, periodo)
    document.addEventListener('visibilitychange', consultarVisible)
    return () => {
      vigente = false
      window.clearInterval(intervalo)
      document.removeEventListener('visibilitychange', consultarVisible)
      consulta.current?.abort()
      consulta.current = null
    }
  }, [recargar])

  const datos = lectura?.datos
  const tarjeta = tarjetas.find(item => item.clave === detalle)
  const esRetencion = detalle === 'retenciones'
  const filas = tarjeta ? datos?.estados[tarjeta.clave] : null

  return (
    <div className="adm-pagina ind-pagina">
      <header className="adm-header">
        <div className="ind-marca">
          <MarcaSkilly href="/administracion" etiqueta="Skilly, ir a administración" />
          <span>Latam</span>
        </div>
        <nav aria-label="Enlaces principales">
          <a href="/administracion">Administración</a>
          <a href="/">Marketplace</a>
        </nav>
      </header>
      <AdminNavegacion activo="indicadores" Icono={IconoIndicador}>
        <div className="ind-contexto">
          <IconoIndicador nombre="prestaciones" />
          <div><strong>Administración</strong><span>Panel de gestión</span></div>
        </div>
      </AdminNavegacion>
      <main className="adm-contenedor ind-contenido">
        <section className="ind-cabecera" aria-labelledby="ind-titulo">
          <div>
            <span className="sk-etiqueta">Administración</span>
            <h1 id="ind-titulo">Indicadores de SKILLY</h1>
            <p>Consulta el estado de los profesionales, la carga de revisión y los fondos registrados.</p>
          </div>
          <div className="ind-actualizacion">
            <button type="button" className="sk-boton" disabled={cargando} onClick={() => void recargar(true)}>
              <IconoIndicador nombre="actualizar" />
              {cargando ? 'Actualizando…' : 'Actualizar datos'}
            </button>
            <p role="status">
              {lectura ? <time dateTime={lectura.fecha.toISOString()}>Actualizado a las {reloj.format(lectura.fecha)}</time>
                : cargando ? 'Consultando datos…' : 'Sin datos disponibles'}
            </p>
          </div>
        </section>

        {error && <p className="ind-aviso" role="alert">{error}{lectura && ' Se muestran los datos de la última consulta completada.'}</p>}

        {datos && <>
          <section className="ind-kpis" aria-label="Resumen general">
            {tarjetas.map(({ clave, titulo, detalle: descripcion }) => (
              <button className="ind-kpi sk-panel" key={clave} type="button" onClick={() => setDetalle(clave)}>
                <IconoIndicador nombre={clave} />
                <span>{titulo}</span>
                <strong>{formatear(datos.indicadores[clave])}</strong>
                <small>{descripcion} <span aria-hidden="true">↗</span></small>
                <OndasKpi clave={clave} />
              </button>
            ))}
          </section>

          <div className="ind-graficos">
            <section className="ind-grafico sk-panel" aria-labelledby="ind-profesionales">
              <h2 id="ind-profesionales">Validación profesional</h2>
              <p>Perfiles registrados por estado de validación.</p>
              <ValidacionProfesionalGrafico filas={datos.profesionales} total={datos.indicadores.profesionales} />
            </section>

            <section className="ind-grafico sk-panel" aria-labelledby="ind-operaciones">
              <h2 id="ind-operaciones">Carga de revisión</h2>
              <p>Casos abiertos por bandeja administrativa.</p>
              <ComparacionIndicadores filas={datos.operaciones} vacio="No hay casos abiertos en estas bandejas." />
            </section>

            <section className="ind-grafico sk-panel" aria-labelledby="ind-finanzas">
              <h2 id="ind-finanzas">Estado financiero</h2>
              <p>Importes por estado de pago, en pesos chilenos.</p>
              <GraficoEstadoFinanciero filas={datos.pagos} />
              {datos.estados.pagos.filter(fila => fila.moneda !== 'CLP').map(fila =>
                <p key={fila.estado + fila.moneda}>{etiquetaEstado(fila.estado)} · {formatoMonetario(fila.monto_total, fila.moneda)}</p>)}
              <dl className="ind-pie-financiero">
                <div><dt>Comisión de pagos liberados</dt><dd>{moneda(datos.resumen_financiero.comision_pagos_liberados_clp)}</dd></div>
                <div><dt>Neto de pagos liberados</dt><dd>{moneda(datos.resumen_financiero.neto_pagos_liberados_clp)}</dd></div>
              </dl>
              <button className="sk-boton sk-boton--secundario" type="button" onClick={() => setDetalle('retenciones')}>
                <IconoIndicador nombre="indicadores" />
                Ver desglose de fondos retenidos <span aria-hidden="true">↗</span>
              </button>
            </section>
          </div>
        </>}

        {!datos && cargando && <div className="ind-espera" aria-hidden="true"><span /><span /><span /></div>}
      </main>

      <VentanaAdministracion abierta={!!detalle} titulo={esRetencion ? 'Detalle de fondos retenidos' : (tarjeta?.titulo || '') + ' por estado'}
        onCerrar={() => setDetalle(null)}>
        {esRetencion ? <DetalleRetenciones /> : filas?.length ? <ul className="ind-lista">
          {filas.map(fila => <li key={JSON.stringify([fila.estado, fila.moneda])}>
            <div className="ind-fila-detalle">
              <strong>{etiquetaEstado(fila.estado)}</strong><span className="sk-estado sk-estado--info">{formatear(fila.cantidad)}</span>
            </div>
            {detalle === 'pagos' && <span>Total: {formatoMonetario(fila.monto_total, fila.moneda)} · Comisión: {formatoMonetario(fila.monto_comision, fila.moneda)} · Neto: {formatoMonetario(fila.monto_neto, fila.moneda)}</span>}
          </li>)}
        </ul> : <p className="adm-vacio">No hay registros en esta categoría.</p>}
      </VentanaAdministracion>
    </div>
  )
}
