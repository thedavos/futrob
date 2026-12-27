# ADR-0034: Los rate limits del BFF se cuentan en el API de producto

- Estado: Aceptada
- Fecha: 2026-11-20
- Actualizada: 2026-12-09 (check en una sentencia y purga periódica, #404); 2026-12-23 (medición en vivo en Railway Postgres y aislamiento por IP, #381); 2026-12-26 (`get-session` sin límite por IP en auth)
- Relacionado: [ADR-0013](/docs/adr/0013-ea-egress-api-only.md) ·
  [ADR-0032](/docs/adr/0032-auth-node-runtime.md)
- Reemplaza en parte: [ADR-0021](/docs/adr/0021-auth-and-actors-in-product-postgres.md),
  punto 4 (web ya no accede a Postgres por Hyperdrive)
- Índice: [Registro de decisiones](/docs/adr/README.md)
- Verificación: `no-restricted-imports` ·
  [ruta del API](/apps/api/src/http/routes/rate-limits.test.ts) ·
  [limitador en Postgres](/apps/api/src/adapters/rate-limit/postgres-rate-limiter.test.ts) ·
  [guarda del BFF](/apps/web/src/shared/infrastructure/rate-limit/enforce-bff-rate-limit.test.ts)

## Contexto

Después de ADR-0032, el único acceso de `apps/web` a Postgres era el limitador del BFF:
un binding de Hyperdrive con un `id` de marcador y una conexión `pg` por comprobación,
contra `app_rate_limit_windows`. Para eso, cada entorno de desarrollo necesitaba
`CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE` en `apps/web/.env`, aunque con
`ENVIRONMENT=development` el limitador nunca se ejecuta. En producción, Railway Postgres
tenía que quedar accesible desde Hyperdrive solo por esa tabla. `apps/api` ya es dueño de
`DATABASE_URL`, de las migraciones y de la tabla.

## Decisión

1. `apps/api` cuenta los intentos. Expone `POST /internal/rate-limits/check`, autenticado
   con el secreto interno (`INTERNAL_JOB_SECRET`) y sin actor. Recibe `policy`, `actorId`
   (o `null` sin sesión) y `clientIp`, y responde `allowed` o `limited` con `limitedBy` y
   `retryAfterSeconds`. El contrato vive en `@futrob/api-contracts` y el SDK lo expone como
   `client.rateLimits.check`.
2. Las políticas, sus valores por defecto, las variables `RATE_LIMIT_<POLÍTICA>_*` y
   `RATE_LIMIT_FINGERPRINT_SECRET` pasan a `apps/api`. Actor e IP se guardan solo como HMAC
   SHA-256, igual que antes, en la misma tabla. Sin `DATABASE_URL`, el API cuenta en
   memoria. Sin el secreto, o si el almacén falla, responde 503 `api.rate_limit_unavailable`.
   Un override `RATE_LIMIT_*` inválido conserva el valor por defecto de esa variable y se
   registra al arrancar; las demás políticas siguen igual.
3. Cada check es **una sola sentencia** y un viaje de ida y vuelta: un
   `INSERT … SELECT … FROM unnest(…) WITH ORDINALITY ORDER BY … ON CONFLICT … DO UPDATE …
   RETURNING` que incrementa el contador del actor y luego el de la IP (solo la IP sin
   sesión). La sentencia es atómica: si no puede contar uno, no cuenta ninguno. El orden fijo
   actor → IP hace que checks concurrentes bloqueen filas compartidas en el mismo orden y no
   entren en deadlock. No hay `BEGIN`, `SET LOCAL`, purga ni `COMMIT` en el camino del check.
   La misma sentencia fija su `lock_timeout` de 0,3 s con
   `set_config('lock_timeout', …, true)` en un CTE materializado: vale solo para su
   transacción implícita y se aplica antes de esperar ningún lock. No se fija al abrir la
   conexión porque el proxy de Neon descarta ese parámetro de arranque y un pooler en modo
   transacción no conserva ajustes de sesión.
4. Los checks usan un pool propio de 5 conexiones, separado del pool del producto, que
   mantiene las conexiones abiertas 60 s con `statement_timeout` de 1 s como parámetro de
   arranque (en Neon no llega al servidor; el plazo del cliente sigue acotando el check).
   Cada check tiene un plazo total de 2,5 s,
   desde pedir la conexión (1 s como máximo) hasta la respuesta de la sentencia, que espera
   solo lo que queda. Si la respuesta no llega a tiempo, su resultado es desconocido: el
   intento puede haber quedado contado y aun así el check responde 503; la conexión se
   destruye. Una ráfaga sobre un contador solo agota ese pool; el resto del API sigue
   respondiendo. Los dos pools registran los errores de conexión que llegan fuera de una
   consulta, también los de una conexión prestada, en vez de tumbar el proceso.
5. La purga de ventanas vencidas es un **job periódico** del proceso del API, independiente
   del tráfico: cada 60 s borra ventanas más antiguas que la ventana de política más larga, en
   lotes de 500 filas (hasta 20 lotes por ejecución) con `FOR UPDATE SKIP LOCKED`, en el pool
   de rate limit. No espera filas que un check u otra instancia del API tengan bloqueadas, y
   una ejecución en curso salta el siguiente tick. Cada lote espera su respuesta 2 s como
   máximo; si no llega, la ejecución falla, la conexión se destruye y ni el siguiente tick ni
   el cierre del proceso esperan a ese lote. Lo que quede pendiente se borra en la
   siguiente ejecución; una ventana vencida que siga en la tabla no cambia ninguna decisión,
   porque cada check solo lee la ventana actual.
6. El BFF decide qué ruta limitar y con qué política, como antes. Envía al API la IP de
   `CF-Connecting-IP` y devuelve el 429 con `Retry-After`. Falla cerrado: sin IP, sin
   secreto interno o sin respuesta del API en 4 s, la ruta responde 503. El plazo es
   mayor que el del API (2,5 s), para que el API abandone primero. Con
   `ENVIRONMENT=development` no llama al API.
7. `apps/web` deja de declarar el binding `HYPERDRIVE` y deja de depender de `pg`.

## Consecuencias

- `vp dev` de web ya no necesita `apps/web/.env`, y Postgres ya no necesita acceso desde
  Cloudflare. Solo `apps/api` y `apps/auth` hablan con Postgres.
- Cada ruta limitada suma una llamada HTTP del edge al API antes de su llamada de producto.
  Antes era una conexión del Worker a Hyperdrive. No se midió la diferencia.
- Las rutas que pasan por el web BFF usan `POST /internal/rate-limits/check` (con `BFF_SERVICE_SECRET`).
  Para clientes nativos que llamen directo a `apps/api` con token Bearer de usuario (sin BFF),
  `apps/api` aplica las mismas políticas vía `DIRECT_BEARER_ROUTE_RATE_LIMITS` usando `API_TRUSTED_IP_HEADER`
  o la IP TCP del par, y omite la comprobación cuando el request llega firmado por el BFF para no
  contar doble. Fuera de `NODE_ENV=development` explícito, falla cerrado con 503.
- La sesión de esos clientes Bearer se resuelve con `POST /internal/sessions/resolve` en
  `apps/auth` (autenticado con `AUTH_INTERNAL_SECRET`), no con el `get-session` público:
  todas las consultas llegan a auth desde la IP del API y habrían compartido el cupo por IP que
  Better Auth aplica a `/api/auth/*` (hasta 2026-12-26, también a `get-session`). El
  endpoint interno llama a `auth.api.getSession` en proceso, fuera de ese limitador; el límite por cliente es el de `apps/api`.
- Desde 2026-12-26, el `get-session` público tampoco tiene límite por IP en Better Auth
  (`"/get-session": false`). El cupo por defecto, 100 peticiones por IP, solo se reinicia
  10 s después de la última petición admitida: varias personas detrás de una misma IP podían agotarlo y web respondía
  `auth.unavailable` con sesiones válidas. Tampoco protegía a Postgres, porque una petición
  rechazada costaba 3 sentencias, las mismas que una consulta sin limitador. A cambio, `apps/auth`
  ya no frena a un cliente que repita `get-session` sin parar; un tope tendría que ponerse en el
  borde o volver con un máximo más alto. Los demás endpoints de auth conservan sus límites.
- Al desplegar, `RATE_LIMIT_FINGERPRINT_SECRET` se configura en el API (Railway) y se
  retira del Worker. Si se reutiliza el valor anterior, las ventanas abiertas siguen
  contando; si no, se reinician una vez.

- Con varias réplicas del API, cada una ejecuta la purga; `SKIP LOCKED` evita que se
  esperen entre sí. Si el proceso no corre (API caído), las ventanas vencidas se acumulan
  hasta el siguiente arranque, sin afectar a las decisiones.

## Alternativas descartadas

- **Mantener Hyperdrive con una conexión local fija en `wrangler.jsonc`.** Quita la
  variable, pero web sigue dependiendo de Postgres solo por esta tabla.
- **Limitar dentro de cada ruta del API.** Una ruta del BFF puede hacer varias llamadas
  al API, y contaría varias veces el mismo intento.
- **Purgar dentro de cada check, o con muestreo aleatorio.** Era el diseño inicial: una
  transacción de 5–6 viajes (`BEGIN`, `SET LOCAL lock_timeout`, `DELETE`, uno o dos `INSERT`,
  `COMMIT`) por intento, y la cadencia de la purga dependía del tráfico.
- **Purga desde el cron del Worker web.** Añade una ruta interna y una llamada del edge para
  una tabla que solo escribe el API.
- **Durable Objects o el binding `ratelimits` de Cloudflare.** Otro estado fuera de
  Postgres; el binding solo admite ventanas de 10 o 60 segundos y las invitaciones usan 900.

## Verificación

- Tests de la ruta del API (secreto, 503 sin configurar, política desconocida, límite por
  actor y por IP), de las políticas y de la huella. Los tests de Postgres del limitador
  se movieron con él y siguen requiriendo `TEST_DATABASE_URL`.
- Test con Postgres que retiene el lock de un contador: una ráfaga de checks falla y una
  consulta del pool de producto termina antes que cualquiera de ellos.
- Tests con Postgres del check en una sentencia: una sola sentencia por check, que deja la
  sesión con `lock_timeout` 0; con un pool sin `lock_timeout` de arranque (como en Neon), un
  contador bloqueado devuelve `55P03`; un lock retenido sobre la IP deja sin contar
  también al actor (atomicidad); checks concurrentes con el mismo actor e IPs distintas no
  entran en deadlock; 20 intentos concurrentes se cuentan exactos.
- Tests con Postgres de la purga: borra solo lo vencido, respeta el tamaño de lote y el
  límite por ejecución, y salta filas bloqueadas. Con la tabla bloqueada, un lote sin
  respuesta falla, su conexión se destruye, el job se detiene y la siguiente ejecución
  termina.
- Tests con Postgres de los pools de API y auth: una transacción prestada que Postgres
  termina (`25P03`, `57P01`) llega al manejador sin tumbar el proceso y el pool sigue
  sirviendo.
- Tests del BFF: 429, falla cerrada sin IP, sin secreto y con error del API, y la llamada
  HTTP al API con el secreto y la IP.

- **Verificación en vivo sobre Railway Postgres (2026-12-23, #381):**
  - Medido en `https://api.staging.futrob.com/v1/internal/rate-limits/check` (`n=20`):
    `Server-Timing` `total` p50 `7.0 ms` / p95 `12.9 ms`; consulta Postgres de una sola sentencia
    `db` p50 `3.9 ms` / p95 `7.9 ms` (`1 queries`, `pool` `0.0–0.1 ms`).
  - Prueba en vivo de aislamiento entre 2 IPs con la política `public-account-deletion`: la IP 1
    alcanzó `outcome: "limited"`, `limitedBy: "ip"`, `retryAfterSeconds: 142` en el 6.º intento,
    mientras la IP 2 siguió recibiendo `outcome: "allowed"`.

No comprobado: comparativa contra Neon (directo o pooler), ya que producción corre sobre Railway
Postgres.
