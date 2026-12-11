import { corona, paredVisible } from './geometriaAnillo.mjs'
import { segmentosIndicador } from './indicadoresDatos.mjs'

const escala = .87
const rad = Math.PI / 180
const formato = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 })
export const nombresEstado = { APROBADO: 'Aprobados', RECHAZADO: 'Rechazados', PENDIENTE: 'Pendientes', EN_REVISION: 'En revisión' }

/**
 * Proyecta un ancla sobre la elipse de validaciones.
 * @param {number} r Radio horizontal en unidades SVG.
 * @param {number} a Ángulo en grados.
 * @returns {number[]} Coordenadas horizontales y verticales.
 */
function punto(r, a) {
  return [r * Math.cos(a * rad), r * escala * Math.sin(a * rad)]
}

/**
 * Une las caras superior e inferior en el extremo radial de un sector.
 * @param {number} r Radio exterior.
 * @param {number} interior Radio interior.
 * @param {number} angulo Ángulo en grados.
 * @param {number} grosor Profundidad de la cara lateral.
 * @returns {string} Trazado cerrado del corte.
 */
function corte(r, interior, angulo, grosor) {
  const [x, y] = punto(r, angulo)
  const [ix, iy] = punto(interior, angulo)
  return `M ${x} ${y} L ${ix} ${iy} v ${grosor} L ${x} ${y + grosor} Z`
}

/**
 * Prueba las cuatro esquinas de la etiqueta para evitar que invada el hueco u otro sector.
 * @param {string} texto Etiqueta que se quiere ubicar.
 * @param {Function} medir Medición del ancho según la fuente del panel.
 * @param {number[]} posicion Centro candidato.
 * @param {number} r Radio exterior.
 * @param {number} interior Radio interior.
 * @param {number} desde Inicio en grados.
 * @param {number} hasta Fin en grados.
 * @returns {boolean} Indica si la caja cabe con los márgenes previstos.
 */
function cabeEnCara(texto, medir, posicion, r, interior, desde, hasta) {
  const mitad = medir(texto) / 2 + 3
  return [-mitad, mitad].every(dx => [-9, 9].every(dy => {
    const x = posicion[0] + dx, y = (posicion[1] + dy) / escala
    const radio = Math.hypot(x, y)
    const angulo = (Math.atan2(y, x) / rad - desde + 720) % 360
    return radio < r - 3 && radio > interior + 3 && angulo < hasta - desde
  }))
}

/**
 * Busca un centro legible para el porcentaje dentro del sector.
 * @param {string} texto Etiqueta que se quiere ubicar.
 * @param {Function} medir Medición del ancho según la fuente del panel.
 * @param {number} r Radio exterior.
 * @param {number} interior Radio interior.
 * @param {number} desde Inicio en grados.
 * @param {number} hasta Fin en grados.
 * @param {boolean} completa Indica que hay una sola categoría positiva.
 * @returns {?number[]} Centro elegido o null si conviene llevar el porcentaje al margen.
 */
function posicionPorcentaje(texto, medir, r, interior, desde, hasta, completa) {
  const mitad = (desde + hasta) / 2
  const candidatos = completa ? [84, 90, -90] :
    [mitad, ...[.16, -.16, .3, -.3].map(fraccion => mitad + (hasta - desde) * fraccion)]
  for (const angulo of candidatos) {
    for (const distancia of [.5, .59, .43]) {
      const centro = punto(interior + (r - interior) * distancia, angulo)
      if (cabeEnCara(texto, medir, centro, r, interior, desde, hasta)) return centro
    }
  }
  return null
}

// Distribuye las etiquetas por altura en cada margen. La tarjeta puede crecer
// cuando varios estados pequeños coinciden en el mismo lado del círculo.
/**
 * Ordena y ajusta las posiciones verticales de las etiquetas de un mismo lado.
 * @param {Object[]} secciones Secciones que se modifican en el lugar.
 * @param {number} semialto Semialtura de referencia para los límites del panel.
 */
function distribuirLado(secciones, semialto) {
  secciones.sort((a, b) => a.ancla[1] - b.ancla[1])
  const espacio = 7
  const ocupado = secciones.reduce((n, p) => n + p.alto + espacio, -espacio)
  const limite = Math.max(semialto, ocupado / 2)
  let borde = -limite
  for (const p of secciones) {
    p.y = Math.max(borde, p.ancla[1] - p.alto / 2)
    borde = p.y + p.alto + espacio
  }
  borde = limite
  for (const p of [...secciones].reverse()) {
    p.y = Math.min(p.y, borde - p.alto)
    borde = p.y - espacio
  }
}

/**
 * Calcula las superficies, porcentajes y etiquetas a partir de las dimensiones del panel.
 * @param {Object[]} filas Estados de validación con su cantidad.
 * @param {number} total Universo de profesionales.
 * @param {number} ancho Ancho de representación.
 * @param {Function} medir Medición de texto de la interfaz.
 * @returns {Object} Sectores, límites de dibujo y medidas del anillo.
 */
export function trazarValidacion(filas, total, ancho, medir) {
  const estados = segmentosIndicador(filas)
  const completa = estados.length === 1
  const radio = Math.min(completa ? 108 : 96, ancho * (completa ? .35 : .235))
  const interior = radio * .48, grosor = radio * .15
  const margen = ancho / 2 - 2
  const finGuia = completa ? margen : radio + 12
  const anchoEtiqueta = completa ? ancho / 2 - 6 : margen - finGuia - 4
  const piezas = estados.map((f, indice) => {
    const desde = f.inicio - 90, hasta = f.fin - 90
    const angulo = completa ? -46 : (desde + hasta) / 2
    const lado = Math.cos(angulo * rad) < 0 ? -1 : 1
    const nombre = nombresEstado[f.id] || f.etiqueta
    const parte = f.valor / total
    let cifra = formato.format(parte * 100)
    if (parte < .0005) cifra = '<0,1'
    if (parte < 1 && parte >= .9995) cifra = '>99,9'
    const porcentaje = cifra + ' %'
    const posicion = posicionPorcentaje(porcentaje, medir, radio, interior, desde, hasta, completa)
    const dentro = posicion !== null
    const lineas = ['']
    for (const palabra of nombre.split(/\s+/)) {
      let ultima = lineas.length - 1
      const candidata = [lineas[ultima], palabra].filter(Boolean).join(' ')
      if (medir(candidata) <= anchoEtiqueta) lineas[ultima] = candidata
      else {
        if (lineas[ultima]) { lineas.push(''); ultima++ }
        for (const letra of palabra) {
          if (medir(lineas[ultima] + letra) > anchoEtiqueta && lineas[ultima]) { lineas.push(''); ultima++ }
          lineas[ultima] += letra
        }
      }
    }
    if (!dentro) {
      if (medir(porcentaje) <= anchoEtiqueta) lineas.push(porcentaje)
      else lineas.push(...porcentaje.split(' '))
    }
    const [ux, uy] = punto(1, angulo)
    const norma = Math.hypot(ux, uy)
    return { ...f, indice, nombre, porcentaje, dentro, posicion, lado, lineas, alto: lineas.length * 15 + 8,
      ancla: punto(radio * .94, angulo), dx: 7 * ux / norma, dy: 7 * uy / norma,
      cara: corona(radio, interior, desde, hasta, escala),
      borde: corona(radio, radio - 3, desde, hasta, escala),
      filo: corona(radio, radio - 1, desde, hasta, escala),
      labio: corona(interior + 3, interior, desde, hasta, escala),
      frente: paredVisible(radio, desde, hasta, escala, grosor, 0),
      hueco: paredVisible(interior, desde, hasta, escala, grosor, 180),
      cortes: completa ? '' : [corte(radio, interior, desde, grosor), corte(radio, interior, hasta, grosor)].join(' '),
      junta: completa ? '' : `M ${punto(interior, desde)} L ${punto(radio, desde)}`,
    }
  })
  for (const lado of [-1, 1]) distribuirLado(piezas.filter(p => p.lado === lado), radio * escala + grosor)
  for (const p of piezas) {
    if (completa) p.y = -radio * escala - p.alto - 7
    p.x = completa ? margen : p.lado * (finGuia + 4)
    p.alinear = completa || p.lado < 0 ? 'end' : 'start'
    const y = completa ? p.y + p.alto : p.y + p.alto / 2
    const codo = completa ? p.ancla[0] + 20 : p.lado * (radio + 7)
    p.guia = `${p.ancla.join(',')} ${codo},${y} ${p.lado * finGuia},${y}`
  }
  const arriba = Math.min(-radio * escala - 13, ...piezas.map(p => p.y - 3))
  const abajo = Math.max(radio * escala + grosor + 18, ...piezas.map(p => p.y + p.alto + 3))
  return { radio, grosor, piezas, arriba, alto: abajo - arriba }
}
