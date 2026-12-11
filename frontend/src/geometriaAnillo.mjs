/** @file Geometría SVG de los gráficos de anillo de los dos portales. */

// Proyección ortográfica de sectores de un mismo cilindro. Los ángulos siempre
// se miden en el círculo original; la elipse solo afecta a las coordenadas Y.
/**
 * Proyecta un punto de la circunferencia sobre la elipse de la cara correspondiente.
 * @param {number} radio Radio horizontal en unidades SVG.
 * @param {number} angulo Ángulo en grados.
 * @param {number} escala Factor de proyección vertical.
 * @param {number} [altura] Desplazamiento vertical de la cara.
 * @returns {string} Coordenadas para un comando de trazado SVG.
 */
function punto(radio, angulo, escala, altura = 0) {
  const radianes = angulo * Math.PI / 180
  return `${radio * Math.cos(radianes)},${radio * escala * Math.sin(radianes) + altura}`
}

/**
 * Traza un arco elíptico en el sentido determinado por sus extremos.
 * @param {number} radio Radio horizontal en unidades SVG.
 * @param {number} desde Inicio en grados.
 * @param {number} hasta Fin en grados.
 * @param {number} escala Factor de proyección vertical.
 * @param {number} [altura] Desplazamiento vertical de la cara.
 * @returns {string} Dos comandos de arco consecutivos.
 */
function arco(radio, desde, hasta, escala, altura = 0) {
  // Dos arcos también representan correctamente una vuelta entera en SVG.
  const medio = (desde + hasta) / 2
  const orden = hasta > desde ? 1 : 0
  const comando = `A ${radio} ${radio * escala} 0 0 ${orden} `
  return comando + punto(radio, medio, escala, altura) + ' ' + comando + punto(radio, hasta, escala, altura)
}

/**
 * Cierra un sector anular recorriendo su borde interior en sentido inverso.
 * @param {number} exterior Radio exterior.
 * @param {number} interior Radio interior.
 * @param {number} desde Inicio en grados.
 * @param {number} hasta Fin en grados.
 * @param {number} escala Factor de proyección vertical.
 * @returns {string} Trayectoria de la cara superior o de un bisel.
 */
export function corona(exterior, interior, desde, hasta, escala) {
  return `M ${punto(exterior, desde, escala)} ${arco(exterior, desde, hasta, escala)}
    L ${punto(interior, hasta, escala)} ${arco(interior, hasta, desde, escala)} Z`
}

/**
 * Recorta la pared extruida a los intervalos que se ven desde la perspectiva elegida.
 * @param {number} radio Radio horizontal en unidades SVG.
 * @param {number} desde Inicio en grados.
 * @param {number} hasta Fin en grados.
 * @param {number} escala Factor de proyección vertical.
 * @param {number} grosor Altura de la extrusión.
 * @param {number} inicioVisible Origen de la mitad visible en cada vuelta.
 * @returns {string} Trazado de los fragmentos visibles, vacío cuando quedan ocultos.
 */
export function paredVisible(radio, desde, hasta, escala, grosor, inicioVisible) {
  const partes = []
  const vueltaInicial = Math.floor((desde - inicioVisible) / 360)
  for (let vuelta = vueltaInicial; inicioVisible + vuelta * 360 < hasta; vuelta++) {
    const inicio = inicioVisible + vuelta * 360
    const a = Math.max(desde, inicio)
    const b = Math.min(hasta, inicio + 180)
    if (b > a) {
      partes.push(`M ${punto(radio, a, escala)} ${arco(radio, a, b, escala)}
        L ${punto(radio, b, escala, grosor)} ${arco(radio, b, a, escala, grosor)} Z`)
    }
  }
  return partes.join(' ')
}

/**
 * Deriva las superficies del sector sin cambiar su amplitud angular.
 * @param {number} inicio Inicio en grados.
 * @param {number} fin Fin en grados.
 * @param {boolean} [instrumento] Usa el perfil de instrumento de menor profundidad.
 * @returns {Object} Cara, biseles, paredes y coordenadas de etiqueta.
 */
export function geometriaSector(inicio, fin, instrumento = false) {
  const escala = instrumento ? .96 : .51
  const grosor = instrumento ? 6 : 31
  const exterior = instrumento ? 87 : 128
  const interior = instrumento ? 68 : 66
  const giro = instrumento ? -90 : -122
  const desde = inicio + giro, hasta = fin + giro
  const borde = instrumento ? 2.4 : 4
  return {
    cara: corona(exterior, interior, desde, hasta, escala),
    biselExterior: corona(exterior, exterior - borde, desde, hasta, escala),
    biselInterior: corona(interior + borde, interior, desde, hasta, escala),
    paredExterior: paredVisible(exterior, desde, hasta, escala, grosor, 0),
    paredInterior: paredVisible(interior, desde, hasta, escala, grosor, 180),
    etiqueta: punto((exterior + interior) / 2, (desde + hasta) / 2, escala).split(',').map(Number),
  }
}
