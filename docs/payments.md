# Suscripciones web de Futrob

La organización tiene una suscripción mensual. El organizador la gestiona en **Plan y uso**. La app móvil solo consulta los permisos. El país que declara el comprador sirve para elegir la pasarela. No acredita su residencia fiscal ni la elegibilidad del vendedor.

## Puesta en marcha

1. Crea la cuenta comercial, completa la verificación y registra el banco en cada proveedor elegido. Configura la moneda de liquidación, el calendario de retiros, los impuestos, los recibos y los avisos de impago en esos paneles. En Perú, comprueba la aceptación de tu entidad antes de activar el proveedor. Que el comprador esté en EE. UU. no permite abrir una cuenta Stripe peruana.
2. Aplica la migración 0080 con `npm run migrate -w @futrob/api` en tu base de prueba. Despliega API y web compatibles antes de habilitar cobros. Usa bases y cuentas independientes para pruebas y producción. Las claves privadas se configuran exclusivamente en el servidor API.
3. Crea dos precios mensuales sin prueba gratuita, cupones, pago inicial distinto ni cantidades variables. Pro cuesta USD 9 y Liga USD 29. Usa los identificadores de **precio** para Stripe y Paddle, y de **plan** para Culqi. Mantén los importes alineados con `MONTHLY_PRICE_USD`. Stripe y Paddle muestran el importe definitivo en su checkout. Culqi valida importe, moneda e intervalo antes de registrar la tarjeta.
4. Configura `WEB_BASE_URL`, `BILLING_MODE=test` y las variables de [apps/api/.env.example](../apps/api/.env.example). Reinicia la API. Elige una de las siguientes configuraciones.

| Cobertura           | Valor de BILLING_ROUTES                     |
| ------------------- | ------------------------------------------- |
| Solo Perú con Culqi | `{"PE":"culqi"}`                            |
| Paddle para todos   | `{"*":"paddle"}`                            |
| Stripe para todos   | `{"*":"stripe"}`                            |
| Tres proveedores    | `{"PE":"culqi","US":"stripe","*":"paddle"}` |

Se busca primero el código de país en mayúsculas y luego el comodín. La pantalla propone PE y permite editarlo. Un país sin ruta conserva la solicitud manual. Omitir la variable desactiva toda la integración, incluida la conciliación. Para suspender solo ventas nuevas configura `BILLING_ROUTES={}` y lista los proveedores anteriores separados por comas en `BILLING_LEGACY_PROVIDERS`. Conserva esas claves mientras haya pedidos abiertos. No hay reintento de cobro en otra pasarela.

## Configuración de las pasarelas

- [Stripe](https://docs.stripe.com/billing/subscriptions/checkout). Activa Checkout para suscripciones y Customer Portal con recibos, cambio de tarjeta y cancelación al final del periodo. Restringe los cambios a los dos precios autorizados. Envía `checkout.session.completed`, `checkout.session.expired`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid` e `invoice.payment_failed` a `https://<api>/api/v1/billing/webhooks/stripe`. Guarda el secreto de firma del endpoint.
- [Paddle Billing](https://developer.paddle.com/). Aprueba el dominio y configura el enlace de pago predeterminado para recibir una URL con `_ptxn`. La web abre esa transacción con Paddle.js. Configura token público, clave de servidor con permisos para transacciones, lectura de suscripciones y creación de sesiones del portal, y el secreto de notificaciones. Suscribe eventos de transacción y suscripción a `https://<api>/api/v1/billing/webhooks/paddle`. El portal permite consultar facturas y gestionar la suscripción.
- [Culqi](https://apidocs.culqi.com/). Habilita Checkout v4, tarjetas, pagos recurrentes y USD. Usa planes mensuales con intervalo 3 y cantidad 1. El SDK tokeniza la tarjeta. Futrob envía el token de un uso, los datos de facturación y la aceptación al servidor. Verifica el cargo en el último periodo mediante la API de recurrencias. No necesita webhook entrante. La cancelación por API es inmediata. Comprueba las exigencias de autenticación 3DS de tu comercio antes de activar este canal. No se implementa un desafío 3DS adicional ni emisión de comprobantes electrónicos SUNAT.

## Operación

La ruta web y el BFF usan `POST /api/v1/organizations/{organizationId}/billing/payments`. El cuerpo discriminado admite `status`, `checkout`, `refresh`, `portal` y `cancel`. El navegador no decide el precio. Los retornos del checkout no otorgan permisos. Se valida la firma del cuerpo original de Stripe y Paddle con cinco minutos de tolerancia. Conserva el reloj del servidor sincronizado y publica los webhooks sin modificar el cuerpo.

La API Node consulta la cola cada 15 segundos. Las notificaciones válidas adelantan la comprobación. Un pedido pendiente se vuelve a consultar a los 45 segundos durante los primeros 15 minutos y luego cada 30 minutos. Las suscripciones activas se comprueban cada seis horas. **Verificar pago** permite consultar antes. Mantén al menos una instancia activa. La fecha pagada limita el acceso a siete días adicionales aunque el proveedor deje de responder. El impago inicial nunca concede acceso. Una cancelación efectiva lo retira sin borrar competiciones.

El historial muestra los últimos 24 cobros observados. El proveedor es la fuente contable para liquidaciones, comisiones, devoluciones, disputas, facturas y periodos omitidos durante una caída prolongada. Las devoluciones y contracargos requieren revisión manual y, cuando corresponda, cancelar la suscripción en el proveedor. Los cambios automáticos se auditan con actor nulo.

### Incidencias

Vigila `billing.reconciliation.failed` y las reservas que no salieron de creación.

```sql
SELECT id, organization_id, provider, phase, created_at, check_at
FROM billing_orders
WHERE (phase = 'creating' AND created_at < now() - interval '5 minutes')
   OR (phase IN ('pending','active','past_due') AND check_at < now() - interval '5 minutes');
```

Una interrupción entre la creación remota y el guardado local conserva la reserva. Antes de reintentar, busca el identificador del pedido en los metadatos del proveedor. Con la organización, precio y cuenta verificados, recupera el identificador de sesión Stripe o transacción Paddle en `checkout_id`, o los identificadores de cliente y suscripción de Culqi en `customer_id` y `subscription_id`. Cambia únicamente esa reserva de `creating` a `pending` con `check_at=now()`. Si el proveedor confirma que no existe ninguna operación cobrable, se puede cerrar la reserva con `phase='closed'`. Nunca marques el plan pagado manualmente para resolver una respuesta ambigua.

### Validación antes de producción

Prueba cada ruta con las credenciales de prueba de tu comercio. Verifica compra aprobada, rechazo inicial, abandono, cancelación, renovación, impago, recuperación, permisos de staff y facturas. Repite una notificación y comprueba que existe un solo cobro por referencia. Comprueba también la política de privacidad, el consentimiento recurrente, la configuración tributaria y el banco de destino. Solo entonces cambia a `BILLING_MODE=live` en producción con HTTPS, los precios reales y las credenciales correspondientes.
