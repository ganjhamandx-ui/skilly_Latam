"""Regresión de la disponibilidad civil en America/Santiago."""

from datetime import datetime, time
from types import SimpleNamespace
from unittest.mock import patch

from django.test import SimpleTestCase, override_settings

from .serializers import GuardarDisponibilidadProfesionalSerializer


@override_settings(SKILLY_DEMO_MODE=False, TIME_ZONE="America/Santiago")
class HorarioRealTests(SimpleTestCase):
    """Verifica los límites horarios locales en invierno, verano y edición parcial."""
    def validar(self, instante, inicio, fecha=None):
        """Valida una disponibilidad frente a un instante controlado.

        Args:
            instante (str): Instante ISO con zona de referencia.
            inicio (str): Inicio que se intenta registrar.
            fecha (str o None): Fecha ISO alternativa para el bloque.

        Returns:
            dict: Errores del serializer de disponibilidad.
        """
        fecha = fecha or instante[:10]
        datos = {"fecha": fecha, "hora_inicio": inicio, "hora_fin": "23:59"}
        with patch("config.reloj_demo.ahora_funcional", return_value=datetime.fromisoformat(instante)):
            entrada = GuardarDisponibilidadProfesionalSerializer(data=datos)
            entrada.is_valid()
            return entrada.errors

    def test_inicio_exacto_o_pasado_en_verano(self):
        for hora in ("08:59", "09:00"):
            self.assertIn("hora_inicio", self.validar("2026-12-11T12:00:00Z", hora))
        self.assertEqual(self.validar("2026-12-11T12:00:00Z", "09:01"), {})

    def test_invierno(self):
        self.assertIn("hora_inicio", self.validar("2026-07-12T12:00:00Z", "08:00"))
        self.assertEqual(self.validar("2026-07-12T12:00:00Z", "08:01"), {})

    def test_a_medianoche_utc_aun_es_el_dia_anterior_en_chile(self):
        self.assertEqual(self.validar("2026-12-11T01:30:00Z", "22:31", "2026-12-10"), {})
        self.assertIn("fecha", self.validar("2026-12-11T01:30:00Z", "22:31", "2026-12-09"))

    def test_edicion_parcial_comprueba_inicio_existente(self):
        instante = datetime.fromisoformat("2026-12-11T12:00:00Z")
        bloque = SimpleNamespace(fecha=instante.date(), hora_inicio=time(8), hora_fin=time(9))
        with patch("config.reloj_demo.ahora_funcional", return_value=instante):
            entrada = GuardarDisponibilidadProfesionalSerializer(
                data={"hora_fin": "10:30"},
                partial=True,
                context={"bloque_actual": bloque},
            )
            self.assertFalse(entrada.is_valid())
            self.assertIn("hora_inicio", entrada.errors)
