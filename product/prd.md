# Futrob — Documento maestro de producto y PRD del MVP

**Estado:** canónico  
**Fecha de revisión documental:** 2026-12-01

**Precedencia:** la solicitud vigente del usuario prevalece sobre este documento cuando exista conflicto.

Futrob es una plataforma para crear, operar y seguir ligas, copas y torneos de fútbol, ya sea en la vida real o en videojuegos de fútbol. El MVP se especializa en **EA SPORTS FC** con foco en **FC Clubs**, utilizando los datos de `proclubs.ea.com/api` para identificar partidos, registrar resultados oficiales, almacenar estadísticas y generar rankings y analíticas.

Este PRD define el alcance objetivo. La existencia de un requisito no indica que esté implementado o aceptado; el [README](/README.md#status) resume el estado del repositorio y [acceptance-criteria.md](/product/acceptance-criteria.md) define su verificación.

## 1. Resumen ejecutivo

Futrob resuelve la operación completa de una competición de EA SPORTS FC desde la web y la aplicación móvil nativa: creación, inscripción, gestión de equipos y plantillas, calendarización, reprogramaciones, selección de partidos oficiales, confirmación de resultados, estadísticas, rankings, sanciones y publicación de información para espectadores.

La plataforma debe distinguir claramente entre:

| Concepto                                   | Definición                                                                                                             |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| **Enfrentamiento** (`Encounter`)           | Cita competitiva programada entre dos participantes.                                                                   |
| **Partido oficial** (`OfficialMatch`)      | Uno de los partidos que cuenta para el enfrentamiento.                                                                 |
| **Partido de proveedor** (`ProviderMatch`) | Registro obtenido desde el API de EA, sea oficial o amistoso.                                                          |
| **Serie** (`Series`)                       | Conjunto de uno o más partidos oficiales cuyo resultado puede resolverse individualmente o mediante marcador agregado. |

Una jornada puede programar un enfrentamiento con uno o dos partidos oficiales. Los mismos rivales podrían jugar cinco veces durante ese día; Futrob mostrará los cinco partidos obtenidos desde EA y permitirá que los capitanes seleccionen cuáles cuentan para la competición.

## 2. Visión

> Convertir a Futrob en el sistema operativo de las competiciones de fútbol, en la cancha o en videojuegos: una plataforma donde organizadores, clubes, capitanes, jugadores y espectadores puedan participar en torneos confiables, automatizados y basados en datos.

El MVP valida esa visión con EA SPORTS FC / FC Clubs, donde la API de EA permite automatizar resultados y estadísticas. Después del MVP, cualquier persona podrá crear ligas, copas y torneos con resultados cargados manualmente o desde otras fuentes que dispongan de API, no solo EA ([ADR-0035](/docs/adr/0035-competition-result-sources-beyond-ea.md)).

### Propuesta de valor

- Especialización en EA SPORTS FC durante el MVP; fútbol real y otros juegos después.
- Gestión completa de ligas, copas y torneos.
- Resultados y estadísticas obtenidos desde EA Clubs.
- Selección auditable de partidos oficiales.
- Soporte para enfrentamientos de uno o varios partidos.
- Reprogramación controlada de encuentros y partidos.
- Rankings de jugadores y equipos.
- Analíticas premium para equipos, jugadores y organizadores.
- Portal público atractivo para seguidores y espectadores.

## 3. Usuarios y roles

Los roles son contextuales. Un usuario puede ser organizador en una organización, capitán en una competición y espectador en otra. El perfil de jugador puede existir sin pertenecer a una organización; una invitación de competición concede acceso a esa competición, no es un requisito para registrarse ni para consultar los datos personales.

| Rol                      | Responsabilidad principal                                                                                                                                                                          |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Superusuario**         | Administra plataforma, suscripciones, integraciones, moderación y auditoría.                                                                                                                       |
| **Organizador**          | Crea y opera competiciones, aprueba inscripciones, reprograma, revisa disputas y configura publicación.                                                                                            |
| **Staff de competición** | Permisos granulares: fixtures, resultados, disputas, inscripciones, sanciones (anuncios en v1.1).                                                                                                  |
| **Capitán**              | Representa al equipo: club EA, plantilla, reprogramaciones, selección oficial y confirmación.                                                                                                      |
| **Subcapitán**           | Permisos delegados del capitán.                                                                                                                                                                    |
| **Jugador**              | Mantiene un perfil personal, consulta sus partidos y estadísticas individuales y, cuando corresponde, participa en plantillas, fixtures y analíticas. Puede existir sin membresía de organización. |
| **Espectador**           | Solo información pública; sin disputas, evidencias privadas ni datos administrativos.                                                                                                              |

### Espacio personal del jugador

Un jugador autenticado puede crear o mantener su perfil personal sin crear una organización ni aceptar una invitación. Desde ese espacio puede registrar su identificador de EA, consultar Mis partidos y visualizar Mis estadísticas. Futrob confía en el identificador declarado y no verifica que el actor sea propietario de la cuenta.

Mis partidos es una sola fuente de `ProviderMatch` del `ExternalClub` seleccionado en el selector de contexto, con pestañas Recientes (últimos 7 días de calendario) y Todos (cupo del proveedor). Recientes y Todos marcan si cada partido es de liga, playoff o amistoso, y las tarjetas de la aparición. Un hat-trick, póker o repóker se marca cuando la aparición tiene 3, 4 o 5+ goles. El historial oficial de contribuciones vive en Mis estadísticas. Las proyecciones competitivas no nacen de observaciones de proveedor.

El jugador también puede asociar uno o más `ExternalClub` a su `PlayerProfile`. Cada
`PlayerExternalClubAssociation` es opcional y declarativa para el perfil: no crea una organización, un `Team`, una entrada de competición ni una membresía de `Roster`, ni prueba propiedad del club. Sí es obligatoria para consultar partidos recientes: sin al menos un club asociado no se llama al proveedor. El identificador de juego clasifica si alineó con el club seleccionado; no oculta los partidos de ese club en los que no jugó. La asociación operativa
`ExternalClubConnection` pertenece a un `Team` de competición y es un concepto distinto.

El onboarding asegura este perfil personal en los caminos jugador, invitación y organizador. La
cuenta EA es opcional en los tres. El camino organizador crea la organización sin exigir una
competición. Desde el paso de organización puede abrir «Crea tu cuenta» para declarar una cuenta
de juego; el flujo principal continúa directamente a la confirmación y al inicio de organización.
Las competiciones se crean después desde la organización.

La invitación de competición emitida por un organizador o staff es opcional. Al aceptarla, el actor obtiene una membresía mínima de la organización para respetar el aislamiento del tenant y una membresía contextual en la competición —por ejemplo, jugador o capitán—. Esta membresía no lo incorpora por sí sola a la plantilla de un equipo ni le concede elegibilidad competitiva. Tampoco reemplaza ni elimina el perfil personal. El espacio personal nunca expone disputas, payloads EA crudos, tokens ni datos administrativos privados de una organización.

Antes de entrar al espacio personal, el actor debe completar el onboarding. Futrob persiste este
estado de producto —incluyendo fecha, versión y camino elegido— de forma separada a la sesión de
Better Auth. Un jugador que ya lo completó y no tiene membresías vuelve directamente a su espacio
personal en accesos posteriores.

El registro y el login tienen secuencias distintas. Un registro exitoso entra directamente al
onboarding porque crea un actor nuevo. Un login consulta primero `actor_onboarding`; únicamente
cuando está completo consulta las membresías para resolver el destino autenticado.

## 4. Edición y modalidad

El MVP se enfoca en **FC Clubs**. Futrob asigna **FC 27** automáticamente a las nuevas competiciones, cuentas y asociaciones de club. La edición se conserva internamente para la sincronización y el historial. No se muestra ni se elige en la interfaz. La arquitectura debe permitir incorporar después FC Temporadas, FC Amistosos y torneos individuales o por parejas.

Cada competición queda vinculada a una edición y modalidad desde su creación. Esos valores no deben cambiar después de iniciar la competición.

El setup se guarda como borrador reanudable en cinco pasos: información, formato, reglas, participantes y revisión. Publicar requiere reglas coherentes con el formato y al menos dos participantes aprobados; después bloquea la estructura. La asociación de un Team con un club EA es declarativa y operativa para localizar partidos: no existe verificación de cuenta o propiedad mediante EA.

## 5. Formatos

### MVP

- Liga todos contra todos.
- Eliminación directa.
- Fase de grupos y eliminación.
- Liga con playoffs.
- Sistema suizo: rondas emparejadas por resultados, sin revanchas, con desempate Buchholz. Sin playoffs posteriores en esta entrega.

### Posteriores

- Doble eliminación, divisiones con ascenso/descenso, Apertura/Clausura, series al mejor de tres o cinco.

## 6–11. Modelo competitivo, EA, selección, reprogramación y resultados

Ver detalle operativo en [mvp-requirements.md](/product/mvp-requirements.md) y vocabulario en [domain-glossary.md](/product/domain-glossary.md). Resumen:

1. Organización → Competición → Etapa → Jornada/Ronda → Enfrentamiento → Partido(s) oficial(es).
2. Cada competición define 1 o 2 partidos oficiales por enfrentamiento y el modo de resolución (independientes o marcador agregado).
3. Futrob sincroniza partidos desde EA, los guarda como candidatos y los capitanes seleccionan cuáles cuentan.
4. Reprogramación puede aplicar al enfrentamiento completo o a un partido oficial concreto.
5. Solo partidos oficiales aprobados actualizan tabla, bracket, rankings, estadísticas y portal público.

## 12–14. Estadísticas, rankings y analíticas premium

Estadísticas de equipo y jugador, tabla oficial, rankings por rol/métrica y ranking de rendimiento de equipos (0–100, fórmula versionada) forman parte del MVP. La capa adicional de analíticas premium para equipo, jugador y organizador (`packages/analytics`) y el add-on `player_premium` se difieren a **v1.1**. Detalle en requisitos FR-13…FR-17.

## 15–16. Portal público y notificaciones

Cada competición puede publicar portada, reglamento, equipos, calendario, resultados, tabla, bracket, rankings y vistas públicas de organización y equipo (perfiles públicos individuales de jugador en **v1.1**). El MVP notifica por **web y correo**; anuncios de competición pasan a **v1.1**, y WhatsApp y push quedan como ampliaciones.

## 17–18. Requisitos funcionales y no funcionales

Lista canónica en [mvp-requirements.md](/product/mvp-requirements.md) (`FR-01`…`FR-18`, requisitos `FTR-*` y NFR).

## 19. Modelo de datos conceptual

Incluye, entre otros: organizaciones, membresías, usuarios, actores, estado de onboarding del actor, perfiles personales de jugador, ediciones, cuentas de juego, competiciones, etapas, reglas, jornadas, equipos, plantillas, enfrentamientos, partidos oficiales, solicitudes de reprogramación, conexiones EA, jobs de sync, observaciones raw, partidos EA normalizados, candidatos, selecciones oficiales, disputas, sanciones, stats, rankings, analytics, salud del proveedor y auditoría. Lista completa en [mvp-requirements.md](/product/mvp-requirements.md#modelo-de-datos-conceptual).

## 20. Alcance del MVP

### Incluido

Aplicación web responsive y aplicación móvil nativa React Native + Expo; auth y onboarding equivalentes; perfiles personales de jugador y organizaciones/permisos; competiciones FC Clubs; edición automática; formatos MVP; equipos y plantillas; fixtures y Match Center; 1–2 partidos oficiales; resultados individuales/agregados; reprogramación; vinculación y sync EA; selección/confirmación; disputas básicas con motivo en texto; espacio personal con partidos y estadísticas individuales; tabla (`PTS → DG → GF`; en suizo `PTS → Buchholz → DG → GF → seed`), bracket, stats, rankings esenciales y ranking de rendimiento de equipos 0–100; portal público web (organización, competición y equipos); auditoría.

La app nativa cubre los flujos autenticados Must aplicables al rol del actor —jugador, capitán/subcapitán y organizador/staff— mediante `@futrob/sdk` y los mismos contratos `/api/v1`. No duplica lógica de negocio ni adapters de persistencia. La landing de marketing y el portal público siguen siendo superficies web responsive; pueden abrirse desde enlaces de la app sin requerir una segunda implementación nativa.

### Fuera del MVP

**Diferido a v1.1 (recorte de MVP acordado el 2026-12-01):** analíticas premium de equipo, jugador y organizador (`packages/analytics` y vista `/analytics`, manteniendo solo el ranking de rendimiento 0–100 en MVP); perfiles públicos individuales de jugador; anuncios de competición (`announcements`); add-on `player_premium` y branding avanzado del portal (`portalBranding` más allá de la marca Futrob); evidencia adjunta en disputas (archivos R2 / enlaces; en MVP solo motivo en texto); desempates configurables de liga/grupos (enfrentamiento directo H2H y menos sanciones).

**Fuera de MVP / fases posteriores:** FC Temporadas/Amistosos; competiciones de fútbol real o de otros juegos y resultados cargados manualmente o desde fuentes distintas de EA ([ADR-0035](/docs/adr/0035-competition-result-sources-beyond-ea.md)); marketplace; fantasy; streaming; white-label completo; doble eliminación; automatización de pagos/premios; predicciones con IA; OCR de capturas como fuente primaria de resultados; WhatsApp/Telegram y push nativo como canales operativos del MVP.

## 21–23. Métricas, riesgos y roadmap

Ver [open-decisions.md](/product/open-decisions.md) y [mvp-requirements.md](/product/mvp-requirements.md). Fases: Fundamentos → Perfil personal y acceso → Operación → EA Data Layer → Resultados oficiales → Estadísticas/premium → Expansión (fuentes manuales y otros proveedores, fútbol real y otros juegos).

## 24. Decisiones pendientes

Catalogadas con defaults en [open-decisions.md](/product/open-decisions.md).
