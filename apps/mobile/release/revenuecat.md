# Player Plus en iOS y Android

Futrob Web vende Player Plus mensual por USD 3. Las pasarelas web y sus recibos siguen siendo mensuales. Los precios base aprobados para la app son USD 3 al mes y USD 30 al año. La app muestra el importe localizado informado por la tienda. Ambos periodos dan el mismo permiso. El plan de organización y el beneficio del creador mantienen sus propias reglas.

Para firma, enlaces y distribución, sigue la [guía de Release](README.md).

## 1. Instalar en el monorepo

Desde la raíz, para reproducir la [instalación nativa](https://www.revenuecat.com/docs/getting-started/installation/reactnative) con React Native 0.86.2, usa las versiones fijadas en el lockfile.

```sh
npm install -w @futrob/mobile --save-exact react-native-purchases@11.1.1 react-native-purchases-ui@11.1.1
```

En un checkout ya actualizado basta con instalar las dependencias del proyecto. Genera una compilación nativa nueva con Expo. Expo Go y una actualización de JavaScript sobre una app antigua no sirven para validar un pago.

## 2. Preparar el catálogo y la gestión

1. En RevenueCat, reutiliza el entitlement `futrob_player_plus`. Vincula solo las dos suscripciones de cada tienda. Retira cualquier asociación de `lifetime` a este permiso. No modifiques compras históricas sin revisarlas.
2. En App Store Connect, configura dos suscripciones autorrenovables del mismo nivel en un grupo. En Play Console, usa planes base mensual y anual para la suscripción de jugador. Importa los productos en RevenueCat con sus credenciales de tienda. Aprueba precios, países e idiomas antes de vender.
3. Crea la [oferta](https://www.revenuecat.com/docs/offerings/overview) `player_plus` con los paquetes predefinidos de la tabla. Cada paquete debe resolver el producto de la plataforma del comprador. Mantén un único paquete por periodo.
4. Para activar una pantalla alojada en RevenueCat, asocia y publica un [paywall nativo](https://www.revenuecat.com/docs/tools/paywalls/displaying-paywalls) para esa oferta. Incluye precio y periodo completos, renovación, cierre, restauración y enlaces de condiciones y privacidad en español e inglés. Comprueba que se puede continuar en Free.
5. Configura [Customer Center](https://www.revenuecat.com/docs/tools/customer-center/customer-center-react-native) con ayuda, cancelación, gestión y restauración. Revisa la [política de restauración](https://www.revenuecat.com/docs/projects/restore-behavior) y conserva las compras en la cuenta original para evitar transferencias entre jugadores. Documenta el procedimiento de soporte para una cuenta eliminada con una compra vigente.

| Producto de Test Store | Paquete de RevenueCat | Periodo | Precio base |
| ---------------------- | --------------------- | ------- | ----------- |
| `player_plus_monthly`  | `$rc_monthly`         | P1M     | USD 3       |
| `player_plus_yearly`   | `$rc_annual`          | P1Y     | USD 30      |

La [oferta de Futrob](https://app.revenuecat.com/projects/e92257c4/product-catalog/offerings/ofrngc241b276cd)
contiene ambos productos de Test Store. Los dos están asociados al
[permiso de jugador](https://app.revenuecat.com/projects/e92257c4/product-catalog/entitlements/entl49d8535eed).
El catálogo histórico `default` sigue separado. Si falta `player_plus` la compra se bloquea.
En Test Store el precio queda fijado al crear el producto. Para cambiarlo, crea otro producto,
asócialo al permiso y sustituye el producto en el paquete de la oferta.

La pantalla de Futrob muestra los precios de los paquetes, renovación, términos, privacidad
y restauración. Antes de cobrar, vuelve a comprobar el producto, periodo y precio con el SDK.
Para usar el diseño alojado en RevenueCat, primero publícalo y valídalo con los dos paquetes.
Después establece `native_paywall` en los metadatos de la oferta como booleano `true`.
Quita el indicador para volver a la pantalla de Futrob antes de despublicar el diseño.
Las ofertas mixtas usan la selección de Futrob y excluyen compras vitalicias.

## 3. Separar los entornos

Configura primero Postgres y la API. Aplica las migraciones [0096](../../api/migrations/0096_player_store_customer.sql), [0097](../../api/migrations/0097_player_store_checkout.sql) y [0098](../../api/migrations/0098_player_store_release_version.sql) por el proceso de despliegue del entorno. Publica la API y el BFF antes de distribuir la app que utiliza reservas. Las versiones móviles anteriores no reservan el pago. Para desarrollo utiliza una base privada con `DATABASE_URL` comprobada. Nunca ejecutes la migración local sobre una base compartida.

| Destino                                                                          | App móvil, clave pública                                                              | API, solo en el servidor                                                               |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| [Test Store](https://www.revenuecat.com/docs/test-and-launch/sandbox/test-store) | `EXPO_PUBLIC_REVENUECAT_TEST_API_KEY` en `apps/mobile/.env.local`, solo en desarrollo | `REVENUECAT_ENVIRONMENT=sandbox`, `REVENUECAT_API_KEY` del proyecto de pruebas         |
| Sandbox de Apple o Google                                                        | `EXPO_PUBLIC_REVENUECAT_IOS_API_KEY` o `EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY`       | `REVENUECAT_ENVIRONMENT=sandbox` y clave privada REST v1 del proyecto                  |
| Tienda de producción                                                             | Clave pública por plataforma, prefijo `appl_` o `goog_`                               | `REVENUECAT_ENVIRONMENT=production` y clave privada REST v1 del proyecto de producción |

Para sandbox establece `WEB_BASE_URL` y el origen web de la app en localhost, 127.0.0.1 o https://staging.futrob.com. En Test Store local también se admite la clave pública de prueba en el servidor. No incluyas claves privadas en Expo ni claves de prueba en perfiles de distribución. Con la clave móvil vacía se mantiene el modo de consulta. Con la API sin configurar la tienda devuelve 503.

Para preparar iOS en un Mac con Xcode y CocoaPods, una vez configurados los orígenes de API y auth de la copia aislada, ejecuta desde la raíz lo siguiente.

```sh
cd apps/mobile
../../node_modules/.bin/expo run:ios
```

## 4. Integrar en una pantalla

El ejemplo completo reutiliza la [acción de compra](../src/modules/player-insights/player-store-actions.tsx) y el [controlador del SDK](../src/modules/player-insights/player-store.ts). Móntalo dentro de los proveedores de sesión y consultas de la app. El ejemplo consulta el plan aun sin club y oculta la compra durante la carga, ante error o con acceso patrocinado.

```tsx
import { usePlayerPlusAccess } from "@/modules/player-insights/player-plus-data";
import { storeKey } from "@/modules/player-insights/player-store";
import { PlayerStoreActions } from "@/modules/player-insights/player-store-actions";

export function PlayerSubscription() {
  const enabled = Boolean(storeKey());
  const { free, personal, pausedStore } = usePlayerPlusAccess(undefined, enabled);
  const manage = Boolean(personal || pausedStore);
  if (!enabled || (!free && !manage)) return null;
  return <PlayerStoreActions manage={manage} />;
}
```

La aplicación ya monta estas acciones en Perfil y en la vista previa de Player Plus. No agregues otro proveedor de compras ni configures el SDK al arrancar.

1. Al pulsar una acción, `client.billing.openPlayerStore()` envía el Bearer a `POST /api/v1/players/me/plan/store`. La API deriva la cuenta y entrega un [identificador opaco](https://www.revenuecat.com/docs/customers/identifying-customers). El cliente no elige el titular.
2. El controlador usa `configure` o `logIn`, lee `getCustomerInfo()` y consulta `entitlements.active.futrob_player_plus`. Al cambiar la sesión retira el listener y cierra la sesión de compras. Las respuestas de la sesión previa se descartan.
3. Al comprar un paquete o abrir el paywall, la app reserva el pago. El jugador puede restaurar con `restorePurchases` o administrar una compra vigente con `presentCustomerCenter`.
4. El [adaptador de la API](../../api/src/adapters/billing/revenuecat.ts) consulta [Subscribers REST v1](https://www.revenuecat.com/docs/api-v1) y verifica vigencia, entorno, gracia y reembolso. La aplicación solo concede análisis cuando el plan de Futrob está activo. La verificación es bajo demanda, sin depender de un webhook. Supervisa la latencia y los límites de RevenueCat. Si falla, se bloquea la compra y no se concede acceso nuevo.

### Reserva y recuperación

- Tras consultar `getOfferings()`, la app conserva en SecureStore un UUID por intento y jugador. Envía `client.billing.playerStoreCheckout({ action: "reserve", attemptId })` antes de ejecutar `purchasePackage` o `presentPaywall`.
- Si se pierde la respuesta de reserva, el reintento usa el mismo UUID incluso con `canPurchase: false`. La API vuelve a validar permisos y reserva. Antes de permitir el pago, el móvil retira el UUID para evitar repetir el cobro.
- La reserva dura 30 minutos y se renueva cada cinco. Al pulsar Comprar en el paywall se vuelve a comprobar. Una reserva perdida produce `resume(false)`.
- Una cancelación confirmada libera la reserva. Si el pago se completó, está pendiente o el resultado es incierto, se conserva hasta su vencimiento. Consulta el estado o restaura la compra antes de volver a intentar el pago.

## 5. Verificar antes de publicar

Usa dos jugadores de QA aislados. Reserva la cuenta que entregarás a Apple exclusivamente para la [comprobación final](#entregar-a-apple-una-cuenta-free). Abre Perfil → Player Plus → Qué incluye Player Plus → Ver suscripciones. Cancela, simula un fallo y compra un mes. Comprueba el análisis, la renovación, el cierre de sesión y la restauración con el mismo jugador. Compra un año con el segundo. Revisa Perfil → Gestionar suscripción, la baja al final del periodo, la caducidad y el reembolso. Comprueba la denegación con el otro jugador y con una sesión revocada. Repite el recorrido con el paywall publicado y el sandbox de cada tienda. No autorices la venta con evidencias de Test Store únicamente.

### Pruebas cruzadas con web y cuenta

1. Con una renovación activa, abre «Eliminar cuenta». Verifica el aviso de cobro y los enlaces de App Store y Google Play incluso al cambiar de plataforma. Puedes iniciar el borrado sin cancelar la renovación. El plazo de 30 días es independiente del ciclo de cobro. Durante el plazo se deshabilitan nuevas compras y se puede cancelar el borrado. Al anonimizar se elimina el vínculo local con la tienda. Consulta [ADR-0030](../../../docs/adr/0030-account-deletion-by-anonymization.md).
2. Comprueba también el caso inverso. Una suscripción de tienda vigente o con renovación pendiente bloquea una compra nueva en web y móvil. Durante una pausa con reanudación automática, el jugador pierde el acceso de tienda al terminar el periodo pagado. Comprueba que Perfil sigue mostrando «Gestionar suscripción» en Free y que abre la [gestión de Google Play](https://developer.android.com/google/play/billing/subscriptions) si la renovación corresponde a esa tienda. Si el proveedor no identifica la tienda, se abre Customer Center. Verifica que el checkout web devuelve 409 sin crear un pedido y que, al vencer definitivamente la suscripción, se puede volver a comprar. Un pedido web abierto o el derecho personal o de creador bloquean otra compra desde la app. Borrar la cuenta de Futrob no cancela la renovación en Apple o Google.
3. Con el paywall abierto, intenta comprar en web con el mismo jugador. Comprueba el 409 y la ausencia de un pedido. Cancela el paywall, inicia la compra en web y verifica que el móvil no abre la tienda. Repite con la app suspendida más de 30 minutos y un pedido web nuevo antes de reanudar el paywall.
4. Comprueba la restauración desde el paywall y desde «Restaurar compras». Con una cuenta Free que puede comprar, ambos recorridos usan una reserva. Una restauración directa libera su reserva incluso si falla. Si la web ya estaba consultando el estado cuando el móvil libera la reserva, debe recibir 409 sin abrir la pasarela de pago. Una consulta nueva debe reflejar el estado actual.

### Cuenta de App Review

El [perfil de distribución](../eas.json) usa la API de producción, pero Apple revisa ese binario con compras de sandbox. La API de producción las rechaza por defecto. `REVENUECAT_APP_REVIEW_ACTOR_ID` autoriza a una sola cuenta a activar Player Plus con ellas.

| Cuenta en producción     | Compras que cuentan                                        |
| ------------------------ | ---------------------------------------------------------- |
| La autorizada            | Reales y sandbox de App Store. Una real vigente va primero |
| Todas las demás          | Solo reales. Un recibo de sandbox no da acceso             |
| Todas, sin esta variable | Solo reales                                                |

- El servidor compara la variable con el `ActorId` de la sesión autenticada. La app no puede solicitar la excepción. El campo `sandbox` de la respuesta solo informa del entorno que se aplica a esa cuenta.
- Se mantienen las comprobaciones de permiso, vigencia, gracia, reembolso y renovación, y las reservas de compra.
- La variable admite un único identificador. La API no arranca si contiene una lista o un comodín, o si `REVENUECAT_ENVIRONMENT=sandbox`.
- Usa una cuenta exclusiva para la revisión, sin suscripción real, y solo en iOS. No autorices la cuenta de un cliente.
- Si la cuenta tiene una suscripción real vigente o con renovación pendiente, la API responde `sandbox: false` y bloquea otra compra en web y móvil. El bloqueo también se aplica a las suscripciones canceladas hasta que termine el periodo pagado.
- El acceso requiere que RevenueCat confirme el derecho `futrob_player_plus`. Si lo vincula a una compra sandbox reembolsada y también existe una suscripción real, el bloqueo de compra se mantiene. Revisa el derecho en RevenueCat antes de continuar.

#### Separar QA de App Review

Usa dos cuentas de Futrob distintas en producción. **QA** realiza las compras y restauraciones. **App Review** debe llegar a Apple en Free. Las [suscripciones de TestFlight](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testing-subscriptions-and-in-app-purchases-in-testflight) pueden renovarse después de la prueba. Con Plus activo, Perfil muestra «Gestionar suscripción» y oculta el selector.

1. Crea ambas cuentas con correos verificados y completa el registro. No les asignes Plus ni beneficios de organización. Para App Review usa una cuenta nueva, sin historial de compras. Para la comprobación final utiliza otro dispositivo con una cuenta de tienda que no haya participado en las compras de QA.
2. Para cada cuenta, obtén su `actors.id` con una consulta de solo lectura. Abre Perfil → Player Plus → Qué incluye Player Plus → Ver suscripciones y cierra el selector sin comprar ni restaurar. Así se crea su App User ID de RevenueCat. Consulta `billing_player_plus_preferences.store_customer_id` para ese actor. Comprueba que las cuentas tienen identificadores distintos.
3. Mantén `REVENUECAT_ENVIRONMENT=production`. La API recibe un solo `ActorId` en `REVENUECAT_APP_REVIEW_ACTOR_ID`. En RevenueCat, usa [Sandbox Testing Access](https://www.revenuecat.com/docs/projects/sandbox-access) con **Allowed App User IDs only** y el App User ID correspondiente. Conserva las autorizaciones ajenas a esta prueba.

#### Validar compras con QA

1. Autoriza el App User ID de QA en RevenueCat. Configura la API con el `ActorId` de QA y despliega.
2. Instala el candidato desde TestFlight. Con QA, comprueba la compra, la activación de Player Plus y el acceso al análisis. Valida también la restauración con esa misma cuenta de QA y su cuenta de tienda. Si ya muestra «Gestionar suscripción», volver a iniciar sesión solo demuestra que el plan persiste. Registra la prueba de «Restaurar compras» por separado y déjala pendiente si no pudiste ejecutarla.
3. Conserva el resultado de QA y cierra sesión. Nunca entregues a Apple las credenciales de QA.

#### Entregar a Apple una cuenta Free

1. Autoriza el App User ID de **App Review** en RevenueCat. **Sustituye** el `ActorId` de QA por el de App Review en `REVENUECAT_APP_REVIEW_ACTOR_ID` y despliega antes del envío.
2. Mientras el derecho de prueba de QA siga vigente en RevenueCat, comprueba que la API de Futrob devuelve Free para QA tras el cambio. Retira de RevenueCat el permiso temporal de QA. Si la compra ya caducó, repite el control con una cuenta de prueba sin autorización en la API y una compra sandbox vigente.
3. Con el mismo binario candidato y la cuenta final de App Review, confirma en Perfil que el plan es Free. Abre **Player Plus → Qué incluye Player Plus → Ver suscripciones**. Comprueba que aparecen los planes mensual y anual con sus precios. **Cierra el selector sin comprar ni restaurar.**
4. Vuelve a comprobar que la cuenta sigue en Free y que el selector puede abrirse de nuevo. Al cerrarlo, comprueba que la tienda de Futrob devuelve `sandbox: true`, `active: false` y `canPurchase: true` para esa cuenta. Si aparece «Gestionar suscripción», existe una reserva pendiente o falla alguna comprobación, detén el envío. Si hubo una compra accidental, prepara otra cuenta limpia y repite la autorización y las comprobaciones finales.
5. Introduce solo las credenciales de la cuenta final en los campos de inicio de sesión de App Review. Incluye la ruta al selector en las notas de revisión. No guardes credenciales en el repositorio. Mantén ambas autorizaciones de esa cuenta hasta que Apple termine la revisión.

Al finalizar, elimina la variable de la API, despliega y retira el permiso temporal de RevenueCat. El acceso de prueba desaparece en la siguiente consulta del plan. Repite la comprobación con una cuenta Free antes de cada envío.

Las pruebas automatizadas simulan RevenueCat. Conserva evidencias separadas de la activación y restauración de QA, la denegación a la cuenta sin autorización y el selector disponible en Free para Apple, sin credenciales ni identificadores personales.
