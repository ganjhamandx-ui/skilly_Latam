"""Política temporal de SKILLY para su demostración local."""

from ipaddress import ip_address
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.http import JsonResponse
from django.utils import timezone


ZONA = ZoneInfo("America/Santiago")


def es_loopback(host):
    """Reconoce localhost y direcciones IP de retorno local sin resolver nombres por DNS.

    Args:
        host (str o None): Nombre o dirección que se debe comprobar.

    Returns:
        bool: Indica si el destino corresponde al propio equipo.
    """
    if host == "localhost":
        return True
    try:
        return ip_address(host).is_loopback
    except ValueError:
        return False


def verificar_entorno(debug, hosts, origen_frontend):
    """Comprueba las condiciones mínimas para habilitar el modo local de horarios.

    Args:
        debug (bool): Indicador de desarrollo de Django.
        hosts (Iterable[str]): Hosts permitidos en el servidor.
        origen_frontend (str): Origen del cliente que accederá al entorno.

    Raises:
        ImproperlyConfigured: Falta DEBUG o algún destino permitido no es local.
    """
    if not debug or not hosts or not all(
        es_loopback(host.strip("[]")) for host in hosts
    ) or not es_loopback(urlsplit(origen_frontend).hostname):
        raise ImproperlyConfigured("SKILLY_DEMO_MODE requiere DEBUG y orígenes exclusivamente locales.")


def restricciones_temporales_activas():
    """La configuración local determina si los horarios limitan el flujo."""
    return not settings.SKILLY_DEMO_MODE


def ahora_funcional():
    """Conserva la hora real tanto en operación normal como en ES4."""
    return timezone.now()


def hora_local_funcional():
    """Convierte la hora funcional a la zona activa de Django.

    Returns:
        datetime: Instante consciente de zona horaria.
    """
    return timezone.localtime(ahora_funcional())


def fecha_local_funcional():
    """Obtiene la fecha civil de la zona activa para comparar días de agenda.

    Returns:
        date: Día local del instante funcional.
    """
    return hora_local_funcional().date()


def reloj_demo_middleware(get_response):
    """Limita el origen de las peticiones cuando se habilita la demostración.

    Args:
        get_response (Callable): Siguiente manejador de la cadena HTTP.

    Returns:
        Callable: Filtro que conserva el flujo habitual cuando ES4 está desactivado.
    """
    def middleware(request):
        """Comprueba el origen y admite el retorno POST del proveedor de integración.

        Args:
            request (HttpRequest): Petición con origen y dirección de conexión.

        Returns:
            HttpResponse: Respuesta del siguiente manejador o 403 si incumple el límite local.
        """
        if not settings.SKILLY_DEMO_MODE:
            return get_response(request)
        host = urlsplit(f"//{request.get_host()}").hostname
        origen = request.headers.get("Origin")
        # El navegador vuelve desde Transbank al endpoint de retorno, fuera del origen del portal.
        retorno_proveedor = (
            request.method == "POST" and request.path == "/api/pagos/webpay/retorno/"
            and origen == "https://webpay3gint.transbank.cl"
        )
        if not es_loopback(host) or not es_loopback(request.META.get("REMOTE_ADDR")) or (
            origen and origen != settings.FRONTEND_ORIGIN and not retorno_proveedor
        ):
            return JsonResponse({"mensaje": "La demostración solo admite el origen local configurado."}, status=403)
        return get_response(request)

    return middleware


def estado_demostracion(request):
    """Expone al frontend el estado de ES4 sin permitir que se almacene en caché.

    Args:
        request (HttpRequest): Consulta del modo de horarios.

    Returns:
        JsonResponse: GET devuelve el booleano activo. Otros métodos reciben 405.
    """
    if request.method != "GET":
        return JsonResponse({"mensaje": "Método no permitido."}, status=405, headers={"Allow": "GET"})
    return JsonResponse(
        {"activo": settings.SKILLY_DEMO_MODE},
        headers={"Cache-Control": "no-store"},
    )
