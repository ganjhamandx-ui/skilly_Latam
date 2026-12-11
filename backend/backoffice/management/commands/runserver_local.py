"""Launch the local development server with room for a burst of proxy connections."""

from django.contrib.staticfiles.management.commands.runserver import Command as StaticfilesRunserver
from django.core.servers.basehttp import WSGIServer


class ServidorLocal(WSGIServer):
    """Queue connections while the development server accepts active sockets."""

    request_queue_size = 128


class Command(StaticfilesRunserver):
    """Keep Django's normal development handler and increase the accept backlog."""

    server_cls = ServidorLocal
