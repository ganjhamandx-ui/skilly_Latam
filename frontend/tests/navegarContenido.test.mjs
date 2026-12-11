/** @file Registra foco y desplazamiento con geometría simulada y preferencia de movimiento reducido. */

import test from 'node:test'
import assert from 'node:assert/strict'
import { enfocarContenido } from '../src/navegarContenido.mjs'

test('enfoca un destino visible sin desplazarlo y respeta movimiento reducido fuera de vista', () => {
  const original = globalThis.window
  const acciones = []
  globalThis.window = { innerHeight: 600, matchMedia: () => ({ matches: true }) }
  const destino = {
    focus: (opciones) => acciones.push(['foco', opciones]),
    getBoundingClientRect: () => ({ top: 40, bottom: 250 }),
    scrollIntoView: (opciones) => acciones.push(['scroll', opciones]),
  }
  try {
    enfocarContenido(destino, { soloFueraDeVista: true })
    assert.deepEqual(acciones, [['foco', { preventScroll: true }]])
    destino.getBoundingClientRect = () => ({ top: 620, bottom: 700 })
    enfocarContenido(destino, { soloFueraDeVista: true })
    assert.deepEqual(acciones.at(-1), ['scroll', { block: 'start', behavior: 'instant' }])
  } finally {
    if (original === undefined) delete globalThis.window
    else globalThis.window = original
  }
})
