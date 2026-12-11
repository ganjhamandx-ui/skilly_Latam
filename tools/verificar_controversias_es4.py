"""Pruebas de integración con tres actores en una base PostgreSQL sintética."""

from datetime import timedelta
from decimal import Decimal

from django.urls import reverse

from tools import verificar_demo_es4 as v

# isort: split
# El módulo anterior inicializa Django antes de importar sus modelos.
from backoffice.models import ParametroSistema
from coordinacion.models import SolicitudProfesional
from django.conf import settings
from seguimiento.expedientes_cancelacion_e3 import ExpedienteCancelacion
from seguimiento.liquidacion_cancelacion_e3 import LiquidacionCancelacionE3


def escenarios(admin, prof, org, perfil, servicio):
    """Contrasta titularidad, registro de evidencia y efectos de resolver una controversia sobre el
    pago.

    Args:
        admin (Client): Sesión administrativa de prueba.
        prof (Client): Sesión del profesional sintético.
        org (Client): Cliente de la organización que usa la referencia privada.
        perfil (Profesional): Perfil validado.
        servicio (Servicio): Oferta publicada en el banco aislado.
    """
    assert settings.DATABASES["default"]["NAME"] == "skilly_flujos_aislados"
    op = v.operacion
    dia = v.timezone.localdate() + timedelta(days=3)

    def bloque(hora):
        """Reserva una franja de media hora en los datos de ensayo del profesional.

        Args:
            hora (int): Hora local de inicio.

        Returns:
            int: Identificador de la disponibilidad creada.
        """
        return v.disponibilidad(prof, dia, f"{hora}:00", f"{hora}:30")["disponibilidad"][
            "id_disponibilidad"
        ]

    horario = bloque(10)
    datos = {
        "id_servicio": servicio.pk,
        "id_disponibilidad": horario,
        "rut": v.rut_sintetico(horario),
        "nombre_organizacion": "Organización sintética",
        "nombre_contacto": "Contacto sintético",
        "correo_contacto": "solicitud@example.test",
        "objetivo": "Estudio de una solicitud directa",
        "descripcion_necesidad": "Evaluación local de la oferta publicada por su titular.",
    }

    def solicitar():
        """Envía la solicitud pública preparada para el servicio y conserva su referencia.

        Returns:
            dict: Solicitud devuelta por la API.
        """
        return op(org, "Organización", "enviar_solicitud_servicio_publica", 201, datos)["solicitud"]

    s = solicitar()
    sid = s["id_solicitud"]
    ref = s["referencia_seguimiento"]
    op(org, "Organización", "enviar_solicitud_servicio_publica", 409, datos)
    op(org, "Organización", "estado_pago_empresa", 404, args=(ref,), metodo="get")
    op(
        org,
        "Organización",
        "iniciar_pago_transferencia_empresa",
        404,
        {
            "metodo_pago": "TRANSFERENCIA",
            "referencia_transaccion": "sintetica",
            "comprobante_transferencia": v.SimpleUploadedFile(
                "prueba.png", v.PNG, content_type="image/png"
            ),
        },
        args=(ref,),
        archivo=True,
    )
    otro = v.cliente()
    otro_correo = f"ajeno-{v.ETIQUETA}@example.test"
    op(
        otro,
        "Fixture",
        "registro_profesional",
        201,
        {
            "correo": otro_correo,
            "contrasena": v.CLAVE,
            "confirmar_contrasena": v.CLAVE,
            "nombres": "Perfil",
            "apellidos": "Alternativo",
        },
    )
    v.iniciar(otro, otro_correo, "Otro profesional")
    assert not op(otro, "Otro profesional", "mis_oportunidades_profesional", 200, metodo="get")[
        "oportunidades"
    ]
    for accion in ("ACEPTAR", "RECHAZAR"):
        op(
            otro,
            "Otro profesional",
            "decidir_oportunidad",
            404,
            {"accion": accion, "motivo": "Disponibilidad", "observacion": "Observación privada."},
            args=(sid,),
        )
    assert (
        prof.post(
            reverse("decidir_oportunidad", args=(sid,)),
            {"accion": "ACEPTAR"},
            content_type="application/json",
        ).status_code
        == 403
    )
    op(prof, "Profesional", "decidir_oportunidad", 400, {"accion": "RECHAZAR"}, args=(sid,))
    decision = {
        "accion": "RECHAZAR",
        "motivo": "Alcance",
        "observacion": "Observación privada del titular",
    }
    op(prof, "Profesional", "decidir_oportunidad", 200, decision, args=(sid,))
    op(prof, "Profesional", "decidir_oportunidad", 409, {"accion": "ACEPTAR"}, args=(sid,))
    previo = op(
        org, "Organización", "seguimiento_solicitud_servicio_publica", 200, args=(ref,), metodo="get"
    )["solicitud"]
    assert previo["estado"] == "EN_REVISION" and "Observación privada" not in str(previo)
    assert v.ReservaDisponibilidad.objects.get(id_solicitud_id=sid).estado == "CANCELADA"
    op(
        admin,
        "Administración",
        "asignacion_solicitud_administracion",
        201,
        {"modo": "AUTOASIGNAR"},
        args=(sid,),
    )
    admin_data = op(
        admin, "Administración", "coordinacion_solicitud_administracion", 200, args=(sid,), metodo="get"
    )
    assert (
        admin_data["asociaciones"][0]["decision_directa"]["RECHAZAR_SOLICITUD"]["observacion"]
        == decision["observacion"]
    )
    op(
        admin,
        "Administración",
        "comunicar_rechazo",
        200,
        {"texto": "El servicio solicitado no está disponible."},
        args=(sid,),
    )
    op(admin, "Administración", "comunicar_rechazo", 409, {"texto": "Reenvío duplicado."}, args=(sid,))
    comunicado = op(
        org, "Organización", "seguimiento_solicitud_servicio_publica", 200, args=(ref,), metodo="get"
    )["solicitud"]
    assert (
        comunicado["estado"] == "RECHAZO_COMUNICADO"
        and comunicado["comunicacion"]["texto"].startswith("El servicio")
        and "Observación privada" not in str(comunicado)
    )
    op(
        org,
        "Organización",
        "seguimiento_solicitud_servicio_publica",
        404,
        args=("referencia-invalida",),
        metodo="get",
    )
    assert not v.Pago.objects.filter(id_prestacion__id_solicitud_id=sid).exists()
    assert org.get("/api/marketplace/servicios/", {"relacionado": servicio.pk}).json()["cantidad"] == 0
    alternativa = v.publicar_servicio(admin, prof, perfil, nombre="Alternativa sintética disponible")
    relacionadas = org.get("/api/marketplace/servicios/", {"relacionado": servicio.pk}).json()[
        "servicios"
    ]
    assert [x["id_servicio"] for x in relacionadas] == [alternativa.pk]
    s = solicitar()
    op(
        prof,
        "Profesional",
        "decidir_oportunidad",
        200,
        {"accion": "ACEPTAR"},
        args=(s["id_solicitud"],),
    )
    op(org, "Organización", "retirar_solicitud", 200, args=(s["referencia_seguimiento"],))
    op(org, "Organización", "retirar_solicitud", 409, args=(s["referencia_seguimiento"],))
    # El mismo bloque queda libre por segunda vez. Se formalizan dos expedientes independientes.
    for disputa, hora in ((False, 11), (True, 12)):
        pid, pago, referencia, _ = v.contratar(
            admin, prof, org, perfil, servicio, bloque(hora), f"rama-{hora}"
        )
        op(org, "Organización", "retirar_solicitud", 409, args=(referencia,))
        texto = "La organización solicita evaluar el alcance contractual y el trabajo reconocido."
        entrada = {"motivo": "Desistimiento voluntario", "descripcion": texto}
        if disputa:
            ids = []
            for i in (1, 2):
                entrega = op(
                    prof,
                    "Profesional",
                    f"/api/seguimiento/profesional/prestaciones/{pid}/entregas-con-archivos/",
                    201,
                    {
                        "descripcion": f"Informe de prueba versión {i}.",
                        "archivos": [
                            v.SimpleUploadedFile(f"version{i}.png", v.PNG, content_type="image/png")
                        ],
                    },
                    archivo=True,
                )["entrega"]
                ids.append(entrega["id_entrega"])
                op(
                    org,
                    "Organización",
                    "revision_entrega_empresa",
                    201,
                    {
                        "accion": "OBSERVAR",
                        "detalle": "Se requiere justificar el resultado de la obligación pactada.",
                    },
                    args=(referencia, ids[-1]),
                )
            entrada.update(
                tipo="INCUMPLIMIENTO",
                motivo="Incumplimiento de entregables o condiciones",
                obligaciones="Falta acreditar el criterio acordado del informe.",
                entregas=ids,
            )
            op(
                org,
                "Organización",
                "cancelacion_empresa_e3",
                400,
                {**entrada, "entregas": [99999999]},
                args=(referencia,),
                archivo=True,
            )
        exp = op(
            org,
            "Organización",
            "cancelacion_empresa_e3",
            201,
            entrada,
            args=(referencia,),
            archivo=True,
        )["expediente"]
        cid = exp["id_expediente"]
        op(
            org,
            "Organización",
            "cancelacion_empresa_e3",
            409,
            entrada,
            args=(referencia,),
            archivo=True,
        )
        op(
            admin,
            "Administración",
            "liberar_pago_administracion",
            409,
            {"accion": "LIBERAR_PAGO", "observacion": texto},
            args=(pago,),
        )
        decision = {
            "decision": "INCUMPLIMIENTO_CONTRAPARTE" if disputa else "INJUSTIFICADA",
            "fundamento": texto,
            "comunicacion_partes": texto,
            "monto_trabajo_acreditado": "4000",
        }
        if disputa:
            decision.update(
                conformidad="PARCIAL",
                valoracion_hitos=["ACREDITADO", "NO_ACREDITADO"],
                evidencia_considerada="Se revisaron las dos versiones, observaciones e hito de diagnóstico.",
            )
            op(
                admin,
                "Administración",
                "expediente_cancelacion_e3",
                409,
                decision,
                args=(cid,),
                metodo="patch",
            )
            op(
                otro,
                "Otro profesional",
                "descargos_controversia",
                404,
                {"expediente": cid, "posicion": texto},
                args=(pid,),
                archivo=True,
            )
            op(
                prof,
                "Profesional",
                "descargos_controversia",
                201,
                {
                    "expediente": cid,
                    "posicion": "El diagnóstico se entregó y la corrección está en la versión dos.",
                    "evidencia": v.SimpleUploadedFile("descargo.png", v.PNG, content_type="image/png"),
                },
                args=(pid,),
                archivo=True,
            )
            assert (
                org.get(
                    reverse("evidencia_cancelacion_e3", args=(cid,)), {"origen": "descargo"}
                ).status_code
                == 403
            )
            assert (
                admin.get(
                    reverse("evidencia_cancelacion_e3", args=(cid,)), {"origen": "descargo"}
                ).content
                == v.PNG
            )
            caso = op(
                admin, "Administración", "expediente_cancelacion_e3", 200, args=(cid,), metodo="get"
            )["expediente"]["controversia"]
            assert (
                len(caso["archivos"]) == 2
                and len(caso["observaciones"]) == 2
                and caso["entregas"] == ids
                and caso["descargo"]["posicion"]
            )
            for conformidad in ("CONFORME", "SUBJETIVA", "FUERA_DE_ALCANCE"):
                op(
                    admin,
                    "Administración",
                    "expediente_cancelacion_e3",
                    400,
                    {**decision, "conformidad": conformidad},
                    args=(cid,),
                    metodo="patch",
                )
        # El cargo se rige por el 5 % aceptado, aunque cambie el parámetro actual.
        ParametroSistema.objects.filter(clave="cancelacion_injustificada_porcentaje").update(
            valor_actual="9"
        )
        op(
            admin,
            "Administración",
            "expediente_cancelacion_e3",
            200,
            decision,
            args=(cid,),
            metodo="patch",
        )
        if disputa:
            op(
                admin,
                "Administración",
                "revisar_resolucion",
                200,
                {"posicion": "Se solicita una segunda lectura de los dos informes."},
                args=(cid,),
            )
            op(
                admin,
                "Administración",
                "expediente_cancelacion_e3",
                200,
                decision,
                args=(cid,),
                metodo="patch",
            )
            assert (
                op(prof, "Profesional", "descargos_controversia", 200, args=(pid,), metodo="get")[
                    "casos"
                ][0]["decision"]
                == decision["decision"]
            )
        assert (
            op(
                org,
                "Organización",
                "estado_cancelacion_empresa_e3",
                200,
                args=(referencia,),
                metodo="get",
            )["expediente"]["fundamento_comunicado"]
            == texto
        )
        op(
            admin,
            "Administración",
            "gestion_agenda_prestacion_administracion",
            200,
            {"accion": "CANCELAR", "motivo": texto},
            args=(pid,),
        )
        cargo = "0" if disputa else "200"
        devolucion = Decimal(6000) - Decimal(cargo)
        op(
            admin,
            "Administración",
            "gestion_reclamo_administracion",
            201,
            {
                "decision": decision["decision"],
                "efecto_economico": "REVERSA",
                "monto_afectado": str(devolucion),
                "observacion": texto,
            },
            args=(exp["id_reclamo"],),
        )
        liq = {
            "fundamento": texto,
            "derechos_verificados": True,
            "confirmacion_sin_dinero": True,
            "excepcion_legal": False,
            "cargo_autorizado": cargo,
        }
        op(
            admin,
            "Administración",
            "liquidacion_cancelacion_e3",
            409,
            {**liq, "cargo_autorizado": "301" if not disputa else "1"},
            args=(cid,),
        )
        op(admin, "Administración", "liquidacion_cancelacion_e3", 201, liq, args=(cid,))
        op(admin, "Administración", "liquidacion_cancelacion_e3", 409, liq, args=(cid,))
        liquidada = LiquidacionCancelacionE3.objects.get(id_expediente_id=cid)
        assert liquidada.monto_devolucion == devolucion and liquidada.cargo_autorizado == Decimal(cargo)
        assert ExpedienteCancelacion.objects.get(pk=cid).porcentaje_referencia == 5
        assert v.Pago.objects.get(pk=pago).estado_pago == "RETENIDO"
        final = op(
            admin,
            "Administración",
            "cierre_simulado_cancelacion_e3",
            201,
            {"confirmar_simulacion": True, "confirmar_sin_dinero_real": True},
            args=(cid,),
        )
        assert v.Pago.objects.get(pk=pago).estado_pago == "DISTRIBUIDO_SIMULADO"
        plan = final["cierre"]
        assert (
            Decimal(plan["profesional_neto"]) == 3660
            and Decimal(plan["skilly_comision_trabajo"]) == 340
        )
        assert (
            Decimal(plan["organizacion"])
            + Decimal(plan["profesional_neto"])
            + Decimal(plan["skilly_total"])
            == 10000
        )
        v.tarjeta(
            "PostgreSQL",
            "Reparto académico en CLP (organización, profesional, SKILLY)",
            [6000, 3660, 340] if disputa else [5800, 3660, 540],
            [
                int(Decimal(plan[parte]))
                for parte in ("organizacion", "profesional_neto", "skilly_total")
            ],
        )
        assert Decimal(plan["organizacion"]) == devolucion
        v.tarjeta(
            "PostgreSQL",
            "Política histórica y cargo autorizado",
            [5, int(Decimal(cargo))],
            [
                int(ExpedienteCancelacion.objects.get(pk=cid).porcentaje_referencia),
                int(liquidada.cargo_autorizado),
            ],
        )
        ParametroSistema.objects.filter(clave="cancelacion_injustificada_porcentaje").update(
            valor_actual="5"
        )


def carreras(admin, prof, org, perfil, servicio):
    """Hace competir clientes independientes por la misma disponibilidad y por la decisión de la
    solicitud.

    Args:
        admin (Client): Sesión administrativa de prueba.
        prof (Client): Sesión del profesional sintético.
        org (Client): Cliente de la organización que usa la referencia privada.
        perfil (Profesional): Perfil validado.
        servicio (Servicio): Oferta publicada en el banco aislado.
    """
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier

    from django.db import connections
    from solicitudes.models import SolicitudServicio

    assert settings.DATABASES["default"]["NAME"] == "skilly_flujos_aislados"
    bloque = v.disponibilidad(prof, v.timezone.localdate() + timedelta(days=2), "16:00", "16:30")[
        "disponibilidad"
    ]["id_disponibilidad"]
    datos = {
        "id_servicio": servicio.pk,
        "id_disponibilidad": bloque,
        "rut": v.rut_sintetico(bloque),
        "nombre_organizacion": "Dos solicitantes sintéticos",
        "nombre_contacto": "Contacto",
        "correo_contacto": "competencia@example.test",
        "objetivo": "Verificar exclusión de una misma franja",
        "descripcion_necesidad": "Solicitud para control de concurrencia en PostgreSQL aislado.",
    }

    def competir(cliente, ruta, entradas, esperados):
        """Sincroniza las escrituras con una barrera y contrasta sus respuestas y conexiones.

        Args:
            cliente (Client): Sesión cuyas cookies heredan los participantes.
            ruta (str): Endpoint local que recibe los intentos.
            entradas (Iterable): Cuerpos enviados por los trabajadores.
            esperados (list): Códigos HTTP esperados tras ordenar el resultado.
        """
        barrera = Barrier(2)

        def ejecutar(payload):
            """Ejecuta un intento concurrente con conexión y credencial CSRF propias.

            Args:
                payload (dict): Cuerpo que se envía tras liberar la barrera.

            Returns:
                tuple: Identificador del proceso PostgreSQL y estado HTTP.
            """
            c = v.cliente()
            c.cookies.update(cliente.cookies)
            try:
                token = c.get(reverse("csrf_token")).json()["csrfToken"]
                with connections["default"].cursor() as cursor:
                    cursor.execute("SELECT pg_backend_pid()")
                    pid = cursor.fetchone()[0]
                barrera.wait(timeout=15)
                return pid, c.post(
                    ruta, payload, content_type="application/json", HTTP_X_CSRFTOKEN=token
                ).status_code
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=2) as pool:
            resultados = list(pool.map(ejecutar, entradas))
        estados = sorted(x[1] for x in resultados)
        assert len({x[0] for x in resultados}) == 2 and estados == esperados, resultados
        v.tarjeta("Concurrencia", ruta, esperados, estados)

    competir(org, reverse("enviar_solicitud_servicio_publica"), [datos, datos], [201, 409])
    reserva = v.ReservaDisponibilidad.objects.get(id_disponibilidad_id=bloque)
    sid = reserva.id_solicitud_id
    competir(
        prof,
        reverse("decidir_oportunidad", args=(sid,)),
        [
            {"accion": "ACEPTAR"},
            {"accion": "RECHAZAR", "motivo": "Alcance", "observacion": "Rechazo sintético de prueba."},
        ],
        [200, 409],
    )
    decision = SolicitudProfesional.objects.get(id_solicitud_id=sid)
    estado = SolicitudServicio.objects.get(pk=sid).estado
    assert len(decision.decision_directa) == 1
    reserva.refresh_from_db()
    assert (estado, decision.estado, reserva.estado) in [
        ("ACEPTADA_PROFESIONAL", "ACEPTADO", "PENDIENTE_PAGO"),
        ("RECHAZO_POR_COMUNICAR", "RECHAZADO", "CANCELADA"),
    ]


def main():
    """Selecciona la prueba de controversias o concurrencia y prepara el entorno de ensayo."""
    import argparse
    import logging
    from contextlib import nullcontext
    from pathlib import Path
    from tempfile import TemporaryDirectory
    from unittest.mock import patch

    from django.db import connection, transaction
    from django.test import override_settings

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("escenario", choices=["regresion", "controversias", "concurrencia"])
    elegido = parser.parse_args().escenario
    with connection.cursor() as cursor:
        cursor.execute("select current_database(), current_schema()")
        if cursor.fetchone() != ("skilly_flujos_aislados", "skilly") or not settings.SKILLY_DEMO_MODE:
            raise SystemExit("Se requiere una base desechable skilly_flujos_aislados en modo ES4.")
    if v.Usuario.objects.exists():
        raise SystemExit("El banco debe iniciarse vacío de usuarios.")
    logging.getLogger("django.request").disabled = True
    # Las dos conexiones de concurrencia requieren fixtures confirmadas en la base desechable.
    contexto = transaction.atomic() if elegido != "concurrencia" else nullcontext()
    with (
        TemporaryDirectory() as ruta,
        override_settings(
            MEDIA_ROOT=Path(ruta) / "media",
            EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
        ),
        patch.object(v.entregables_multiservicio_e3, "RAIZ_PRIVADA", Path(ruta) / "archivos"),
        contexto,
    ):
        for clave, valor in (
            ("comision_porcentaje", "8.50"),
            ("cancelacion_injustificada_porcentaje", "5"),
        ):
            ParametroSistema.objects.create(
                clave=clave,
                valor_actual=valor,
                tipo_dato="DECIMAL",
                fecha_actualizacion=v.timezone.now(),
            )
        v.CategoriaServicio.objects.create(nombre="Categoría sintética", estado="ACTIVA")
        admin, prof, org = v.crear_actores()
        cuenta = v.operacion(
            admin,
            "Fixture",
            "cuentas_bancarias_skilly",
            201,
            {
                "titular": "Cuenta institucional ficticia",
                "rut_titular": v.rut_sintetico(10),
                "banco": "Banco de prueba",
                "tipo_cuenta": "VISTA",
                "numero_cuenta": "9900990089",
                "correo": "ficticia@example.test",
            },
        )["cuenta"]["id_cuenta"]
        for accion in ("ACTIVAR", "PRINCIPAL"):
            v.operacion(
                admin,
                "Fixture",
                "cuenta_bancaria_detalle",
                200,
                {"accion": accion},
                args=(cuenta,),
                metodo="patch",
            )
        if elegido == "regresion":
            v.recorrido(admin, prof, org)
        else:
            perfil = v.entrevista(admin, prof)
            servicio = v.publicar_servicio(admin, prof, perfil)
            verificar = carreras if elegido == "concurrencia" else escenarios
            verificar(admin, prof, org, perfil, servicio)
        if elegido != "concurrencia":
            transaction.set_rollback(True)


if __name__ == "__main__":
    main()
