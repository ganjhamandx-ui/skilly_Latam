"""Modela asignaciones, prestaciones, reservas y reuniones coordinadas."""

from django.db import models

from acceso.models import Usuario
from profesionales.models import Profesional
from solicitudes.models import SolicitudServicio


class SolicitudProfesional(models.Model):
    """Asocia una solicitud y un profesional mediante una clave primaria compuesta.

    Conserva tipo, estado y fecha de la propuesta. La aceptación de esta relación
    no crea por sí misma una prestación ni confirma el pago.

    Attributes:
        pk: Clave compuesta por los identificadores de la solicitud y del profesional. El
            mismo par identifica una única asociación.
        id_solicitud: Expediente cuya decisión se tramita a través del vínculo.
        id_profesional: Perfil asociado. En una solicitud directa corresponde al titular
            de la oferta.
        tipo_asociacion: La marca DIRECTA identifica al titular del servicio. El índice
            parcial permite como máximo un vínculo directo por solicitud y conserva las
            asociaciones históricas.
        estado: Decisión del profesional sobre el vínculo. RECHAZADO se conserva tanto
            antes como después de comunicar el rechazo a la organización.
        decision_directa: Registro JSON opcional por acción. Cada entrada guarda sus
            datos, el autor cuando existe, la fecha funcional y la fecha real de registro.
        fecha_asociacion: Momento en que se estableció el vínculo, independiente de la
            fecha en que respondió el profesional.
    """
    pk = models.CompositePrimaryKey(
        "id_solicitud",
        "id_profesional",
    )

    id_solicitud = models.ForeignKey(
        SolicitudServicio,
        models.DO_NOTHING,
        db_column="id_solicitud",
    )

    id_profesional = models.ForeignKey(
        Profesional,
        models.DO_NOTHING,
        db_column="id_profesional",
    )

    tipo_asociacion = models.CharField(
        max_length=30,
        blank=True,
        null=True,
    )

    estado = models.CharField(
        max_length=30
    )

    decision_directa = models.JSONField(null=True)
    fecha_asociacion = models.DateTimeField()

    class Meta:
        """Vincula el modelo con la tabla SQL preexistente `solicitud_profesional`."""

        managed = False
        db_table = "solicitud_profesional"


class AsignacionSolicitud(models.Model):
    """Registra la responsabilidad de un usuario interno sobre una solicitud.

    La vigencia exige estado ACTIVA y fecha_fin nula. Este modelo no declara una
    restricción de responsable único; las operaciones serializan la asignación
    bloqueando la solicitud en la tabla preexistente.
    """
    id_asignacion = models.BigAutoField(
        primary_key=True
    )

    id_solicitud = models.ForeignKey(
        SolicitudServicio,
        models.DO_NOTHING,
        db_column="id_solicitud",
    )

    id_usuario_skilly = models.ForeignKey(
        Usuario,
        models.DO_NOTHING,
        db_column="id_usuario_skilly",
    )

    tipo_asignacion = models.CharField(
        max_length=30
    )

    fecha_asignacion = models.DateTimeField()

    fecha_fin = models.DateTimeField(
        blank=True,
        null=True,
    )

    estado = models.CharField(
        max_length=30
    )

    class Meta:
        """Vincula el modelo con la tabla SQL preexistente `asignacion_solicitud`."""

        managed = False
        db_table = "asignacion_solicitud"


class CoordinacionSolicitud(models.Model):
    """Conserva cada gestión administrativa, su responsable y el estado resultante.

    Es un historial de la solicitud; no sustituye los estados actuales de reserva,
    reunión o prestación ni los eventos generales de trazabilidad.
    """
    id_coordinacion = models.BigAutoField(
        primary_key=True
    )

    id_solicitud = models.ForeignKey(
        SolicitudServicio,
        models.DO_NOTHING,
        db_column="id_solicitud",
    )

    id_usuario_skilly = models.ForeignKey(
        Usuario,
        models.DO_NOTHING,
        db_column="id_usuario_skilly",
    )

    tipo = models.CharField(
        max_length=40
    )

    detalle = models.TextField(
        blank=True,
        null=True,
    )

    estado_resultante = models.CharField(
        max_length=30,
        blank=True,
        null=True,
    )

    fecha_registro = models.DateTimeField()

    class Meta:
        """Vincula el modelo con la tabla SQL preexistente `coordinacion_solicitud`."""

        managed = False
        db_table = "coordinacion_solicitud"


class ReunionSolicitud(models.Model):
    """Vincula una reunión fechada con solicitud, profesional y responsable opcional.

    Las operaciones de agenda mantienen coherencia con el bloque reservado y
    preservan la fecha histórica cuando cancelan o postergan sin nuevo horario.

    Attributes:
        id_reunion: Clave primaria de la cita que se contrasta con la reserva y el horario
            al confirmar su realización.
        id_solicitud: Expediente a través del cual se localizan la prestación y la reserva
            vigente.
        id_profesional: Participante que debe coincidir con el titular de la prestación y
            del bloque reservado.
        id_usuario_skilly: Responsable opcional del agendamiento. La acreditación conserva
            a su propio autor en el evento y el movimiento de coordinación.
        fecha_hora: Inicio programado de la cita. Se vuelve a comparar al acreditar para
            detectar cambios posteriores a la consulta.
        estado: AGENDADA identifica una cita prevista. El fin del bloque por sí solo no la
            convierte en REALIZADA.
    """
    id_reunion = models.BigAutoField(
        primary_key=True
    )

    id_solicitud = models.ForeignKey(
        SolicitudServicio,
        models.DO_NOTHING,
        db_column="id_solicitud",
    )

    id_profesional = models.ForeignKey(
        Profesional,
        models.DO_NOTHING,
        db_column="id_profesional",
    )

    id_usuario_skilly = models.ForeignKey(
        Usuario,
        models.DO_NOTHING,
        db_column="id_usuario_skilly",
        blank=True,
        null=True,
    )

    fecha_hora = models.DateTimeField()

    modalidad = models.CharField(
        max_length=30,
        blank=True,
        null=True,
    )

    estado = models.CharField(
        max_length=30
    )

    enlace_reunion = models.CharField(
        max_length=255,
        blank=True,
        null=True,
    )

    class Meta:
        """Vincula el modelo con la tabla SQL preexistente `reunion_solicitud`."""

        managed = False
        db_table = "reunion_solicitud"


class PrestacionServicio(models.Model):
    """Representa la prestación única de una solicitud y su profesional asignado.

    Guarda condiciones comunicadas, estado y fechas del ciclo de contratación.
    Pagos, reservas y reuniones tienen persistencia separada; las vistas comprueban
    sus estados antes de formalizar o modificar la contratación.

    Attributes:
        id_prestacion: Clave primaria que enlaza la ejecución del servicio con sus
            entregas y su pago.
        id_solicitud: Relación uno a uno que impide preparar dos prestaciones para la
            misma solicitud.
        id_profesional: Titular encargado de ejecutar el servicio y presentar sus avances
            y entregas.
        condiciones_comunicadas: Texto contractual publicado para la organización. Su
            publicación deja pendiente la aceptación correspondiente.
        hitos_contrato: Lista JSON opcional de hitos con entregable, criterio de
            aceptación y porcentaje. La publicación valida el reparto completo cuando se
            indican hitos.
        estado: Fase contractual. PENDIENTE_CONTRATACION identifica la prestación
            preparada, CONTRATADA la formalizada y FINALIZADA la que completó su ciclo.
        fecha_confirmacion: Instante de confirmación del contrato, inicialmente sin valor
            al preparar la prestación.
        fecha_inicio: Día de inicio consignado para el servicio, si se ha definido.
        fecha_fin: Día de término consignado para el servicio, independiente del instante
            de cierre.
        fecha_cierre: Momento del cierre registrado. Puede quedar sin valor al reactivar
            una prestación.
    """
    id_prestacion = models.BigAutoField(
        primary_key=True
    )

    id_solicitud = models.OneToOneField(
        SolicitudServicio,
        models.DO_NOTHING,
        db_column="id_solicitud",
    )

    id_profesional = models.ForeignKey(
        Profesional,
        models.DO_NOTHING,
        db_column="id_profesional",
    )

    hitos_contrato = models.JSONField(null=True)
    condiciones_comunicadas = models.TextField(
        blank=True,
        null=True,
    )

    estado = models.CharField(
        max_length=30
    )

    fecha_confirmacion = models.DateTimeField(
        blank=True,
        null=True,
    )

    fecha_inicio = models.DateField(
        blank=True,
        null=True,
    )

    fecha_fin = models.DateField(
        blank=True,
        null=True,
    )

    fecha_cierre = models.DateTimeField(
        blank=True,
        null=True,
    )

    class Meta:
        """Vincula el modelo con la tabla SQL preexistente `prestacion_servicio`."""

        managed = False
        db_table = "prestacion_servicio"
