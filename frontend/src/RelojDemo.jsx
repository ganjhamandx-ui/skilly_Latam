import { useEffect, useState } from 'react'
import { ContextoDemostracion } from './relojDemo.mjs'

/**
 * Comparte la política de horarios recibida por GET y conserva el modo normal ante un fallo.
 * @param {Object} props Propiedades de ModoDemostracion.
 * @param {React.ReactNode} props.children Árbol que consume la política de horarios.
 * @returns {import('react').ReactElement} Proveedor de contexto de la aplicación.
 */
export default function ModoDemostracion({ children }) {
  const [activo, setActivo] = useState(false)

  useEffect(() => {
    const controlador = new AbortController()
    /**
     * Consulta el modo sin caché y aplica solo una respuesta afirmativa de la lectura vigente.
     * @returns {Promise<void>} Finalización de la consulta y actualización del estado visible.
     */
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
