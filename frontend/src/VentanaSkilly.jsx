import { useEffect, useId, useRef } from 'react'
import { createPortal, flushSync } from 'react-dom'
import useDialogoAccesible from './useDialogoAccesible.js'

export default function VentanaSkilly({
  abierta, titulo, seccion, onCerrar, bloqueado = false, variante = '', claseCuerpo = '',
  role = 'dialog', descripcionId, onCerrarFondo = onCerrar, children,
}) {
  const panelRef = useRef(null)
  const tituloId = useId()
  function cerrar(accion) {
    if (bloqueado) return
    const fondo = panelRef.current?.parentElement
    if (!fondo || !document.startViewTransition ||
        !CSS.supports('selector(:active-view-transition-type(sk-cierre))') ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      accion()
      return
    }
    if (fondo.style.viewTransitionName) return
    fondo.style.viewTransitionName = 'sk-salida'
    const transicion = document.startViewTransition({
      types: ['sk-cierre'],
      update: () => { if (fondo.isConnected) flushSync(accion) },
    })
    transicion.finished.finally(() => { fondo.style.viewTransitionName = '' })
  }

  useDialogoAccesible(abierta, panelRef, () => cerrar(onCerrar), bloqueado)
  useEffect(() => {
    const panel = panelRef.current
    if (abierta && panel && !panel.contains(document.activeElement)) {
      const destino = panel.querySelector('[data-dialogo-foco-inicial]:not(:disabled)') ?? panel
      destino.focus({ preventScroll: true })
    }
  }, [abierta, role])

  if (!abierta) return null

  return createPortal(
    <div className="sk-dialogo-fondo" onMouseDown={(evento) => {
      if (bloqueado || evento.target !== evento.currentTarget) return
      // En un cierre inmediato, el mousedown quitaría el foco devuelto al botón de origen.
      evento.preventDefault()
      cerrar(onCerrarFondo)
    }}>
      <section ref={panelRef} tabIndex={-1} className={`sk-dialogo ${variante}`}
        role={role} aria-modal="true" aria-labelledby={tituloId} aria-describedby={descripcionId}>
        <header className="sk-dialogo-cabecera">
          <div>
            {seccion && <span className="sk-etiqueta">{seccion}</span>}
            <h2 id={tituloId}>{titulo}</h2>
          </div>
          <button type="button" className="sk-dialogo-cerrar" data-dialogo-foco-inicial
            aria-label={`Cerrar ${titulo}`} disabled={bloqueado} onClick={() => cerrar(onCerrar)}>×</button>
        </header>
        <div className={`sk-dialogo-cuerpo ${claseCuerpo}`}>{children}</div>
      </section>
    </div>,
    document.body,
  )
}
