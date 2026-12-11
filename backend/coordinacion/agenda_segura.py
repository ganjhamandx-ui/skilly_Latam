"""Aplica cambios de agenda con bloqueos, permisos y validación de reservas."""

from .control_responsable import requiere_responsable_prestacion
from datetime import datetime

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone

from config.reloj_demo import ahora_funcional, restricciones_temporales_activas
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from rest_framework import status
from rest_framework.response import Response

from pagos.models import Pago
from solicitudes.models import Disponibilidad, ReservaDisponibilidad, SolicitudServicio

from .models import CoordinacionSolicitud, PrestacionServicio, ReunionSolicitud
from .realizacion import ACCION, confirmar_realizacion
from .serializers import ReservaDisponibilidadAdministracionSerializer
from .views import (
    GestionAgendaPrestacionAdministracionView,
    registrar_evento_trazabilidad,
)


def conflicto(mensaje, codigo=status.HTTP_409_CONFLICT):
    """Construye una respuesta de rechazo para cambios de agenda.

    Args:
        mensaje (str): Explicación del rechazo para la interfaz administrativa.
        codigo (int): Estado HTTP; por defecto, 409 para conflictos de estado.

    Returns:
        Response: Cuerpo con ``mensaje`` y el estado solicitado.
    """

    return Response({"mensaje": mensaje}, status=codigo)


def inicio_bloque(bloque):
    """Combina fecha y hora del bloque en la zona horaria activa de Django.

    Args:
        bloque (Disponibilidad): Bloque con fecha y hora de inicio civil sin zona.

    Returns:
        datetime: Inicio consciente de zona horaria para compararlo con el reloj.
    """

    return timezone.make_aware(
        datetime.combine(bloque.fecha, bloque.hora_inicio),
        timezone.get_current_timezone(),
    )


def registrar_cambio(usuario, tipo, identificador, accion, detalle):
    """Registra la trazabilidad administrativa con un detalle acotado.

    Args:
        usuario (Usuario): Administrador que realiza el cambio.
        tipo (str): Tipo de entidad afectada.
        identificador (int): Clave de esa entidad.
        accion (str): Operación registrada en el historial.
        detalle (str): Descripción que se limita a 255 caracteres.

    Returns:
        None: Delega la persistencia en el servicio común de trazabilidad.
    """

    registrar_evento_trazabilidad(
        usuario=usuario,
        entidad_tipo=tipo,
        entidad_id=identificador,
        accion=accion,
        detalle_resumido=detalle[:255],
    )


@method_decorator(csrf_protect, name="dispatch")
class GestionAgendaPrestacionSeguraAdministracionView(
    GestionAgendaPrestacionAdministracionView
):
    """Revalida el bloque autorizado antes de modificar reserva y reunión."""

    # GET y AGENDAR_PRIMERA_REUNION conservan su funcionamiento original.
    @requiere_responsable_prestacion
    def post(self, request, id_prestacion):
        """Revalida reservas y sincroniza reunión y prestación al cambiar la agenda.

        CONFIRMAR_REALIZACION acredita la primera reunión al término del bloque.
        CANCELAR delega la cancelación y cancela la reunión conservando su fecha.
        POSTERGAR sin fecha exige contratación y pago retenido, libera el bloque
        y suspende prestación, reserva y reunión. REAGENDAR permite reanudar una
        prestación postergada con pago retenido o cambiar el bloque vigente.
        Los bloques nuevos deben pertenecer al profesional, ser futuros y estar
        disponibles; varias reservas o reuniones activas requieren revisión.

        Args:
            request (Request): Sesión administrativa responsable con CSRF, acción,
                motivo y, para cambios con fecha, ``id_disponibilidad_nueva``.
            id_prestacion (int): Prestación cuya agenda se modificará bajo bloqueo.

        Returns:
            Response: HTTP 200 con el resultado; HTTP 400 por datos inválidos,
            404 por recursos inexistentes o 409 por estados y reservas incompatibles.
            El decorador puede devolver 403 si otro administrador es responsable.
            Otras acciones se delegan a la vista base y conservan sus respuestas.

        Raises:
            Http404: Si desaparece la prestación antes de obtener su bloqueo.

        Note:
            Un expediente bilateral abierto exige el marcador interno del cierre
            formal y estado LISTO_CONFIRMAR; no puede omitirse por la ruta directa.
            Un resultado fallido de la vista base revierte la transacción exterior.
        """
        accion = str(request.data.get("accion", "")).strip().upper()
        if accion == ACCION:
            return confirmar_realizacion(request, id_prestacion)
        if accion not in {"REAGENDAR", "POSTERGAR", "CANCELAR"}:
            return super().post(request, id_prestacion)

        motivo_dato = request.data.get("motivo", "")
        motivo = motivo_dato.strip() if isinstance(motivo_dato, str) else ""
        if not motivo:
            return conflicto(
                "Debe indicar un motivo para modificar la agenda.",
                status.HTTP_400_BAD_REQUEST,
            )

        # El bloqueo principal ordena los cambios simultáneos de la misma prestación.
        with transaction.atomic():
            prestacion = get_object_or_404(
                PrestacionServicio.objects.select_for_update(),
                pk=id_prestacion,
            )
            # Una solicitud bilateral abierta no puede ser omitida usando la
            # ruta administrativa directa. Solo el cierre formal, después de
            # todas las autorizaciones, incorpora este marcador interno.
            from reagendamientos.models import (
                ESTADOS_ABIERTOS,
                SolicitudReagendamiento,
            )

            caso_formal = (
                SolicitudReagendamiento.objects.select_for_update()
                .filter(prestacion_id=prestacion.pk, estado__in=ESTADOS_ABIERTOS)
                .first()
            )
            caso_formal_id = getattr(
                request, "_solicitud_reagendamiento_id", None
            )
            if caso_formal is not None and (
                accion != "REAGENDAR"
                or caso_formal_id != caso_formal.pk
                or caso_formal.estado != "LISTO_CONFIRMAR"
            ):
                return conflicto(
                    "Existe una solicitud formal de reagendamiento abierta. "
                    "Debe resolverse desde su expediente bilateral."
                )
            if prestacion.estado in {"FINALIZADA", "CANCELADA"}:
                return conflicto(
                    "La prestación está cerrada y no admite cambios de agenda."
                )

            reservas = list(
                ReservaDisponibilidad.objects.select_for_update()
                .filter(
                    id_solicitud_id=prestacion.id_solicitud_id,
                    estado="ACTIVA",
                )
                .order_by("id_reserva")[:2]
            )
            if len(reservas) > 1:
                return conflicto(
                    "La solicitud tiene varias reservas activas. "
                    "Requiere revisión administrativa."
                )
            reserva_actual = reservas[0] if reservas else None

            reuniones = list(
                ReunionSolicitud.objects.select_for_update()
                .filter(
                    id_solicitud_id=prestacion.id_solicitud_id,
                    id_profesional_id=prestacion.id_profesional_id,
                    estado__in=["AGENDADA", "REALIZADA"],
                )
                .order_by("id_reunion")[:2]
            )
            if len(reuniones) > 1:
                return conflicto(
                    "Existen varias reuniones vigentes o realizadas. "
                    "Requiere revisión administrativa."
                )
            reunion = reuniones[0] if reuniones else None
            if reunion is not None and reunion.estado == "REALIZADA":
                if accion != "CANCELAR":
                    return conflicto("La primera reunión ya se realizó y no se puede reprogramar.")
                # Cancelar el resto del servicio no invalida una reunión celebrada.
                reunion = None

            # La cancelación es definitiva; la reversa económica corresponde a CU040.
            if accion == "CANCELAR":
                from seguimiento.expedientes_cancelacion_e3 import ExpedienteCancelacion
                caso = ExpedienteCancelacion.objects.filter(id_prestacion=prestacion).order_by("-pk").first()
                if caso and (caso.estado == "PENDIENTE" or caso.decision in ("CONTINUAR","SOLICITAR_CORRECCION","RECHAZAR_SOLICITUD")):
                    return conflicto("La controversia no tiene una resolución que autorice cancelar.")
                if reserva_actual is not None:
                    bloque = Disponibilidad.objects.select_for_update().filter(
                        pk=reserva_actual.id_disponibilidad_id
                    ).first()
                    if bloque is None or bloque.estado != "RESERVADA":
                        return conflicto(
                            "El estado del bloque reservado no es consistente."
                        )
                    if ReservaDisponibilidad.objects.filter(
                        id_disponibilidad_id=bloque.pk,
                        estado="ACTIVA",
                    ).exclude(pk=reserva_actual.pk).exists():
                        return conflicto("El bloque tiene otra reserva activa.")

                resultado = super().post(request, id_prestacion)
                if resultado.status_code != status.HTTP_200_OK:
                    transaction.set_rollback(True)
                    return resultado

                if reunion is not None:
                    reunion.estado = "CANCELADA"
                    reunion.save(update_fields=["estado"])
                    registrar_cambio(
                        request.user,
                        "reunion_solicitud",
                        reunion.pk,
                        "CANCELAR",
                        f"Reunión {reunion.pk} cancelada junto con prestación "
                        f"{prestacion.pk}. Fecha original conservada. Motivo: {motivo}",
                    )
                return resultado

            valor_nuevo = request.data.get("id_disponibilidad_nueva")
            sin_nueva_fecha = valor_nuevo is None or (
                isinstance(valor_nuevo, str) and not valor_nuevo.strip()
            )

            # POSTERGAR sin fecha suspende la prestación y libera el horario.
            if accion == "POSTERGAR" and sin_nueva_fecha:
                if prestacion.estado != "CONTRATADA":
                    return conflicto(
                        "Solo una prestación CONTRATADA puede postergarse sin fecha."
                    )
                if reserva_actual is None:
                    return conflicto("La prestación no posee una reserva activa.")
                pago = Pago.objects.filter(id_prestacion_id=prestacion.pk).first()
                if pago is None or pago.estado_pago != "RETENIDO":
                    return conflicto(
                        "Para postergar, el pago debe permanecer RETENIDO."
                    )
                bloque = Disponibilidad.objects.select_for_update().filter(
                    pk=reserva_actual.id_disponibilidad_id
                ).first()
                if bloque is None or bloque.estado != "RESERVADA":
                    return conflicto("El bloque reservado no está consistente.")
                if bloque.id_profesional_id != prestacion.id_profesional_id:
                    return conflicto("El bloque no pertenece al profesional.")
                if ReservaDisponibilidad.objects.filter(
                    id_disponibilidad_id=bloque.pk,
                    estado="ACTIVA",
                ).exclude(pk=reserva_actual.pk).exists():
                    return conflicto("El bloque tiene otra reserva activa.")
                if reunion is not None and reunion.fecha_hora != inicio_bloque(bloque):
                    return conflicto(
                        "La reunión AGENDADA no coincide con el bloque reservado. "
                        "Debe revisarse antes de postergar."
                    )

                ahora = ahora_funcional()
                reserva_actual.estado = "POSTERGADA"
                reserva_actual.fecha_cambio = ahora
                reserva_actual.motivo_cambio = motivo
                reserva_actual.save(update_fields=[
                    "estado", "fecha_cambio", "motivo_cambio"
                ])
                bloque.estado = "DISPONIBLE"
                bloque.save(update_fields=["estado"])
                prestacion.estado = "POSTERGADA"
                prestacion.save(update_fields=["estado"])
                if reunion is not None:
                    reunion.estado = "POSTERGADA"
                    reunion.save(update_fields=["estado"])
                    registrar_cambio(
                        request.user,
                        "reunion_solicitud",
                        reunion.pk,
                        "POSTERGAR",
                        f"Reunión {reunion.pk} postergada, conservando la fecha "
                        f"original. Prestación {prestacion.pk}. Motivo: {motivo}",
                    )

                SolicitudServicio.objects.filter(
                    pk=prestacion.id_solicitud_id
                ).update(fecha_actualizacion=ahora)
                CoordinacionSolicitud.objects.create(
                    id_solicitud_id=prestacion.id_solicitud_id,
                    id_usuario_skilly=request.user,
                    tipo="POSTERGAR",
                    detalle=(
                        f"Postergación sin nueva fecha. Bloque liberado: "
                        f"{bloque.pk}. Motivo: {motivo}"
                    ),
                    estado_resultante="POSTERGADA",
                    fecha_registro=ahora,
                )
                registrar_cambio(
                    request.user,
                    "reserva_disponibilidad",
                    reserva_actual.pk,
                    "POSTERGAR",
                    f"Reserva {reserva_actual.pk} postergada; bloque "
                    f"{bloque.pk} liberado. Motivo: {motivo}",
                )
                registrar_cambio(
                    request.user,
                    "prestacion_servicio",
                    prestacion.pk,
                    "POSTERGAR",
                    f"Prestación {prestacion.pk} POSTERGADA sin fecha. "
                    f"Pago {pago.pk} continúa {pago.estado_pago}.",
                )
                return Response({
                    "mensaje": "Prestación postergada sin nueva fecha.",
                    "prestacion_estado": "POSTERGADA",
                    "reserva_estado": "POSTERGADA",
                    "id_disponibilidad_liberada": bloque.pk,
                    "reunion_estado": reunion.estado if reunion is not None else None,
                    "pago_estado": pago.estado_pago,
                    "siguiente_flujo": "REAGENDAR con un nuevo bloque disponible.",
                }, status=status.HTTP_200_OK)

            # Si se recibió nueva disponibilidad, debe ser un entero válido.
            if isinstance(valor_nuevo, bool):
                return conflicto(
                    "El identificador del nuevo bloque debe ser un entero positivo.",
                    status.HTTP_400_BAD_REQUEST,
                )
            try:
                id_nuevo = int(valor_nuevo)
            except (TypeError, ValueError):
                return conflicto(
                    "El identificador del nuevo bloque debe ser un entero positivo.",
                    status.HTTP_400_BAD_REQUEST,
                )
            if id_nuevo < 1:
                return conflicto(
                    "El identificador del nuevo bloque debe ser un entero positivo.",
                    status.HTTP_400_BAD_REQUEST,
                )
            if (
                caso_formal is not None
                and caso_formal.bloque_propuesto_id != id_nuevo
            ):
                return conflicto(
                    "El bloque no coincide con el horario autorizado en el expediente."
                )

            # REAGENDAR desde POSTERGADA reactiva sin volver a cobrar.
            if prestacion.estado == "POSTERGADA":
                if accion != "REAGENDAR":
                    return conflicto(
                        "La prestación está POSTERGADA. "
                        "Debe usar REAGENDAR para reanudarla."
                    )
                if reserva_actual is not None or reunion is not None:
                    return conflicto(
                        "La prestación POSTERGADA conserva una reserva o reunión "
                        "activa. Requiere revisión administrativa."
                    )
                pago = Pago.objects.filter(id_prestacion_id=prestacion.pk).first()
                if pago is None or pago.estado_pago != "RETENIDO":
                    return conflicto(
                        "La prestación solo puede reanudarse con pago RETENIDO."
                    )
                bloque = Disponibilidad.objects.select_for_update().filter(
                    pk=id_nuevo
                ).first()
                if bloque is None:
                    return conflicto(
                        "El nuevo bloque no existe.",
                        status.HTTP_404_NOT_FOUND,
                    )
                if bloque.id_profesional_id != prestacion.id_profesional_id:
                    return conflicto(
                        "El bloque no pertenece al profesional de la prestación.",
                        status.HTTP_400_BAD_REQUEST,
                    )
                if bloque.estado != "DISPONIBLE":
                    return conflicto("El nuevo bloque no está disponible.")
                if bloque.hora_inicio >= bloque.hora_fin:
                    return conflicto(
                        "El horario del bloque es inválido.",
                        status.HTTP_400_BAD_REQUEST,
                    )
                fecha_nueva = inicio_bloque(bloque)
                if restricciones_temporales_activas() and fecha_nueva <= ahora_funcional():
                    return conflicto("El nuevo horario está en el pasado.")
                if ReservaDisponibilidad.objects.filter(
                    id_disponibilidad_id=id_nuevo,
                    estado__in=["PENDIENTE_PAGO", "ACTIVA"],
                ).exists():
                    return conflicto("El bloque ya tiene una reserva pendiente o activa.")

                reunion_previa = (
                    ReunionSolicitud.objects.filter(
                        id_solicitud_id=prestacion.id_solicitud_id,
                        id_profesional_id=prestacion.id_profesional_id,
                        estado="POSTERGADA",
                    ).order_by("-id_reunion").first()
                )
                modalidad = (
                    reunion_previa.modalidad if reunion_previa is not None
                    else SolicitudServicio.objects.filter(
                        pk=prestacion.id_solicitud_id
                    ).values_list("modalidad", flat=True).first()
                )
                ahora = ahora_funcional()
                nueva_reserva = ReservaDisponibilidad.objects.create(
                    id_disponibilidad=bloque,
                    id_solicitud_id=prestacion.id_solicitud_id,
                    estado="ACTIVA",
                    fecha_reserva=ahora,
                    fecha_cambio=None,
                    motivo_cambio=None,
                )
                bloque.estado = "RESERVADA"
                bloque.save(update_fields=["estado"])
                nueva_reunion = ReunionSolicitud.objects.create(
                    id_solicitud_id=prestacion.id_solicitud_id,
                    id_profesional_id=prestacion.id_profesional_id,
                    id_usuario_skilly=request.user,
                    fecha_hora=fecha_nueva,
                    modalidad=modalidad,
                    estado="AGENDADA",
                    enlace_reunion=None,
                )
                prestacion.estado = "CONTRATADA"
                prestacion.fecha_cierre = None
                prestacion.save(update_fields=["estado", "fecha_cierre"])
                SolicitudServicio.objects.filter(
                    pk=prestacion.id_solicitud_id
                ).update(fecha_actualizacion=ahora)
                CoordinacionSolicitud.objects.create(
                    id_solicitud_id=prestacion.id_solicitud_id,
                    id_usuario_skilly=request.user,
                    tipo="REAGENDAR",
                    detalle=(
                        f"Reanudación de prestación {prestacion.pk} desde "
                        f"POSTERGADA. Nueva reserva {nueva_reserva.pk}, "
                        f"bloque {bloque.pk}, reunión {nueva_reunion.pk}. "
                        f"Motivo: {motivo}"
                    ),
                    estado_resultante="CONTRATADA",
                    fecha_registro=ahora,
                )
                registrar_cambio(
                    request.user,
                    "reserva_disponibilidad",
                    nueva_reserva.pk,
                    "REAGENDAR",
                    f"Nueva reserva {nueva_reserva.pk} para bloque {bloque.pk}. "
                    f"Prestación reanudada {prestacion.pk}.",
                )
                registrar_cambio(
                    request.user,
                    "reunion_solicitud",
                    nueva_reunion.pk,
                    "REAGENDAR",
                    f"Nueva reunión {nueva_reunion.pk} AGENDADA para "
                    f"{fecha_nueva.isoformat()}, tras postergación.",
                )
                registrar_cambio(
                    request.user,
                    "prestacion_servicio",
                    prestacion.pk,
                    "REANUDAR",
                    f"Prestación {prestacion.pk} nuevamente CONTRATADA. "
                    f"Pago {pago.pk} continúa {pago.estado_pago}.",
                )
                return Response({
                    "mensaje": "Prestación reanudada y reunión agendada.",
                    "prestacion_estado": "CONTRATADA",
                    "pago_estado": pago.estado_pago,
                    "reserva": ReservaDisponibilidadAdministracionSerializer(
                        nueva_reserva
                    ).data,
                    "reunion": {
                        "id_reunion": nueva_reunion.pk,
                        "estado": nueva_reunion.estado,
                        "fecha_hora": nueva_reunion.fecha_hora,
                    },
                }, status=status.HTTP_200_OK)

            # REAGENDAR normal (y POSTERGAR con fecha) mantiene el flujo original.
            if reserva_actual is None:
                return conflicto("La prestación no tiene una reserva activa.")
            id_anterior = reserva_actual.id_disponibilidad_id
            if id_nuevo == id_anterior:
                return conflicto(
                    "El bloque nuevo debe ser diferente del actual.",
                    status.HTTP_400_BAD_REQUEST,
                )
            bloques = {
                bloque.pk: bloque
                for bloque in Disponibilidad.objects.select_for_update()
                .filter(pk__in=[id_anterior, id_nuevo])
                .order_by("id_disponibilidad")
            }
            anterior = bloques.get(id_anterior)
            nuevo = bloques.get(id_nuevo)
            if anterior is None or nuevo is None:
                return conflicto(
                    "El bloque anterior o nuevo no existe.",
                    status.HTTP_404_NOT_FOUND,
                )
            if (
                anterior.id_profesional_id != prestacion.id_profesional_id
                or nuevo.id_profesional_id != prestacion.id_profesional_id
            ):
                return conflicto(
                    "Los bloques deben pertenecer al profesional.",
                    status.HTTP_400_BAD_REQUEST,
                )
            if anterior.estado != "RESERVADA":
                return conflicto("El bloque anterior no figura como reservado.")
            if nuevo.estado != "DISPONIBLE":
                return conflicto("El nuevo bloque no está disponible.")
            if nuevo.hora_inicio >= nuevo.hora_fin:
                return conflicto(
                    "El horario del bloque nuevo es inválido.",
                    status.HTTP_400_BAD_REQUEST,
                )
            if ReservaDisponibilidad.objects.filter(
                id_disponibilidad_id=id_nuevo, estado__in=["PENDIENTE_PAGO", "ACTIVA"]
            ).exists():
                return conflicto("El bloque nuevo ya tiene una reserva pendiente o activa.")
            if ReservaDisponibilidad.objects.filter(
                id_disponibilidad_id=id_anterior, estado="ACTIVA"
            ).exclude(pk=reserva_actual.pk).exists():
                return conflicto("El bloque anterior tiene otra reserva activa.")
            fecha_nueva = inicio_bloque(nuevo)
            if restricciones_temporales_activas() and fecha_nueva <= ahora_funcional():
                return conflicto("El nuevo horario está en el pasado.")
            if reunion is not None and reunion.fecha_hora != inicio_bloque(anterior):
                return conflicto(
                    "La reunión AGENDADA no coincide con el bloque anterior. "
                    "No se modificará automáticamente."
                )

            resultado = super().post(request, id_prestacion)
            if resultado.status_code != status.HTTP_200_OK:
                transaction.set_rollback(True)
                return resultado
            if reunion is not None:
                fecha_previa = reunion.fecha_hora
                reunion.fecha_hora = fecha_nueva
                reunion.save(update_fields=["fecha_hora"])
                registrar_cambio(
                    request.user,
                    "reunion_solicitud",
                    reunion.pk,
                    accion,
                    f"Reunión {reunion.pk} actualizada de "
                    f"{fecha_previa.isoformat()} a {fecha_nueva.isoformat()}. "
                    f"Prestación {prestacion.pk}.",
                )
            return resultado
