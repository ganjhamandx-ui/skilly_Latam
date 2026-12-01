import { useEffect, useState } from 'react'
import { ContextoDemostracion } from './relojDemo.mjs'

export default function ModoDemostracion({ children }) {
  const [activo, setActivo] = useState(false)

  useEffect(() => {
    const controlador = new AbortController()
    async function consultar() {
      try {
        const respuesta = await fetch('/api/demo/estado/', {
          cache: 'no-store', signal: controlador.signal,
        })
        if (!respuesta.ok) return
        const datos = await respuesta.json()
        if (!controlador.signal.aborted) setActivo(datos.activo === true)
      } catch {
        // Ante un error se conserva el comportamiento normal en la interfaz.
      }
    }
    void consultar()
    return () => controlador.abort()
  }, [])

  return (
    <ContextoDemostracion.Provider value={activo}>
      {activo && (
        <div className="demo-clock" aria-label="Modo de demostración">
          <strong>Demostración ES4</strong> · Horarios informativos
        </div>
      )}
      {children}
    </ContextoDemostracion.Provider>
  )
}
