// Con Vite local y Playwright disponible: node --test tests/trazabilidadScroll.e2e.mjs
// SKILLY_TEST_URL permite elegir otro puerto local. Las consultas se resuelven en memoria.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'

const { chromium } = createRequire(import.meta.url)('playwright')
const origen = new URL(process.env.SKILLY_TEST_URL || 'http://127.0.0.2:57744')
assert(['127.0.0.1', '127.0.0.2', 'localhost'].includes(origen.hostname))
const ruta = '/api/backoffice/trazabilidad/'
const eventos = Array.from({ length: 2003 }, (_, i) => ({
  id_evento: i + 1, entidad_id: i + 1, entidad_tipo: 'servicio', accion: 'PUBLICAR',
  fecha_evento: '2026-01-01T00:00:00Z', detalle_resumido: 'Registro de prueba ' + (i + 1),
}))

for (const width of [1280, 390]) {
  test('Trazabilidad devuelve el scroll y el foco al cerrar a ' + width + ' px', async t => {
    const browser = await chromium.launch({ channel: 'chrome' })
    t.after(() => browser.close())
    const page = await browser.newPage({
      viewport: { width, height: 730 },
      reducedMotion: width === 390 ? 'reduce' : 'no-preference',
    })
    page.setDefaultTimeout(7000)
    const errores = []
    page.on('pageerror', e => errores.push(e.message))
    page.on('console', mensaje => {
      if (mensaje.type() === 'error') errores.push(mensaje.text())
    })
    await page.route('**/*', route => {
      const url = new URL(route.request().url())
      if (url.origin !== origen.origin || route.request().method() !== 'GET') return route.abort()
      if (!url.pathname.startsWith('/api/')) return route.continue()
      if (url.pathname === '/api/demo/estado/') return route.fulfill({ json: { activo: false } })
      if (url.pathname === ruta) {
        const id = url.searchParams.get('entidad_id')
        return route.fulfill({ json: { eventos: id ? eventos.filter(e => String(e.entidad_id) === id) : eventos } })
      }
      if (!url.pathname.startsWith(ruta)) return route.abort()
      const id = Number(url.pathname.slice(ruta.length).split('/')[0])
      return route.fulfill({ json: eventos[id - 1] })
    })

    await page.goto(new URL('/administracion/trazabilidad', origen).href)
    const boton = name => page.getByRole('button', { name })
    const tarjetas = page.locator('.ux-evento')
    const pagina = page.getByLabel('Página de eventos')
    await pagina.waitFor()
    assert.equal(await tarjetas.count(), 18)
    await pagina.selectOption('112')
    await boton(/Ver evento #2003\b/).waitFor()
    assert.equal(await tarjetas.count(), 5)
    await page.getByLabel(/Número de registro/).fill('42')
    await boton('Buscar eventos').click()
    await boton(/Ver evento #42\b/).waitFor()
    assert.equal(await tarjetas.count(), 1)
    await boton('Mostrar todos').click()
    await pagina.waitFor()
    assert.equal(await pagina.inputValue(), '1')
    await page.getByText('Eventos registrados: 2003', { exact: true }).waitFor()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)

    const inicial = await page.evaluate(() => document.body.style.overflow)
    const abrir = tarjetas.last().getByRole('button')
    for (const cierre of ['Escape', 'botón', 'fondo']) {
      await abrir.click()
      const dialogo = page.getByRole('dialog')
      await dialogo.getByText('Descripción registrada').waitFor()
      assert.equal(await page.evaluate(() => document.body.style.overflow), 'hidden')
      if (cierre === 'Escape') await page.keyboard.press('Escape')
      else if (cierre === 'botón') await boton(/^Cerrar Detalle/).click()
      else await page.mouse.click(2, 2)
      await dialogo.waitFor({ state: 'detached' })
      await page.waitForFunction(() => !document.activeViewTransition)
      assert.equal(await page.evaluate(() => document.body.style.overflow), inicial)
      assert(await abrir.evaluate(el => el === document.activeElement),
        `Cierre por ${cierre}, foco en ${await page.evaluate(() => document.activeElement.tagName)}`)
      const posicion = await page.evaluate(() => scrollY)
      assert(posicion > 0)
      await page.mouse.move(200, 360)
      await page.mouse.wheel(0, -350)
      await page.waitForFunction(y => scrollY < y, posicion)
      await page.keyboard.press('Home')
      await page.waitForFunction(() => scrollY === 0)
    }
    assert.deepEqual(errores, [])
  })
}
