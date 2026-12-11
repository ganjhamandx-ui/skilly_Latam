import { useEffect, useId, useRef, useState } from 'react'
import { trazarValidacion, nombresEstado } from './distribucionValidacion.mjs'
import { numeroIndicador } from './indicadoresDatos.mjs'
import AcabadoSector from './AcabadoSector.jsx'
import useSeleccionGrafico from './useSeleccionGrafico.js'
import { corona } from './geometriaAnillo.mjs'

const colores = {
  APROBADO: 'var(--sk-primario)', PENDIENTE: 'var(--sk-plata)',
  EN_REVISION: 'var(--sk-indigo)', RECHAZADO: 'color-mix(in srgb, var(--sk-error) 30%, var(--sk-primario))',
}

/**
 * Adapta la distribución de validaciones al ancho del contenedor y a la medición real del texto.
 * @param {Object} props Propiedades de ValidacionProfesionalGrafico.
 * @param {Object[]} props.filas Conteos por estado de validación.
 * @param {number} props.total Total de profesionales del resumen.
 * @returns {import('react').ReactElement} Anillo y detalle accesible del estado activo.
 */
export default function ValidacionProfesionalGrafico({ filas, total }) {
  const uid = useId()
  const caja = useRef(null)
  const { activo, controles } = useSeleccionGrafico(caja)
  // Se estima el ancho solo hasta disponer de la primera medición del contenedor y de la fuente.
  const [medidas, setMedidas] = useState({ ancho: 300, medir: texto => texto.length * 8 })

  useEffect(() => {
    const elemento = caja.current
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.font = '650 13px ' + getComputedStyle(elemento).fontFamily
    const medir = texto => ctx.measureText(texto).width
    const observador = new ResizeObserver(([entrada]) => {
      const ancho = Math.floor(entrada.contentRect.width)
      if (ancho > 0) setMedidas(prev => prev.ancho === ancho && prev.medir === medir ? prev : { ancho, medir })
    })
    observador.observe(elemento)
    return () => observador.disconnect()
  }, [])

  const { ancho, medir } = medidas
  const suma = filas.reduce((n, f) => n + f.valor, 0)
  const { radio, grosor, piezas, arriba, alto } = trazarValidacion(suma === total && total > 0 ? filas : [], total, ancho, medir)
  // El resumen agrupa solo perfiles presentes. Registro crea PENDIENTE y la
  // resolución de entrevista de Django admite APROBADO y RECHAZADO.
  const estados = [...new Set(['PENDIENTE', 'APROBADO', 'RECHAZADO', ...filas.map(f => f.id)])]
  const amplitud = 360 / estados.length
  const margen = Math.min(2, amplitud * .12)
  const borde = estados.map((id, i) => {
    const pieza = piezas.find(p => p.id === id)
    const fila = filas.find(f => f.id === id)
    const nombre = pieza?.nombre ?? nombresEstado[id] ?? fila.etiqueta
    const contorno = corona(radio + 12, radio + 6, i * amplitud - 90 + margen,
      (i + 1) * amplitud - 90 - margen, .87 + grosor / (2 * radio))
    return { id, nombre, valor: fila?.valor ?? 0, porcentaje: pieza?.porcentaje ?? '0 %', pieza, contorno }
  })
  const activa = borde.find(p => p.id === activo)
  /**
   * Describe la categoría para que su magnitud se pueda consultar sin interpretar el color.
   * @param {Object} p Sector con su geometría y su estado.
   * @returns {string} Nombre, recuento y porcentaje del estado.
   */
  const descripcion = p => `${p.nombre} — ${numeroIndicador.format(p.valor)} ${p.valor === 1 ? 'profesional' : 'profesionales'} — ${p.porcentaje}`
  /**
   * Asigna un prefijo propio al sector dentro de esta instancia del gráfico.
   * @param {Object} p Sector con su geometría y su estado.
   * @returns {string} Clave de las definiciones SVG.
   */
  const material = p => uid + '-' + p.indice
  /**
   * Resuelve el acabado de una superficie concreta del anillo.
   * @param {Object} p Sector con su geometría y su estado.
   * @param {string} acabado Tipo de degradado.
   * @returns {string} Referencia al material local.
   */
  const pintura = (p, acabado) => `url(#${material(p)}-${acabado})`
  /**
   * Elige el color del estado con una alternativa para categorías desconocidas.
   * @param {Object} p Sector con su geometría y su estado.
   * @param {number} i Posición de la categoría.
   * @returns {string} Variable o expresión de color CSS.
   */
  const tono = (p, i) => colores[p.id] || (i % 2 ? 'var(--sk-lavanda-clara)' : 'var(--sk-texto-auxiliar)')
  /**
   * Expone el desplazamiento de selección calculado por la geometría del sector.
   * @param {Object} p Sector con su geometría y su estado.
   * @returns {Object} Variables CSS de la traslación.
   */
  const estiloPieza = p => ({ '--dx': p.dx + 'px', '--dy': p.dy + 'px' })

  return <div ref={caja} className="vg-validacion">
    {!piezas.length ? <p>{total === 0 && suma === 0 ? 'Aún no hay profesionales registrados.' : 'La distribución por estado no coincide con el total registrado.'}</p> : <>
      <svg role="group" aria-label={`Validación profesional. ${total} en total`}
        className="vg-lienzo" viewBox={`${-ancho / 2} ${arriba} ${ancho} ${alto}`}>
        <defs>
          {piezas.map((p, i) => <AcabadoSector key={p.id} id={material(p)} color={tono(p, i)} r={radio} />)}
          <linearGradient id={uid + '-vidrio'} x2=".6" y2="1"><stop stopColor="var(--sk-noche-hover)" />
            <stop offset=".55" stopColor="var(--sk-plata)" stopOpacity=".17" /><stop offset="1" stopColor="var(--sk-noche)" />
          </linearGradient>
          <radialGradient id={uid + '-sombra'}><stop stopColor="var(--sk-noche)" /><stop offset=".72" stopColor="var(--sk-noche)" stopOpacity=".85" /><stop offset="1" stopColor="var(--sk-noche)" stopOpacity="0" /></radialGradient>
        </defs>
        <ellipse aria-hidden="true" cy={grosor + 5} rx={radio * 1.13} ry={radio * .93} fill={`url(#${uid}-sombra)`} />
        <g aria-hidden="true" transform={`translate(0 ${grosor / 2})`}>
          {borde.map(b => <path key={b.id} d={b.contorno} className="vg-borde-estado"
            data-activa={b.id === activo} data-vacio={b.valor === 0}
            fill={b.pieza ? pintura(b.pieza, 'superior') : `url(#${uid}-vidrio)`} />)}
        </g>
        <g className="vg-total" aria-hidden="true"><text y="0">{numeroIndicador.format(total)}</text><text y="16">en total</text></g>
        {/* Primero se pintan los cantos y luego todas las superficies, para respetar la oclusión. */}
        {piezas.map(p => <g key={p.id} aria-hidden="true" className="vg-pieza" data-activa={activa?.id === p.id} style={estiloPieza(p)}>
          <path d={p.cortes} fill={pintura(p, 'hueco')} /><path d={p.hueco} fill={pintura(p, 'hueco')} />
          <path d={p.frente} fill={pintura(p, 'canto')} />
        </g>)}
        {piezas.map(p => <g key={p.id} aria-hidden="true" className="vg-pieza" data-activa={activa?.id === p.id} style={estiloPieza(p)}>
          <path d={p.cara} fill={pintura(p, 'superior')} stroke={piezas.length > 1 ? 'var(--sk-noche)' : 'none'} strokeWidth="1.4" />
          <path d={p.cara} fill={pintura(p, 'reflejo')} />
          <path d={p.cara} fill={pintura(p, 'destello')} />
          <path d={p.borde} fill={pintura(p, 'bisel')} /><path d={p.labio} fill={pintura(p, 'bisel')} />
          <path d={p.filo} fill="var(--sk-lavanda-clara)" fillOpacity=".65" />
          {p.junta && <path d={p.junta} stroke="var(--sk-noche)" strokeWidth="1.8" />}
          {p.dentro && <text x={p.posicion[0]} y={p.posicion[1]} className="vg-porcentaje">{p.porcentaje}</text>}
        </g>)}
        {borde.map(b => {
          const p = b.pieza
          return <g key={b.id} className="vg-control" role="button" tabIndex="0"
          aria-label={descripcion(b)} aria-describedby={activo === b.id ? uid + '-info' : undefined}
          data-activa={activo === b.id} style={p ? estiloPieza(p) : undefined} {...controles(b.id)}>
          <path className="vg-contacto-borde" d={b.contorno} transform={`translate(0 ${grosor / 2})`} />
          {p && <><g className="vg-contacto">
            <path d={p.cara} /><path d={p.frente} /><path d={p.hueco} />
            <g className="vg-contacto-movil"><path d={p.cara} /><path d={p.frente} /><path d={p.hueco} /></g>
          </g>
          <g className="vg-anotacion">
            <polyline points={p.guia} />
            <line x1={p.ancla[0]} y1={p.ancla[1]} x2={p.ancla[0] + p.dx} y2={p.ancla[1] + p.dy} />
            <g className="vg-punto"><circle cx={p.ancla[0]} cy={p.ancla[1]} r="2.3" /></g>
            <text x={p.x} y={p.y + 15} textAnchor={p.alinear}>
              {p.lineas.map((l, i) => <tspan key={i} x={p.x} dy={i ? 15 : 0}>{l}</tspan>)}
            </text>
          </g></>}
        </g>})}
      </svg>
      <div className="vg-reserva-tooltip">
        <div className="vg-clave-borde" aria-hidden={!!activa} data-oculta={!!activa}>
          <span>Borde por estado · Interior por cantidad</span>
          <ul>{borde.map(b => <li key={b.id} data-vacio={b.valor === 0}>{b.nombre} <b>{b.valor}</b></li>)}</ul>
        </div>
        {activa && <div role="tooltip" id={uid + '-info'} className="vg-tooltip">{descripcion(activa)}</div>}</div>
    </>}
  </div>
}
