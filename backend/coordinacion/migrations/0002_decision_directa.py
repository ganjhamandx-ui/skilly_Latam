"""Columnas aditivas en tablas de dominio instaladas mediante los scripts SQL."""
from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [("coordinacion", "0001_initial")]
    operations = [migrations.RunSQL("""
        ALTER TABLE IF EXISTS solicitud_profesional ADD COLUMN IF NOT EXISTS decision_directa jsonb;
        DO $$ BEGIN
          IF to_regclass('solicitud_profesional') IS NOT NULL THEN
            CREATE UNIQUE INDEX IF NOT EXISTS ux_solicitud_directa_titular
              ON solicitud_profesional (id_solicitud) WHERE tipo_asociacion = 'DIRECTA';
          END IF;
        END $$;
        ALTER TABLE IF EXISTS expediente_cancelacion_e3
          ADD COLUMN IF NOT EXISTS comunicacion_partes text,
          ADD COLUMN IF NOT EXISTS controversia jsonb,
          ADD COLUMN IF NOT EXISTS evidencia_descargo bytea;
        ALTER TABLE IF EXISTS prestacion_servicio ADD COLUMN IF NOT EXISTS hitos_contrato jsonb;
    """)]
