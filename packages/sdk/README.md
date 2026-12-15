# @futrob/sdk

Cliente HTTP tipado (estilo Stainless) para la API privada Futrob (`/api/v1`).

```ts
import { createFutrobClient } from "@futrob/sdk";

const futrob = createFutrobClient({
  baseUrl: "https://app.example.com/api/v1",
  getAccessToken: async () => token,
});

await futrob.meta.ping();
await futrob.gameData.clubs.search({ query: "Fera" });
await futrob.gameData.clubs.retrieve("10754");
await futrob.gameData.clubs.matches("10754", { matchType: "friendlyMatch" });
```

Depende solo de `@futrob/api-contracts`. No importa módulos de `apps/web`. No llama a EA.

El mismo cliente TypeScript cubre `apps/web` y `apps/mobile`, ambas superficies del MVP. La app nativa usa React Native + Expo; no hay SDK Dart/Flutter.

## Timeouts, reintentos y cancelación

Por defecto el cliente no aplica timeout ni reintentos (compatibilidad con el comportamiento
histórico). Todo es opt-in:

```ts
const futrob = createFutrobClient({
  baseUrl: "https://app.example.com/api/v1",
  timeoutMs: 15_000, // por intento; desactivado si se omite
  maxRetries: 2, // solo verbos idempotentes (GET/PUT/DELETE); 0 si se omite
});

// Por request: señal, timeout, reintentos (incluye POST/PATCH si se pide explícito) y headers.
await futrob.gameData.clubs.search(
  { query: "Fera" },
  {
    signal: controller.signal,
    timeoutMs: 5_000,
    maxRetries: 1,
    headers: { "X-Trace": "portal" },
  },
);
```

Los reintentos cubren errores de red y respuestas `408`/`429`/`5xx`, respetando `Retry-After`
(con backoff exponencial acotado a 15 s). Un request abortado nunca se reintenta y lanza el
error de abort; un timeout lanza `FutrobRequestTimeoutError`.

## Imágenes de resultados públicos

Para el campeón usa `publicPortal.getCover(ref, { includeGraphics: true })`. Si la portada
devuelve `championGraphic`, usa
`publicPortal.getChampionGraphic(ref, championGraphic.ref, { format: "story", locale: "es", v: championGraphic.version }, { signal })`.
Comparte el archivo por acción expresa del usuario con `championGraphic.url`. Descarta la
imagen ante un 404 y vuelve a leer la portada. El nombre de la cabecera por sí solo no
habilita la descarga.

Para tablas usa `publicPortal.getStandings(ref, { includeGraphics: true })`. El campo `tableRef` permite
enlazar a la tabla aunque no se ofrezca una imagen. Añade `includeCrests: true` a la
consulta de gráficos para obtener `graphic.crestUrls` en orden de fila al preparar la imagen
completa. Cada tabla apta devuelve `graphic`. Sus `versions` corresponden en orden a páginas de hasta
`STANDINGS_GRAPHIC_PAGE_SIZE` filas. Usa
`publicPortal.getStandingsGraphic(ref, graphic.ref, { format: "feed", locale: "es", v }, { signal })`
con la versión de la página elegida. El enlace `graphic.url` apunta a la tabla completa.
Ante un 404 descarta la imagen y vuelve a consultar la tabla antes de ofrecer otra descarga.

Para ofrecer imágenes en el calendario usa `publicPortal.getCalendar(ref, { includeGraphics: true })`.
Agrupa por `roundRef` y muestra la fase (`stageKind`) junto al número de jornada.
Una competición no listada sigue siendo accesible por enlace. Solo se incluye `resultRef` en
resultados aptos cuando la API tiene activadas las imágenes. Si también solicitas
`includeShare`, prevalece su requisito de listado y la respuesta solo acredita el enlace.

Para revalidar un ZIP de jornada, pasa `{ includeGraphics: true, includeFixtures: true, roundRef }`
a `getCalendar`. La respuesta limita el calendario a esa jornada y añade `graphicVersions`,
un mapa de versiones por `resultRef` o `fixtureRef`. Comprueba tanto los encuentros en orden
como sus versiones. Descarta el ZIP si falta una versión, cambia cualquier dato o se retira
el acceso. Esta consulta requiere una competición listada y gráficos activos.

Para partidos programados agrega `includeFixtures: true`. En una competición listada en juego
con imágenes activas, `fixtureRef` identifica un cruce futuro de dos equipos sin historial de
resultado. `publicPortal.getFixture(ref, fixtureRef, { signal })` devuelve `fixture`, con la
fecha, la zona horaria y la URL del calendario. Usa `publicPortal.getFixtureGraphic` con el
mismo formato e idioma del ejemplo y `v: fixture.version`. Vuelve a leer después de una
reprogramación. Una vez iniciado el partido o aprobado su resultado la imagen deja de estar
disponible.

Solicita `publicPortal.getCalendar(ref, { includeShare: true })` para obtener un
`resultRef` cuando la competición esté listada y el resultado sea oficial. El calendario
ordinario conserva su contrato. La lectura binaria valida el tipo, el tamaño máximo de
4 MiB y las dimensiones del PNG. Los errores HTTP siguen usando `FutrobApiError`.

```ts
const { result } = await client.publicPortal.getResult(ref, resultRef, { signal });
const png = await client.publicPortal.getResultGraphic(
  ref,
  result.ref,
  { format: "story", locale: "es", v: result.version },
  { signal },
);
```

El resultado es un `Uint8Array`. Un 404 obliga a descartar la imagen anterior. Si el
resultado sigue disponible, vuelve a leerlo para obtener su versión vigente.

Para la tarjeta de enlace, solicita `publicPortal.getResult(ref, resultRef, { includeSocial: true })`.
Si la respuesta incluye `socialPreview: true`, usa `format: "social"` con el idioma y la versión
actual en `getResultGraphic`. El SDK comprueba que el PNG mida 1200 × 630. Los demás recursos
admiten solo `feed` y `story`. Sin la señal, conserva la imagen general del sitio.

## Namespaces anidados en `teams`

La superficie plana histórica (`client.teams.addToRoster(...)`, etc.) sigue funcionando.
Los mismos endpoints viven también agrupados:

- `client.teams.players` — `/players/me/*`
- `client.teams.rosters` — roster por equipo/competición
- `client.teams.rosterInvitations` — crear/aceptar invitaciones de roster
- `client.teams.externalClubs` — vínculo EA del equipo

## Selección oficial y disputas

`client.results` permite leer la selección por organización, Encounter y `actingTeamId`,
proponer, confirmar, rechazar, contraproponer y abrir una disputa. Web y Expo llaman
al BFF con su sesión; el BFF deriva el actor y la API verifica la representación del Team.

```ts
const view = await futrob.results.getTeamOfficialSelection(organizationId, encounterId, {
  actingTeamId,
});
const selection = view.selection;
const proposalId = selection?.currentProposalId;
if (selection && proposalId && view.allowedActions.includes("confirm")) {
  await futrob.results.confirmOfficialSelection(organizationId, encounterId, proposalId, {
    actingTeamId,
    expectedVersion: selection.version,
    commandKey: pendingCommandKey,
  });
}
```

La aplicación conserva la clave y el contenido del comando para reconciliar una respuesta
perdida. Un replay devuelve el resultado original con `replayed: true`; 401 y conflictos
siguen siendo errores. El cliente no cambia la clave ni recupera sesión automáticamente.
El deadline viene del servidor; el SDK no recalcula plazos ni concede permisos.

El operador usa `getOperatorOfficialSelection`, `reviewMatchDispute` y
`resolveMatchDispute`. La resolución exige motivo y conserva la decisión publicada:
aprobar una `proposalId` concreta con reconocimiento explícito de flags cuando proceda,
o `return_to_selection`. El BFF deriva el actor de la sesión y la API exige la capacidad
de aprobar resultados; enviar un rol no concede autoridad.

## Auditoría de organización

`client.audit.list(organizationId, filters)` consulta el historial unificado con
`organizations.audit.read`. Acepta competición, actor, acción y rango de fechas antes
de paginar. Para continuar, conserva los filtros y envía `nextCursor` como `cursor`;
para cambiar filtros, omite el cursor. El recurso solo ofrece lectura.

```ts
const page = await futrob.audit.list(organizationId, { competitionId, limit: 25 });
if (page.nextCursor) {
  await futrob.audit.list(organizationId, { competitionId, limit: 25, cursor: page.nextCursor });
}
```

## Testing

Utilidades para tests disponibles como subpath público:

```ts
import { mockFetch, requestUrl, parseMockJsonBody } from "@futrob/sdk/testing";
```

Guía general: [`/packages/README.md`](/packages/README.md).
