"""Verifica el aislamiento local de ES4 y la conservación del tiempo real."""

from datetime import datetime, timezone
from unittest.mock import patch

from django.core.exceptions import ImproperlyConfigured
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase, override_settings

from config.reloj_demo import ahora_funcional, restricciones_temporales_activas, verificar_entorno
from pagos.webpay_empresa_e3 import ambiente_disponible


class ModoDemostracionTests(SimpleTestCase):
    """Separa la política de horarios de la fuente de tiempo y de los parámetros de la petición."""
    def test_hora_real_con_ambas_politicas(self):
        instante = datetime(2026, 12, 2, 12, tzinfo=timezone.utc)
        for activo in (False, True):
            with self.subTest(activo=activo), override_settings(SKILLY_DEMO_MODE=activo), patch(
                "config.reloj_demo.timezone.now", return_value=instante
            ):
                self.assertEqual(ahora_funcional(), instante)
                self.assertEqual(restricciones_temporales_activas(), not activo)

    @override_settings(SKILLY_DEMO_MODE=True, DEBUG=True, ALLOWED_HOSTS=["127.0.0.2"])
    def test_demo_local_de_solo_lectura_sin_archivo_con_webpay_de_integracion(self):
        ruta = "/api/demo/estado/"
        host = {"HTTP_HOST": "127.0.0.2"}
        self.assertEqual(self.client.get(ruta, **host).json(), {"activo": True})
        self.assertEqual(self.client.get(ruta, REMOTE_ADDR="192.0.2.1", **host).status_code, 403)
        self.assertEqual(self.client.get(ruta, HTTP_ORIGIN="https://example.test", **host).status_code, 403)
        self.assertEqual(self.client.post(ruta, **host).status_code, 405)
        self.assertTrue(ambiente_disponible())
        with self.assertRaises(CommandError):
            call_command("reloj_demo", "avanzar", minutos=1)

    @override_settings(SKILLY_DEMO_MODE=False, DEBUG=True)
    def test_normal_no_se_activa_por_parametro(self):
        self.assertEqual(self.client.get("/api/demo/estado/?activo=true").json(), {"activo": False})
        self.assertTrue(ambiente_disponible())

    def test_activacion_rechaza_configuraciones_no_locales(self):
        local = "http://127.0.0.2:57744"
        for debug, hosts, origen in (
            (False, ["127.0.0.2"], local),
            (True, ["*"], local),
            (True, ["127.0.0.2"], "https://example.test"),
        ):
            with self.subTest(debug=debug, hosts=hosts, origen=origen), self.assertRaises(ImproperlyConfigured):
                verificar_entorno(debug, hosts, origen)
