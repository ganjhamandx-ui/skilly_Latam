import { useId, useLayoutEffect, useRef, useState } from 'react'
import './ListaProgresiva.css'

/**
 * Conserva montadas las fichas abiertas y deriva cada tramo de la consulta actual.
 * @param {Object} props Los atributos restantes se aplican al grupo de resultados.
 * @param {Array} props.items Registros ya filtrados por la vista.
 * @param {string} props.nombre Unidad del contador accesible.
 * @param {Function} props.children Renderiza cada registro visible.
 * @param {string} [props.className] Clase del contenedor.
 * @param {React.ElementType} [props.as] Elemento que agrupa las filas.
 * @param {number} [props.paso] Incremento al ampliar la lista.
 * @param {number} [props.limite] Límite controlado por la vista que conserva la selección.
 * @param {Function} [props.onAmpliar] Recibe el nuevo límite controlado.
 * @returns {React.ReactElement} Filas visibles, contador y acción de ampliación cuando procede.
 */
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

  /**
   * Conserva la posición de la primera ficha nueva para restaurar el foco tras ampliar el tramo.
   */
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
