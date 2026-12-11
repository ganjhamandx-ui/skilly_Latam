"""Regresiones del consumo de un rechazo y del orden de bloqueo documental."""

from contextlib import nullcontext
from types import SimpleNamespace
from unittest.mock import Mock, patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase

from .revision_documental import bloquear_solicitud_documental
from .views_documentos_carga import SubirDocumentoProfesionalView


class CorreccionDocumentalTests(SimpleTestCase):
    """Verifica el orden de bloqueo y que una segunda sustitución no altere la evidencia."""
    def test_revision_bloquea_perfil_antes_de_solicitud(self):
        locks = []
        perfil = Mock()
        solicitud = Mock()
        with (
            patch("profesionales.revision_documental.Profesional.objects") as perfiles,
            patch("profesionales.revision_documental.SolicitudValidacion.objects") as solicitudes,
        ):
            def bloquear_perfil(**kwargs):
                """Observa el bloqueo del perfil en la secuencia de la prueba.

                Args:
                    **kwargs (dict): Opciones de bloqueo solicitadas al ORM.

                Returns:
                    Mock: Consulta simulada de perfiles.
                """
                locks.append("perfil")
                self.assertEqual(kwargs, {"of": ("self",)})
                return perfiles

            def bloquear_solicitud(**kwargs):
                """Observa el bloqueo de la validación después del perfil.

                Args:
                    **kwargs (dict): Opciones de bloqueo solicitadas al ORM.

                Returns:
                    Mock: Consulta simulada de validaciones.
                """
                locks.append("solicitud")
                self.assertEqual(kwargs, {"of": ("self",)})
                return solicitudes

            perfiles.select_for_update.side_effect = bloquear_perfil
            perfiles.filter.return_value.first.return_value = perfil
            candidatas = solicitudes.filter.return_value
            candidatas.select_for_update.side_effect = bloquear_solicitud
            consulta = solicitudes.select_related.return_value.filter
            consulta.return_value.first.return_value = solicitud

            self.assertIs(bloquear_solicitud_documental(27), solicitud)

        self.assertEqual(locks, ["perfil", "solicitud"])
        consulta.assert_called_once_with(id_profesional=perfil)

    def test_segunda_carga_no_guarda_archivo_ni_modifica_historial(self):
        perfil = SimpleNamespace(pk=8, id_profesional=8, estado_validacion="PENDIENTE")
        solicitud = SimpleNamespace(estado="RECHAZADA")
        documento = SimpleNamespace(id_profesional_id=perfil.pk, tipo_documento="CERTIFICADO")
        for estado, mensaje in (
            ("REEMPLAZADA", "Ya enviaste una corrección"),
            ("PENDIENTE", "pendiente de revisión"),
            ("APROBADA", "Solo puedes corregir"),
        ):
            with self.subTest(estado=estado):
                archivo = SimpleUploadedFile("prueba.pdf", b"%PDF-1.4", "application/pdf")
                peticion = SimpleNamespace(
                    FILES={"archivo": archivo},
                    data={"tipo_documento": "CERTIFICADO", "id_documento_reemplazado": 19},
                )
                with (
                    patch("profesionales.views_documentos_carga.obtener_profesional", return_value=perfil),
                    patch("profesionales.views_documentos_carga.transaction.atomic", side_effect=nullcontext),
                    patch("profesionales.views_documentos_carga.Profesional.objects") as perfiles,
                    patch("profesionales.views_documentos_carga.SolicitudValidacion.objects") as solicitudes,
                    patch("profesionales.views_documentos_carga.ValidacionDocumento.objects") as revisiones,
                    patch("profesionales.views_documentos_carga.DocumentoProfesional.objects") as documentos,
                    patch("profesionales.views_documentos_carga.default_storage") as almacenamiento,
                ):
                    perfiles.select_for_update.return_value.get.return_value = perfil
                    pendientes = solicitudes.select_for_update.return_value.filter.return_value
                    pendientes.order_by.return_value.first.return_value = solicitud
                    revision = revisiones.select_for_update.return_value.select_related.return_value.filter
                    revision.return_value.first.return_value = SimpleNamespace(
                        estado_revision=estado, id_documento=documento,
                    )
                    respuesta = SubirDocumentoProfesionalView().post(peticion)

                self.assertEqual(respuesta.status_code, 409)
                self.assertIn(mensaje, respuesta.data["mensaje"])
                almacenamiento.save.assert_not_called()
                documentos.create.assert_not_called()
                revisiones.create.assert_not_called()
