import { createContext, useContext } from 'react'

export const ContextoDemostracion = createContext(false)

export function useModoDemostracion() {
  return useContext(ContextoDemostracion)
}
