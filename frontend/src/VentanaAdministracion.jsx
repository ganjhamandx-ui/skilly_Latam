import VentanaSkilly from './VentanaSkilly.jsx'
import './VentanaAdministracion.css'

/**
 * Aplica la variante amplia y el cuerpo de administración al diálogo compartido.
 * @param {Object} props Propiedades del diálogo, incluido su control de apertura y cierre.
 * @returns {import('react').ReactElement} Ventana administrativa.
 */
export default function VentanaAdministracion(props) {
  return <VentanaSkilly {...props} seccion="Administración"
    variante="sk-dialogo--amplio" claseCuerpo="vam-cuerpo" />
}
