"""Modela perfiles, documentos, competencias y entrevistas profesionales."""

from django.db import models

from acceso.models import Usuario


class Profesional(models.Model):
    """Perfil único por usuario con datos de presentación y estado de validación final.

    Attributes:
        id_profesional: Clave primaria que identifica al titular de servicios, documentos
            y prestaciones.
        id_usuario: Cuenta vinculada uno a uno con el perfil. La autenticación y el rol
            pertenecen a esa cuenta.
        titulo_profesional: Formación declarada en el perfil. Su presencia no acredita la
            revisión de los antecedentes.
        estado_validacion: Resultado global del perfil. La aprobación documental habilita
            la etapa de entrevista y por sí sola no deja al profesional en APROBADO.
        fecha_registro: Instante de creación del perfil, independiente del alta de la
            cuenta y de la resolución de su validación.
    """
    id_profesional = models.BigAutoField(primary_key=True)

    id_usuario = models.OneToOneField(
        Usuario,
        models.DO_NOTHING,
        db_column="id_usuario",
        related_name="profesional",
    )

    nombres = models.CharField(max_length=100)
    apellidos = models.CharField(max_length=100)

    telefono = models.CharField(
        max_length=30,
        blank=True,
        null=True,
    )

    titulo_profesional = models.CharField(
        max_length=150,
        blank=True,
        null=True,
    )

    resumen = models.TextField(
        blank=True,
        null=True,
    )

    ubicacion = models.CharField(
        max_length=150,
        blank=True,
        null=True,
    )

    estado_validacion = models.CharField(max_length=30)
    fecha_registro = models.DateTimeField()

    class Meta:
        """Vincula el modelo con la tabla SQL preexistente `profesional`."""

        managed = False
        db_table = "profesional"

    def __str__(self):
        """Devuelve los nombres y apellidos como etiqueta legible del perfil."""
        return f"{self.nombres} {self.apellidos}"


class Competencia(models.Model):
    """Competencia del catálogo, con nombre único y estado de disponibilidad."""
    id_competencia = models.BigAutoField(
        primary_key=True
    )

    nombre = models.CharField(
        max_length=120,
        unique=True,
    )

    descripcion = models.CharField(
        max_length=255,
        blank=True,
        null=True,
    )

    estado = models.CharField(
        max_length=20
    )

    class Meta:
        """Vincula el modelo con la tabla SQL preexistente `competencia`."""

        managed = False
        db_table = "competencia"

    def __str__(self):
        """Devuelve el nombre de la competencia para su representación textual."""
        return self.nombre


class ProfesionalCompetencia(models.Model):
    """Relaciona un perfil con una competencia mediante una clave primaria compuesta."""
    pk = models.CompositePrimaryKey(
        "id_profesional",
        "id_competencia",
    )

    id_profesional = models.ForeignKey(
        Profesional,
        models.DO_NOTHING,
        db_column="id_profesional",
    )

    id_competencia = models.ForeignKey(
        Competencia,
        models.DO_NOTHING,
        db_column="id_competencia",
    )

    fecha_registro = models.DateTimeField()

    class Meta:
        """Vincula el modelo con la tabla SQL preexistente `profesional_competencia`."""

        managed = False
        db_table = "profesional_competencia"


class DocumentoProfesional(models.Model):
    """Conserva metadatos y referencia interna del archivo sin almacenar sus bytes.

    Attributes:
        id_documento: Clave primaria de esta carga. Al corregir un antecedente se crea
            otro documento para conservar la revisión anterior.
        id_profesional: Titular del antecedente y de las versiones que se presenten en su
            lugar.
        referencia_archivo: Localizador interno del archivo almacenado. El nombre original
            por sí solo no identifica el contenido que debe descargarse.
        visibilidad: Clasificación de acceso al archivo, independiente de la decisión de
            revisión.
        estado: Situación de esta carga. Cuando se sustituye queda REEMPLAZADO y la nueva
            carga empieza en PENDIENTE.
        fecha_carga: Instante en que se incorporó esta versión al perfil.
    """
    id_documento = models.BigAutoField(
        primary_key=True
    )

    id_profesional = models.ForeignKey(
        Profesional,
        models.DO_NOTHING,
        db_column="id_profesional",
    )

    tipo_documento = models.CharField(
        max_length=60
    )

    nombre_archivo = models.CharField(
        max_length=255
    )

    referencia_archivo = models.CharField(
        max_length=500
    )

    visibilidad = models.CharField(
        max_length=20
    )

    estado = models.CharField(
        max_length=30
    )

    fecha_carga = models.DateTimeField()

    class Meta:
        """Vincula el modelo con la tabla SQL preexistente `documento_profesional`."""

        managed = False
        db_table = "documento_profesional"

    def __str__(self):
        """Devuelve el nombre original del archivo como etiqueta del documento."""
        return self.nombre_archivo


class SolicitudValidacion(models.Model):
    """Conserva la revisión documental del perfil y sus fechas de asignación y resolución.

    Attributes:
        id_validacion: Clave primaria del expediente al que se vinculan las revisiones de
            documentos y la entrevista.
        id_profesional: Perfil cuya habilitación se evalúa en el expediente.
        id_revisor_skilly: Usuario responsable de la revisión, opcional hasta que se
            asigne el expediente.
        estado: Etapa de validación documental. APROBADA permite continuar hacia la
            entrevista sin conceder por sí sola la aprobación final del perfil.
        fecha_solicitud: Instante en que el profesional presentó los antecedentes a
            revisión.
        fecha_asignacion: Momento en que se registró la asignación al revisor, si ya se
            produjo.
        fecha_revision: Momento de la resolución documental. Se deja sin valor al volver a
            EN_REVISION.
        observacion_resultado: Comunicación global del resultado, distinta del motivo
            asociado a cada documento rechazado.
    """
    id_validacion = models.BigAutoField(
        primary_key=True
    )

    id_profesional = models.ForeignKey(
        Profesional,
        models.DO_NOTHING,
        db_column="id_profesional",
    )

    id_revisor_skilly = models.ForeignKey(
        Usuario,
        models.DO_NOTHING,
        db_column="id_revisor_skilly",
        blank=True,
        null=True,
    )

    estado = models.CharField(
        max_length=30
    )

    fecha_solicitud = models.DateTimeField()

    fecha_asignacion = models.DateTimeField(
        blank=True,
        null=True,
    )

    fecha_revision = models.DateTimeField(
        blank=True,
        null=True,
    )

    observacion_resultado = models.TextField(
        blank=True,
        null=True,
    )

    class Meta:
        """Vincula el modelo con la tabla SQL preexistente `solicitud_validacion`."""

        managed = False
        db_table = "solicitud_validacion"


class ValidacionDocumento(models.Model):
    """Registra la revisión individual de un documento dentro de una solicitud.

    Attributes:
        pk: Clave compuesta por el expediente y el documento que impide duplicar la
            revisión del mismo archivo dentro de una solicitud.
        id_validacion: Expediente al que corresponde la decisión individual.
        id_documento: Versión concreta que se revisó. La corrección se vincula mediante
            otro registro.
        estado_revision: Decisión sobre el vínculo. Una corrección deja la revisión
            anterior en REEMPLAZADA y abre otra en PENDIENTE.
        observacion: Motivo registrado al rechazar la versión. La aprobación no exige
            comentario.
    """
    pk = models.CompositePrimaryKey(
        "id_validacion",
        "id_documento",
    )

    id_validacion = models.ForeignKey(
        SolicitudValidacion,
        models.DO_NOTHING,
        db_column="id_validacion",
    )

    id_documento = models.ForeignKey(
        DocumentoProfesional,
        models.DO_NOTHING,
        db_column="id_documento",
    )

    estado_revision = models.CharField(
        max_length=30
    )

    observacion = models.TextField(
        blank=True,
        null=True,
    )

    class Meta:
        """Vincula el modelo con la tabla SQL preexistente `validacion_documento`."""

        managed = False
        db_table = "validacion_documento"


class BloqueEntrevistaValidacion(models.Model):
    """Define fecha, intervalo local, capacidad y gestor de un bloque de entrevistas."""
    id_bloque_entrevista = models.BigAutoField(
        primary_key=True
    )

    id_usuario_gestor = models.ForeignKey(
        Usuario,
        models.DO_NOTHING,
        db_column="id_usuario_gestor",
        blank=True,
        null=True,
    )

    fecha = models.DateField()
    hora_inicio = models.TimeField()
    hora_fin = models.TimeField()

    capacidad = models.IntegerField()

    estado = models.CharField(
        max_length=20
    )

    class Meta:
        """Vincula el modelo con la tabla SQL preexistente `bloque_entrevista_validacion`."""

        managed = False
        db_table = "bloque_entrevista_validacion"


class EntrevistaValidacion(models.Model):
    """Vincula una solicitud a un bloque y conserva el estado e historial de su entrevista."""
    id_entrevista = models.BigAutoField(
        primary_key=True
    )

    id_validacion = models.ForeignKey(
        SolicitudValidacion,
        models.DO_NOTHING,
        db_column="id_validacion",
    )

    id_bloque_entrevista = models.ForeignKey(
        BloqueEntrevistaValidacion,
        models.DO_NOTHING,
        db_column="id_bloque_entrevista",
    )

    estado = models.CharField(
        max_length=30
    )

    fecha_reserva = models.DateTimeField()

    observacion = models.TextField(
        blank=True,
        null=True,
    )

    class Meta:
        """Vincula el modelo con la tabla SQL preexistente `entrevista_validacion`."""

        managed = False
        db_table = "entrevista_validacion"

# Gestion de cuentas de cobro y registro separado de abonos bancarios.
class CuentaPagoProfesional(models.Model):
    """Mantiene una cuenta de cobro por perfil con el número cifrado y sus últimos dígitos."""
    id_cuenta = models.BigAutoField(primary_key=True)
    profesional = models.OneToOneField(Profesional, on_delete=models.PROTECT,
        db_column='id_profesional', related_name='cuenta_pago')
    titular = models.CharField(max_length=180)
    rut_titular = models.CharField(max_length=12)
    banco = models.CharField(max_length=120)
    tipo_cuenta = models.CharField(max_length=24)
    numero_cifrado = models.TextField()
    ultimos_digitos = models.CharField(max_length=4)
    correo = models.EmailField(max_length=254)
    fecha_actualizacion = models.DateTimeField(auto_now=True)
    fecha_creacion = models.DateTimeField(auto_now_add=True)

    class Meta:
        """Define `cuenta_pago_profesional` como tabla de persistencia del modelo."""

        db_table = 'cuenta_pago_profesional'


class AbonoPagoProfesional(models.Model):
    """Conserva un abono documental único por pago y una copia del destino usado.

    El número cifrado y el resumen no cambian al actualizar la cuenta vinculada.
    El modelo almacena la constancia; no ejecuta movimientos bancarios.
    """
    id_abono = models.BigAutoField(primary_key=True)
    pago = models.OneToOneField('pagos.Pago', on_delete=models.PROTECT,
        db_column='id_pago', related_name='abono_bancario')
    cuenta = models.ForeignKey(CuentaPagoProfesional, on_delete=models.PROTECT,
        db_column='id_cuenta')
    numero_destino_cifrado = models.TextField()
    destino_resumen = models.CharField(max_length=255)
    monto_neto = models.DecimalField(max_digits=12, decimal_places=2)
    moneda = models.CharField(max_length=10)
    referencia_abono = models.CharField(max_length=120)
    observacion = models.TextField(blank=True)
    registrado_por = models.ForeignKey(Usuario, on_delete=models.PROTECT,
        db_column='id_usuario_skilly')
    fecha_registro = models.DateTimeField(auto_now_add=True)

    class Meta:
        """Define `abono_pago_profesional` como tabla de persistencia del modelo."""

        db_table = 'abono_pago_profesional'
