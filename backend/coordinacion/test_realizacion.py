"""Pruebas de la declaración, la versión de la reserva y el instante límite de la reunión."""

from datetime import date, datetime, time
from types import SimpleNamespace
from unittest.mock import patch

from django.test import SimpleTestCase

from .realizacion import ACCION, ZONA, AcreditacionSerializer, impedimento


class RealizacionTest(SimpleTestCase):
    """Aísla los invariantes de acreditación anteriores a la escritura en PostgreSQL."""
    def setUp(self):
        """Construye una reserva, una cita y una declaración coherentes para variar un dato por
        prueba.
        """
        self.datos = {
            "accion": ACCION,
            "id_reunion": 1,
            "id_reserva": 2,
            "fecha_hora": "2026-12-14T09:00:00-03:00",
            "fuente": "ACTA",
            "folio": "QA-123",
            "confirmo": True,
        }
        self.prestacion = SimpleNamespace(
            pk=5, id_solicitud_id=3, id_profesional_id=4, estado="CONTRATADA"
        )
        self.reunion = SimpleNamespace(
            estado="AGENDADA",
            id_solicitud_id=3,
            id_profesional_id=4,
            fecha_hora=datetime.fromisoformat(self.datos["fecha_hora"]),
        )
        self.bloque = SimpleNamespace(
            fecha=date(2026, 12, 14),
            hora_inicio=time(9),
            hora_fin=time(10),
            estado="RESERVADA",
            id_profesional_id=4,
        )
        self.reserva = SimpleNamespace(
            estado="ACTIVA", id_solicitud_id=3, id_disponibilidad=self.bloque
        )

    def test_exige_declaracion_literal_y_referencia_sin_datos_libres(self):
        self.assertTrue(AcreditacionSerializer(data=self.datos).is_valid())
        for cambio in [
            {"confirmo": False},
            {"confirmo": "true"},
            {"confirmo": 1},
            {"fuente": "OTRA"},
            {"folio": 1234},
            {"folio": "a@b.cl"},
            {"folio": " "},
            {"folio": "x" * 49},
            {"id_usuario": 27},
            {"fecha_registro": self.datos["fecha_hora"]},
            {"estado": "REALIZADA"},
        ]:
            with self.subTest(cambio=cambio):
                self.assertFalse(AcreditacionSerializer(data={**self.datos, **cambio}).is_valid())

    def test_rechaza_version_y_relaciones_incompatibles(self):
        for registro, atributo, valor in [
            (self.bloque, "id_profesional_id", 99),
            (self.reunion, "id_profesional_id", 99),
            (self.bloque, "hora_inicio", time(8)),
            (self.bloque, "estado", "DISPONIBLE"),
            (self.reserva, "id_solicitud_id", 99),
            (self.reunion, "id_solicitud_id", 99),
        ]:
            with self.subTest(atributo=atributo), patch.object(registro, atributo, valor):
                self.assertIn("no coinciden", impedimento(self.prestacion, self.reunion, self.reserva))

    def test_no_se_acredita_fuera_de_la_contratacion_o_sin_cita_vigente(self):
        for estado in ["FINALIZADA", "CANCELADA", "POSTERGADA", "PENDIENTE_CONTRATACION"]:
            with patch.object(self.prestacion, "estado", estado):
                self.assertTrue(impedimento(self.prestacion, self.reunion, self.reserva))
        for estado in ["REALIZADA", "POSTERGADA", "CANCELADA"]:
            with patch.object(self.reunion, "estado", estado):
                self.assertTrue(impedimento(self.prestacion, self.reunion, self.reserva))
        self.assertTrue(impedimento(self.prestacion, self.reunion, None))

    @patch("coordinacion.realizacion.ahora_funcional")
    def test_durante_la_reunion_aun_no_hay_confirmacion(self, ahora):
        ahora.return_value = datetime(2026, 12, 14, 9, 59, 59, tzinfo=ZONA)
        self.assertIn("terminar el bloque", impedimento(self.prestacion, self.reunion, self.reserva))
        self.assertEqual(self.reunion.estado, "AGENDADA")
