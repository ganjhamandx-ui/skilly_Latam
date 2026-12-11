"""Confirma administrativamente asociaciones entre solicitudes y profesionales."""

from .control_responsable import requiere_responsable_solicitud
from django.db import transaction
from .gestion_precontractual import consultar_gestion
from django.shortcuts import get_object_or_404

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from acceso.authentication import (
    SesionSkillyAuthentication,
)
from acceso.permissions import (
    EsAdministracionSkilly,
)
from backoffice.services import (
    registrar_evento_trazabilidad,
)
from solicitudes.models import SolicitudServicio

from .models import SolicitudProfesional
from .serializers import (
    AsociacionSolicitudProfesionalSerializer,
)


class ConfirmarAsociacionSolicitudProfesionalView(
    APIView
):
    """Permite al administrador responsable marcar una asociación como aceptada."""

    authentication_classes = [
        SesionSkillyAuthentication
    ]

    permission_classes = [
        EsAdministracionSkilly
    ]

    @requiere_responsable_solicitud
    def post(
        self,
        request,
        id_solicitud,
        id_profesional,
    ):
        """Confirma una propuesta histórica sin suplantar la decisión directa del profesional.

        Args:
            request (Request): Sesión del responsable administrativo.
            id_solicitud (int): Solicitud cuyo vínculo se contrasta bajo bloqueo.
            id_profesional (int): Profesional asociado a la solicitud.

        Returns:
            Response: Asociación confirmada o previa, 404 si falta la asociación y 409 ante un
                flujo o estado incompatible.

        Raises:
            Http404: La solicitud ya no existe.
        """
        solicitud = get_object_or_404(
            SolicitudServicio,
            id_solicitud=id_solicitud,
        )

        with transaction.atomic():
            asociacion = (
                SolicitudProfesional.objects
                .select_for_update()
                .filter(
                    id_solicitud=solicitud,
                    id_profesional_id=id_profesional,
                )
                .first()
            )

            if asociacion is None:
                return Response(
                    {
                        "mensaje": (
                            "No existe una asociación entre "
                            "la solicitud y el profesional "
                            "indicados."
                        )
                    },
                    status=status.HTTP_404_NOT_FOUND,
                )

            if asociacion.tipo_asociacion == "DIRECTA":
                return Response({"mensaje": "La decisión corresponde al profesional titular."}, status=409)

            if (asociacion.tipo_asociacion == "PROPUESTO" and asociacion.estado == "ACEPTADO"
                    and solicitud.estado == "RECIBIDA" and solicitud.id_servicio_id
                    and solicitud.id_servicio.id_profesional_id == id_profesional):
                return Response({"mensaje": "La asociación histórica ya estaba confirmada.",
                                 "asociacion": AsociacionSolicitudProfesionalSerializer(asociacion).data})

            if consultar_gestion(solicitud) != "CONFIRMAR":
                return Response({"mensaje": "No hay una propuesta histórica pendiente del titular."}, status=409)

            if asociacion.estado != "ACEPTADO":
                asociacion.estado = "ACEPTADO"

                asociacion.save(
                    update_fields=[
                        "estado",
                    ]
                )

            registrar_evento_trazabilidad(
                usuario=request.user,
                entidad_tipo=(
                    "solicitud_profesional"
                ),
                entidad_id=(
                    solicitud.id_solicitud
                ),
                accion=(
                    "CONFIRMAR_ASOCIACION"
                ),
                detalle_resumido=(
                    f"Skilly confirmó la asociación "
                    f"de la solicitud "
                    f"{solicitud.id_solicitud} "
                    f"con el profesional "
                    f"{id_profesional}. "
                    f"Tipo de asociación: "
                    f"{asociacion.tipo_asociacion}."
                )[:255],
            )

        serializer = (
            AsociacionSolicitudProfesionalSerializer(
                asociacion
            )
        )

        return Response(
            {
                "mensaje": (
                    "Asociación confirmada "
                    "correctamente por Skilly."
                ),
                "asociacion": serializer.data,
            },
            status=status.HTTP_200_OK,
        )
