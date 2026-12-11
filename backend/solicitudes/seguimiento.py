"""Resuelve el seguimiento privado de una solicitud mediante referencia firmada."""

from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import SolicitudServicio
from .referencias import leer_referencia_seguimiento
from .serializers import (
    SeguimientoSolicitudServicioSerializer,
)


class SeguimientoSolicitudServicioPublicaView(
    APIView
):
    """Consulta el estado de una solicitud mediante su referencia privada firmada."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def get(
        self,
        request,
        referencia,
    ):
        """Devuelve seguimiento acotado tras comprobar firma y vínculo con el contacto.

        Args:
            request (Request): Petición pública sin requisito de sesión.
            referencia (str): Referencia privada de la solicitud y su contacto.

        Returns:
            Response: HTTP 200 con referencia y solicitud sin contacto empresarial;
            HTTP 404 con el mismo mensaje para firma inválida o relación inexistente.
        """
        datos_referencia = (
            leer_referencia_seguimiento(
                referencia
            )
        )

        if datos_referencia is None:
            return Response(
                {
                    "mensaje": (
                        "La referencia de seguimiento "
                        "no es válida."
                    )
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        solicitud = (
            SolicitudServicio.objects
            .select_related(
                "id_empresa",
                "id_contacto",
                "id_servicio",
            )
            .filter(
                id_solicitud=(
                    datos_referencia[
                        "id_solicitud"
                    ]
                ),
                id_contacto_id=(
                    datos_referencia[
                        "id_contacto"
                    ]
                ),
            )
            .first()
        )

        if solicitud is None:
            return Response(
                {
                    "mensaje": (
                        "La referencia de seguimiento "
                        "no es válida."
                    )
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        serializer = (
            SeguimientoSolicitudServicioSerializer(
                solicitud
            )
        )

        from coordinacion.models import ReunionSolicitud

        resultado = dict(serializer.data)
        resultado["reunion_realizada"] = ReunionSolicitud.objects.filter(
            id_solicitud=solicitud, estado="REALIZADA"
        ).exists()
        if solicitud.estado in ("PENDIENTE_PROFESIONAL", "RECHAZO_POR_COMUNICAR"):
            resultado["estado"] = "EN_REVISION"
            if solicitud.estado == "PENDIENTE_PROFESIONAL":
                resultado["permite_retiro"] = True
            from .models import ReservaDisponibilidad
            bloque = ReservaDisponibilidad.objects.filter(id_solicitud=solicitud).order_by("id_reserva").values(
                "id_disponibilidad__fecha", "id_disponibilidad__hora_inicio", "id_disponibilidad__hora_fin").first()
            resultado["reserva"] = ({"fecha": bloque["id_disponibilidad__fecha"],
                "hora_inicio": bloque["id_disponibilidad__hora_inicio"], "hora_fin": bloque["id_disponibilidad__hora_fin"],
                "estado": "HORARIO_SOLICITADO", "confirmada": False} if bloque else None)
        elif solicitud.estado == "RECHAZO_COMUNICADO":
            from coordinacion.models import SolicitudProfesional
            asociacion = SolicitudProfesional.objects.get(id_solicitud=solicitud, tipo_asociacion="DIRECTA")
            oficial = asociacion.decision_directa["COMUNICAR_RECHAZO"]
            resultado["comunicacion"] = {"texto": oficial["texto"], "fecha": oficial["fecha"]}
        elif solicitud.estado == "ACEPTADA_PROFESIONAL":
            from coordinacion.models import PrestacionServicio
            from seguimiento.aceptacion_politica_e3 import AceptacionPoliticaCancelacion
            from pagos.models import Pago
            prestacion = PrestacionServicio.objects.filter(id_solicitud=solicitud).first()
            resultado["permite_retiro"] = not prestacion or (
                prestacion.estado == "PENDIENTE_CONTRATACION" and not Pago.objects.filter(id_prestacion=prestacion).exists()
                and not AceptacionPoliticaCancelacion.objects.filter(id_prestacion=prestacion).exists())
        return Response(
            {
                "referencia_seguimiento": referencia,
                "solicitud": resultado,
            },
            status=status.HTTP_200_OK,
        )
