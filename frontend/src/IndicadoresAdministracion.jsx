import { useCallback, useEffect, useRef, useState } from 'react'
import AdminNavegacion from './AdminNavegacion.jsx'
import MarcaSkilly from './MarcaSkilly.jsx'
import VentanaAdministracion from './VentanaAdministracion.jsx'
import { etiquetaEstado, numeroIndicador, prepararIndicadores, segmentosIndicador } from './indicadoresDatos.mjs'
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
const vistas = {
  validaciones: '/administracion/validaciones',
  propuestas: '/administracion/propuestas',
  cancelaciones: '/administracion/expedientes-cancelacion',
}
const formatear = valor => numeroIndicador.format(valor)
const moneda = valor => formatear(valor) + ' CLP'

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

const consultarResumen = async signal => prepararIndicadores(await leerIndicadores(rutaIndicadores + '?resumen=1', signal))

async function consultarRetenciones(signal) {
  const datos = await leerIndicadores(rutaIndicadores, signal)
  if (!Array.isArray(datos?.detalle_retenciones)) throw new Error('No pudimos leer el desglose de fondos retenidos.')
  return datos
}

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
      <div><dt>Total retenido</dt><dd>{moneda(datos.resumen_financiero.monto_retenido_clp)}</dd></div>
      <div><dt>Operaciones retenidas</dt><dd>{formatear(datos.detalle_retenciones.length)}</dd></div>
    </dl>
    {datos.detalle_retenciones.length ? <ul className="ind-lista">
      {datos.detalle_retenciones.map(pago => <li key={pago.id_pago}>
        <strong>Pago #{pago.id_pago} · Prestación #{pago.id_prestacion}</strong>
        <span>Solicitud #{pago.id_solicitud} · Profesional #{pago.id_profesional}: {pago.profesional}</span>
        <span>Retenido: {moneda(pago.monto_total_clp)} · Comisión aplicada: {moneda(pago.monto_comision_clp)}</span>
        <span>Neto del profesional: {moneda(pago.monto_neto_profesional_clp)}</span>
      </li>)}
    </ul> : <p className="adm-vacio">No hay pagos retenidos.</p>}
  </>
}

function Anillo({ filas, total }) {
  const segmentos = segmentosIndicador(filas)
  return <>
    <div className="ind-anillo" style={segmentos.length ? { '--ind-segmentos': segmentos.join(', ') } : undefined} aria-hidden="true">
      <div><strong>{formatear(total)}</strong><span>registrados</span></div>
    </div>
    {filas.length ? <dl className="ind-leyenda">
      {filas.map(({ id, etiqueta, valor, tono }) => <div key={id}>
        <dt><span className="ind-muestra" data-tono={tono} aria-hidden="true" />{etiqueta}</dt><dd>{formatear(valor)}</dd>
      </div>)}
    </dl> : <p className="ind-vacio">Aún no hay profesionales registrados.</p>}
  </>
}

function Barras({ filas, formato = formatear, vacio }) {
  const maximo = Math.max(0, ...filas.map(({ valor }) => valor))
  return <>
    <dl className="ind-barras">
      {filas.map(({ id, etiqueta, valor, tono }) => <div key={id}>
        <dt>{vistas[id] ? <a href={vistas[id]}>{etiqueta} <span aria-hidden="true">↗</span></a> : etiqueta}</dt>
        <dd>{formato(valor)}</dd>
        <dd className="ind-pista" aria-hidden="true"><span data-tono={tono} style={{ width: (maximo ? valor / maximo * 100 : 0) + '%' }} /></dd>
      </div>)}
    </dl>
    {maximo === 0 && <p className="ind-vacio">{vacio}</p>}
  </>
}

export default function IndicadoresAdministracion() {
  const [lectura, setLectura] = useState(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [detalle, setDetalle] = useState(null)
  const consulta = useRef(null)
  const accesoDenegado = useRef(false)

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
        <MarcaSkilly href="/administracion" etiqueta="Skilly, ir a administración" />
        <nav aria-label="Enlaces principales">
          <a href="/administracion">Administración</a>
          <a href="/">Marketplace</a>
        </nav>
      </header>
      <AdminNavegacion activo="indicadores" />
      <main className="adm-contenedor ind-contenido">
        <section className="ind-cabecera" aria-labelledby="ind-titulo">
          <div>
            <span className="sk-etiqueta">Administración</span>
            <h1 id="ind-titulo">Indicadores de SKILLY</h1>
            <p>Consulta el estado de los profesionales, la carga de revisión y los fondos registrados.</p>
          </div>
          <div className="ind-actualizacion">
            <button type="button" className="sk-boton" disabled={cargando} onClick={() => void recargar(true)}>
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
                <span>{titulo}</span>
                <strong>{formatear(datos.indicadores[clave])}</strong>
                <small>{descripcion} <span aria-hidden="true">↗</span></small>
              </button>
            ))}
          </section>

          <div className="ind-graficos">
            <section className="ind-grafico sk-panel" aria-labelledby="ind-profesionales">
              <h2 id="ind-profesionales">Validación profesional</h2>
              <p>Perfiles registrados por estado de validación.</p>
              <Anillo filas={datos.profesionales} total={datos.indicadores.profesionales} />
            </section>

            <section className="ind-grafico sk-panel" aria-labelledby="ind-operaciones">
              <h2 id="ind-operaciones">Carga de revisión</h2>
              <p>Casos abiertos por bandeja administrativa.</p>
              <Barras filas={datos.operaciones} vacio="No hay casos abiertos en estas bandejas." />
            </section>

            <section className="ind-grafico sk-panel" aria-labelledby="ind-finanzas">
              <h2 id="ind-finanzas">Estado financiero</h2>
              <p>Importes por estado de pago, en pesos chilenos.</p>
              <Barras filas={datos.pagos} formato={moneda} vacio="No se registran fondos retenidos o liberados." />
              <dl className="ind-pie-financiero">
                <div><dt>Comisión de pagos liberados</dt><dd>{moneda(datos.resumen_financiero.comision_pagos_liberados_clp)}</dd></div>
                <div><dt>Neto de pagos liberados</dt><dd>{moneda(datos.resumen_financiero.neto_pagos_liberados_clp)}</dd></div>
              </dl>
              <button className="sk-boton sk-boton--secundario" type="button" onClick={() => setDetalle('retenciones')}>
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
          {filas.map(fila => <li key={fila.estado ?? 'sin-estado'}>
            <div className="ind-fila-detalle">
              <strong>{etiquetaEstado(fila.estado)}</strong><span className="sk-estado sk-estado--info">{formatear(fila.cantidad)}</span>
            </div>
            {detalle === 'pagos' && <span>Total: {moneda(fila.monto_total_clp)} · Comisión: {moneda(fila.comision_calculada_clp)} · Neto: {moneda(fila.neto_profesional_calculado_clp)}</span>}
          </li>)}
        </ul> : <p className="adm-vacio">No hay registros en esta categoría.</p>}
      </VentanaAdministracion>
    </div>
  )
}
