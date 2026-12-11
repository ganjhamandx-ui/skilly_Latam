/**
 * Traslada el foco y desplaza el contenedor respetando la preferencia de movimiento reducido.
 * @param {?HTMLElement} destino Control o región que debe recibir el foco.
 * @param {Object} [opciones] soloFueraDeVista evita desplazar una región que ya cabe en la ventana.
 */
export function enfocarContenido(destino, { soloFueraDeVista = false } = {}) {
  if (!destino) return
  destino.focus({ preventScroll: true })
  const { top, bottom } = destino.getBoundingClientRect()
  if (soloFueraDeVista && top >= 16 && bottom <= window.innerHeight - 16) return
  destino.scrollIntoView({
    block: 'start',
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  })
}

/**
 * Espera al siguiente cuadro para localizar el primer control que React marcó como inválido.
 * @param {?HTMLFormElement} formulario Formulario con atributos aria-invalid.
 * @param {Object} [opciones] soloFueraDeVista limita el desplazamiento a errores fuera del área visible.
 */
export function enfocarPrimerError(formulario, { soloFueraDeVista = true } = {}) {
  window.requestAnimationFrame(() => enfocarContenido(
    formulario?.querySelector('[aria-invalid="true"]'), { soloFueraDeVista },
  ))
}
