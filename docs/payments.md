# Suscripciones web de Futrob

La organización tiene una suscripción mensual. El organizador la gestiona en **Plan y uso**. Cada jugador gestiona su propio Player Plus en **Mis estadísticas**. La app móvil admite [suscripciones personales mensuales y anuales con RevenueCat](../apps/mobile/release/revenuecat.md). Las pasarelas y precios descritos a continuación corresponden a la web. El país que declara el comprador sirve para elegir la pasarela. No acredita su residencia fiscal ni la elegibilidad del vendedor.

## Puesta en marcha

1. Crea la cuenta comercial, completa la verificación y registra el banco en cada proveedor elegido. Configura la moneda de liquidación, el calendario de retiros, los impuestos, los recibos y los avisos de impago en esos paneles. En Perú, comprueba la aceptación de tu entidad antes de activar el proveedor. Que el comprador esté en EE. UU. no permite abrir una cuenta Stripe peruana.
2. Ejecuta `npm run migrate -w @futrob/api` en tu base de prueba. Comprueba que `schema_migrations` incluya `0080_billing_payments.sql`, `0081_billing_disputes.sql`, `0082_billing_dispute_provider_status.sql` y `0083_player_plus_orders.sql`. El registro distingue por nombre completo la migración de pagos de `0080_fixture_encounter_keyset.sql` y `0080_player_plus_preferences.sql`. Despliega API y web compatibles antes de habilitar cobros. Usa bases y cuentas independientes para pruebas y producción. Las claves privadas se configuran exclusivamente en el servidor API.
3. Crea precios mensuales sin prueba gratuita, cupones, pago inicial distinto ni cantidades variables. Pro cuesta USD 9 y Liga USD 29. Para vender Player Plus, crea un precio adicional de USD 3 y configura `STRIPE_PRICE_PLAYER_PLUS_MONTHLY`, `PADDLE_PRICE_PLAYER_PLUS_MONTHLY` o `CULQI_PRICE_PLAYER_PLUS_MONTHLY` según corresponda. Sin ese precio, la pasarela solo vende planes de organización. Conserva el precio mientras haya pedidos abiertos. Usa los identificadores de **precio** para Stripe y Paddle, y de **plan** para Culqi. Mantén los importes alineados con `MONTHLY_PRICE_USD`. Stripe y Paddle muestran el importe definitivo en su checkout. Culqi valida importe, moneda e intervalo antes de registrar la tarjeta. El [plan de Culqi](https://docs.culqi.com/es/documentacion/pagos-online/recurrencia/suscripciones/plan/) debe informar `initial_cycles` con `count: 0`, `has_initial_charge: false` y `amount: 0`. Si falta esa información se rechaza la compra.
4. Configura `WEB_BASE_URL`, `BILLING_MODE=test` y las variables de [apps/api/.env.example](../apps/api/.env.example). Reinicia la API. Elige una de las siguientes configuraciones.

| Cobertura           | Valor de BILLING_ROUTES                     |
| ------------------- | ------------------------------------------- |
| Solo Perú con Culqi | `{"PE":"culqi"}`                            |
| Paddle para todos   | `{"*":"paddle"}`                            |
| Stripe para todos   | `{"*":"stripe"}`                            |
| Tres proveedores    | `{"PE":"culqi","US":"stripe","*":"paddle"}` |

Se busca primero el código de país en mayúsculas y luego el comodín. La pantalla propone PE y permite editarlo. Un país sin ruta conserva la solicitud manual. No hay reintento de cobro en otra pasarela.

### Pausa de ventas

Antes de vaciar las rutas, reúne todas las pasarelas de `BILLING_ROUTES` y las que ya figuran en `BILLING_LEGACY_PROVIDERS`. Guarda la lista completa, sin duplicados y separada por comas, en `BILLING_LEGACY_PROVIDERS`. Aplica ese cambio junto con `BILLING_ROUTES={}`. Por ejemplo, si vendías con Stripe y Culqi y ya mantenías Paddle, usa `BILLING_LEGACY_PROVIDERS=stripe,culqi,paddle`.

Conserva las credenciales, los precios y los webhooks de esas pasarelas aunque el último pedido se haya cerrado. Todavía pueden llegar disputas y reembolsos. Si falta la pasarela, la API responde `401` al aviso y el caso queda fuera de la cola. Omitir `BILLING_ROUTES` desactiva toda la integración, incluida la conciliación.

## Configuración de las pasarelas

- [Stripe](https://docs.stripe.com/billing/subscriptions/checkout). Activa Checkout para suscripciones y Customer Portal con recibos, cambio de tarjeta y cancelación al final del periodo. Impide cambios de plan entre Player Plus y los planes de organización. Limita los cambios de organización a Pro y Liga. El alta requiere un cobro positivo. Si Stripe liquida una renovación con saldo a favor, Futrob comprueba la reducción del crédito por el total de la factura y registra cero como importe cobrado. Envía `checkout.session.completed`, `checkout.session.expired`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid` e `invoice.payment_failed` a `https://<api>/api/v1/billing/webhooks/stripe`. Guarda el secreto de firma del endpoint.
- [Paddle Billing](https://developer.paddle.com/). Aprueba el dominio y configura el enlace de pago predeterminado para recibir una URL con `_ptxn`. La web abre esa transacción con Paddle.js. Configura token público, clave de servidor con permisos para transacciones, lectura y cancelación de suscripciones, y el secreto de notificaciones. Suscribe eventos de transacción y suscripción a `https://<api>/api/v1/billing/webhooks/paddle`. Si Paddle liquida una renovación con saldo a favor, Futrob comprueba que la transacción sea una renovación (`subscription_recurring`) y que el crédito aplicado cubra su total, y registra cero como importe cobrado. El alta sigue exigiendo un cobro positivo. Al cancelar en Plan y uso se consulta la suscripción de la organización en Paddle. Si está activa, se cancela al final del periodo pagado. Si hay una renovación impaga, se solicita la cancelación inmediata para detener los reintentos. Se vuelve a consultar el estado antes de confirmar el resultado. El titular puede consultar facturas y gestionar su método de pago desde el enlace de Paddle enviado a su correo. Futrob nunca emite sesiones generales de cliente de Paddle.
- [Culqi](https://apidocs.culqi.com/). Habilita Checkout v4, tarjetas, pagos recurrentes y USD. Usa planes mensuales con intervalo 3 y cantidad 1. El SDK tokeniza la tarjeta. Futrob envía el token de un uso, los datos de facturación y la aceptación al servidor. Verifica el cargo en el último periodo mediante la API de recurrencias. No necesita webhook entrante. La cancelación por API es inmediata. Comprueba las exigencias de autenticación 3DS de tu comercio antes de activar este canal. No se implementa un desafío 3DS adicional ni emisión de comprobantes electrónicos SUNAT.

## Operación

Para Player Plus, el BFF usa `POST /api/v1/players/me/plan` con las mismas acciones de pago que para organizaciones. Player Plus cuesta USD 3 al mes sin periodo de prueba. Solo un checkout explícito puede iniciar una suscripción de pago. El titular debe resolver pedidos web pendientes y cancelar las renovaciones web antes de borrar su cuenta. El borrado no cancela una suscripción de tienda. Los expedientes personales se vinculan al pedido sin atribuirle actividad de una organización.

El pedido web y la [reserva de tienda](../apps/mobile/release/revenuecat.md) comparten un bloqueo por jugador. El móvil envía `reserve`, `renew` o `release` a `PUT /api/v1/players/me/plan/store`. La API consulta RevenueCat antes de tomar el bloqueo. Dentro de la transacción comprueba otra vez el cliente de tienda, la reserva y los derechos locales. Cada liberación incrementa la versión de la reserva del jugador en la misma transacción. Si esa versión cambia durante la consulta a RevenueCat, el servidor devuelve 409 sin crear un pedido ni llamar a la pasarela. Así se descarta una respuesta Free anterior a una restauración, incluso cuando la reserva se abrió y cerró durante la consulta. Si el móvil pierde la respuesta, puede recuperar la reserva con el mismo `attemptId` de esa cuenta. Un intento distinto recibe 409 mientras exista una reserva vigente o un pedido abierto. La reserva caduca a los 30 minutos de la última renovación. Su caducidad no prueba que el pago haya fallado. Antes de repetir un pago pendiente, confirma el resultado en la tienda y comprueba el estado en Futrob.

Para organizaciones, la ruta web y el BFF usan `POST /api/v1/organizations/{organizationId}/billing/payments`. El cuerpo discriminado admite `status`, `checkout`, `refresh`, `portal` y `cancel`. El navegador no decide el precio. Si un superusuario asignó a mano un plan activo, solo se venden los planes superiores: comprar el mismo o uno menor responde 409. Los retornos del checkout no otorgan permisos. Se valida la firma del cuerpo original de Stripe y Paddle con cinco minutos de tolerancia. Conserva el reloj del servidor sincronizado y publica los webhooks sin modificar el cuerpo.

La API Node consulta la cola cada 15 segundos. Las notificaciones válidas adelantan la comprobación. Un pedido pendiente se vuelve a consultar a los 45 segundos durante los primeros 15 minutos y luego cada 30 minutos. Las suscripciones activas se comprueban cada seis horas. **Verificar pago** permite consultar antes. Mantén al menos una instancia activa. La fecha pagada limita el acceso a siete días adicionales aunque el proveedor deje de responder. El impago inicial nunca concede acceso. Una cancelación efectiva lo retira sin borrar competiciones.

El historial muestra los últimos 24 cobros observados. En la API v1, `recentChanges[].changedByActorId` reserva `system:billing` para cambios automáticos. El registro de auditoría conserva el actor nulo y el identificador de sistema no corresponde a una cuenta de usuario. El proveedor es la fuente contable para liquidaciones, comisiones, devoluciones, disputas, facturas y periodos omitidos durante una caída prolongada. Las devoluciones y contracargos requieren revisión manual y, cuando corresponda, cancelar la suscripción en el proveedor. Los cambios automáticos se auditan con actor nulo.

## Disputas y reembolsos

Desde **Planes y solicitudes** entra en **Disputas y reembolsos** (`/admin/billing/disputes`). Solo un superusuario puede consultar, exportar o enviar pruebas mediante el BFF. La cola prioriza las disputas abiertas y muestra una alerta cuando quedan hasta 72 horas. Mantén activos los avisos de las pasarelas y revisa sus paneles a diario, incluso cuando Futrob no indique un vencimiento.

### Configuración por proveedor

- **Stripe**. Añade `charge.dispute.created`, `charge.dispute.updated`, `charge.dispute.closed`, `refund.created`, `refund.updated` y `refund.failed` al webhook anterior. Futrob fija la versión `2025-09-30.clover` en las peticiones a la API de Stripe para poder consultar los pagos de cada factura. La integración consulta el intento de pago o el cargo para recuperar 3DS cuando esté disponible. Requiere lectura de esos recursos y de disputas, además de escritura de disputas para enviar una respuesta. Comprueba las reglas de autenticación de tu cuenta.
- **Paddle**. Suscribe `adjustment.created` y `adjustment.updated`. Los avisos de contracargo, el contracargo y su reversión se agrupan por transacción. Coordina la defensa con Paddle. Registra un cierre manual con el identificador de transacción y la misma referencia si Paddle comunica el resultado por otra vía.
- **Culqi**. Registra el caso manualmente con su identificador, el identificador de cargo que aparece en el recibo, el importe en unidades menores, la moneda, el motivo y la fecha límite local. Usa los mismos identificadores para registrar el resultado. Sigue las instrucciones y el plazo que comunique Culqi.

### Preparar una respuesta

1. Coteja el caso con el proveedor. Si falta el vínculo al recibo, revisa la conciliación. Los eventos firmados pueden llegar antes del cobro. Un vínculo ambiguo o un importe incompatible impide adjuntar las pruebas del pedido.
2. Revisa el texto en inglés, las fechas UTC y las cantidades en unidades menores. La cuenta que inició la compra y la actividad de la organización por sí solas no acreditan la identidad del titular. Las sincronizaciones incluyen tareas automáticas. Para un cobro desconocido, comprueba autenticación y uso de la cuenta. Para cancelaciones, verifica cuándo se pidió la baja y su fecha efectiva. Ante una devolución, aporta el comprobante y evita duplicarla.
3. Añade notas verificables del contacto con el cliente. Las notas forman parte de la respuesta. Omite datos de terceros, tarjetas, secretos e información irrelevante. Puedes descargar el PDF, revisar los caracteres y presentarlo por el canal del proveedor. El SHA-256 corresponde al texto fuente.
4. Gestiona las consultas preliminares (`warning_needs_response`), las apelaciones (`appeal_needs_response`) y los casos históricos sin estado verificado en el panel de Stripe. Si el webhook comunica una apelación pendiente, la cola vuelve a mostrar el plazo aunque ya se haya enviado la primera respuesta. Para una disputa firmada en estado `needs_response` con recibo y consentimiento, revisa el texto completo y confirma el envío definitivo. Se remite el texto en `evidence[uncategorized_text]`. Futrob verifica la huella, consulta el estado remoto, el importe, el cargo y el plazo, y usa una clave de idempotencia por disputa. Ante una respuesta incierta revisa primero el panel. Si hay pruebas previamente cargadas, devoluciones que cubren el cobro completo, más de 19 000 caracteres o necesitas adjuntos, usa el panel de Stripe.
5. Comprueba el resultado con la pasarela. Registrar una devolución en Futrob solo documenta una operación ya realizada. Usa el identificador de devolución del proveedor para evitar duplicados. Las devoluciones parciales y las anotaciones manuales aparecen en el expediente. Para Stripe solo se suman reembolsos confirmados por webhook firmado en estado `succeeded`. Si falta la confirmación, coteja el registro manual con el panel de Stripe antes de aprobar una respuesta. Antes de presentar pruebas, comprueba qué parte del cobro se disputa y cuánto se ha devuelto. Las decisiones, los plazos y la aceptación de las pruebas dependen del proveedor y del emisor.

### Consentimiento, correo y conservación

El checkout exige un correo de cuenta verificado y la aceptación explícita del cobro recurrente. Guarda el texto aceptado, la versión legal, el precio ofrecido, la cuenta, el país declarado, el navegador y, en Cloudflare Workers, la IP de conexión. Al modificar las condiciones actualiza `CHECKOUT_VERSION` y el texto de `CHECKOUT_CONSENT` juntos. La web toma `LEGAL_UPDATED_ON` de esa misma versión. Despliega la API y la web de forma coordinada para que coincidan al aceptar el pago. Conserva las versiones publicadas. No se reconstruyen aceptaciones históricas.

Configura `RESEND_API_KEY` y `EMAIL_FROM` con un dominio verificado. La API encola confirmaciones de cobro, recordatorios 72 horas antes de la renovación prevista, avisos de impago y de cancelación. Sin remitente los mensajes quedan pendientes. Antes de cada envío se comprueba que el titular aún tenga la misma dirección verificada y que no haya empezado el borrado de su cuenta. De lo contrario se descarta ese aviso, conservando la prueba original. Con `BILLING_TRACK_DELIVERY=true` y permiso de lectura de correos, se consulta el último evento de Resend durante hasta 48 horas. Una aceptación de envío no demuestra entrega ni lectura. Vigila los fallos definitivos en `billing_communications` con `accepted_at IS NULL AND next_attempt IS NULL AND NOT obsolete`.

Las tablas de pruebas rechazan cambios ordinarios y registran las consultas, descargas y solicitudes de envío, con una copia del texto aprobado. Restringe el acceso a PostgreSQL y protege copias y PDF exportados. La limpieza diaria con la facturación configurada elimina los datos identificativos del expediente tras 540 días desde el cierre, excepto casos abiertos o en revisión. Conserva los registros financieros. Revisa ese plazo, los textos legales y el tratamiento de datos con asesoría local antes de publicar.

### Incidencias

Vigila `billing.reconciliation.failed` y las reservas que no salieron de creación.

```sql
SELECT id, organization_id, actor_id, provider, phase, created_at, check_at
FROM billing_orders
WHERE (phase = 'creating' AND created_at < now() - interval '5 minutes')
   OR (phase IN ('pending','active','past_due') AND check_at < now() - interval '5 minutes');
```

Si la pasarela responde 401, 403 o 429 al crear el checkout, no procesó la petición: la reserva se cierra sola y se puede volver a intentar. Un 401 o 403 repetido indica credenciales o permisos mal configurados.

Una interrupción entre la creación remota y el guardado local conserva la reserva. Antes de reintentar, busca el identificador del pedido en los metadatos del proveedor. Con la organización, precio y cuenta verificados, recupera el identificador de sesión Stripe o transacción Paddle en `checkout_id`, o los identificadores de cliente y suscripción de Culqi en `customer_id` y `subscription_id`. Cambia únicamente esa reserva de `creating` a `pending` con `check_at=now()`. Si el proveedor confirma que no existe ninguna operación cobrable, se puede cerrar la reserva con `phase='closed'`. Nunca marques el plan pagado manualmente para resolver una respuesta ambigua.

### Reversión después de activar Player Plus

Conserva la migración `0083` y al menos una instancia de la API que concilie tanto pedidos personales como de organización. El conciliador anterior reserva el lote durante dos minutos y luego falla al leer el `organization_id` nulo de un pedido personal. Esto retrasa también los pedidos de organización del mismo lote.

1. Aplica la [pausa de ventas](#pausa-de-ventas) en la API compatible. Comprueba que `BILLING_LEGACY_PROVIDERS` incluya tanto las pasarelas de las rutas anteriores como las que ya estaban en la lista, incluso si solo tienen pedidos cerrados.
2. Revierte la web por separado si es necesario. Si debes revertir la API, usa una versión que conserve la facturación de Player Plus. Retira las réplicas incompatibles de la cola antes de activar pedidos personales, incluso durante un despliegue gradual. Quitarles el tráfico HTTP no detiene su conciliador.
3. Si una réplica antigua ya reservó un lote, retírala y deja que venza la reserva. Comprueba que la API compatible procese ambos tipos de pedido y que cese `billing.reconciliation.failed`. Restablece las rutas de venta cuando la web y la API vuelvan a ser compatibles.

Para verificar la versión candidata, apunta `TEST_DATABASE_URL` a PostgreSQL aislado y ejecuta `npm run test -- --run --project api payments.postgres.integration.test.ts -t "while sales are paused"`. Confirma que pasen las dos pruebas con Stripe simulado.

- El conciliador cierra en una sola pasada dos sesiones vencidas, una de Player Plus y otra de Pro.
- Un aviso firmado de disputa por un pedido cerrado de Player Plus recibe `204`. El superusuario ve el caso abierto en **Disputas y reembolsos** con la referencia del recibo original.

### Validación antes de producción

Prueba cada ruta con las credenciales de prueba de tu comercio. Verifica compra aprobada, rechazo inicial, abandono, cancelación, renovación, impago, recuperación, permisos de staff y facturas. Repite una notificación y comprueba que existe un solo cobro por referencia. Simula además una disputa, un reembolso, una notificación duplicada y un aviso fuera de orden. Verifica el rechazo de accesos sin permisos, el PDF y la entrega del correo con cuentas de prueba. Comprueba también la política de privacidad, el consentimiento recurrente, la configuración tributaria y el banco de destino. Solo entonces cambia a `BILLING_MODE=live` en producción con HTTPS, los precios reales y las credenciales correspondientes.
