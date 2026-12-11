"""Presenta los antecedentes iniciales y reenvía correcciones profesionales."""

from django.db import transaction
from config.reloj_demo import ahora_funcional

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from acceso.authentication import SesionSkillyAuthentication
from acceso.permissions import EsProfesional

from profesionales.models import (
    Profesional,
    DocumentoProfesional,
    SolicitudValidacion,
    ValidacionDocumento,
)
from profesionales.serializers import EstadoValidacionSerializer
from profesionales.revision_documental import puede_reenviar_correcciones


class SolicitarMiValidacionView(APIView):
    """Vincula los antecedentes iniciales o reenvía la misma solicitud corregida."""
    authentication_classes = [SesionSkillyAuthentication]
    permission_classes = [EsProfesional]
    http_method_names = ["post", "options"]

    def post(self, request):
        """Envía a revisión los documentos existentes bajo bloqueo del profesional.

        Args:
            request: Petición autenticada. La carga inicial no requiere campos
                adicionales. El reenvío usa accion=REENVIAR_CORRECCIONES.

        Returns:
            Response: 201 para la presentación, 200 para el reenvío, 400 si
            no hay documentos, 404 si falta el perfil o 409 con la solicitud más
            reciente si ya existe cualquiera, independientemente de su estado.
        """
        accion = request.data.get("accion", "SOLICITAR")
        if accion not in ("SOLICITAR", "REENVIAR_CORRECCIONES"):
            return Response({"mensaje": "Acción de validación inválida."}, status=400)

        with transaction.atomic():
            profesional = (
                Profesional.objects
                .select_for_update()
                .filter(id_usuario=request.user)
                .first()
            )

            if profesional is None:
                return Response(
                    {"mensaje": "Debes completar tu perfil profesional."},
                    status=status.HTTP_404_NOT_FOUND,
                )

            existente = (
                SolicitudValidacion.objects.select_for_update()
                .filter(id_profesional=profesional)
                .order_by("-fecha_solicitud", "-id_validacion")
                .first()
            )

            if accion == "REENVIAR_CORRECCIONES":
                if not puede_reenviar_correcciones(profesional, existente):
                    return Response(
                        {"mensaje": "Corrige todos los documentos rechazados antes de reenviar."},
                        status=status.HTTP_409_CONFLICT,
                    )
                existente.estado = "EN_REVISION"
                existente.fecha_revision = None
                existente.save(update_fields=["estado", "fecha_revision"])
                return Response({
                    "mensaje": "Correcciones reenviadas a revisión.",
                    "solicitud": EstadoValidacionSerializer(existente).data,
                })

            if existente is not None:
                return Response(
                    {
                        "mensaje": (
                            "Ya existe una solicitud de validacion. "
                            "Consulta su estado antes de enviar otra."
                        ),
                        "solicitud": EstadoValidacionSerializer(
                            existente
                        ).data,
                    },
                    status=status.HTTP_409_CONFLICT,
                )

            documentos = list(
                DocumentoProfesional.objects
                .filter(id_profesional=profesional)
                .order_by("id_documento")
            )

            if not documentos:
                return Response(
                    {
                        "mensaje": (
                            "Debes adjuntar al menos un documento "
                            "antes de enviar tu solicitud."
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            solicitud = SolicitudValidacion.objects.create(
                id_profesional=profesional,
                id_revisor_skilly=None,
                estado="PENDIENTE",
                fecha_solicitud=ahora_funcional(),
                fecha_asignacion=None,
                fecha_revision=None,
                observacion_resultado=None,
            )

            for documento in documentos:
                ValidacionDocumento.objects.create(
                    id_validacion=solicitud,
                    id_documento=documento,
                    estado_revision="PENDIENTE",
                    observacion=None,
                )

        return Response(
            {
                "mensaje": (
                    "Solicitud de validacion enviada correctamente."
                ),
                "solicitud": EstadoValidacionSerializer(
                    solicitud
                ).data,
                "documentos_asociados": len(documentos),
            },
            status=status.HTTP_201_CREATED,
        )
