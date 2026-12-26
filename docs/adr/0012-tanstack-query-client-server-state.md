# ADR-0012: TanStack Query para server state de UI sobre `/api/v1`

- Estado: Aceptada
- Fecha: 2026-08-03
- Actualizada: 2026-12-15 (persistencia selectiva, #411)
- Relacionado: [ADR-0001](/docs/adr/0001-monorepo-and-tanstack-start-deployable.md) · [ADR-0005](/docs/adr/0005-typed-private-api.md) · [ADR-0011](/docs/adr/0011-tagged-errors.md)
- Verificación: [persistencia por allowlist](/apps/web/src/shared/presentation/query/persistence/query-persistence.test.ts)

## Contexto

La UI autenticada de `apps/web` consume `/api/v1` vía `*BrowserClient` same-origin (cookies) y, en algunos casos, loaders / `createServerFn` de TanStack Start. Sin una capa de server state, cada pantalla repetía `useEffect` + loading/error local, sin cache compartida ni invalidación tras mutaciones.

## Decisión

1. **TanStack Query** es la capa de server state en **presentation** para llamadas cliente a endpoints `/api/v1` (listas, detalle, búsquedas disparadas, mutaciones + invalidación).
2. Los `queryFn` / `mutationFn` delegan en `*BrowserClient` (o helpers equivalentes). No llaman use cases, bases de datos ni adapters de proveedor.
3. Las **query keys** viven en `apps/web/src/shared/presentation/query/query-keys.ts` y espejan recursos del contrato (`players`, `organizations`, `competitions`, `game-data`, …).
4. El **`QueryClientProvider`** monta en el root de la app (`AppProviders`). No entra en `di/`, bootstrap server ni `packages/<bc>`.
5. **Loaders / server functions de Start** siguen siendo el camino preferido para el primer paint autorizado, redirects y datos SSR (p. ej. onboarding). Query no los sustituye.
6. Fallos esperados del cliente HTTP de presentation usan **`TaggedError`** cuando aportan discriminación; el transport puede devolver `Result` (better-result) y unwrapping hacia throw en el borde de Query (Query modela errores como excepciones).
7. Session de Better Auth no pasa por Query (`authClient.useSession` u equivalente). Estado de UI (wizard step, form dirty, tabs locales) tampoco.

## Consecuencias

- Pantallas que leen o mutan `/api/v1` desde el browser usan `useQuery` / `useMutation` (o hooks de módulo que los envuelven), no `useEffect` + fetch ad-hoc.
- Tras mutaciones, `invalidateQueries` sobre las keys afectadas mantiene cache coherente entre rutas hermanas.
- Domain/application permanecen agnósticos de React Query.

## Ejemplos

### Query keys

Factory en [`/apps/web/src/shared/presentation/query/query-keys.ts`](/apps/web/src/shared/presentation/query/query-keys.ts):

```ts
export const queryKeys = {
  players: {
    all: ["players"] as const,
    me: () => [...queryKeys.players.all, "me"] as const,
    meTeams: () => [...queryKeys.players.all, "me", "teams"] as const,
  },
  organizations: {
    all: ["organizations"] as const,
    mine: () => [...queryKeys.organizations.all, "mine"] as const,
  },
  // …
} as const;
```

### Query + mutation con invalidación

Hooks de módulo (`/apps/web/src/modules/teams/presentation/player-queries.ts`):

```ts
export function useMyPlayerProfileQuery() {
  return useQuery({
    queryKey: queryKeys.players.me(),
    queryFn: () => teamsBrowserClient.getMyProfile(),
  });
}

export function useAddMyGameAccountMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) => teamsBrowserClient.addMyGameAccount(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.players.me() });
    },
  });
}
```

`/player` y `/player/game-accounts` comparten `queryKeys.players.me()`; al añadir una cuenta, Inicio se actualiza sin refetch manual.

### `Result` + `TaggedError` en el browser client, unwrap en Query

Transport ([`game-data-browser-client.ts`](/apps/web/src/modules/game-data/presentation/game-data-browser-client.ts)) devuelve `Result`; la mutation lanza el error tipado porque Query modela fallos como excepciones:

```ts
// browser client
async searchClubs(input): Promise<Result<SearchClubsResponse, GameDataClientError>> {
  if (!response.ok) {
    return err(new GameDataClientError({ code, message: code, status: response.status }));
  }
  return ok(body.data);
}

// presentation hook
mutationFn: async (input) => {
  const result = await gameDataBrowserClient.searchClubs(input);
  if (!result.isOk()) throw result.error;
  return result.value;
};
```

En UI: `GameDataClientError.is(cause)` para mapear a copy segura.

### Qué no va por Query

| Caso                                                             | Camino                                |
| ---------------------------------------------------------------- | ------------------------------------- |
| Bootstrap / redirect de onboarding                               | Route `loader` + `createServerFn`     |
| Session                                                          | Better Auth (`authClient.useSession`) |
| Paso actual del wizard / form dirty                              | Estado local o URL                    |
| Nuevo `GET/POST /api/v1/…` desde una pantalla montada en cliente | `useQuery` / `useMutation` (este ADR) |

### Anti-ejemplo

```ts
// Incorrecto: fetch ad-hoc en presentation
useEffect(() => {
  void fetch("/api/v1/organizations/mine", { credentials: "include" }).then(/* setState */);
}, []);
```

Usar `useMyMembershipsQuery()` (o equivalente) sobre `organizationsBrowserClient.listMine()`.

## Alternativas rechazadas

- Solo loaders de Start para todo el server state interactivo (no cubre cache/share/invalidación entre pantallas montadas en cliente).
- Meter QueryClient en composition server / ports de dominio.
- Devolver `Result` como valor de éxito de `useQuery` (rompe el modelo `isError` / `isPending` de Query).

## Persistencia selectiva en IndexedDB (piloto #411)

El caché de Query vive en memoria. Un piloto persiste en IndexedDB algunas respuestas para
pintarlas al volver a abrir la app, sin convertir IndexedDB en fuente de verdad:

1. **Allowlist explícita de consultas y campos**
   ([`persisted-query-policies.ts`](/apps/web/src/shared/presentation/query/persistence/persisted-query-policies.ts)).
   Hoy: catálogo público de planes (versionado) y resumen de estadísticas oficiales del
   jugador. Los boxscores oficiales esperan a una pantalla web que los lea. Cada política proyecta solo los campos que lista
   y un campo nuevo obligatorio del contrato rompe el build hasta decidir si se guarda. Nunca se
   persisten permisos, disputas, propuestas, auditoría, sesiones ni credenciales: una key con
   alguno de esos segmentos se rechaza antes de evaluar políticas. Torneos cerrados y metadatos
   del shell quedan fuera hasta validar su alcance (organización, competición, revocación).
2. **Caducidad finita y revalidación.** Cada política tiene una edad máxima (tope 24 h, nunca
   `Infinity`). Lo restaurado entra como dato viejo e invalidado: se pinta y se vuelve a pedir al
   servidor en cuanto una pantalla lo monta. Un resultado oficial anulado o corregido llega así
   en la revalidación. Las respuestas optimistas (`setQueryData`) no se guardan.
3. **Hidratación tras confirmar sesión y `actorId`.** `PersistedQueries` vive dentro de
   `PrivateContentGate`: restaura solo con la puerta abierta y deja de escribir cuando se
   cierra. Cada registro guarda `actorId` y la época de identidad
   ([`identity-change.ts`](/apps/web/src/shared/presentation/query/identity-change.ts)); un
   registro de otro actor, de otra época o de otro formato se descarta y se borra.
4. **Purga entre pestañas.** `purgeCachedIdentity` (logout, cambio A→B, revalidación del gate)
   purga IndexedDB antes que la memoria. Toda escritura comprueba, en la misma tarea en que
   abre la transacción, que su sesión sigue vigente y que la época compartida no cambió ni hay
   un cambio pendiente: una respuesta tardía no se escribe. Un `401` en cualquier consulta
   vacía IndexedDB, reinicia en memoria las consultas persistibles y avisa al resto de pestañas
   por `BroadcastChannel` con la época de su sesión; una pestaña lo ignora si la época compartida
   ya cambió (el cambio de identidad ya purgó esa sesión). Incluye los `401` que `readKeepingRefusal` guarda como dato (la
   caché los ve como éxito), que avisan por `onUnauthorizedRead` con la época en que empezó la
   lectura: un `401` de una sesión anterior no purga la vigente, ni en esta pestaña ni en otra
   que aún no recibió el aviso de cambio de identidad (la época compartida debe seguir siendo la
   de su sesión). Un `403`/`404` borra todas las
   variantes guardadas de esa consulta, igual que los hooks las quitan de memoria, y una
   restauración en curso ya no las repone.
5. **Medición.** Cada restauración deja `performance.measure`:
   `futrob:persisted-queries:restore` (desde la sesión confirmada; objetivo < 50 ms) y
   `futrob:persisted-queries:restore-since-navigation` (arranque completo), por separado.

Sin IndexedDB o `BroadcastChannel` (ventanas privadas, almacenamiento bloqueado) la app se
comporta como antes: la persistencia solo ahorra una ida y vuelta.

## Alcance y evidencia vigente

Esta decisión rige el server state interactivo de web; no obliga a copiar sus providers
React en Expo. El BFF llega a producto por SDK/API según
[ADR-0005](/docs/adr/0005-typed-private-api.md), sin componer adapters de producto.

[Inicio](/apps/web/src/modules/player-home/presentation/use-player-home.ts) ejemplifica
consultas independientes, carga parcial y refresh con datos existentes. Los filtros
que cambian el recurso forman parte de la query key; la UI distingue primer loading,
refresh, error con caché y ausencia real según el contrato. Las estrategias SSR y el
ciclo de sesión se validan por flujo, no por la presencia de QueryClientProvider.
