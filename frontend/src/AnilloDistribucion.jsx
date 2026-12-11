import { useId, useState } from 'react'
import { numeroIndicador, segmentosIndicador } from './indicadoresDatos.mjs'
import { geometriaSector } from './geometriaAnillo.mjs'
import './AnilloDistribucion.css'

const porcentaje = new Intl.NumberFormat('es-CL', { style: 'percent', maximumFractionDigits: 1 })

/**
 * Prepara las superficies de un sector a partir de una variable de la paleta.
 * @param {Object} props Propiedades de Material.
 * @param {string} props.prefijo Identificador único del material.
 * @param {string} props.tono Clave cromática de la categoría.
 * @returns {import('react').ReactElement} Definiciones SVG para cara y paredes.
 */
function Material({ prefijo, tono }) {
  return <g style={{ '--material': `var(--grafico-${tono})` }}>
    <linearGradient id={prefijo + '-cara'} x1="0%" y1="0%" x2="72%" y2="100%">
      <stop className="sk-metal-brillo" /><stop offset=".26" className="sk-metal-claro" />
      <stop offset=".60" className="sk-metal-color" /><stop offset=".8" className="sk-metal-medio" /><stop offset="1" className="sk-metal-claro" />
    </linearGradient>
    <linearGradient id={prefijo + '-pared'} x1="0%" x2="100%">
      <stop className="sk-metal-oscuro" /><stop offset=".21" className="sk-metal-medio" />
      <stop offset=".46" className="sk-metal-oscuro" /><stop offset=".76" className="sk-metal-sombra" /><stop offset="1" className="sk-metal-oscuro" />
    </linearGradient>
    <linearGradient id={prefijo + '-interior'} x1="10%" y1="0%" x2="70%" y2="100%">
      <stop className="sk-metal-oscuro" /><stop offset=".55" className="sk-metal-sombra" />
      <stop offset="1" className="sk-metal-color" />
    </linearGradient>
    <linearGradient id={prefijo + '-bisel'} x1="20%" y1="0%" x2="70%" y2="100%">
      <stop className="sk-metal-brillo" /><stop offset=".48" className="sk-metal-color" />
      <stop offset="1" className="sk-metal-brillo" />
    </linearGradient>
  </g>
}

/**
 * Dibuja la base del indicador circular sin añadir datos a la serie.
 * @param {Object} props Propiedades de Caratula.
 * @param {string} props.prefijo Prefijo de los degradados de esta instancia.
 * @returns {import('react').ReactElement} Fondo decorativo del instrumento.
 */
function Caratula({ prefijo }) {
  return <g aria-hidden="true">
    <circle cy="2.5" r="105" fill="var(--sk-noche)" />
    <circle r="103" fill={`url(#${prefijo}-caja)`} stroke={`url(#${prefijo}-metal)`} strokeWidth="3.5" />
    <circle r="98" fill="none" stroke="var(--sk-plata)" strokeOpacity=".58" strokeWidth=".8" />
    {Array.from({ length: 60 }, (_, i) => <line key={i} x1="0" x2="0" y1="-95" y2={i % 5 ? -92.6 : -90}
      transform={`rotate(${i * 6})`} stroke="var(--sk-lavanda-clara)" strokeOpacity={i % 5 ? .36 : .9} />)}
    <circle r="66" fill={`url(#${prefijo}-caja)`} stroke={`url(#${prefijo}-metal)`} strokeWidth="2" />
  </g>
}

/**
 * Presenta la distribución real y permite consultar una categoría con el puntero o fijarla mediante
 * selección.
 * @param {Object} props Propiedades de AnilloDistribucion.
 * @param {Object[]} props.filas Categorías con identificador, tono, etiqueta y valor.
 * @param {number} props.total Valor global que se muestra sin selección.
 * @param {string} props.unidad Unidad de la magnitud.
 * @param {string} props.vacio Texto para el conjunto sin actividad.
 * @param {boolean} [props.instrumento] Alterna entre la perspectiva inclinada y la carátula.
 * @returns {import('react').ReactElement} Anillo interactivo, valor y leyenda.
 */
export default function AnilloDistribucion({ filas, total, unidad, vacio, instrumento = false }) {
  const prefijo = useId()
  const [seleccion, setSeleccion] = useState(null)
  const [hover, setHover] = useState(null)
  const sectores = segmentosIndicador(filas)
  const suma = filas.reduce((n, fila) => n + fila.valor, 0)
  const activa = filas.find(f => f.id === (hover ?? seleccion))
  const superficie = sectores.length ? sectores : [{ id: null, tono: 'vacio', inicio: 0, fin: 360 }]
  const piezas = superficie.map((fila, i) => ({
    ...fila, forma: geometriaSector(fila.inicio, fila.fin, instrumento), material: `${prefijo}-m${i}`,
  }))
  /**
   * Alterna la selección persistente sin confundirla con el paso del puntero.
   * @param {string} id Categoría activada.
   */
  const elegir = id => setSeleccion(anterior => anterior === id ? null : id)
  const valor = activa?.valor ?? total
  /**
   * Calcula la proporción respecto de la suma de las filas.
   * @param {Object} fila Categoría de la leyenda.
   * @returns {string} Porcentaje localizado o guion si no hay actividad.
   */
  const parte = fila => suma > 0 ? porcentaje.format(fila.valor / suma) : '—'
  /**
   * Asocia los eventos y el resaltado al sector que representa datos.
   * @param {?string} id Clave de la serie, nula para el anillo vacío.
   * @returns {Object} Propiedades de interacción del sector.
   */
  const interaccion = id => id === null ? {} : {
    onPointerEnter: e => { if (e.pointerType !== 'touch') setHover(id) },
    onPointerLeave: () => setHover(null),
    onClick: () => elegir(id),
    'data-resaltado': activa?.id === id || undefined,
    className: 'sk-sector',
  }

  return <div className={`sk-distribucion${instrumento ? ' sk-distribucion--instrumento' : ''}`}
    onKeyDown={e => { if (e.key === 'Escape' && activa) { setSeleccion(null); setHover(null); e.stopPropagation() } }}>
    <div className="sk-distribucion-cuerpo">
      <svg viewBox={instrumento ? '-113 -110 226 226' : '-151 -81 302 198'} className="sk-volumen"
        aria-hidden="true" focusable="false">
        <defs>
          {piezas.map(p => <Material key={p.material} prefijo={p.material} tono={p.tono} />)}
          <radialGradient id={prefijo + '-sombra'}>
            <stop stopColor="var(--sk-velo)" /><stop offset=".7" stopColor="var(--sk-velo)" />
            <stop offset="1" stopColor="var(--sk-velo)" stopOpacity="0" />
          </radialGradient>
          {instrumento && <linearGradient id={prefijo + '-metal'} x1="0%" y1="0%" x2="75%" y2="100%">
            <stop stopColor="var(--sk-plata)" /><stop offset=".24" stopColor="var(--sk-indigo)" />
            <stop offset=".48" stopColor="var(--sk-noche)" /><stop offset=".73" stopColor="var(--sk-plata)" />
            <stop offset="1" stopColor="var(--sk-noche-hover)" />
          </linearGradient>}
          <radialGradient id={prefijo + '-caja'} cx=".33" cy=".18" r=".88">
            <stop stopColor="var(--sk-indigo)" /><stop offset=".5" stopColor="var(--sk-noche-hover)" /><stop offset="1" stopColor="var(--sk-noche)" />
          </radialGradient>
        </defs>
        {instrumento ? <Caratula prefijo={prefijo} /> :
          <ellipse cy="52" rx="148" ry="64" fill={`url(#${prefijo}-sombra)`} />}
        {piezas.map(p => <g key={p.material} {...interaccion(p.id)}>
          <path d={p.forma.paredInterior} fill={`url(#${p.material}-interior)`} />
          <path d={p.forma.paredExterior} fill={`url(#${p.material}-pared)`} />
        </g>)}
        {piezas.map(p => <g key={p.material} {...interaccion(p.id)}>
          <path d={p.forma.cara} fill={`url(#${p.material}-cara)`} stroke={sectores.length > 1 ? 'var(--sk-noche)' : 'none'} strokeWidth=".85" />
          <path d={p.forma.biselExterior} fill={`url(#${p.material}-bisel)`} />
          <path d={p.forma.biselInterior} fill={`url(#${p.material}-bisel)`} />
          {!instrumento && p.id !== null && p.fin - p.inicio >= 68 &&
            <text className="sk-marca-sector" x={p.forma.etiqueta[0]} y={p.forma.etiqueta[1]}>{parte(p)}</text>}
        </g>)}
        {instrumento && <g className="sk-lectura-dial">
          <text y="4" className="sk-cifra-dial">{activa ? parte(activa) : numeroIndicador.format(total)}</text>
          <text y="24">{activa ? activa.etiqueta : unidad}</text>
        </g>}
      </svg>
      <div className="sk-datos-anillo">
        {!instrumento && <div className="sk-lectura-anillo">
          <strong>{numeroIndicador.format(valor)}</strong>
          <span>{activa ? `${activa.etiqueta} · ${parte(activa)}` : unidad}</span>
        </div>}
        {filas.length ? <ul className="sk-leyenda" aria-label={`Distribución de ${total} registros`}>
          {filas.map(f => <li key={f.id}><button type="button" aria-pressed={seleccion === f.id}
            aria-label={`${f.etiqueta}, ${f.valor} de ${total}${suma ? ', ' + parte(f) : ''}`}
            data-resaltado={activa?.id === f.id || undefined}
            onPointerEnter={e => { if (e.pointerType !== 'touch') setHover(f.id) }} onPointerLeave={() => setHover(null)}
            onFocus={() => setHover(f.id)} onBlur={() => setHover(null)} onClick={() => elegir(f.id)}>
            <i aria-hidden="true" style={{ background: `var(--grafico-${f.tono})` }} />
            <span>{f.etiqueta}</span><strong>{numeroIndicador.format(f.valor)}</strong>
          </button></li>)}
        </ul> : <p>{vacio}</p>}
      </div>
    </div>
  </div>
}
