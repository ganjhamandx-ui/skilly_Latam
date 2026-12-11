import { erroresDeCampos, mensajeApi as obtenerError, mensajeExcepcion } from './mensajesApi.mjs'
import { enfocarPrimerError } from './navegarContenido.mjs'
// Registra la cuenta profesional con validaciones locales complementarias a las del servidor.
import { useState } from 'react'
import './RegistroProfesional.css'

const inicial = {
  correo: '',
  contrasena: '',
  confirmar_contrasena: '',
  nombres: '',
  apellidos: '',
  telefono: '',
  titulo_profesional: '',
  ubicacion: '',
  resumen: '',
}

/**
 * Registra cuenta y perfil mediante el endpoint de alta profesional.
 * @param {Object} props Acciones del contenedor del formulario.
 * @param {function(): void} [props.onRegistrado] Se invoca al pulsar el botón para volver al acceso,
 * no automáticamente al completar el registro.
 * @returns {import('react').ReactElement} Formulario o confirmación del alta.
 */
export default function RegistroProfesional({ onRegistrado }) {
  const [formulario, setFormulario] = useState(inicial)
  const [mostrarClave, setMostrarClave] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const [errores, setErrores] = useState({})
  const [exito, setExito] = useState('')

  /**
   * Actualiza un campo conservando los demás datos introducidos.
   * @param {string} campo Clave del formulario.
   * @param {string} valor Texto recibido del control.
   * @returns {void}
   */
  function cambiar(campo, valor) {
    setErrores((actual) => {
      if (!actual[campo]) return actual
      const siguiente = { ...actual }
      delete siguiente[campo]
      return siguiente
    })
    setFormulario((actual) => ({
      ...actual,
      [campo]: valor,
    }))
  }

  /**
   * Comprueba campos obligatorios y coincidencia de contraseñas antes del alta protegida por CSRF.
   * @param {import('react').FormEvent} evento Envío del formulario que se cancela.
   * @returns {Promise<void>} Vacía el formulario al guardar o muestra el rechazo del servidor.
   */
  async function registrar(evento) {
    evento.preventDefault()
    const form = evento.currentTarget

    /**
     * Asocia los errores del registro y dirige el foco al primer control afectado.
     * @param {Object} campos Mensajes asociados a los campos de alta.
     */
    function mostrarErrores(campos) {
      setErrores(campos)
      enfocarPrimerError(form)
    }

    if (enviando) return

    if (
      !formulario.correo.trim() ||
      !formulario.nombres.trim() ||
      !formulario.apellidos.trim() ||
      !formulario.contrasena ||
      !formulario.confirmar_contrasena
    ) {
      setError('Completa todos los campos obligatorios.')
      return
    }

    if (
      formulario.contrasena !==
      formulario.confirmar_contrasena
    ) {
      mostrarErrores({ confirmar_contrasena: 'Las contraseñas no coinciden.' })
      return
    }

    setEnviando(true)
    setError('')
    setErrores({})
    setExito('')

    try {
      const csrfRespuesta = await fetch('/api/acceso/csrf/', {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      })

      const csrf = await csrfRespuesta.json().catch(() => ({}))

      if (!csrfRespuesta.ok || !csrf.csrfToken) {
        throw new Error('No se pudo obtener el token CSRF.')
      }

      const entrada = {
        correo: formulario.correo.trim().toLowerCase(),
        contrasena: formulario.contrasena,
        confirmar_contrasena: formulario.confirmar_contrasena,
        nombres: formulario.nombres.trim(),
        apellidos: formulario.apellidos.trim(),
        telefono: formulario.telefono.trim(),
        titulo_profesional: formulario.titulo_profesional.trim(),
        ubicacion: formulario.ubicacion.trim(),
        resumen: formulario.resumen.trim(),
      }

      const respuesta = await fetch(
        '/api/acceso/registro-profesional/',
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'X-CSRFToken': csrf.csrfToken,
          },
          body: JSON.stringify(entrada),
        },
      )

      const datos = await respuesta.json().catch(() => ({}))

      if (!respuesta.ok) {
        const campos = respuesta.status === 400 ? erroresDeCampos(datos, Object.keys(inicial)) : {}
        if (Object.keys(campos).length) {
          mostrarErrores(campos)
          return
        }
        throw new Error(obtenerError(datos, respuesta.status))
      }

      setFormulario(inicial)
      setExito(
        typeof datos.mensaje === 'string'
          ? datos.mensaje
          : 'Cuenta profesional creada correctamente.',
      )
    } catch (fallo) {
      setError(
        mensajeExcepcion(fallo, 'No fue posible crear la cuenta.'),
      )
    } finally {
      setEnviando(false)
    }
  }

  /**
   * Relaciona cada campo inválido con su aviso accesible.
   * @param {string} campo Nombre del campo del registro.
   * @returns {Object} Atributos de accesibilidad para el control.
   */
  const atributosError = (campo) => errores[campo]
    ? { 'aria-invalid': true, 'aria-describedby': `rp-error-${campo}` }
    : {}
  /**
   * Renderiza el aviso de validación con el identificador que referencia el campo.
   * @param {string} campo Clave que tiene el mensaje en el formulario.
   * @returns {React.ReactNode} Mensaje si el campo tiene un error.
   */
  const mostrarCampo = (campo) => errores[campo] && (
    <p className="rp-error-campo" id={`rp-error-${campo}`}>{errores[campo]}</p>
  )

  return (
    <section className="rp-registro" id="registro-profesional" tabIndex={-1} data-destino-navegacion>
      <h2>Crear cuenta profesional</h2>

      <p>
        Registra tus datos personales y profesionales.
        Tu perfil comenzar&aacute; pendiente de validaci&oacute;n
        por parte de Skilly.
      </p>

      {error && (
        <p className="rp-error" role="alert">{error}</p>
      )}

      {exito ? (
        <div className="rp-exito" role="status">
          <p>{exito}</p>
          <p>
            Tu cuenta y tu perfil profesional ya est&aacute;n
            registrados. Puedes iniciar sesi&oacute;n.
          </p>

          <button
            type="button"
            className="rp-boton-principal"
            onClick={() => onRegistrado?.()}
          >
            Ir al inicio de sesi&oacute;n
          </button>
        </div>
      ) : (
        <form className="rp-formulario" onSubmit={registrar}>
          <h3>Datos de acceso</h3>

          <label htmlFor="rp-correo">Correo electr&oacute;nico *</label>
          <input
            id="rp-correo"
            {...atributosError('correo')}
            type="email"
            required
            maxLength={150}
            autoComplete="email"
            value={formulario.correo}
            disabled={enviando}
            onChange={(evento) =>
              cambiar('correo', evento.target.value)
            }
          />
          {mostrarCampo('correo')}

          <div className="rp-dos-columnas">
            <div className="rp-campo">
              <label htmlFor="rp-clave">Contrase&ntilde;a *</label>
              <input
                id="rp-clave"
                {...atributosError('contrasena')}
                type={mostrarClave ? 'text' : 'password'}
                required
                maxLength={128}
                autoComplete="new-password"
                value={formulario.contrasena}
                disabled={enviando}
                onChange={(evento) =>
                  cambiar('contrasena', evento.target.value)
                }
              />
              {mostrarCampo('contrasena')}
            </div>

            <div className="rp-campo">
              <label htmlFor="rp-confirmar">
                Confirmar contrase&ntilde;a *
              </label>
              <input
                id="rp-confirmar"
                {...atributosError('confirmar_contrasena')}
                type={mostrarClave ? 'text' : 'password'}
                required
                maxLength={128}
                autoComplete="new-password"
                value={formulario.confirmar_contrasena}
                disabled={enviando}
                onChange={(evento) =>
                  cambiar('confirmar_contrasena', evento.target.value)
                }
              />
              {mostrarCampo('confirmar_contrasena')}
            </div>
          </div>

          <label className="rp-mostrar">
            <input
              type="checkbox"
              checked={mostrarClave}
              onChange={(evento) =>
                setMostrarClave(evento.target.checked)
              }
            />
            Mostrar contrase&ntilde;as
          </label>

          <h3>Datos personales</h3>

          <div className="rp-dos-columnas">
            <div className="rp-campo">
              <label htmlFor="rp-nombres">Nombres *</label>
              <input
                id="rp-nombres"
                {...atributosError('nombres')}
                required
                value={formulario.nombres}
                disabled={enviando}
                onChange={(evento) =>
                  cambiar('nombres', evento.target.value)
                }
              />
              {mostrarCampo('nombres')}
            </div>

            <div className="rp-campo">
              <label htmlFor="rp-apellidos">Apellidos *</label>
              <input
                id="rp-apellidos"
                {...atributosError('apellidos')}
                required
                value={formulario.apellidos}
                disabled={enviando}
                onChange={(evento) =>
                  cambiar('apellidos', evento.target.value)
                }
              />
              {mostrarCampo('apellidos')}
            </div>
          </div>

          <label htmlFor="rp-telefono">Tel&eacute;fono</label>
          <input
            id="rp-telefono"
            {...atributosError('telefono')}
            type="tel"
            value={formulario.telefono}
            disabled={enviando}
            onChange={(evento) =>
              cambiar('telefono', evento.target.value)
            }
          />
          {mostrarCampo('telefono')}

          <h3>Datos profesionales</h3>

          <label htmlFor="rp-titulo">T&iacute;tulo profesional</label>
          <input
            id="rp-titulo"
            {...atributosError('titulo_profesional')}
            value={formulario.titulo_profesional}
            disabled={enviando}
            onChange={(evento) =>
              cambiar('titulo_profesional', evento.target.value)
            }
          />
          {mostrarCampo('titulo_profesional')}

          <label htmlFor="rp-ubicacion">Ubicaci&oacute;n</label>
          <input
            id="rp-ubicacion"
            {...atributosError('ubicacion')}
            value={formulario.ubicacion}
            disabled={enviando}
            onChange={(evento) =>
              cambiar('ubicacion', evento.target.value)
            }
          />
          {mostrarCampo('ubicacion')}

          <label htmlFor="rp-resumen">Resumen profesional</label>
          <textarea
            id="rp-resumen"
            {...atributosError('resumen')}
            rows={4}
            value={formulario.resumen}
            disabled={enviando}
            onChange={(evento) =>
              cambiar('resumen', evento.target.value)
            }
            placeholder="Describe tu experiencia y especialidad"
          />
          {mostrarCampo('resumen')}

          <p className="rp-nota">
            Los campos con * son obligatorios.
            La creaci&oacute;n de la cuenta no implica
            aprobaci&oacute;n profesional autom&aacute;tica.
          </p>

          <button
            type="submit"
            className="rp-boton-principal"
            disabled={
              enviando ||
              !formulario.correo.trim() ||
              !formulario.nombres.trim() ||
              !formulario.apellidos.trim() ||
              !formulario.contrasena ||
              !formulario.confirmar_contrasena
            }
          >
            {enviando
              ? 'Creando cuenta...'
              : 'Crear mi cuenta profesional'}
          </button>
        </form>
      )}
    </section>
  )
}
