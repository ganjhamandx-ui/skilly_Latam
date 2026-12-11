"""Configura la aplicación de autenticación y acceso de SKILLY."""

from django.apps import AppConfig


class AccesoConfig(AppConfig):
    """Inicializa la aplicación de acceso y registra sus comprobaciones de seguridad."""

    default_auto_field = 'django.db.models.BigAutoField'
    name = 'acceso'

    def ready(self):
        """Importa los controles para que Django los incluya en el registro de comprobaciones."""
        from . import checks  # noqa: F401
