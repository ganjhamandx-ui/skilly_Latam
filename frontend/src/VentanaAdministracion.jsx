import VentanaSkilly from './VentanaSkilly.jsx'
import './VentanaAdministracion.css'

export default function VentanaAdministracion(props) {
  return <VentanaSkilly {...props} seccion="Administración"
    variante="sk-dialogo--amplio" claseCuerpo="vam-cuerpo" />
}
