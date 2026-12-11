"""Valida publicaciones, propuestas y datos visibles del marketplace."""

from decimal import Decimal
import json
import re

from config.reloj_demo import hora_local_funcional, restricciones_temporales_activas

from rest_framework import serializers

from .models import (
    RevisionServicio,
    Servicio,
    ServicioCompetencia,
)


FORMATO_REVISION_SERVICIO = (
    "SKILLY_REVISION_SERVICIO_V1"
)


def normalizar_precio(value, permitir_vacio=True):
    """Normaliza importes positivos sin convertir divisas.

    CLP exige pesos enteros. USD y EUR se representan con dos decimales para conservar la
    precisión publicada.

    Args:
        value (str): Importe sin agrupadores, seguido del código de moneda.
        permitir_vacio (bool): Permite omitir el precio en una propuesta en preparación.

    Returns:
        str o None: Referencia canónica o None ante un vacío permitido.

    Raises:
        serializers.ValidationError: Moneda, precisión o importe inválidos.

    Examples:
        >>> normalizar_precio("12.5 usd")
        '12.50 USD'
    """
    texto = str(value or "").strip().upper()
    if not texto and permitir_vacio:
        return None
    partes = re.fullmatch(r"(0|[1-9][0-9]{0,9})(\.[0-9]{1,2})?\s*(CLP|USD|EUR)", texto)
    if not partes:
        raise serializers.ValidationError("Indica un importe positivo y una moneda admitida.")
    entero, fraccion, moneda = partes.groups()
    monto = Decimal(entero + (fraccion or ""))
    if monto <= 0 or (moneda == "CLP" and fraccion):
        raise serializers.ValidationError("El importe debe ser positivo. CLP admite solo enteros.")
    return f"{entero} CLP" if moneda == "CLP" else f"{monto:.2f} {moneda}"


class EntradaPrecioSerializer(serializers.Serializer):
    """Adapta entradas de precio separado al campo de referencia del servicio."""
    def to_internal_value(self, data):
        """Unifica el importe y la moneda antes de aplicar los validadores del serializer base.

        Args:
            data (dict): Referencia única o par de importe decimal textual y moneda.

        Returns:
            dict: Representación interna producida por el serializer padre.

        Raises:
            serializers.ValidationError: Se mezclan formatos, falta la moneda o el importe es
                inválido.
        """
        if isinstance(data, dict) and ("importe" in data or "moneda" in data):
            importe = data.get("importe")
            moneda = data.get("moneda")
            if ("referencia_precio" in data or moneda not in ("CLP", "USD", "EUR")
                    or not isinstance(importe, str)
                    or not re.fullmatch(r"[0-9]+(?:\.[0-9]{1,2})?", importe)):
                raise serializers.ValidationError({"importe": "Revisa el importe y selecciona una sola moneda."})
            data = {**data, "referencia_precio": f"{importe} {moneda}"}
        return super().to_internal_value(data)


def construir_contenido_revision_servicio(
    version_propuesta,
    resumen=None,
):
    """Codifica la versión comercial con su marcador de formato y resumen.

    Args:
        version_propuesta (dict): Datos previamente validados de la versión final.
        resumen (str | None): Texto opcional de administración, vacío por defecto.

    Returns:
        str: JSON compacto que conserva Unicode, sin validar sus campos.

    Raises:
        TypeError: Si algún valor no puede serializarse a JSON.
    """
    contenido = {
        "formato": FORMATO_REVISION_SERVICIO,
        "resumen": resumen or "",
        "version_propuesta": version_propuesta,
    }

    return json.dumps(
        contenido,
        ensure_ascii=False,
        separators=(",", ":"),
    )


def leer_contenido_revision_servicio(
    contenido_revisado,
):
    """Reconoce una revisión estructurada sin interpretar texto histórico como contrato.

    Args:
        contenido_revisado (str): Contenido persistido, normalmente JSON o texto heredado.

    Returns:
        dict | None: Objeto con formato reconocido y version_propuesta de tipo dict;
        None si está vacío, no es JSON válido o no cumple esa estructura.
        No valida los campos internos de la propuesta.
    """
    if not contenido_revisado:
        return None

    try:
        contenido = json.loads(
            contenido_revisado
        )
    except (
        TypeError,
        ValueError,
        json.JSONDecodeError,
    ):
        return None

    if not isinstance(
        contenido,
        dict,
    ):
        return None

    if (
        contenido.get("formato")
        != FORMATO_REVISION_SERVICIO
    ):
        return None

    version_propuesta = contenido.get(
        "version_propuesta"
    )

    if not isinstance(
        version_propuesta,
        dict,
    ):
        return None

    return contenido


def extraer_version_propuesta_revision(
    contenido_revisado,
):
    """Extrae la versión final de un contenido reconocido.

    Args:
        contenido_revisado (str): Contenido persistido de la revisión.

    Returns:
        dict | None: Versión propuesta sin validar su contenido comercial;
        None si no se reconoce el formato.
    """
    contenido = leer_contenido_revision_servicio(
        contenido_revisado
    )

    if contenido is None:
        return None

    return contenido.get(
        "version_propuesta"
    )


class CrearPropuestaServicioSerializer(
    EntradaPrecioSerializer
):
    """Valida la propuesta inicial; permite omitir precio y competencias."""
    nombre = serializers.CharField(
        max_length=150,
        allow_blank=False,
        trim_whitespace=True,
    )

    descripcion = serializers.CharField(
        allow_blank=False,
        trim_whitespace=True,
    )

    id_categoria = serializers.IntegerField(
        min_value=1
    )

    ids_competencias = serializers.ListField(
        child=serializers.IntegerField(
            min_value=1
        ),
        required=False,
        default=list,
    )

    modalidad = serializers.CharField(
        max_length=30,
        required=False,
        allow_blank=True,
        allow_null=True,
    )

    alcance = serializers.CharField(
        required=False,
        allow_blank=True,
        allow_null=True,
    )

    referencia_precio = serializers.CharField(
        max_length=120,
        required=False,
        allow_blank=True,
        allow_null=True,
    )

    def validate_ids_competencias(
        self,
        value,
    ):
        """Conserva una sola referencia a cada competencia de la propuesta nueva.

        Args:
            value (list[int]): Selección de competencias del titular.

        Returns:
            list[int]: Identificadores en orden de primera aparición.
        """
        return list(
            dict.fromkeys(value)
        )

    def validate_referencia_precio(
        self,
        value,
    ):
        """Acepta una referencia de precio opcional al crear la propuesta.

        Args:
            value (str): Importe y moneda CLP, USD o EUR.

        Returns:
            str o None: Precio canónico o ausencia de importe.

        Raises:
            serializers.ValidationError: El precio informado no cumple las reglas de su moneda.
        """
        return normalizar_precio(
            value,
            permitir_vacio=True,
        )


class ActualizarPropuestaServicioSerializer(
    EntradaPrecioSerializer
):
    """Valida campos opcionales de edición y exige al menos un cambio reconocido."""
    nombre = serializers.CharField(
        max_length=150,
        required=False,
        allow_blank=False,
        trim_whitespace=True,
    )

    descripcion = serializers.CharField(
        required=False,
        allow_blank=False,
        trim_whitespace=True,
    )

    id_categoria = serializers.IntegerField(
        min_value=1,
        required=False,
    )

    ids_competencias = serializers.ListField(
        child=serializers.IntegerField(
            min_value=1
        ),
        required=False,
    )

    modalidad = serializers.CharField(
        max_length=30,
        required=False,
        allow_blank=True,
        allow_null=True,
    )

    alcance = serializers.CharField(
        required=False,
        allow_blank=True,
        allow_null=True,
    )

    referencia_precio = serializers.CharField(
        max_length=120,
        required=False,
        allow_blank=True,
        allow_null=True,
    )

    def validate_ids_competencias(
        self,
        value,
    ):
        """Conserva el orden de selección al eliminar repeticiones durante la edición.

        Args:
            value (list[int]): Identificadores enviados por el profesional.

        Returns:
            list[int]: Selección sin duplicados.
        """
        return list(
            dict.fromkeys(value)
        )

    def validate_referencia_precio(
        self,
        value,
    ):
        """Normaliza el precio opcional de una actualización de la propuesta.

        Args:
            value (str): Importe con su moneda de publicación.

        Returns:
            str o None: Importe y divisa normalizados o None si se deja vacío.

        Raises:
            serializers.ValidationError: Formato, moneda o precisión inválidos.
        """
        return normalizar_precio(
            value,
            permitir_vacio=True,
        )

    def validate(self, attrs):
        """Rechaza una edición sin campos reconocidos.

        Args:
            attrs (dict): Campos de edición validados por DRF.

        Returns:
            dict: Mismos campos recibidos, sin completar valores desde el modelo.

        Raises:
            serializers.ValidationError: Si el diccionario está vacío.
        """
        if not attrs:
            raise serializers.ValidationError(
                "Debe indicar al menos un campo "
                "para actualizar."
            )

        return attrs


class VersionPropuestaServicioSerializer(
    EntradaPrecioSerializer
):
    """Valida la versión final con precio obligatorio.

    Las vistas comprueban la existencia de categoría y competencias; los campos
    IntegerField solo validan la forma y el rango de sus identificadores.
    """
    nombre = serializers.CharField(
        max_length=150,
        allow_blank=False,
        trim_whitespace=True,
    )

    descripcion = serializers.CharField(
        allow_blank=False,
        trim_whitespace=True,
    )

    id_categoria = serializers.IntegerField(
        min_value=1
    )

    ids_competencias = serializers.ListField(
        child=serializers.IntegerField(
            min_value=1
        ),
        required=False,
        default=list,
    )

    modalidad = serializers.CharField(
        max_length=30,
        required=False,
        allow_blank=True,
        allow_null=True,
    )

    alcance = serializers.CharField(
        required=False,
        allow_blank=True,
        allow_null=True,
    )

    referencia_precio = serializers.CharField(
        max_length=120,
        allow_blank=False,
        allow_null=False,
    )

    def validate_ids_competencias(
        self,
        value,
    ):
        """Elimina repeticiones de la lista de competencias de la versión comercial.

        Args:
            value (list[int]): Identificadores de la versión presentada.

        Returns:
            list[int]: Identificadores únicos en el orden recibido.
        """
        return list(
            dict.fromkeys(value)
        )

    def validate_referencia_precio(
        self,
        value,
    ):
        """Exige un precio positivo antes de aceptar la versión de la propuesta.

        Args:
            value (str): Importe y código CLP, USD o EUR.

        Returns:
            str: Precio expresado en su moneda de origen.

        Raises:
            serializers.ValidationError: Precio ausente o incompatible con las reglas de la
                moneda.
        """
        return normalizar_precio(
            value,
            permitir_vacio=False,
        )


class RevisarPropuestaServicioSerializer(
    serializers.Serializer
):
    """Distingue devolución para correcciones de versión final para aprobación profesional."""
    DECISION_APROBAR = (
        "APROBAR_REVISION"
    )

    DECISION_CORREGIR = (
        "SOLICITAR_CORRECCIONES"
    )

    decision = serializers.ChoiceField(
        choices=[
            DECISION_APROBAR,
            DECISION_CORREGIR,
        ]
    )

    contenido_revisado = (
        serializers.CharField(
            required=False,
            allow_blank=True,
            allow_null=True,
            trim_whitespace=True,
        )
    )

    version_propuesta = (
        VersionPropuestaServicioSerializer(
            required=False
        )
    )

    observacion = serializers.CharField(
        required=False,
        allow_blank=True,
        allow_null=True,
        trim_whitespace=True,
    )

    def validate(self, attrs):
        """Construye el contenido de revisión según la decisión administrativa.

        Args:
            attrs (dict): Decisión y campos previamente validados por DRF.

        Returns:
            dict: Datos con contenido_revisado. Para corrección usa observación si falta
            contenido; para aprobación codifica la versión en JSON estructurado.

        Raises:
            serializers.ValidationError: Si la corrección carece de observación o incluye
                versión final, o la aprobación no contiene una versión.
        """
        decision = attrs.get(
            "decision"
        )

        observacion = attrs.get(
            "observacion"
        )

        contenido_revisado = attrs.get(
            "contenido_revisado"
        )

        version_propuesta = attrs.get(
            "version_propuesta"
        )

        if (
            decision
            == self.DECISION_CORREGIR
        ):
            if not observacion:
                raise serializers.ValidationError(
                    {
                        "observacion": (
                            "Debe indicar la corrección "
                            "solicitada al profesional."
                        )
                    }
                )

            if version_propuesta is not None:
                raise serializers.ValidationError(
                    {
                        "version_propuesta": (
                            "No debe enviar una versión "
                            "final cuando la decisión es "
                            "solicitar correcciones."
                        )
                    }
                )

            if not contenido_revisado:
                attrs["contenido_revisado"] = (
                    observacion
                )

            return attrs

        if version_propuesta is None:
            raise serializers.ValidationError(
                {
                    "version_propuesta": (
                        "Debe indicar la versión final "
                        "propuesta por Skilly para que "
                        "el profesional pueda revisarla "
                        "y aprobarla."
                    )
                }
            )

        attrs["contenido_revisado"] = (
            construir_contenido_revision_servicio(
                version_propuesta=(
                    version_propuesta
                ),
                resumen=contenido_revisado,
            )
        )

        return attrs


class ServicioProfesionalSerializer(
    serializers.ModelSerializer
):
    """Presenta la oferta actual con categoría, competencias y resumen de última revisión."""
    categoria = (
        serializers.SerializerMethodField()
    )

    competencias = (
        serializers.SerializerMethodField()
    )

    revision_actual = (
        serializers.SerializerMethodField()
    )

    class Meta:
        """Define la representación de Servicio y protege sus campos de solo lectura."""

        model = Servicio

        fields = [
            "id_servicio",
            "nombre",
            "descripcion",
            "modalidad",
            "alcance",
            "referencia_precio",
            "estado_publicacion",
            "fecha_publicacion",
            "fecha_actualizacion",
            "categoria",
            "competencias",
            "revision_actual",
        ]

        read_only_fields = fields

    def get_categoria(
        self,
        servicio,
    ):
        """Devuelve id, nombre y estado de la categoría del servicio recibido."""
        categoria = servicio.id_categoria

        return {
            "id_categoria": (
                categoria.id_categoria
            ),
            "nombre": categoria.nombre,
            "estado": categoria.estado,
        }

    def get_competencias(
        self,
        servicio,
    ):
        """Devuelve ids y nombres de competencias del servicio ordenadas por nombre."""
        relaciones = (
            ServicioCompetencia.objects
            .filter(
                id_servicio=servicio
            )
            .select_related(
                "id_competencia"
            )
            .order_by(
                "id_competencia__nombre"
            )
        )

        return [
            {
                "id_competencia": (
                    relacion.id_competencia_id
                ),
                "nombre": (
                    relacion
                    .id_competencia
                    .nombre
                ),
            }
            for relacion in relaciones
        ]

    def get_revision_actual(
        self,
        servicio,
    ):
        """Devuelve el resumen de la revisión de mayor versión, o None si no existe.

        Incluye id, versión, estado y fechas; desempata por fecha e id descendentes.
        """
        revision = (
            RevisionServicio.objects
            .filter(
                id_servicio=servicio
            )
            .order_by(
                "-numero_version",
                "-fecha_revision",
                "-id_revision_servicio",
            )
            .first()
        )

        if revision is None:
            return None

        return {
            "id_revision_servicio": (
                revision
                .id_revision_servicio
            ),
            "numero_version": (
                revision.numero_version
            ),
            "estado_revision": (
                revision.estado_revision
            ),
            "fecha_revision": (
                revision.fecha_revision
            ),
            "fecha_aprobacion_profesional": (
                revision
                .fecha_aprobacion_profesional
            ),
        }


class RevisionServicioAdministracionSerializer(
    serializers.ModelSerializer
):
    """Presenta revisión histórica y relaciones actuales del servicio a administración.

    propuesta_skilly procede del contenido revisado; servicio, categoría y
    competencias reflejan el modelo actual, no una copia de aquella versión.
    """
    servicio = (
        serializers.SerializerMethodField()
    )

    profesional = (
        serializers.SerializerMethodField()
    )

    categoria = (
        serializers.SerializerMethodField()
    )

    competencias = (
        serializers.SerializerMethodField()
    )

    propuesta_skilly = (
        serializers.SerializerMethodField()
    )

    class Meta:
        """Define la representación de RevisionServicio y protege sus campos de solo lectura."""

        model = RevisionServicio

        fields = [
            "id_revision_servicio",
            "numero_version",
            "estado_revision",
            "contenido_revisado",
            "propuesta_skilly",
            "observacion",
            "fecha_revision",
            "fecha_aprobacion_profesional",
            "id_usuario_skilly",
            "servicio",
            "profesional",
            "categoria",
            "competencias",
        ]

        read_only_fields = fields

    def get_propuesta_skilly(
        self,
        revision,
    ):
        """Extrae el dict de versión final, o None si el contenido no es reconocido."""
        return (
            extraer_version_propuesta_revision(
                revision.contenido_revisado
            )
        )

    def get_servicio(
        self,
        revision,
    ):
        """Devuelve datos comerciales, estado y fechas actuales del servicio revisado."""
        servicio = revision.id_servicio

        return {
            "id_servicio": (
                servicio.id_servicio
            ),
            "nombre": servicio.nombre,
            "descripcion": (
                servicio.descripcion
            ),
            "modalidad": (
                servicio.modalidad
            ),
            "alcance": servicio.alcance,
            "referencia_precio": (
                servicio.referencia_precio
            ),
            "estado_publicacion": (
                servicio.estado_publicacion
            ),
            "fecha_publicacion": (
                servicio.fecha_publicacion
            ),
            "fecha_actualizacion": (
                servicio.fecha_actualizacion
            ),
        }

    def get_profesional(
        self,
        revision,
    ):
        """Devuelve id, nombres, apellidos y validación del profesional del servicio."""
        profesional = (
            revision
            .id_servicio
            .id_profesional
        )

        return {
            "id_profesional": (
                profesional.id_profesional
            ),
            "nombres": (
                profesional.nombres
            ),
            "apellidos": (
                profesional.apellidos
            ),
            "estado_validacion": (
                profesional.estado_validacion
            ),
        }

    def get_categoria(
        self,
        revision,
    ):
        """Devuelve id, nombre y estado de la categoría actual del servicio revisado."""
        categoria = (
            revision
            .id_servicio
            .id_categoria
        )

        return {
            "id_categoria": (
                categoria.id_categoria
            ),
            "nombre": categoria.nombre,
            "estado": categoria.estado,
        }

    def get_competencias(
        self,
        revision,
    ):
        """Lista ids, nombres y estados de competencias actuales por nombre ascendente."""
        relaciones = (
            ServicioCompetencia.objects
            .filter(
                id_servicio=(
                    revision.id_servicio
                )
            )
            .select_related(
                "id_competencia"
            )
            .order_by(
                "id_competencia__nombre"
            )
        )

        return [
            {
                "id_competencia": (
                    relacion.id_competencia_id
                ),
                "nombre": (
                    relacion
                    .id_competencia
                    .nombre
                ),
                "estado": (
                    relacion
                    .id_competencia
                    .estado
                ),
            }
            for relacion in relaciones
        ]


class VersionRevisadaProfesionalSerializer(
    serializers.ModelSerializer
):
    """Muestra la revisión propuesta y la oferta actual al profesional para compararlas."""
    servicio = (
        serializers.SerializerMethodField()
    )

    propuesta_skilly = (
        serializers.SerializerMethodField()
    )

    class Meta:
        """Define la representación de RevisionServicio y protege sus campos de solo lectura."""

        model = RevisionServicio

        fields = [
            "id_revision_servicio",
            "numero_version",
            "estado_revision",
            "contenido_revisado",
            "propuesta_skilly",
            "observacion",
            "fecha_revision",
            "fecha_aprobacion_profesional",
            "servicio",
        ]

        read_only_fields = fields

    def get_propuesta_skilly(
        self,
        revision,
    ):
        """Extrae la versión estructurada de la revisión o devuelve None para texto heredado."""
        return (
            extraer_version_propuesta_revision(
                revision.contenido_revisado
            )
        )

    def get_servicio(
        self,
        revision,
    ):
        """Devuelve datos comerciales actuales y estado de publicación del servicio revisado."""
        servicio = revision.id_servicio

        return {
            "id_servicio": (
                servicio.id_servicio
            ),
            "nombre": servicio.nombre,
            "descripcion": (
                servicio.descripcion
            ),
            "modalidad": (
                servicio.modalidad
            ),
            "alcance": servicio.alcance,
            "referencia_precio": (
                servicio.referencia_precio
            ),
            "estado_publicacion": (
                servicio.estado_publicacion
            ),
        }


class ServicioMarketplaceSerializer(
    serializers.ModelSerializer
):
    """Distingue fichas públicas completas de tarjetas resumidas del catálogo.

    La vista debe filtrar servicios PUBLICADO; el serializador no autoriza objetos.
    """
    categoria = (
        serializers.SerializerMethodField()
    )

    competencias = (
        serializers.SerializerMethodField()
    )

    profesional = (
        serializers.SerializerMethodField()
    )

    disponibilidad = (
        serializers.SerializerMethodField()
    )

    class Meta:
        """Define la representación de Servicio y protege sus campos de solo lectura."""

        model = Servicio

        fields = [
            "id_servicio",
            "nombre",
            "descripcion",
            "modalidad",
            "alcance",
            "referencia_precio",
            "fecha_publicacion",
            "categoria",
            "competencias",
            "profesional",
            "disponibilidad",
        ]

        read_only_fields = fields

    def to_representation(
        self,
        instance,
    ):
        """Resume tarjetas en many=True y conserva el detalle individual.

        Args:
            instance (Servicio): Servicio cuya publicación ya comprobó la vista.

        Returns:
            dict: Id, nombre, categoría, modalidad y marca de disponibilidad en listas;
            representación completa declarada por el serializador en una ficha individual.
        """
        if isinstance(
            self.parent,
            serializers.ListSerializer,
        ):
            categoria = (
                instance.id_categoria
            )

            return {
                "id_servicio": (
                    instance.id_servicio
                ),
                "nombre": instance.nombre,
                "referencia_precio": instance.referencia_precio,
                "categoria": {
                    "id_categoria": (
                        categoria.id_categoria
                    ),
                    "nombre": (
                        categoria.nombre
                    ),
                },
                "modalidad": (
                    instance.modalidad
                ),
                "tiene_disponibilidad": (
                    self._tiene_disponibilidad(
                        instance
                    )
                ),
            }

        return super().to_representation(
            instance
        )

    def _tiene_disponibilidad(
        self,
        servicio,
    ):
        """Comprueba bloques visibles sin reservas PENDIENTE_PAGO o ACTIVA.

        Args:
            servicio (Servicio): Oferta cuyo profesional aporta los bloques.

        Returns:
            bool: Si existe un bloque DISPONIBLE y libre. En operación normal
            se exige que su inicio todavía sea futuro en Santiago.
        """
        if hasattr(servicio, "disponibilidad_publica"):
            return servicio.disponibilidad_publica
        return self.bloques_visibles().filter(
            id_profesional_id=servicio.id_profesional_id,
        ).exists()

    @staticmethod
    def bloques_visibles():
        """Devuelve los bloques visibles para el catálogo y el detalle públicos."""
        from solicitudes.models import Disponibilidad, ReservaDisponibilidad

        bloques = Disponibilidad.objects.filter(estado="DISPONIBLE").exclude(
            id_disponibilidad__in=ReservaDisponibilidad.objects.filter(
                estado__in=["PENDIENTE_PAGO", "ACTIVA"]
            ).values_list("id_disponibilidad_id", flat=True)
        )
        if restricciones_temporales_activas():
            ahora = hora_local_funcional()
            bloques = bloques.filter(fecha__gte=ahora.date()).exclude(
                fecha=ahora.date(), hora_inicio__lte=ahora.time()
            )
        return bloques

    def get_categoria(
        self,
        servicio,
    ):
        """Devuelve id y nombre de categoría para la ficha pública del servicio."""
        categoria = servicio.id_categoria

        return {
            "id_categoria": (
                categoria.id_categoria
            ),
            "nombre": categoria.nombre,
        }

    def get_competencias(
        self,
        servicio,
    ):
        """Lista ids y nombres de competencias asociadas en orden alfabético."""
        relaciones = (
            ServicioCompetencia.objects
            .filter(
                id_servicio=servicio
            )
            .select_related(
                "id_competencia"
            )
            .order_by(
                "id_competencia__nombre"
            )
        )

        return [
            {
                "id_competencia": (
                    relacion.id_competencia_id
                ),
                "nombre": (
                    relacion
                    .id_competencia
                    .nombre
                ),
            }
            for relacion in relaciones
        ]

    def get_profesional(
        self,
        servicio,
    ):
        """Resume identidad, nombres, título y validación sin datos privados de contacto."""
        profesional = (
            servicio.id_profesional
        )

        return {
            "id_profesional": (
                profesional.id_profesional
            ),
            "nombres": (
                profesional.nombres
            ),
            "apellidos": (
                profesional.apellidos
            ),
            "titulo_profesional": (
                profesional.titulo_profesional
            ),
            "estado_validacion": (
                profesional.estado_validacion
            ),
        }

    def get_disponibilidad(
        self,
        servicio,
    ):
        """Lista bloques visibles del profesional sin reservas pendientes o activas.

        Args:
            servicio (Servicio): Servicio que aporta el profesional consultado.

        Returns:
            list[dict]: Id, fecha y horas por orden cronológico. En modo normal
            excluye los bloques que ya comenzaron.
            La disponibilidad definitiva se comprueba al enviar la solicitud.
        """
        bloques = ServicioMarketplaceSerializer.bloques_visibles().filter(
            id_profesional_id=servicio.id_profesional_id,
        ).order_by("fecha", "hora_inicio", "id_disponibilidad")

        resultado = []

        for bloque in bloques:
            resultado.append(
                {
                    "id_disponibilidad": (
                        bloque
                        .id_disponibilidad
                    ),
                    "fecha": bloque.fecha,
                    "hora_inicio": (
                        bloque.hora_inicio
                    ),
                    "hora_fin": (
                        bloque.hora_fin
                    ),
                }
            )

        return resultado
