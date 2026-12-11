"""Impide registrar referencias privadas y parámetros de las URL de SKILLY."""

import logging
import re

_RUTA = re.compile(
    r"(/api/(?:solicitudes/seguimiento|reagendamientos/organizacion|"
    r"(?:coordinacion|pagos|seguimiento|retroalimentacion)/empresa)/)[^/?#\s]+",
    re.IGNORECASE,
)
_CONSULTA = re.compile(r"(/[^\s?#]*)\?[^\s#]+")
_PARAMETRO = re.compile(
    r"((?:token_ws|tbk_token|tbk_orden_compra|tbk_id_sesion|referencia|token)=)[^&\s]+",
    re.IGNORECASE,
)


def ocultar(valor):
    """Sustituye referencias privadas, consultas y valores sensibles reconocidos en una URL.

    Args:
        valor (object): Mensaje o argumento individual del registro.

    Returns:
        object: Texto saneado o el objeto de entrada si no era una cadena.
    """
    if not isinstance(valor, str):
        return valor
    texto = _RUTA.sub(r"\1[privado]", valor)
    texto = _CONSULTA.sub(r"\1?[privado]", texto)
    return _PARAMETRO.sub(r"\1[privado]", texto)


class FiltroRutasPrivadas(logging.Filter):
    """Sanea los campos del registro antes de que los manejadores formateen el mensaje."""
    def filter(self, record):
        """Actualiza el mensaje y los argumentos inmediatos en el mismo registro.

        Args:
            record (logging.LogRecord): Entrada enviada al manejador.

        Returns:
            bool: Verdadero para conservar el evento una vez ocultas las referencias.
        """
        # Mantener la plantilla y los argumentos numéricos del servidor de Django.
        record.msg = ocultar(record.msg)
        if isinstance(record.args, tuple):
            record.args = tuple(ocultar(arg) for arg in record.args)
        elif isinstance(record.args, dict):
            record.args = {k: ocultar(v) for k, v in record.args.items()}
        return True
