# ADR-0036: Lecturas condicionales, caché de borde pública y caché positiva de sesión

- Estado: Aceptada
- Fecha: 2026-12-15
- Relacionado: [ADR-0024](/docs/adr/0024-anonymous-public-portal-reads.md) ·
  [ADR-0032](/docs/adr/0032-auth-node-runtime.md) ·
  [ADR-0017](/docs/adr/0017-contextual-capability-authorization.md) ·
  [ADR-0005](/docs/adr/0005-typed-private-api.md)
- Extiende: ADR-0024 (resuelve su «pendiente» de `ETag` y caché pública en el borde) y
  ADR-0032 punto 4 (la memoización de `get-session` por `Request` gana una caché positiva
  entre peticiones, sin JWT)
- Índice: [Registro de decisiones](/docs/adr/README.md)
- Verificación: [caché de páginas](/apps/web/src/shared/infrastructure/http/edge-page-cache.test.ts) ·
  [caché de sesión](/packages/identity/src/application/session-cache/positive-session-cache.test.ts) ·
  [304 tras la puerta](/apps/api/src/http/routes/public-portal.test.ts)

## Contexto

Issue #407. Cada visita al portal público renderiza en el Worker, llama a la API de producto y
devuelve el mismo HTML a todos los espectadores. Las lecturas de estadísticas se repiten con el
mismo contenido entre resultados oficiales. Cada SSR/BFF autenticado hace además un
`get-session` por HTTP desde el borde hasta `apps/auth` (ADR-0032, consecuencia sin medir).

Restricciones:

- Un `304` nunca puede saltarse la puerta de publicación (ADR-0024) ni la autorización
  contextual (ADR-0017): retirar una publicación o perder un permiso tiene que verse en la
  siguiente revalidación.
- `sourceRevisionMax` y `updatedAt` no cubren todos los campos visibles (nombres de equipo,
  sanciones, estado de publicación), así que no sirven como validador.
- La caché del borde (`caches.default`) es local a cada PoP: `cache.delete()` no invalida
  nada globalmente.
- ADR-0032 deja a `apps/auth` como única autoridad de sesiones; web nunca firma ni verifica
  cookies. Un JWT de sesión rompería eso y no se puede revocar antes de que caduque.

## Decisión

### 1. `ETag` débil derivado del contenido y `304` después de autorizar

- El validador es `W/"<sha256 base64url, 22 caracteres>"` del cuerpo JSON exacto
  (`weakEtag`, `ifNoneMatchSatisfied` en `@futrob/api-contracts`). No usa revisiones ni
  fechas: cualquier campo visible que cambie produce otro `ETag`.
- En `apps/api`, el middleware `conditionalGet` corre **después** del handler: solo un `200`
  JSON de `GET`/`HEAD` que ya pasó la puerta o la autorización recibe `ETag`, y solo entonces
  se compara `If-None-Match`. Una lectura denegada (401/403/404) sale `no-store` sin `ETag`
  aunque el cliente envíe un validador vigente. Las respuestas `no-store` (p. ej.
  `include=share`) nunca reciben validador.
- Rutas: `/api/v1/public/*` (conserva `PUBLIC_READ_CACHE_CONTROL`) y las lecturas privadas de
  estadísticas (`standings`, `rankings`, `team-statistics`, `team-performance-ranking` y
  `/players/me/statistics`), que pasan a `private, no-cache` con
  `Vary: Authorization, x-futrob-actor-id`.
- El `304` copia solo `Cache-Control`, `Content-Location`, `Date`, `ETag`, `Expires`, `Vary`,
  `X-Request-ID` y las cabeceras CORS ya concedidas al origen (`notModifiedHeaders`), sin
  cuerpo: sin `Access-Control-Allow-Origin` el navegador rechaza el `304` como error de red.
- El BFF web repite el patrón para el navegador (`privateConditionalRead`,
  `withConditionalGet`): calcula el `ETag` sobre la respuesta ya autorizada, con
  `Vary: Cookie` en las privadas.
- `@futrob/sdk` acepta `conditionalReads: { store, partition }` (opt-in). Guarda pares
  `ETag`/cuerpo por partición (actor, servicio o anónimo) y URL, envía `If-None-Match` y ante
  un `304` vuelve a validar el cuerpo guardado con el schema; si el schema ya no lo acepta,
  borra la entrada y repite la lectura una vez sin validador. Un `304` sin entrada enviada es
  un error, y un `If-None-Match` propio del llamador (opciones o `getExtraHeaders`) nunca se
  combina con el del SDK ni se responde con un cuerpo guardado; 401/403/404/410 borran la
  entrada. El BFF lo usa con un almacén LRU en memoria
  (256 entradas, 4 MiB); móvil y CLI no lo activan.

### 2. Caché de páginas públicas en `caches.default`, antes de los loaders

- `server.ts` consulta la caché antes de `startServer.fetch`, solo en producción y con
  `ExecutionContext`.
- Solo se cachean `GET` del portal en una allowlist de secciones y parámetros
  (`edge-page-cache.ts`): la ficha de organización `/{org}`, las secciones `teams`, `rules`,
  `bracket` y `rankings`, y la ficha de equipo. La portada, el calendario y la tabla quedan fuera:
  sus herramientas de compartir las sirven `no-store`. El slug se valida exacto. Cualquier otro parámetro de consulta y cualquier
  cookie que no sea neutral (`futrob_locale` y cookies de bot de Cloudflare) o una
  `Authorization` hacen que la petición vaya directa al render, sin consultar la caché.
- Clave: `origin` (host) + id de despliegue (`CF_VERSION_METADATA`) + idioma efectivo + ruta +
  consulta ordenada. El idioma se resuelve de `futrob_locale` decodificado igual que lo lee el
  render (`getCookie`), así que dos codificaciones del mismo valor comparten la copia. Un despliegue nuevo no sirve HTML viejo con assets que ya no existen.
- Se guarda solo un `200 text/html` sin `Set-Cookie` y sin `no-store`/`private`/`no-cache`,
  con `public, max-age=0, s-maxage=30` y su `ETag`. Un error degradado del loader marca la
  respuesta `no-store`. El hit responde `x-futrob-edge-cache: hit` y `304` si el validador
  coincide.
- La invalidación de estas páginas es por caducidad (30 s, igual que ADR-0024): no se depende
  de `cache.delete()`.

### 3. Medios versionados: la puerta corre siempre, los bytes se cachean detrás

- Logos y portadas públicos se sirven con `public, no-cache` y `ETag` fuerte `"<versión>"`. El
  navegador y la CDN revalidan en cada uso; la ruta aplica la puerta de publicación y la
  versión **antes** de responder `304` o de leer bytes.
- Los bytes se guardan en `caches.default` con clave `ruta + ?v=versión`, que solo se consulta
  después de la puerta. En un miss los bytes salen al visitante a la vez que se escribe la copia
  (`tee` + `waitUntil`). Retirar la publicación o reemplazar la imagen deja de servirla en
  todos los PoP en la siguiente petición, sin purgas: la copia vieja queda inaccesible y
  caduca sola (24 h).

### 4. Caché positiva de sesión con feed de revocaciones (no JWT)

- `PositiveSessionCache` (`@futrob/identity`) guarda solo sesiones válidas, con clave en la
  huella SHA-256 de la credencial (cabecera `Authorization` y cookies `better-auth.*`, nunca la
  credencial). Dura como máximo 15 s y deja de usarse 5 s antes de `expiresAt`. "Sin sesión" y
  los fallos siempre vuelven a preguntar.
- La usan el BFF web (`resolveAuthSession`, un registro por isolate) y `apps/api` (verificador
  de Bearer nativo). `/internal/sessions/resolve` responde ahora `{ actorId, userId, expiresAt }`.
- **Revocación entre réplicas e isolates.** Un trigger de Postgres sobre `auth_sessions`
  (migración `0081`) inserta en `auth_session_revocations` en la misma transacción cada sesión
  borrada (cierre de sesión, `revokeSessions`, cascada de borrado de identidad), con token o
  usuario cambiados o con expiración acortada. Otro trigger sobre `auth_users` registra también
  los cambios de nombre, porque la caché web guarda el nombre visible. `apps/auth` lo expone en
  `GET /internal/sessions/revocations?since=` (secreto interno o de proxy, `no-store`), con
  cursor en hora de la base y un margen de 30 s para transacciones lentas.
- Un hit exige una lectura del feed **enviada** en los últimos 5 s (una respuesta lenta no abre
  una ventana nueva), que no haya revocación del usuario posterior al inicio de la consulta y
  que la entrada siga vigente después de esperar al feed. Si el feed falla, la caché no
  responde nada y cada petición va a `apps/auth` (fallback); el feed no se reintenta hasta
  pasado el intervalo, así que un feed caído cuesta una consulta por petición, no dos. Un feed truncado vacía la caché. Una consulta en
  vuelo durante una revocación o invalidación local no se guarda.
- Las acciones locales invalidan al instante: el proxy web borra la huella antes y después de
  cada `POST` a `/api/auth/*`, y `apps/api` olvida las sesiones del actor antes y después de
  `revokeAll`/`eraseIdentity`.
- Peor caso para que una revocación se vea en otra réplica: unos 5 s tras el commit. Los errores
  del feed son `TaggedError` (`auth.internal_unavailable` en el API, `auth.unavailable` en web).

## Consecuencias

- Un espectador que repite una lectura recibe `304` sin cuerpo; la API sigue ejecutando la
  lectura y la puerta, así que el ahorro es de red y serialización, no de base de datos.
- El HTML del portal puede tener hasta 30 s de retraso por PoP, igual que el JSON público
  (ADR-0024). La pausa o retirada de una competición tarda lo mismo en reflejarse en el HTML
  cacheado; los medios y el JSON condicional la reflejan en la siguiente petición.
- Cada réplica o isolate con caché de sesión lee el feed como mucho cada 5 s mientras recibe
  tráfico autenticado; la tabla se poda a la hora.
- Una sesión revocada puede seguir sirviendo unos segundos en otra réplica. Es el precio del
  ahorro de `get-session`; el JWT habría alargado esa ventana hasta su caducidad.
- `auth_session_revocations` es una tabla de auth (ADR-0021), fuera del esquema de Better Auth
  y comprobada por la readiness de `apps/auth`.

## Alternativas descartadas

- **`ETag` desde `sourceRevisionMax`/`updatedAt`.** No cubren nombres, sanciones ni estado de
  publicación: un validador vigente ocultaría cambios visibles.
- **`304` antes de autorizar.** Revelaría que un recurso no visible no cambió y conservaría
  copias tras perder el acceso.
- **Purga con `cache.delete()` o la API de purga.** La primera es local al PoP; la segunda
  añade credenciales de zona y un fallo silencioso más. La versión en la clave y la puerta
  previa no necesitan purga.
- **Sesión como JWT o caché de cookie de Better Auth.** Rompe ADR-0032 (web firmaría o
  verificaría) y no se puede revocar antes de caducar.
- **Invalidación por mensaje (Queues, pub/sub).** Una entrega perdida dejaría una sesión
  revocada viva sin que la caché lo sepa; el feed por cursor detecta el fallo y vuelve a
  `apps/auth`.

## Estado de implementación y evidencia

Implementado en el checkout; no desplegado. **No se probó contra Cloudflare desplegado** (Cache
API real, `CF_VERSION_METADATA`) ni contra varias réplicas reales.

- Contrato: [conditional-request.ts](/packages/api-contracts/src/v1/conditional-request.ts).
- API: [conditional-get.ts](/apps/api/src/http/middleware/conditional-get.ts),
  [app.ts](/apps/api/src/app.ts),
  [verificador con caché](/apps/api/src/adapters/identity/cached-bearer-session-verifier.ts),
  [composición](/apps/api/src/di/auth-internal.composition.ts).
- SDK: [conditional-reads.ts](/packages/sdk/src/conditional-reads.ts) y
  [http.ts](/packages/sdk/src/http.ts).
- Web: [edge-page-cache.ts](/apps/web/src/shared/infrastructure/http/edge-page-cache.ts),
  [conditional-response.ts](/apps/web/src/shared/infrastructure/http/conditional-response.ts),
  [public-media.ts](/apps/web/src/modules/public-portal/server/public-media.ts),
  [session-cache.ts](/apps/web/src/modules/identity/server/session-cache.ts) y
  [auth-proxy.ts](/apps/web/src/modules/identity/server/auth-proxy.ts).
- Auth: [session-revocations.ts](/apps/auth/src/adapters/auth/session-revocations.ts),
  [migración 0081](/apps/api/migrations/0081_auth_session_revocations.sql).
- Pruebas unitarias y de contrato: `304` solo tras `statistics.read` y con la puerta abierta,
  403/404 sin `ETag` con validador vigente, pausa que cambia el validador, `include=share` sin
  validador, SDK con `304`, caché de páginas (cookies, `Authorization`, parámetros fuera de la
  allowlist, `Set-Cookie`, idioma y despliegue en la clave), medios (`304` sin leer R2, bytes
  solo tras la puerta, retirada y reemplazo → 404), caché de sesión (TTL, expiración, feed
  caído, truncado, carreras en vuelo, invalidación local).
- Integración contra Postgres 17 local (contenedor desechable, 85 migraciones): el trigger
  registra cierre de sesión, `revokeSessions` y la cascada de borrado de identidad en la misma
  transacción, y un rollback no registra nada.
