"""Integración de SKILLY con reloj normal. Usar solo en una base local desechable.

Ejecutar con python -m tools.verificar_flujos_reales_es4 ESCENARIO.
El escenario carreras necesita dos conexiones y confirma datos sintéticos. Usarlo al final.
"""

import argparse
import json
from concurrent.futures import ThreadPoolExecutor
from contextlib import nullcontext
from datetime import datetime, time, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Barrier
from unittest.mock import patch

from tools import verificar_demo_es4 as v

# isort: split
# El módulo anterior inicializa Django antes de importar sus modelos.
from backoffice.models import EventoTrazabilidad, ParametroSistema
from coordinacion.models import (
    CoordinacionSolicitud,
    PrestacionServicio,
    ReunionSolicitud,
)
from coordinacion.realizacion import ACCION
from django.conf import settings
from django.db import connection, connections, transaction
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from pagos.models import HistorialEstadoPago, ReversaPago
from reagendamientos.views import acceso_solicitud, disponible
from seguimiento.liquidacion_cancelacion_e3 import LiquidacionCancelacionE3
from solicitudes.models import Disponibilidad, ReservaDisponibilidad

from tools import verificar_controversias_es4 as extra

op = v.operacion


def programada(*args, **kwargs):
    """Sustituye la hora solo al resolver la entrevista sintética de preparación.

    Args:
        *args (tuple): Cliente, actor, operación y resultado esperado.
        **kwargs (dict): Opciones de la petición de prueba.

    Returns:
        object: Resultado del cliente de integración.
    """
    if args[2] == "resolver-entrevista-validacion-admin" and args[3] == 200:
        fin = datetime.combine(v.DIA, time(10, 5), tzinfo=v.ZONA)
        with patch("profesionales.views_resultado_entrevista_admin.ahora_funcional", return_value=fin):
            return op(*args, **kwargs)
    return op(*args, **kwargs)


def preparar(nombre):
    """Inicializa datos mínimos en una base sin usuarios y habilita un servicio contratable.

    Args:
        nombre (str): Escenario que determina la comisión de prueba.

    Returns:
        tuple: Tres clientes, perfil profesional y servicio publicado.
    """
    assert not v.Usuario.objects.exists()
    for clave, valor in (
        ("comision_porcentaje", "8.50" if nombre == "controversia" else "8.00"),
        ("cancelacion_injustificada_porcentaje", "5"),
    ):
        ParametroSistema.objects.create(
            clave=clave, valor_actual=valor, tipo_dato="DECIMAL", fecha_actualizacion=timezone.now()
        )
    v.CategoriaServicio.objects.create(nombre="Análisis de procesos", estado="ACTIVA")
    a, p, o = v.crear_actores()
    cuenta = op(
        a,
        "Fixture",
        "cuentas_bancarias_skilly",
        201,
        {
            "titular": "Cuenta académica",
            "rut_titular": v.rut_sintetico(10),
            "banco": "Banco de prueba",
            "tipo_cuenta": "VISTA",
            "numero_cuenta": "9900990089",
            "correo": "ficticia@example.test",
        },
    )["cuenta"]["id_cuenta"]
    for accion in ("ACTIVAR", "PRINCIPAL"):
        op(
            a,
            "Fixture",
            "cuenta_bancaria_detalle",
            200,
            {"accion": accion},
            args=(cuenta,),
            metodo="patch",
        )
    with patch.object(v, "operacion", programada):
        perfil = v.entrevista(a, p)
    service = v.publicar_servicio(a, p, perfil)
    return a, p, o, perfil, service


def slot(h):
    """Abre un bloque de treinta minutos en la fecha común del ensayo.

    Args:
        h (int): Hora local de inicio.

    Returns:
        int: Identificador del bloque.
    """
    return v.disponibilidad(p, dia, f"{h:02}:00", f"{h:02}:30")["disponibilidad"]["id_disponibilidad"]


def nueva(b):
    """Crea una solicitud directa de la organización de ensayo.

    Args:
        b (int): Clave del bloque de disponibilidad del profesional.

    Returns:
        dict: Datos de la nueva solicitud y referencia privada.
    """
    return op(
        o,
        "Organización",
        "enviar_solicitud_servicio_publica",
        201,
        {
            "id_servicio": service.pk,
            "id_disponibilidad": b,
            "rut": v.rut_sintetico(b),
            "nombre_organizacion": "Organización de ensayo ES4",
            "nombre_contacto": "Contacto sintético",
            "correo_contacto": "solicitud@example.test",
            "objetivo": "Comprobar reserva y disponibilidad del servicio",
            "descripcion_necesidad": "Contratar una revisión de alcance mediante una solicitud directa.",
        },
    )["solicitud"]


def post(c, r, d):
    """Envía el cuerpo JSON con el token CSRF del cliente para medir también respuestas negativas.

    Args:
        c (Client): Sesión que ejecuta la prueba.
        r (str): Ruta resuelta en Django.
        d (dict): Cuerpo de la operación.

    Returns:
        int: Estado HTTP observado.
    """
    t = c.get(reverse("csrf_token")).json()["csrfToken"]
    return c.post(r, d, content_type="application/json", HTTP_X_CSRFTOKEN=t).status_code


def contrastar():
    """Contrasta límites de inicio, visibilidad de reservas, retiro y respuesta a un bloque
    vencido.
    """
    from marketplace.serializers import ServicioMarketplaceSerializer

    results = {}
    results["inicio_hoy_pasado"] = post(
        p,
        reverse("mi_disponibilidad_profesional"),
        {"fecha": str(timezone.localdate()), "hora_inicio": "00:00", "hora_fin": "00:30"},
    )
    b = slot(11)
    s = nueva(b)
    pid, _, _ref, _sid = v.contratar(a, p, o, perfil, service, slot(13), "control")
    results["reserva_pendiente_ofrecida"] = disponible(
        Disponibilidad.objects.get(pk=b), v.PrestacionServicio.objects.get(pk=pid), 0
    )
    results["retiro_pendiente"] = post(
        o, reverse("retirar_solicitud", args=(s["referencia_seguimiento"],)), {}
    )
    segunda = nueva(slot(14))
    inicio = datetime.combine(dia, time(14, 5), tzinfo=v.ZONA)
    libre = slot(15)
    with patch("coordinacion.decisiones.ahora_funcional", return_value=inicio):
        results["aceptar_bloque_vencido"] = post(
            p, reverse("decidir_oportunidad", args=(segunda["id_solicitud"],)), {"accion": "ACEPTAR"}
        )
    with patch("config.reloj_demo.ahora_funcional", return_value=inicio + timedelta(hours=1)):
        results["catalogo_iniciado"] = (
            ServicioMarketplaceSerializer.bloques_visibles().filter(pk=libre).exists()
        )
    print("RESULTADO", results)
    assert list(results.values()) == [400, False, 200, 409, False], results


def check(label, expected, actual):
    """Registra el valor persistido y detiene el recorrido ante la primera discrepancia.

    Args:
        label (str): Invariante comprobada.
        expected (object): Valor de referencia.
        actual (object): Lectura obtenida.

    Raises:
        AssertionError: La lectura no coincide con la referencia.
    """
    v.tarjeta("PostgreSQL", label, expected, actual)
    assert actual == expected, (label, expected, actual)


def contrato(h):
    """Contrata en el horario indicado y comprueba agenda, moneda y reparto del pago.

    Args:
        h (int): Hora de inicio del bloque sintético.

    Returns:
        tuple: Prestación, pago, referencia y solicitud del ensayo.
    """
    caso = v.contratar(a, p, o, perfil, service, slot(h), f"caso{h}")
    reunion = ReunionSolicitud.objects.get(id_solicitud_id=caso[3])
    check(
        "Reunión programada y hora local",
        ["AGENDADA", h],
        [reunion.estado, reunion.fecha_hora.astimezone(v.ZONA).hour],
    )
    pago = v.Pago.objects.get(pk=caso[1])
    check(
        "CLP, total, comisión, neto, verificación",
        ["CLP", 10000, 800, 9200, "VERIFICADO"],
        [
            pago.moneda,
            int(pago.monto_total),
            int(pago.monto_comision),
            int(pago.monto_neto_profesional),
            pago.estado_verificacion,
        ],
    )
    return caso


def reserva(sid):
    """Busca la única reserva activa que debe respaldar la cita de ensayo.

    Args:
        sid (int): Identificador de solicitud.

    Returns:
        ReservaDisponibilidad: Reserva activa de la solicitud.

    Raises:
        ReservaDisponibilidad.DoesNotExist: No queda ninguna reserva activa.
        ReservaDisponibilidad.MultipleObjectsReturned: Hay más de una reserva activa.
    """
    return ReservaDisponibilidad.objects.get(id_solicitud_id=sid, estado="ACTIVA")


AGENDA = "gestion_agenda_prestacion_administracion"


def declaracion(caso):
    """Captura la versión actual de la cita y añade una referencia de acta ficticia.

    Args:
        caso (tuple): Identificadores de prestación y pago, referencia firmada y solicitud.

    Returns:
        dict: Cuerpo de la declaración para probar vigencia y duplicados.
    """
    reunion = ReunionSolicitud.objects.get(id_solicitud_id=caso[3], estado="AGENDADA")
    return {
        "accion": ACCION,
        "id_reunion": reunion.pk,
        "id_reserva": reserva(caso[3]).pk,
        "fecha_hora": reunion.fecha_hora.isoformat(),
        "fuente": "ACTA",
        "folio": "ES4-SINTETICO-10",
        "confirmo": True,
    }


def termino(caso):
    """Aísla la lectura temporal del validador en el instante exacto de término del bloque.

    Args:
        caso (tuple): Identificadores de prestación y pago, referencia firmada y solicitud.

    Returns:
        context manager: Sustitución limitada al validador de realización.
    """
    bloque = reserva(caso[3]).id_disponibilidad
    fin = datetime.combine(bloque.fecha, bloque.hora_fin, tzinfo=v.ZONA)
    return patch("coordinacion.realizacion.ahora_funcional", return_value=fin)


def comprobar_acta(caso, datos):
    """Exige un evento y un movimiento con la misma fecha y el responsable autenticado.

    Args:
        caso (tuple): Identificadores de prestación y pago, referencia firmada y solicitud.
        datos (dict): Declaración enviada al servicio.

    Returns:
        int: Clave del único evento de acreditación.
    """
    reunion = ReunionSolicitud.objects.get(pk=datos["id_reunion"])
    evento = EventoTrazabilidad.objects.get(
        entidad_tipo="reunion_solicitud", entidad_id=reunion.pk, accion=ACCION
    )
    movimiento = CoordinacionSolicitud.objects.get(id_solicitud_id=caso[3], tipo=ACCION)
    autor = v.Usuario.objects.get(correo=f"{v.ETIQUETA}-admin@example.test")
    check(
        "Única acreditación, autor y hora del evento",
        ["REALIZADA", autor.pk, autor.pk, True, True],
        [
            reunion.estado,
            evento.id_usuario_id,
            movimiento.id_usuario_skilly_id,
            evento.fecha_evento == movimiento.fecha_registro,
            datos["folio"] in movimiento.detalle,
        ],
    )
    return evento.pk


def acreditar(caso):
    """Prueba fecha futura, perfiles sin permiso, CSRF, datos ajenos, confirmación válida y
    reintentos.

    Args:
        caso (tuple): Identificadores de prestación y pago, referencia firmada y solicitud.

    Returns:
        dict: Declaración usada para verificar el historial después del cierre.
    """
    datos = declaracion(caso)
    args = (caso[0],)
    ruta = reverse(AGENDA, args=args)
    assert "terminar el bloque" in op(a, "Reunión futura", AGENDA, 409, datos, args=args)["mensaje"]
    with termino(caso):
        op(o, "Sin sesión administrativa", AGENDA, 403, datos, args=args)
        op(p, "Profesional", AGENDA, 403, datos, args=args)
        otro = v.cliente()
        correo = "otro-admin@example.test"
        v.Usuario.objects.create(
            correo=correo,
            password_hash=v.make_password(v.CLAVE),
            rol="ADMIN_SKILLY",
            estado="ACTIVO",
            fecha_creacion=timezone.now(),
            fecha_actualizacion=timezone.now(),
        )
        v.iniciar(otro, correo, "Segundo administrador")
        op(otro, "Administrador ajeno", AGENDA, 403, datos, args=args)
        check("Sin CSRF", 403, a.post(ruta, datos, content_type="application/json").status_code)
        for cambio in ({"confirmo": False}, {"folio": ""}, {"id_usuario": 1}):
            op(a, "Declaración inválida", AGENDA, 400, {**datos, **cambio}, args=args)
        for clave in ("id_reunion", "id_reserva"):
            op(a, "Identificador ajeno", AGENDA, 409, {**datos, clave: 999999}, args=args)
        check(
            "El tiempo y los intentos fallidos no realizan la reunión",
            ["AGENDADA", 0],
            [
                ReunionSolicitud.objects.get(pk=datos["id_reunion"]).estado,
                CoordinacionSolicitud.objects.filter(id_solicitud_id=caso[3], tipo=ACCION).count(),
            ],
        )
        resultado = op(a, "Responsable al término del bloque", AGENDA, 200, datos, args=args)
        assert resultado["estado"] == "REALIZADA" and resultado["id_evento"] == comprobar_acta(
            caso, datos
        )
        op(a, "Confirmación duplicada", AGENDA, 409, datos, args=args)
        check("Reserva original tras confirmar", datos["id_reserva"], reserva(caso[3]).pk)
        op(
            a,
            "Postergación de reunión realizada",
            AGENDA,
            409,
            {"accion": "POSTERGAR", "motivo": "Intento posterior a la acreditación."},
            args=args,
        )
        op(
            a,
            "Agendar de nuevo tras realización",
            AGENDA,
            409,
            {"accion": "AGENDAR_PRIMERA_REUNION", "modalidad": "REMOTA"},
            args=args,
        )
        assert "ya se realizó" in acceso_solicitud(PrestacionServicio.objects.get(pk=caso[0]))
    return datos


def reagendas():
    """Ensaya las dos rutas de reagendamiento y distingue la versión vigente de la reemplazada."""
    for h, inicia in [(8, False), (10, True)]:
        caso = contrato(h)
        anterior = declaracion(caso)
        nuevo = slot(h + 1)
        v.reagendar(a, p, o, caso, nuevo, inicia)
        obj = v.SolicitudReagendamiento.objects.get(prestacion_id=caso[0])
        op(a, "Administración", "reagenda_administracion", 409, {"accion": "CONFIRMAR", "id": obj.pk})
        reunion = ReunionSolicitud.objects.get(id_solicitud_id=caso[3], estado="AGENDADA")
        check(
            "Reagendamiento " + obj.iniciador,
            [nuevo, h + 1, "RETENIDO"],
            [
                reserva(caso[3]).id_disponibilidad_id,
                reunion.fecha_hora.astimezone(v.ZONA).hour,
                v.Pago.objects.get(pk=caso[1]).estado_pago,
            ],
        )
        assert obj.eventos.count() >= 4
        with termino(caso):
            op(a, "Versión anterior del reagendamiento", AGENDA, 409, anterior, args=(caso[0],))
            vigente = declaracion(caso)
            op(a, "Nueva cita vigente", AGENDA, 200, vigente, args=(caso[0],))
            comprobar_acta(caso, vigente)
    caso = contrato(12)
    original = reserva(caso[3])
    pol = op(o, "Organización", "reagenda_organizacion", 200, args=(caso[2],), metodo="get")[
        "politica"
    ]["version"]
    nuevo = slot(13)
    data = {
        "accion": "SOLICITAR_PROFESIONAL",
        "id_prestacion": caso[0],
        "motivo": "Imposibilidad de asistir al horario original de la reunión.",
        "acepta_politica": "true",
        "politica_version": pol,
        "alternativas_existentes": json.dumps([nuevo]),
    }
    op(p, "Profesional", "reagenda_profesional", 400, data, archivo=True)
    data["evidencia"] = v.SimpleUploadedFile("justificante.png", v.PNG, content_type="image/png")
    obj = op(p, "Profesional", "reagenda_profesional", 201, data, archivo=True)["solicitud"]
    pk = obj["id"]
    with termino(caso):
        r = op(a, "Reagendamiento en curso", AGENDA, 409, declaracion(caso), args=(caso[0],))
        assert "reagendamiento abierto" in r["mensaje"]
    op(
        o,
        "Organización",
        "reagenda_organizacion",
        409,
        {
            "motivo": "Se intenta un segundo expediente sin cerrar el anterior.",
            "acepta_politica": True,
            "politica_version": pol,
        },
        args=(caso[2],),
    )
    op(
        a,
        "Administración",
        "reagenda_administracion",
        200,
        {"accion": "VALIDAR_ALTERNATIVAS", "id": pk},
    )
    op(
        o,
        "Organización",
        "reagenda_organizacion",
        200,
        {"accion": "ESPERAR_SELECCION", "id": pk},
        args=(caso[2],),
    )
    op(a, "Administración", "reagenda_administracion", 409, {"accion": "CONFIRMAR", "id": pk})
    op(
        a,
        "Administración",
        "reagenda_administracion",
        200,
        {
            "accion": "CERRAR_SIN_ACUERDO",
            "id": pk,
            "motivo": "La organización no acepta el nuevo horario propuesto.",
        },
    )
    check(
        "No aceptación de alternativa",
        [original.pk, "SIN_ACUERDO"],
        [reserva(caso[3]).pk, v.SolicitudReagendamiento.objects.get(pk=pk).estado],
    )
    with patch(
        "reagendamientos.views.ahora_funcional",
        return_value=datetime.combine(dia, time(13), tzinfo=v.ZONA),
    ):
        op(
            o,
            "Organización",
            "reagenda_organizacion",
            409,
            {
                "motivo": "El horario fue superado por el momento de la solicitud.",
                "acepta_politica": True,
                "politica_version": pol,
            },
            args=(caso[2],),
        )
    assert reserva(caso[3]).pk == original.pk
    caso = contrato(14)
    original = reserva(caso[3])
    datos = {
        "motivo": "Organización solicita un horario distinto para su reunión.",
        "acepta_politica": True,
        "politica_version": pol,
    }
    pk = op(o, "Organización", "reagenda_organizacion", 201, datos, args=(caso[2],))["solicitud"]["id"]
    candidato = slot(15)
    nueva(candidato)
    for invalido in (9999999, candidato, original.id_disponibilidad_id):
        op(
            a,
            "Administración",
            "reagenda_administracion",
            409,
            {"accion": "PROPONER", "id": pk, "id_disponibilidad": invalido},
        )
    op(
        a,
        "Administración",
        "reagenda_administracion",
        200,
        {"accion": "PROPONER", "id": pk, "id_disponibilidad": slot(16)},
    )
    op(
        p,
        "Profesional",
        "reagenda_profesional",
        200,
        {
            "accion": "RECHAZAR_CON_ALTERNATIVAS",
            "id": pk,
            "motivo": "Sin capacidad para aprobar la primera propuesta de horario.",
            "alternativas_existentes": [slot(17)],
        },
    )
    check("Rechazo profesional preserva reserva", original.pk, reserva(caso[3]).pk)
    op(a, "Administración", "reagenda_administracion", 409, {"accion": "CONFIRMAR", "id": pk})
    v.disponibilidad(p, dia, "17:15", "17:45", 409)
    v.disponibilidad(p, timezone.localdate() - timedelta(days=1), "09:00", "09:30", 400)


def fin():
    """Compara cierres con y sin declaración y comprueba la comisión histórica y la liberación
    única.
    """
    # Control negativo independiente, con el mismo recorrido de entrega y cierre.
    with transaction.atomic():
        control = contrato(8)
        sin_acta = declaracion(control)
        with termino(control):
            v.ejecutar_prestacion(a, p, o, control, reserva(control[3]).id_disponibilidad_id)
            op(a, "Cita sin acta tras finalizar", AGENDA, 409, sin_acta, args=(control[0],))
        check(
            "El cierre sin declaración preserva la agenda y no genera una acreditación",
            ["FINALIZADA", "AGENDADA", 0, 0],
            [
                PrestacionServicio.objects.get(pk=control[0]).estado,
                ReunionSolicitud.objects.get(pk=sin_acta["id_reunion"]).estado,
                CoordinacionSolicitud.objects.filter(id_solicitud_id=control[3], tipo=ACCION).count(),
                EventoTrazabilidad.objects.filter(
                    entidad_tipo="reunion_solicitud", entidad_id=sin_acta["id_reunion"], accion=ACCION
                ).count(),
            ],
        )
        transaction.set_rollback(True)

    caso = contrato(9)
    datos = acreditar(caso)
    ParametroSistema.objects.filter(clave="comision_porcentaje").update(valor_actual="9.00")

    def detalle():
        """Consulta la vista del pago del contrato actual con la sesión administrativa.

        Returns:
            dict: Detalle económico observado en ese punto de la prueba.
        """
        return op(
            a, "Administración", "detalle_pago_administracion", 200, args=(caso[1],), metodo="get"
        )

    check("Liberación visible sin entrega", False, detalle()["ultima_entrega_aceptada"])
    op(
        a,
        "Administración",
        "liberar_pago_administracion",
        409,
        {"accion": "LIBERAR_PAGO", "observacion": "Sin entrega."},
        args=(caso[1],),
    )
    op(
        p,
        "Profesional",
        "liberar_pago_administracion",
        403,
        {"accion": "LIBERAR_PAGO"},
        args=(caso[1],),
    )
    op(
        o,
        "Organización",
        "detalle_pago_administracion",
        403,
        {"accion": "VERIFICAR_TRANSFERENCIA"},
        args=(caso[1],),
    )
    op(o, "Organización", "reagenda_administracion", 403, metodo="get")

    def observar(*args, **kwargs):
        """Comprueba la aceptación de la entrega inmediatamente antes de solicitar la liberación.

        Args:
            *args (tuple): Argumentos posicionales de la operación.
            **kwargs (dict): Opciones de envío y resolución de ruta.

        Returns:
            object: Respuesta original de la prueba.
        """
        if args[2] == "liberar_pago_administracion" and args[3] == 200:
            check(
                "Última entrega aceptada antes de liberar", True, detalle()["ultima_entrega_aceptada"]
            )
        return op(*args, **kwargs)

    with patch.object(v, "operacion", observar):
        v.ejecutar_prestacion(a, p, o, caso, reserva(caso[3]).id_disponibilidad_id)
    pol = op(o, "Organización", "reagenda_organizacion", 200, args=(caso[2],), metodo="get")[
        "politica"
    ]["version"]
    op(
        o,
        "Organización",
        "reagenda_organizacion",
        409,
        {
            "motivo": "Petición tardía para una prestación ya finalizada.",
            "acepta_politica": True,
            "politica_version": pol,
        },
        args=(caso[2],),
    )
    pago = v.Pago.objects.get(pk=caso[1])
    check(
        "Comisión histórica al variar el parámetro",
        [8, 800, 9200],
        [
            int(pago.porcentaje_comision_aplicado),
            int(pago.monto_comision),
            int(pago.monto_neto_profesional),
        ],
    )
    historial = HistorialEstadoPago.objects.filter(id_pago_id=pago.pk)
    n = historial.count()
    op(
        a,
        "Administración",
        "liberar_pago_administracion",
        200,
        {"accion": "LIBERAR_PAGO", "observacion": "Intento repetido de liberación académica."},
        args=(pago.pk,),
    )
    check("Reintento sin liberar dos veces", n, historial.count())
    comprobar_acta(caso, datos)
    op(a, "Reintento tras el cierre", AGENDA, 409, datos, args=(caso[0],))


def cancelar():
    """Contrasta cancelaciones de ambas partes y la conservación de una cita ya acreditada."""
    for h, inicia in [(8, False), (11, True)]:
        caso = contrato(h)
        datos = declaracion(caso)

        def observar_cancelacion(*args, caso=caso, datos=datos, **kwargs):
            """Intenta acreditar en los estados intermedios de una cancelación para verificar el
            bloqueo.

            Args:
                *args (tuple): Argumentos que identifican la operación.
                caso (tuple): Identificadores de prestación y pago, referencia firmada y
                    solicitud.
                datos (dict): Declaración preparada antes de cancelar.
                **kwargs (dict): Opciones del cliente de integración.

            Returns:
                object: Resultado de la operación original.
            """
            resultado = op(*args, **kwargs)
            if args[2] in ("cancelacion_profesional_e3", "cancelacion_empresa_e3") and args[3] == 201:
                with termino(caso):
                    r = op(a, "Cancelación pendiente", AGENDA, 409, datos, args=(caso[0],))
                    assert "cancelación" in r["mensaje"]
            if (
                args[2] == "expediente_cancelacion_e3"
                and args[3] == 200
                and kwargs.get("metodo") == "patch"
            ):
                with termino(caso):
                    op(a, "Cancelación autorizada", AGENDA, 409, datos, args=(caso[0],))
            return resultado

        with patch.object(v, "operacion", observar_cancelacion):
            v.cancelar(a, p, o, caso, inicia)
        op(a, "Reunión cancelada", AGENDA, 409, datos, args=(caso[0],))
        check(
            "Cita cancelada sin acreditación",
            "CANCELADA",
            ReunionSolicitud.objects.get(pk=datos["id_reunion"]).estado,
        )
        liq = LiquidacionCancelacionE3.objects.get(id_pago_id=caso[1])
        check(
            "Devolución simulada y estado de la agenda",
            [9000, "SIMULADA", 0, 0],
            [
                int(liq.monto_devolucion),
                ReversaPago.objects.get(id_pago_id=caso[1]).estado_reversa,
                ReunionSolicitud.objects.filter(id_solicitud_id=caso[3], estado="AGENDADA").count(),
                ReservaDisponibilidad.objects.filter(id_solicitud_id=caso[3], estado="ACTIVA").count(),
            ],
        )
        historial = HistorialEstadoPago.objects.filter(id_pago_id=caso[1])
        n = historial.count()
        op(
            a,
            "Administración",
            "cierre_simulado_cancelacion_e3",
            200,
            {"confirmar_simulacion": True, "confirmar_sin_dinero_real": True},
            args=(liq.id_expediente_id,),
        )

        check(
            "Reintento sin nuevo asiento ni reversa",
            [n, 1, 1],
            [
                historial.count(),
                ReversaPago.objects.filter(id_pago_id=caso[1]).count(),
                LiquidacionCancelacionE3.objects.filter(id_pago_id=caso[1]).count(),
            ],
        )

    caso = contrato(14)
    datos = declaracion(caso)
    with termino(caso):
        op(a, "Acreditación previa a cancelar el servicio", AGENDA, 200, datos, args=(caso[0],))
    v.cancelar(a, p, o, caso, False)
    check(
        "Cancelación posterior conserva la reunión realizada",
        "CANCELADA",
        PrestacionServicio.objects.get(pk=caso[0]).estado,
    )
    comprobar_acta(caso, datos)


def carreras():
    """Enfrenta escrituras simultáneas sobre bloques, reagendamiento y confirmación de la reunión."""
    extra.carreras(a, p, o, perfil, service)

    def competir(url, datos, esperados, sesion=None):
        """Libera dos peticiones en paralelo y compara el par de estados HTTP sin depender del
        orden.

        Args:
            url (str): Ruta bajo prueba.
            datos (dict): Cuerpo común de las peticiones.
            esperados (list): Códigos ordenados esperados.
            sesion (Client o None): Sesión explícita cuando la acción es administrativa.
        """
        barrera = Barrier(2)

        def ejecutar(i):
            """Ejecuta una escritura tras la barrera y cierra las conexiones de su trabajador.

            Args:
                i (int): Índice del participante en la ejecución paralela.

            Returns:
                int: Código HTTP observado.
            """
            client = v.cliente()
            client.cookies.update((sesion or (p if datos.get("hora_fin") else o)).cookies)
            try:
                token = client.get(reverse("csrf_token")).json()["csrfToken"]
                barrera.wait(8)
                return client.post(
                    url, datos, content_type="application/json", HTTP_X_CSRFTOKEN=token
                ).status_code
            finally:
                connections.close_all()

        with ThreadPoolExecutor(2) as th:
            check("Concurrencia " + str(list(datos)), esperados, sorted(th.map(ejecutar, [0, 1])))

    competir(
        reverse("mi_disponibilidad_profesional"),
        {"fecha": str(dia), "hora_inicio": "18:00", "hora_fin": "18:30"},
        [201, 409],
    )
    caso = contrato(12)
    pol = op(o, "Organización", "reagenda_organizacion", 200, args=(caso[2],), metodo="get")[
        "politica"
    ]["version"]
    competir(
        reverse("reagenda_organizacion", args=(caso[2],)),
        {
            "motivo": "Dos solicitudes concurrentes de cambio de primera reunión.",
            "acepta_politica": True,
            "politica_version": pol,
        },
        [201, 409],
    )
    assert v.SolicitudReagendamiento.objects.filter(prestacion_id=caso[0]).count() == 1
    otra = contrato(15)
    datos = declaracion(otra)
    with termino(otra):
        competir(reverse(AGENDA, args=(otra[0],)), datos, [200, 409], sesion=a)
    comprobar_acta(otra, datos)


if __name__ == "__main__":
    v.DIA = timezone.localdate() + timedelta(days=1)
    dia = v.DIA + timedelta(days=2)
    escenarios = {
        "reagendas": reagendas,
        "fin": fin,
        "cancelar": cancelar,
        "temporal": contrastar,
        "carreras": carreras,
    }
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("escenario", choices=[*escenarios, "controversia"])
    nombre = parser.parse_args().escenario
    db = connection.settings_dict
    if not __debug__ or settings.SKILLY_DEMO_MODE or not settings.DEBUG:
        raise SystemExit("Esta prueba requiere aserciones, DEBUG local y reloj normal.")
    if (
        db["NAME"] != "skilly_flujos_aislados"
        or db["HOST"] not in ("127.0.0.1", "127.0.0.2", "localhost")
        or str(db["PORT"]) in ("", "5432")
    ):
        raise SystemExit("Se requiere un clúster local de QA en un puerto distinto del operativo.")
    with connection.cursor() as cursor:
        cursor.execute("SELECT current_database(), current_schema(), inet_server_port()")
        if (
            cursor.fetchone() != ("skilly_flujos_aislados", "skilly", int(db["PORT"]))
            or v.Usuario.objects.exists()
        ):
            raise SystemExit("Inicializa una base sintética vacía de usuarios.")
    with TemporaryDirectory(prefix="skilly-flujos-") as directorio:
        raiz = Path(directorio)
        with (
            override_settings(
                MEDIA_ROOT=raiz / "media", EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend"
            ),
            patch.object(v.entregables_multiservicio_e3, "RAIZ_PRIVADA", raiz / "entregas"),
            nullcontext() if nombre == "carreras" else transaction.atomic(),
        ):
            a, p, o, perfil, service = preparar(nombre)
            print("ESCENARIO", nombre, "ES4", settings.SKILLY_DEMO_MODE)
            if nombre == "controversia":
                extra.escenarios(a, p, o, perfil, service)
            else:
                escenarios[nombre]()
            if nombre != "carreras":
                transaction.set_rollback(True)
        if nombre != "carreras":
            assert not v.Usuario.objects.exists()
    print("VERIFICADO", nombre)
