"""Decisiones precontractuales sobre solicitudes directas del marketplace."""
from django.db import transaction
from .gestion_precontractual import consultar_gestion
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from rest_framework import serializers
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from acceso.authentication import SesionSkillyAuthentication
from acceso.permissions import EsAdministracionSkilly, EsProfesional
from backoffice.services import registrar_evento_trazabilidad
from config.reloj_demo import ahora_funcional, restricciones_temporales_activas
from .agenda_segura import inicio_bloque
from pagos.models import Pago
from solicitudes.models import Disponibilidad, ReservaDisponibilidad, SolicitudServicio
from solicitudes.referencias import leer_referencia_seguimiento
from .control_responsable import requiere_responsable_solicitud
from .models import PrestacionServicio, SolicitudProfesional


class EntradaDecision(serializers.Serializer):
    accion = serializers.ChoiceField(choices=["ACEPTAR", "RECHAZAR"])
    motivo = serializers.CharField(max_length=120, required=False)
    observacion = serializers.CharField(max_length=2000, required=False)

    def validate(self, attrs):
        if attrs["accion"] == "RECHAZAR" and not (attrs.get("motivo") and attrs.get("observacion")):
            raise serializers.ValidationError("Indica el motivo y la observación del rechazo.")
        return attrs


class Comunicacion(serializers.Serializer):
    texto = serializers.CharField(max_length=2000)


def transicion(solicitud, asociacion, estado, estado_asociacion, evento, usuario=None, **datos):
    ahora = ahora_funcional()
    asociacion.estado = estado_asociacion
    asociacion.decision_directa = {**(asociacion.decision_directa or {}), evento: {
        **datos, "usuario": usuario.pk if usuario else None,
        "fecha": ahora.isoformat(), "fecha_real": timezone.now().isoformat(),
    }}
    asociacion.save(update_fields=["estado", "decision_directa"])
    solicitud.estado = estado
    solicitud.fecha_actualizacion = ahora
    solicitud.save(update_fields=["estado", "fecha_actualizacion"])
    registrar_evento_trazabilidad(usuario=usuario, entidad_tipo="solicitud_servicio",
        entidad_id=solicitud.pk, accion=evento, detalle_resumido=f"Solicitud {solicitud.pk} → {estado}.")


def liberar(reserva):
    reserva.estado = "CANCELADA"
    reserva.fecha_cambio = ahora_funcional()
    reserva.motivo_cambio = "Liberación de reserva provisional antes de contratar."
    reserva.save(update_fields=["estado", "fecha_cambio", "motivo_cambio"])


class DecisionProfesional(APIView):
    authentication_classes = [SesionSkillyAuthentication]
    permission_classes = [EsProfesional]

    @transaction.atomic
    def post(self, request, id_solicitud):
        entrada = EntradaDecision(data=request.data)
        entrada.is_valid(raise_exception=True)
        datos = entrada.validated_data
        solicitud = get_object_or_404(SolicitudServicio.objects.select_for_update(of=("self",)),
            pk=id_solicitud, id_servicio__id_profesional__id_usuario=request.user)
        asociacion = get_object_or_404(SolicitudProfesional.objects.select_for_update(of=("self",)),
            id_solicitud=solicitud, tipo_asociacion="DIRECTA", id_profesional__id_usuario=request.user)
        if solicitud.estado != "PENDIENTE_PROFESIONAL" or asociacion.estado != "PENDIENTE":
            return Response({"mensaje": "La solicitud ya tiene una decisión."}, status=409)
        reserva = ReservaDisponibilidad.objects.select_for_update().filter(
            id_solicitud=solicitud, estado="PENDIENTE_PAGO").first()
        if not reserva:
            return Response({"mensaje": "La reserva provisional no está vigente."}, status=409)
        bloque = Disponibilidad.objects.select_for_update().get(pk=reserva.id_disponibilidad_id)
        if datos["accion"] == "ACEPTAR":
            if restricciones_temporales_activas() and inicio_bloque(bloque) <= ahora_funcional():
                return Response({"mensaje": "El horario solicitado ya comenzó. No es posible aceptarlo."}, status=409)
            conflicto = ReservaDisponibilidad.objects.filter(
                id_disponibilidad__id_profesional_id=asociacion.id_profesional_id,
                id_disponibilidad__fecha=bloque.fecha, id_disponibilidad__hora_inicio__lt=bloque.hora_fin,
                id_disponibilidad__hora_fin__gt=bloque.hora_inicio,
                estado__in=["PENDIENTE_PAGO","ACTIVA"]).exclude(pk=reserva.pk).exists()
            if bloque.estado != "DISPONIBLE" or bloque.id_profesional_id != asociacion.id_profesional_id or conflicto:
                return Response({"mensaje": "El horario presenta un conflicto."}, status=409)
            transicion(solicitud, asociacion, "ACEPTADA_PROFESIONAL", "ACEPTADO", "ACEPTAR_SOLICITUD", request.user)
        else:
            liberar(reserva)
            transicion(solicitud, asociacion, "RECHAZO_POR_COMUNICAR", "RECHAZADO", "RECHAZAR_SOLICITUD",
                       request.user, motivo=datos["motivo"], observacion=datos["observacion"])
        return Response({"estado": solicitud.estado})


class ComunicarRechazo(APIView):
    authentication_classes = [SesionSkillyAuthentication]
    permission_classes = [EsAdministracionSkilly]

    @requiere_responsable_solicitud
    def post(self, request, id_solicitud):
        entrada = Comunicacion(data=request.data)
        entrada.is_valid(raise_exception=True)
        solicitud = SolicitudServicio.objects.get(pk=id_solicitud)
        asociacion = get_object_or_404(SolicitudProfesional.objects.select_for_update(), id_solicitud=solicitud, tipo_asociacion="DIRECTA")
        if consultar_gestion(solicitud) != "COMUNICAR_RECHAZO":
            return Response({"mensaje": "No hay un rechazo pendiente de comunicar."}, status=409)
        transicion(solicitud, asociacion, "RECHAZO_COMUNICADO", "RECHAZADO", "COMUNICAR_RECHAZO",
                   request.user, texto=entrada.validated_data["texto"])
        return Response({"estado": solicitud.estado})


@method_decorator(csrf_protect, name="dispatch")
class RetirarSolicitud(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    @transaction.atomic
    def post(self, request, referencia):
        from seguimiento.aceptacion_politica_e3 import AceptacionPoliticaCancelacion
        ref = leer_referencia_seguimiento(referencia)
        if not ref:
            return Response({"mensaje": "Referencia inválida."}, status=404)
        solicitud = get_object_or_404(SolicitudServicio.objects.select_for_update(), pk=ref["id_solicitud"], id_contacto_id=ref["id_contacto"])
        asociacion = get_object_or_404(SolicitudProfesional.objects.select_for_update(), id_solicitud=solicitud,tipo_asociacion="DIRECTA")
        if (solicitud.estado, asociacion.estado) not in {
            ("PENDIENTE_PROFESIONAL", "PENDIENTE"),
            ("ACEPTADA_PROFESIONAL", "ACEPTADO"),
        }:
            return Response({"mensaje": "El retiro precontractual no está disponible."}, status=409)
        prestacion = PrestacionServicio.objects.select_for_update().filter(id_solicitud=solicitud).first()
        if prestacion:
            if (prestacion.estado != "PENDIENTE_CONTRATACION" or Pago.objects.filter(id_prestacion=prestacion).exists()
                    or AceptacionPoliticaCancelacion.objects.filter(id_prestacion=prestacion).exists()):
                return Response({"mensaje": "Existen condiciones aceptadas o una operación posterior."}, status=409)
            prestacion.estado = "RETIRADA"
            prestacion.save(update_fields=["estado"])
        for reserva in ReservaDisponibilidad.objects.select_for_update().filter(id_solicitud=solicitud, estado="PENDIENTE_PAGO"):
            liberar(reserva)
        transicion(solicitud, asociacion, "RETIRADA", "RETIRADA", "RETIRAR_SOLICITUD", contacto=ref["id_contacto"])
        return Response({"estado": "RETIRADA", "mensaje": "Solicitud retirada sin cargos."})
