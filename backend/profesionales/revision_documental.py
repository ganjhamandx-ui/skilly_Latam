"""Reglas compartidas de revisión documental: cada documento es individual.

REEMPLAZADA mantiene el vínculo histórico y excluye esa versión del
cómputo actual. Nunca inferimos versiones solo por tipo (puede haber
varios certificados independientes con el mismo tipo).
"""

from .models import Profesional, SolicitudValidacion, ValidacionDocumento


def bloquear_solicitud_documental(id_validacion):
    """Bloquea el perfil antes de la solicitud en la transacción del llamante.

    Args:
        id_validacion (int): Identificador de la validación cuya ronda se revisa.

    Returns:
        SolicitudValidacion o None: Solicitud con su titular y usuario si la relación sigue
            vigente.
    """
    solicitudes = SolicitudValidacion.objects.filter(pk=id_validacion)
    # Todas las escrituras de la ronda toman los bloqueos en este orden para evitar esperas circulares.
    perfil = (
        Profesional.objects.select_for_update(of=("self",))
        .filter(pk__in=solicitudes.values("id_profesional_id"))
        .first()
    )
    if perfil is None:
        return None
    return (
        solicitudes.select_for_update(of=("self",))
        .select_related("id_profesional", "id_profesional__id_usuario")
        .filter(id_profesional=perfil)
        .first()
    )


def documentos_vigentes(solicitud, bloquear=False):
    """Obtiene las revisiones que no fueron sustituidas por otra versión.

    Args:
        solicitud: SolicitudValidacion cuyas revisiones se consultan.
        bloquear (bool): Solicita select_for_update; el llamador debe mantener
            una transacción cuando el motor requiera ese contexto.

    Returns:
        list[ValidacionDocumento]: Revisiones con su documento relacionado,
        ordenadas por identificador de documento y sin estado REEMPLAZADA.
    """
    qs = (ValidacionDocumento.objects
          .select_related("id_documento")
          .filter(id_validacion=solicitud)
          .exclude(estado_revision="REEMPLAZADA"))
    if bloquear:
        qs = qs.select_for_update()
    return list(qs.order_by("id_documento_id"))


def revision_completa(solicitud):
    """Comprueba que exista al menos un documento vigente y todos estén aprobados.

    Args:
        solicitud: Solicitud de validación y profesional esperado.

    Returns:
        bool: True si cada revisión vigente está APROBADA y pertenece al mismo
        profesional de la solicitud. Una colección vacía devuelve False.
    """
    vigentes = documentos_vigentes(solicitud)
    return bool(vigentes) and all(
        v.estado_revision == "APROBADA"
        and v.id_documento.id_profesional_id == solicitud.id_profesional_id
        for v in vigentes
    )


def permite_correcciones(profesional, solicitud):
    """Comprueba si la devolución formal abrió la ronda de sustituciones.

    Args:
        profesional (Profesional): Titular del expediente.
        solicitud (SolicitudValidacion o None): Última solicitud considerada.

    Returns:
        bool: Verdadero si la solicitud fue rechazada y el perfil aún no está aprobado.
    """
    return (solicitud is not None and solicitud.estado == "RECHAZADA"
            and profesional.estado_validacion != "APROBADO")


def puede_reenviar_correcciones(profesional, solicitud):
    """Determina si ya puede enviarse una ronda corregida a revisión.

    Args:
        profesional (Profesional): Titular de las versiones.
        solicitud (SolicitudValidacion o None): Expediente devuelto.

    Returns:
        bool: Exige versiones reemplazadas y pendientes, sin rechazos todavía por corregir.
    """
    if not permite_correcciones(profesional, solicitud):
        return False
    revisiones = ValidacionDocumento.objects.filter(
        id_validacion=solicitud, id_documento__id_profesional=profesional,
    )
    estados = set(revisiones.values_list("estado_revision", flat=True))
    return {"REEMPLAZADA", "PENDIENTE"} <= estados and "RECHAZADA" not in estados
