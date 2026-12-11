"""Acreditación explícita de la primera reunión por el responsable de la solicitud."""

from datetime import datetime

from backoffice.models import EventoTrazabilidad
from backoffice.services import registrar_evento_trazabilidad
from config.reloj_demo import ZONA, ahora_funcional
from django.shortcuts import get_object_or_404
from django.utils import timezone
from pagos.models import Pago
from reagendamientos.models import ESTADOS_ABIERTOS, SolicitudReagendamiento
from rest_framework import serializers
from rest_framework.response import Response
from solicitudes.models import ReservaDisponibilidad

from .models import CoordinacionSolicitud, PrestacionServicio, ReunionSolicitud

ACCION = "CONFIRMAR_REALIZACION"
FUENTES = {
    "ACTA": "Acta",
    "ASISTENCIA": "Registro de asistencia",
    "PARTES": "Constancia de ambas partes",
}


class AcreditacionSerializer(serializers.Serializer):
    accion = serializers.ChoiceField(choices=[ACCION])
    id_reunion = serializers.IntegerField(min_value=1)
    id_reserva = serializers.IntegerField(min_value=1)
    fecha_hora = serializers.DateTimeField()
    fuente = serializers.ChoiceField(choices=FUENTES)
    folio = serializers.RegexField(r"\A[A-Za-z0-9][A-Za-z0-9_-]{3,47}\Z")
    confirmo = serializers.BooleanField()

    def validate(self, attrs):
        if set(self.initial_data) - self.fields.keys():
            raise serializers.ValidationError("La acreditación contiene campos no admitidos.")
        if not isinstance(self.initial_data.get("folio"), str):
            raise serializers.ValidationError("El folio debe ser una referencia de texto.")
        if self.initial_data.get("confirmo") is not True:
            raise serializers.ValidationError(
                "Debes confirmar expresamente la realización de la reunión."
            )
        return attrs


def impedimento(prestacion, reunion, reserva):
    """Valida la cita guardada. El cliente no suministra hora actual ni identidades."""
    if not prestacion or prestacion.estado != "CONTRATADA" or reunion.estado != "AGENDADA":
        return "Solo se puede confirmar una reunión agendada de una prestación contratada."
    if not reserva or reserva.estado != "ACTIVA":
        return "Se necesita una única reserva activa."
    bloque = reserva.id_disponibilidad
    if (
        reserva.id_solicitud_id != prestacion.id_solicitud_id
        or reunion.id_solicitud_id != prestacion.id_solicitud_id
        or reunion.id_profesional_id != prestacion.id_profesional_id
        or bloque.id_profesional_id != prestacion.id_profesional_id
        or bloque.estado != "RESERVADA"
        or bloque.hora_fin <= bloque.hora_inicio
        or reunion.fecha_hora != datetime.combine(bloque.fecha, bloque.hora_inicio, tzinfo=ZONA)
    ):
        return "La reunión y su reserva no coinciden. Revisa la agenda."
    fin = datetime.combine(bloque.fecha, bloque.hora_fin, tzinfo=ZONA)
    if ahora_funcional() < fin:
        return "La confirmación se habilita al terminar el bloque reservado."
    if SolicitudReagendamiento.objects.filter(
        prestacion_id=prestacion.pk, estado__in=ESTADOS_ABIERTOS
    ).exists():
        return "Primero debe resolverse el reagendamiento abierto."
    from seguimiento.expedientes_cancelacion_e3 import ExpedienteCancelacion

    expediente = ExpedienteCancelacion.objects.filter(id_prestacion=prestacion).order_by("-pk").first()
    if expediente and (
        expediente.estado == "PENDIENTE" or expediente.decision == "SOLICITAR_CORRECCION"
    ):
        return "La solicitud de cancelación está en revisión."
    if expediente and expediente.decision in (
        "JUSTIFICADA",
        "INJUSTIFICADA",
        "INCUMPLIMIENTO_CONTRAPARTE",
    ):
        return "Ya se resolvió la cancelación de la prestación."
    if not Pago.objects.filter(
        id_prestacion=prestacion, estado_verificacion="VERIFICADO", estado_pago="RETENIDO"
    ).exists():
        return "No existe un pago verificado compatible con la contratación."
    return None


def detalle_realizacion(prestacion, reuniones, reservas):
    """Devuelve solo a administración el estado y la referencia de auditoría de la cita."""
    vigentes = [r for r in reuniones if r.estado in ("AGENDADA", "REALIZADA")]
    if len(vigentes) != 1 or not prestacion:
        return None
    reunion = vigentes[0]
    if reunion.estado == "REALIZADA":
        evento = EventoTrazabilidad.objects.filter(
            entidad_tipo="reunion_solicitud", entidad_id=reunion.pk, accion=ACCION
        ).first()
        if not evento:
            return None
        return {
            "id_reunion": reunion.pk,
            "id_evento": evento.pk,
            "id_responsable": evento.id_usuario_id,
            "fecha_registro": evento.fecha_evento,
        }
    if prestacion.estado != "CONTRATADA":
        return None
    activas = [r for r in reservas if r.estado == "ACTIVA"]
    reserva = activas[0] if len(activas) == 1 else None
    return {
        "id_reunion": reunion.pk,
        "id_reserva": reserva.pk if reserva else None,
        "impedimento": impedimento(prestacion, reunion, reserva),
    }


def confirmar_realizacion(request, id_prestacion):
    """Se ejecuta bajo la transacción y el control de responsable de la agenda segura."""
    entrada = AcreditacionSerializer(data=request.data)
    entrada.is_valid(raise_exception=True)
    datos = entrada.validated_data
    prestacion = get_object_or_404(
        PrestacionServicio.objects.select_for_update(of=("self",)).select_related("id_solicitud"),
        pk=id_prestacion,
    )
    solicitud = prestacion.id_solicitud
    reuniones = list(
        ReunionSolicitud.objects.select_for_update()
        .filter(id_solicitud=solicitud, estado__in=["AGENDADA", "REALIZADA"])
        .order_by("pk")[:2]
    )
    if len(reuniones) != 1 or reuniones[0].pk != datos["id_reunion"]:
        return Response({"mensaje": "La reunión indicada ya no está vigente."}, status=409)
    reunion = reuniones[0]
    if reunion.estado == "REALIZADA":
        return Response({"mensaje": "La realización ya está registrada."}, status=409)
    reservas = list(
        ReservaDisponibilidad.objects.select_for_update()
        .select_related("id_disponibilidad")
        .filter(id_solicitud=solicitud, estado="ACTIVA")
        .order_by("pk")[:2]
    )
    if (
        len(reservas) != 1
        or reservas[0].pk != datos["id_reserva"]
        or reunion.fecha_hora != datos["fecha_hora"]
    ):
        return Response(
            {"mensaje": "Cambió la reserva o el horario. Actualiza la solicitud."}, status=409
        )
    motivo = impedimento(prestacion, reunion, reservas[0])
    if motivo:
        return Response({"mensaje": motivo}, status=409)

    reunion.estado = "REALIZADA"
    reunion.save(update_fields=["estado"])
    resumen = (
        f"Reunión #{reunion.pk} · AGENDADA → REALIZADA · prestación #{prestacion.pk} · "
        f"solicitud #{solicitud.pk} · organización #{solicitud.id_empresa_id} · "
        f"profesional #{reunion.id_profesional_id} · reserva #{reservas[0].pk}"
    )
    evento = registrar_evento_trazabilidad(
        usuario=request.user,
        entidad_tipo="reunion_solicitud",
        entidad_id=reunion.pk,
        accion=ACCION,
        detalle_resumido=resumen[:255],
    )
    horario = timezone.localtime(reunion.fecha_hora, ZONA).strftime("%d/%m/%Y %H:%M")
    CoordinacionSolicitud.objects.create(
        id_solicitud=solicitud,
        id_usuario_skilly=request.user,
        tipo=ACCION,
        detalle=f"{resumen}. Inicio en Santiago {horario}. {FUENTES[datos['fuente']]} · {datos['folio']}.",
        estado_resultante=reunion.estado,
        fecha_registro=evento.fecha_evento,
    )
    return Response({"id_reunion": reunion.pk, "estado": reunion.estado, "id_evento": evento.pk})
