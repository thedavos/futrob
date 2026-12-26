# ADR-0024: Lecturas públicas anónimas del portal

- Estado: Aceptada
- Fecha: 2026-10-29 (actualizada 2026-11-10: URL pública y portal web; 2026-12-07: portada
  subida, deducciones, fichas de equipo y de organización, #368; 2026-12-10: `include=progress,champion`
  y lectura compuesta `.../cover`, #406; escudo de equipo verificado por EA, #399; 2026-12-15:
  `ETag`, caché de borde y medios revalidados, #407 → [ADR-0036](/docs/adr/0036-conditional-reads-edge-cache-and-session-cache.md))
- Relacionado: [ADR-0004](/docs/adr/0004-multi-tenant-d1-scoping.md) · [ADR-0005](/docs/adr/0005-typed-private-api.md) · [ADR-0018](/docs/adr/0018-authenticated-competition-discovery.md) · [ADR-0022](/docs/adr/0022-organization-profile-and-logo.md)
- Extiende: ADR-0005 (un grupo de rutas anónimo de primera parte, junto al contrato privado) y ADR-0018 (la lectura anónima que aquel dejó fuera)
- Índice: [Registro de decisiones](/docs/adr/README.md)
- Verificación: [lecturas públicas](/apps/api/src/http/routes/public-portal.test.ts) ·
  [medios públicos](/packages/public-portal/src/application/resolve-public-media/resolve-public-media.use-case.test.ts)

## Contexto

FR-16 pide un portal para espectadores con portada, calendario, resultados, tabla,
bracket, equipos y jugadores, y FTR-PUB-001 prohíbe que lleguen datos privados, tokens,
identificadores internos de plataforma o payloads crudos de EA. Hoy `@futrob/public-portal`
está vacío. Las lecturas de tabla y rankings existen, pero exigen `STATISTICS_PERMISSION.read`
(organizador y staff) y devuelven `organizationId` y `playerProfileId`; no sirven como contrato
público. ADR-0005 limita el contrato `/api/v1` a clientes propios con autenticación de
servicio, y ADR-0018 dejó explícitamente fuera el portal anónimo.

## Decisión

**Un grupo de rutas anónimo de primera parte.**
`GET /api/v1/public/organizations/{organizationSlug}/competitions/{competitionKey}` y sus
recursos `.../cover`, `.../standings`, `.../calendar`, `.../teams`, `.../rules`, `.../bracket` y
`.../rankings/{kind}` no usan `createServiceAuthMiddleware`: no leen sesión ni secreto de
servicio. Es un contrato para nuestras propias superficies (web, SSR, móvil), no
una API de terceros: ADR-0005 sigue vigente para todo lo demás y las rutas privadas no cambian.
No se añade `?public=true` a rutas con `organizationId`; el grupo público es otro árbol.
`GET /api/v1/public/organizations/{organizationSlug}` y
`.../competitions/{competitionKey}/teams/{teamRef}` son las fichas de organización y de equipo
(#368), con las mismas garantías.
`GET /api/v1/public/competitions` (`ListPublicCompetitionsUseCase`, puerto
`PublishedCompetitionDirectoryPort`) lista entre organizaciones solo la dirección pública
(`organizationSlug`, `competitionKey`) y `updatedAt` de las competiciones visibles, sin nombre ni
ids internos: es la fuente del `sitemap.xml` de la web (SEO-01). El caso de uso vuelve a aplicar
la política de visibilidad, así que un lector que devuelva un borrador no lo publica.

**La lógica vive en `@futrob/public-portal`**, no en la ruta ni en `statistics`.
Los casos de uso (`GetPublicCompetitionUseCase`, `GetPublicCoverUseCase`, `GetPublicStandingsUseCase`,
`GetPublicCalendarUseCase`, `GetPublicTeamsUseCase`, `GetPublicTeamUseCase`,
`GetPublicRulesUseCase`, `GetPublicBracketUseCase`, `GetPublicRankingsUseCase`,
`GetPublicOrganizationUseCase`, `ResolvePublicMediaUseCase`) reciben una `PublicCompetitionKey`
o un slug y ningún `ActorId`. Dependen de puertos de lectura propios
(`PublishedCompetitionReaderPort`, `PublicStandingsReaderPort`, `PublicCalendarReaderPort`,
`PublicTeamDirectoryPort`, `PublicRulesReaderPort`, `PublicBracketReaderPort`,
`PublicRankingsReaderPort`, `PublicPlayerDirectoryPort`, `PublicOrganizationReaderPort`); los
adapters están en
`apps/api/src/adapters/public-portal/` y se componen en `apps/api/src/di/public-portal.module.ts`.

**Publicación como única puerta.** `resolvePublishedCompetition` es el único punto que decide
si un espectador ve algo. Son visibles `published`, `paused` y `finished`. `draft`, `archived` y
`registration` responden igual que una clave inexistente: `404 public_portal.competition_not_found`,
sin pistas del motivo. `registration` es descubrible por actores autenticados (ADR-0018) pero aún
no tiene fixture, tabla ni resultados, así que el portal anónimo no existe para esa fase. Si ya
no hay publicación, ningún otro lector (estadísticas, calendario, equipos) se invoca.
Una organización es pública cuando al menos una de sus competiciones lo es
(`resolvePublicOrganization`): un slug desconocido y una organización que nunca publicó responden
igual, `404 public_portal.organization_not_found`.

**Proyección por allowlist, no por borrado.** Cada respuesta se construye campo a campo desde un
tipo de salida propio; no se hace spread ni se elimina de un DTO privado. Los schemas de
`@futrob/api-contracts` son `z.strictObject`: una clave inesperada hace fallar el parseo de la
respuesta en la API (500, no fuga) y en el SDK. Quedan fuera por construcción: `organizationId`,
`competitionId`, `teamId`, `playerProfileId`, `createdByActorId`, `creationKey`, las claves de
portada y de escudo subidos (incluyen el `organizationId` en la ruta de R2), el motivo y el autor
de una sanción, disputas, solicitudes de reprogramación, contactos de miembros,
`formulaVersion`, `sourceRevisionMax`, candidatos, `fixturePlanId`, y todo `OfficialResult`
(`slots`, `providerMatchRef`, ids de club EA, estadísticas por jugador, `approvedBy`). Una fila de
tabla o de calendario cuyo equipo no tenga nombre público se omite en lugar de mostrar un id.
El nombre de la organización solo aparece en su ficha (#368), nunca en las lecturas de una
competición.

**Campos nuevos por opt-in.** Los clientes ya publicados validan las respuestas en modo estricto,
así que un campo nuevo en un recurso existente solo se envía cuando se pide con `include`, una
lista separada por comas (`publicIncludes`): `include=cover` añade `coverImageUrl` a la portada y
`include=progress,champion` añade el resumen de avance (`progress`) y `championName` (#406);
`include=tables,deductions,team_refs` añade las tablas por fase, `pointsDeducted` y `teamRef` en
cada fila (también en el espejo `rows`); `include=refs` añade `ref` a cada equipo. Sin `include`,
la respuesta es idéntica a la anterior. Los recursos nuevos (fichas de equipo, organización y
lectura compuesta `.../cover`) llevan todos sus campos bajo la misma puerta de publicación,
allowlist estricto y `PUBLIC_READ_CACHE_CONTROL`.

**Deducciones.** `pointsDeducted` son los puntos que las sanciones activas restan (ADR-0028), ya
descontados de `points`; una fila guardada antes de las deducciones vale 0. Nunca se publica la
sanción, su motivo ni quién la impuso.

**Referencia pública de equipo.** Un equipo se nombra en el portal con una referencia opaca
acotada a la competición: `base64url(sha256("{competitionId}:{teamId}"))`, 16 caracteres. Es
estable, distinta en cada competición y no revela el id; no necesita secreto ni migración porque
solo resuelve equipos que el portal ya nombra (participantes aprobados y equipos del fixture
activo). Solo `TeamsPublicTeamDirectory` sabe calcularla; los casos de uso la tratan como opaca y
sus pruebas usan referencias distintas del id. La ficha de equipo proyecta el nombre,
`crestUrl` (solo el escudo verificado por EA, ver más abajo), las cuentas de juego declaradas en la plantilla (orden alfabético; un jugador sin cuenta se
omite), sus resultados oficiales aprobados y sus filas de tabla con fase y grupo. Una referencia
que no nombra un equipo de la competición responde `404 public_portal.team_not_found`.

**Escudo de equipo: solo con procedencia del proveedor (#399).** El dominio del CDN solo dice
dónde se aloja una imagen; la procedencia la da quién obtuvo el id. El `imageUrl` que un jugador
envió al vincular un club (`player_external_club_associations`) nunca se publica, aunque coincida
con el CDN de EA del club conectado: el id de asset lo eligió el jugador.

El portal publica solo el escudo que el servidor leyó de EA para el club conectado:

- **Fuente.** `customKit.crestAssetId` de `/clubs/info`, consultado por el adapter de EA
  (`EaClubsGameDataAdapter.getClubInfo`, única salida a EA según ADR-0013). Responde aunque el
  club aún no tenga partidos. Nunca se usa el `TEAM` de los partidos (el id del equipo real que el
  mapeador de partidos usa como respaldo) ni entrada de un miembro. `@futrob/ea-clubs` solo acepta
  ids decimales (`parseEaCrestAssetId`) y normaliza la edición (`"FC 26"` → `fc26`) al construir
  la URL con `buildEaClubCrestUrl`.
- **Dato persistido.** `team_external_club_connections.crest_asset_id` (migración 0079, `CHECK`
  de dígitos) en `ExternalClubConnection.crestAssetId`. Un capitán no lo declara: guardar el mismo
  club (proveedor, club, edición y plataforma) lo conserva; conectar otro lo pone a `null` en la
  misma escritura. Cada guardado es una nueva `crest_revision` con `crest_pending` activo y
  `crest_checked_at` a `null`: la consulta queda pendiente para ese guardado.
- **Cuándo se consulta.** Solo en lote, fuera de cualquier petición: vincular o cambiar de club
  guarda la conexión y responde sin esperar a EA. El Cron del Worker llama cada 5 minutos a
  `POST /api/v1/internal/teams/external-club-crests/run` (secreto interno), que consulta hasta 5
  conexiones EA pendientes o sin escudo, primero las nunca consultadas desde su guardado. Solo una
  respuesta de EA resuelve la consulta pendiente; un fallo deja el escudo almacenado (la ficha
  sigue mostrando el verificado) y la consulta pendiente, que se repite al cabo de una hora
  (`crest_checked_at`), igual que una conexión sin escudo. Un escudo verificado y respondido no se
  vuelve a consultar hasta el siguiente guardado. La CLI lo expone como `team-crests-run`. La
  consulta va al adapter de EA sin la caché de respuestas del proveedor: esa caché sirve una
  entrada vencida cuando falla el refresco, y un escudo verificado debe venir de una respuesta
  vigente de EA.
- **Guarda de concurrencia.** La escritura es un compare-and-set sobre la revisión y
  `(provider_key, external_club_id, game_edition, platform)` leídos antes de preguntar a EA, y no
  acepta una consulta anterior a la última registrada: la respuesta tardía del club anterior, o la
  de un guardado anterior del mismo club, no modifica la fila.
- **Proyección.** `TeamsPublicTeamDirectory.findByRef` construye `crestUrl` con
  `buildEaClubCrestUrl(gameEdition, crestAssetId)` desde ese dato; sin escudo verificado responde
  `null` y la web muestra las iniciales. Por ahora solo la ficha de equipo lo publica; tabla, lista
  de equipos y portada siguen sin escudo hasta valorarlo.

**Ficha de organización.** `/{organizationSlug}` publica el nombre, el escudo y las competiciones
visibles con `exploreListing: listed`, por `updatedAt` descendente. Una organización que guardó
un slug antes de que una página del sitio ocupara `/{slug}` (`terms`, `privacy`…) tiene su ficha
en `/o/{slug}`; el prefijo de una letra nunca es un slug (mínimo 3 caracteres), así que no tapa a
nadie, y `/o/{slug}` de cualquier otro slug redirige con 301 a `/{slug}`. Una competición `unlisted`
sigue accesible por su enlace (ADR-0033) pero no se lista; un borrador nunca.

**Imágenes subidas por dirección pública.** La clave de R2 de una portada o un escudo incluye el
`organizationId`, así que no sale del dominio: el caso de uso publica solo una versión
(`publicMediaVersion`, FNV-1a de 32 bits de la clave) y la API construye la URL absoluta
`{WEB_BASE_URL}/media/public/organizations/{slug}[/competitions/{key}/cover | /logo]?v={versión}`.
El Worker web, dueño de R2, resuelve esa dirección con dos rutas de servicio
(`GET /api/v1/internal/public-media/organizations/{slug}/logo` y
`.../competitions/{key}/cover`, autenticadas con el secreto BFF), que aplican la misma puerta de
publicación y responden `{ key, version }` o `404 public_portal.media_not_found` (preset,
monograma, o dueño no público). La versión cambia con cada subida: un `?v=` distinto del actual
nombra una imagen reemplazada y responde 404, así que los bytes nuevos nunca quedan en caché bajo
la URL anterior. Como la publicación se puede retirar, la imagen no es inmutable: desde #407 se
sirve con `public, no-cache` y `ETag` `"<versión>"`, y cada uso pasa por la puerta de publicación
antes del `304` o de los bytes, que se cachean en el borde detrás de la puerta
([ADR-0036](/docs/adr/0036-conditional-reads-edge-cache-and-session-cache.md)).

**La URL pública es `/{organizationSlug}/{competitionKey}`.** `PublicCompetitionKey` es el par
slug de organización (ADR-0022) + clave de competición. El slug acota la búsqueda: una
competición servida bajo el slug de otra organización responde igual que una inexistente, así que
el portal nunca confirma que un id existe en otro tenant. La clave de competición sigue opaca: el
único lugar que sabe cómo se relaciona con el id interno es
`OrganizationScopedPublishedCompetitionReader`, y hoy es el `competitionId`. Los tests de
`public-portal` usan una clave distinta del id para que ningún caso de uso pueda asumir igualdad.
Cambiar a un slug o código corto por competición toca ese adapter; las rutas no cambian. La web
usa la misma forma (`apps/web/src/routes/$organizationSlug/$competitionKey*`), y
`RESERVED_ORGANIZATION_SLUGS` incluye las rutas de primer nivel de la app (`pricing`,
`entry-invitations`, `roster-invitations`, `terms`, …) para que ningún slug nuevo las tape; una
prueba lee el árbol de rutas y falla si un segmento de primer nivel sigue siendo un slug válido.
Leer un slug guardado no valida la reserva (`parseStoredOrganizationSlug`), así que reservar una
palabra nueva no rompe a la organización que ya la tenía.

**El portal web se sirve por SSR sin sesión.** Las rutas del portal llaman a la API desde server
functions con un cliente SDK sin token, actor ni cookie (`modules/public-portal/server`), así que el
HTML inicial ya trae portada, calendario con resultados oficiales, tabla, bracket, equipos,
rankings y reglamento, y no depende de quién mira. Un 404 de cualquier lectura se convierte en la
página «Esta competición no está disponible» con estado HTTP 404; un fallo de red es un error
reintentable, no un 404. El bracket solo aparece como pestaña en formatos con eliminatorias. El
organizador abre el portal desde la vista general de la competición (`Ver portal público`) cuando
su estado es público.

**Enlaces a resultados oficiales.** El calendario con `include=share` y el recurso
`.../results/{resultRef}` exigen además `exploreListing=listed`. El estado `registration`
no habilita esta lectura. El calendario normal conserva el acceso directo a competiciones
no listadas y su contrato anterior. Solo se ofrece una referencia cuando hay dos equipos
identificados y un marcador oficial vigente en el fixture activo. Se elige la última revisión
antes de comprobar la aprobación. Una anulación no recupera una revisión anterior.

La referencia opaca se deriva de organización, competición y enfrentamiento. Permanece estable
al corregir un resultado. La versión incluye la revisión y la proyección pública, incluidos
los escudos verificados y la URL basada en `WEB_BASE_URL`. No se devuelven ids de equipos,
evidencias, motivos administrativos ni datos de cuentas. Se conserva el orden de los partidos
y la orientación del fixture según los equipos fijados al aprobar. La página
`/{organizationSlug}/{competitionKey}/results/{resultRef}` carga el resultado sin pasar por
la portada y permite volver al calendario. Un enlace retirado recibe el mismo 404 que uno
desconocido. La página, la lectura de detalle y el calendario con `include=share` usan
`no-store`.

El calendario web solicita `include=origin,graphics` con `no-store`. Esta opción conserva
la lectura por enlace de una competición no listada. La API añade referencias solo con
la función activa y para resultados aptos de competiciones listadas. Si se pide también
`share`, prevalece la lectura estricta de enlaces. Al abrir el diálogo se vuelve a leer el
resultado. El cliente prepara el PNG del formato elegido y mantiene la URL local solo
mientras se muestra. Compartir, descargar y copiar exigen una acción explícita.

La página del resultado y el calendario comparten el diálogo. La página muestra la acción
cuando recibe `socialPreview: true` en la lectura con `include=social`, que hoy acredita el
mismo interruptor para todos los formatos del resultado. Al abrir se comprueban de nuevo la
disponibilidad y la versión antes de pedir el PNG. Si cambia la proyección, la página actualiza
también su marcador y metadatos. La acción se oculta sin esa señal. Si el resultado se retira,
la página pasa al estado de enlace no disponible.

**Jornadas.** El calendario con `graphics`, `fixtures` o `share` incluye `roundRef` y
`stageKind`. La referencia opaca se deriva de organización, competición, fase y ronda
del fixture. La agrupación, el filtro, el ancla `#round-{roundRef}` y las comprobaciones
de vigencia usan esa identidad. La numeración puede repetirse entre fases.

Al completar un ZIP o volver a la pestaña, el cliente consulta el calendario con
`roundRef` e `include=origin,graphics,fixtures`. La API exige listado y gráficos activos,
lee el fixture y los resultados una vez y resuelve los escudos de esa jornada en lote.
La respuesta `no-store` limita las filas a esa ronda y añade `graphicVersions` por
referencia pública de partido, calculadas igual que en el detalle individual. No expone
revisiones internas. Si falta una versión, cambia el orden o el contenido de un encuentro,
o se retira el acceso, se descarta el ZIP. El calendario sin ese parámetro conserva su
contrato. Las dos comprobaciones de cada PNG siguen siendo independientes.

**Partidos programados.** El parámetro adicional `fixtures` conserva el contrato de los
clientes que solo solicitan `graphics`. Con el mismo interruptor activo, el calendario puede
devolver `fixtureRef` cuando la competición está listada y en estado `published`. El cruce
debe pertenecer al fixture activo, tener dos equipos con nombre público, seguir pendiente de
inicio y carecer de resultados, incluidos los anulados. La referencia tiene un espacio distinto
del de los resultados y se deriva del ámbito y del enfrentamiento. La lectura de
`.../fixtures/{fixtureRef}` devuelve los datos públicos y una versión que incluye hora, zona,
equipos, escudos, etapa, jornada, destino y plantilla. Su recurso `/graphic` reutiliza los
límites y la comprobación de acceso antes y después de generar. Las respuestas usan
`no-store`. Reprogramar cambia la versión. El inicio, la pausa, el cierre, una aprobación
anticipada o retirar la publicación revocan la imagen. El QR abre el calendario para que
también sirva después del inicio.

**Campeón.** La lectura opcional `cover?include=graphics` devuelve `championGraphic` solo
para competiciones finalizadas y listadas con imágenes habilitadas. La portada y el resumen
resuelven primero la identidad ganadora en la fuente oficial. Si falta el equipo en primer
lugar, el siguiente equipo visible no hereda su título. La imagen exige además un perfil
público vigente del mismo equipo. Solo se permite su escudo verificado.

Para una liga se exige una única tabla oficial guardada con un único primer puesto activo,
partidos jugados y resultados oficiales en todos los cruces emparejados del calendario.
El sistema suizo exige también clasificación final. En formatos con eliminatorias se toma
el ganador resuelto de una final oficial completa, sin deducirlo de los goles ni de la fase
anterior. Un pase libre no genera una imagen. La URL pública vuelve a la portada. La versión
incluye la fuente del título, la plantilla, el equipo, su escudo y el destino. El PNG vuelve
a comprobar la elegibilidad y la versión antes y después de consultar la caché en memoria.
La lectura opcional y el PNG usan `no-store`. La portada ordinaria conserva su contrato.

**Tablas oficiales.** `standings?include=tables,deductions,team_refs,graphics` solicita metadatos
opcionales por tabla. Con el interruptor de imágenes activo, una competición publicada, pausada
o finalizada y listada requiere una proyección guardada de su organización, al menos un partido
jugado en esa tabla y todos los nombres públicos resueltos. Un descanso suizo por sí solo no basta.
La referencia opaca separa organización, competición, fase y grupo. El enlace estable termina en
`/standings#table-{tableRef}`. La consulta con `graphics` conserva `tableRef` mientras la
tabla siga visible por enlace directo, incluso sin listado o con imágenes desactivadas.
Cada versión de `graphic.versions` identifica una página de hasta
cinco filas en el orden oficial. El hash incorpora la tabla completa, la hora de actualización,
la plantilla, la URL, la página y los escudos verificados en el orden de las filas.
Las conexiones se leen por lote dentro de la organización. Solo al añadir `crests` a
la consulta de gráficos, `graphic.crestUrls` incluye las URL públicas verificadas en el
orden de las filas de la tabla apta, con un valor nulo por cada escudo ausente. Node
descarga solo los escudos de la página solicitada y reutiliza los repetidos en ese PNG.
Una corrección o el cambio de un escudo invalida todas las páginas de esa tabla.
`/standings/{tableRef}/graphic` exige la versión vigente y aplica los mismos controles antes y
después de obtener el PNG. Tanto la lectura con `graphics` como la imagen usan `no-store`.
Deslistar mantiene la consulta directa sin ofrecer imágenes. Las copias descargadas quedan
fuera del control del portal.

**Imagen única de la tabla.** Para tablas con varias páginas el navegador compone el PNG
completo al solicitarlo. La función web anónima realiza una única lectura del SDK con
`graphics,crests` y aprovecha el lote que determina la versión de las páginas. Entrega
únicamente las versiones, las referencias de equipo y los escudos del grupo solicitado,
con `no-store`. No consulta fichas, plantillas ni cuentas. Los escudos son imágenes estáticas
públicas con CORS anónimo, igual que en la imagen de jornada. El navegador valida
primero la URL canónica del escudo. Solo para el lienzo añade al recurso estático
el parámetro `origin` con el origen de la página, sin ruta, parámetros ni fragmento.
Así las cachés distinguen los permisos de lectura de cada origen incluso si el CDN
omite `Vary: Origin`. La solicitud omite el referente y las credenciales. El Worker no
contacta con EA y la API sigue usando la URL canónica.
La vista valida de nuevo la tabla tras cargar los escudos y al cambiar de formato. Al volver
a la pestaña repite la lectura de escudos y comprueba la versión del grupo completo.

**Vista del enlace de resultado.** El HTML solicita `include=social` al leer el resultado.
La respuesta solo añade `socialPreview: true` si la API tiene imágenes activadas. Si falta
ese campo, se conserva la tarjeta general. Open Graph y Twitter usan la URL canónica del
resultado sin parámetros y una imagen de 1200 × 630 con el idioma y la versión vigentes.
La ruta web `/media/public/organizations/{slug}/competitions/{key}/results/{ref}/social.png`
permite la lectura sin JavaScript y mantiene bloqueado `/api/` en robots.txt. Fija el formato
`social` y reutiliza el límite, el SDK anónimo y la validación de acceso de cada PNG.
Los servicios externos pueden conservar una vista anterior incluso después de retirarla.

**PNG bajo demanda.** Con `RESULT_GRAPHICS_ENABLED=true` en la API, el recurso
`.../results/{resultRef}/graphic?format=feed&locale=es&v={version}` devuelve `image/png`.
La versión de la proyección incluye la plantilla. El servidor compara esa versión y la
elegibilidad antes de buscar la imagen en memoria y de nuevo antes de entregarla. Una
corrección invalida la URL de imagen anterior. La denegación, la versión obsoleta y la
función desactivada reciben el mismo 404. La respuesta siempre lleva `no-store`.

Node compone el PNG a partir de la proyección pública, las formas de Satoshi y los recursos
de marca preparados en la compilación. Solo el adaptador de EA puede descargar escudos del
CDN verificado. Las iniciales reemplazan un escudo ausente o inválido. La caché local limitada
separa versión, formato e idioma y comparte trabajo simultáneo. El BFF aplica un límite por IP
y devuelve los bytes verificados por el SDK. No hay R2, trabajos ni publicaciones automáticas.
El QR de los formatos verticales lleva a la página del resultado, que vuelve a validar el acceso. No se pueden retirar
copias descargadas o reenviadas.

**Caché explícita para la futura capa pública.** Las demás respuestas 200 envían
`Cache-Control: public, max-age=0, s-maxage=30, stale-while-revalidate=60`
(`PUBLIC_READ_CACHE_CONTROL`, en `@futrob/api-contracts`). El navegador siempre revalida; una caché compartida puede servir
30 s y una copia vieja otros 60 s mientras refresca. Las proyecciones oficiales se ejecutan en
proceso al confirmar un resultado, así que esa ventana es lo máximo que un espectador ve la tabla
anterior. Los errores siguen `no-store`: su cuerpo lleva el `requestId` de la petición. No hay
`Set-Cookie`, no se lee `Authorization` y la respuesta no varía por credenciales. Desde #407 cada
`200` lleva un `ETag` débil derivado del cuerpo y responde `304` solo después de pasar la puerta de
publicación; el HTML del portal se cachea en `caches.default` antes de los loaders
([ADR-0036](/docs/adr/0036-conditional-reads-edge-cache-and-session-cache.md)). Siguen pendientes:
quitar `X-Request-ID` de las copias almacenadas, invalidar con `statistics.rankings-updated` y
rate limiting en el borde. Esas cifras son un punto de partida; cambiarlas es editar una constante.

Desde #401 el BFF web aplica la misma política a `/api/v1/public/plans` y
`/api/v1/public/competitions/explore` y guarda sus éxitos en la Cache API de Workers
(`caches.default`), con clave por ruta y filtros validados. Solo un miss cuenta contra el límite
por IP de `explore` y llega a la API; 4xx, 5xx y 429 salen `no-store` y no se guardan. En
Cloudflare la Cache API caduca la copia a los 30 s de `s-maxage` e ignora
`stale-while-revalidate`.

## Consecuencias

- Hay un primer endpoint sin autenticación en el producto además de `meta`. Su seguridad depende de
  la puerta de publicación, de las proyecciones por allowlist y de los schemas estrictos, no del
  cliente. Los tests comprueban el JSON literal, la ausencia de ids internos y de payloads EA,
  el 404 sin fuga y que las rutas privadas sigan respondiendo 401/403.
- Un ID público igual al interno significa que conocer un `competitionId` publicado basta para
  leerlo. Es información ya visible en la URL; los permisos privados siguen exigiendo ownership
  (ADR-0004).
- La tabla pública de una competición sin proyección es una tabla vacía (200), no un error.
- Un enlace al portal expone el slug de la organización y el `competitionId`, igual que la URL
  privada; no da acceso a nada que no esté ya publicado.

## Alternativas descartadas

- **Abrir `GetCompetitionStandingsUseCase`/`GetCompetitionRankingsUseCase` a anónimos.** Mezcla
  autorización de staff con lectura pública y devuelve `organizationId` y `playerProfileId`.
- **Reutilizar los DTO privados quitando campos.** Un campo nuevo se publicaría por omisión.
- **Pasar por el BFF con `INTERNAL_JOB_SECRET`.** Haría que el secreto de servicio viaje por una
  ruta cacheable y que la caché pública dependa de credenciales.
- **Fijar ya un slug por competición.** Es una decisión de producto con migración y colisiones;
  no bloquea el contrato.

## Estado de implementación y evidencia

Decisión aceptada; composición in-memory y Postgres de lectura conectada; **no se ejecutó una
prueba contra Postgres real ni contra Cloudflare en esta revisión**.

- [Casos de uso y puertos](/packages/public-portal/src/index.ts) con pruebas de proyección, 404 y
  ausencia de lecturas posteriores sin publicación.
- [Schemas estrictos](/packages/api-contracts/src/v1/public-portal/schemas.ts).
- [Rutas y caché](/apps/api/src/http/routes/public-portal.ts) y
  [prueba HTTP anónima](/apps/api/src/http/routes/public-portal.test.ts).
- [Adapters](/apps/api/src/adapters/public-portal/readers.ts) y
  [composición](/apps/api/src/di/public-portal.module.ts).
- SDK: `client.publicPortal.{listCompetitions,getCompetition,getCover,getStandings,getCalendar,getTeams,getTeam,getOrganization,getRules,getBracket,getRanking}`
  y, solo para el Worker, `createPublicMediaResource` (`resolveOrganizationLogo`,
  `resolveCompetitionCover`).
- #368 (2026-12-07): pruebas HTTP anónimas en memoria de portada subida (URL absoluta sin
  `organizationId`), sanción de −3 sobre 6 puntos (`points: 3`, `pointsDeducted: 3`, sin motivo),
  ficha de organización (solo la listada; la no listada responde 200 por enlace; el borrador 404),
  ficha de equipo sin email, actor, organización, motivo de reprogramación, partido EA no oficial
  ni id de equipo, rutas de media con 401 sin servicio y 404 para preset, borrador y slug
  desconocido, y forma idéntica sin `include`. La ficha de un equipo cuyo jugador declaró la URL
  exacta del CDN de EA para el club conectado sigue respondiendo `crestUrl: null` (#399 mantiene
  esa prueba). Pruebas del
  adapter de referencia ([directorios](/apps/api/src/adapters/public-portal/directories.ts)).
- Rastreo (SEO-01): `apps/web/src/routes/robots[.]txt.ts`, `sitemap[.]xml.ts` y la
  [política de rastreo](/apps/web/src/shared/infrastructure/seo/crawl-policy.ts). El portal emite
  título por sección, canonical, Open Graph y Twitter con la portada; el área autenticada, los
  enlaces de invitación y el 404 del portal llevan `noindex`. La caché del sitemap es por
  cabecera (`public, max-age=300, s-maxage=300`), no Cache API.
- [Rutas web del portal](/apps/web/src/routes/$organizationSlug/$competitionKey.tsx) y
  [presentación](/apps/web/src/modules/public-portal/presentation/), con historias y pruebas de
  vistas; [recetario de verificación](/.agents/skills/verify-futrob/features/public-portal.md).
- Verificación en vivo (2026-11-10) contra un Postgres local migrado: golden path de CLI hasta
  publicar, un resultado oficial aprobado, `statistics-rebuild`, y SSR del portal con 200, el
  marcador oficial en el HTML inicial y 404 para borrador, otra organización y clave inexistente.
  No se probó contra Cloudflare desplegado.

No verificado en #368: las fichas y la resolución de media contra Postgres real (los adapters
usan los repositorios existentes, sin migración), el streaming de R2 en un Worker desplegado y
una disputa abierta real en la prueba de la ficha de equipo (el caso de uso no lee disputas; la
prueba solo comprueba que ninguna clave `dispute` llega al cuerpo).

- #399 (2026-12-10): prueba HTTP anónima en memoria con un EA simulado: con `/clubs/info`
  retenido, la vinculación responde 200 con la conexión guardada y `crestUrl: null` sin preguntar
  a EA; el lote del Cron guarda después `99160122` (`"FC 26"`) de un club sin partidos y la ficha
  publica la URL del CDN; al cambiar de club con EA fallando el escudo queda en `null`, la
  respuesta tardía del club anterior se descarta, el lote no repite antes de una hora y después
  guarda el escudo del club nuevo; si EA cambia después el escudo, volver a guardar el mismo
  club mantiene el verificado hasta que el lote guarda el nuevo, también cuando la primera
  consulta tras el guardado falla (se repite a la hora) o cuando una respuesta en curso del
  guardado anterior llega después (se descarta y el lote vuelve a preguntar); con una entrada de
  caché vencida y EA respondiendo 500 el lote
  registra el fallo y no publica nada hasta que EA responde; un id `../l1` o un club sin escudo
  dejan `null`. Las escrituras condicionales y la migración 0079 se probaron en memoria y contra
  un Postgres propio (esquema aislado; `apps/api/src/adapters/teams/repositories.test.ts`). En
  local, contra EA real, `team-crests-run` guardó el escudo de un club conectado y la ficha lo
  publicó. No se probó con el Cron de Cloudflare desplegado.

Pendiente: perfiles públicos de jugadores (requiere un nombre público propio; hoy el ranking y la
plantilla usan la cuenta de juego declarada), referencia pública de encuentro (deep links a un
enfrentamiento), una clave corta o slug por competición, y la caché pública en el borde.
