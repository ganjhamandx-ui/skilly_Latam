import { useEffect, useRef, useState } from 'react'

export default function useSeleccionGrafico(contenedor) {
  const puntero = useRef('')
  const [hover, setHover] = useState(null)
  const [foco, setFoco] = useState(null)
  const [fijado, setFijado] = useState(null)
  const activo = hover ?? foco ?? fijado

  useEffect(() => {
    if (activo === null) return
    const cancelar = () => { setHover(null); setFoco(null); setFijado(null) }
    const escape = e => { if (e.key === 'Escape') cancelar() }
    const fuera = e => { if (!contenedor.current?.contains(e.target)) cancelar() }
    document.addEventListener('keydown', escape)
    document.addEventListener('pointerdown', fuera)
    return () => {
      document.removeEventListener('keydown', escape)
      document.removeEventListener('pointerdown', fuera)
    }
  }, [activo, contenedor])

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
