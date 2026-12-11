/** @file Comprueba el formato monetario local y la compatibilidad con las referencias comerciales anteriores. */

import test from 'node:test'
import assert from 'node:assert/strict'
import { camposPrecio, importeCanonico, mostrarPrecio } from '../src/precios.mjs'

test('importes chilenos conservan miles y centavos en cada moneda', () => {
  for (const [local, moneda, canonico] of [
    ['150.000', 'CLP', '150000'], ['1.500,50', 'USD', '1500.50'], ['2.000,00', 'EUR', '2000.00'],
    ['0,01','EUR','0.01'], ['9.999.999.999,99','USD','9999999999.99'],
  ]) {
    assert.equal(importeCanonico(local, moneda), canonico)
    assert.deepEqual(camposPrecio(canonico + ' ' + moneda), { importe:local, moneda })
  }
})

test('precios anteriores y texto comercial conservan su significado', () => {
  for (const texto of ['140000 CLP','$140.000','140000clp']) assert.equal(mostrarPrecio(texto),'140.000 CLP')
  assert.equal(mostrarPrecio('A convenir'),'A convenir')
})

test('formatos ambiguos, excesos y monedas desconocidas quedan rechazados', () => {
  for (const texto of ['0','-20','1.25','1,500','10000.000','2.000 CLP','1e2','10000000000']) {
    assert.equal(importeCanonico(texto, 'USD'), null)
  }
  assert.equal(importeCanonico('1,2', 'CLP'),null)
  assert.equal(importeCanonico('10', 'JPY'),null)
})
