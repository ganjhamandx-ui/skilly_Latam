"""Prueba permisos y agregación de los indicadores administrativos."""

from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from django.test import SimpleTestCase
from rest_framework.test import APIRequestFactory, force_authenticate

from .views import PanelIndicadoresView


class PanelIndicadoresTest(SimpleTestCase):
    """Contrasta el resumen de las bandejas para sesiones con distintos roles."""
    def consultar(self, query="", rol=None):
        """Invoca el panel con los parámetros y la identidad del caso.

        Args:
            query (str): Consulta opcional de la URL.
            rol (str o None): Rol simulado para la solicitud.

        Returns:
            Response: Respuesta de la vista de indicadores.
        """
        peticion = APIRequestFactory().get(f"/api/backoffice/indicadores/{query}")
        peticion.session = {}
        if rol:
            force_authenticate(peticion, user=SimpleNamespace(estado="ACTIVO", rol=rol))
        return PanelIndicadoresView.as_view()(peticion)

    def test_solo_administracion_puede_consultar_el_resumen(self):
        self.assertIn(self.consultar("?resumen=1").status_code, (401, 403))
        self.assertEqual(self.consultar("?resumen=1", "PROFESIONAL").status_code, 403)

    def test_bandejas_reales_y_formato_compacto_sin_desglose(self):
        reemplazos = {clave: MagicMock() for clave in (
            "Profesional", "SolicitudServicio", "PrestacionServicio", "Pago",
            "SolicitudValidacion", "Servicio", "ExpedienteCancelacion",
        )}
        for modelo in reemplazos.values():
            modelo.objects.filter.return_value.count.return_value = 1
            modelo.objects.values.return_value.annotate.return_value.order_by.return_value = []
        pagos = reemplazos["Pago"].objects
        pagos.values.return_value.annotate.return_value.order_by.return_value = [
            {"estado_pago": "RETENIDO", "moneda": "CLP", "cantidad": 1, "suma_total": Decimal("75000.50"),
             "suma_comision": Decimal("1000"), "suma_neto": Decimal("74000.50")},
            {"estado_pago": "RETENIDO", "moneda": "USD", "cantidad": 1, "suma_total": Decimal("1500.50"),
             "suma_comision": Decimal("150.05"), "suma_neto": Decimal("1350.45")},
        ]
        with patch.multiple("backoffice.views", **reemplazos):
            compacto = self.consultar("?resumen=1", "ADMIN_SKILLY")
            pagos.filter.assert_not_called()
            completo = self.consultar(rol="ADMIN_SKILLY")

        self.assertEqual(compacto.status_code, 200)
        self.assertEqual(compacto["Cache-Control"], "no-store")
        self.assertNotIn("detalle_retenciones", compacto.data)
        self.assertIn("detalle_retenciones", completo.data)
        self.assertEqual(compacto.data["indicadores"]["pagos"], 2)
        self.assertEqual(compacto.data["resumen_financiero"]["monto_retenido_clp"], "75000.50")
        self.assertEqual(compacto.data["carga_operativa"], {
            "validaciones_abiertas": 1, "propuestas_en_revision": 1, "cancelaciones_abiertas": 1,
        })
        reemplazos["SolicitudValidacion"].objects.filter.assert_called_with(estado__in=("PENDIENTE", "EN_REVISION"))
        reemplazos["Servicio"].objects.filter.assert_called_with(estado_publicacion="EN_REVISION")
        reemplazos["ExpedienteCancelacion"].objects.filter.assert_called_with(estado__in=("PENDIENTE", "EN_REVISION"))
