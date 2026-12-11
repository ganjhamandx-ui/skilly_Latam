"""Recibe y valida nuevas versiones de documentos profesionales."""

from acceso.authentication import SesionSkillyAuthentication

import uuid
import zipfile

from django.core.files.storage import default_storage
from django.db import transaction
from django.http import FileResponse, Http404
from django.views.decorators.csrf import csrf_protect
from django.utils.decorators import method_decorator
from config.reloj_demo import ahora_funcional

from rest_framework import status
from rest_framework.parsers import MultiPartParser, FormParser
from acceso.permissions import EsProfesional
from rest_framework.response import Response
from rest_framework.views import APIView

from profesionales.models import Profesional, DocumentoProfesional, SolicitudValidacion, ValidacionDocumento
from profesionales.serializers import DocumentoProfesionalSerializer
from profesionales.revision_documental import permite_correcciones


LIMITE_BYTES = 10 * 1024 * 1024
DIRECTORIO_PRIVADO = "skilly/documentos_profesionales/"


def obtener_profesional(request):
    """Obtiene el perfil únicamente cuando el usuario tiene rol PROFESIONAL.

    Args:
        request: Petición con el usuario autenticado.

    Returns:
        Profesional | None: Primer perfil asociado o None si falta o el rol
        no corresponde; no comprueba su estado de validación.
    """
    if getattr(request.user, "rol", None) != "PROFESIONAL":
        return None

    return Profesional.objects.filter(
        id_usuario=request.user
    ).first()


def detectar_extension(archivo):
    """Contrasta la extensión del nombre con la firma inicial del archivo.

    Para DOCX también examina el índice del contenedor: exige las entradas de
    Word, limita su cantidad y tamaño declarado y rechaza nombres de macros o
    ejecutables. No valida íntegramente el documento ni acredita que sea inocuo.

    Args:
        archivo: Archivo con name, read y seek, cuyo cursor comienza en cero.

    Returns:
        str | None: Extensión admitida, incluido .jpeg, o None si no coincide
        con las comprobaciones. Restablece el cursor tras leer la cabecera y
        tras inspeccionar el contenido de un contenedor DOCX reconocido.
    """
    nombre = str(archivo.name).replace("\\", "/").split("/")[-1]
    extension = ("." + nombre.rsplit(".", 1)[-1].lower()) if "." in nombre else ""
    admitidas = {".pdf", ".jpg", ".jpeg", ".png", ".docx", ".doc"}
    if extension not in admitidas:
        return None
    cabecera = archivo.read(16)
    archivo.seek(0)
    if extension == ".pdf" and cabecera.startswith(b"%PDF-"):
        return extension
    if extension in (".jpg", ".jpeg") and cabecera.startswith(bytes.fromhex("FFD8FF")):
        return extension
    if extension == ".png" and cabecera.startswith(bytes.fromhex("89504E470D0A1A0A")):
        return extension
    if extension == ".doc" and cabecera.startswith(bytes.fromhex("D0CF11E0A1B11AE1")):
        return extension
    if extension == ".docx" and zipfile.is_zipfile(archivo):
        try:
            with zipfile.ZipFile(archivo) as paquete:
                nombres = set(paquete.namelist())
                if ("[Content_Types].xml" in nombres and
                        "word/document.xml" in nombres and
                        not any(n.lower().endswith(("vbaproject.bin", ".exe")) for n in nombres) and
                        len(nombres) <= 2000 and
                        sum(x.file_size for x in paquete.infolist()) <= 100 * 1024 * 1024):
                    return extension
        except (zipfile.BadZipFile, OSError, ValueError):
            pass
        finally:
            archivo.seek(0)
    return None


@method_decorator(csrf_protect, name="dispatch")
class SubirDocumentoProfesionalView(APIView):
    """Recibe archivos multipart privados y conserva el historial de versiones rechazadas."""
    authentication_classes = [SesionSkillyAuthentication]
    permission_classes = [EsProfesional]
    parser_classes = [MultiPartParser, FormParser]
    http_method_names = ["post", "options"]

    def post(self, request):
        """Guarda un documento nuevo o sustituye una revisión individual rechazada.

        Args:
            request: Petición multipart con archivo, tipo_documento y, para una
                corrección, id_documento_reemplazado del mismo profesional y tipo.

        Returns:
            Response: 201 con el documento privado, 400 por datos o archivo
            inválidos, 403 si falta el perfil autorizado o 409 por restricciones
            del proceso. Durante la validación inicial solo se permite corregir
            documentos rechazados; un perfil APROBADO puede agregar otros nuevos.

        La base de datos conserva el documento sustituido y marca su revisión como
        REEMPLAZADA. Si falla la persistencia después de guardar el archivo, se
        intenta eliminar la nueva referencia; los errores no tratados se propagan.
        """
        profesional = obtener_profesional(request)

        if profesional is None:
            return Response(
                {"mensaje": "No existe un perfil profesional autorizado."},
                status=status.HTTP_403_FORBIDDEN,
            )

        archivo = request.FILES.get("archivo")
        tipo = str(request.data.get("tipo_documento") or "").strip()

        if archivo is None:
            return Response(
                {"archivo": ["Selecciona un documento."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not tipo or len(tipo) > 60:
            return Response(
                {"tipo_documento": ["Indica un tipo de documento valido."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if archivo.size <= 0 or archivo.size > LIMITE_BYTES:
            return Response(
                {"archivo": ["El documento debe tener entre 1 byte y 10 MB."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        extension = detectar_extension(archivo)

        if extension is None:
            return Response(
                {"archivo": ["Solo se admiten PDF, JPG, PNG, DOCX y DOC validos."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        reemplazado_raw = request.data.get("id_documento_reemplazado")
        reemplazado_id = None
        if reemplazado_raw not in (None, ""):
            try:
                reemplazado_id = int(reemplazado_raw)
                if reemplazado_id < 1:
                    raise ValueError
            except (TypeError, ValueError):
                return Response({"mensaje": "Documento a reemplazar inválido."}, status=400)

        nombre_original = str(archivo.name).replace(chr(92), "/").split("/")[-1]

        if not nombre_original or len(nombre_original) > 255:
            return Response(
                {"archivo": ["El nombre del archivo no es valido."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        nombre_privado = (
            DIRECTORIO_PRIVADO
            + str(profesional.id_profesional)
            + "/"
            + uuid.uuid4().hex
            + extension
        )

        referencia = None

        # La carga y la revisión administrativa bloquean primero el perfil y
        # después la solicitud, antes de consultar o modificar sus documentos.
        try:
            with transaction.atomic():
                perfil = (Profesional.objects.select_for_update()
                    .get(pk=profesional.pk))
                solicitud = (SolicitudValidacion.objects
                    .select_for_update()
                    .filter(id_profesional=perfil)
                    .order_by("-fecha_solicitud", "-id_validacion")
                    .first())
                validado = perfil.estado_validacion == "APROBADO"

                anterior = None
                if reemplazado_id is not None:
                    # Ninguna sustitución de documentos aprobados ni de archivos
                    # ajenos: solo correcciones rechazadas de la solicitud inicial.
                    if not permite_correcciones(perfil, solicitud):
                        raise ValueError(
                            "Solo puedes corregir un documento rechazado cuando SKILLY devuelve la solicitud."
                        )
                    anterior = (ValidacionDocumento.objects.select_for_update()
                        .select_related("id_documento")
                        .filter(id_validacion=solicitud,
                                id_documento_id=reemplazado_id).first())
                    if (anterior is None
                        or anterior.id_documento.id_profesional_id != perfil.pk
                        or anterior.id_documento.tipo_documento != tipo):
                        raise ValueError(
                            "Solo puedes reemplazar el documento rechazado indicado, del mismo tipo."
                        )
                    if anterior.estado_revision == "REEMPLAZADA":
                        raise ValueError("Ya enviaste una corrección para este rechazo.")
                    if anterior.estado_revision == "PENDIENTE":
                        raise ValueError("Este documento está pendiente de revisión. Solo puedes corregirlo si SKILLY lo rechaza.")
                    if anterior.estado_revision != "RECHAZADA" or not (anterior.observacion or "").strip():
                        raise ValueError("Solo puedes corregir un documento rechazado por SKILLY.")
                elif solicitud is not None and not validado:
                    raise ValueError(
                        "La documentación inicial ya fue enviada. No puedes agregar documentos nuevos hasta completar la validación profesional. Solo puedes corregir archivos rechazados."
                    )

                if solicitud is None and not validado and DocumentoProfesional.objects.filter(
                    id_profesional=perfil, tipo_documento__iexact=tipo,
                    nombre_archivo__iexact=nombre_original,
                ).exists():
                    raise ValueError(
                        "Ya adjuntaste un archivo con ese nombre y tipo. Puedes adjuntar otro antecedente distinto."
                    )

                # Solo guardamos el archivo una vez comprobados los permisos.
                referencia = default_storage.save(nombre_privado, archivo)
                documento = DocumentoProfesional.objects.create(
                    id_profesional=perfil,
                    tipo_documento=tipo,
                    nombre_archivo=nombre_original,
                    referencia_archivo=referencia,
                    visibilidad="PRIVADO",
                    estado="PENDIENTE",
                    fecha_carga=ahora_funcional(),
                )

                if anterior is not None:
                    ValidacionDocumento.objects.create(
                        id_validacion=solicitud,
                        id_documento=documento,
                        estado_revision="PENDIENTE",
                        observacion=None,
                    )
                    anterior.estado_revision = "REEMPLAZADA"
                    anterior.save(update_fields=["estado_revision"])
                    anterior.id_documento.estado = "REEMPLAZADO"
                    anterior.id_documento.save(update_fields=["estado"])

        except ValueError as error:
            if referencia:
                default_storage.delete(referencia)
            return Response({"mensaje": str(error)}, status=status.HTTP_409_CONFLICT)
        except Exception:
            if referencia:
                try:
                    default_storage.delete(referencia)
                except Exception:
                    pass
            raise

        salida = DocumentoProfesionalSerializer(documento)

        return Response(
            {
                "mensaje": "Documento cargado correctamente.",
                "documento": salida.data,
            },
            status=status.HTTP_201_CREATED,
        )


class DescargarDocumentoProfesionalView(APIView):
    """Entrega como adjuntos los documentos pertenecientes al profesional autenticado."""
    authentication_classes = [SesionSkillyAuthentication]
    permission_classes = [EsProfesional]
    http_method_names = ["get", "head", "options"]

    def get(self, request, id_documento):
        """Descarga un archivo propio con ruta privada y extensión admitida.

        Args:
            request: Petición del profesional propietario.
            id_documento (int): Identificador del documento solicitado.

        Returns:
            FileResponse | Response: Archivo sin caché o respuesta 403 si no
            existe un perfil autorizado.

        Raises:
            Http404: Si el documento no pertenece al perfil, la ruta es inválida,
                el archivo no existe o su extensión no está admitida.
            OSError: Si el almacenamiento falla al abrir el archivo.
        """
        profesional = obtener_profesional(request)

        if profesional is None:
            return Response(
                {"mensaje": "Acceso no autorizado."},
                status=status.HTTP_403_FORBIDDEN,
            )

        documento = DocumentoProfesional.objects.filter(
            id_documento=id_documento,
            id_profesional=profesional,
        ).first()

        if documento is None:
            raise Http404

        referencia = documento.referencia_archivo or ""

        prefijo = (
            DIRECTORIO_PRIVADO
            + str(profesional.id_profesional)
            + "/"
        )

        if (
            not referencia.startswith(prefijo)
            or ".." in referencia.split("/")
            or chr(92) in referencia
        ):
            raise Http404

        if not default_storage.exists(referencia):
            raise Http404

        extension = referencia.rsplit(".", 1)[-1].lower()
        tipos = {
            "pdf": "application/pdf",
            "jpg": "image/jpeg",
            "png": "image/png",
            "jpeg": "image/jpeg",
            "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "doc": "application/msword",
        }

        tipo_contenido = tipos.get(extension)

        if tipo_contenido is None:
            raise Http404

        respuesta = FileResponse(
            default_storage.open(referencia, "rb"),
            as_attachment=True,
            filename=documento.nombre_archivo,
            content_type=tipo_contenido,
        )

        respuesta["Cache-Control"] = "private, no-store"
        respuesta["X-Content-Type-Options"] = "nosniff"

        return respuesta
