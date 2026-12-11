import { useId, useRef } from 'react'
import AcabadoSector from './AcabadoSector.jsx'
import useSeleccionGrafico from './useSeleccionGrafico.js'
import { corona, paredVisible } from './geometriaAnillo.mjs'
import { segmentosIndicador } from './indicadoresDatos.mjs'
import { formatoMonetario } from './precios.mjs'

const radio = 103, interior = 64, escala = .87, grosor = 11
const formatoPorcentaje = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 })
const pista = corona(radio, interior, -180, 0, escala)

/**
 * Conserva la distinción entre importes pequeños, cero y el total tras redondear.
 * @param {number} valor Monto de la categoría.
 * @param {number} total Suma positiva de los montos comparados.
 * @returns {string} Porcentaje o límite de redondeo.
 */
function porcentaje(valor, total) {
  const n = valor / total * 100
  if (valor > 0 && n < .005) return '<0,01 %'
  if (valor < total && n >= 99.995) return '>99,99 %'
  return formatoPorcentaje.format(n) + ' %'
}

/**
 * Proyecta el punto del semicírculo financiero en el plano del SVG.
 * @param {number} r Radio horizontal en unidades SVG.
 * @param {number} angulo Ángulo en grados.
 * @returns {number[]} Par de coordenadas proyectadas.
 */
function punto(r, angulo) {
  const rad = angulo * Math.PI / 180
  return [r * Math.cos(rad), r * escala * Math.sin(rad)]
}

/**
 * Traza el borde de cierre entre los radios de la cara y su base.
 * @param {number} angulo Ángulo en grados.
 * @returns {string} Trayectoria del extremo del sector.
 */
function extremo(angulo) {
  const [x, y] = punto(radio, angulo)
  return `M ${x},${y} L ${punto(interior, angulo)} v ${grosor} L ${x},${y + grosor} Z`
}

/**
 * Compara fondos retenidos y liberados en CLP y permite seleccionar cada importe.
 * @param {Object} props Propiedades de GraficoEstadoFinanciero.
 * @param {Object[]} props.filas Filas financieras preparadas desde el resumen administrativo.
 * @returns {import('react').ReactElement} Semianillo con detalle de selección y valores financieros.
 */
export default function GraficoEstadoFinanciero({ filas }) {
  const uid = useId()
  const caja = useRef(null)
  const { activo, controles } = useSeleccionGrafico(caja)
  // Estas dos filas proceden de los campos *_clp del resumen financiero.
  const total = filas.reduce((suma, f) => suma + f.valor, 0)
  const seleccion = total > 0 && filas.find(f => f.id === activo)
  const piezas = segmentosIndicador(filas).map(f => {
    const inicio = -180 + f.inicio / 2, fin = -180 + f.fin / 2
    const [x, y] = punto(1, (inicio + fin) / 2)
    const norma = Math.hypot(x, y)
    return { ...f, idMaterial: uid + '-' + f.id, inicio,
      estilo: { '--dx': 7 * x / norma + 'px', '--dy': 7 * y / norma + 'px' },
      cara: corona(radio, interior, inicio, fin, escala),
      pared: paredVisible(interior, inicio, fin, escala, grosor, 180),
      bisel: corona(radio, radio - 2.8, inicio, fin, escala),
      labio: corona(interior + 2, interior, inicio, fin, escala),
      cortes: extremo(inicio) + ' ' + extremo(fin),
    }
  })
  /**
   * Vincula una cara al material de su propio sector.
   * @param {Object} p Sector con su geometría y su estado.
   * @param {string} parte Acabado de la superficie.
   * @returns {string} Referencia SVG del degradado.
   */
  const pintura = (p, parte) => `url(#${p.idMaterial}-${parte})`

  return <div ref={caja} className="fg-finanzas">
    <div className="fg-instrumento">
      <svg aria-hidden="true" focusable="false" viewBox="-122 -111 244 146" className="fg-lienzo">
        <defs>
          {piezas.map(p => <AcabadoSector key={p.id} id={p.idMaterial} color={`var(--grafico-${p.tono})`} r={radio} />)}
        </defs>
        <g className="fg-marcas">{Array.from({ length: 13 }, (_, i) => {
          const a = -180 + i * 15
          const [x1, y1] = punto(i % 3 ? 111 : 109, a), [x2, y2] = punto(115, a)
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />
        })}</g>
        <path d={pista} transform={`translate(0 ${grosor})`} className="fg-base" />
        <path d={pista} className="fg-pista" />
        {piezas.map(p => <g key={p.id} className="vg-pieza" data-activa={activo === p.id} style={p.estilo}>
          <path d={p.cortes} fill={pintura(p, 'canto')} /><path d={p.pared} fill={pintura(p, 'hueco')} />
        </g>)}
        {piezas.map(p => <g key={p.id} className="vg-pieza" data-activa={activo === p.id} style={p.estilo}>
          <path d={p.cara} fill={pintura(p, 'superior')} /><path d={p.cara} fill={pintura(p, 'reflejo')} />
          <path d={p.cara} fill={pintura(p, 'destello')} />
          <path d={p.bisel} fill={pintura(p, 'bisel')} /><path d={p.labio} fill={pintura(p, 'bisel')} />
          {p.inicio > -180 && <path d={`M ${punto(interior, p.inicio)} L ${punto(radio, p.inicio)}`} className="fg-junta" />}
        </g>)}
        {!seleccion && <g className="fg-centro"><text y="-10">CLP</text><text y="10">Retenido + liberado</text></g>}
        {piezas.map(p => <g key={p.id} className="vg-control" data-activa={activo === p.id} style={p.estilo} {...controles(p.id)}>
          <g className="vg-contacto">
            <path d={p.cara} /><path d={p.pared} /><path d={p.cortes} />
            <g className="vg-contacto-movil"><path d={p.cara} /><path d={p.pared} /><path d={p.cortes} /></g>
          </g>
        </g>)}
      </svg>
      {seleccion && <div className="fg-tooltip vg-tooltip" id={uid + '-info'} role="tooltip">
        <strong>{seleccion.etiqueta}</strong> {formatoMonetario(seleccion.valor, 'CLP')} · {porcentaje(seleccion.valor, total)}
      </div>}
    </div>
    <dl className="ind-barras">{filas.map(f => <div key={f.id}>
      <dt>{total > 0 ? <button type="button" className="fg-etiqueta" data-activa={activo === f.id}
        aria-label={`${f.etiqueta} — ${formatoMonetario(f.valor, 'CLP')} — ${porcentaje(f.valor, total)}`}
        aria-describedby={seleccion?.id === f.id ? uid + '-info' : undefined} {...controles(f.id)}>
        <i className="ind-muestra" aria-hidden="true" style={{ background: `var(--grafico-${f.tono})` }} />
        {f.etiqueta} <span>· {porcentaje(f.valor, total)}</span>
      </button> : f.etiqueta}</dt>
      <dd>{formatoMonetario(f.valor, 'CLP')}</dd>
    </div>)}</dl>
    {total === 0 && <p className="ind-vacio">No se registran fondos retenidos o liberados.</p>}
  </div>
}
