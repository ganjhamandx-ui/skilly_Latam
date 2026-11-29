import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import useDialogoAccesible from './useDialogoAccesible.js'

export default function VentanaSkilly({
  abierta, titulo, seccion, onCerrar, bloqueado = false, variante = '', claseCuerpo = '',
  role = 'dialog', descripcionId, onCerrarFondo = onCerrar, children,
}) {
  const panelRef = useRef(null)
  const tituloId = useId()
  useDialogoAccesible(abierta, panelRef, onCerrar, bloqueado)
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
      if (!bloqueado && evento.target === evento.currentTarget) onCerrarFondo()
    }}>
      <section ref={panelRef} tabIndex={-1} className={`sk-dialogo ${variante}`}
        role={role} aria-modal="true" aria-labelledby={tituloId} aria-describedby={descripcionId}>
        <header className="sk-dialogo-cabecera">
          <div>
            {seccion && <span className="sk-etiqueta">{seccion}</span>}
            <h2 id={tituloId}>{titulo}</h2>
          </div>
          <button type="button" className="sk-dialogo-cerrar" data-dialogo-foco-inicial
            aria-label={`Cerrar ${titulo}`} disabled={bloqueado} onClick={onCerrar}>×</button>
        </header>
        <div className={`sk-dialogo-cuerpo ${claseCuerpo}`}>{children}</div>
      </section>
    </div>,
    document.body,
  )
}
