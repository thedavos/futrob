# ADR-0035: Competiciones de fútbol con fuentes de resultados más allá de EA

- Estado: Aceptada
- Fecha: 2026-11-24
- Relacionado: [ADR-0006](/docs/adr/0006-game-data-provider-port.md) ·
  [ADR-0007](/docs/adr/0007-immutable-provider-observations.md) ·
  [ADR-0013](/docs/adr/0013-ea-egress-api-only.md) ·
  [ADR-0016](/docs/adr/0016-official-results-transactional-projection.md)
- Índice: [Registro de decisiones](/docs/adr/README.md)
- Verificación: [flujo manual API/Postgres](/apps/api/src/di/manual-results.composition.test.ts) ·
  [proxy BFF](/apps/web/src/modules/results/server/manual-candidates.test.ts)

## Contexto

El [PRD](/product/prd.md) definía Futrob como una plataforma especializada en EA SPORTS FC.
La visión de producto se amplía: Futrob sirve para crear, operar y seguir ligas, copas y
torneos de fútbol, ya sea en la vida real o en videojuegos de fútbol.

El MVP no cambia. Sigue validando la visión con EA SPORTS FC / FC Clubs, donde la API de EA
permite automatizar candidatos, resultados y estadísticas. La siguiente etapa abrirá la
creación de competiciones al público con resultados cargados manualmente o desde otras
fuentes que dispongan de API.

[ADR-0006](/docs/adr/0006-game-data-provider-port.md) ya dejó el contexto `game-data` neutral
(`ProviderMatch`, `ExternalClub`, `GameDataProviderPort`, registro por `provider_key`) con el
objetivo explícito de añadir fuentes manuales u otros proveedores sin reescribir `results`,
`statistics` ni `scheduling`. Sin embargo, el producto, la edición y modalidad de la competición
([PRD §4](/product/prd.md#4-edición-y-modalidad)) y el flujo de selección oficial asumen hoy
que todo resultado nace de un partido de EA.

## Decisión

Decisión aceptada por instrucción explícita del usuario el 2026-11-24.

1. **Visión:** Futrob es una plataforma de competiciones de fútbol, en la cancha o en
   videojuegos. EA SPORTS FC es la primera fuente, no el límite del producto.
2. **Alcance del MVP intacto:** competiciones FC Clubs con datos de EA y selección y
   confirmación humana ([DEC-001](/product/open-decisions.md)). Nada de esta decisión se
   implementa dentro del MVP ni bloquea sus criterios de aceptación.
3. **Post-MVP:** cada competición declara su **fuente de resultados**. Las fuentes previstas son:
   - **Proveedor con API** (EA hoy; otros después): sigue el camino de ADR-0006. Cada proveedor
     es un adapter registrado en la API de producto, con su propio egress concentrado en
     `apps/api`, igual que [ADR-0013](/docs/adr/0013-ea-egress-api-only.md) hace para EA.
   - **Manual:** las partes cargan el marcador (y, si la competición lo pide, goles, asistencias
     y tarjetas) sin proveedor externo. Es la fuente de las competiciones de fútbol real y el
     respaldo de las de videojuegos cuando no hay API.
4. **Invariante conservada:** ninguna fuente altera por sí sola tabla, bracket, estadísticas,
   rankings ni portal. Un dato cargado o sincronizado es candidato hasta que `results` lo
   oficializa. Las proyecciones solo cambian con las transiciones de `results` que ya las
   actualizan en la misma transacción, la aprobación y la anulación
   ([ADR-0016](/docs/adr/0016-official-results-transactional-projection.md)), cualquiera que
   sea el origen del dato.
5. **Ownership:** la fuente y sus datos crudos pertenecen a `game-data`; la confirmación y la
   oficialización, a `results`. `scheduling ≠ game-data ≠ results ≠ statistics ≠ analytics` se
   mantiene.

## Consecuencias

- PRD y README describen la visión amplia y presentan EA como el foco del MVP. El copy de la
  landing, SEO, precios y términos sigue hablando de EA SPORTS FC Clubs porque describe lo que
  el producto ofrece hoy; se actualiza cuando exista una fuente distinta de EA.
- Mientras dure el MVP no hay cambios de contrato `/api/v1`, esquema ni UI.
- Las competiciones manuales tendrán estadísticas más pobres que las de EA. Las analíticas
  premium deben declarar qué fuentes alimentan cada métrica en lugar de suponer datos de EA.
- Abrir la creación al público cambia supuestos de acceso y abuso: hoy se crean competiciones
  dentro de organizaciones con planes de [ADR-0025](/docs/adr/0025-billing-plans-and-entitlements.md).
- El modelo de edición y modalidad deberá generalizarse (por ejemplo, fútbol 5, 7 u 11) y el
  `ExternalClub` dejará de ser requisito para que un equipo compita.

## Alternativas consideradas

- **Cambiar el alcance del MVP ahora.** Rechazada: retrasa el MVP y diluye su diferenciador
  (automatización con datos de EA) antes de validarlo.
- **Mantener Futrob solo para EA SPORTS FC.** Rechazada por producto: limita el mercado y
  desaprovecha la neutralidad que ADR-0006 ya pagó.
- **Un bounded context nuevo para resultados manuales.** No elegida: duplicaría el ciclo
  candidato → selección → confirmación. La fuente manual se modela como un proveedor más de
  `game-data`, salvo que el diseño detallado demuestre lo contrario.

## Cuestiones pendientes

- Flujo de la fuente manual: si un árbitro carga el marcador y qué evidencia se puede adjuntar. OCR sigue fuera como camino
  feliz ([open-decisions §8](/product/open-decisions.md)).
- Si la fuente es fija por competición o puede combinarse (EA con respaldo manual) y cómo se
  reconcilian dos fuentes para el mismo partido.
- Generalización de edición y modalidad, y reglas propias del fútbol real (sedes, árbitros,
  suspensiones por acumulación de tarjetas, prórroga y penales).
- Si `game-data` conserva su nombre cuando incluya partidos de fútbol real.
- Modelo de acceso y planes para la creación pública de competiciones.
- Qué otros proveedores con API se priorizan.

## Estado de implementación y evidencia

Fuente por competición ([#483](https://github.com/thedavos/futrob/issues/483), primera entrega):

- `competitions` guarda `resultSource` (`ea-clubs` por defecto o `manual`) y
  `manualPlayerStatsEnabled` (captura de goles, asistencias y tarjetas). La captura solo es válida
  con fuente `manual` (`competitions.invalid_manual_player_stats`) y volver a `ea-clubs` la
  desactiva. Ambos campos se fijan al crear y solo se editan en borrador. Migraciones
  `0090_competition_result_source.sql` y `0091_validate_competition_result_source.sql`.
- `/api/v1` y `@futrob/sdk` aceptan ambos campos de forma opcional al crear o editar y siempre los
  devuelven con la competición.
- Una competición `manual` no entra en el feed del Cron de EA y su sincronización por
  enfrentamiento responde `409 game_data.encounter_result_source_manual` antes de reservar cuota.
  Tampoco admite partidos de EA como candidatos: aunque sus dos clubes jueguen también una
  competición `ea-clubs`, no se asocian ni se listan, y proponerlos responde
  `409 results.candidate_not_associated`.
- Pendiente: la UI web y móvil. Edición, plataforma y modalidad siguen siendo obligatorias también con fuente `manual`; su
  generalización sigue en las cuestiones pendientes.

Captura, confirmación y estadísticas manuales
([#483](https://github.com/thedavos/futrob/issues/483), segunda entrega):

- `game-data` guarda cada captura en `manual_match_captures` (`0092`): inmutable, con ámbito de
  organización y Encounter, sin nombres de jugadores. La cargan el capitán o vicecapitán de
  cualquiera de los dos Teams, o quien tenga `encounters.results.approve`. Exige que cada
  slot haya llegado a su inicio programado, un marcador por slot oficial y, si la competición captura estadísticas, admite goles, asistencias y tarjetas de
  jugadores del roster que cuadren con el marcador.
- La captura solo crea candidatos. La propuesta, confirmación, disputa, resolución, resultado
  administrativo, anulación, auditoría y avisos son los comandos existentes de `results`, con
  referencias `providerKey: "manual"`. Un rival que carga el mismo contenido obtiene la misma
  referencia y puede confirmar. Una captura solo puede ocupar el slot para el que se cargó
  (`results.captured_slot_mismatch`).
- `statistics` atribuye cada línea manual al perfil capturado, sin cuenta de juego
  (`player_match_contributions.source`, `0093` y `0094`). Una aparición manual cuenta como partido
  completo para la elegibilidad de DEC-043, porque nadie registra minutos.
- Los goles de un equipo salen del marcador oficial, no de los goleadores registrados: siempre están
  disponibles y pueden superar la suma de sus jugadores.
- `analytics` declara la fuente: rankings, estadísticas de equipo y rendimiento de equipo devuelven
  `dataSource` con `unavailableMetrics` (y `unavailableKinds` en rankings), y las estadísticas
  personales `unavailableMetrics`. Los totales de una métrica no medida siguen llegando como `0`
  porque los clientes instalados exigen un número: deben mostrarse como no disponibles.
- Quien resuelve el Encounter (capitanes, staff y organizadores) lee ambos rosters en
  `GET …/manual-candidates`, solo si la competición captura estadísticas: cada capitán puede
  registrar a los dos Teams y revisar lo que cargó el rival. Si un jugador del roster no tiene
  cuenta de juego vinculada, el nombre se resuelve desde su perfil de cuenta Futrob
  (`actor_contact_profiles.display_name`, sin exponer correo).
- Límite conocido: el portal público nombra a los jugadores por la cuenta de juego del roster, así que
  un goleador sin cuenta no aparece en el ranking público, aunque sí en el privado.
- Evidencia: `apps/api/src/di/manual-results.composition.test.ts` recorre el flujo por HTTP con el SDK,
  en memoria y sobre Postgres: pendiente sin proyección, confirmación y replay, dos partidos,
  disputa, anulación reversible e irreversible, permisos, nombres sin cuenta EA y rollback.

Experiencia web y proxy BFF ([#483](https://github.com/thedavos/futrob/issues/483), tercera entrega — Web):

- El BFF web publica `GET` y `POST /api/v1/organizations/$organizationId/encounters/$encounterId/manual-candidates`
  (`apps/web/src/routes/api/v1/organizations/$organizationId/encounters/$encounterId/manual-candidates.ts`)
  con autenticación de sesión web y Bearer móvil, validación Zod, `Cache-Control: no-store` y
  reenvío limpio de códigos de error (`apps/web/src/modules/results/server/manual-candidates.test.ts`).
- La creación y edición en borrador de competiciones incluye el selector de fuente de resultados
  (`Automático (EA Clubs)` / `Manual`) y el interruptor de estadísticas individuales manuales,
  ocultando avisos de club EA y cuota de sincronización en competiciones `manual`.
- Match Center en competiciones `manual` oculta búsqueda/sincronización/cuota EA y expone la captura
  manual para 1 o 2 partidos (con goleadores, asistencias y tarjetas por jugador del roster cuando
  está activo), propuesta, confirmación, alternativa/disputa y resolución administrativa.
- Rankings, estadísticas de equipo, rendimiento de equipo y estadísticas del jugador leen
  `dataSource` / `unavailableMetrics` / `unavailableKinds` para mostrar «no medido» en lugar de
  ceros falsos, y el espacio del jugador suprime avisos de vinculación EA cuando solo compite en
  ligas manuales (manteniendo accesibles las estadísticas oficiales de competiciones manuales
  incluso al finalizar).
- Paridad móvil ([#483](https://github.com/thedavos/futrob/issues/483), tercera entrega — Mobile):
  `apps/mobile` implementa el Match Center manual (captura de 1–2 partidos + líneas por jugador,
  propuesta, confirmación, disputa/alternativa y oficialización administrativa), ocultación de
  controles/prompts de EA, degradación limpia de métricas/rankings no medibles y acceso continuo a
  estadísticas oficiales manuales (incluso tras finalizar la competición o con EA vinculado sin
  partidos).

La decisión original solo cambió documentación: la visión en el [PRD](/product/prd.md), el
[README](/README.md), el [roadmap](/product/mvp-requirements.md) y
[DEC-001](/product/open-decisions.md). No añadió código ni contratos.

- El port neutral de ADR-0006 existe y la composición de la API ya registra
  `ManualGameDataAdapter` con la clave `manual`
  (`apps/api/src/di/match-operations.composition.ts`). No admite lecturas por club
  (`game_data.unsupported_operation`), porque los resultados manuales se cargan por Encounter. La
  prueba `apps/api/src/di/game-data-providers.composition.test.ts` cubre ese registro.
- No hay adapters de otros proveedores con API.
- Una carga pendiente no proyecta, la aprobación aporta una sola vez y una anulación con destino
  reversible retira la contribución y devuelve el destino a su placeholder. Si el destino ya tiene
  una selección activa o un resultado oficial, la anulación falla con
  `scheduling.advancement_not_reversible` y el resultado original sigue aprobado
  ([ADR-0016](/docs/adr/0016-official-results-transactional-projection.md), caso cubierto en
  `apps/api/src/di/fixture-advancement.composition.test.ts`).
