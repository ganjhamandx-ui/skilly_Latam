"""Expediente privado de cancelacion; no ejecuta cancelacion ni devolucion."""
import hashlib
import os
from decimal import Decimal, InvalidOperation

from django.db import models, transaction
from django.http import HttpResponse
from config.reloj_demo import ahora_funcional
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from rest_framework import serializers
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from acceso.authentication import SesionSkillyAuthentication
from acceso.permissions import EsAdministracionSkilly, EsProfesional
from backoffice.models import ParametroSistema
from backoffice.services import registrar_evento_trazabilidad
from coordinacion.models import PrestacionServicio
from pagos.models import Pago
from profesionales.models import Profesional
from solicitudes.referencias import leer_referencia_seguimiento
from .models import AvanceServicio, Entrega, ObservacionEntrega, ReclamoPrestacion, ResolucionReclamo
from .politica_liquidacion_cancelacion_e3 import proyectar_liquidacion
from .aceptacion_politica_e3 import AceptacionPoliticaCancelacion, obtener_prestacion


class ExpedienteCancelacion(models.Model):
    """Conserva antecedentes, evidencia y resolución de una cancelación.

    Attributes:
        id_expediente: Clave primaria que enlaza los antecedentes de la cancelación con su
            eventual liquidación.
        id_prestacion: Contrato cuyo trabajo, fondos y condiciones se evalúan al resolver
            el caso.
        id_reclamo: Reclamo que se abre cuando la organización solicita la cancelación
            o plantea una controversia.
        id_avance: Incidencia de la prestación que respalda una solicitud de cancelación
            iniciada por el profesional.
        origen: Identifica a la parte que inició el expediente y contextualiza el motivo
            de cancelación.
        controversia: Datos estructurados de la disputa, cuando corresponde examinar
            posiciones enfrentadas.
        evidencia_descargo: Respaldo privado del descargo, separado del archivo presentado
            al abrir el expediente.
        estado: Fase de tramitación del caso, independiente de la ejecución posterior de
            una reversa.
        id_administrador: Identificador del responsable de la decisión cuando consta la
            resolución.
        fecha_registro: Momento de apertura del expediente.
        fecha_resolucion: Instante en que se registró la decisión administrativa, si ya se
            resolvió.
        monto_trabajo: Parte del importe reconocida por el trabajo evaluado en la
            resolución.
        cargo_teorico: Cargo calculado como referencia para evaluar la cancelación.
        cargo_ejecutado: Importe aplicado en el expediente. La proyección inicial lo
            mantiene en cero aunque exista un cargo teórico.
        devolucion_propuesta: Importe estimado a devolver. La ejecución y conciliación de
            la reversa se registran por separado.
    """

    id_expediente = models.BigAutoField(primary_key=True)
    id_prestacion = models.ForeignKey(PrestacionServicio, models.DO_NOTHING, db_column='id_prestacion')
    id_reclamo = models.ForeignKey(ReclamoPrestacion, models.DO_NOTHING, db_column='id_reclamo', null=True)
    id_avance = models.ForeignKey(AvanceServicio, models.DO_NOTHING, db_column='id_avance', null=True)
    origen = models.CharField(max_length=20)
    motivo = models.CharField(max_length=120)
    descripcion = models.TextField()
    comunicacion_partes = models.TextField(null=True)
    controversia = models.JSONField(null=True)
    evidencia_descargo = models.BinaryField(null=True)
    evidencia_nombre = models.CharField(max_length=150, null=True)
    evidencia_mime = models.CharField(max_length=40, null=True)
    evidencia_sha256 = models.CharField(max_length=64, null=True)
    evidencia_contenido = models.BinaryField(null=True)
    fecha_registro = models.DateTimeField()
    estado = models.CharField(max_length=25)
    decision = models.CharField(max_length=45, null=True)
    fundamento = models.TextField(null=True)
    fecha_resolucion = models.DateTimeField(null=True)
    id_administrador = models.BigIntegerField(null=True)
    porcentaje_referencia = models.DecimalField(max_digits=7, decimal_places=4, null=True)
    monto_total = models.DecimalField(max_digits=12, decimal_places=2, null=True)
    monto_trabajo = models.DecimalField(max_digits=12, decimal_places=2, null=True)
    cargo_ejecutado = models.DecimalField(max_digits=12, decimal_places=2, null=True)
    cargo_teorico = models.DecimalField(max_digits=12, decimal_places=2, null=True)
    devolucion_propuesta = models.DecimalField(max_digits=12, decimal_places=2, null=True)

    class Meta:
        """Vincula el expediente con su tabla SQL preexistente, sin gestión de esquema por Django."""
        managed = False
        db_table = 'expediente_cancelacion_e3'


class SolicitudSerializer(serializers.Serializer):
    """Valida motivo y descripción de una solicitud de cancelación."""

    motivo = serializers.CharField(min_length=5, max_length=120)
    descripcion = serializers.CharField(min_length=20, max_length=2000)


class ResolucionSerializer(serializers.Serializer):
    """Valida la decisión y fundamento administrativo del expediente."""

    decision = serializers.ChoiceField(choices=['JUSTIFICADA', 'INJUSTIFICADA', 'INCUMPLIMIENTO_CONTRAPARTE', 'RECHAZAR_SOLICITUD', 'CONTINUAR', 'SOLICITAR_CORRECCION'])
    comunicacion_partes = serializers.CharField(min_length=10, max_length=2000, required=False)
    valoracion_hitos = serializers.ListField(child=serializers.ChoiceField(
        choices=["ACREDITADO", "PARCIAL", "NO_ACREDITADO"]), max_length=30, required=False)
    evidencia_considerada = serializers.CharField(min_length=10, max_length=2000, required=False)
    conformidad = serializers.ChoiceField(choices=["CONFORME", "PARCIAL", "INCUMPLIDO", "SUBJETIVA", "FUERA_DE_ALCANCE"], required=False)
    fundamento = serializers.CharField(min_length=20, max_length=2000)
    monto_trabajo_acreditado = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal('0'), default=Decimal('0'))


MIME = {'.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg'}
MAX_BYTES = 5 * 1024 * 1024


def evidencia_validada(archivo):
    """Valida una evidencia opcional y calcula la huella de sus bytes.

    Args:
        archivo: Archivo cargado con name, size, content_type y lectura binaria;
            None permite abrir el expediente sin evidencia.

    Returns:
        dict: Nombre sin directorios, MIME, SHA-256 y contenido binario, o dict
        vacío si falta el archivo. La lectura no restablece el cursor.

    Raises:
        serializers.ValidationError: Si extensión, tamaño, firma o MIME no
            corresponden a PDF, PNG o JPEG de hasta 5 MiB. No valida íntegramente
            el archivo ni calcula una firma autenticada.
    """

    if not archivo:
        return {}
    nombre = os.path.basename((archivo.name or '').replace('\\', '/'))[:150]
    extension = os.path.splitext(nombre)[1].lower()
    if extension not in MIME or archivo.size > MAX_BYTES or archivo.size == 0:
        raise serializers.ValidationError({'evidencia': 'Solo PDF, JPG o PNG de 1 byte a 5 MB.'})
    contenido = archivo.read(MAX_BYTES + 1)
    if len(contenido) > MAX_BYTES:
        raise serializers.ValidationError({'evidencia': 'El archivo supera 5 MB.'})
    if extension == '.pdf':
        valido = contenido.startswith(b'%PDF-')
    elif extension == '.png':
        valido = contenido.startswith(b'\x89PNG\r\n\x1a\n')
    else:
        valido = contenido.startswith(b'\xff\xd8\xff') and contenido.endswith(b'\xff\xd9')
    if not valido:
        raise serializers.ValidationError({'evidencia': 'Contenido y extension del archivo no coinciden.'})
    if archivo.content_type not in (MIME[extension], 'application/octet-stream'):
        raise serializers.ValidationError({'evidencia': 'Tipo MIME incompatible con el archivo.'})
    return {'evidencia_nombre': nombre, 'evidencia_mime': MIME[extension],
            'evidencia_sha256': hashlib.sha256(contenido).hexdigest(),
            'evidencia_contenido': contenido}


def datos_expediente(exp):
    """Serializa el expediente sin incluir los bytes privados de su evidencia.

    Args:
        exp (ExpedienteCancelacion): Expediente autorizado para consulta.

    Returns:
        dict: Antecedentes, nombre de evidencia, decisión y montos conservados.
        Incluye descripción y fundamento internos; las respuestas empresariales
        reducidas se construyen por separado en EstadoCancelacionOrganizacionView.
    """

    return {
        'moneda': Pago.objects.filter(id_prestacion_id=exp.id_prestacion_id).values_list('moneda', flat=True).first(),
        'id_expediente': exp.id_expediente, 'id_prestacion': exp.id_prestacion_id,
        'id_reclamo': exp.id_reclamo_id, 'id_avance': exp.id_avance_id,
        'origen': exp.origen, 'motivo': exp.motivo, 'descripcion': exp.descripcion,
        'evidencia_disponible': bool(exp.evidencia_nombre), 'evidencia_nombre': exp.evidencia_nombre,
        'estado': exp.estado, 'fecha_registro': exp.fecha_registro,
        'decision': exp.decision, 'fundamento': exp.fundamento,
        'fecha_resolucion': exp.fecha_resolucion,
        'porcentaje_referencia': exp.porcentaje_referencia,
        'monto_total': exp.monto_total, 'monto_trabajo': exp.monto_trabajo,
        'cargo_teorico': exp.cargo_teorico, 'cargo_ejecutado': exp.cargo_ejecutado,
        'devolucion_propuesta': exp.devolucion_propuesta,
        'nota': 'Evaluacion de expediente. La resolucion de reclamo, cancelacion de prestacion y reversa bancaria son operaciones separadas.',
    }


def construir_expediente(*, prestacion, origen, data, archivo, usuario=None, id_contacto=None):
    """Crea un expediente, su antecedente y trazabilidad en una transacción.

    Args:
        prestacion (PrestacionServicio): Prestación cuyo acceso autorizó la vista.
        origen (str): ORGANIZACION crea un reclamo; el flujo PROFESIONAL crea
            un avance privado de incidencia.
        data: Mapeo con motivo y descripcion.
        archivo: Evidencia opcional que se valida antes de persistir.
        usuario: Usuario responsable para trazabilidad, o None para la empresa.
        id_contacto (int | None): Contacto empresarial del reclamo organizacional.

    Returns:
        Response: 201 con el expediente o 409 si la prestación no está CONTRATADA,
        ya tiene expediente pendiente/en revisión o la organización tiene un
        reclamo sin cerrar. No cancela la prestación ni modifica pagos.

    Raises:
        serializers.ValidationError: Si los datos o la evidencia son inválidos;
            DRF los convierte en una respuesta 400.
    """

    entrada = SolicitudSerializer(data=data)
    entrada.is_valid(raise_exception=True)
    evidencia = evidencia_validada(archivo)
    with transaction.atomic():
        pago = Pago.objects.select_for_update().filter(id_prestacion=prestacion).first()
        prestacion = PrestacionServicio.objects.select_for_update().get(pk=prestacion.pk)
        if pago and (pago.estado_pago != "RETENIDO" or pago.estado_verificacion != "VERIFICADO"):
            return Response({"mensaje": "El pago ya no está disponible para esta evaluación."}, status=409)
        if prestacion.estado != 'CONTRATADA':
            return Response({'mensaje': 'Las cancelaciones formales corresponden a prestaciones CONTRATADAS.'}, status=409)
        if ExpedienteCancelacion.objects.filter(id_prestacion=prestacion, estado__in=['PENDIENTE', 'EN_REVISION']).exists():
            return Response({'mensaje': 'Esta prestación ya tiene un expediente de cancelación pendiente.'}, status=409)
        controversia = None
        if data.get("tipo") == "INCUMPLIMIENTO" or data.get("motivo") == "Incumplimiento de entregables o condiciones":
            if origen != "ORGANIZACION":
                return Response({"mensaje": "La controversia corresponde a la organización contratante."}, status=400)
            entrada_conflicto = Alegacion(data=data)
            entrada_conflicto.is_valid(raise_exception=True)
            obligaciones = entrada_conflicto.validated_data["obligaciones"]
            numeros = sorted(set(entrada_conflicto.validated_data["hitos"]))
            pactados = prestacion.hitos_contrato or []
            if any(numero > len(pactados) for numero in numeros):
                return Response({"mensaje": "Selecciona hitos de esta prestación."}, status=400)
            ids = entrada_conflicto.validated_data["entregas"]
            if set(ids) != set(Entrega.objects.filter(id_prestacion=prestacion, pk__in=ids).values_list("pk", flat=True)):
                return Response({"mensaje": "Las entregas deben pertenecer a esta prestación."}, status=400)
            hecho = hashlib.sha256(repr((obligaciones.casefold().strip(), sorted(set(ids)), entrada.validated_data["descripcion"].casefold())).encode()).hexdigest()
            if ExpedienteCancelacion.objects.filter(id_prestacion=prestacion, controversia__hecho=hecho).exists():
                return Response({"mensaje": "Este hecho ya cuenta con un expediente."}, status=409)
            controversia = {"obligaciones": obligaciones, "entregas": sorted(set(ids)), "hecho": hecho}
            controversia["hitos_cuestionados"] = [
                {"numero": n, "nombre": pactados[n-1]["nombre"], "criterio": pactados[n-1]["criterio"]}
                for n in numeros
            ]
        reclamo = None
        avance = None
        if origen == 'ORGANIZACION':
            if ReclamoPrestacion.objects.filter(id_prestacion=prestacion, fecha_cierre__isnull=True).exists():
                return Response({'mensaje': 'La prestación ya tiene un reclamo sin resolver. Administración debe revisarlo.'}, status=409)
            reclamo = ReclamoPrestacion.objects.create(
                id_prestacion=prestacion, id_contacto_id=id_contacto,
                motivo='Controversia contractual' if controversia else 'Cancelación solicitada por la organización',
                descripcion=entrada.validated_data['descripcion'], estado='ABIERTO', fecha_registro=ahora_funcional())
        else:
            avance = AvanceServicio.objects.create(
                id_prestacion=prestacion, estado='INCIDENCIA_PROFESIONAL',
                detalle=f"SOLICITUD_CANCELACION | {entrada.validated_data['motivo']} | {entrada.validated_data['descripcion']}",
                fecha_registro=ahora_funcional())
        exp = ExpedienteCancelacion.objects.create(
            id_prestacion=prestacion, origen=origen, id_reclamo=reclamo, id_avance=avance,
            motivo=entrada.validated_data['motivo'], descripcion=entrada.validated_data['descripcion'],
            fecha_registro=ahora_funcional(), estado='PENDIENTE', controversia=controversia, **evidencia)
        registrar_evento_trazabilidad(
            usuario=usuario, entidad_tipo='expediente_cancelacion_e3', entidad_id=exp.id_expediente,
            accion='SOLICITAR_CANCELACION', detalle_resumido=f'Prestación {prestacion.pk}: cancelación solicitada por {origen}; pendiente de revisión.'[:255])
    return Response({'mensaje': 'Solicitud de cancelación y antecedentes registrados. No se ha cancelado la prestación ni movido dinero.', 'expediente': datos_expediente(exp)}, status=201)


@method_decorator(csrf_protect, name='dispatch')
class CancelacionOrganizacionView(APIView):
    """Permite a la organización iniciar cancelación mediante referencia privada."""

    authentication_classes = []
    permission_classes = [AllowAny]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, referencia):
        """Abre un expediente organizacional usando una referencia privada válida.

        Args:
            request: Petición multipart con motivo, descripcion y evidencia opcional.
            referencia (str): Referencia firmada de solicitud y contacto empresarial.

        Returns:
            Response: 201 al registrar el expediente, 400 por referencia o datos
            inválidos, 404 si no hay prestación coincidente y 409 por las restricciones
            de apertura comprobadas por construir_expediente.
        """
        datos = leer_referencia_seguimiento(referencia)
        if not datos:
            return Response({'mensaje': 'Referencia inválida.'}, status=400)
        prestacion = PrestacionServicio.objects.filter(
            id_solicitud_id=datos['id_solicitud'], id_solicitud__id_contacto_id=datos['id_contacto']).first()
        if not prestacion:
            return Response({'mensaje': 'No existe una prestación asociada a la referencia.'}, status=404)
        return construir_expediente(prestacion=prestacion, origen='ORGANIZACION', data=request.data,
                                   archivo=request.FILES.get('evidencia'), id_contacto=datos['id_contacto'])


@method_decorator(csrf_protect, name='dispatch')
class CancelacionProfesionalView(APIView):
    """Permite al profesional asignado aportar antecedentes para evaluar una cancelación."""

    authentication_classes = [SesionSkillyAuthentication]
    permission_classes = [EsProfesional]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, id_prestacion):
        """Abre un expediente para una prestación perteneciente al profesional.

        Args:
            request: Petición autenticada multipart con motivo, descripcion y
                evidencia opcional; no exige que la causa ya haya sido justificada.
            id_prestacion (int): Prestación del profesional autenticado.

        Returns:
            Response: 201 con el expediente, 400 por datos/evidencia inválidos,
            404 por perfil o prestación ajena/inexistente y 409 por estado incompatible
            o expediente pendiente. La justificación se decide posteriormente.
        """
        profesional = Profesional.objects.filter(id_usuario=request.user).first()
        prestacion = PrestacionServicio.objects.filter(pk=id_prestacion, id_profesional=profesional).first() if profesional else None
        if not prestacion:
            return Response({'mensaje': 'Prestación no encontrada o no te pertenece.'}, status=404)
        return construir_expediente(prestacion=prestacion, origen='PROFESIONAL', data=request.data,
                                   archivo=request.FILES.get('evidencia'), usuario=request.user)


class ExpedientesCancelacionAdminView(APIView):
    """Lista los expedientes recientes de todos los estados para administración."""

    authentication_classes = [SesionSkillyAuthentication]
    permission_classes = [EsAdministracionSkilly]

    def get(self, request):
        """Lista los cien expedientes más recientes sin incluir bytes de evidencia.

        Args:
            request: Petición administrativa autenticada.

        Returns:
            Response: 200 con expedientes y proyección económica cuando procede,
            ordenados por fecha e identificador descendentes; no filtra por responsable.
        """
        expedientes = ExpedienteCancelacion.objects.defer('evidencia_contenido', 'evidencia_descargo').order_by('-fecha_registro', '-id_expediente')[:100]
        return Response({'expedientes': [datos_expediente(exp) for exp in expedientes]})


class ExpedienteCancelacionAdminView(APIView):
    """Consulta y resuelve un expediente bajo responsabilidad administrativa."""

    authentication_classes = [SesionSkillyAuthentication]
    permission_classes = [EsAdministracionSkilly]

    def get(self, request, id_expediente):
        """Obtiene antecedentes y proyección económica de un expediente.

        Args:
            request: Petición con permiso administrativo, sin filtro por responsable.
            id_expediente (int): Expediente consultado.

        Returns:
            Response: 200 con el detalle o 404 si no existe.
        """
        exp = ExpedienteCancelacion.objects.filter(pk=id_expediente).first()
        if not exp:
            return Response({'mensaje': 'Expediente no encontrado.'}, status=404)
        return Response({'expediente': _datos_expediente_admin(exp)})

    @method_decorator(csrf_protect)
    def patch(self, request, id_expediente):
        """Resuelve un expediente PENDIENTE y conserva su evaluación económica.

        Args:
            request: Petición administrativa con decision, fundamento de 20 a 2000
                caracteres y monto_trabajo_acreditado opcional, por defecto cero.
            id_expediente (int): Expediente que se evaluará.

        Returns:
            Response: 200 con la evaluación, 404 si falta expediente o 409 por
            resolución previa, trabajo superior al total o cálculo inválido. Usa
            el total del pago solo si está RETENIDO y VERIFICADO; en otro caso usa
            cero. Toma el porcentaje de la aceptación existente o cero si falta.
            Conserva cargo_ejecutado en cero y no cancela ni realiza reembolsos.

        Raises:
            serializers.ValidationError: Si la entrada no cumple el contrato; DRF
                devuelve 400. La autorización exige rol administrativo, no asignación
                individual como responsable de la prestación.
        """
        entrada = ResolucionSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        datos = entrada.validated_data
        with transaction.atomic():
            exp = ExpedienteCancelacion.objects.select_for_update().filter(pk=id_expediente).first()
            if not exp:
                return Response({'mensaje': 'Expediente no encontrado.'}, status=404)
            if exp.estado != 'PENDIENTE':
                return Response({'mensaje': 'El expediente ya fue resuelto.'}, status=409)
            if exp.controversia:
                if not exp.controversia.get("descargo"):
                    return Response({"mensaje": "El titular aún debe presentar su respuesta o renuncia expresa."}, status=409)
                if not datos.get("comunicacion_partes"):
                    return Response({"mensaje":"Redacta la comunicación que recibirán ambas partes."}, status=400)
                if not datos.get("evidencia_considerada") or not datos.get("conformidad"):
                    return Response({"mensaje": "Clasifica la conformidad e identifica la evidencia considerada."}, status=400)
                if datos["decision"] == "INCUMPLIMIENTO_CONTRAPARTE" and datos["conformidad"] not in ("PARCIAL", "INCUMPLIDO"):
                    return Response({"mensaje": "Para acreditar incumplimiento, identifica una obligación pactada con cumplimiento parcial o incumplido y fundamenta la decisión."}, status=400)
                hitos = exp.id_prestacion.hitos_contrato or []
                valoracion = datos.get("valoracion_hitos", [])
                if len(valoracion) != len(hitos):
                    return Response({"mensaje": "Registra el cumplimiento de cada hito pactado."}, status=400)
                exp.controversia["evaluacion"] = {k: datos[k] for k in ("conformidad", "evidencia_considerada")}
                exp.controversia["evaluacion"]["hitos"] = [
                    {"nombre": h["nombre"], "porcentaje": h["porcentaje"], "cumplimiento": valor}
                    for h, valor in zip(hitos, valoracion)]
            pago = Pago.objects.select_for_update().filter(id_prestacion=exp.id_prestacion).first()
            total = (Decimal(pago.monto_total) if pago and pago.estado_pago == 'RETENIDO' and
                     pago.estado_verificacion == 'VERIFICADO' else Decimal('0'))
            trabajo = datos['monto_trabajo_acreditado']
            if trabajo > total:
                return Response({'mensaje': 'El trabajo acreditado supera el pago retenido verificado.'}, status=409)
            # Porcentaje CONGELADO al contratar; NUNCA usar el actual para contratos antiguos.
            aceptacion = AceptacionPoliticaCancelacion.objects.filter(id_prestacion=exp.id_prestacion).first()
            porcentaje = Decimal(aceptacion.porcentaje_aceptado) if aceptacion else Decimal('0')
            if not porcentaje.is_finite() or not Decimal('0') <= porcentaje <= Decimal('100'):
                return Response({'mensaje': 'Porcentaje fuera de rango.'}, status=409)
            try:
                proyeccion = proyectar_liquidacion(
                    monto_total=total, monto_trabajo=trabajo, porcentaje=porcentaje,
                    origen=exp.origen, decision=datos['decision'], moneda=pago.moneda if pago else 'CLP')
            except ValueError as error:
                return Response({'mensaje': str(error)}, status=409)
            exp.estado = 'RESUELTO'
            exp.decision = datos['decision']
            exp.fundamento = datos['fundamento']
            exp.comunicacion_partes = datos.get("comunicacion_partes")
            exp.fecha_resolucion = ahora_funcional()
            exp.id_administrador = request.user.pk
            exp.porcentaje_referencia = porcentaje
            exp.monto_total = total
            exp.monto_trabajo = trabajo
            exp.cargo_teorico = proyeccion["cargo_teorico"]
            exp.cargo_ejecutado = proyeccion["cargo_ejecutado"]
            exp.devolucion_propuesta = proyeccion["devolucion_propuesta"]
            exp.save(update_fields=['controversia', 'comunicacion_partes', 'estado', 'decision', 'fundamento', 'fecha_resolucion',
                                    'id_administrador', 'porcentaje_referencia', 'monto_total',
                                    'monto_trabajo', 'cargo_teorico', 'cargo_ejecutado', 'devolucion_propuesta'])
            registrar_evento_trazabilidad(
                usuario=request.user, entidad_tipo='expediente_cancelacion_e3', entidad_id=exp.id_expediente,
                accion='EVALUAR_CANCELACION', detalle_resumido=f'Expediente {exp.pk} {exp.decision}; cargo ejecutado $0, sin mover dinero.'[:255])
        return Response({'mensaje': 'Evaluación guardada. Cargo efectivamente aplicado: $0. No hubo cancelación ni reembolso automático.',
                         'expediente': _datos_expediente_admin(exp)})


class EvidenciaCancelacionAdminView(APIView):
    """Descarga evidencia de cancelación solo para administración autorizada."""

    authentication_classes = [SesionSkillyAuthentication]
    permission_classes = [EsAdministracionSkilly]

    def get(self, request, id_expediente):
        """Descarga evidencia privada únicamente para administración autenticada.

        Args:
            request: Petición con permiso administrativo.
            id_expediente (int): Expediente que contiene la evidencia.

        Returns:
            HttpResponse | Response: Adjunto binario sin caché o 404 si falta el
            expediente, nombre o contenido. No recalcula el SHA-256 al descargar.
        """
        exp = ExpedienteCancelacion.objects.filter(pk=id_expediente).first()
        if exp and request.query_params.get("origen") == "descargo":
            metadata = (exp.controversia or {}).get("descargo", {})
            exp.evidencia_nombre = metadata.get("evidencia_nombre")
            exp.evidencia_contenido = exp.evidencia_descargo
        if not exp or not exp.evidencia_nombre or not exp.evidencia_contenido:
            return Response({'mensaje': 'No existe evidencia.'}, status=404)
        response = HttpResponse(bytes(exp.evidencia_contenido), content_type='application/octet-stream')
        response['Content-Disposition'] = f'attachment; filename="expediente-{exp.pk}{os.path.splitext(exp.evidencia_nombre)[1]}"'
        response['X-Content-Type-Options'] = 'nosniff'
        response['Cache-Control'] = 'private, no-store'
        return response


class EstadoCancelacionOrganizacionView(APIView):
    """Expone a la organización el estado de su expediente mediante referencia."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request, referencia):
        """Expone el estado empresarial del último expediente sin sus antecedentes internos.

        Args:
            request: Petición de consulta sin sesión.
            referencia (str): Referencia firmada que permite resolver la prestación.

        Returns:
            Response: 200 con expediente None si no existe, estado acotado si sigue
            pendiente o decisión, importes y liquidación si está RESUELTO; 404 si la
            referencia no resuelve prestación. No expone evidencia ni fundamento libre
            y advierte que los cálculos no acreditan transferencias ejecutadas.
        """
        prestacion = obtener_prestacion(referencia)
        if not prestacion:
            return Response({'mensaje': 'Solicitud no encontrada.'}, status=404)
        exp = ExpedienteCancelacion.objects.filter(id_prestacion=prestacion).order_by('-fecha_registro').first()
        if not exp:
            return Response({'expediente': None})
        if exp.estado != 'RESUELTO':
            return Response({'expediente': {'estado': exp.estado,
                'mensaje': 'SKILLY está revisando la solicitud; todavía no hay decisión económica.'}})
        from .liquidacion_cancelacion_e3 import LiquidacionCancelacionE3
        liq = LiquidacionCancelacionE3.objects.filter(id_expediente=exp).first()
        motivos_publicos = {
            'JUSTIFICADA': 'Cancelación justificada según revisión administrativa; no corresponde cargo de cancelación.',
            'INJUSTIFICADA': 'Cancelación sin causa suficiente acreditada; se informa el cálculo de gestión sujeto a los derechos aplicables.',
            'INCUMPLIMIENTO_CONTRAPARTE': 'Incumplimiento de la contraparte reconocido en la evaluación; se resguardan los derechos de la parte afectada.',
            'RECHAZAR_SOLICITUD': 'La cancelación solicitada no fue aprobada y la prestación continúa su curso según resolución.'
        }
        return Response({'expediente': {
            'estado': exp.estado, 'decision': exp.decision,
            'moneda': liq.id_pago.moneda if liq else Pago.objects.filter(id_prestacion_id=exp.id_prestacion_id).values_list('moneda', flat=True).first(),
            'fundamento_comunicado': exp.comunicacion_partes,
            'motivo_publico': motivos_publicos.get(exp.decision, 'Evaluación administrativa registrada.'),
            'porcentaje_contratado': str(exp.porcentaje_referencia or 0),
            'monto_total': str(exp.monto_total or 0), 'monto_trabajo': str(exp.monto_trabajo or 0),
            'cargo_teorico': str(exp.cargo_teorico or 0), 'cargo_aplicado': str(exp.cargo_ejecutado or 0),
            'devolucion_propuesta': str(exp.devolucion_propuesta) if exp.devolucion_propuesta is not None else None,
            'liquidacion': ({'estado':liq.estado,'cargo_autorizado':str(liq.cargo_autorizado),
                'monto_devolucion':str(liq.monto_devolucion),
                'id_reversa':liq.id_reversa_id,
                'mensaje': ('Distribución académica registrada.' if liq.estado == 'DISTRIBUCION_SIMULADA'
                            else 'Liquidación autorizada para la distribución académica.')}
                if liq else None),
            'mensaje': 'La evaluación no acredita un descuento ejecutado ni dinero devuelto. Consulta el estado del pago.'
        }})


def _datos_expediente_admin(exp):
    """Agrega una proyección económica administrativa cuando hay datos compatibles.

    Args:
        exp (ExpedienteCancelacion): Expediente cuya representación se ampliará.

    Returns:
        dict: Datos del expediente y, si está RESUELTO con trabajo acreditado
        y pago RETENIDO/VERIFICADO válido, desglose de comisión, neto y devolución.
        Solo proyecta cargo de cancelación para origen ORGANIZACION y decisión
        INJUSTIFICADA con aceptación anterior al pago y porcentaje coincidente.
        La comisión usa ROUND_HALF_UP a centavos; no persiste ni mueve fondos.
    """
    from decimal import Decimal, ROUND_HALF_UP

    respuesta = datos_expediente(exp)
    if exp.controversia:
        prestacion = exp.id_prestacion
        from .entregables_multiservicio_e3 import archivos_de_prestacion
        politica = AceptacionPoliticaCancelacion.objects.filter(id_prestacion=prestacion).first()
        respuesta["controversia"] = {
            **exp.controversia, **historial_entregas(prestacion),
            "permite_reabrir": permite_reabrir(exp, prestacion),
            "archivos": archivos_de_prestacion(prestacion),
            "condiciones": prestacion.condiciones_comunicadas,
            "servicio": prestacion.id_solicitud.id_servicio.nombre,
            "hitos": prestacion.hitos_contrato,
            "politica": politica.texto_aceptado if politica else None,
            "pago": Pago.objects.filter(id_prestacion=prestacion).values(
                "monto_total", "moneda", "estado_pago", "estado_verificacion").first(),
        }
    if exp.estado != 'RESUELTO' or exp.monto_trabajo is None:
        return respuesta
    pago = Pago.objects.filter(id_prestacion_id=exp.id_prestacion_id).first()
    if not pago or pago.estado_pago != 'RETENIDO' or pago.estado_verificacion != 'VERIFICADO':
        return respuesta
    total = Decimal(pago.monto_total)
    trabajo = Decimal(exp.monto_trabajo)
    porcentaje_comision = Decimal(pago.porcentaje_comision_aplicado)
    valores = (total, trabajo, porcentaje_comision)
    if (not all(x.is_finite() for x in valores) or total <= 0
            or trabajo < 0 or trabajo > total
            or not Decimal('0') <= porcentaje_comision <= Decimal('100')):
        return respuesta

    comision_trabajo = (trabajo * porcentaje_comision / Decimal('100')).quantize(
        Decimal('0.01'), rounding=ROUND_HALF_UP)
    neto_profesional = trabajo - comision_trabajo

    aceptacion = AceptacionPoliticaCancelacion.objects.filter(
        id_prestacion_id=exp.id_prestacion_id).first()
    aceptada_antes_pago = bool(
        aceptacion and pago.fecha_pago and aceptacion.fecha_aceptacion <= pago.fecha_pago
        and exp.porcentaje_referencia is not None
        and Decimal(exp.porcentaje_referencia) == Decimal(aceptacion.porcentaje_aceptado)
    )
    cargo_cancelacion = Decimal('0')
    if (exp.origen == 'ORGANIZACION' and exp.decision == 'INJUSTIFICADA'
            and aceptada_antes_pago and exp.cargo_teorico is not None):
        cargo_cancelacion = Decimal(exp.cargo_teorico)
    if cargo_cancelacion < 0 or cargo_cancelacion > total - trabajo:
        return respuesta

    respuesta['desglose_economico'] = {
        'porcentaje_comision_servicio': str(porcentaje_comision),
        'comision_skilly_trabajo': str(comision_trabajo),
        'neto_profesional_trabajo': str(neto_profesional),
        'cargo_skilly_cancelacion': str(cargo_cancelacion),
        'total_skilly_previsto': str(comision_trabajo + cargo_cancelacion),
        'devolucion_organizacion_prevista': str(total - trabajo - cargo_cancelacion),
        'aceptacion_cancelacion_previa': aceptada_antes_pago,
    }
    return respuesta


class Alegacion(serializers.Serializer):
    """Valida la obligación discutida y las listas opcionales de hitos y entregas señalados."""
    hitos = serializers.ListField(child=serializers.IntegerField(min_value=1), max_length=30, required=False, default=list)
    obligaciones = serializers.CharField(min_length=10, max_length=2000)
    entregas = serializers.ListField(child=serializers.IntegerField(min_value=1), max_length=100, required=False, default=list)


def historial_entregas(prestacion):
    """Recupera las versiones y observaciones que sustentan el análisis de una controversia.

    Args:
        prestacion (PrestacionServicio): Servicio cuya ejecución se examina.

    Returns:
        dict: Versiones en orden de entrega y observaciones cronológicas enlazadas por
            identificador.
    """
    return {
        "versiones": list(Entrega.objects.filter(id_prestacion=prestacion).order_by("version","pk").values(
            "id_entrega", "version", "descripcion", "fecha_entrega", "estado")),
        "observaciones": list(ObservacionEntrega.objects.filter(id_entrega__id_prestacion=prestacion).order_by("fecha","pk").values(
            "id_entrega_id", "detalle", "fecha", "estado")),
    }


class DescargoSerializer(serializers.Serializer):
    """Exige una posición fundada y admite la referencia al expediente cuando se envía un descargo."""
    expediente = serializers.IntegerField(min_value=1, required=False)
    posicion = serializers.CharField(min_length=10, max_length=3000)


class ControversiaProfesional(APIView):
    """Expone al titular sus expedientes y permite un descargo por controversia pendiente."""
    authentication_classes = [SesionSkillyAuthentication]
    permission_classes = [EsProfesional]

    def casos(self, request, id_prestacion):
        """Delimita los expedientes de controversia sobre los que se puede buscar una respuesta.

        Args:
            request (Request): Sesión profesional autenticada.
            id_prestacion (int): Prestación solicitada.

        Returns:
            QuerySet: Casos con controversia del titular, todavía sin filtrar por estado.
        """
        return ExpedienteCancelacion.objects.filter(id_prestacion_id=id_prestacion,
            id_prestacion__id_profesional__id_usuario=request.user, controversia__isnull=False)

    def get(self, request, id_prestacion):
        """Reúne cancelaciones y controversias del profesional sin cargar evidencias binarias.

        Args:
            request (Request): Sesión del profesional.
            id_prestacion (int): Prestación consultada.

        Returns:
            Response: Casos con decisión comunicada y liquidación disponible. Para controversias
                incluye versiones, observaciones y descargo.
        """
        casos = ExpedienteCancelacion.objects.filter(id_prestacion_id=id_prestacion,
            id_prestacion__id_profesional__id_usuario=request.user).defer("evidencia_contenido","evidencia_descargo").order_by("-pk")
        moneda = Pago.objects.filter(id_prestacion_id=id_prestacion,
            id_prestacion__id_profesional__id_usuario=request.user).values_list("moneda", flat=True).first()
        from .liquidacion_cancelacion_e3 import LiquidacionCancelacionE3
        liquidaciones = {liq["id_expediente_id"]: liq for liq in LiquidacionCancelacionE3.objects.filter(
            id_expediente__in=casos).values("id_expediente_id", "estado", "monto_devolucion", "cargo_autorizado")}
        return Response({"casos": [{"id": e.pk, "estado": e.estado, "hechos": e.descripcion if e.controversia else None,
            "moneda": moneda, "liquidacion": liquidaciones.get(e.pk),
            "tipo": "CONTROVERSIA" if e.controversia else "CANCELACION",
            "hitos_cuestionados": (e.controversia or {}).get("hitos_cuestionados", []),
            "obligaciones": (e.controversia or {}).get("obligaciones"), "entregas": (e.controversia or {}).get("entregas", []),
            "descargo": ((e.controversia or {}).get("descargo") or {}).get("posicion"), "decision": e.decision,
            "fundamento": e.comunicacion_partes, "monto_trabajo": e.monto_trabajo, "devolucion": e.devolucion_propuesta,
            **(historial_entregas(e.id_prestacion) if e.controversia else {"versiones":[],"observaciones":[]})} for e in casos]})

    @transaction.atomic
    def post(self, request, id_prestacion):
        """Registra la posición y la evidencia opcional del titular en el expediente bloqueado.

        Args:
            request (Request): Solicitud del profesional con posición, expediente y posible
                archivo.
            id_prestacion (int): Prestación a la que debe pertenecer el caso.

        Returns:
            Response: HTTP 201 al guardar o 409 si ya se resolvió o tiene respuesta.

        Raises:
            Http404: El expediente no pertenece al ámbito del titular.
            serializers.ValidationError: Los datos del descargo no son válidos.
        """
        entrada = DescargoSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        from django.shortcuts import get_object_or_404
        exp = get_object_or_404(self.casos(request,id_prestacion).select_for_update(of=("self",)), pk=entrada.validated_data.get("expediente"))
        if exp.estado != "PENDIENTE" or exp.controversia.get("descargo"):
            return Response({"mensaje": "El expediente ya tiene respuesta o resolución."}, status=409)
        evidencia = evidencia_validada(request.FILES.get("evidencia"))
        exp.evidencia_descargo = evidencia.pop("evidencia_contenido", None)
        exp.controversia["descargo"] = {**entrada.validated_data, **evidencia,
            "usuario": request.user.pk, "fecha": ahora_funcional().isoformat()}
        exp.save(update_fields=["controversia", "evidencia_descargo"])
        registrar_evento_trazabilidad(usuario=request.user, entidad_tipo="expediente_cancelacion_e3",
            entidad_id=exp.pk, accion="PRESENTAR_DESCARGO", detalle_resumido="Respuesta del titular registrada.")
        return Response({"mensaje": "Descargo incorporado al expediente."}, status=201)


def permite_reabrir(exp, prestacion):
    """Evalúa si aún se admite revisar una controversia resuelta sin liquidación ni resolución del
    reclamo.

    Args:
        exp (ExpedienteCancelacion): Evaluación que se desea revisar.
        prestacion (PrestacionServicio): Contrato relacionado, aún en ejecución.

    Returns:
        bool: Indica si el caso se puede reabrir sin superponer otro expediente pendiente.
    """
    from .liquidacion_cancelacion_e3 import LiquidacionCancelacionE3
    return bool(exp.controversia and exp.estado == "RESUELTO" and prestacion.estado == "CONTRATADA"
        and not ResolucionReclamo.objects.filter(id_reclamo_id=exp.id_reclamo_id).exists()
        and not LiquidacionCancelacionE3.objects.filter(id_expediente=exp).exists()
        and not ExpedienteCancelacion.objects.filter(id_prestacion=prestacion, estado="PENDIENTE").exists())


class RevisarResolucion(APIView):
    """Permite a administración reabrir una evaluación fundada antes de su cierre económico."""
    authentication_classes = [SesionSkillyAuthentication]
    permission_classes = [EsAdministracionSkilly]

    @transaction.atomic
    def post(self, request, id_expediente):
        """Archiva la evaluación anterior y restituye el estado pendiente bajo bloqueo del
        contrato.

        Args:
            request (Request): Sesión de administración y motivo de revisión.
            id_expediente (int): Expediente cuya decisión se solicita revisar.

        Returns:
            Response: Expediente actualizado o 409 si el estado impide otra evaluación.

        Raises:
            Http404: No existe el expediente.
            serializers.ValidationError: Falta una motivación válida.
        """
        from django.shortcuts import get_object_or_404
        exp = get_object_or_404(ExpedienteCancelacion.objects.select_for_update(), pk=id_expediente)
        prestacion = PrestacionServicio.objects.select_for_update().get(pk=exp.id_prestacion_id)
        entrada = DescargoSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        if not permite_reabrir(exp, prestacion):
            return Response({"mensaje": "El estado contractual o económico impide reabrir esta evaluación."}, status=409)
        # Se conserva la decisión completa antes de limpiar los campos de la evaluación vigente.
        exp.controversia.setdefault("revisiones", []).append({
            "decision":exp.decision, "fundamento":exp.fundamento, "evaluacion":exp.controversia.pop("evaluacion", {}),
            "resuelta_por": exp.id_administrador, "resuelta_el":exp.fecha_resolucion.isoformat(),
            "trabajo":str(exp.monto_trabajo), "total":str(exp.monto_total), "devolucion":str(exp.devolucion_propuesta),
            "comunicacion_partes":exp.comunicacion_partes,
            "motivo_revision":entrada.validated_data["posicion"], "reabierta_por":request.user.pk,
            "fecha":ahora_funcional().isoformat()})
        exp.estado = "PENDIENTE"
        campos = ["decision","fundamento","comunicacion_partes","fecha_resolucion","id_administrador","monto_total","monto_trabajo",
            "cargo_teorico","cargo_ejecutado","devolucion_propuesta","porcentaje_referencia"]
        for campo in campos:
            setattr(exp,campo,None)
        exp.save(update_fields=["estado","controversia",*campos])
        registrar_evento_trazabilidad(usuario=request.user, entidad_tipo="expediente_cancelacion_e3",
            entidad_id=exp.pk, accion="REVISAR_RESOLUCION", detalle_resumido="Revisión fundada registrada antes de la liquidación.")
        return Response({"expediente": _datos_expediente_admin(exp)})
