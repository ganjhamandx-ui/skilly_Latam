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

export function enfocarPrimerError(formulario, { soloFueraDeVista = true } = {}) {
  window.requestAnimationFrame(() => enfocarContenido(
    formulario?.querySelector('[aria-invalid="true"]'), { soloFueraDeVista },
  ))
}
