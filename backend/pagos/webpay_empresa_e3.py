"""Webpay Plus exclusivo sandbox (E3 SKILLY).
La transferencia existente permanece intacta. No se realizan cargos reales.
"""
from datetime import datetime, timedelta
from hashlib import sha256
import re
from decimal import Decimal, ROUND_HALF_UP, InvalidOperation
from urllib.parse import urlencode

from django.conf import settings
from django.db import transaction
from django.http import HttpResponseRedirect
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from config.reloj_demo import ahora_funcional, restricciones_temporales_activas
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_exempt, csrf_protect
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.exceptions import ValidationError

from backoffice.models import ParametroSistema
from backoffice.services import registrar_evento_trazabilidad
from config.origenes import normalizar_origen_frontend
from coordinacion.models import PrestacionServicio
from marketplace.serializers import normalizar_precio
from solicitudes.models import ReservaDisponibilidad, Disponibilidad
from solicitudes.referencias import leer_referencia_seguimiento, crear_referencia_seguimiento
from .models import Pago, HistorialEstadoPago
from seguimiento.aceptacion_politica_e3 import bloquear_pago_sin_aceptacion
from .serializers import PagoEstadoComunicableSerializer
from .webpay_cliente_e3 import url_pago_valida, iniciar, confirmar, consultar_estado, autorizacion_valida, ErrorWebpay, RUTA_RETORNO_WEBPAY

PENDIENTE='PENDIENTE_WEBPAY'
RECHAZADO='WEBPAY_RECHAZADO'
REVISION='WEBPAY_REVISION_MANUAL'
ANULADO='WEBPAY_ANULADO'
RETENIDO_REVISION='RETENIDO_REVISION_AGENDA'


def origen_frontend():
    """Devuelve el origen frontend normalizado para construir destinos de retorno.

    Returns:
        str: Origen validado por la política local de configuración.

    Raises:
        ErrorWebpay: Si FRONTEND_ORIGIN no satisface esa política.
    """
    try:
        return normalizar_origen_frontend(settings.FRONTEND_ORIGIN)
    except ValueError:
        raise ErrorWebpay('El origen local del frontend no es válido.') from None


def retorno_webpay():
    """Devuelve la URL del callback añadiendo la ruta fija al origen validado.

    Raises:
        ErrorWebpay: Si el origen frontend no es válido.
    """
    return origen_frontend() + RUTA_RETORNO_WEBPAY


def sesion_pago(id_pago):
    """Devuelve el identificador de sesión Webpay derivado del id de pago recibido."""
    return f'SKSE3{id_pago}'
def orden_pago(id_pago):
    """Devuelve la orden Webpay estable derivada del id de pago recibido."""
    return f'SKWE3{id_pago}'


ABANDONADO = 'WEBPAY_ABANDONADO'
VIGENCIA_INTEGRACION = timedelta(minutes=10)


def huella(token):
    """Calcula la referencia que permite cotejar un intento sin copiar el token en el historial.

    Args:
        token (str): Identificador confidencial entregado por Webpay.

    Returns:
        str: Resumen SHA-256 hexadecimal.
    """
    return sha256(token.encode()).hexdigest()


def bloquear_pago(consulta):
    """Bloquea la prestación antes del pago y vuelve a evaluar la búsqueda dentro de la
    transacción.

    Args:
        consulta (QuerySet): Pagos filtrados por los datos conocidos del intento.

    Returns:
        Pago o None: Primera coincidencia bajo bloqueo o ausencia de una coincidencia vigente.
    """
    prestacion_id = consulta.values_list('id_prestacion_id', flat=True).first()
    if prestacion_id is None:
        return None
    PrestacionServicio.objects.select_for_update().only('id_prestacion').get(pk=prestacion_id)
    return consulta.select_for_update(of=('self',)).first()


def inicio_actual(pago):
    """Localiza el último inicio pendiente para separar los reintentos de una misma compra.

    Args:
        pago (Pago): Pago cuyo historial contiene los intentos de integración.

    Returns:
        HistorialEstadoPago o None: Última fila de inicio por clave primaria.
    """
    return HistorialEstadoPago.objects.filter(id_pago_id=pago.pk, estado_nuevo=PENDIENTE).order_by('-pk').first()


def datos_intento(pago):
    """Reconstruye la orden y la sesión del intento sin invalidar identificadores históricos.

    Args:
        pago (Pago): Pago con su token vigente y el historial de inicios.

    Returns:
        tuple: Orden, sesión y destino registrado, vacío para intentos antiguos.

    Raises:
        ErrorWebpay: La huella del inicio no coincide con el token actual.
    """
    fila = inicio_actual(pago)
    if fila and (fila.observacion or '').startswith('Inicio Webpay · '):
        _, digest, destino, *_ = fila.observacion.split(' · ')
        if not pago.referencia_transaccion or digest != huella(pago.referencia_transaccion):
            raise ErrorWebpay('El intento requiere conciliación de su identificador.')
        return f'WPI{fila.pk}', f'SPI{fila.pk}', destino
    return orden_pago(pago.pk), sesion_pago(pago.pk), ''


def recuperacion_inicializada(pago, respuesta, identidad):
    """Determina si un intento inicializado admite continuación o exige esperar la conciliación.

    Args:
        pago (Pago): Registro local con los hitos económicos del intento.
        respuesta (dict): Respuesta de estado con fecha y código del proveedor.
        identidad (bool): Coincidencia de identidad económica ya comprobada.

    Returns:
        str: revision ante inconsistencias, continuar en vigencia, caducado con código -2 y
            plazo cumplido o pendiente si los datos son insuficientes.
    """
    if (not identidad or pago.estado_pago not in (PENDIENTE, ABANDONADO)
            or pago.fecha_pago or pago.fecha_retencion or pago.fecha_liberacion
            or respuesta.get('authorization_code') or respuesta.get('card_detail')):
        return 'revision'
    instante = respuesta.get('transaction_date')
    try:
        inicio = parse_datetime(instante) if isinstance(instante, str) else None
    except ValueError:
        inicio = None
    if inicio is None or timezone.is_naive(inicio):
        return 'pendiente'
    # La vigencia pertenece al proveedor y se calcula con tiempo real, también en demostración.
    edad = timezone.now() - inicio
    codigo = respuesta.get('response_code')
    if edad >= VIGENCIA_INTEGRACION and type(codigo) is int and codigo == -2:
        return 'caducado'
    if timedelta(0) <= edad < VIGENCIA_INTEGRACION and codigo is None:
        return 'continuar'
    return 'pendiente'


def contexto_pago(prestacion):
    """Calcula importes desde la oferta y la comisión configurada en el servidor.

    Args:
        prestacion (PrestacionServicio): Prestación PENDIENTE_CONTRATACION con
            condiciones comunicadas y servicio del mismo profesional.

    Returns:
        dict: Total CLP entero positivo, porcentaje a cuatro decimales, comisión
        y neto profesional. Usa ROUND_HALF_UP para porcentaje y comisión en centavos.

    Raises:
        ValueError: Si estado, condiciones, oferta, precio o comisión no son válidos.
    """
    if prestacion.estado != 'PENDIENTE_CONTRATACION' or not str(prestacion.condiciones_comunicadas or '').strip():
        raise ValueError('La prestación no está habilitada para contratar y pagar.')
    servicio = prestacion.id_solicitud.id_servicio
    if not servicio or servicio.id_profesional_id != prestacion.id_profesional_id:
        raise ValueError('La oferta no corresponde al profesional asignado.')
    try:
        precio=normalizar_precio(prestacion.id_solicitud.referencia_presupuesto or servicio.referencia_precio,permitir_vacio=False)
        cantidad, moneda=precio.split()
        monto=Decimal(cantidad)
    except (ValidationError, InvalidOperation, ValueError, AttributeError):
        raise ValueError('El servicio no tiene un precio final válido.')
    if moneda != 'CLP' or monto <= 0 or not monto.is_finite() or monto != monto.to_integral_value():
        raise ValueError('Webpay requiere un precio positivo en pesos chilenos enteros.')
    parametro=ParametroSistema.objects.filter(clave='comision_porcentaje').first()
    try:
        porcentaje=Decimal(str(parametro.valor_actual).strip())
    except (AttributeError,InvalidOperation,TypeError,ValueError):
        raise ValueError('La comisión de SKILLY no está configurada.')
    if not porcentaje.is_finite() or not Decimal('0') <= porcentaje <= Decimal('100'):
        raise ValueError('El porcentaje de comisión no es válido.')
    porcentaje=porcentaje.quantize(Decimal('.0001'),rounding=ROUND_HALF_UP)
    comision=(monto*porcentaje/Decimal(100)).quantize(Decimal('.01'),rounding=ROUND_HALF_UP)
    return {'monto_total':monto,'moneda':'CLP','porcentaje_comision_aplicado':porcentaje,
            'monto_comision':comision,'monto_neto_profesional':monto-comision}


def horario_pendiente(prestacion, bloquear=False):
    """Revalida el horario de la selección pendiente de pago más reciente.

    Args:
        prestacion (PrestacionServicio): Solicitud y profesional esperados.
        bloquear (bool): Añade select_for_update a reserva y bloque; requiere
            transacción activa cuando es verdadero.

    Returns:
        tuple: Reserva y bloque si pertenecen al profesional, el bloque está
        DISPONIBLE, no tiene otra reserva ACTIVA y su inicio es futuro;
        ``(None, None)`` si falta alguno o falla esa validación.
    """
    consulta=ReservaDisponibilidad.objects
    if bloquear: consulta=consulta.select_for_update()
    reserva=(consulta.filter(id_solicitud_id=prestacion.id_solicitud_id,
                             estado='PENDIENTE_PAGO').order_by('-fecha_reserva','-id_reserva').first())
    if not reserva:return None,None
    bloque_consulta=Disponibilidad.objects
    if bloquear:bloque_consulta=bloque_consulta.select_for_update()
    bloque=bloque_consulta.filter(id_disponibilidad=reserva.id_disponibilidad_id).first()
    if not bloque or bloque.id_profesional_id!=prestacion.id_profesional_id or bloque.estado!='DISPONIBLE':
        return None,None
    if ReservaDisponibilidad.objects.filter(id_disponibilidad=bloque,estado='ACTIVA').exclude(id_reserva=reserva.id_reserva).exists():
        return None,None
    try:
        momento=timezone.make_aware(datetime.combine(bloque.fecha,bloque.hora_inicio),timezone.get_current_timezone())
    except ValueError:return None,None
    if restricciones_temporales_activas() and momento <= ahora_funcional():
        return None, None
    return reserva,bloque


def retener_y_confirmar_reserva(pago, prestacion, ahora, motivo):
    """Retiene el pago autorizado y activa la reserva solo si la agenda sigue siendo compatible.

    Args:
        pago (Pago): Registro económico que el llamante mantiene bloqueado.
        prestacion (PrestacionServicio o None): Contrato que aporta el horario pendiente.
        ahora (datetime): Momento de verificación y retención.
        motivo (str): Fundamento que queda asociado al cambio de reserva.

    Returns:
        bool: Indica si se reservó el bloque. Si falla, el pago verificado queda retenido para
            revisión.
    """
    reserva,bloque=horario_pendiente(prestacion,bloquear=True) if prestacion else (None,None)
    agenda_ok=bool(prestacion and prestacion.estado=='PENDIENTE_CONTRATACION' and reserva and bloque)
    pago.estado_pago='RETENIDO' if agenda_ok else RETENIDO_REVISION
    pago.estado_verificacion='VERIFICADO'
    pago.fecha_pago=ahora
    pago.fecha_retencion=ahora
    pago.save(update_fields=['estado_pago','estado_verificacion','fecha_pago','fecha_retencion'])
    if agenda_ok:
        reserva.estado='ACTIVA'
        reserva.fecha_cambio=ahora
        reserva.motivo_cambio=motivo
        reserva.save(update_fields=['estado','fecha_cambio','motivo_cambio'])
        bloque.estado='RESERVADA'
        bloque.save(update_fields=['estado'])
    return agenda_ok


def redireccion(pago, resultado):
    """Construye el regreso al seguimiento con una referencia firmada nueva.

    Args:
        pago (Pago): Pago cuya solicitud aporta la identidad del seguimiento.
        resultado (str): Etiqueta de resultado para la interfaz, no prueba de autorización.

    Returns:
        HttpResponseRedirect: HTTP 302 al frontend con referencia y etiqueta Webpay.

    Raises:
        ErrorWebpay: Si el origen frontend configurado no es válido.
    """
    solicitud=pago.id_prestacion.id_solicitud
    referencia=crear_referencia_seguimiento(solicitud)
    query=urlencode({'referencia':referencia,'webpay':resultado})
    return HttpResponseRedirect(origen_frontend()+'/seguimiento?'+query)


def ambiente_disponible():
    """Habilita la integración sandbox en desarrollo ordinario."""
    return settings.DEBUG


@method_decorator(csrf_protect, name="dispatch")
class IniciarWebpayPlusEmpresaView(APIView):
    """Inicia pagos de integración por referencia privada, con protección CSRF."""
    authentication_classes=[]
    permission_classes=[AllowAny]

    def post(self,request,referencia):
        """Crea o reinicia un pago de prueba y obtiene su formulario de Webpay.

        Args:
            request (Request): Petición pública protegida por CSRF; los importes
                se calculan en el servidor y no se toman de su cuerpo.
            referencia (str): Referencia firmada de solicitud y contacto.

        Returns:
            Response: HTTP 201 con URL, token y ambiente TRANSBANK_INTEGRACION;
            400 por referencia inválida, 404 si falta prestación, 409 por política,
            horario, importes o pago incompatible, 502 por fallo del cliente Webpay
            y 503 si DEBUG no habilita el entorno.

        Note:
            Mantiene bloqueados prestación, solicitud, reserva y pago durante el
            inicio remoto. Solo reutiliza pagos WEBPAY_PLUS rechazados o anulados;
            un error que sale de la transacción revierte los cambios locales.
        """
        if not ambiente_disponible():
            return Response({'mensaje':'Webpay de pruebas no está disponible en este entorno.'},status=503)
        datos=leer_referencia_seguimiento(referencia)
        if datos is None:
            return Response({'mensaje':'Referencia de seguimiento inválida.'},status=400)
        try:
            with transaction.atomic():
                prestacion=(PrestacionServicio.objects.select_for_update(of=('self', 'id_solicitud'))
                    .select_related('id_solicitud','id_solicitud__id_servicio')
                    .filter(id_solicitud_id=datos['id_solicitud'],
                            id_solicitud__id_contacto_id=datos['id_contacto']).first())
                if not prestacion:return Response({'mensaje':'Prestación no encontrada.'},status=404)
                bloquear_pago_sin_aceptacion(prestacion)
                importes=contexto_pago(prestacion)
                reserva,bloque=horario_pendiente(prestacion,bloquear=True)
                if reserva is None:
                    return Response({'mensaje':'Debes seleccionar un horario futuro disponible antes de pagar.'},status=409)
                pago=(Pago.objects.select_for_update().filter(id_prestacion=prestacion).first())
                estado_anterior = pago.estado_pago if pago else None
                huella_anterior = huella(pago.referencia_transaccion) if pago and pago.referencia_transaccion else None
                if pago:
                    if pago.proveedor_pago!='TRANSBANK_INTEGRACION' or pago.metodo_pago!='WEBPAY_PLUS' or pago.estado_pago not in (RECHAZADO,ANULADO,ABANDONADO):
                        return Response({'mensaje':'Esta prestación ya tiene una operación de pago. Consulta su estado.'},status=409)
                    if pago.moneda != importes['moneda'] or pago.monto_total != importes['monto_total']:
                        return Response({'mensaje': 'El precio de la contratación difiere del pago registrado.'}, status=409)
                    pago.estado_pago=PENDIENTE
                    pago.estado_verificacion='PENDIENTE'
                    pago.referencia_transaccion=None
                    pago.fecha_pago=None
                    pago.fecha_retencion=None
                    pago.save(update_fields=['estado_pago','estado_verificacion','referencia_transaccion','fecha_pago','fecha_retencion'])
                else:
                    pago=Pago.objects.create(id_prestacion=prestacion,**importes,
                        estado_pago=PENDIENTE,metodo_pago='WEBPAY_PLUS',
                        proveedor_pago='TRANSBANK_INTEGRACION',estado_verificacion='PENDIENTE',
                        comprobante_transferencia=None,fecha_pago=None,fecha_retencion=None,
                        fecha_liberacion=None,referencia_transaccion=None)
                # Bloqueo de prestación y pago hasta obtener token para impedir inicios concurrentes.
                intento = HistorialEstadoPago.objects.create(id_pago=pago, estado_anterior=estado_anterior,
                    estado_nuevo=PENDIENTE, fecha_cambio=ahora_funcional())
                resultado = iniciar(f'WPI{intento.pk}', f'SPI{intento.pk}', pago.monto_total, retorno_webpay())
                pago.referencia_transaccion = resultado['token']
                pago.save(update_fields=['referencia_transaccion'])
                # No incluir credenciales ni consultas del proveedor en el historial visible.
                destino = resultado['url'] if '?' not in resultado['url'] and resultado['token'] not in resultado['url'] else ''
                intento.observacion = f'Inicio Webpay · {huella(pago.referencia_transaccion)} · {destino}'
                if huella_anterior:
                    intento.observacion += f' · sustituye huella {huella_anterior}'
                preparar = request.data.get('preparar') is True
                if not preparar:
                    intento.observacion += ' · entregado'
                intento.save(update_fields=['observacion'])
                registrar_evento_trazabilidad(usuario=None,entidad_tipo='pago',entidad_id=pago.id_pago,
                    accion='INICIAR_WEBPAY_E3',detalle_resumido=f'Iniciado pago Webpay sandbox #{pago.id_pago}.')
            if preparar:
                return Response({'id_intento': intento.pk}, status=201, headers={'Cache-Control':'no-store'})
            return Response({'mensaje':'Continúa en el ambiente de pruebas de Webpay Plus.',
                             'url':resultado['url'],'token':resultado['token'],
                             'ambiente':'TRANSBANK_INTEGRACION'},status=201,headers={'Cache-Control':'no-store'})
        except (ErrorWebpay,ValueError) as e:
            return Response({'mensaje':str(e)},status=502 if isinstance(e,ErrorWebpay) else 409)


def aplicar_respuesta(pago, respuesta):
    """Concilia la respuesta del proveedor con la orden, sesión e importe del pago bloqueado.

    Args:
        pago (Pago): Intento local en la transacción de consulta o retorno.
        respuesta (dict): Estado oficial de integración y sus datos de identificación.

    Returns:
        str: Resultado de continuación, espera, retención, revisión, caducidad o rechazo. Los
            cambios efectivos se anotan en el historial.

    Raises:
        ErrorWebpay: La huella almacenada impide reconstruir el intento.
    """
    orden, sesion, _ = datos_intento(pago)
    try:
        importe = Decimal(str(respuesta.get('amount')))
        coincide = importe.is_finite() and importe == pago.monto_total
    except (InvalidOperation, ValueError):
        coincide = False
    identidad = (coincide and pago.moneda == 'CLP' and respuesta.get('buy_order') == orden
                 and respuesta.get('session_id') == sesion)
    estado = respuesta.get('status')
    anterior = pago.estado_pago
    ahora = ahora_funcional()
    recuperacion = None
    if estado == 'INITIALIZED':
        recuperacion = recuperacion_inicializada(pago, respuesta, identidad)
        if recuperacion in ('continuar', 'pendiente'):
            return recuperacion
        if recuperacion == 'caducado' and anterior == ABANDONADO:
            return recuperacion
    if identidad and autorizacion_valida(respuesta, monto=pago.monto_total, buy_order=orden, session_id=sesion):
        prestacion = PrestacionServicio.objects.select_for_update().get(pk=pago.id_prestacion_id)
        agenda = retener_y_confirmar_reserva(pago, prestacion, ahora, 'Reserva confirmada tras Webpay sandbox autorizado.')
        resultado = 'aprobado' if agenda else 'agenda_pendiente'
    else:
        codigo = respuesta.get('response_code')
        if recuperacion == 'caducado':
            nuevo, resultado = ABANDONADO, 'caducado'
        elif identidad and estado == 'FAILED' and (codigo is None or type(codigo) is int and codigo < 0):
            nuevo, resultado = RECHAZADO, 'no_aprobado'
        else:
            nuevo, resultado = REVISION, 'revision'
        pago.estado_pago = nuevo
        pago.estado_verificacion = {RECHAZADO: 'RECHAZADO', ABANDONADO: 'SIN_AUTORIZACION'}.get(nuevo, 'PENDIENTE')
        pago.save(update_fields=['estado_pago', 'estado_verificacion'])
    if anterior != pago.estado_pago:
        detalle = f'Transbank integración: {estado} · identidad económica {"verificada" if identidad else "discordante"} · {pago.estado_pago}.'
        if resultado == 'caducado':
            detalle = (f'Abandono local · {orden} · {sesion} · inicializado desde {respuesta["transaction_date"]} · '
                       f'código -2 · sin autorización · huella {huella(pago.referencia_transaccion)}')
        HistorialEstadoPago.objects.create(id_pago=pago, estado_anterior=anterior, estado_nuevo=pago.estado_pago,
                                          fecha_cambio=ahora, observacion=detalle)
        registrar_evento_trazabilidad(usuario=None, entidad_tipo='pago', entidad_id=pago.pk,
                                     accion='ABANDONAR_WEBPAY_E3' if resultado == 'caducado' else 'CONFIRMAR_WEBPAY_E3',
                                     detalle_resumido=detalle)
    return resultado


@method_decorator(csrf_protect, name='dispatch')
class ConsultarWebpayEmpresaView(APIView):
    """Consulta el estado de Webpay de integración desde el seguimiento privado de la empresa."""
    authentication_classes = []
    permission_classes = [AllowAny]

    @transaction.atomic
    def post(self, request, referencia):
        """Reconcilia el intento de pago CLP de la solicitud y el contacto autorizados.

        Args:
            request (Request): Petición POST del seguimiento empresarial.
            referencia (str): Referencia firmada de la organización.

        Returns:
            Response: Estado conocido y opciones de continuación, 404 si falta la asociación o
                503 si el ambiente o la consulta no están disponibles.
        """
        if not ambiente_disponible():
            return Response(status=503)
        datos = leer_referencia_seguimiento(referencia)
        if not datos:
            return Response(status=404)
        pago = bloquear_pago(Pago.objects.select_related('id_prestacion__id_solicitud').filter(
            id_prestacion__id_solicitud_id=datos['id_solicitud'],
            id_prestacion__id_solicitud__id_contacto_id=datos['id_contacto'],
            proveedor_pago='TRANSBANK_INTEGRACION', metodo_pago='WEBPAY_PLUS', moneda='CLP'))
        if not pago:
            return Response(status=404)
        if pago.estado_pago not in (PENDIENTE, REVISION):
            return Response({'estado_pago': pago.estado_pago, 'mensaje': 'El pago ya tiene un resultado registrado.'})
        try:
            respuesta = consultar_estado(pago.referencia_transaccion)
        except ErrorWebpay:
            return Response({'mensaje': 'Transbank no pudo confirmar el estado. Conservamos el intento para una nueva consulta.'}, status=503)
        resultado = aplicar_respuesta(pago, respuesta)
        fila = inicio_actual(pago) if resultado == 'continuar' else None
        entregado = bool(fila and (fila.observacion or '').endswith(' · entregado'))
        destino = datos_intento(pago)[2] if fila else ''
        disponible = bool(destino and url_pago_valida(destino))
        if disponible and request.data.get('accion') == 'CONTINUAR' and not entregado:
            if request.data.get('id_intento') != fila.pk:
                return Response({'mensaje':'El intento cambió. Actualiza el estado antes de continuar.'}, status=409)
            fila.observacion += ' · entregado'
            fila.save(update_fields=['observacion'])
            return Response({'url': destino, 'token': pago.referencia_transaccion, 'id_intento': fila.pk},
                            headers={'Cache-Control':'no-store'})
        mensajes = {
            'continuar': ('El formulario ya fue entregado a Webpay. Si cerraste la pestaña, vuelve a consultar al vencer el intento.'
                          if entregado or not disponible else 'El intento sigue vigente. Puedes abrir el formulario oficial.'),
            'caducado': 'El intento anterior caducó sin autorización. Ya puedes iniciar un nuevo intento en Webpay.',
            'pendiente': 'Transbank mantiene el intento inicializado, sin autorización confirmada. Puedes volver a consultar su estado.',
            'revision': 'La respuesta requiere conciliación. El reintento permanece bloqueado.',
            'aprobado': 'Transbank confirmó la autorización. El pago está retenido.',
            'agenda_pendiente': 'Transbank confirmó la autorización. Administración debe revisar la reserva.',
            'no_aprobado': 'Transbank confirmó que el intento falló. Puedes iniciar otro intento.',
        }
        return Response({'estado_pago': pago.estado_pago, 'mensaje': mensajes[resultado], 'puede_continuar': disponible and not entregado,
                         'id_intento': fila.pk if fila and disponible else None})


@method_decorator(csrf_exempt,name='dispatch')
class RetornoWebpayPlusEmpresaView(APIView):
    """Procesa el callback público del proveedor sin exigir cookie CSRF.

    La excepción CSRF permite el retorno externo. El éxito se decide consultando
    Webpay y contrastando token, orden, sesión e importe con el pago persistido.
    """
    authentication_classes=[]
    permission_classes=[AllowAny]
    http_method_names=['get','post','head','options']

    def get(self,request):
        """Procesa los parámetros de retorno GET con el contrato común del callback."""
        return self._procesar(request)
    def post(self,request):
        """Procesa el cuerpo de retorno POST con el contrato común del callback."""
        return self._procesar(request)

    def _procesar(self,request):
        """Confirma el resultado de integración y activa la reserva si sigue disponible.

        Args:
            request (Request): Parámetros GET o cuerpo POST con token_ws; TBK_TOKEN
                sin token_ws indica abandono o anulación del formulario.

        Returns:
            HttpResponseRedirect | Response: HTTP 302 al seguimiento con el resultado;
            400 por token inválido, 404 por transacción desconocida, 409 por estado
            incompatible o 503 por entorno deshabilitado/fallo de comunicación.

        Note:
            El bloqueo del pago serializa callbacks. Los estados ya retenidos,
            rechazados o anulados se reutilizan sin confirmar otra vez. Una aparente
            autorización con identidad o importe discordantes queda en revisión manual.
            Si la autorización coincide pero la agenda perdió vigencia, se conserva
            RETENIDO_REVISION_AGENDA sin activar reserva ni formalizar contratación.
        """
        if not ambiente_disponible():return Response({'mensaje':'Webpay sandbox deshabilitado.'},status=503)
        token=request.data.get('token_ws') if request.method=='POST' else request.query_params.get('token_ws')
        cancelado=request.data.get('TBK_TOKEN') if request.method=='POST' else request.query_params.get('TBK_TOKEN')
        if not token and not cancelado:
            parametros = request.data if request.method == 'POST' else request.query_params
            orden = parametros.get('TBK_ORDEN_COMPRA', '')
            sesion = parametros.get('TBK_ID_SESION', '')
            match = re.fullmatch(r'(WPI|SKWE3)([1-9][0-9]{0,18})', orden) if isinstance(orden, str) else None
            if not match or int(match[2]) > 2**63-1:
                return Response({'mensaje':'El retorno no identifica el intento. Vuelve al seguimiento con tu referencia privada.'}, status=400)
            # Los identificadores de un retorno sin token no acreditan acceso privado.
            with transaction.atomic():
                pagos = Pago.objects.filter(estado_pago=PENDIENTE, moneda='CLP',
                    metodo_pago='WEBPAY_PLUS', proveedor_pago='TRANSBANK_INTEGRACION')
                if match[1] == 'WPI':
                    pagos = pagos.filter(pk__in=HistorialEstadoPago.objects.filter(pk=int(match[2])).values('id_pago_id'))
                else:
                    pagos = pagos.filter(pk=int(match[2]))
                pago = bloquear_pago(pagos)
                try:
                    if pago and datos_intento(pago)[:2] == (orden, sesion):
                        aplicar_respuesta(pago, consultar_estado(pago.referencia_transaccion))
                except ErrorWebpay:
                    pass  # El seguimiento permite repetir la consulta con la referencia privada.
            return HttpResponseRedirect(origen_frontend()+'/seguimiento')
        if token and cancelado and token != cancelado:
            return Response({'mensaje':'Los identificadores del retorno no coinciden.'}, status=409)
        token=token or cancelado
        if not isinstance(token,str) or not 5<=len(token)<=200:
            return Response({'mensaje':'Token inválido.'},status=400)
        try:
            with transaction.atomic():
                pago=bloquear_pago(Pago.objects.select_related('id_prestacion__id_solicitud')
                      .filter(proveedor_pago='TRANSBANK_INTEGRACION',metodo_pago='WEBPAY_PLUS',referencia_transaccion=token))
                if pago is None:return Response({'mensaje':'Transacción desconocida.'},status=404)
                if pago.moneda != 'CLP':return Response({'mensaje':'Moneda incompatible con Webpay.'},status=409)
                if pago.estado_pago == RETENIDO_REVISION:return redireccion(pago,'agenda_pendiente')
                if pago.estado_pago == 'RETENIDO':return redireccion(pago,'aprobado')
                if pago.estado_pago in (RECHAZADO,ANULADO):return redireccion(pago,'no_aprobado')
                if pago.estado_pago!=PENDIENTE:
                    return Response({'mensaje':'Transacción con estado incompatible.'},status=409)
                if cancelado and not (request.data.get('token_ws') if request.method=='POST' else request.query_params.get('token_ws')):
                    parametros=request.data if request.method=='POST' else request.query_params
                    if (parametros.get('TBK_ORDEN_COMPRA'), parametros.get('TBK_ID_SESION')) != datos_intento(pago)[:2]:
                        return Response({'mensaje':'Identificadores de anulación incompatibles.'},status=409)
                    verificado = aplicar_respuesta(pago, consultar_estado(token))
                    if verificado not in ('pendiente', 'continuar'):
                        return redireccion(pago, verificado)
                    pago.estado_pago=ANULADO
                    pago.estado_verificacion='RECHAZADO'
                    pago.save(update_fields=['estado_pago','estado_verificacion'])
                    HistorialEstadoPago.objects.create(id_pago=pago,estado_anterior=PENDIENTE,
                        estado_nuevo=ANULADO,fecha_cambio=ahora_funcional(),
                        observacion='El usuario abandonó o anuló la operación en el sandbox Webpay.')
                    return redireccion(pago,'cancelado')
                if cancelado:
                    resultado = aplicar_respuesta(pago, consultar_estado(token))
                    return redireccion(pago, resultado)
                respuesta=confirmar(token)  # SIEMPRE consultado con proveedor, nunca con datos del navegador.
                resultado = aplicar_respuesta(pago, respuesta)
                return redireccion(pago, resultado)
        except ErrorWebpay:
            # NO declarar rechazo ni éxito ante caída de comunicación.
            return Response({'mensaje':'No fue posible consultar Transbank. Pago pendiente de conciliación; no intentes un segundo cobro.'},status=503)
