"""Consulta el modo de horarios de SKILLY desde manage.py sin cambiar el reloj."""

# Compatibilidad con instalaciones que usaban el comando anterior.

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    """Informa del modo configurado y rechaza órdenes antiguas de simulación."""
    help = "Consulta si el modo ES4 está activo."

    def add_arguments(self, parser):
        """Conserva la sintaxis anterior para que el comando pueda explicar su retirada.

        Args:
            parser (ArgumentParser): Intérprete de argumentos de Django.
        """
        parser.add_argument("accion", choices=("estado", "iniciar", "avanzar"))
        parser.add_argument("--hasta")
        parser.add_argument("--minutos", type=int)

    def handle(self, accion, hasta=None, minutos=None, **options):
        """Lee la configuración del proceso sin modificarla.

        Args:
            accion (str): Solo se admite estado.
            hasta (str o None): Destino del antiguo reloj.
            minutos (int o None): Incremento retirado.
            **options (dict): Opciones comunes de Django.

        Returns:
            str: Estado del modo de demostración.

        Raises:
            CommandError: Se pidió avanzar o fijar el tiempo.
        """
        if accion != "estado" or hasta is not None or minutos is not None:
            raise CommandError("ES4 ya no usa un reloj simulado.")
        return "Modo ES4 activo. Los horarios son informativos." if settings.SKILLY_DEMO_MODE else "Modo ES4 desactivado."
