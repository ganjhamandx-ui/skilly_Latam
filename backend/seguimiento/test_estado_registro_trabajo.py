"""Los registros de trabajo requieren una prestación activa."""

from contextlib import nullcontext
from types import SimpleNamespace
from unittest.mock import patch

from django.test import SimpleTestCase

from .views import EntregasPrestacionProfesionalView, SeguimientoPrestacionProfesionalView


class EstadoRegistroTrabajoTests(SimpleTestCase):
    """Contrasta el estado leído por la vista y el estado obtenido al escribir bajo bloqueo."""
    vistas = (
        (SeguimientoPrestacionProfesionalView, {"estado": "EN_PROGRESO"}),
        (EntregasPrestacionProfesionalView, {"descripcion": "Informe de prueba"}),
    )

    def verificar_rechazo(self, estado_inicial, estado_bloqueado=None):
        """Comprueba que las vistas de trabajo rechacen estados contractuales incompatibles.

        Args:
            estado_inicial (str): Estado al consultar la prestación.
            estado_bloqueado (str o None): Estado que simula un cambio concurrente antes de
                escribir.
        """
        for vista, datos in self.vistas:
            with self.subTest(vista=vista.__name__, estado_inicial=estado_inicial):
                solicitud = SimpleNamespace(user=SimpleNamespace(pk=8), data=datos)
                with (
                    patch("seguimiento.views.Profesional.objects"),
                    patch("seguimiento.views.PrestacionServicio.objects") as prestaciones,
                    patch("seguimiento.views.transaction.atomic", side_effect=nullcontext),
                    patch("seguimiento.views.AvanceServicio.objects.create") as crear_avance,
                    patch("seguimiento.views.Entrega.objects.create") as crear_entrega,
                    patch("seguimiento.views.registrar_evento_trazabilidad") as registrar_evento,
                ):
                    prestaciones.filter.return_value.first.return_value = SimpleNamespace(
                        id_prestacion=14, estado=estado_inicial,
                    )
                    filtro_bloqueado = prestaciones.select_for_update.return_value.filter
                    filtro_bloqueado.return_value.first.return_value = SimpleNamespace(
                        id_prestacion=14, estado=estado_bloqueado,
                    )
                    respuesta = vista().post(solicitud, id_prestacion=14)
                self.assertEqual(respuesta.status_code, 409)
                if estado_bloqueado is not None:
                    filtro_bloqueado.assert_called_once()
                crear_avance.assert_not_called()
                crear_entrega.assert_not_called()
                registrar_evento.assert_not_called()

    def test_bloquea_trabajo_antes_de_contratar(self):
        self.verificar_rechazo("PENDIENTE_CONTRATACION")

    def test_revalida_si_el_estado_cambio_antes_del_bloqueo(self):
        self.verificar_rechazo("CONTRATADA", "POSTERGADA")
