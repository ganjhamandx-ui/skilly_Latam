"""Siguiente gestión interna admisible según el expediente persistido."""
from solicitudes.models import ReservaDisponibilidad
from .models import PrestacionServicio, SolicitudProfesional


def gestion_precontractual(solicitud, asociaciones, reservas, prestacion):
    if not solicitud.id_servicio_id or prestacion is not None:
        return None
    titular = solicitud.id_servicio.id_profesional_id
    if not asociaciones:
        if solicitud.estado == "RECIBIDA" and any(
            r.estado in {"ACTIVA", "PENDIENTE_PAGO"} and r.id_disponibilidad.id_profesional_id == titular
            for r in reservas
        ):
            return "PROPONER"
        return None
    if len(asociaciones) != 1 or asociaciones[0].id_profesional_id != titular:
        return None
    a = asociaciones[0]
    if a.tipo_asociacion == "DIRECTA":
        if solicitud.estado == "ACEPTADA_PROFESIONAL" and a.estado == "ACEPTADO":
            return "PREPARAR"
        if solicitud.estado == "RECHAZO_POR_COMUNICAR" and a.estado == "RECHAZADO":
            return "COMUNICAR_RECHAZO"
    if solicitud.estado == "RECIBIDA" and a.tipo_asociacion == "PROPUESTO":
        return {"PENDIENTE": "CONFIRMAR", "ACEPTADO": "PREPARAR"}.get(a.estado)
    return None


def consultar_gestion(solicitud):
    """La escritura llamante ya posee el bloqueo de la solicitud."""
    return gestion_precontractual(
        solicitud, list(SolicitudProfesional.objects.filter(id_solicitud=solicitud)),
        ReservaDisponibilidad.objects.filter(id_solicitud=solicitud).select_related("id_disponibilidad"),
        PrestacionServicio.objects.filter(id_solicitud=solicitud).first(),
    )
