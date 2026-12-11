"""Contrasta respuestas de consulta sin contactar al proveedor ni persistir pagos."""
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import Mock, patch
from django.test import SimpleTestCase
from . import webpay_empresa_e3 as webpay


class ConsultaWebpayTests(SimpleTestCase):
    """Comprueba que un intento inicializado solo pueda descartarse con datos concluyentes."""
    def setUp(self):
        """Aísla la identidad de orden y sesión para ensayar las respuestas del proveedor sin
        tráfico externo.
        """
        identidad = patch.object(webpay, "datos_intento", return_value=("SKWE331", "SKSE331", ""))
        identidad.start()
        self.addCleanup(identidad.stop)
        self.pago = SimpleNamespace(pk=31, moneda='CLP', monto_total=Decimal('300000.00'),
                                   estado_pago=webpay.PENDIENTE, fecha_pago=None, fecha_retencion=None, fecha_liberacion=None, save=Mock())
        self.respuesta = dict(amount=300000, buy_order=webpay.orden_pago(31),
                              session_id=webpay.sesion_pago(31), status='INITIALIZED')

    def test_inicializado_no_es_un_resultado_economico(self):
        self.assertEqual(webpay.aplicar_respuesta(self.pago, self.respuesta), 'pendiente')
        self.pago.save.assert_not_called()

    @patch.object(webpay, 'registrar_evento_trazabilidad')
    @patch.object(webpay, 'HistorialEstadoPago')
    def test_identidad_incompatible_bloquea_reintento(self, historial, evento):
        self.respuesta.update(status='FAILED', response_code=-1, buy_order='otra')
        self.assertEqual(webpay.aplicar_respuesta(self.pago, self.respuesta), 'revision')
        self.assertEqual(self.pago.estado_pago, webpay.REVISION)
        historial.objects.create.assert_called_once()
        evento.assert_called_once()

    @patch.object(webpay, 'registrar_evento_trazabilidad')
    @patch.object(webpay, 'HistorialEstadoPago')
    def test_fallo_verificado_se_registra_una_vez(self, historial, evento):
        self.respuesta.update(status='FAILED', response_code=-1)
        self.assertEqual(webpay.aplicar_respuesta(self.pago, self.respuesta), 'no_aprobado')
        self.assertEqual(self.pago.estado_pago, webpay.RECHAZADO)
        historial.objects.create.assert_called_once()
        evento.assert_called_once()


    def test_vigencia_integracion_se_contrasta_con_respuesta_oficial(self):
        from datetime import timedelta
        from django.utils import timezone
        self.respuesta['transaction_date'] = timezone.now().isoformat()
        self.assertEqual(webpay.aplicar_respuesta(self.pago, self.respuesta), 'continuar')
        self.respuesta['transaction_date'] = (timezone.now() - timedelta(hours=1)).isoformat()
        self.assertEqual(webpay.aplicar_respuesta(self.pago, self.respuesta), 'pendiente')
        self.respuesta['response_code'] = -2
        self.assertEqual(webpay.recuperacion_inicializada(self.pago, self.respuesta, True), 'caducado')
        self.respuesta['authorization_code'] = 'potencial'
        self.assertEqual(webpay.recuperacion_inicializada(self.pago, self.respuesta, True), 'revision')
        self.pago.save.assert_not_called()
