import { useEffect, useRef, useState } from 'react'

/**
 * Coordina el sector activo entre puntero, teclado y toque, y limpia los escuchadores al desmontar.
 * @param {Object} contenedor Referencia React al contenedor que delimita la interacción.
 * @returns {Object} Identificador activo y función controles para enlazar cada sector.
 */
export default function useSeleccionGrafico(contenedor) {
  const puntero = useRef('')
  const [hover, setHover] = useState(null)
  const [foco, setFoco] = useState(null)
  const [fijado, setFijado] = useState(null)
  const activo = hover ?? foco ?? fijado

  useEffect(() => {
    if (activo === null) return
    /**
     * Libera a la vez el estado del puntero, el foco gráfico y la selección fijada.
     */
    const cancelar = () => { setHover(null); setFoco(null); setFijado(null) }
    /**
     * Descarta la selección del gráfico al pulsar Escape.
     * @param {KeyboardEvent} e Pulsación recibida mientras el gráfico está montado.
     */
    const escape = e => { if (e.key === 'Escape') cancelar() }
    /**
     * Descarta la selección cuando la interacción cae fuera del contenedor.
     * @param {Event} e Evento cuyo destino se contrasta con la referencia.
     */
    const fuera = e => { if (!contenedor.current?.contains(e.target)) cancelar() }
    document.addEventListener('keydown', escape)
    document.addEventListener('pointerdown', fuera)
    return () => {
      document.removeEventListener('keydown', escape)
      document.removeEventListener('pointerdown', fuera)
    }
  }, [activo, contenedor])

  /**
   * Agrupa los manejadores que distinguen foco visible, puntero y selección táctil.
   * @param {string} id Clave estable de la serie.
   * @returns {Object} Propiedades de interacción que comparte el segmento con su representación accesible.
   */
  function controles(id) {
    return {
      onPointerEnter: e => { if (e.pointerType !== 'touch') { setFoco(null); setHover(id) } },
      onPointerLeave: () => setHover(null),
      onPointerDown: e => { puntero.current = e.pointerType; setFoco(null); if (e.pointerType !== 'touch') setFijado(null) },
      onFocus: e => { if (e.currentTarget.matches(':focus-visible')) { setHover(null); setFoco(id) } },
      onBlur: () => { setFoco(null); setFijado(null) },
      onClick: e => {
        setFoco(null)
        if (puntero.current === 'touch' || e.detail === 0) setFijado(prev => prev === id ? null : id)
      },
      onKeyDown: e => {
        puntero.current = ''
        if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setHover(null); setFoco(id) }
      },
    }
  }
  return { activo, controles }
}
