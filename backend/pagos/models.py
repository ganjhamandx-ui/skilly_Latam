"""Mapea pagos, cambios de estado y solicitudes de reversa en tablas SQL existentes.

Los comprobantes se referencian por ruta y los abonos profesionales se registran
en su módulo propio. Estos modelos no ejecutan operaciones bancarias.
"""

from django.db import models

from acceso.models import Usuario
from coordinacion.models import PrestacionServicio


class Pago(models.Model):
    """Conserva una operación económica única por prestación y su desglose histórico.

    Total, comisión aplicada y neto se fijan al iniciar el pago; los estados de
    pago y verificación se controlan por separado. La ruta del comprobante y la
    referencia del proveedor requieren representaciones con permisos adecuados.

    Attributes:
        id_pago: Clave primaria a la que se vinculan los cambios de estado, las reversas y
            el abono al profesional.
        id_prestacion: Relación uno a uno que identifica la prestación a la que se imputa
            la operación.
        monto_total: Importe bruto de la operación sobre el que se determina la comisión.
        moneda: Unidad monetaria común a los importes del desglose registrado.
        porcentaje_comision_aplicado: Tasa conservada con el pago para que un cambio de
            configuración no altere el cálculo histórico.
        monto_comision: Importe de la comisión calculada al iniciar la operación.
        monto_neto_profesional: Parte del total que corresponde al profesional tras
            descontar la comisión, antes de considerar una eventual reversa.
        estado_pago: Situación de los fondos. RETENIDO mantiene el importe bajo custodia
            hasta que corresponda liberarlo o resolver su devolución.
        estado_verificacion: Resultado del control del pago. El valor VERIFICADO es
            compatible con un pago aún retenido.
        metodo_pago: Canal de la operación, del que depende el procedimiento de
            verificación.
        comprobante_transferencia: Referencia privada opcional al respaldo que se revisa
            en las transferencias.
        referencia_transaccion: Identificador o referencia de la operación externa cuando
            existe. Su presencia por sí sola no acredita autorización.
        fecha_pago: Instante registrado al confirmar el pago, pendiente mientras no se
            haya comprobado.
        fecha_retencion: Instante en que se registró la retención de los fondos.
        fecha_liberacion: Instante de liberación, sin valor mientras el pago permanezca
            retenido.
    """
    id_pago = models.BigAutoField(
        primary_key=True
    )

    id_prestacion = models.OneToOneField(
        PrestacionServicio,
        models.DO_NOTHING,
        db_column="id_prestacion",
    )

    monto_total = models.DecimalField(
        max_digits=12,
        decimal_places=2,
    )

    moneda = models.CharField(
        max_length=10
    )

    porcentaje_comision_aplicado = models.DecimalField(
        max_digits=7,
        decimal_places=4,
    )

    monto_comision = models.DecimalField(
        max_digits=12,
        decimal_places=2,
    )

    monto_neto_profesional = models.DecimalField(
        max_digits=12,
        decimal_places=2,
    )

    estado_pago = models.CharField(
        max_length=30
    )

    metodo_pago = models.CharField(
        max_length=30
    )

    proveedor_pago = models.CharField(
        max_length=50,
        blank=True,
        null=True,
    )

    estado_verificacion = models.CharField(
        max_length=30,
        blank=True,
        null=True,
    )

    comprobante_transferencia = models.CharField(
        max_length=255,
        blank=True,
        null=True,
    )

    fecha_pago = models.DateTimeField(
        blank=True,
        null=True,
    )

    fecha_retencion = models.DateTimeField(
        blank=True,
        null=True,
    )

    fecha_liberacion = models.DateTimeField(
        blank=True,
        null=True,
    )

    referencia_transaccion = models.CharField(
        max_length=255,
        blank=True,
        null=True,
    )

    class Meta:
        """Vincula el modelo con la tabla SQL preexistente `pago`."""

        managed = False
        db_table = "pago"


class HistorialEstadoPago(models.Model):
    """Registra transiciones del pago con fecha, observación y autor opcional.

    El autor puede ser nulo en eventos empresariales o callbacks del proveedor.
    """
    id_historial_pago = models.BigAutoField(
        primary_key=True
    )

    id_pago = models.ForeignKey(
        Pago,
        models.DO_NOTHING,
        db_column="id_pago",
    )

    id_usuario_skilly = models.ForeignKey(
        Usuario,
        models.DO_NOTHING,
        db_column="id_usuario_skilly",
        blank=True,
        null=True,
    )

    estado_anterior = models.CharField(
        max_length=30,
        blank=True,
        null=True,
    )

    estado_nuevo = models.CharField(
        max_length=30
    )

    fecha_cambio = models.DateTimeField()

    observacion = models.TextField(
        blank=True,
        null=True,
    )

    class Meta:
        """Vincula el modelo con la tabla SQL preexistente `historial_estado_pago`."""

        managed = False
        db_table = "historial_estado_pago"


class ReversaPago(models.Model):
    """Documenta una solicitud de reversa y su eventual resolución.

    Puede enlazar una resolución de reclamo y conservar monto o referencia externa
    nulos. SOLICITADA no significa devolución ejecutada; los servicios distinguen
    cierres simulados de operaciones del proveedor.
    """
    id_reversa = models.BigAutoField(
        primary_key=True
    )

    id_pago = models.ForeignKey(
        Pago,
        models.DO_NOTHING,
        db_column="id_pago",
    )

    id_usuario_skilly = models.ForeignKey(
        Usuario,
        models.DO_NOTHING,
        db_column="id_usuario_skilly",
        blank=True,
        null=True,
    )

    id_resolucion_reclamo = models.ForeignKey(
        "seguimiento.ResolucionReclamo",
        models.DO_NOTHING,
        db_column="id_resolucion_reclamo",
        blank=True,
        null=True,
    )

    monto_reversa = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        blank=True,
        null=True,
    )

    estado_reversa = models.CharField(
        max_length=30
    )

    motivo = models.TextField(
        blank=True,
        null=True,
    )

    referencia_externa = models.CharField(
        max_length=255,
        blank=True,
        null=True,
    )

    fecha_solicitud = models.DateTimeField()

    fecha_resolucion = models.DateTimeField(
        blank=True,
        null=True,
    )

    class Meta:
        """Vincula el modelo con la tabla SQL preexistente `reversa_pago`."""

        managed = False
        db_table = "reversa_pago"
