"""Modela expedientes, alternativas y eventos de reagendamiento bilateral."""

from django.db import models
from django.db.models import Q


ESTADOS_ABIERTOS = (
    "PENDIENTE_ADMIN",
    "PENDIENTE_PROFESIONAL",
    "ESPERANDO_NUEVO_BLOQUE",
    "PENDIENTE_ORGANIZACION",
    "ESPERANDO_SELECCION",
    "LISTO_CONFIRMAR",
)


class SolicitudReagendamiento(models.Model):
    """Conserva el expediente, autorizaciones, política y evidencia del cambio.

    Attributes:
        id: Clave primaria del expediente que agrupa alternativas y eventos de ambas
            partes.
        prestacion_id: Identificador de la prestación. La restricción condicional permite
            un solo expediente abierto por prestación.
        solicitud_id: Identificador de la solicitud cuya reserva se examina al aplicar el
            cambio.
        profesional_id: Identificador del titular autorizado para intervenir en el
            expediente.
        bloque_original_id: Franja de partida que se contrasta con la reserva vigente
            antes de efectuar el cambio.
        bloque_propuesto_id: Alternativa seleccionada, si la hay. Proponerla no desplaza
            por sí solo la reserva original.
        iniciador: Actor que planteó el cambio y determina qué parte debe responder.
        estado: Fase del trámite. Los estados incluidos en ESTADOS_ABIERTOS mantienen la
            exclusión de solicitudes simultáneas.
        organizacion_autorizo_cambio: Registra el consentimiento de la organización para
            el cambio planteado.
        profesional_confirmo_bloque: Indica si el titular confirmó el bloque propuesto,
            independientemente de la autorización empresarial.
        politica_version: Versión de la política asociada al trámite. LEGACY_NO_REGISTRADA
            distingue antecedentes sin versión registrada.
        politica_aceptada_en: Instante de aceptación de la política, si consta en el
            expediente.
        evidencia_sha256: Huella del respaldo aportado que permite contrastar la
            integridad del contenido privado.
        fecha_creacion: Instante de apertura del expediente, independiente del horario de
            la reunión.
        fecha_actualizacion: Marca de la última modificación del expediente. Los eventos
            conservan por separado el momento de cada actuación.
    """

    # Se declara explícitamente para conservar el estado de la migración 0001.
    id = models.BigAutoField(primary_key=True)
    prestacion_id = models.BigIntegerField(db_index=True)
    solicitud_id = models.BigIntegerField(db_index=True)
    profesional_id = models.BigIntegerField(db_index=True)
    bloque_original_id = models.BigIntegerField()
    bloque_propuesto_id = models.BigIntegerField(null=True, blank=True)
    iniciador = models.CharField(max_length=20, default="ORGANIZACION", db_index=True)
    motivo_organizacion = models.TextField(blank=True, default="")
    motivo_profesional = models.TextField(blank=True)
    estado = models.CharField(max_length=40, default="PENDIENTE_ADMIN", db_index=True)
    requiere_confirmacion_organizacion = models.BooleanField(default=False)
    organizacion_autorizo_cambio = models.BooleanField(default=False)
    profesional_confirmo_bloque = models.BooleanField(default=False)
    contrapropuesta_profesional_usada = models.BooleanField(default=False)
    politica_version = models.CharField(max_length=40, default="LEGACY_NO_REGISTRADA")
    politica_actor = models.CharField(max_length=20, blank=True, default="")
    politica_aceptada_en = models.DateTimeField(null=True, blank=True)
    evidencia_nombre = models.CharField(max_length=150, null=True, blank=True)
    evidencia_mime = models.CharField(max_length=40, null=True, blank=True)
    evidencia_sha256 = models.CharField(max_length=64, null=True, blank=True)
    evidencia_contenido = models.BinaryField(null=True, blank=True)
    fecha_creacion = models.DateTimeField(auto_now_add=True)
    fecha_actualizacion = models.DateTimeField(auto_now=True)

    class Meta:
        """Vincula el modelo con `solicitud_reagendamiento` y declara sus restricciones de integridad."""

        db_table = "solicitud_reagendamiento"
        constraints = [
            models.UniqueConstraint(
                fields=["prestacion_id"],
                condition=Q(estado__in=ESTADOS_ABIERTOS),
                name="skilly_reag_una_abierta_prestacion",
            )
        ]


class AlternativaReagendamiento(models.Model):
    """Registra un bloque candidato y su snapshot dentro del expediente."""

    reagendamiento = models.ForeignKey(
        SolicitudReagendamiento,
        on_delete=models.PROTECT,
        related_name="alternativas",
    )
    bloque_id = models.BigIntegerField()
    origen = models.CharField(max_length=30)
    estado = models.CharField(max_length=25, default="HABILITADA", db_index=True)
    fecha = models.DateField(null=True, blank=True)
    hora_inicio = models.TimeField(null=True, blank=True)
    hora_fin = models.TimeField(null=True, blank=True)
    fecha_creacion = models.DateTimeField(auto_now_add=True)

    class Meta:
        """Vincula el modelo con `alternativa_reagendamiento` y declara sus restricciones de integridad."""

        db_table = "alternativa_reagendamiento"
        ordering = ["fecha_creacion", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["reagendamiento", "bloque_id"],
                name="skilly_reag_alternativa_unica",
            )
        ]


class EventoReagendamiento(models.Model):
    """Mantiene el historial auditable de actores y acciones del expediente."""

    # Se declara explícitamente para conservar el estado de la migración 0001.
    id = models.BigAutoField(primary_key=True)
    reagendamiento = models.ForeignKey(
        SolicitudReagendamiento, on_delete=models.PROTECT, related_name="eventos"
    )
    actor = models.CharField(max_length=25)
    accion = models.CharField(max_length=55)
    detalle = models.TextField()
    fecha = models.DateTimeField(auto_now_add=True)

    class Meta:
        """Establece el orden de consulta predeterminado de `evento_reagendamiento`."""

        db_table = "evento_reagendamiento"
        ordering = ["fecha", "id"]
