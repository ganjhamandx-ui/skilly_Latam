import { useEffect, useRef } from 'react'
import './AdminNavegacion.css'

const grupos = [
  {
    nombre: 'Operaciones',
    modulos: [
      ['solicitudes', '/administracion', 'Gestión de solicitudes', '▤'],
      ['validaciones', '/administracion/validaciones', 'Validaciones profesionales', '✓'],
      ['propuestas', '/administracion/propuestas', 'Revisión de propuestas', '◇'],
      ['reclamos', '/administracion/reclamos', 'Gestión de reclamos', '⚑'],
      ['expedientes', '/administracion/expedientes-cancelacion', 'Expedientes de cancelación', '▱'],
    ],
  },
  {
    nombre: 'Finanzas',
    modulos: [
      ['comision', '/administracion/comision', 'Comisión configurable', '%'],
      ['cancelaciones', '/administracion/cancelaciones', 'Cargo por cancelación', '−'],
      ['cuentas', '/administracion/cuentas-bancarias', 'Cuentas bancarias', '▣'],
    ],
  },
  {
    nombre: 'Supervisión',
    modulos: [
      ['indicadores', '/administracion/indicadores', 'Indicadores administrativos', '▥'],
      ['trazabilidad', '/administracion/trazabilidad', 'Trazabilidad operacional', '◎'],
      ['retroalimentacion', '/administracion/retroalimentacion', 'Retroalimentación privada', '✉'],
    ],
  },
]

/**
 * Identifica la ruta activa y conserva visible su enlace en el menú compacto.
 * @param {Object} props Estado y contenido del menú.
 * @param {string} props.activo Clave de la sección actual.
 * @param {Function} props.Icono Componente de iconos de cada acceso.
 * @param {React.ReactNode} [props.children] Contenido previo a los grupos.
 * @returns {React.ReactElement} Navegación agrupada con el destino activo.
 */
export default function AdminNavegacion({ activo, Icono, children }) {
  const activoRef = useRef(null)
  const menuRef = useRef(null)
  useEffect(() => {
    const enlace = activoRef.current
    const fila = menuRef.current
    if (!enlace || !fila) return
    const observador = new ResizeObserver(() => {
      if (fila.scrollWidth <= fila.clientWidth) return
      const marco = fila.getBoundingClientRect()
      const item = enlace.getBoundingClientRect()
      fila.scrollLeft += item.left - marco.left - (marco.width - item.width) / 2
    })
    observador.observe(fila)
    return () => observador.disconnect()
  }, [activo])

  return (
    <nav className="sk-admin-menu" aria-label="Módulos de administración">
      {children}
      <div className="sk-admin-menu__grid" ref={menuRef}>
        {grupos.map(({ nombre, modulos }) => (
          <div key={nombre} className="sk-admin-menu__grupo" role="group" aria-label={nombre}>
            <p aria-hidden="true">{nombre}</p>
            {modulos.map(([id, ruta, titulo, icono]) => (
              <a
                key={id}
                ref={activo === id ? activoRef : null}
                href={ruta}
                className="sk-admin-menu__enlace"
                aria-current={activo === id ? 'page' : undefined}
              >
                {Icono ? <Icono nombre={id} /> : <span aria-hidden="true">{icono}</span>}
                {titulo}
              </a>
            ))}
          </div>
        ))}
      </div>
    </nav>
  )
}
