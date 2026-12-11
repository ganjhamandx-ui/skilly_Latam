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
from backoffice.models import ParametroSistema
from coordinacion.models import ReunionSolicitud
from django.conf import settings
from django.db import connection, connections, transaction
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from pagos.models import HistorialEstadoPago, ReversaPago
from reagendamientos.views import disponible
from seguimiento.liquidacion_cancelacion_e3 import LiquidacionCancelacionE3
from solicitudes.models import Disponibilidad, ReservaDisponibilidad

from tools import verificar_controversias_es4 as extra

op = v.operacion


def programada(*args, **kwargs):
    if args[2] == "resolver-entrevista-validacion-admin" and args[3] == 200:
        fin = datetime.combine(v.DIA, time(10, 5), tzinfo=v.ZONA)
        with patch("profesionales.views_resultado_entrevista_admin.ahora_funcional", return_value=fin):
            return op(*args, **kwargs)
    return op(*args, **kwargs)


def preparar(nombre):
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
    return v.disponibilidad(p, dia, f"{h:02}:00", f"{h:02}:30")["disponibilidad"]["id_disponibilidad"]


def nueva(b):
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
    t = c.get(reverse("csrf_token")).json()["csrfToken"]
    return c.post(r, d, content_type="application/json", HTTP_X_CSRFTOKEN=t).status_code


def contrastar():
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
    v.tarjeta("PostgreSQL", label, expected, actual)
    assert actual == expected, (label, expected, actual)


def contrato(h):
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
    return ReservaDisponibilidad.objects.get(id_solicitud_id=sid, estado="ACTIVA")


def reagendas():
    for h, inicia in [(8, False), (10, True)]:
        caso = contrato(h)
        original = reserva(caso[3])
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
    caso = contrato(9)
    ParametroSistema.objects.filter(clave="comision_porcentaje").update(valor_actual="9.00")

    def detalle():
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
    check(
        "Estado de agenda sin acreditación de asistencia",
        ["AGENDADA"],
        list(ReunionSolicitud.objects.filter(id_solicitud_id=caso[3]).values_list("estado", flat=True)),
    )


def cancelar():
    for h, inicia in [(8, False), (11, True)]:
        caso = contrato(h)
        v.cancelar(a, p, o, caso, inicia)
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


def carreras():
    extra.carreras(a, p, o, perfil, service)

    def competir(url, datos, esperados):
        barrera = Barrier(2)

        def ejecutar(i):
            client = v.cliente()
            client.cookies.update(p.cookies if datos.get("hora_fin") else o.cookies)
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
