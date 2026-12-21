# Futrob MVP — Criterios de aceptación

**Uso:** cada escenario es verificable y referencia [mvp-requirements.md](/product/mvp-requirements.md). Salvo indicación contraria, los escenarios son **Must**. Los datos de prueba son ficticios.

## 1. Criterio de salida global

El MVP solo puede declararse completo si:

1. Todos los escenarios Must de este documento pasan en una instalación limpia.
2. Build, typecheck, lint, pruebas unitarias, integración, contratos y E2E relevantes pasan.
3. Las migraciones aplican desde una base vacía.
4. No hay hallazgos críticos/altos abiertos de autorización, aislamiento o integridad de datos EA.
5. No se han implementado capacidades Won't como si fueran parte del MVP.
6. Las capacidades Should omitidas se reportan explícitamente como parciales.
7. Los escenarios `AC-MOB-*` pasan en builds nativos de desarrollo de iOS y Android; no basta con ejecutar la app como web de Expo.

## 2. E2E canónico

### AC-E2E-001 — FC Clubs, sync EA, selección oficial y publicación

**Cubre:** FR-01…FR-16, FTR-DOM-001…002, FTR-EA-001…002, FTR-SEL-001…003, FTR-PUB-001.

- **Dado** un organizador autenticado y una base vacía migrada,
- **cuando** crea una organización y una competición FC Clubs publicada con dos equipos, clubes EA vinculados, plantillas, formato de liga o eliminación, fixture y un enfrentamiento con dos partidos oficiales,
- **y** Futrob sincroniza candidatos EA dentro de la ventana temporal, un capitán propone la selección, el rival confirma y el resultado queda aprobado,
- **entonces** existen Encounter, OfficialMatch y Series de resolución, los payloads EA originales permanecen privados, el resultado oficializa una sola vez, se actualizan estadísticas y standings o bracket, el portal público muestra el resultado y AuditLog conserva el recorrido.

Además, reejecutar el mismo job de sync o la misma confirmación no crea partidos, stats, notificaciones ni auditorías duplicadas.

El recorrido operativo autenticado debe poder completarse tanto desde `apps/web` como desde `apps/mobile` con los mismos resultados de negocio y decisiones de autorización. La publicación se verifica en el portal web responsive; no se exige duplicar el portal como pantalla nativa.

## 3. Landing, shell y portal

### AC-WEB-001 — Landing pública

**Cubre:** FTR-WEB-001.

- **Dado** un visitante sin sesión,
- **cuando** abre la ruta pública principal en móvil y desktop,
- **entonces** entiende que Futrob opera competiciones EA SPORTS FC Clubs con datos de EA, y puede iniciar registro o acceso sin ver datos administrativos privados.

### AC-WEB-002 — Shell por permisos

**Cubre:** FTR-WEB-002, FTR-RBAC-002.

- **Dado** un organizador y un espectador,
- **cuando** ambos abren la misma competición,
- **entonces** el organizador ve acciones administrativas y el espectador solo la proyección pública; loading/vacío/error/éxito son distinguibles con teclado y lector de pantalla.

### AC-WEB-003 — Portal sanitizado

**Cubre:** FR-16, FTR-PUB-001.

- **Dado** una competición publicada con disputas internas y payloads EA,
- **cuando** un anónimo abre el portal,
- **entonces** ve tabla/resultados/bracket/rankings públicos y no ve disputas, tokens, payloads crudos ni identificadores internos de plataforma.

### AC-WEB-004 — Jugador sin organización

**Cubre:** FTR-PLAYER-001, FTR-PLAYER-004, FTR-WEB-002.

- **Dado** un usuario que acaba de completar el registro,
- **cuando** se crea correctamente su cuenta y sesión,
- **entonces** entra directamente al onboarding sin consultar membresías ni destinos anteriores.
- **Dado** un usuario existente que inicia sesión,
- **cuando** la autenticación termina correctamente,
- **entonces** la plataforma consulta primero su estado en `actor_onboarding`.
- **y** si está incompleto, entra al onboarding aunque tenga membresías.
- **y** solo si está completo, la plataforma consulta sus membresías y resuelve `/player`, una organización o el selector.
- **Dado** un actor en onboarding,
- **entonces** ve la opción “Continuar como jugador”.
- **cuando** elige esa opción, entra a su espacio personal de jugador sin crear una organización ni aceptar una invitación.
- **y** la plataforma persiste que completó el onboarding con fecha, versión y camino `player`.
- **y** en accesos posteriores sin membresías entra directamente a su espacio personal.
- **pero** si intenta abrir `/player` antes de completar el onboarding, no ve su contenido y es redirigido al onboarding.
- **y** puede aceptar una invitación o crear una organización posteriormente sin perder su perfil personal.

### AC-PLUS-001 — Player Plus

- Desde los precios públicos se puede crear una cuenta o iniciar sesión y volver a Mis estadísticas. El registro y la navegación no inician una suscripción.
- Player Plus no admite periodos de prueba, tampoco desde administración. Los registros históricos de prueba no dan acceso.
- La suscripción de USD 3 al mes requiere checkout explícito y pago confirmado. Solo el titular gestiona su pedido, renovación y baja.
- El complemento personal funciona sin membresía. Solo el superusuario modifica la suscripción manual.
- El creador de una organización Pro o Liga que siga siendo organizador puede activar el beneficio para sí mismo. Los demás organizadores, staff y miembros no lo reciben.
- Sin acceso vigente el servidor omite las comparativas aunque el cliente las solicite. La suscripción personal y la preferencia de organización son independientes.
- Con diez apariciones y cobertura completa se comparan los cinco partidos jugados más recientes con los cinco anteriores. Las métricas incompletas se marcan como no disponibles.

### AC-PLAYER-001 — Consulta personal de partidos y estadísticas

**Cubre:** FTR-PLAYER-002, FTR-PLAYER-003, FTR-PLAYER-005, FTR-PLAYER-006, FR-18.

- **Dado** un PlayerProfile con un identificador de EA registrado y partidos oficiales aprobados que contienen ese identificador externo,
- **cuando** abre Mis estadísticas,
- **entonces** ve su perfil de partidos recientes de EA y sus estados de dato incompleto. La vista distingue este rendimiento de los agregados oficiales aprobados.
- **y** no ve candidatos EA, disputas, payloads raw ni datos administrativos privados de organizaciones donde no sea miembro.
- **Dado** el mismo perfil,
- **cuando** abre Mis partidos,
- **entonces** ve `ProviderMatch` del ExternalClub seleccionado en el selector de contexto, con pestañas Recientes (últimos 7 días de calendario) y Todos (cupo del proveedor), agrupados por día.
- **y** Recientes y Todos muestran un badge de tipo (liga, playoff o amistoso); las pestañas filtradas no lo duplican.
- **y** cada fila muestra tarjetas amarillas y rojas de la aparición cuando el jugador alineó con el club seleccionado y el proveedor las envía.
- **y** un badge de hat-trick, póker o repóker cuando esa aparición tiene 3, 4 o 5+ goles.
- **y** si el identificador no alineó con el club seleccionado (aparece en el rival o no aparece en el partido), la fila se mantiene con el badge «No jugaste», sin estadísticas personales, y con el W/D/L del club listado.
- **y** no ve contribuciones oficiales en esta página; el historial oficial permanece en `GET /players/me/statistics` y `GET /players/me/matches`.
- **y** los KPI (ganados, empates, derrotas, rating) corresponden al tab activo, no a resultados oficiales.
- **Dado** un PlayerProfile sin `PlayerExternalClubAssociation`,
- **cuando** abre Mis partidos,
- **entonces** ve un empty state para asociar un club y Futrob no consulta al proveedor. El identificador de juego no alcanza para obtener recientes.
- **Dado** un PlayerProfile con al menos un club asociado y una cuenta de juego,
- **cuando** Mis partidos está listo,
- **entonces** ve los partidos de ese club, clasificados como jugados o «No jugaste», sin mezclarlos con el historial oficial.
- **Dado** un partido visible en Mis partidos,
- **cuando** el jugador abre su detalle,
- **entonces** la URL identifica `providerKey + externalMatchId`, conserva `view` y `sort`, y la query de detalle incluye también el `externalClubId` seleccionado.
- **y** un breadcrumb (Mis partidos → clubes) conserva `view` y `sort`; debajo reutiliza la fila de marcador de Mis partidos sin el enlace de abrir el partido. Esa fila puede usar la caché de la lista como placeholder, pero las plantillas mantienen loading hasta que finaliza el GET de detalle.
- **y** el detalle devuelve la plantilla completa aunque la lista siga omitiendo jugadores no MVP.
- **y** pestañas tipo pills cubren Resumen, Jugadores y Datos del partido. Resumen compara estadísticas de ambos equipos con barras, muestra el rendimiento personal (o que no alineó) y destaca MVP, goleador y mejor del rival.
- **y** presenta primero el club seleccionado y luego el rival; ordena cada plantilla por rating descendente, deja `null` al final con desempate estable por nombre y muestra todas las estadísticas persistidas en filas responsive sin scroll horizontal.
- **y** conserva cada cero como `0` y presenta cada `null` como dato no disponible.
- **y** si `kind = played`, el resumen personal identifica esa aparición y Jugadores marca solo su fila; si `kind = not_played`, la fila reutilizada muestra «No jugaste» sin fila personal.
- **y** la fila reutilizada muestra tipo, resultado, desconexión/forfeit y MVP igual que en Mis partidos.
- **Dado** un `providerKey` inválido en la ruta,
- **cuando** se abre el detalle,
- **entonces** ve el estado `not_found` de la funcionalidad y no se consulta el backend.
- **Dado** un partido ausente de la ventana final de 50,
- **cuando** toda la ventana se cargó,
- **entonces** el detalle responde `not_found`; si la ventana quedó parcial por un fallo del proveedor, propaga ese fallo y ofrece reintento en lugar de afirmar un falso `not_found`.

### AC-ONB-001 — Consecuencias multirrol del onboarding

**Cubre:** FTR-AUTH-003, FTR-PLAYER-001, FR-01, FR-02, FTR-COMP-001.

- **Dado** un actor que elige Invitación, **cuando** acepta un token válido emitido desde una
  competición, **entonces** obtiene acceso contextual a esa competición, la membresía mínima de
  organización y un PlayerProfile, con cuenta EA opcional.
- **y** aceptar la invitación no incorpora al actor a una plantilla ni le concede elegibilidad.
- **Dado** un actor que elige Organizar, **cuando** confirma el nombre de organización,
  **entonces** obtiene membresía `organizer` y PlayerProfile, sin crear una competición.
- **y** la zona horaria se obtiene del navegador/dispositivo, con respaldo `UTC`.
- **y** «Continuar» lleva de organización a confirmación; «Crea tu cuenta» abre el paso opcional
  de cuenta de juego, que se incorpora al stepper solo al elegir ese desvío.
- **y** desde cuenta puede volver a organización, omitirla o guardar y pasar a confirmación.
- **y** reintentar la finalización no duplica organización, perfil ni cuenta EA.
- **y** el organizador navega al inicio de la organización devuelta por la mutación, donde puede
  crear su primera competición después.
- **pero** `identity` solo conserva camino, paso, versión y finalización; no almacena los borradores.

### AC-PLAYER-002 — Invitación posterior opcional

**Cubre:** FTR-PLAYER-004.

- **Dado** un jugador con espacio personal e historial propio,
- **cuando** acepta una invitación de competición,
- **entonces** se añade la membresía contextual de esa competición y la membresía mínima de organización, conserva el perfil personal y su historial, y obtiene solo los permisos de esas membresías.

### AC-ORG-001 — Perfil de organización

**Cubre:** FTR-ORG-001, FTR-ORG-003, FTR-ORG-004, FTR-ORG-005.

- **Dado** un organizador que crea una organización con nombre, slug, zona horaria y escudo,
- **cuando** envía el formulario,
- **entonces** la organización queda creada con ese perfil, el escudo se ve en el selector y la
  primera competición propone su zona horaria.
- **Dado** un slug que ya usa otra organización,
- **cuando** el actor lo propone al crear o al editar,
- **entonces** recibe el error en el campo con una sugerencia libre y nada se guarda; si dos
  actores lo envían a la vez, solo uno lo obtiene.
- **Dado** un actor sin `organizations.update`,
- **cuando** intenta cambiar el perfil,
- **entonces** recibe denegación segura y el perfil permanece igual.

## 4. Equipos y vinculación EA

### AC-TEAM-001 — Vincular club EA

**Cubre:** FR-04, FTR-TEAM-001.

- **Dado** un Team de la organización,
- **cuando** busca un club por nombre, selecciona el correcto y guarda,
- **entonces** Futrob persiste identificador, nombre, plataforma y edición como asociación operativa para localizar partidos, sin afirmar ni verificar propiedad y sin bloquear la aprobación.

### AC-COMP-002 — Reanudar y publicar configuración

**Cubre:** FTR-COMP-001, FR-02, FR-03.

- **Dado** un organizador o staff con una competición en borrador,
- **cuando** guarda identidad, formato, reglas y participantes y vuelve más tarde,
- **entonces** el wizard rehidrata el último draft persistido,
- **y cuando** existen reglas válidas y al menos dos participantes aprobados puede publicar,
- **y después de publicar** cualquier mutación estructural falla con `competitions.not_editable`.

### AC-COMP-003 — Invitar equipos

**Cubre:** FTR-COMP-001, ADR-0023.

- **Dado** un organizador o staff con una competición en `draft` o `registration`,
- **cuando** busca un jugador por al menos 3 caracteres de su gamertag y le envía una invitación,
- **entonces** el jugador la ve en Pendientes y puede aceptarla o rechazarla,
- **y cuando** la acepta y nombra su equipo, el equipo queda inscrito como aprobado y el jugador es su capitán.
- **Dado** el enlace de invitación de la competición,
- **cuando** un actor autenticado sin equipo en ella lo abre y acepta,
- **entonces** su equipo queda inscrito como aprobado,
- **y cuando** el organizador regenera el enlace, el anterior responde `competitions.entry_invitation_revoked`.
- **Y** con el cupo lleno, aceptar responde `competitions.capacity_reached` sin crear el equipo.

## 5. Fixtures y modos de serie

### AC-FIX-001 — Enfrentamiento con dos partidos

**Cubre:** FR-05…FR-07, FTR-DOM-001…002.

- **Dado** una competición configurada con dos partidos oficiales y modo agregado,
- **cuando** se genera el fixture,
- **entonces** cada Encounter expone dos OfficialMatch y una Series con regla de marcador agregado; un Encounter de un partido usa Series de un solo OfficialMatch.

### AC-FIX-002 — Partidos independientes vs agregado

**Cubre:** FR-07.

- **Dado** dos OfficialMatch con resultados A 2-0 B y B 3-1 A,
- **cuando** el modo es independientes, cada partido puntúa por separado,
- **y cuando** el modo es agregado, el clasificado/ganador se decide por 3-4 a favor de B (salvo desempate configurado).

### AC-FIX-003 — Crear un sistema suizo

**Cubre:** FR-03, FR-05, FTR-SWISS-001.

- **Dado** un organizador en un plan Pro o Liga,
- **cuando** elige «Sistema suizo», publica con al menos dos equipos aprobados y genera el calendario,
- **entonces** el plan tiene una etapa suiza con todas sus rondas y su fecha prevista, solo la ronda 1 tiene enfrentamientos, y las reglas definen solo la etapa regular, sin vueltas.

### AC-FIX-004 — Plan Gratis

**Cubre:** FR-17, FTR-SWISS-001.

- **Dado** una organización en el plan Gratis,
- **cuando** crea una competición suiza o cambia un borrador a suizo,
- **entonces** la API responde 402 `competitions.format_not_in_plan` y la UI muestra el aviso del plan con su enlace, no un error de permiso.

### AC-FIX-005 — Emparejar tras resultados oficiales

**Cubre:** FTR-SWISS-001, FR-13.

- **Dado** una ronda suiza con un enfrentamiento sin oficializar,
- **cuando** se sincronizan partidos, se propone o se confirma una selección sin aprobar,
- **entonces** la ronda siguiente sigue sin emparejar,
- **y cuando** se aprueba el último resultado de la ronda, la siguiente se empareja en la misma transacción.

### AC-FIX-006 — Sin revanchas

**Cubre:** FTR-SWISS-001.

- **Dado** un suizo con cualquier número de equipos,
- **cuando** se empareja una ronda,
- **entonces** nunca se repite una pareja ya enfrentada, incluidas las de partidos no disputados,
- **y si** no existe un emparejamiento completo sin revanchas, la fase termina en la ronda anterior y se eliminan las rondas vacías.

### AC-FIX-007 — Bye

**Cubre:** FR-05, FTR-SWISS-001.

- **Dado** un número impar de equipos activos,
- **cuando** se empareja la ronda,
- **entonces** un equipo descansa, primero quienes aún no descansaron; el bye no tiene marcador, estadísticas ni página de enfrentamiento, y suma los puntos de una victoria en la clasificación suiza.

### AC-FIX-008 — Retirar un equipo

**Cubre:** FTR-SWISS-001, NFR-05.

- **Dado** un equipo retirado con motivo por quien tiene `encounters.schedule.manage`,
- **cuando** tenía un partido sin resultado en la ronda en curso,
- **entonces** su selección abierta se cancela, el rival recibe un bye (o el enfrentamiento se elimina si el rival también está retirado), sus resultados aprobados se conservan y sigue en la tabla marcado como retirado,
- **y** repetir el mismo `requestId` no aplica nada de nuevo.

### AC-FIX-009 — Cerrar una ronda sin resultado

**Cubre:** FTR-SWISS-001, NFR-05.

- **Dado** una ronda en curso con partidos sin resultado,
- **cuando** el organizador la cierra con motivo,
- **entonces** esos partidos quedan como no disputados, nadie suma, se cancelan sus selecciones abiertas, salen de la lista de enfrentamientos y la ronda siguiente se empareja,
- **y** cerrar una ronda que no es la actual responde 409 `scheduling.swiss_round_not_current`.

### AC-FIX-010 — Clasificación final

**Cubre:** FR-14, FTR-SWISS-001.

- **Dado** un suizo con todas sus rondas liquidadas,
- **cuando** se consulta la tabla,
- **entonces** ordena por puntos, Buchholz, diferencia de goles, goles a favor y seed, muestra Buchholz, descansos y retiradas, y se identifica como «Clasificación final»; antes de eso indica «Ronda X de Y».

### AC-FIX-011 — Cuadro de eliminación

**Cubre:** FR-05.

- **Dado** una eliminación directa o unos playoffs cuyo número de equipos no es potencia de dos,
- **cuando** se genera el fixture,
- **entonces** los byes van a los mejores seeds (en playoffs de 3, el 1.º pasa directo a la final y la semifinal es 2.º contra 3.º), nunca hay bye contra bye y, en grupos con eliminación, se evita cuando se puede un cruce inicial entre equipos del mismo grupo,
- **y** el cuadro sigue el orden estándar: con 8 seeds los cuartos son 1-8, 4-5, 2-7 y 3-6, las semifinales enfrentan a los ganadores adyacentes (1-4 y 2-3 si gana el mejor seed) y la final, 1-2,
- **y** en eliminación directa el equipo con bye ya figura en su encuentro de la ronda siguiente nada más generar, sin esperar un resultado oficial; en playoffs avanza cuando la clasificación queda resuelta. El encuentro se programa cuando sus dos equipos están definidos, y repetir la misma versión de generación devuelve el plan guardado sin duplicar proyecciones.
- **y** al editar ese encuentro no se puede sustituir a un equipo que llegó por bye o por resultado (responde `scheduling.invalid_fixture_configuration`); sí se puede cambiar su fecha y hora.

## 6. Reprogramación

### AC-SCH-001 — Reprogramar partido individual

**Cubre:** FR-08, FTR-SCH-001…003.

- **Dado** un Encounter con dos OfficialMatch pendientes,
- **cuando** un capitán propone reprogramar solo el partido 2 y el rival acepta,
- **entonces** solo ese OfficialMatch cambia de horario, el historial conserva la fecha anterior y la ventana de candidatos EA se recalcula.

### AC-SCH-002 — Bloqueo de estados finales

**Cubre:** FTR-SCH-002.

- **Dado** un OfficialMatch aprobado,
- **cuando** alguien intenta reprogramarlo,
- **entonces** la operación se rechaza con error tipado.

## 7. Sync EA y candidatos

### AC-EA-001 — Candidatos en ventana

**Cubre:** FR-09, FR-10, FTR-EA-001.

- **Dado** ambos clubes vinculados y un horario programado,
- **cuando** el sync encuentra cinco partidos EA entre esos clubes ese día,
- **entonces** el Match Center muestra los cinco como candidatos con hora, resultado, duración, local/visitante, jugadores y flags de datos incompletos, sin marcarlos como oficiales.

### AC-EA-002 — Idempotencia y payload original

**Cubre:** FR-12, FTR-EA-002, NFR-02…04.

- **Dado** un ProviderMatch ya observado,
- **cuando** el mismo sync se reejecuta,
- **entonces** no se duplica el partido canónico; el payload original permanece inmutable y puede existir una nueva observación versionada si el proveedor cambió datos.

## 8. Selección y confirmación

### AC-SEL-001 — Propuesta y confirmación rival

**Cubre:** FR-11, FTR-SEL-001…002.

- **Dado** candidatos disponibles para dos OfficialMatch,
- **cuando** el capitán A asigna candidatos a partido 1 y 2, ve la previsualización y propone,
- **y** el capitán B confirma la misma selección,
- **entonces** el Encounter puede pasar a aprobado automáticamente según reglas y alimentar stats oficiales.

### AC-SEL-002 — Desacuerdo y revisión

**Cubre:** FTR-SEL-001, FR-15.

- **Dado** una propuesta de A,
- **cuando** B propone otra selección incompatible,
- **entonces** el Encounter queda en disputa o revisión del organizador y no actualiza proyecciones públicas hasta resolución.

### AC-SEL-003 — Unicidad de la referencia externa

**Cubre:** FR-12, FTR-SEL-003.

- **Dado** una referencia externa (`providerKey`, `externalId`) ya aprobada en un OfficialMatch,
- **cuando** se intenta usarlo en otro OfficialMatch,
- **entonces** la operación falla y queda auditada.

### AC-SEL-004 — Plazo de confirmación rival sin aprobación por silencio

**Cubre:** FTR-SEL-001, DEC-021, NFR-02.

**Estado:** validado el 2026-10-05 con la alternativa A de
[DEC-021](/product/open-decisions.md#31-dec-021--vencimiento-de-la-confirmación-rival): `D` es la creación de la
propuesta más 24 horas. Las salidas exactas son las de la columna A de los vectores V21-01…V21-19.

- **Dado** una propuesta con deadline `D` guardado en UTC,
- **cuando** el rival confirma o envía una alternativa equivalente en `t < D` según el reloj de la API,
- **entonces** el comando tiene el mismo efecto que hoy: aprueba si no hay flags bloqueantes o pasa a revisión
  si los hay;
- **y cuando** cualquier respuesta de Team a esa propuesta llega en `t = D` o después, aunque el vencimiento
  aún no se haya procesado,
- **entonces** falla sin cambio de estado, sin `OfficialResult` y sin contribución a estadísticas;
- **y cuando** se procesa el vencimiento de una propuesta sin respuesta con reloj `≥ D`,
- **entonces** la selección pasa a revisión del organizador con una sola acción de vencimiento, conserva la
  propuesta y sus referencias, y no existe resultado oficial ni proyección. Repetir el proceso no añade
  acciones.

El plazo de DEC-021 no comparte regla, constante ni job con la expiración de reprogramaciones (DEC-032).

## 9. Rankings, analytics y notificaciones

### AC-RNK-001 — Tabla vs ranking de rendimiento

**Cubre:** FR-14, FTR-RNK-001.

- **Dado** resultados oficiales,
- **cuando** se recalculan proyecciones,
- **entonces** la tabla oficial y el ranking de rendimiento coexisten sin confundirse en UI ni en API.

### AC-ANA-001 — Capacidades de pago protegidas

**Cubre:** FR-17.

- **Dado** un espectador o una organización en plan Free sin entitlement de pago,
- **cuando** solicita una capacidad de pago activa del MVP (p. ej. el ranking de rendimiento 0–100 o formatos Pro/Liga) o cualquier endpoint protegido por `RequirePremiumAnalytics`,
- **entonces** recibe denegación segura sin filtrar datos sensibles. _(Las vistas de analíticas premium de equipo/jugador/organizador y `player_premium` se difieren a v1.1.)_

### AC-NTF-001 — Eventos clave

**Cubre:** FTR-NTF-001.

- **Dado** una selección propuesta o una reprogramación pendiente,
- **cuando** ocurre el evento,
- **entonces** se crea notificación web y se encola email sin duplicados ante reintentos.

## 10. Seguridad y aislamiento

### AC-SEC-001 — Aislamiento multi-tenant

**Cubre:** FTR-ORG-002, NFR-06.

- **Dado** dos organizaciones con IDs predecibles,
- **cuando** un actor de la org A intenta leer o mutar recursos de la org B,
- **entonces** falla sin revelar existencia del recurso.

### AC-SEC-002 — Replay sin efectos duplicados

**Cubre:** NFR-02.

- **Dado** un job de sync, una confirmación o un outbox event ya procesado,
- **cuando** se reentrega,
- **entonces** no hay efectos de negocio duplicados.

## 11. Aplicación móvil nativa

### AC-MOB-001 — Auth, sesión y onboarding nativos

**Cubre:** FTR-AUTH-001…003, FTR-MOB-001…004.

- **Dado** un usuario nuevo en una instalación nativa iOS o Android,
- **cuando** se registra,
- **entonces** Better Auth crea la sesión, mobile guarda el token en SecureStore y entra directamente al onboarding sin abrir el home autenticado.
- **Dado** un usuario existente,
- **cuando** inicia sesión,
- **entonces** mobile consulta primero `actor_onboarding`; si está incompleto reanuda el paso persistido y, si está completo, resuelve espacio personal, organización o competición con la misma regla que web.
- **y** los caminos jugador, organización e invitación producen las mismas entidades y destinos que sus equivalentes web.
- **y** cerrar sesión invalida la sesión remota y elimina las credenciales locales.
- **y** una respuesta 401/403, un fallo de red o una sesión revocada produce un estado recuperable y seguro, nunca un home autenticado con datos stale.

### AC-MOB-002 — Paridad funcional por rol

**Cubre:** FTR-MOB-001, FTR-MOB-004, FTR-RBAC-002, FR-01…18.

- **Dado** un jugador autenticado,
- **cuando** usa la app nativa,
- **entonces** puede gestionar sus cuentas de juego y clubes EA, elegir equipo/contexto activo, aceptar invitaciones y consultar Mis partidos, detalle y Mis estadísticas.
- **Dado** un capitán o subcapitán con permisos,
- **entonces** puede gestionar su plantilla, vincular el club EA, consultar fixtures/Encounter, reprogramar y participar en la selección/confirmación oficial.
- **Dado** un organizador o staff con permisos,
- **entonces** puede crear y reanudar organización/competición, administrar participantes/equipos, publicar, operar fixtures y resolver selecciones o disputas.
- **y** en todos los casos mobile muestra u oculta acciones con `EffectiveAccess`, mientras la API vuelve a autorizar cada operación.
- **y** ejecutar una misma operación válida desde web o mobile produce el mismo estado de dominio, auditoría y proyecciones.

### AC-MOB-003 — Contratos, accesibilidad y deep links

**Cubre:** FTR-MOB-002…004, NFR-08, NFR-10, UX-NAV-014.

- **Dado** una build de `apps/mobile`,
- **entonces** no contiene imports de `@futrob/<bc>`, adapters, secretos internos ni acceso directo a persistencia; consume contratos versionados mediante `@futrob/sdk`.
- **y** los flujos críticos funcionan en ES/EN, respetan safe areas, tienen targets de al menos 44 dp y nombres accesibles para VoiceOver/TalkBack.
- **Dado** un deep link de invitación de competición o plantilla,
- **cuando** la app está cerrada, en background o sin sesión,
- **entonces** conserva el destino, completa auth si hace falta y reanuda la aceptación sin exponer el token en logs o analytics.
- **y** los enlaces a landing o portal público abren la superficie web responsive; no se exige una copia nativa del contenido público.
