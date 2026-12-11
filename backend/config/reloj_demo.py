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
    if host == "localhost":
        return True
    try:
        return ip_address(host).is_loopback
    except ValueError:
        return False


def verificar_entorno(debug, hosts, origen_frontend):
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
    return timezone.localtime(ahora_funcional())


def fecha_local_funcional():
    return hora_local_funcional().date()


def reloj_demo_middleware(get_response):
    def middleware(request):
        if not settings.SKILLY_DEMO_MODE:
            return get_response(request)
        host = urlsplit(f"//{request.get_host()}").hostname
        origen = request.headers.get("Origin")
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
    if request.method != "GET":
        return JsonResponse({"mensaje": "Método no permitido."}, status=405, headers={"Allow": "GET"})
    return JsonResponse(
        {"activo": settings.SKILLY_DEMO_MODE},
        headers={"Cache-Control": "no-store"},
    )
