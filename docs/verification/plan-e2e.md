# Plan de pruebas E2E de Futrob

**Primera ejecución recomendada** — Después de desplegar, comprobar los ocho controles públicos en futrob.com. En paralelo, validar en un entorno aislado que dos capitanes pueden convertir dos partidos de EA en un único resultado oficial, visible para el público y reversible por un operador autorizado.

[**Abrir la matriz de 156 casos**](./casos-e2e.csv) · [Criterios de aceptación](../../product/acceptance-criteria.md) · [Recetas de verificación](../../.agents/skills/verify-futrob/features/README.md)

Base documental del 23 de diciembre de 2026, revisión local `50be4db5`. Los 40 criterios AC tienen al menos un caso asociado. Cada fila describe una prueba o una familia de variantes. La matriz es una plantilla. Para repetir las pruebas implementadas, consulta [Automatización disponible](#automatización-disponible). Una ruta presente en el repositorio puede faltar en la versión desplegada.

## Qué ejecutar y cuándo

| Momento                            | Selección propuesta                                                                                                         | Qué hacer si falla                                                                                                |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Tras cada despliegue               | PRO-01 a PRO-08 en producción. Empezar por 01, 04, 05 y 07                                                                  | Identificar si falla acceso, web, API o portal. Ante exposición privada, detener la prueba y escalar de inmediato |
| En cada cambio                     | Casos P0 del área y E2E-01 sobre instalación limpia si cambia el recorrido competitivo                                      | Bloquear el cambio afectado y conservar la primera evidencia                                                      |
| Antes de publicar una versión      | Los 30 P0 en sus entornos correspondientes y P1 del área modificada. Incluir cada pasarela habilitada y cada build afectada | No dar conformidad con un P0 fallido o bloqueado                                                                  |
| Regresión nocturna propuesta       | Los 102 P1, en lotes independientes por módulo. Separar integraciones de los recorridos de navegador                        | Registrar primera transición fallida, responsable y caso reproducible                                             |
| Semanal y antes de cambios amplios | Los 24 P2, navegadores secundarios, accesibilidad manual y prueba controlada de EA real                                     | Registrar degradaciones y distinguir incidencias del proveedor                                                    |

La prioridad ordena la ejecución. Para declarar el MVP completo se mantienen los requisitos Must de [producto](../../product/mvp-requirements.md), aunque el caso sea P1 o P2. También se exigen migraciones desde cero, controles de CI, aceptación nativa y ausencia de hallazgos críticos o altos de autorización, aislamiento e integridad EA. Informar cualquier Should pendiente.

### Lista de control para futrob.com

Solo **PRO-01 a PRO-08** son aptos para producción en este plan. Usar sesiones anónimas nuevas, pocas lecturas y una competición pública previamente identificada. No enviar formularios, iniciar sesión, canjear enlaces, ejecutar búsquedas en EA, disparar jobs, enviar correos ni iniciar pagos. No usar cuentas demo, forzar fallos o modificar datos reales. Si falta una referencia publicada, marcar PRO-05 bloqueado.

| ID     | Comprobación                                                                                                      | Señal de éxito                                                |
| ------ | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| PRO-01 | Abrir [inicio](https://futrob.com/) en escritorio y teléfono y seguir ambos CTA                                   | Aparecen los formularios de registro y acceso                 |
| PRO-02 | Recorrer secciones y [precios](https://futrob.com/pricing)                                                        | Planes y enlaces coherentes, sin crear pedido                 |
| PRO-03 | Abrir términos, privacidad, reembolsos y página de baja                                                           | Páginas legibles y retorno sin enviar datos                   |
| PRO-04 | Entrar en [espacio privado](https://futrob.com/player) sin sesión                                                 | Solicita acceso y no hay información personal en la respuesta |
| PRO-05 | Abrir organización → competición → calendario → resultado → tabla o cuadro                                        | Mismo resultado vigente en las vistas correspondientes        |
| PRO-06 | Revisar robots, sitemap y metadatos de una sección publicada                                                      | Destinos públicos e indexables correctos                      |
| PRO-07 | Consultar en web `/api/v1/meta/ping` y `/api/auth/get-session`, en API `/v1/meta/health` y en auth `/meta/health` | Servicios correctos, base operativa y sesión anónima nula     |
| PRO-08 | Abrir una ruta inexistente de prueba y regresar                                                                   | HTTP 404 real y salida funcional                              |

El [workflow de salud](../../.github/workflows/health-check.yml) comprueba tres estados HTTP. En esta revisión el cron está comentado y se ejecuta manualmente. Faltan las comprobaciones de contenido, navegación y sesión de esta lista. No se cambia su programación aquí.

## Recorrido de referencia · E2E-01

Cubre AC-E2E-001. Preparar una base vacía migrada, proveedor EA controlado, buzón de ensayo y contextos independientes para organizador, capitanes A y B, jugador, tercero de otra organización y espectador sin sesión. Crear las entidades por flujos de producto. No partir de una competición ya publicada para acreditar este caso.

1. **Crear y volver a entrar.** Registrar al organizador, verificar el correo, terminar onboarding de organización y comprobar el inicio sin competición. Registrar los demás actores. Confirmar que el jugador sin membresías conserva su espacio.
2. **Configurar.** Crear una liga con dos partidos por cruce y marcador agregado. Guardar el borrador, salir y reabrirlo. Fijar victoria en 3 puntos, empate en 1 y derrota en 0. Comprobar que publicar antes del mínimo falla.
3. **Inscribir.** Aprobar dos equipos, asignar capitanes, aceptar una invitación de plantilla y vincular dos clubes EA distintos. Publicar, previsualizar y generar una jornada con un enfrentamiento y dos partidos oficiales. Releer el calendario desde ambos equipos.
4. **Sincronizar.** Servir cinco partidos dentro de la ventana entre esos clubes, otro fuera y otro con un rival distinto. Incluir dos marcadores parecidos con horas diferentes. Guardar referencias sintéticas, hora, localía y aportes esperados de cada jugador. Verificar cinco candidatos y cero contribuciones oficiales.
5. **Proponer.** A elige solo A 2–0 B y B 4–1 A. La vista previa, orientada a A, debe dar **A 3–4 B**. A no puede confirmar su propia propuesta. Antes de la respuesta de B no cambian tabla, estadísticas oficiales ni resultado público.
6. **Confirmar.** B revisa las dos referencias en otra sesión y confirma la versión vigente sin alertas. Comprobar una aprobación, B con 3 puntos y DG +1, A con 0 y DG −1. Solo se suman las actuaciones de los dos partidos elegidos. En una ejecución independiente con puntuación por partido, ambos equipos consiguen 3 puntos.
7. **Publicar y aislar.** Contrastar Match Center, clasificación, estadísticas individuales y de equipo, rankings aplicables, actividad y auditoría. Abrir el portal en incógnito. Confirmar resultado sin referencias privadas, motivos de disputa ni datos crudos. El tercero no puede operar ni leer el expediente privado.
8. **Repetir.** Reentregar el mismo job y la misma confirmación con su clave. Comparar conteos antes y después de resultados, aportes, consumos, eventos, notificaciones y entradas de auditoría. Cada acción lógica conserva su efecto original.
9. **Probar las salidas en copias independientes.** B rechaza y el operador devuelve a selección o aprueba con motivo. En otra, anular lo aprobado, comprobar retirada de aportes y enlace público, corregir y verificar solo la revisión vigente. En eliminación, comprobar además el avance del cuadro.

**Corrección del ejemplo de prueba.** AC-FIX-002 usa A 2–0 B y B 3–1 A. Esos marcadores suman 3–3, aunque el texto espera 3–4. Conservar ese par como caso de empate y usar B 4–1 A para probar la victoria de B en el agregado. No elegir ganador por seed. El criterio original queda intacto.

## Mapa de flujos

Los prefijos corresponden a la columna ID del [catálogo](./casos-e2e.csv). En las rutas abreviadas, O significa `/orgs/:orgId`, C significa `O/competitions/:competitionId` y P significa `/player/competitions/:competitionId`.

| Casos     | Entrada y recorrido que se debe cubrir                                                                                                    |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| AUT 01–06 | Registro, verificación y reenvío, login, recuperación, sesión caducada, salida y cambio de identidad entre pestañas                       |
| ONB 01–06 | `/onboarding` por jugador, organizador o invitación. Pausa y retorno desde club o competición de landing                                  |
| CTA 01–09 | Menú Cuenta, `/player/profile`, preferencias, contraseña, cambio de correo, sesiones, baja pública e interna, cancelación y anonimización |
| JUG 01–09 | `/player`, selector, búsqueda, datos de juego, clubes, partidos EA, detalle, estadísticas y equipo activo                                 |
| ORG 01–10 | `/orgs`, creación, perfil, escudo, miembros, roles, invitaciones, permisos, auditoría y aislamiento                                       |
| COM 01–11 | Índice de competiciones, `C/setup`, inscripciones, publicación, pausa, reanudación, cierre, archivo y borrado de borrador                 |
| INV 01–04 | `/invitations`, código, enlace individual y enlace compartido de inscripción. Distinguir acceso a torneo de crear un equipo               |
| EQU 01–07 | `O/teams`, `C/teams`, `C/team` y `P/team`, plantilla, roles, canje de invitaciones y club operativo                                       |
| FIX 01–08 | `C/fixture` y `C/bracket`, liga, copa, grupos y playoffs, calendario, edición, reemplazo, descansos y empates                             |
| SUI 01–05 | Suizo, cupo por plan, rondas, rivales únicos, retirada, cierre sin resultado y Buchholz                                                   |
| SCH 01–06 | Desde el encuentro, mover uno o ambos partidos, negociar, vencer, escalar y resolver con zonas IANA                                       |
| EA 01–07  | Actualizar o sincronizar, filtrar candidatos, conservar observaciones, degradación, salud y cuota automática                              |
| RES 01–10 | `C/encounters`, `C/matches`, `P/matches`, detalle, `C/disputes`, decisión, corrección y concurrencia                                      |
| EST 01–05 | Clasificación, estadísticas, rankings, rendimiento 0–100 y reconstrucción                                                                 |
| SAN 01–03 | Sanciones, efecto en puntos y plantilla, revocación y oficialización separada de derrota administrativa                                   |
| PUB 01–07 | `/:slug/:key`, secciones, resultados, cuadro, equipos, gráficas compartibles, visibilidad y caché                                         |
| NOT 01–05 | Inicio, Actividad, Pendientes, correo, enlace profundo, baja informativa y recuperación del envío                                         |
| PLA 01–04 | `O/settings/plan`, límites, solicitud manual, retirada y asignación desde `/admin/billing`                                                |
| PLS 01–04 | `/player/statistics`, Plus personal, beneficio del creador Pro o Liga, comparativas y cancelación                                         |
| PAG 01–07 | Compra web, rechazo, renovación, conciliación, baja, disputas y reembolsos en pasarelas de ensayo                                         |
| MOV 01–05 | Builds nativas, sesiones, enlaces, operación por rol, segundo plano y accesibilidad                                                       |
| CAL 01–04 | Estados de interfaz, idiomas, accesibilidad, fallos transitorios, rendimiento y navegación                                                |
| INT 01–05 | Contratos, transacciones, Cron, Queue, cola de errores y trazabilidad                                                                     |

### Vacíos que conviene cubrir primero

El [mapa actual](../../.agents/skills/verify-futrob/features/README.md) aporta recetas individuales. Priorizar el enlace entre ellas, especialmente onboarding de organizador e invitado, canjes con enlaces reales de ensayo, inicio e índice de organización, consola de equipos y miembros, reprogramación, clasificación tras publicar y operación nativa. Abrir la pantalla de un asistente no acredita las operaciones de sus enlaces.

El [PRD](../../product/prd.md) aplaza pagos automáticos y parte de la oferta personal. Los [criterios](../../product/acceptance-criteria.md), [planes](../../product/pricing-plans.md), [operación de pagos](../payments.md) y rutas actuales ya contemplan Player Plus y cobros opcionales. Comprobar configuración activa e inactiva sin asumir qué vende producción. Mantener fuera de la ruta crítica analíticas diferidas, perfiles públicos individuales, anuncios, evidencia adjunta de disputas deportivas, push y formatos futuros. Comprobar que no se ofrecen como activos.

## Preparación y ejecución

La [configuración del Worker](../../apps/web/cloudflare.config.ts) declara dos conjuntos de destinos. Confirmar el despliegue y el aislamiento de datos, buzones, R2, colas y pasarelas antes de usar staging. El nombre del dominio por sí solo no demuestra que sea seguro escribir.

| Uso                     | Web                          | API de producto                     | Auth                              |
| ----------------------- | ---------------------------- | ----------------------------------- | --------------------------------- |
| Lecturas públicas       | `https://futrob.com`         | `https://api.futrob.com/v1`         | `https://auth.futrob.com`         |
| Ensayo si está aislado  | `https://staging.futrob.com` | `https://api.staging.futrob.com/v1` | `https://auth.staging.futrob.com` |
| Desarrollo local propio | `http://localhost:3000`      | `http://localhost:8787/v1`          | `http://localhost:8788`           |

La matriz usa **W** para web responsive, **N** para nativo iOS y Android e **I** para comprobaciones de integración. Las letras indican cobertura objetivo. Dividir cada fila por variante, rol y cliente antes de ejecutarla. Una lectura de API, una prueba de persistencia o una pantalla simulada no acreditan un recorrido de usuario.

- **Limpio.** Ejecutar E2E-01 en una base migrada exclusiva y sin seed de producto. Usar identidades sintéticas y un identificador de ejecución distinto por escenario. La API y auth deben apuntar a la misma base aislada.
- **Aislado.** Antes de migrar o sembrar, confirmar la propiedad del destino de `DATABASE_URL` en ambas apps y de `TEST_DATABASE_URL` para integración, sin imprimir sus valores. No usar Postgres compartido, Neon de desarrollo, Railway ni otra copia de trabajo. Preparar dos organizaciones, dos competiciones en una de ellas y dos equipos rivales. Restaurar una copia limpia entre variantes incompatibles.
- **Datos disponibles.** Usar el [seed demo](../../apps/api/scripts/seed-demo/README.md) para atajos de regresión. `nuevo`, `onb-org-pausado` y `onb-invitacion` cubren destinos. `jugador-solo`, `jugador-sin-club` y `multi-rol` cubren contexto. `org-free`, `org-pro`, `org-liga`, `staff` y `superadmin` cubren límites. En Clausura 26 buscar candidatos y disputa en J4, confirmaciones en J5 y reprogramaciones en J6–7. Verificar los rivales de cada cruce antes de elegir sus capitanes. Los usuarios demo ya están verificados, por lo que AUT-01 y AUT-02 necesitan altas nuevas.
- **EA.** El servidor de `npm run demo:ea -w @futrob/api` reenvía clubes desconocidos a EA real. Restringir la salida externa en CI y usar solo datos conocidos o un proveedor controlado sin reenvío. Preparar aparte observaciones incompletas, desconexión, correlación ambigua y caída. Reservar EA-07 para una consulta autorizada de bajo volumen desde la API de ensayo.
- **Sandbox.** Usar `BILLING_MODE=test`, compradores y comercios de prueba, destinos de correo controlados y datos de tarjeta de ensayo del proveedor. Ejecutar cada país habilitado en Stripe, Paddle o Culqi, más la ruta manual. Stripe y Paddle reciben avisos firmados. Culqi se concilia por consulta. Verificar baja al fin del periodo o inmediata según el proveedor y el estado. Nunca generar cargos, reembolsos ni comunicaciones reales.
- **Reloj y red.** Inyectar `ClockPort` en las pruebas de frontera. En E2E usar datos próximos a vencer o vencidos y observar el evento real. No simular que cambiar la hora del navegador cambia el reloj de la API. Separar reentregas deliberadas de negocio de reintentos automáticos de una prueba fallida.
- **Limpieza.** Cerrar sesiones de prueba, restaurar preferencias y concesiones, retirar datos temporales solo del entorno propio y preservar evidencia saneada. Descartar la base efímera si se probó una transición irreversible. No resetear el entorno por defecto.

### Quién puede hacer qué

En ORG-10 usar las [políticas por rol](../../apps/api/src/adapters/authorization/contextual-role-permissions.ts) y [EffectiveAccess](../../packages/shared-kernel/src/authorization.port.ts). Registrar por separado actor, ámbito, permiso, decisión esperada y observada. Probar por navegación, enlace directo y petición normal del cliente de ensayo. Para cada permiso comprobar un titular y un actor sin autorización. Si se puede delegar, conceder, recargar, revocar y repetir con la pantalla abierta. Comparar decisión individual y por lote. Verificar el estado final desde el titular.

| Actor de ensayo                                     | Control positivo                                                 | Control negativo                                                                                  |
| --------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Anónimo y espectador autenticado                    | Portal o catálogo según sesión                                   | Sin expedientes, administración, auditoría ni campos privados                                     |
| Jugador solo, miembro mínimo y jugador de plantilla | Datos propios y lectura contextual concedida                     | Sin estadísticas privadas de otro actor, sin gestionar plantillas por pertenecer a la competición |
| Capitán y subcapitán                                | Equipo propio, invitación de jugadores y negociación con permiso | Sin actuar por el rival ni autoconfirmar. Subcapitán sin gestión de roles no entrega capitanía    |
| Staff de competición                                | Operación del torneo asignado                                    | Aprobación y resolución de disputas requieren concesión específica. Probar otro torneo            |
| Staff de organización                               | Operación transversal autorizada y consulta del plan             | Sin asignación de planes ni privilegios automáticos de plataforma                                 |
| Organizador                                         | Perfil, publicación, delegación y solicitud de plan              | Sin operar otra organización ni asignarse un plan                                                 |
| Superusuario                                        | Salud, asignaciones y disputas de pago                           | Repetir como organizador ordinario y comprobar denegación                                         |
| Multirrol                                           | Organizador en A y capitán en B                                  | Sin heredar permisos de A al cambiar a B                                                          |

**Inventario para parametrizar ORG-10.** Las 41 claves de la revisión se agrupan por función. Donde no exista una acción pública, cubrir la decisión en integración y dejar constancia de esa limitación.

| Área         | Permisos                                                                                                                                                                                                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Organización | `organizations.read`, `organizations.update`, `organizations.memberships.read`, `organizations.memberships.manage`, `organizations.invitations.manage`, `organizations.audit.read`                                                                                             |
| Autorización | `authorization.grants.manage`, `authorization.roles.manage`, `authorization.audit.read`, `authorization.superusers.manage`                                                                                                                                                     |
| Competición  | `competitions.read`, `competitions.update`, `competitions.publish`, `competitions.participants.read`, `competitions.participants.manage`, `competitions.invitations.manage`, `competitions.memberships.manage`, `competitions.sanctions.read`, `competitions.sanctions.manage` |
| Equipos      | `teams.read`, `teams.create`, `teams.update`, `teams.roster.read`, `teams.roster.manage`, `teams.roster.roles.manage`, `teams.roster.invitations.manage`, `teams.external-club.read`, `teams.external-club.manage`                                                             |
| Calendario   | `encounters.read`, `encounters.schedule.manage`, `encounters.reschedule.request`, `encounters.reschedule.resolve`                                                                                                                                                              |
| Resultados   | `encounters.official-selection.propose`, `encounters.official-selection.resolve`, `encounters.results.approve`                                                                                                                                                                 |
| Estadísticas | `statistics.read-own`, `statistics.read`                                                                                                                                                                                                                                       |
| Planes       | `billing.read`, `billing.entitlements.read`, `billing.plans.assign`, `billing.plans.request`                                                                                                                                                                                   |

### Notificaciones y estados transversales

Para NOT-03 provocar una vez cada hecho y repetir su entrega. Contrastar la audiencia con el plan, preferencias y [reglas del correo transaccional](../adr/0031-transactional-email-provider-and-outbox.md). Verificar por separado evento, actividad web, correo en cola, recepción y destino del enlace con y sin sesión.

| Evento                                   | A quién comprobar                                | Cuándo deja de ser accionable                      |
| ---------------------------------------- | ------------------------------------------------ | -------------------------------------------------- |
| Invitación, postulación y decisión       | Invitado, postulante y operador correspondiente  | Canje, rechazo, revocación o vencimiento           |
| Partido próximo y candidatos disponibles | Participantes habilitados y representantes       | Cambio de horario, selección o cierre según evento |
| Reprogramación y contrapropuesta         | Rival y organizador según aprobaciones           | Aceptación, rechazo o escalada al operador         |
| Selección, disputa y resolución          | Rival, equipos implicados y operador de revisión | Respuesta, vencimiento, devolución o aprobación    |
| Sanción y revocación                     | Operador y equipo afectado                       | Historial informativo, enlace a la vista permitida |

En listados y formularios probar carga, vacío inicial, filtro sin resultados, error recuperable, denegación, éxito, doble envío y regreso. Probar lectura con sesión vencida y permiso retirado. Diferenciar 401, 402 por plan, 403 por autorización, 404 cuando se protege existencia y 409 por conflicto según contrato. No mostrar controles que el actor no pueda usar.

Ejecutar Chromium en escritorio y teléfono, después WebKit y Firefox para acceso, formularios, portal y navegación. Incluir 360, 390, 768 y 1280 px, ES/EN, teclado, foco, zoom y movimiento reducido según [diseño](../../design.md). Validar por separado iOS y Android nativos en instalaciones limpias. Una ruta web móvil no acredita una build nativa. La compra y la imposición o revocación de sanciones se realizan en web. En nativo verificar lectura, acceso y navegación correspondientes.

## Automatización disponible

Se inicializó [e2e.com](https://e2e.com/docs) con `npx e2e init` en modo web sin proveedor de IA. La [configuración](../../e2e.config.ts) ejecuta Chromium en español, zona horaria de Lima, sin reintentos. Requiere Node 24.8+ y las dependencias del repositorio. Ejecutar desde la raíz.

```bash
npm run e2e:install
npm run test:e2e
npm run test:e2e -- --grep PRO-04
```

El destino predeterminado es **staging.futrob.com**. La suite pública solo lee datos y no envía formularios. Producción queda fuera de los destinos del runner.

| Suite                                                                      | Casos y variantes web                                                                                                                                                                                                                        | Cuándo se incluye                     |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| [Acceso](../../tests/public/access.e2e.ts)                                 | PRO-01 a 1280 y 390 px, PRO-04 redirección de una visita anónima a /player y recarga                                                                                                                                                         | Siempre                               |
| [Servicios](../../tests/public/health.e2e.ts)                              | PRO-07 ping del BFF, sesión nula, salud de API con Postgres y auth                                                                                                                                                                           | Siempre                               |
| [Portal](../../tests/portal/league.e2e.ts)                                 | PRO-05 organización, portada, calendario, resultado 3–1, diferencia de goles y puntos                                                                                                                                                        | Solo con `FUTROB_E2E_LEAGUE`          |
| [Registro, acceso y configuración](../../tests/isolated/onboarding.e2e.ts) | AUT-01 validación, enlaces legales, alta y correo duplicado. AUT-03 y AUT-05 error de acceso, sesión, salida y reingreso. ONB-01 jugador sin EA, ONB-02 organizador y membresía. COM-01 borrador y recarga, COM-08 bloqueo sin participantes | Solo local con escrituras autorizadas |

### Ejecución local con datos desechables

Para ejecutar las cuatro pruebas públicas y las tres de onboarding sin preparar una base, usar `npm run test:e2e:onboarding`. Emplea el mismo lanzador y los mismos requisitos que E2E-01. La liga pública opcional se prepara solo en la variante manual siguiente.

1. Preparar un Postgres vacío exclusivo para esta ejecución. Verificar que `DATABASE_URL` tanto de API como de auth señala a esa base y que la web usa ambas instancias locales. Configurar `AUTH_EMAIL_DELIVERY=log` en auth, sin credenciales de correo real. No usar los valores compartidos que puede heredar un worktree.
2. Aplicar `npm run migrate -w @futrob/api` únicamente en esa base. Iniciar web, API y auth con `npm run dev` o [verify-futrob](../../.agents/skills/verify-futrob/SKILL.md) en los puertos 3000, 8787 y 8788. El runner no inicia los servicios ni comprueba por sí mismo adónde apunta Postgres.
3. Ejecutar `FUTROB_E2E_ALLOW_WRITES=1 npm run test:e2e:local`. Incluye las cuatro comprobaciones públicas y tres pruebas de registro. Crea usuarios sintéticos, una organización y un borrador. Descartar la base exclusiva tras verificar los resultados.
4. Para añadir PRO-05 antes de descartar la base, usar una liga publicada de dos equipos con un único encuentro oficial ganado 3–1 por el local. Se puede preparar con un actor local registrado y la [CLI](../../apps/cli/README.md) mediante `e2e-golden-path`, `fixture-current` y `result-administrative` con `--kind manual_result --slot1 3-1`. Pasar la ruta pública exacta en el entorno del comando. En staging usar únicamente una liga de ensayo ya publicada que cumpla esas condiciones.

```bash
FUTROB_E2E_ALLOW_WRITES=1 FUTROB_E2E_LEAGUE=/organizacion/competicion npm run test:e2e:local
```

Los reportes locales quedan en `.e2e/<destino>/`. Definir `FUTROB_E2E_EVIDENCE` con un directorio propio por ejecución para conservar capturas y árboles de accesibilidad en los puntos indicados. Revisar los artefactos antes de compartirlos. Las credenciales de ensayo se generan por ejecución. Los controles de tipos y las reglas de pruebas incluyen los archivos E2E.

### E2E-01 desde cero

El [lanzador](../../scripts/test-e2e-series.sh) requiere Bash, Docker Compose, `lsof`, Chromium y las variables locales de desarrollo descritas en [AGENTS.md](../../AGENTS.md). Dejar libres los puertos 3000, 8787, 8788 y 8790. No iniciar los servidores manualmente. Ejecutar un modo a la vez.

```bash
npm run test:e2e:series
FUTROB_E2E_SCORING=independent_matches FUTROB_E2E_INTEGRATIONS=1 npm run test:e2e:series
```

Cada ejecución levanta su propio Postgres en loopback, aplica migraciones, inicia web, API y auth locales, comprueba su salud y elimina el proyecto de Compose al salir. Los enlaces de verificación proceden del adaptador local de correo. El simulador de EA sirve siete partidos por HTTP. La suite no necesita cuentas externas. El lanzador imprime la carpeta de evidencia. Los informes de error pueden contener datos de ensayo y deben mantenerse locales.

El [recorrido](../../tests/series/competition.e2e.ts) combina Chromium, sesiones independientes del SDK a través del BFF y la sesión Bearer del organizador en la API para preparar y operar la liga. El lanzador conserva la credencial efectiva del BFF y genera una distinta para los trabajos locales. Solo el cliente de sincronización usa esta última. El navegador interviene en la invitación y en la consulta pública. Los capitanes proponen y confirman mediante el SDK. Antes de aprobar, la tabla y los perfiles deben estar vacíos. Tras aprobar 2–0 y 1–4, el visitante suma tres puntos. El local recibe cero por marcador agregado o tres por partidos independientes. La anulación retira el resultado. Una resolución posterior con 2–0 y 1–3 deja un punto por equipo en agregado o tres por equipo en el otro modo. La repetición de la primera anulación no afecta la segunda revisión.

### Alcance de los 30 P0

| Casos                                                 | Comprobación disponible                                                                                                                                                                                                                                           | Pendiente para cerrar todas las variantes                                                                                                     |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| PRO-01, PRO-04, PRO-05, PRO-07                        | Chromium, servicios y liga 3–1 opcional. E2E-01 también consulta la clasificación pública sin sesión.                                                                                                                                                             | Repetir el recorrido público sobre una liga publicada y conocida en cada destino.                                                             |
| AUT-01, AUT-02, AUT-03, AUT-05                        | Alta, acceso, salida, reingreso, reenvío, enlace usado y persistencia. Se simula un 503 en la lectura de sesión y se recupera el acceso con Reintentar. Revocación remota desde otra sesión y recarga. Integración con Postgres para expiración.                  | Entrega de correo, caducidad natural y caída del servicio de auth completo.                                                                   |
| ONB-01, ONB-02, ONB-03                                | Jugador y organizador web. Invitación dirigida, rechazo de otra cuenta y del destinatario sin verificar, verificación y canje. Cuenta de juego por SDK.                                                                                                           | Completar cada variante de asociación de club, reanudación y enlaces en ambos clientes.                                                       |
| ORG-07, ORG-09                                        | Acceso de staff antes, durante y después de delegar. Lectura y edición cruzadas denegadas con relectura del borrador de la otra organización. Denegación a jugador sin permiso.                                                                                   | Matriz completa de recursos y perfiles, incluidas dos competiciones del mismo organizador.                                                    |
| COM-01, COM-08, EQU-02, FIX-01                        | Bloqueo con cero y un equipo, aprobación de dos, vínculo con club e inscripción. Republicación y edición denegadas. Vista previa de ida y vuelta, generación de ida, repetición y conflicto con la misma versión.                                                 | Otros formatos, sustitución de vínculo y recorrido visual por rol.                                                                            |
| E2E-01, EA-02, RES-02, RES-03, RES-08, RES-10, PUB-01 | Cinco candidatos válidos, dos descartes, repetición de sincronización y comandos, pérdida simulada de la respuesta de propuesta con relectura y repetición por clave, autoconfirmación denegada, acuerdo, disputa, anulación, corrección, estadísticas y archivo. | EA real autorizado, desconexión completa, variantes de disputa, combinaciones de visibilidad y recorrido visual completo de los capitanes.    |
| RES-06, PAG-02, PAG-03                                | Con `FUTROB_E2E_INTEGRATIONS=1` se ejecutan aparte la exclusión concurrente de referencias en Postgres y pruebas de pagos con adaptador simulado. El rechazo o la respuesta perdida no conceden acceso ni duplican cobros locales.                                | Checkout y abandono en sandbox, retorno antes del webhook, conciliación de una creación remota incierta y repetición en cada pasarela activa. |
| MOV-01, MOV-03                                        | Protocolo manual en Expo Go con dos cuentas. Revisar la propuesta en iOS, confirmar, refrescar Android, reabrir ambos procesos, revocar las sesiones desde web y comprobar el retorno al acceso.                                                                  | Instalación limpia de builds de distribución, roles invertidos, alta, salida y recuperación sin conexión en ambos sistemas.                   |
| INT-01                                                | Sesión con cookie, Bearer, rechazo anónimo, recursos de onboarding y OpenAPI en Node por ambas rutas. Cobertura HTTP con la opción de integraciones.                                                                                                              | Paridad de todos los recursos afectados y contraste del despliegue de cada servicio.                                                          |

Mantener los resultados de integración, Expo Go y el proveedor simulado separados de los recorridos web y pruebas de distribución. El CSV conserva el estado inicial para poder reutilizarlo.

**Aprovechar el repositorio.** Para la web local seguir [verify-futrob](../../.agents/skills/verify-futrob/SKILL.md) y su comprobación de servicios. La [CLI](../../apps/cli/README.md) permite contrastar con `e2e-golden-path`, `comp-show`, `fixture-current`, `standings`, `audit-list`, `sanction-list` y `my-stats` en el entorno propio. El recorrido de CLI acaba al generar el fixture. Los comandos con datos simulados solo prueban su capa. Mantener verificación de [cobertura HTTP](../../apps/api/src/http/contract/route-coverage.test.ts), OpenAPI, SDK, integración Postgres y [Worker, Cron y cola](../operations/job-queue-dlq.md) separada de E2E. Comprobar `/api/v1` del BFF, `/v1` de Node y el alias temporal de Node solo mientras permanezca publicado.

## Registro y decisión de salida

Copiar el CSV por ejecución y desdoblar variantes en filas con sufijo de cliente, rol y conjunto de datos. Conservar el original como catálogo. Usar **Pendiente**, **Aprobado**, **Fallido**, **Bloqueado** o **No aplica** con motivo. Un caso con variante obligatoria sin ejecutar queda pendiente o bloqueado. No sumar saltos como éxitos.

Guardar en `.agents/skills/verify-futrob/evidence/<run-id>/<caso>/<variante>/` la revisión, entorno, fecha UTC, versión de app, navegador o dispositivo, rol, datos sintéticos y pasos. Adjuntar captura y árbol de accesibilidad de acción y resultado, segunda lectura tras mutaciones y, para CLI, comando saneado, salida y código de salida. Excluir credenciales, cookies, enlaces de canje, correos, pagos y payloads privados. Ante un fallo enlazar incidencia, paso exacto, esperado, observado y evidencia. Adjuntar antes y después si es visual.

El informe final debe separar lo observado en producción, web aislada, builds nativas, integraciones y proveedores reales. Informar casos aprobados sobre aplicables, bloqueos por requisito, primera divergencia y decisión de salida. Si solo funcionó el proveedor simulado, la integración real sigue pendiente.
