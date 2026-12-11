/** @file Monta la ruta en el contexto de horarios y el límite de carga y errores de SKILLY. */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import CargaPantalla from './CargaPantalla.jsx'
import PantallaActual from './PantallaActual.jsx'
import SaltarContenido from './SaltarContenido.jsx'
import ModoDemostracion from './RelojDemo.jsx'

import './index.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <SaltarContenido />
    <ModoDemostracion>
      <CargaPantalla>
        <PantallaActual />
      </CargaPantalla>
    </ModoDemostracion>
  </StrictMode>,
)
