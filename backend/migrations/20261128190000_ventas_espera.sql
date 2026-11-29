BEGIN;

-- Ventas del POS dejadas en espera (borradores). Compartidas entre cajeros; se eliminan al retomarse o descartarse.
CREATE TABLE IF NOT EXISTS ventas_espera (
  id serial PRIMARY KEY,
  usuario_id integer NOT NULL REFERENCES usuarios(id),
  cliente_nombre varchar(255),
  total_items integer NOT NULL DEFAULT 0,
  payload jsonb NOT NULL,
  creado_en timestamp NOT NULL DEFAULT (now() AT TIME ZONE 'utc')
);

CREATE INDEX IF NOT EXISTS ix_ventas_espera_creado_en ON ventas_espera (creado_en);

-- Solo el backend (conexión directa) accede; sin políticas no hay acceso por la API pública de Supabase.
ALTER TABLE ventas_espera ENABLE ROW LEVEL SECURITY;

COMMIT;
