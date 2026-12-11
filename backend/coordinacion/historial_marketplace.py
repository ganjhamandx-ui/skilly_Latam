"""Cronología administrativa de una solicitud directa, reconstruida en lectura."""
from django.db.models import Q

from backoffice.models import EventoTrazabilidad
from pagos.models import Pago, ReversaPago
from reagendamientos.models import EventoReagendamiento
from seguimiento.aceptacion_politica_e3 import AceptacionPoliticaCancelacion
from seguimiento.conciliacion_reversas_e3 import ConciliacionReversaE3
from seguimiento.expedientes_cancelacion_e3 import ExpedienteCancelacion
from seguimiento.liquidacion_cancelacion_e3 import LiquidacionCancelacionE3
from seguimiento.models import AvanceServicio, Entrega, ReclamoPrestacion, ResolucionReclamo

from .models import AsignacionSolicitud
from .realizacion import ACCION


def historial_marketplace(solicitud, asociaciones, coordinaciones, prestacion):
    """Compone la cronología administrativa a partir de registros ya persistidos.

    Args:
        solicitud (SolicitudServicio): Solicitud cuyo contacto inicia el historial.
        asociaciones (Iterable[SolicitudProfesional]): Asociaciones que identifican el envío al
            titular.
        coordinaciones (Iterable[CoordinacionSolicitud]): Movimientos internos con su
            responsable.
        prestacion (PrestacionServicio o None): Ámbito de pagos, entregas y controversias, si
            existe.

    Returns:
        list[dict]: Eventos con fecha, acción, responsable y detalle en orden ascendente.
    """
    eventos = []
    contacto = f"Contacto empresarial #{solicitud.id_contacto_id}"

    def agregar(fecha, accion, responsable=None, detalle=""):
        """Añade al historial únicamente actuaciones con fecha registrada.

        Args:
            fecha (datetime o None): Instante de la operación.
            accion (str): Actuación observada.
            responsable (str o None): Identificación disponible del actor.
            detalle (str): Contexto del cambio.
        """
        if fecha is not None:
            eventos.append(dict(fecha=fecha, accion=accion, responsable=responsable, detalle=detalle))

    agregar(solicitud.fecha_solicitud, "Solicitud recibida", contacto)
    for asociacion in asociaciones:
        if asociacion.tipo_asociacion == "DIRECTA":
            agregar(asociacion.fecha_asociacion, "Solicitud enviada al titular",
                    detalle=f"Profesional #{asociacion.id_profesional_id}")

    for fila in AsignacionSolicitud.objects.filter(id_solicitud=solicitud).select_related("id_usuario_skilly"):
        agregar(fila.fecha_asignacion, "Asignación administrativa", fila.id_usuario_skilly.correo)
    for fila in coordinaciones:
        if fila.tipo == ACCION:
            agregar(fila.fecha_registro, "Primera reunión realizada", fila.id_usuario_skilly.correo, fila.detalle)
        else:
            agregar(fila.fecha_registro, fila.tipo, fila.id_usuario_skilly.correo, fila.estado_resultante)

    auditoria = Q(entidad_tipo="solicitud_servicio", entidad_id=solicitud.pk) & ~Q(accion="ENVIAR_SOLICITUD_SERVICIO")
    if prestacion:
        pagos = Pago.objects.filter(id_prestacion=prestacion)
        entregas = Entrega.objects.filter(id_prestacion=prestacion)
        avances = AvanceServicio.objects.filter(id_prestacion=prestacion)
        reclamos = ReclamoPrestacion.objects.filter(id_prestacion=prestacion)
        expedientes = ExpedienteCancelacion.objects.filter(id_prestacion=prestacion)
        entidades = {
            "avance_servicio": avances, "entrega": entregas, "reclamo_prestacion": reclamos,
            "expediente_cancelacion_e3": expedientes,
            "resolucion_reclamo": ResolucionReclamo.objects.filter(id_reclamo__in=reclamos),
            "liquidacion_cancelacion_e3": LiquidacionCancelacionE3.objects.filter(id_expediente__in=expedientes),
            "reversa_pago": ReversaPago.objects.filter(id_pago__in=pagos),
            "conciliacion_reversa_e3": ConciliacionReversaE3.objects.filter(id_pago__in=pagos),
        }
        for tipo, filas in entidades.items():
            auditoria |= Q(entidad_tipo=tipo, entidad_id__in=filas.values("pk"))
        aceptaciones = AceptacionPoliticaCancelacion.objects.filter(id_prestacion=prestacion)
        contratos = set(EventoTrazabilidad.objects.filter(entidad_tipo="aceptacion_contrato",
                        entidad_id__in=aceptaciones.values("pk"), accion="ACEPTAR_CONDICIONES")
                        .values_list("entidad_id", flat=True))
        for aceptacion in aceptaciones:
            titulo = "Condiciones aceptadas" if aceptacion.pk in contratos else "Política de cancelación aceptada"
            agregar(aceptacion.fecha_aceptacion, titulo, contacto)
        agregar(prestacion.fecha_confirmacion, "Contratación confirmada", detalle=f"Prestación #{prestacion.pk}")
        agregar(prestacion.fecha_cierre, "Cierre de la prestación", detalle=f"Prestación #{prestacion.pk}")
        for pago in pagos.prefetch_related("historialestadopago_set__id_usuario_skilly"):
            estados = set()
            for cambio in pago.historialestadopago_set.all():
                estados.add(cambio.estado_nuevo)
                agregar(cambio.fecha_cambio, cambio.estado_nuevo,
                        cambio.id_usuario_skilly.correo if cambio.id_usuario_skilly_id else None,
                        f"Pago #{pago.pk}")
            for estado, fecha in (("RETENIDO", pago.fecha_retencion), ("LIBERADO", pago.fecha_liberacion)):
                if estado not in estados:
                    agregar(fecha, estado, detalle=f"Pago #{pago.pk}")
        for evento in EventoReagendamiento.objects.filter(reagendamiento__prestacion_id=prestacion.pk):
            agregar(evento.fecha, evento.accion, evento.actor, f"Reagendamiento #{evento.reagendamiento_id}")
        # Las cancelaciones de agenda pueden existir sin un reclamo de incumplimiento.
        auditoria |= Q(entidad_tipo="prestacion_servicio", entidad_id=prestacion.pk,
                       accion__icontains="CANCEL")
    for evento in EventoTrazabilidad.objects.filter(auditoria).select_related("id_usuario").order_by("pk"):
        responsable = evento.id_usuario.correo if evento.id_usuario_id else None
        if evento.accion in ("RETIRAR_SOLICITUD", "ACEPTAR_ENTREGA_EMPRESA", "REGISTRAR_OBSERVACION_ENTREGA"):
            responsable = contacto
        agregar(evento.fecha_evento, evento.accion, responsable, evento.detalle_resumido)
    return sorted(eventos, key=lambda fila: fila["fecha"])
