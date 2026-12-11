import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'

const css = readFileSync(new URL('../src/diseno.css', import.meta.url), 'utf8')
const colores = Object.fromEntries([...css.matchAll(/--sk-([\w-]+):\s*(#[\da-f]{6}|#[\da-f]{3});/gi)]
  .map(([, nombre, valor]) => [nombre, valor]))

/**
 * Calcula la luminancia relativa tras linealizar los tres canales sRGB de un color de SKILLY.
 * @param {string} hex Color CSS en formato #RGB o #RRGGBB.
 * @returns {number} Luminancia entre el negro (0) y el blanco (1).
 */
function luminancia(hex) {
  const color = hex.length === 4 ? [...hex.slice(1)].map(digito => digito.repeat(2)).join('') : hex.slice(1)
  const [rojo, verde, azul] = color.match(/../g).map(canal => {
    const srgb = Number.parseInt(canal, 16) / 255
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
  })
  return rojo * 0.2126 + verde * 0.7152 + azul * 0.0722
}

const pares = [
  ['texto', 'fondo', 4.5],
  ['texto-secundario', 'fondo', 4.5],
  ['texto-auxiliar', 'superficie', 4.5],
  ['superficie', 'primario', 4.5],
  ['superficie', 'primario-hover', 4.5],
  ['acento-marca', 'superficie', 4.5],
  ['plata', 'noche', 4.5],
  ['lavanda-clara', 'noche', 4.5],
  ['texto-inverso-suave', 'noche', 4.5],
  ['exito', 'exito-fondo', 4.5],
  ['advertencia', 'advertencia-fondo', 4.5],
  ['error', 'error-fondo', 4.5],
  ['info', 'info-fondo', 4.5],
  ['indigo', 'info-fondo', 4.5],
  ['borde-control', 'fondo', 3],
  ['borde-control', 'superficie', 3],
  ['foco', 'fondo', 3],
]

test('la paleta compartida mantiene el contraste de texto, estados, bordes y foco', () => {
  for (const [frente, fondo, minimo] of pares) {
    const luminancias = [luminancia(colores[frente]), luminancia(colores[fondo])]
    const relacion = (Math.max(...luminancias) + 0.05) / (Math.min(...luminancias) + 0.05)
    assert.ok(relacion >= minimo, `${frente} sobre ${fondo} tiene contraste ${relacion.toFixed(2)}:1`)
  }
})
