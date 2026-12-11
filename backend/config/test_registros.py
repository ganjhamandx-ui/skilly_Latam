"""Verifica el texto final que reciben los manejadores de Django."""

import logging

from django.test import SimpleTestCase

from .registros import FiltroRutasPrivadas


class RegistrosTests(SimpleTestCase):
    """Comprueba que las rutas privadas se oculten y las rutas públicas conserven el diagnóstico."""
    def test_rutas_de_los_seis_modulos(self):
        for ruta in (
            "solicitudes/seguimiento",
            "coordinacion/empresa",
            "seguimiento/empresa",
            "pagos/empresa",
            "retroalimentacion/empresa",
            "reagendamientos/organizacion",
        ):
            with self.subTest(ruta=ruta):
                linea = f"GET /api/{ruta}/dato-de-prueba/estado/?param=otro-dato HTTP/1.1"
                registro = logging.getLogger("django.server").makeRecord(
                    "django.server",
                    logging.INFO,
                    __file__,
                    0,
                    '"%s" %s %s',
                    (linea, 200, 128),
                    None,
                )
                FiltroRutasPrivadas().filter(registro)
                self.assertEqual(
                    registro.getMessage(),
                    f'"GET /api/{ruta}/[privado]/estado/?[privado] HTTP/1.1" 200 128',
                )

    def test_errores_y_retorno_de_pago(self):
        registro = logging.getLogger("django.request").makeRecord(
            "django.request",
            logging.WARNING,
            __file__,
            0,
            "Forbidden: %s",
            ("/api/pagos/webpay/retorno/?token_ws=ejemplo",),
            None,
        )
        FiltroRutasPrivadas().filter(registro)
        self.assertEqual(registro.getMessage(), "Forbidden: /api/pagos/webpay/retorno/?[privado]")

    def test_ruta_publica_conserva_el_diagnostico(self):
        registro = logging.makeLogRecord({"msg": "GET /api/marketplace/servicios/ HTTP/1.1"})
        FiltroRutasPrivadas().filter(registro)
        self.assertEqual(registro.getMessage(), "GET /api/marketplace/servicios/ HTTP/1.1")
