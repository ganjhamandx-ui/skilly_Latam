"""Prueba funcional local con Django, CSRF y PostgreSQL. Revierte sus fixtures."""

import base64
import json
import logging
import os
import re
import sys
from datetime import date, timedelta
from pathlib import Path
from secrets import token_hex
from tempfile import TemporaryDirectory
from unittest.mock import patch

PROJECT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT / "backend"))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

import django

django.setup()

from django.conf import settings
from django.contrib.auth.hashers import make_password
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core import mail
from django.db import connection, transaction
from django.test import Client, override_settings
from django.urls import reverse
from django.utils import timezone

from acceso.models import Usuario
from config.reloj_demo import ZONA
from coordinacion.models import PrestacionServicio, ReunionSolicitud
from marketplace.models import CategoriaServicio, Servicio
from pagos.models import Pago
from profesionales.models import EntrevistaValidacion, Profesional
from reagendamientos.models import SolicitudReagendamiento
from seguimiento import entregables_multiservicio_e3
from solicitudes.models import EmpresaSolicitante, ReservaDisponibilidad

PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j6VQAAAAASUVORK5CYII="
)
ETIQUETA = f"es4-sin-espera-{token_hex(5)}"
CLAVE = f"D3mo!{token_hex(16)}"
DIA = date(2042, 12, 2)


def tarjeta(actor, accion, esperado, estado):
    """Escribe una comparación JSON por línea para contrastar el recorrido por actor.

    Args:
        actor (str): Rol o capa que produjo la comprobación.
        accion (str): Operación o invariante observada.
        esperado (object): Resultado exigido, serializable como JSON.
        estado (object): Valor obtenido durante la ejecución.
    """
    print(json.dumps({"actor": actor, "prueba": accion, "esperado": esperado, "observado": estado},
                     ensure_ascii=False), flush=True)


def operacion(cliente, actor, nombre, esperado, datos=None, *, args=(), archivo=False, metodo="post"):
    """Ejecuta una petición de prueba y contrasta su código antes de consumir la respuesta.

    Obtiene CSRF en las escrituras y omite la referencia privada de entregables al registrar el
    nombre de la prueba.

    Args:
        cliente (Client): Cliente con las cookies del actor.
        actor (str): Etiqueta de la sesión para el resultado.
        nombre (str): Nombre de ruta Django o ruta absoluta local.
        esperado (int): Código HTTP esperado, incluidos los rechazos previstos.
        datos (dict o None): Cuerpo de la petición.
        args (tuple): Argumentos de resolución de la ruta.
        archivo (bool): Activa el envío multipart para adjuntos.
        metodo (str): Método del cliente en minúsculas.

    Returns:
        dict o HttpResponse: JSON decodificado o respuesta sin decodificar para descargas.

    Raises:
        AssertionError: El estado recibido difiere del esperado.
    """
    ruta = nombre if nombre.startswith("/") else reverse(nombre, args=args)
    if nombre.startswith("/api/seguimiento/empresa/"):
        nombre = "entregables_empresa"
    if metodo == "get":
        respuesta = cliente.get(ruta)
    else:
        token = cliente.get(reverse("csrf_token")).json()["csrfToken"]
        enviar = getattr(cliente, metodo)
        opciones = {} if archivo else {"content_type": "application/json"}
        respuesta = enviar(ruta, datos or {}, HTTP_X_CSRFTOKEN=token, **opciones)
    tarjeta(actor, nombre, esperado, respuesta.status_code)
    if respuesta.status_code != esperado:
        try:
            mensajes = respuesta.json()
            detalles = {k: v for k, v in mensajes.items() if k in {
                "mensaje", "detail", "non_field_errors", "tipo_documento", "correo", "nombre", "modalidad",
                "descripcion", "categoria", "id_servicio", "referencia_precio", "rut", "hora_inicio",
                "id_categoria", "decision", "version_propuesta", "enlace_reunion",
            }}
        except (ValueError, AttributeError):
            detalles = {}
        raise AssertionError(f"{nombre}: HTTP {respuesta.status_code}, esperado {esperado}. {detalles}")
    return respuesta.json() if respuesta.headers.get("Content-Type") == "application/json" else respuesta


def cliente():
    """Crea un cliente local independiente que exige los controles CSRF de Django.

    Returns:
        Client: Cliente sin sesión inicial.
    """
    return Client(enforce_csrf_checks=True, HTTP_HOST="127.0.0.2")


def iniciar(actores, correo, actor):
    """Autentica la cuenta sintética y conserva sus cookies en el cliente recibido.

    Args:
        actores (Client): Cliente del actor.
        correo (str): Correo generado para la ejecución.
        actor (str): Rol mostrado en el registro.
    """
    operacion(actores, actor, "iniciar_sesion", 200, {"correo": correo, "contrasena": CLAVE})


def crear_actores():
    """Prepara la cuenta administrativa, registra al profesional y separa las tres sesiones.

    Returns:
        tuple: Clientes de administración, profesional y organización, en ese orden.
    """
    admin = cliente()
    correo_admin = f"{ETIQUETA}-admin@example.test"
    Usuario.objects.create(correo=correo_admin, password_hash=make_password(CLAVE),
                           rol="ADMIN_SKILLY", estado="ACTIVO",
                           fecha_creacion=timezone.now(), fecha_actualizacion=timezone.now())
    iniciar(admin, correo_admin, "Administración")
    profesional = cliente()
    correo_prof = f"{ETIQUETA}-prof@example.test"
    operacion(profesional, "Preparación", "registro_profesional", 201, {
        "correo": correo_prof, "contrasena": CLAVE, "confirmar_contrasena": CLAVE,
        "nombres": "Perfil Sintético", "apellidos": "Demostración ES4",
    })
    iniciar(profesional, correo_prof, "Profesional")
    return admin, profesional, cliente()


def subir(profesional, nombre, esperado=201, reemplaza=None, tipo="CERTIFICADO"):
    """Envía el archivo de ensayo como antecedente nuevo o versión sustitutiva.

    Args:
        profesional (Client): Sesión del profesional sintético.
        nombre (str): Nombre del archivo sintético.
        esperado (int): Estado HTTP que debe devolver la carga.
        reemplaza (int o None): Identificador de la versión que se corrige.
        tipo (str): Categoría del antecedente.

    Returns:
        dict: Resultado del endpoint de documentación.
    """
    datos = {
        "tipo_documento": tipo,
        "archivo": SimpleUploadedFile(f"{nombre}.png", PNG, content_type="image/png"),
    }
    if reemplaza is not None:
        datos["id_documento_reemplazado"] = reemplaza
    return operacion(profesional, "Profesional", "subir-documento-profesional", esperado, datos, archivo=True)


def entrevista(admin, profesional):
    """Comprueba el circuito documental, la subsanación y la entrevista antes de habilitar al
    titular.

    Args:
        admin (Client): Sesión administrativa de prueba.
        profesional (Client): Sesión del profesional sintético.

    Returns:
        Profesional: Perfil que completó la validación del banco.
    """
    from profesionales.models import ValidacionDocumento

    original = subir(profesional, "certificado-sintetico")["documento"]["id_documento"]
    titulo = subir(profesional, "titulo-sintetico", tipo="TITULO")["documento"]["id_documento"]
    expediente = operacion(profesional, "Profesional", "solicitar-mi-validacion", 201)["solicitud"]["id_validacion"]
    operacion(profesional, "Profesional", "solicitar-mi-validacion", 409)
    subir(profesional, "carga-tardia", esperado=409)
    args = (expediente,)
    operacion(admin, "Administración", "resolver-validacion-documental-admin", 200,
              {"accion": "INICIAR_REVISION"}, args=args)
    operacion(admin, "Administración", "resolver-validacion-documental-admin", 409,
              {"accion": "FINALIZAR_REVISION"}, args=args)
    operacion(admin, "Administración", "detalle_validacion_administracion", 200, args=args, metodo="get")
    operacion(admin, "Administración", "resolver-validacion-documental-admin", 200, {
        "accion": "REVISAR_DOCUMENTO", "id_documento": titulo, "decision": "APROBADA",
    }, args=args)
    operacion(admin, "Administración", "resolver-validacion-documental-admin", 200, {
        "accion": "REVISAR_DOCUMENTO", "id_documento": original,
        "decision": "RECHAZADA", "observacion": "Corrección de antecedentes sintéticos de prueba.",
    }, args=args)
    operacion(admin, "Administración", "resolver-validacion-documental-admin", 200, {
        "accion": "RECHAZAR", "observacion": "Devuelve el certificado observado al profesional.",
    }, args=args)
    subir(profesional, "titulo-bloqueado", esperado=409, reemplaza=titulo, tipo="TITULO")
    correccion = subir(profesional, "certificado-corregido", reemplaza=original)["documento"]["id_documento"]
    subir(profesional, "segundo-reemplazo", esperado=409, reemplaza=original)
    operacion(profesional, "Profesional", "solicitar-mi-validacion", 200,
              {"accion": "REENVIAR_CORRECCIONES"})
    operacion(admin, "Administración", "resolver-validacion-documental-admin", 200, {
        "accion": "REVISAR_DOCUMENTO", "id_documento": correccion, "decision": "APROBADA",
    }, args=args)
    operacion(admin, "Administración", "resolver-validacion-documental-admin", 200,
              {"accion": "FINALIZAR_REVISION"}, args=args)
    revisiones = dict(ValidacionDocumento.objects.filter(id_validacion_id=expediente)
                      .values_list("id_documento_id", "estado_revision"))
    assert revisiones[titulo] == "APROBADA" and revisiones[correccion] == "APROBADA"
    assert revisiones[original] == "REEMPLAZADA"
    assert ValidacionDocumento.objects.get(
        id_validacion_id=expediente, id_documento_id=original
    ).observacion == "Corrección de antecedentes sintéticos de prueba."
    tarjeta("PostgreSQL", "documentos original, título y corrección",
            ["REEMPLAZADA", "APROBADA", "APROBADA"], [revisiones[original], revisiones[titulo], revisiones[correccion]])
    horario = {"fecha": str(DIA), "hora_inicio": "09:10", "hora_fin": "09:40", "capacidad": 1}
    candidato = operacion(admin, "Administración", "crear_bloque_entrevista_administracion", 201, horario)
    operacion(admin, "Administración", "crear_bloque_entrevista_administracion", 409, horario)
    id_bloque = candidato["bloque"]["id_bloque_entrevista"]
    reserva = {"id_bloque_entrevista": id_bloque}
    operacion(profesional, "Profesional", "reserva_entrevista_profesional", 201, reserva)
    operacion(profesional, "Profesional", "reserva_entrevista_profesional", 409, reserva)
    operacion(profesional, "Profesional", "cancelar_entrevista_profesional", 200, {
        "motivo": "Liberación de cupo para comprobar nueva reserva de la entrevista sintética.",
    })
    operacion(profesional, "Profesional", "reserva_entrevista_profesional", 201, reserva)
    decision = {"resultado": "APROBADO", "observacion": "Entrevista sintética académica.",
                "confirmacion_realizada": True}
    with override_settings(SKILLY_DEMO_MODE=False):
        operacion(admin, "Administración en modo normal", "resolver-entrevista-validacion-admin",
                  409, decision, args=args)
    operacion(admin, "Administración", "resolver-entrevista-validacion-admin", 200, decision, args=args)
    perfil = Profesional.objects.get(id_usuario__correo=f"{ETIQUETA}-prof@example.test")
    entrevista_final = EntrevistaValidacion.objects.get(id_validacion_id=expediente, estado="REALIZADA")
    assert perfil.estado_validacion == "APROBADO" and entrevista_final.id_bloque_entrevista_id == id_bloque
    tarjeta("PostgreSQL", "perfil y entrevista después de resolver", "APROBADO / REALIZADA",
            f"{perfil.estado_validacion} / {entrevista_final.estado}")
    return perfil


def publicar_servicio(admin, profesional, perfil, nombre=None):
    """Somete la oferta del profesional al circuito de revisión comercial y publicación.

    Args:
        admin (Client): Sesión administrativa de prueba.
        profesional (Client): Sesión del profesional sintético.
        perfil (Profesional): Titular de la propuesta.
        nombre (str o None): Nombre alternativo para distinguir ofertas del ensayo.

    Returns:
        Servicio: Oferta recuperada tras su publicación.
    """
    categoria = CategoriaServicio.objects.exclude(estado__in=["INACTIVA", "INACTIVO"]).first()
    assert categoria is not None, "El catálogo debe tener una categoría activa."
    contenido = {
        "nombre": nombre or f"Servicio sintético {ETIQUETA}",
        "descripcion": "Servicio sintético de contraste de agenda y seguimiento ES4.",
        "alcance": "Reunión remota y respaldo documental ficticio.",
        "id_categoria": categoria.pk,
        "modalidad": "REMOTA",
        "referencia_precio": "10000 CLP",
    }
    operacion(profesional, "Profesional", "mis_servicios_profesionales", 201, contenido)
    servicio = Servicio.objects.get(id_profesional=perfil, nombre=contenido["nombre"])
    args = (servicio.pk,)
    operacion(profesional, "Profesional", "publicar_servicio_profesional", 409, args=args)
    operacion(profesional, "Profesional", "enviar_servicio_revision_profesional", 200, args=args)
    operacion(admin, "Administración", "revisar_servicio_administracion", 201, {
        "decision": "SOLICITAR_CORRECCIONES",
        "observacion": "Aclarar el entregable de demostración antes de publicar.",
    }, args=args)
    operacion(profesional, "Profesional", "detalle_servicio_profesional_propio", 200,
              {"alcance": "Reunión remota y entrega de un respaldo académico sintético."},
              args=args, metodo="patch")
    operacion(profesional, "Profesional", "enviar_servicio_revision_profesional", 200, args=args)
    operacion(admin, "Administración", "revisar_servicio_administracion", 201, {
        "decision": "APROBAR_REVISION", "version_propuesta": contenido,
    }, args=args)
    operacion(profesional, "Profesional", "version_revisada_profesional", 200, args=args, metodo="get")
    operacion(profesional, "Profesional", "version_revisada_profesional", 200, args=args)
    operacion(profesional, "Profesional", "publicar_servicio_profesional", 200, args=args)
    operacion(profesional, "Profesional", "detalle_servicio_marketplace", 200, args=args, metodo="get")
    servicio.refresh_from_db()
    assert servicio.estado_publicacion == "PUBLICADO"
    return servicio


def disponibilidad(profesional, dia, inicio, fin, esperado=201):
    """Envía una franja al endpoint de disponibilidad y comprueba el resultado esperado.

    Args:
        profesional (Client): Sesión del profesional sintético.
        dia (date): Día de la oferta.
        inicio (str): Hora inicial local.
        fin (str): Hora final local.
        esperado (int): Respuesta esperada para la operación.

    Returns:
        dict: Cuerpo de la respuesta de disponibilidad.
    """
    horario = {"fecha": str(dia), "hora_inicio": inicio, "hora_fin": fin}
    return operacion(profesional, "Profesional", "mi_disponibilidad_profesional", esperado, horario)


def rut_sintetico(semilla):
    """Construye un identificador sintético con dígito verificador para datos de ensayo.

    Args:
        semilla (int): Semilla que distingue a las entidades del banco.

    Returns:
        str: RUT calculado para la prueba.
    """
    numero = 99000000 + int(token_hex(2), 16) + semilla
    while True:
        suma = sum(int(digito) * (2 + i % 6) for i, digito in enumerate(reversed(str(numero))))
        resto = 11 - suma % 11
        rut = f"{numero}-{('0' if resto == 11 else 'K' if resto == 10 else str(resto))}"
        if not EmpresaSolicitante.objects.filter(rut=rut).exists():
            return rut
        numero += 1


def contratar(admin, profesional, organizacion, perfil, servicio, bloque, rama):
    """Recorre solicitud directa, decisión, condiciones, pago académico y primera reserva.

    Args:
        admin (Client): Sesión administrativa de prueba.
        profesional (Client): Sesión del profesional sintético.
        organizacion (Client): Cliente de la organización que usa la referencia privada.
        perfil (Profesional): Perfil validado.
        servicio (Servicio): Oferta publicada en el banco aislado.
        bloque (int): Clave del bloque de disponibilidad del profesional.
        rama (str): Etiqueta que identifica la variante de contratación.

    Returns:
        tuple: Claves de prestación y pago, referencia privada de seguimiento y clave de
            solicitud.
    """
    datos = {
        "id_servicio": servicio.pk, "id_disponibilidad": bloque,
        "nombre_organizacion": f"Organización ficticia {ETIQUETA} {rama}",
        "nombre_contacto": "Contacto de prueba",
        "correo_contacto": f"{ETIQUETA}-{rama}@example.test", "rut": "99000000-X",
        "objetivo": "Comprobar contratación y primera reunión en SKILLY.",
        "descripcion_necesidad": "Solicitud sintética separada para una prueba funcional y reversible.",
    }
    operacion(organizacion, "Organización", "enviar_solicitud_servicio_publica", 400, datos)
    datos["rut"] = rut_sintetico(bloque)
    solicitud = operacion(organizacion, "Organización", "enviar_solicitud_servicio_publica", 201, datos)["solicitud"]
    referencia = solicitud["referencia_seguimiento"]
    sid = solicitud["id_solicitud"]
    operacion(organizacion, "Organización", "seguimiento_solicitud_servicio_publica", 200,
              args=(referencia,), metodo="get")
    ruta_bandeja = reverse("solicitudes_empresariales_administracion")
    intermediadas = operacion(admin, "Administración", ruta_bandeja, 200, metodo="get")
    assert all(item["id_solicitud"] != sid for item in intermediadas["solicitudes"])
    bandeja = operacion(admin, "Administración", ruta_bandeja + "?canal=marketplace", 200, metodo="get")
    assert any(item["id_solicitud"] == sid for item in bandeja["solicitudes"])
    historial = operacion(admin, "Administración", "coordinacion_solicitud_administracion", 200,
                          args=(sid,), metodo="get")["historial_marketplace"]
    assert [fila["accion"] for fila in historial] == ["Solicitud recibida", "Solicitud enviada al titular"]
    operacion(admin, "Administración", "detalle_solicitud_empresarial_administracion", 200,
              args=(sid,), metodo="get")
    operacion(admin, "Administración", "asignacion_solicitud_administracion", 409, {"modo": "AUTOASIGNAR"}, args=(sid,))
    operacion(admin, "Administración", "confirmar_asociacion_solicitud_profesional", 409, args=(sid, perfil.pk))
    operacion(admin, "Administración", "preparar_prestacion_servicio_administracion", 409, args=(sid, perfil.pk))
    bandeja_prof = operacion(profesional, "Profesional", "mis_oportunidades_profesional", 200, metodo="get")
    oportunidad = next(x for x in bandeja_prof["oportunidades"] if x["id_solicitud"] == sid)
    assert oportunidad["estado"] == "PENDIENTE" and oportunidad["estado_solicitud"] == "PENDIENTE_PROFESIONAL"
    assert oportunidad["necesidad"]["horario"] and oportunidad["necesidad"]["referencia_precio"] == servicio.referencia_precio
    decidir = f"/api/coordinacion/mis-oportunidades/{sid}/decision/"
    operacion(profesional, "Profesional", decidir, 200, {"accion":"ACEPTAR"})
    operacion(profesional, "Profesional", decidir, 409, {"accion":"ACEPTAR"})
    assert not PrestacionServicio.objects.filter(id_solicitud_id=sid).exists()
    assert not Pago.objects.filter(id_prestacion__id_solicitud_id=sid).exists()
    tarjeta("PostgreSQL", "aceptación profesional sin prestación ni pago", [0, 0], [0, 0])
    operacion(admin, "Administración", "preparar_prestacion_servicio_administracion", 409, args=(sid, perfil.pk))
    operacion(admin, "Administración", "asignacion_solicitud_administracion", 201, {"modo": "AUTOASIGNAR"}, args=(sid,))
    operacion(admin, "Administración", "asignacion_solicitud_administracion", 409, {"modo": "AUTOASIGNAR"}, args=(sid,))
    operacion(admin, "Administración", "confirmar_asociacion_solicitud_profesional", 409, args=(sid, perfil.pk))
    operacion(admin, "Administración", "proponer_asociacion_solicitud_profesional", 409, args=(sid,))
    prestacion = operacion(admin, "Administración", "preparar_prestacion_servicio_administracion", 201,
                          args=(sid, perfil.pk))["prestacion"]["id_prestacion"]
    operacion(admin, "Administración", "coordinacion_solicitud_administracion", 200, {
        "accion": "COMUNICAR_CONDICIONES",
        "hitos": [{"nombre":"Diagnóstico", "entregable":"Informe inicial", "criterio":"Incluye alcance pactado", "porcentaje":"40"},
                  {"nombre":"Informe", "entregable":"Versión final", "criterio":"Incluye correcciones acordadas", "porcentaje":"60"}],
        "condiciones_comunicadas": "Servicio ficticio de evaluación ES4. Reunión remota y entrega académica sin movimiento bancario.",
    }, args=(sid,))
    politica = operacion(organizacion, "Organización", "politica_cancelacion_empresa_e3", 200,
                          args=(referencia,), metodo="get")
    operacion(organizacion, "Organización", "politica_cancelacion_empresa_e3", 201, {
        "acepto": True, "version": politica["version"], "version_condiciones": politica["version_condiciones"],
    }, args=(referencia,))
    destino = operacion(organizacion, "Organización", "disponibilidad_transferencia_empresa", 200,
                         args=(referencia,), metodo="get")
    # Solo registra un archivo sintético en la instancia local. No contacta un banco.
    cuenta = destino.get("cuenta") or destino.get("cuenta_receptora") or {}
    datos_pago = {
        "metodo_pago": "TRANSFERENCIA",
        "referencia_transaccion": f"SIM-ES4-{rama}-{ETIQUETA}",
        "comprobante_transferencia": SimpleUploadedFile("comprobante-ficticio.png", PNG, content_type="image/png"),
    }
    if cuenta.get("id_cuenta"):
        datos_pago["id_cuenta_receptora"] = cuenta["id_cuenta"]
    operacion(organizacion, "Organización", "iniciar_pago_transferencia_empresa", 201,
              datos_pago, args=(referencia,), archivo=True)
    pago = Pago.objects.get(id_prestacion_id=prestacion)
    operacion(admin, "Administración", "detalle_pago_administracion", 200, {
        "accion": "VERIFICAR_TRANSFERENCIA", "observacion": "Validación de comprobante ficticio sin depósito bancario.",
    }, args=(pago.pk,))
    pago.refresh_from_db()
    assert pago.estado_pago == "RETENIDO"
    tarjeta("PostgreSQL", "verificación de transferencia académica", "RETENIDO", pago.estado_pago)
    operacion(admin, "Administración", "gestion_agenda_prestacion_administracion", 201, {
        "accion": "AGENDAR_PRIMERA_REUNION", "modalidad": "REMOTA",
        "enlace_reunion": "https://example.test/reunion-es4",
    }, args=(prestacion,))
    assert PrestacionServicio.objects.get(pk=prestacion).estado == "CONTRATADA"
    assert ReservaDisponibilidad.objects.get(id_solicitud_id=sid, estado="ACTIVA").id_disponibilidad_id == bloque
    reunion = ReunionSolicitud.objects.get(id_solicitud_id=sid, estado="AGENDADA")
    assert reunion.id_profesional_id == perfil.pk
    return prestacion, pago.pk, referencia, sid


def reagendar(admin, profesional, organizacion, caso, bloque, inicio_profesional):
    """Prueba la negociación bilateral y su aplicación final en la agenda segura.

    Args:
        admin (Client): Sesión administrativa de prueba.
        profesional (Client): Sesión del profesional sintético.
        organizacion (Client): Cliente de la organización que usa la referencia privada.
        caso (tuple): Identificadores de prestación y pago, referencia firmada y solicitud.
        bloque (int): Clave del bloque de disponibilidad del profesional.
        inicio_profesional (bool): Selecciona si inicia el titular en lugar de la organización.
    """
    prestacion, _, referencia, sid = caso
    politica = operacion(organizacion, "Organización", "reagenda_organizacion", 200,
                          args=(referencia,), metodo="get")["politica"]["version"]
    motivo = "Impedimento sintético identificado en la prueba de horario ES4."
    if inicio_profesional:
        resultado = operacion(profesional, "Profesional", "reagenda_profesional", 201, {
            "accion": "SOLICITAR_PROFESIONAL", "id_prestacion": prestacion, "motivo": motivo,
            "acepta_politica": "true", "politica_version": politica,
            "alternativas_existentes": json.dumps([bloque]),
            "evidencia": SimpleUploadedFile("justificante-sintetico.png", PNG, content_type="image/png"),
        }, archivo=True)
        identificador = resultado["solicitud"]["id"]
        operacion(admin, "Administración", "reagenda_administracion", 200,
                  {"accion": "VALIDAR_ALTERNATIVAS", "id": identificador})
        operacion(admin, "Administración", "reagenda_administracion", 409,
                  {"accion": "CONFIRMAR", "id": identificador})
        operacion(organizacion, "Organización", "reagenda_organizacion", 200,
                  {"accion": "SELECCIONAR", "id": identificador, "id_disponibilidad": bloque}, args=(referencia,))
    else:
        resultado = operacion(organizacion, "Organización", "reagenda_organizacion", 201,
                              {"motivo": motivo, "acepta_politica": True, "politica_version": politica},
                              args=(referencia,))
        identificador = resultado["solicitud"]["id"]
        operacion(admin, "Administración", "reagenda_administracion", 200,
                  {"accion": "PROPONER", "id": identificador, "id_disponibilidad": bloque})
        operacion(admin, "Administración", "reagenda_administracion", 409,
                  {"accion": "CONFIRMAR", "id": identificador})
        operacion(profesional, "Profesional", "reagenda_profesional", 200,
                  {"accion": "ACEPTAR", "id": identificador})
    operacion(admin, "Administración", "reagenda_administracion", 200,
              {"accion": "CONFIRMAR", "id": identificador})
    assert SolicitudReagendamiento.objects.get(pk=identificador).estado == "CONFIRMADO"
    assert ReservaDisponibilidad.objects.get(id_solicitud_id=sid, estado="ACTIVA").id_disponibilidad_id == bloque
    assert ReservaDisponibilidad.objects.filter(id_solicitud_id=sid, estado="REAGENDADA").exists()
    tarjeta("PostgreSQL", "historial y reserva tras reagendamiento", "CONFIRMADO / ACTIVA", "CONFIRMADO / ACTIVA")


def ejecutar_prestacion(admin, profesional, organizacion, caso, bloque):
    """Comprueba entregas versionadas, rechazo de cierres prematuros y liberación académica tras
    resolver el reclamo.

    Args:
        admin (Client): Sesión administrativa de prueba.
        profesional (Client): Sesión del profesional sintético.
        organizacion (Client): Cliente de la organización que usa la referencia privada.
        caso (tuple): Identificadores de prestación y pago, referencia firmada y solicitud.
        bloque (int): Semilla de la cuenta ficticia de abono.
    """
    prestacion, pago, referencia, _ = caso
    args = (prestacion,)
    operacion(profesional, "Profesional", "mis_servicios_coordinados_profesional", 200, metodo="get")
    operacion(organizacion, "Organización", "seguimiento_prestacion_empresa", 200,
              args=(referencia,), metodo="get")
    operacion(organizacion, "Organización", "estado_pago_empresa", 200, args=(referencia,), metodo="get")
    operacion(profesional, "Profesional", "pago_prestacion_profesional", 200, args=args, metodo="get")
    operacion(profesional, "Profesional", "seguimiento_prestacion_profesional", 201,
                      {"estado": "INICIADO", "detalle": "Inicio de trabajo académico con entregables de prueba."}, args=args)
    operacion(profesional, "Profesional", "aviso_incidencia_profesional", 201, {
        "motivo": "OTRO", "descripcion": "Se registra una incidencia informativa sintética sin cancelar la prestación.",
    }, args=args)
    cierre = {"accion": "FINALIZAR_PRESTACION"}
    operacion(admin, "Administración", "seguimiento_prestacion_administracion", 409, cierre, args=args)
    ruta_entrega = f"/api/seguimiento/profesional/prestaciones/{prestacion}/entregas-con-archivos/"
    versiones = []
    for numero in (1, 2, 3):
        entrega = operacion(profesional, "Profesional", ruta_entrega, 201, {
            "descripcion": f"Informe sintético, versión {numero}.",
            "archivos": [SimpleUploadedFile(f"respaldo-{numero}.png", PNG, content_type="image/png")],
        }, archivo=True)["entrega"]
        assert entrega["version"] == numero
        listado = operacion(organizacion, "Organización", f"/api/seguimiento/empresa/{referencia}/entregables/", 200, metodo="get")
        assert listado["archivos"]
        if numero == 1:
            continue
        revisada = operacion(organizacion, "Organización", "revision_entrega_empresa", 201 if numero == 2 else 200, {
            "accion": "OBSERVAR" if numero == 2 else "ACEPTAR",
            "detalle": "Solicitamos aclarar el alcance del informe ficticio antes de aceptarlo.",
        }, args=(referencia, entrega["id_entrega"]))
        versiones.append(revisada["entrega"]["estado"])
    assert versiones == ["CON_OBSERVACIONES", "ACEPTADA"]
    archivo = entregables_multiservicio_e3.ArchivoEntregaE3.objects.filter(
        id_entrega__id_prestacion_id=prestacion
    ).order_by("pk").first()
    descarga = operacion(profesional, "Profesional", f"/api/seguimiento/profesional/entregables/archivos/{archivo.pk}/",
                         200, metodo="get")
    # El iterador del cliente cierra la respuesta al terminar de leerla.
    assert b"".join(descarga.streaming_content) == PNG
    operacion(organizacion, "Sin sesión profesional",
              f"/api/seguimiento/profesional/entregables/archivos/{archivo.pk}/", 403, metodo="get")
    reclamo = operacion(organizacion, "Organización", "registrar_reclamo_empresa", 201, {
        "motivo": "Inconformidad con la entrega",
        "descripcion": "Consulta sintética de prueba sobre el alcance documentado en el informe.",
    }, args=(referencia,))["reclamo"]
    assert reclamo["estado"] == "ABIERTO"
    operacion(admin, "Administración", "seguimiento_prestacion_administracion", 409, cierre, args=args)
    decision = {
        "decision": "RECLAMO_RESUELTO", "efecto_economico": "LIBERACION",
        "observacion": "Antecedentes sintéticos aclarados. Se mantiene el trámite de liberación separado.",
    }
    operacion(admin, "Administración", "gestion_reclamo_administracion", 201, decision, args=(reclamo["id_reclamo"],))
    operacion(admin, "Administración", "gestion_reclamo_administracion", 409, decision, args=(reclamo["id_reclamo"],))
    operacion(admin, "Administración", "seguimiento_prestacion_administracion", 200, cierre, args=args)
    resultado = PrestacionServicio.objects.get(pk=prestacion)
    assert resultado.estado == "FINALIZADA" and resultado.fecha_cierre is not None
    assert Pago.objects.get(pk=pago).estado_pago == "RETENIDO"
    operacion(admin, "Administración", "liberar_pago_administracion", 200,
              {"accion": "LIBERAR_PAGO", "observacion": "Liberación académica del comprobante sintético."}, args=(pago,))
    assert Pago.objects.get(pk=pago).estado_pago == "LIBERADO"
    operacion(profesional, "Profesional", "mi_cuenta_pago", 200, {
        "titular": "Titular Sintético ES4", "rut_titular": rut_sintetico(bloque),
        "banco": "Banco de demostración", "tipo_cuenta": "VISTA", "numero_cuenta": "9900990011",
        "correo": f"{ETIQUETA}-destino@example.test",
    }, metodo="put")
    abono = {"accion": "REGISTRAR_ABONO", "referencia_abono": f"SIM-ES4-{ETIQUETA}", "confirmado": True}
    operacion(admin, "Administración", "destino_abono_pago", 201, abono, args=(pago,))
    operacion(admin, "Administración", "destino_abono_pago", 409, abono, args=(pago,))
    operacion(profesional, "Profesional", "mis_abonos", 200, metodo="get")
    respuesta = operacion(organizacion, "Organización", "retroalimentacion_privada_empresa", 201, {
        "contenido": "Comentario privado sintético para comprobar el cierre y una recomendación académica.",
    }, args=(referencia,))
    feedback = respuesta["retroalimentacion"]["id_feedback"]
    operacion(admin, "Administración", "gestion_retroalimentacion_administracion", 200, args=(feedback,), metodo="get")
    guia = operacion(admin, "Administración", "gestion_retroalimentacion_administracion", 201, {
        "titulo": "Recomendación de demostración", "descripcion": "Presentar un resumen de cada versión del informe.",
    }, args=(feedback,))
    recomendacion = guia["recomendacion"]["id_recomendacion"]
    operacion(admin, "Administración", "comunicar_recomendacion_administracion", 200, args=(recomendacion,))
    operacion(profesional, "Profesional", "detalle_recomendacion_profesional", 200,
              args=(recomendacion,), metodo="get")
    tarjeta("PostgreSQL", "cierre y resultado económico", "FINALIZADA / LIBERADO", "FINALIZADA / LIBERADO")


def cancelar(admin, profesional, organizacion, caso, inicio_profesional):
    """Tramita una cancelación y comprueba la distribución académica y el cierre de su expediente.

    Args:
        admin (Client): Sesión administrativa de prueba.
        profesional (Client): Sesión del profesional sintético.
        organizacion (Client): Cliente de la organización que usa la referencia privada.
        caso (tuple): Identificadores de prestación y pago, referencia firmada y solicitud.
        inicio_profesional (bool): Selecciona la solicitud del profesional o la de la empresa.
    """
    prestacion, pago, referencia, _ = caso
    actor = profesional if inicio_profesional else organizacion
    nombre = "Profesional" if inicio_profesional else "Organización"
    ruta = "cancelacion_profesional_e3" if inicio_profesional else "cancelacion_empresa_e3"
    args = (prestacion if inicio_profesional else referencia,)
    solicitud = {
        "motivo": "Motivo sintético de cancelación académica.",
        "descripcion": "Expediente independiente de prueba. No corresponde a un caso ni a un pago real.",
    }
    expediente = operacion(actor, nombre, ruta, 201, solicitud, args=args, archivo=True)["expediente"]
    operacion(actor, nombre, ruta, 409, solicitud, args=args, archivo=True)
    assert expediente["estado"] == "PENDIENTE"
    cid = (expediente["id_expediente"],)
    operacion(organizacion, "Organización", "estado_cancelacion_empresa_e3", 200,
              args=(referencia,), metodo="get")
    dictamen = {"decision": "JUSTIFICADA", "fundamento": "Evaluación sintética con causa justificada para la prueba.",
                "monto_trabajo_acreditado": "1000"}
    operacion(admin, "Administración", "expediente_cancelacion_e3", 409,
              {**dictamen, "monto_trabajo_acreditado": "11000"}, args=cid, metodo="patch")
    operacion(admin, "Administración", "expediente_cancelacion_e3", 200, dictamen, args=cid, metodo="patch")
    assert PrestacionServicio.objects.get(pk=prestacion).estado == "CONTRATADA"
    operacion(admin, "Administración", "gestion_agenda_prestacion_administracion", 200, {
        "accion": "CANCELAR", "motivo": "Cancelación de prestación sintética tras revisión legítima del expediente.",
    }, args=(prestacion,))
    liquidacion = {
        "cargo_autorizado": "0", "fundamento": "Constancia sintética de distribución académica sin movimiento de fondos.",
        "derechos_verificados": True, "excepcion_legal": False, "confirmacion_sin_dinero": True,
    }
    if expediente["id_reclamo"]:
        operacion(admin, "Administración", "liquidacion_cancelacion_e3", 409, liquidacion, args=cid)
        operacion(admin, "Administración", "gestion_reclamo_administracion", 201, {
            "decision": "CANCELACION_JUSTIFICADA", "efecto_economico": "REVERSA", "monto_afectado": "9000",
            "observacion": "Reclamo sintético resuelto de manera independiente del expediente.",
        }, args=(expediente["id_reclamo"],))
    operacion(admin, "Administración", "liquidacion_cancelacion_e3", 201, liquidacion, args=cid)
    operacion(admin, "Administración", "cierre_simulado_cancelacion_e3", 201, {
        "confirmar_simulacion": True, "confirmar_sin_dinero_real": True,
    }, args=cid)
    assert PrestacionServicio.objects.get(pk=prestacion).estado == "CANCELADA"
    assert Pago.objects.get(pk=pago).estado_pago == "DISTRIBUIDO_SIMULADO"
    tarjeta("PostgreSQL", f"cancelación {nombre} y distribución", "CANCELADA / DISTRIBUIDO_SIMULADO",
            "CANCELADA / DISTRIBUIDO_SIMULADO")


def configuracion_economica(admin):
    """Ensaya límites de configuración y el ciclo de las cuentas institucionales ficticias.

    Args:
        admin (Client): Sesión administrativa de prueba.
    """
    for ruta in ("configuracion_comision_administracion", "configuracion_cargo_cancelacion_e3"):
        operacion(admin, "Administración", ruta, 200, metodo="get")
        operacion(admin, "Administración", ruta, 400, {"valor_nuevo": "101"}, metodo="patch")
    datos = {
        "titular": "Cuenta institucional sintética ES4", "rut_titular": rut_sintetico(10),
        "banco": "Banco de demostración", "tipo_cuenta": "VISTA", "numero_cuenta": "9900990089",
        "correo": f"{ETIQUETA}-institucional@example.test",
    }
    operacion(admin, "Administración", "cuentas_bancarias_skilly", 400, {**datos, "principal": True})
    cuenta = operacion(admin, "Administración", "cuentas_bancarias_skilly", 201, datos)["cuenta"]
    assert cuenta["activa"] is False and cuenta["principal"] is False
    ident = (cuenta["id_cuenta"],)
    operacion(admin, "Administración", "cuenta_bancaria_detalle", 409,
              {"accion": "PRINCIPAL"}, args=ident, metodo="patch")
    operacion(admin, "Administración", "cuenta_bancaria_detalle", 200,
              {"accion": "ACTIVAR"}, args=ident, metodo="patch")
    operacion(admin, "Administración", "cuenta_bancaria_detalle", 200,
              {"accion": "DESACTIVAR"}, args=ident, metodo="patch")
    operacion(admin, "Administración", "cuentas_bancarias_skilly", 200, metodo="get")


def recuperar_acceso(profesional):
    """Ejercita la recuperación de la cuenta del ensayo mediante el correo de pruebas.

    Args:
        profesional (Client): Sesión del profesional sintético.
    """
    correo = f"{ETIQUETA}-prof@example.test"
    with override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend"):
        operacion(profesional, "Profesional", "solicitar_recuperacion", 200, {"correo": correo})
        mensaje = mail.outbox[-1]
        token = re.search(r"recuperacion es:\s+([A-Za-z0-9_-]+)", mensaje.body)[1]
    nueva = f"Nv!{token_hex(16)}"
    datos = {"token": token, "nueva_contrasena": nueva, "confirmar_contrasena": nueva}
    operacion(profesional, "Profesional", "restablecer_contrasena", 200, datos)
    operacion(profesional, "Profesional", "restablecer_contrasena", 400, datos)
    operacion(profesional, "Profesional", "iniciar_sesion", 400, {"correo": correo, "contrasena": CLAVE})
    operacion(profesional, "Profesional", "iniciar_sesion", 200, {"correo": correo, "contrasena": nueva})


def reagendar_con_alternativa(admin, profesional, organizacion, caso, fecha):
    """Ensaya la presentación y selección de alternativas antes del cambio definitivo de reserva.

    Args:
        admin (Client): Sesión administrativa de prueba.
        profesional (Client): Sesión del profesional sintético.
        organizacion (Client): Cliente de la organización que usa la referencia privada.
        caso (tuple): Identificadores de prestación y pago, referencia firmada y solicitud.
        fecha (date): Día utilizado para las nuevas disponibilidades.

    Returns:
        int: Identificador del bloque seleccionado.
    """
    prestacion, _, referencia, solicitud = caso
    args = (referencia,)
    politica = operacion(organizacion, "Organización", "reagenda_organizacion", 200,
                         args=args, metodo="get")["politica"]["version"]
    datos = {
        "motivo": "El representante necesita otro horario para la primera reunión.",
        "acepta_politica": True, "politica_version": politica,
    }
    with override_settings(SKILLY_DEMO_MODE=False):
        operacion(organizacion, "Modo normal", "reagenda_organizacion", 409, datos, args=args)
    obj = operacion(organizacion, "Organización", "reagenda_organizacion", 201, datos, args=args)["solicitud"]
    assert obj["plazo_vencido"] is False
    pk = obj["id"]
    original = ReservaDisponibilidad.objects.get(id_solicitud_id=solicitud, estado="ACTIVA")
    operacion(admin, "Administración", "reagenda_administracion", 200, {"accion": "SOLICITAR_BLOQUE", "id": pk})
    operacion(admin, "Administración", "reagenda_administracion", 409, {"accion": "CONFIRMAR", "id": pk})
    oferta = {
        "accion": "OFRECER_ALTERNATIVAS", "id": pk,
        "alternativas_nuevas": [{"fecha": str(fecha), "hora_inicio": "12:00", "hora_fin": "12:30"}],
    }
    resultado = operacion(profesional, "Profesional", "reagenda_profesional", 200, oferta)["solicitud"]
    nuevo = resultado["alternativas"][0]["id_disponibilidad"]
    assert ReservaDisponibilidad.objects.get(id_solicitud_id=solicitud, estado="ACTIVA").pk == original.pk
    operacion(organizacion, "Organización", "reagenda_organizacion", 200,
              {"accion": "SELECCIONAR", "id": pk, "id_disponibilidad": nuevo}, args=args)
    operacion(admin, "Administración", "reagenda_administracion", 200, {"accion": "CONFIRMAR", "id": pk})
    original.refresh_from_db()
    assert original.estado == "REAGENDADA"
    nueva = ReservaDisponibilidad.objects.get(id_solicitud_id=solicitud, estado="ACTIVA")
    assert nueva.id_disponibilidad_id == nuevo
    reunion = ReunionSolicitud.objects.get(id_solicitud_id=solicitud, estado="AGENDADA")
    assert reunion.fecha_hora.astimezone(ZONA).date() == fecha
    assert SolicitudReagendamiento.objects.get(pk=pk).estado == "CONFIRMADO"
    tarjeta("PostgreSQL", "reserva original, nueva reserva y reunión", "REAGENDADA / ACTIVA / AGENDADA", "REAGENDADA / ACTIVA / AGENDADA")
    return nuevo


def recuento_esquema():
    """Cuenta las filas de las tablas de negocio para comprobar la reversión del ensayo.

    Returns:
        dict: Cantidad de filas por nombre de tabla del esquema skilly.
    """
    with connection.cursor() as cursor:
        cursor.execute("SELECT tablename FROM pg_tables WHERE schemaname = 'skilly' ORDER BY tablename")
        tablas = [fila[0] for fila in cursor.fetchall()]
        resultado = {}
        for tabla in tablas:
            cursor.execute("SELECT count(*) FROM skilly." + connection.ops.quote_name(tabla))
            resultado[tabla] = cursor.fetchone()[0]
    return resultado


def recorrido(admin, profesional, organizacion):
    """Coordina los recorridos sintéticos de la demostración y comprueba sus eventos de auditoría.

    Args:
        admin (Client): Sesión administrativa de prueba.
        profesional (Client): Sesión del profesional sintético.
        organizacion (Client): Cliente de la organización que usa la referencia privada.
    """
    from backoffice.models import EventoTrazabilidad
    from django.contrib.sessions.models import Session
    from django.core.signing import TimestampSigner

    inicio = timezone.now()
    clave_sesion = profesional.cookies[settings.SESSION_COOKIE_NAME].value
    vencimiento = Session.objects.get(session_key=clave_sesion).expire_date
    firma = TimestampSigner(salt="verificacion-es4")
    testigo = firma.sign("es4")
    assert operacion(organizacion, "Organización", "estado_demostracion", 200, metodo="get") == {"activo": True}
    perfil = entrevista(admin, profesional)
    servicio = publicar_servicio(admin, profesional, perfil)
    pasado = timezone.localdate() - timedelta(days=2)
    with override_settings(SKILLY_DEMO_MODE=False):
        disponibilidad(profesional, pasado, "10:00", "10:30", esperado=400)
    disponibilidad(profesional, pasado, "10:30", "10:00", esperado=400)
    bloque = disponibilidad(profesional, pasado, "10:00", "10:30")["disponibilidad"]["id_disponibilidad"]
    disponibilidad(profesional, pasado, "10:15", "10:45", esperado=409)
    detalle = operacion(organizacion, "Organización", "detalle_servicio_marketplace", 200,
                        args=(servicio.pk,), metodo="get")
    ficha = detalle.get("servicio", detalle)
    assert any(x["id_disponibilidad"] == bloque for x in ficha["disponibilidad"])
    with override_settings(SKILLY_DEMO_MODE=False):
        detalle = operacion(organizacion, "Modo normal", "detalle_servicio_marketplace", 200,
                            args=(servicio.pk,), metodo="get")
        assert not detalle.get("servicio", detalle)["disponibilidad"]
    caso = contratar(admin, profesional, organizacion, perfil, servicio, bloque, "defensa")
    nuevo = reagendar_con_alternativa(admin, profesional, organizacion, caso, pasado)
    ejecutar_prestacion(admin, profesional, organizacion, caso, nuevo)
    correo_admin = f"{ETIQUETA}-admin@example.test"
    eventos = EventoTrazabilidad.objects.filter(id_usuario__correo=correo_admin)
    assert eventos.exists()
    assert not eventos.exclude(fecha_evento__range=(inicio, timezone.now())).exists()
    assert Session.objects.get(session_key=clave_sesion).expire_date == vencimiento
    assert firma.unsign(testigo, max_age=900) == "es4"
    tarjeta("Seguridad y auditoría", "hora real, firma y vencimiento de sesión", "vigentes y reales", "vigentes y reales")
    recuperar_acceso(profesional)


def main():
    """Acota el ensayo local a DEBUG y modo ES4 y compara los recuentos al revertir la transacción.

    Raises:
        SystemExit: La base, el esquema o el modo configurado no permiten este ensayo.
    """
    if not settings.DEBUG or not settings.SKILLY_DEMO_MODE:
        raise SystemExit("Ejecuta con SKILLY_DEMO_MODE=true y entorno local DEBUG.")
    logging.getLogger("django.request").disabled = True
    with connection.cursor() as cursor:
        cursor.execute("SELECT current_database(), current_schema()")
        if cursor.fetchone() != ("skilly", "skilly"):
            raise SystemExit("La prueba requiere la base y el esquema skilly.")
    anterior = recuento_esquema()
    with TemporaryDirectory(prefix="skilly-es4-") as temporal:
        ruta = Path(temporal)
        with override_settings(MEDIA_ROOT=ruta / "archivos"), (
            patch.object(entregables_multiservicio_e3, "RAIZ_PRIVADA", ruta / "entregas")
        ):
            try:
                with transaction.atomic():
                    recorrido(*crear_actores())
                    transaction.set_rollback(True)
            finally:
                assert not Usuario.objects.filter(correo__startswith=ETIQUETA).exists()
                assert recuento_esquema() == anterior
                tarjeta("PostgreSQL", "reversión de la prueba", f"{len(anterior)} tablas sin diferencias",
                        f"{len(anterior)} tablas sin diferencias y cero usuarios sintéticos")


if __name__ == "__main__":
    main()
