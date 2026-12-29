# `apps/mobile`

Cliente nativo de Futrob para jugadores (React Native + Expo SDK 57, Expo Router).

## Alcance MVP

- Inicio centrado en el jugador. Después del acceso y del registro se abre el espacio personal. El ID de EA y el club son opcionales. Las invitaciones pendientes se retoman al completar el registro.
- Espacio personal: cuentas de juego, clubes EA, equipos/contexto activo, invitaciones, partidos y estadísticas.
- En Free, Estadísticas y Perfil ofrecen una demostración local de química marcada como ejemplo. Con [RevenueCat configurado](release/revenuecat.md) el jugador puede comprar o restaurar la suscripción personal. Con Player Plus vigente se ofrecen forma, informe,
  compañeros, rachas y tarjeta. La tarjeta se comparte como PNG; si Android no
  permite compartir archivos, se guarda en una carpeta elegida.
- Landing y portal público permanecen web responsive y se abren mediante deep links.
- Push nativo no es requisito del MVP; las notificaciones Must siguen siendo in-app/web y correo.

La barra personal agrupa Inicio, Partidos, Estadísticas, Torneos y Perfil. El selector personal cambia de club. Perfil reúne Datos de juego (ID y clubes) e Invitaciones (`/player/invitations`). Desde Actividad, Torneos e Invitaciones se puede revisar un código o enlace de plantilla antes de aceptarlo. En Perfil → Player Plus (`/player/statistics?plus=1`), la suscripción activa abre el menú de análisis. El servidor determina el acceso. La barra personal sigue disponible al consultar el torneo. El registro conserva el borrador en el dispositivo y sincroniza el paso confirmado con el SDK.

Si la API rechaza la asociación del club seleccionado, Estadísticas oculta sus datos y el selector de periodo. «Elegir otro club» actualiza las asociaciones en Datos de juego y vuelve a Estadísticas al elegir una. Cuando EA indica `missing_lineup`, el jugador conserva el resumen de las actuaciones disponibles y puede reintentar la consulta.

## Torneos y enlaces

El jugador consulta calendario, tabla, resultados, plantillas y detalles desde Torneos. `playerRoute` transforma enlaces entrantes y destinos internos. Los enlaces de organización vuelven a Inicio. Los de administración o secciones desconocidas de un torneo vuelven a Torneos. Las vistas de plantilla propia, sanciones y encuentros usan el modo de consulta. La API continúa validando cada permiso.

La gestión de plantillas, sincronización de candidatos, programación y oficialización de resultados corresponde a web. Los componentes internos anteriores siguen en el repositorio y no forman parte del recorrido de lanzamiento del jugador. Véanse los [criterios de aceptación](../../product/acceptance-criteria.md#ac-mob-002--espacio-personal-de-jugador).

## Arquitectura

- **Lógica de negocio:** ninguna local. Toda la lógica vive en
  `packages/<bc>/`; el estado de servidor se consume vía `@futrob/sdk`
  (HTTP a `/api/v1`).
- **Auth:** Better Auth servido por el servicio Node `apps/auth` (`EXPO_PUBLIC_FUTROB_AUTH_BASE_URL`,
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
  barra inferior (headless tabs de `expo-router/ui`, con área segura inferior). Las pestañas de cada contexto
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

El comando `ios` usa la interfaz local IPv4 para que Metro escuche en la misma dirección que Expo Go recibe en el simulador. Si el puerto está ocupado, usa `npm run ios -w @futrob/mobile -- --port 8187`. Para un teléfono físico usa `npm run start -w @futrob/mobile` y la dirección LAN.

Variables (`.env` local o shell):

```sh
EXPO_PUBLIC_FUTROB_API_BASE_URL=http://localhost:3000
EXPO_PUBLIC_FUTROB_WEB_BASE_URL=http://localhost:3000
EXPO_PUBLIC_FUTROB_AUTH_BASE_URL=http://localhost:8788
# Leave blank locally. Expo Go never sends Sentry events.
EXPO_PUBLIC_SENTRY_DSN=
```

Sentry en nativo usa `@sentry/react-native` y el plugin de Expo. La política compartida descarta los campos personales del usuario salvo su identificador, cuando está disponible. Para source maps en EAS, configura `SENTRY_AUTH_TOKEN`,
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
        ├── player-insights/   # Player Plus en Mis estadísticas y Perfil, incluida la tienda
        └── team-organization/ # mis equipos, plantilla, miembros, ajustes y actividad (MOB-06)
```

## Publicación

[Preparar la publicación](release/README.md) documenta los perfiles EAS Build y Submit,
los enlaces universales de invitación, los iconos y las fichas ES/EN de ambas tiendas.
La configuración queda en el repositorio; los identificadores de firma, la asociación
del dominio, las builds, la verificación nativa y la publicación requieren pasos del dueño.
