# Plan y uso, upsell y precios

Plan de la organización (Gratis, Pro, Liga) con sus límites y cupo de sync, los estados de upsell cuando el plan no incluye una acción (HTTP 402) y la página pública de precios. ADR-0025.

## Sub-features

- Página «Plan y uso» con franja interactiva, detalle por cupo, formatos incluidos, cambios de plan y acceso personal a Player Plus en Pro y Liga.
- Upsell 402: segunda competición activa en Gratis, staff por encima del cupo, ranking de rendimiento fuera del plan.
- Precios públicos en `/#precios` y `/pricing`, con el plan personal de Player Plus debajo de los planes de organización.
- «Solicitar plan»: el organizador pide Pro o Liga (solicitud manual, sin pago) y puede retirarla.
- El panel de superusuario `/admin/billing` reúne la cola de solicitudes, la asignación por ID y la gestión de Player Plus. Cada cambio requiere motivo y confirmación. La asignación auditada también está disponible por API/CLI. La API devuelve 403 a otros roles.

## How to get to it (user POV)

- Sidebar de organización → «Plan y uso» (requiere organizer o staff).
- Crear una segunda competición en una organización Gratis → alerta con «Ver plan y uso».
- Competición → «Ranking de rendimiento» en Gratis → vacío «El ranking de rendimiento es de Pro y Liga».
- Cabecera → «Precios» abre `/#precios`. «Ver precios» al final de la landing y «Precios» en el pie abren `/pricing`.
- Alerta de upsell → «Ver plan y uso» → «Comparar y solicitar plan» → «Solicitar Pro» o «Solicitar Liga» cuando hay solicitudes manuales.
- Superusuario → menú de cuenta → «Planes y solicitudes» (`/admin/billing`) → «Organizaciones» o «Player Plus». Sin permiso, comprobar que el menú omite el enlace y la ruta directa muestra acceso denegado sin consultar la cola.

## Driving it with verify-futrob

1. Registrarse como organizador y crear la organización (onboarding organizador).
2. Abrir «Plan y uso» y comprobar el plan efectivo, su estado y los tres indicadores. Elegir «Competiciones activas», «Staff» y «Sincronizaciones con EA este mes». El detalle cambia y se cierra al volver a elegir el indicador. Comprobar las barras solo para límites finitos y el reinicio mensual. Abrir los formatos, los grupos plegables y la comparativa completa, luego volver desde «Ver planes» y, en Pro o Liga, «Ver mi acceso a Player Plus». Con staff de organización comprobar «Comparar planes» sin acciones de solicitud. Un miembro sin `billing.read` ve «No puedes ver el plan».
3. Intentar «Crear competición» por segunda vez: snapshot de la alerta warning y su enlace.
4. En una base aislada con solicitudes manuales, pulsar «Comparar y solicitar plan» y «Solicitar Pro». Capturar «Solicitud pendiente». Como superusuario, abrir `/admin/billing`, buscar la organización, filtrar por Pro y abrir «Asignar». Revisar otro plan y comprobar el aviso de solicitud pendiente. Volver con «Editar», elegir Pro, verificar el motivo y confirmar. Comprobar que la fila desaparece. También se puede asignar por ID o con `npm run cli -- org-plan-assign <orgId> pro --reason "verify" --actor <superuser>`.
5. Recargar «Plan y uso»: leer `Pro`, `Activo` y la fila en «Cambios de plan».
6. Para el cupo agotado, abrir «Plan y uso» con `org-free` del seed aislado. `npm run cli -- billing-smoke --actor <organizador> --superuser <superusuario>` crea otra organización y termina en Pro.
7. Solo en una base aislada, consultar una cuenta de prueba en «Player Plus». Revisar la activación, volver a editar el motivo y comprobar que aún no se guardó nada. Confirmar, volver a consultar y comprobar el estado y el historial. Repetir con la cancelación.

### Acceso a Administración

- `/admin/billing`, `/admin/billing/disputes` y `/admin/provider-health` comparten el guard de `apps/web/src/routes/_app/admin.tsx`. Abrir cada URL directamente con una cuenta sin permiso. Comprobar «No tienes acceso a este panel», el enlace «Volver al espacio personal» y que no se piden la cola, los casos ni la salud del proveedor.
- Como superusuario, recorrer las tres pantallas. Los permisos se comprueban antes de la primera lectura y no se repiten mientras siguen vigentes en caché.
- Cambiar de cuenta en otra pestaña con una de estas pantallas abierta. Verificar que ninguna consulta administrativa se repite hasta confirmar que la nueva cuenta es de superusuario. El contenido anterior desaparece antes de resolver los permisos de la nueva cuenta.
- Sin sesión, la ruta lleva a `/login` y conserva el destino. `/admin` no tiene pantalla propia y responde 404.

### Salud del proveedor EA

- Como superusuario, abrir «Salud del proveedor» en el menú de cuenta y comprobar la lectura de `/api/v1/game-data/providers/ea-clubs/health`. Comparar el marcador, los conteos y las horas con la respuesta.
- Desplegar «Caché» y las tres filas de «Diagnóstico». Pulsar «Actualizar» y comprobar que se conservan los desplegables. Revisar el ancho móvil y el botón por su nombre accesible.
- Con respuestas controladas, verificar el periodo vacío, solo caché, datos antiguos servidos y circuito abierto. Un fallo de actualización conserva el último resumen con una advertencia. Un 403 retira el resumen.

### Disputas y reembolsos

- Desde «Planes y solicitudes», abrir «Disputas y reembolsos» y volver. Comprobar también `/admin/billing/disputes` sin permiso. La ruta debe denegar el acceso sin pedir casos.
- Buscar por ID, recibo y motivo. Filtrar por proveedor y estado, limpiar filtros y cambiar de página. Comprobar que las abiertas sin respuesta que vencen en las próximas 72 horas aparecen primero y que las vencidas o con pruebas enviadas quedan fuera del grupo.
- Usar una base aislada y una pasarela de prueba o interceptar los comandos de disputas en una sesión de prueba. Abrir un expediente, guardar una nota, descargar el PDF y revisar el texto actualizado. Comprobar que «Volver» invalida la autorización y que solo se envía el expediente aprobado. Nunca enviar pruebas reales durante la verificación.
- Probar el registro de disputa y de reembolso confirmado con un recibo de prueba. Revisar, editar y comprobar que solo la confirmación registra el importe en unidades menores. Una devolución se consulta en el expediente asociado cuando existe, no como una disputa nueva.

## Gotchas

- En `/pricing`, cada plan de organización tiene su región (`Gratis`, `Pro`, `Liga`) y dirige a `/signup`. Pro y Liga incluyen la sincronización automática con EA. Las analíticas de competición y la personalización del portal llevan «Próximamente».
- «Obtener Player Plus» lleva a `/player/statistics?plus=manage`. Sin sesión, comprobar el registro y el retorno a `/onboarding/review?intent=player-plus` al cambiar a inicio de sesión. Completar el perfil de jugador y verificar el destino.
- Con una cuenta nueva en una base aislada, verificar que no aparece una prueba gratuita y que registrarse no otorga acceso ni inicia un pago. El creador que sigue organizando en Pro o Liga puede activar el beneficio incluido.
- Sin acceso ni pedido, comprobar «Datos de ejemplo» en «Mis estadísticas». Cambiar las cuatro métricas de «Rendimiento», seleccionar una posición en el campo y otra en la lista. Verificar que ambas selecciones se reflejan en los dos controles y que no se piden datos con `includeInsights=true`. Tras activar el acceso, comprobar que la demostración desaparece.
- Debajo de la demostración, abrir «Obtener Player Plus» y cerrar sin pagar. Al reabrir, comprobar que la aceptación sigue desmarcada. Con un pago pendiente, «Gestionar» permite retomarlo sin ofrecer otra compra. Comprobar el diálogo en escritorio y la hoja inferior en móvil. Con acceso incluido se debe poder desactivar el beneficio sin cancelar una suscripción personal.
- En Player Plus y en Plan y uso, buscar un país sin tildes y probar una búsqueda sin resultados. Escribir o cerrar con Escape debe conservar el país y la aceptación. Elegir otro país debe consultar el código de dos letras, actualizar la pasarela y desmarcar el consentimiento. Sin pasarela, comprobar que se puede volver al país anterior y que la solicitud manual solo aparece en la organización si está permitida.
- Comprobar el aviso si falta pasarela. Solo en modo de prueba y con correo verificado, aceptar el cobro de USD 3/mes, completar el checkout, verificar el recibo y cancelar desde Mis estadísticas. Comprobar que otra cuenta no ve ni gestiona el pedido.
- El superusuario debe existir como actor (`INITIAL_SUPERUSER_ACTOR_ID`) en el mismo Postgres.
- Los jobs de sync encolados por la ruta interna no se ejecutan solos; el smoke no llama a EA.
- En un enfrentamiento con fuente EA, verificar también el aviso de cupo agotado y «Ver plan y uso». Para encolar desde «Sincronizar con EA» se necesita `JOB_QUEUE`. Ver [Match Center](./results-match-center.md).
