# Compatibilidad con instalaciones que usaban el comando anterior.

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Consulta si el modo ES4 está activo."

    def add_arguments(self, parser):
        parser.add_argument("accion", choices=("estado", "iniciar", "avanzar"))
        parser.add_argument("--hasta")
        parser.add_argument("--minutos", type=int)

    def handle(self, accion, hasta=None, minutos=None, **options):
        if accion != "estado" or hasta is not None or minutos is not None:
            raise CommandError("ES4 ya no usa un reloj simulado.")
        return "Modo ES4 activo. Los horarios son informativos." if settings.SKILLY_DEMO_MODE else "Modo ES4 desactivado."
