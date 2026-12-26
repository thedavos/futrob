# ADR-0007: Observaciones de proveedor inmutables en Postgres

- Estado: Aceptada
- Fecha: 2026-07-17
- Actualizada: 2026-12-26 (archivo R2 y trigger de inmutabilidad)
- Índice: [Registro de decisiones](/docs/adr/README.md)
- Verificación: [trigger de inmutabilidad y deduplicación](/apps/api/src/adapters/persistence/immutable-rows.migration.integration.test.ts)

## Contexto

Futrob necesita auditar y reprocesar observaciones sin reemplazar el contenido original.
El modelo neutral se conserva; la implementación actual usa Postgres en la API,
en lugar del almacenamiento D1/R2 descrito en la decisión inicial.

## Decisión

`game-data` posee `raw_provider_observations`. Cada observación conserva identidad de
proveedor/recurso, endpoint, hash de payload, referencia de almacenamiento, JSON,
fecha de observación, estado HTTP y versión de esquema.

El payload raw es inmutable. La clave única actual es
`(provider_key, resource_type, external_resource_id, payload_hash)`: recibir el mismo
contenido reutiliza la observación; un hash diferente permite una nueva observación.
No equivale a registrar cada intento HTTP: la telemetría operativa tiene otro propósito.
Un trigger rechaza cualquier `UPDATE` de la tabla salvo la transición única de archivo
(`storage_ref` desde `inline` al artefacto y `payload_json = NULL` sin alterar el resto de
columnas). `DELETE` sigue permitido para limpieza de pruebas y retención futura.

`provider_matches` contiene el modelo normalizado y puede actualizarse según nuevas
observaciones. La inmutabilidad del raw no congela la proyección normalizada. El modelo
admite reprocesamiento cuando hay datos suficientes, sin afirmar que exista un pipeline
general de replay completo.

La implementación persiste `payload_json` como JSONB y `storage_ref` en Postgres.

### Retención y archivo (2026-12-24)

Postgres conserva el payload inline durante 30 días. Después, `ArchiveRawProviderObservations`
lo mueve a un bucket R2 privado, por lotes de hasta 100:

1. escribe un artefacto JSONL, una observación por línea, cuya clave es su SHA-256
   (`raw-provider-observations/v1/<sha256>.jsonl`);
2. lo lee de vuelta, recalcula digest y número de registros y los compara con el lote;
3. solo entonces apunta `storage_ref` al artefacto y deja `payload_json` en `NULL`.

Cada observación guarda en `ingestion_context` la consulta que la obtuvo (club, plataforma, edición y
tipo de partido), y el artefacto la incluye. El payload no dice qué club es local, y
`provider_matches` se sobrescribe cuando sincroniza el rival, así que sin ese contexto no se podría
repetir la interpretación original. Si ambos clubes reciben el mismo payload, queda el contexto de
la primera observación. Las filas anteriores a la columna lo tienen en `NULL`.

La fila no se borra: conserva identidad y clave única, así que el mismo contenido sigue
deduplicándose. Si la escritura, la lectura o la verificación fallan, el lote queda intacto y la
siguiente ejecución lo reintenta. Repetir un lote escribe el mismo artefacto, por lo que dos
réplicas del API pueden coincidir. Una restricción de la tabla impide dejar una fila sin payload y
sin artefacto.

El job corre dentro de `apps/api` y usa la API S3 de R2, porque el API no tiene bindings de Workers.
Sin sus cuatro variables no se ejecuta y **nada se purga**. El bucket no puede ser el de medios, que
el Worker web sirve en público. Los artefactos no caducan; su borrado queda por decidir.

## Consecuencias

- Hay trazabilidad entre adquisición y normalización sin depender de reconsultar EA.
- Raw y telemetría/portal tienen contratos distintos: no se exponen payloads privados.
- Leer un payload antiguo exige pasar por el archivo; ninguna ruta interactiva lo hace.
- Falta decidir cuánto viven los artefactos en R2. La inmutabilidad durante la retención no exige guardar para siempre.

## Alternativas descartadas

Tablas exclusivas `ea_raw_*`; sobrescribir el raw al normalizar; presentar la presencia
de un hash o de R2 como prueba suficiente de replay, retención o control de acceso.

## Estado de implementación y evidencia

La tabla Postgres, la deduplicación, el archivo verificado y la purga del payload existen, con
una prueba que reprocesa los partidos desde el archivo (NFR-04). La escritura contra un bucket R2
real no se ha verificado: requiere credenciales y configurar las variables en Railway.
No existe un comando general de replay.

- [Migración](/apps/api/migrations/0019_provider_observations_and_matches.sql),
  [retención](/apps/api/migrations/0086_raw_observation_archive.sql) y
  [trigger de inmutabilidad](/apps/api/migrations/0095_immutable_observations_and_onboarding_events.sql).
- [Adapter Postgres](/apps/api/src/adapters/game-data/persistence/postgres-raw-observation.repository.ts).
- [Archivo R2](/apps/api/src/adapters/game-data/archive/r2-raw-observation-archive.ts).
- [Prueba de reprocesado](/apps/api/src/adapters/game-data/persistence/postgres-batch-writes.integration.test.ts).
- [Modelo neutral](/docs/adr/0006-game-data-provider-port.md).
