# `apps/mobile`

Cliente móvil nativo Must del MVP de Futrob (React Native + Expo SDK 57, Expo Router). Sale junto a web, API y auth.

## Alcance MVP

- Auth y onboarding con los mismos destinos y consecuencias que web.
- Espacio personal: cuentas de juego, clubes EA, equipos/contexto activo, invitaciones, partidos y estadísticas.
- Player Plus (solo con acceso vigente; móvil no lo vende ni lo menciona sin él): forma, informe,
  compañeros, rachas y tarjeta. La tarjeta se comparte como PNG; si Android no
  permite compartir archivos, se guarda en una carpeta elegida.
- Operación por permiso: organizaciones, competiciones, participantes, equipos/plantillas, fixtures, Match Center, reprogramaciones, resultados oficiales, tabla y rankings.
- Landing y portal público permanecen web responsive y se abren mediante deep links.
- Push nativo no es requisito del MVP; las notificaciones Must siguen siendo in-app/web y correo.

La implementación actual incluye auth, gate de `actor_onboarding`, los tres caminos de onboarding por SDK, borrador reanudable en este dispositivo y destinos nativos mínimos. El resto de la operación por rol y el wizard completo de configuración de competición siguen siendo trabajo del MVP.

## Match Center en Expo

Con `encounters.read` en la competición, Calendario muestra el fixture completo y Más ofrece
el cuadro. Con solo `competitions.read`, Calendario muestra Mis enfrentamientos mediante
`encounters.listByCompetition`. La API decide qué cruces puede ver la persona. En Actividad
personal y de organización, una fila con referencia completa a un enfrentamiento abre su
Match Center. Volver recupera la lista de origen.

Desde el próximo enfrentamiento del jugador, Actividad, el calendario, el cuadro o la cola de disputas,
el foco o inicio del toque anticipa la lectura de un solo enfrentamiento. La caché distingue
sesión, organización, competición y enfrentamiento. La pantalla puede reutilizar esa lectura
durante cinco segundos en la primera apertura. Antes de mostrar el detalle, comprueba
`encounters.read` para ese enfrentamiento después de recibir los datos. Mientras espera,
solo puede mostrar los nombres de los equipos de la fila. Al volver a primer plano o
recuperar el foco, oculta el expediente y los diálogos hasta renovar el acceso. Si se pierde
el permiso para responder, descarta el borrador del equipo. Volver conserva la pantalla de origen. Sin historial, un enlace de
sanción vuelve a Sanciones. Para los demás enlaces directos, Volver lleva al calendario solo
si se confirmó `encounters.read` para toda la competición. Si solo hay acceso al encuentro
o no se pudo comprobar el permiso, lleva a Mis competiciones.

El borrador permite cambiar partidos antes de enviar. La revisión identifica cada partido EA
por hora y referencia. Responder al rival requiere el permiso de resolución para ese equipo.
La tabla y las estadísticas cuentan únicamente el resultado aprobado vigente. Actualizar
candidatos vuelve a consultar el estado y los datos disponibles sin iniciar trabajos de EA.

**Sincronizar con EA** usa el cupo de la organización. Aparece si el expediente permite
sincronizar, ambos clubes están conectados y el resultado aún no está aprobado.
Mientras la pantalla está activa, consulta el estado cada tres segundos durante el trabajo.
Al terminar, vuelve a leer el expediente y conserva los candidatos guardados si falla EA.
La API marca cuándo se puede volver a sincronizar. Si no se conoce el estado, usa
**Actualizar candidatos** antes de reintentar. Si se agota el cupo, incluso tras un inicio
parcial, **Ver plan y uso** abre la web de la organización en el navegador usando
`EXPO_PUBLIC_FUTROB_WEB_BASE_URL` (o el origen de `EXPO_PUBLIC_FUTROB_API_BASE_URL` cuando apunta al proxy web).

En una competición con resultados manuales
([ADR-0035](/docs/adr/0035-competition-result-sources-beyond-ea.md)) no aparecen los partidos
EA ni la sincronización. **Cargar marcador** pide los goles de cada partido oficial y, si la
competición registra estadísticas de jugadores, quién jugó, sus goles, asistencias y tarjetas.
El formulario se habilita cuando todos los partidos han comenzado. Cargar un marcador solo crea
un candidato: el capitán lo propone y el rival lo confirma, lo disputa o carga otro. Repetir el
mismo marcador usa el candidato existente. La organización puede cargarlo y oficializarlo
como resultado administrativo. Los marcadores se leen junto con el expediente, así que también
se renuevan al volver a la pantalla.

En **Revisión de la organización**, quien tenga permiso puede anular el resultado vigente
con un motivo. Para corregirlo, espera a que el expediente muestre la anulación y usa
**Registrar resultado administrativo**. Elige resultado manual, victoria por incomparecencia
o derrota administrativa. Revisa los marcadores y las referencias EA antes de confirmar.
Los marcadores administrativos cuentan para la tabla y el cuadro, sin sumar estadísticas
de jugadores ni de equipo. El historial conserva las decisiones y respeta las restricciones
de acceso del servidor.

Si una reprogramación se resolvió con intención de walkover, abre **Ver historial de
propuestas y decisiones**. Quien pueda registrar resultados administrativos verá
**Oficializar walkover**. La resolución fija el ganador y el formulario propone un 3–0
por partido a su favor. Revisa los marcadores, escribe el motivo del resultado y confirma.
La intención por sí sola no suma puntos. Tras la aprobación, el historial indica que el
walkover ya cuenta para la clasificación.

En **Más → Sanciones**, quienes tengan `competitions.sanctions.read` pueden consultar
las sanciones de la competición. Para una derrota administrativa activa vinculada a un
encuentro, **Oficializar derrota** requiere además `encounters.results.approve`.
El centro de partido comprueba la sanción y el expediente, fija como ganador al rival
del equipo sancionado y propone un 3–0 por partido. Revisa el marcador, escribe un
motivo y confirma. Cancelar y volver conserva la sanción sin registrar el resultado.
Solo el resultado aprobado cuenta en la tabla. Revocar la sanción no anula el resultado.
La imposición y la revocación siguen disponibles en la web.

## Arquitectura

- **Lógica de negocio:** ninguna local. Toda la lógica vive en
  `packages/<bc>/`; el estado de servidor se consume vía `@futrob/sdk`
  (HTTP a `/api/v1`).
- **Auth:** Better Auth servido por el worker `apps/auth` (`EXPO_PUBLIC_FUTROB_AUTH_BASE_URL`,
  opcional; si falta, usa el origen de web, que proxea `/api/auth`). Sesión en SecureStore
  (`src/modules/identity/`), leída una vez por proceso y servida después desde memoria. `/api/v1` acepta Bearer: el cliente tipado vive en
  `src/modules/api/futrob-client.ts` (`getFutrobClient()`), que adjunta el token.
- **UI:** primitivas RN propias en `src/ui/` que respetan
  [`design.md`](/design.md);
  colores/tipo/geometría provienen de `@futrob/ui-tokens`: `Text`, `Button`, `Input`, `Card`,
  `List`/`ListItem`/`ListSection`, `Dialog`, `Tabs` (`line` | `pills`), `Skeleton`, `Icon` y
  los estados `LoadingState`, `ErrorState` y `EmptyState` (cargando, error y vacío son
  distintos). Targets de al menos 44 dp; el estado activo no depende solo del color.
- **Rutas:** Expo Router (`app/`): gate de sesión y onboarding en `app/index.tsx`,
  login/signup en `(auth)`, pasos en `(onboarding)`, destinos personales en `player` y
  organización/competición en `orgs`. Las rutas protegidas revalidan el onboarding.
- **Navegación:** cada contexto (espacio personal, organización, competición) es un grupo
  `(tabs)` con su `_layout.tsx`, que monta `ContextTabsLayout`
  (`src/modules/navigation/`): header con el selector de contexto único, la pestaña activa y la
  barra inferior (headless tabs de `expo-router/ui`, 56 dp). Las pestañas de cada contexto
  viven en `nav-registry.ts`, con el mismo permiso `EffectiveAccess` que web; **Más** combina
  destinos secundarios de cada contexto (`MORE_DESTINATIONS`, también con permiso) y destinos autorizados del contexto (`contextLinks`),
  cuenta, idioma y cierre de sesión. El detalle y las operaciones son rutas fuera de `(tabs)`
  que se apilan encima (`StackFrame`: atrás, título y contenido). El modelo del selector (opciones, rutas, club por defecto) vive en
  `@futrob/sdk` (`buildWorkspaceOptions`, `workspaceContextPath`…).
- **Onboarding:** `src/modules/identity/onboarding-flow.ts` orquesta el SDK. La API mantiene
  el paso y las consecuencias de negocio; SecureStore conserva el formulario local por usuario.
  Los enlaces `futrob://invitations/accept/<token>` guardan el token hasta completar auth.

## Cuenta

`/account` está disponible desde el espacio personal y los contextos de organización
y competición. Reutiliza los flujos de AUTH-03 para preferencias ES/EN, correo,
contraseña, sesiones y eliminación de cuenta con cancelación durante el plazo de gracia.
Abrir Cuenta sin historial permite volver al destino autenticado resuelto por la API.
Una sesión revocada vuelve al login; una respuesta de una sesión anterior no cierra
la cuenta que haya iniciado sesión después. Al cancelar la eliminación, el estado
local se actualiza con la respuesta de la API antes de regresar a la app.

Los tests de pantallas usan React Native Web con auth y API simulados. No sustituyen
la verificación nativa de iOS y Android exigida por `AC-MOB-*`.

## Desarrollo

```bash
npm run start -w @futrob/mobile        # Metro (Expo Go / simulador)
npm run ios -w @futrob/mobile
npm run android -w @futrob/mobile
npm run generate:assets -w @futrob/mobile   # regenera iconos/splash desde packages/ui
```

Variables (`.env` local o shell):

```sh
EXPO_PUBLIC_FUTROB_API_BASE_URL=http://localhost:3000
EXPO_PUBLIC_FUTROB_WEB_BASE_URL=http://localhost:3000
EXPO_PUBLIC_FUTROB_AUTH_BASE_URL=http://localhost:8788
# Leave blank locally. Expo Go never sends Sentry events.
EXPO_PUBLIC_SENTRY_DSN=
```

Sentry en nativo usa `@sentry/react-native` y el plugin de Expo. El único dato de
usuario es el `actorId`. Para source maps en EAS, configura `SENTRY_AUTH_TOKEN`,
`SENTRY_ORG` y `SENTRY_PROJECT` como secretos de EAS; no los commits.

En dispositivo físico usa la IP LAN de tu máquina, no `localhost`.

## Estructura

```text
apps/mobile/
├── app/                       # rutas Expo Router
│   ├── _layout.tsx            # Stack + fuentes Satoshi + splash
│   ├── index.tsx              # gate de sesión, onboarding y destino
│   ├── (auth)/               # login/signup → gate u onboarding
│   ├── (onboarding)/         # intención, formularios y revisión
│   ├── player/(tabs)/        # espacio personal: Inicio, Partidos, Estadísticas, Competiciones, Más
│   ├── player/…              # detalle de partido, Clubes EA, Cuentas de juego, Explorar
│   ├── orgs/                 # selector; orgs/[orgId]/(tabs) y …/competitions/[id]/(tabs)
│   │                         # competición: Calendario y Clasificación en (tabs); bracket,
│   │                         # rankings, equipos y reglamento apilados desde Más
│   └── invitations/accept/   # enlace de invitación
├── assets/                    # generados por scripts/generate-assets.mjs
└── src/
    ├── config/env.ts          # EXPO_PUBLIC_FUTROB_API_BASE_URL
    ├── theme/theme.ts         # ui-tokens → dp, hex, roles typo
    ├── ui/                    # primitivas móviles (Button, List, Dialog, Tabs…)
    └── modules/
        ├── identity/          # auth-api, session-store, validación (+tests)
        ├── competition/       # lecturas de competición (modelos puros en @futrob/sdk)
        ├── navigation/        # shell por contexto, selector, pestañas y Más
        ├── player-space/      # espacio del jugador (MOB-02); modelos puros en @futrob/sdk
        ├── player-insights/   # Player Plus en Mis estadísticas (#473); sin CTA de compra
        └── team-organization/ # mis equipos, plantilla, miembros, ajustes y actividad (MOB-06)
```

## Publicación

[Preparar la publicación](release/README.md) documenta los perfiles EAS Build y Submit,
los enlaces universales de invitación, los iconos y las fichas ES/EN de ambas tiendas.
La configuración queda en el repositorio; los identificadores de firma, la asociación
del dominio, las builds, la verificación nativa y la publicación requieren pasos del dueño.
