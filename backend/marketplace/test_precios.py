"""Contrasta formatos de precio, precisiones por moneda y restricciones del proveedor."""

from django.test import SimpleTestCase
from rest_framework.exceptions import ValidationError

from marketplace.serializers import ActualizarPropuestaServicioSerializer, normalizar_precio


class PrecioServicioTests(SimpleTestCase):
    """Verifica la compatibilidad del precio histórico y la entrada separada de importe y moneda."""
    def test_precio_canonico_y_contrato_anterior(self):
        self.assertEqual(normalizar_precio("140000clp"), "140000 CLP")
        for monto, moneda, esperado in (
            ("150000", "CLP", "150000 CLP"),
            ("1500.50", "USD", "1500.50 USD"),
            ("2000", "EUR", "2000.00 EUR"),
        ):
            entrada = ActualizarPropuestaServicioSerializer(data={"importe": monto, "moneda": moneda}, partial=True)
            self.assertTrue(entrada.is_valid(), entrada.errors)
            self.assertEqual(entrada.validated_data["referencia_precio"], esperado)

    def test_rechaza_precios_invalidos(self):
        for precio in ("-1 USD", "0 CLP", "1.5 CLP", "1.001 EUR", "1 BTC", "10000000000 USD", "1,50 USD"):
            with self.subTest(precio=precio), self.assertRaises(ValidationError):
                normalizar_precio(precio)

    def test_rechaza_moneda_contradictoria(self):
        for entrada in ({"importe": "2"}, {"moneda": "USD"}, {"importe": "1", "moneda": "USD", "referencia_precio": "1 EUR"}):
            self.assertFalse(ActualizarPropuestaServicioSerializer(data=entrada, partial=True).is_valid())

    def test_webpay_rechaza_moneda_extranjera_antes_de_crear_una_transaccion(self):
        from types import SimpleNamespace
        from pagos.webpay_empresa_e3 import contexto_pago

        for precio in ("1500.50 USD", "2000.00 EUR"):
            servicio = SimpleNamespace(id_profesional_id=1, referencia_precio="140000 CLP")
            solicitud = SimpleNamespace(id_servicio=servicio, referencia_presupuesto=precio)
            prestacion = SimpleNamespace(id_solicitud=solicitud, id_profesional_id=1,
                                         estado="PENDIENTE_CONTRATACION", condiciones_comunicadas="Aceptadas")
            with self.subTest(precio=precio), self.assertRaisesRegex(ValueError, "pesos chilenos"):
                contexto_pago(prestacion)

    def test_cargo_porcentual_respeta_la_precision_de_la_moneda(self):
        from decimal import Decimal
        from seguimiento.politica_liquidacion_cancelacion_e3 import proyectar_liquidacion
        from seguimiento.politica_liquidacion_final_e3 import calcular_liquidacion

        for moneda, cargo in (("CLP", "3"), ("USD", "2.50"), ("EUR", "2.50")):
            criterios = dict(moneda=moneda, porcentaje=10, origen="ORGANIZACION", decision="INJUSTIFICADA")
            propuesta = proyectar_liquidacion(monto_total=25, monto_trabajo=0, **criterios)
            resultado = calcular_liquidacion(total=25, trabajo=0, cargo_solicitado=cargo, aceptacion_previa=True, **criterios)
            self.assertEqual(propuesta["cargo_teorico"], Decimal(cargo))
            self.assertEqual(resultado["cargo_maximo"], Decimal(cargo))
