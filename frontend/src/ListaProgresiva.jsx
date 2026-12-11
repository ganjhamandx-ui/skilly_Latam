import { useId, useLayoutEffect, useRef, useState } from 'react'
import './ListaProgresiva.css'

/** Conserva montadas las fichas abiertas y deriva cada tramo de la consulta actual. */
export default function ListaProgresiva({
  items, nombre, children, className = 'ux-lista', as: Grupo = 'div',
  paso = 6, limite, onAmpliar, ...atributos
}) {
  const id = useId()
  const grupo = useRef(null)
  const destino = useRef(null)
  const [cantidad, setCantidad] = useState(paso)
  const visibles = Math.min(Math.max(paso, limite ?? cantidad), items.length)
  const siguientes = Math.min(paso, items.length - visibles)

  useLayoutEffect(() => {
    if (destino.current === null) return
    const ficha = grupo.current.children[destino.current]
    destino.current = null
    if (!ficha) return
    const control = ficha.matches('button, summary') ? ficha : ficha.querySelector('summary, button:enabled, a[href]')
    if (!control) ficha.tabIndex = -1
    const objetivo = control ?? ficha
    objetivo.focus({ preventScroll: true })
    ficha.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [visibles])

  function ampliar() {
    destino.current = visibles
    const actualizar = onAmpliar ?? setCantidad
    actualizar(visibles + paso)
  }

  return <>
    <Grupo className={className} ref={grupo} id={id} {...atributos}>
      {items.slice(0, visibles).map(children)}
    </Grupo>
    {items.length > paso && <div className="ux-pie">
      <span role="status">{visibles} de {items.length} {nombre}</span>
      {siguientes > 0 && <button type="button" aria-controls={id} onClick={ampliar}
        className="sk-boton sk-boton--secundario">Mostrar {siguientes} más <span aria-hidden="true">↓</span></button>}
    </div>}
  </>
}
