import { createContext, useContext } from 'react'

export const ContextoDemostracion = createContext(false)

/**
 * Lee la política de horarios compartida por el proveedor del portal.
 * @returns {boolean} Estado de demostración publicado en el contexto, desactivado por defecto.
 */
export function useModoDemostracion() {
  return useContext(ContextoDemostracion)
}
