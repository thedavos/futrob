# ADR-0017: Autorización contextual por capacidades

- Estado: Aceptada
- Fecha: 2026-09-22
- Actualizada: 2026-12-09
- Relacionado: [ADR-0004](/docs/adr/0004-multi-tenant-d1-scoping.md) · [ADR-0015](/docs/adr/0015-auth-extraction.md)
- Índice: [Registro de decisiones](/docs/adr/README.md)
- Verificación: [resolución contextual](/apps/api/src/adapters/authorization/contextual-authorization.adapter.test.ts) ·
  [matriz](/apps/api/src/adapters/authorization/rbac-matrix.test.ts)

## Contexto

Un actor puede operar con permisos distintos en organizaciones, competiciones y
plantillas. Ser miembro de una competición no equivale a estar inscrito como equipo
ni a ser capitán de una plantilla. Roles globales o comparaciones de strings en UI
no representan ese modelo. Este ADR formaliza el resolver existente.

## Decisión

Los casos de uso protegidos consultan `AuthorizationPort` con actor de confianza,
capacidad y scope. Cada BC publica sus permisos/bundles; la API compone las lecturas
de organizaciones, competiciones, equipos, rosters, grants y roles de plataforma.

El resolver valida existencia y pertenencia de los recursos. Una competición exige
organización; un Encounter exige organización y competición; un equipo y un Encounter
combinados deben corresponder a uno de sus participantes. Una relación inválida deniega
el acceso, aunque el actor tenga permisos en otro recurso.

Un listado que decide la misma capacidad sobre muchos scopes hermanos usa
`AuthorizationBatchPort.decideEach`. Cada scope recibe la misma decisión que con `decide`,
incluidos sus grants específicos, pero las lecturas compartidas (rol de plataforma,
organización, competición, perfil, rosters, inscripciones, snapshots de Encounter y grants)
se cargan una vez por petición. Un listado no sustituye la decisión de cada Encounter por
la de su competición. Un listado paginado filtra por acceso antes de aplicar el cursor, así
que las páginas y los cursores solo recorren scopes legibles, y carga detalles solo para la
página resultante.

Las lecturas de un scope que dependen solo del scope (rol de plataforma, organización,
membresías, competición, equipo, inscripción, Encounter y perfil) se inician juntas; solo las
lecturas de roster esperan al perfil y la inscripción del roster espera al roster. Dentro de
una transacción las lecturas siguen una tras otra, porque comparten su única conexión. La
precedencia y los motivos de denegación no cambian: se evalúan en el mismo orden.

Dentro de una petición HTTP `GET`/`HEAD`, la autoridad resuelta para cada `(actor, scope)`
(capas y grants) se memoriza para el resto de esa petición, así que varias decisiones o
`EffectiveAccess` sobre el mismo scope leen Postgres una vez. Las peticiones que escriben y
las decisiones dentro de una transacción (incluidas las de snapshot de lectura) no usan la
memoria: una mutación de acceso en la misma petición nunca se decide con autoridad anterior.
Una resolución fallida no queda memorizada y la memoria no cruza peticiones ni actores.

### Precedencia

Las capas aplicables se recorren de general a específica:
`platform → organization → competition → team → encounter`.
No todos los requests necesitan todas las capas.

Para cada capacidad:

1. Se parte de denegado, sin asignación.
2. En una misma capa, un grant `deny` prevalece sobre grants `allow` y el bundle del rol.
3. Sin deny, un grant allow permite; sin grants decisivos, un permiso del bundle permite.
4. Una decisión en una capa posterior prevalece sobre la heredada, incluso si es un
   permiso de su bundle. Una capa sin decisión conserva el resultado anterior.

Por tanto, `deny` no es una prohibición global absoluta: un allow más específico puede
superarlo. Esta semántica debe conservarse en UI, auditoría y cambios del resolver.

| Caso                                             | Resultado                         |
| ------------------------------------------------ | --------------------------------- |
| Allow y deny en la misma capa                    | Denegado                          |
| Deny de organización y allow aplicable de equipo | Permitido en ese equipo           |
| Allow de organización y deny de competición      | Denegado en esa competición       |
| Scope inexistente o inconsistente                | Denegado antes de resolver grants |

El bundle de `staff` de competición opera la competición (fixtures, inscripciones,
sanciones, encuentros), pero no incluye `encounters.results.approve`: aprobar resultados
y resolver disputas se delega por competición con un grant (#366), de modo que otorgarlo y
revocarlo cambia lo que puede hacer. El `staff` de organización sí lo conserva en todas
sus competiciones.

Las capacidades de capitán/subcapitán/jugador se derivan del roster contextual, con
las comprobaciones de participación que exige la operación. No se elevan a rol de
organización. Rechazar la inscripción recorta los permisos derivados de la plantilla,
pero no los heredados de organización o competición. Las reglas de estado se aplican
aparte del permiso: con la inscripción `rejected`, ninguna escritura de plantilla
procede, ni siquiera la del staff ([ADR-0019](/docs/adr/0019-competition-registration-and-applications.md)). El acceso personal a estadísticas propias tiene semántica de actor,
no requiere inventar una organización ni autoriza leer el perfil de otro actor.

### Presentación

El servidor devuelve `EffectiveAccess`. Web usa `can`, `useCan` y `useCapabilities` con
las constantes del BC; Expo usa sus helpers nativos. La UI se mantiene cerrada durante
carga/error y evita controles no autorizados. El backend vuelve a autorizar la operación;
el payload de UI o la caché no son credenciales.

## Consecuencias

- El cambio de un bundle o de la precedencia afecta varios flujos y requiere pruebas de matriz.
- Organización, CompetitionEntry, membresía de competición y roster conservan significados distintos.
- Los grants deben auditarse y quedar ligados a actor/scope; no son roles autodeclarados.
- La autenticación de ADR-0015 y el aislamiento de ADR-0004 siguen siendo necesarios.

## Alternativas descartadas

Roles de organización usados para toda operación; roles embebidos en claims cliente
como autoridad; autorización solo visual; deny absoluto global que contradiga la
semántica contextual elegida.

## Estado de implementación y evidencia

El resolver y sus pruebas existen. La cobertura de cada caso de uso se comprueba por
flujo; este ADR no afirma que todo endpoint haya sido auditado.

- [AuthorizationPort y AuthorizationBatchPort](/packages/shared-kernel/src/authorization.port.ts).
- [Resolver y relaciones de scope](/apps/api/src/adapters/authorization/contextual-authorization.adapter.ts)
  y [memoria por petición](/apps/api/src/context/authorization-request-memo.ts).
- [Precedencia](/apps/api/src/adapters/authorization/contextual-resolution.ts).
- [Pruebas de resolución](/apps/api/src/adapters/authorization/contextual-authorization.adapter.test.ts)
  y [matriz](/apps/api/src/adapters/authorization/rbac-matrix.test.ts).
- [Helpers web](/apps/web/src/shared/presentation/permissions/index.ts)
  y [helpers nativos](/apps/mobile/src/modules/authorization/permissions.ts).
