# ADR-0037: Observabilidad del API, singleflight por proceso y frescura en clientes

- Estado: Aceptada
- Fecha: 2026-12-21
- Relacionado: [ADR-0012](/docs/adr/0012-tanstack-query-client-server-state.md) ·
  [ADR-0016](/docs/adr/0016-official-results-transactional-projection.md) ·
  [ADR-0024](/docs/adr/0024-anonymous-public-portal-reads.md) ·
  [ADR-0036](/docs/adr/0036-conditional-reads-edge-cache-and-session-cache.md)
- Índice: [Registro de decisiones](/docs/adr/README.md)
- Verificación: [singleflight](/apps/api/src/utils/single-flight.test.ts) ·
  [lectores públicos](/apps/api/src/adapters/public-portal/single-flight-readers.test.ts) ·
  [presupuesto de reconstrucción](/apps/api/src/adapters/persistence/pg-transaction.test.ts)

## Contexto

Issue #409. Tras las olas anteriores (#405, #407, #410, #411) faltaba saber qué rutas cuestan más,
evitar que N peticiones iguales repitan el mismo trabajo y dejar de releer en los clientes lo que
casi no cambia. Cada réplica del API tiene su propio pool de 15 conexiones.

## Decisión

### 1. Métricas en memoria, por réplica y sin datos sensibles

- Un middleware y un pool instrumentado cuentan, por petición, duración, queries y espera del pool.
  El registro guarda las últimas 256 muestras por plantilla de ruta y las expone solo en
  `GET /api/v1/internal/diagnostics/performance`, con `INTERNAL_JOB_SECRET`.
- Una query se nombra por operación y tabla (`select official_results`). Ni el SQL, ni los
  parámetros, ni la ruta pedida, ni el actor salen del proceso. Más de 100 ms es una query lenta.
- `Server-Timing` solo con `NODE_ENV=development` explícito o `SERVER_TIMING_ENABLED=true`.
- Sentry conserva el 10 % de trazas; `SENTRY_TRACES_SAMPLE_RATE` lo cambia en el API.

### 2. Presupuesto de `statement_timeout`

- 10 s por sentencia interactiva (antes 15 s), configurable. Incluye la espera de locks.
- Las reconstrucciones completas suben a 60 s con `SET LOCAL` dentro de su transacción, así que la
  conexión vuelve al pool con el presupuesto interactivo.

### 3. Singleflight por proceso

- `SingleFlight` comparte una carga **en vuelo** y borra la clave al terminar, con éxito o error. No
  es una caché: la petición siguiente vuelve a leer.
- **Datos de EA:** se suma al lease de Postgres, que sigue coordinando réplicas. Si otra réplica está
  refrescando, el líder local espera su `Retry-After` una vez por clave y reintenta una vez.
- **Portal público:** envuelve los lectores que corren **después** de la puerta de publicación
  (ADR-0024). Cada petición comprueba la publicación por sí misma; solo se comparte la lectura
  posterior, por organización, competición, sección y parámetros. Tabla, calendario y cuadro comparten
  además la lectura en vuelo del plan de encuentros, solo dentro del portal: una petición puede
  recibir un plan hasta dos cargas anterior a su puerta. Las comprobaciones de versión de cada PNG y
  de una jornada (`roundRef`) no comparten ninguna lectura: unirse a una carga previa al cambio daría
  por vigente una versión retirada. La ficha de organización y el
  listado del sitemap no se comparten: su lectura es la propia puerta.

### 4. Sin proyección escalar del marcador

`official_results` admite hasta dos partidos, orientados por el equipo congelado en cada slot, así
que dos columnas `home_goals/away_goals` no lo representan. El lector ligero de #405 lee una
temporada de 188 resultados en 5,6 ms (p50) frente a 24 ms de la fila completa; una proyección ideal
bajaría a 1,6 ms. Ahorrar unos 4 ms no compensa una migración, un backfill y otra escritura en la
transacción de ADR-0016. Se revisa si `select official_results` aparece entre las lentas.

### 5. Frescura en clientes

- Lo **semi-estático** (perfil, preferencias, ficha de organización, reglamento, catálogos, clubes de
  EA) queda fresco 3 min: volver a la pestaña o a la app solo lo relee pasado ese plazo: `SEMI_STATIC_STALE_TIME_MS` en web y
  `SEMI_STATIC_STALE_TIME_MS` en móvil. Las mutaciones propias lo invalidan. Una negativa
  guardada (403/404) se vuelve a pedir en la siguiente visita.
- Permisos, listas de membresía y competiciones accesibles siguen en 30 s: deciden qué se muestra y
  alimentan la guarda de precarga (#410). Match Center, disputas, invitaciones, actividad y tabla
  conservan su ventana corta.
- En web, `/me/bootstrap` carga el shell una sola vez: al volver a la pestaña o recuperar la conexión no
  se repite, porque cada lectura que rellenó se refresca por su cuenta con su propio plazo.
- Una lectura que salió antes de un guardado no puede deshacerlo: la mutación cancela la lectura en
  curso antes de escribir su respuesta, y `/me/bootstrap` solo rellena las cachés que no cambiaron
  ni se invalidaron desde que salió (`seedUnchangedQueries`, en web y móvil).
- En móvil, al volver a primer plano las pantallas retenidas comparten un solo `/me/bootstrap`.
  Al cambiar de pantalla, la guarda de sesión reutiliza durante 30 s una respuesta `ready`; una sesión
  revocada en otro lugar se nota en la siguiente llamada a la API o pasado ese plazo.
- La sesión móvil se lee de SecureStore una vez por proceso. La copia en memoria cambia dentro de la
  misma cola que las escrituras; desde que se pide un cambio de sesión, quien pregunta espera el resultado.

## Consecuencias

- Una ráfaga sobre la misma sección del portal toma menos veces una conexión del pool; con varias réplicas hay una
  carga por réplica.
- Quien se une a una carga puede recibir datos leídos hasta un instante antes de su petición.
- Un cambio hecho por otra persona en datos semi-estáticos puede tardar 3 min en verse.
- Los p95 son por réplica y se pierden al reiniciar.

## Alternativas descartadas

- **Prometheus u OpenTelemetry.** Otro servicio que operar; el registro da la línea base.
- **Caché con TTL en el portal del API.** Retrasaría un resultado oficial; el borde ya cubre 30 s.
- **Subir el `staleTime` global.** Alcanzaría permisos y vistas en vivo.

## Estado de implementación y evidencia

Implementado en el checkout; no desplegado. Medido solo en un Postgres 17 local: sin datos de Neon ni
Railway. Resultados: [perf-409](/docs/evidence/perf-409/README.md).
