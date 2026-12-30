# Futrob — Planes y entitlements

**Estado:** Facturación manual por defecto y [suscripciones web opcionales](../docs/payments.md). **Decisión:** [ADR-0025](/docs/adr/0025-billing-plans-and-entitlements.md).
**Reemplaza:** DEC-050 en [open-decisions](/product/open-decisions.md). **Cubre:** FR-17, AC-ANA-001.

## Planes de organización

| Entitlement                       | Gratis (`free`)           | Pro (`pro`)                               | Liga (`league`)                             |
| --------------------------------- | ------------------------- | ----------------------------------------- | ------------------------------------------- |
| Competiciones activas             | 1                         | 5                                         | Ilimitadas                                  |
| Equipos por competición           | 12                        | 32                                        | Ilimitados                                  |
| Formatos                          | Liga, eliminación directa | Todos los del MVP, sistema suizo incluido | Todos, sistema suizo incluido               |
| Sync con el proveedor (jobs/mes)  | 60                        | 600 + sync automático                     | 5000 de uso justo, prioritario              |
| Staff por organización            | 2                         | 10                                        | Ilimitado                                   |
| Ranking de rendimiento 0–100      | No                        | Sí                                        | Sí                                          |
| Analíticas premium equipo/jugador | No                        | Sí _(v1.1 · Próximamente)_                | Sí _(v1.1 · Próximamente)_                  |
| Analítica de organizador          | No                        | Básica _(v1.1 · Próximamente)_            | Completa _(v1.1 · Próximamente)_            |
| Portal público                    | Marca Futrob              | Logo y colores _(v1.1 · Próximamente)_    | Branding avanzado _(v1.1 · Próximamente)_   |
| Notificaciones                    | Web                       | Web + email                               | Web + email + anuncios _(anuncios en v1.1)_ |

**Precios de lista (hipótesis):** Gratis 0 USD, Pro 9 USD y Liga 29 USD al mes. La web y la validación de Culqi comparten `MONTHLY_PRICE_USD`. Los identificadores de precios externos se configuran en la API.

**Qué promete `/pricing` y el resumen de plan (BILL-01b + recorte MVP 2026-12-01):** solo lo que el
producto entrega hoy. Los entitlements del catálogo sin consumidor o diferidos a **v1.1**
(analíticas premium de equipo/jugador, analítica de organizador y branding del portal con logo,
colores o avanzado) aparecen con la insignia «Próximamente» en lugar de una marca de incluido. La
sincronización automática se muestra como incluida en Pro y Liga desde que el cron la consume
(#362): solo encola syncs para organizaciones con `automaticProviderSync`; Gratis sincroniza a
mano dentro de su cupo. Los anuncios (`announcements`) y la sincronización prioritaria tampoco se
venden como activos hasta v1.1. La regla vive en `pricing-model.ts` (`undelivered`) y en
`organization-plan-sections.tsx`: el cambio que construye un consumidor lo convierte en `included`
en la misma PR. Esto sustituye la decisión del 2026-11-06 de anunciar lo no construido sin marca.

**Sistema suizo:** formato del catálogo en Pro y Liga, no en Gratis
([ADR-0027](/docs/adr/0027-swiss-format-rounds-paired-by-reconciliation.md)). `/pricing` lo muestra
desde el catálogo, igual que los demás formatos.

Los números de la tabla son **datos del catálogo** (`billing_plans` en Postgres), no constantes de código.
Los cupos de sync son hipótesis de coste: cambiarlos es una actualización de datos auditable.

## Player Plus · USD 3 al mes o USD 30 al año en móvil

El complemento `player_premium` otorga el permiso personal `playerPremiumInsights`.
Cualquier jugador puede registrarse desde los precios públicos. En `/player/statistics`,
el jugador puede contratar Player Plus por USD 3 al mes sin periodo de prueba. El alta
de pago requiere aceptar la renovación mensual y confirmar el pago en el checkout.
El registro y la navegación no generan cargos. La compra requiere correo verificado
y una pasarela configurada para su país. El jugador gestiona la baja en la misma pantalla.

La app móvil con [RevenueCat configurado](../apps/mobile/release/revenuecat.md) ofrece
renovación mensual o anual con el precio localizado de la tienda. Ambos periodos dan el mismo
acceso. El precio base aprobado es USD 3 por mes o USD 30 por año. El año cuesta lo mismo que diez
mensualidades. El cobro anual es único por cada año de servicio y se renueva cada año.
Los precios locales los determina la tienda. No hay venta vitalicia.

El superusuario conserva el alta y la baja manuales en `/admin/billing`, salvo si hay
un pedido abierto. Puede consultar el estado y los últimos diez cambios con fecha,
operador y motivo.

Pro y Liga incluyen la opción de activar Player Plus para el creador original de la
organización mientras mantenga el rol `organizer`. En `/player/statistics` puede activar o
desactivar la opción. Está desactivada por defecto. Se guarda una preferencia por cuenta.
El acceso se recalcula al leer el plan o solicitar la comparativa. Si deja de cumplir los
requisitos, el beneficio queda suspendido hasta que vuelva a cumplirlos o lo desactive.
Una sola organización elegible basta. El acceso personal se conserva independientemente
de los cambios de rol, plan o preferencia. El beneficio no modifica los planes de organización.

Player Plus compara dos bloques de cinco apariciones en la ventana reciente de EA y desglosa
el rating por posición. Se conservan gratis los gráficos de evolución, forma y atributos.
La comparación no oficializa partidos ni genera trabajos de sincronización adicionales.

### Análisis personal · fase 1 (#473)

Los análisis usan la misma ventana reciente de EA y están disponibles en Mis
estadísticas en web y móvil. En Free, la app muestra una demostración de química con datos de ejemplo. Fórmulas, umbrales y
estados: [análisis personal de Player Plus](/docs/architecture/player-plus-analytics.md).

- Comparación con un compañero, solo en los partidos compartidos.
- Química: resultados y rating propio con cada compañero. La mejor pareja exige 5 partidos
  compartidos y es una asociación descriptiva, no una causa.
- Fortalezas y oportunidades: exigen 5 ratings válidos, o 10 intentos en los porcentajes.
- Informe del periodo, rachas observadas y consistencia del rating.
- Datos de la tarjeta compartible con la Valoración Futrob (0–99), sin datos privados.

## Reglas

1. **Nunca se cobra por la integridad competitiva.** Selección oficial, confirmación, disputas,
   reprogramación y oficialización funcionan igual en todos los planes.
2. **Downgrade o cupo agotado** solo bloquean acciones nuevas: crear competiciones, sumar equipos o
   staff, encolar syncs nuevos. Las competiciones en curso terminan igual.
3. **Cupo de sync agotado:** el enfrentamiento se resuelve con los candidatos ya sincronizados.
   Sin datos de proveedor, la organización oficializa un resultado administrativo (#356): cuenta
   para tablas y cuadro, sin estadísticas de jugadores, y no consume cupo.
4. **Un job deduplicado no consume cupo:** reintentos y dobles clics no cobran dos veces.
5. **El espacio personal del jugador** («Mis partidos») no consume cupo de ninguna organización.
6. **Planes de organización solo en web.** La tienda móvil se limita a Player Plus.

## Definiciones operativas (defaults de la Fase 0)

- **Competición activa:** cualquier estado distinto de `finished` y `archived` (incluye `draft`).
  El cupo se libera al finalizar una competición o al eliminar un borrador nunca publicado; la
  pausa lo conserva para poder reanudar. La creación y esas transiciones se serializan por
  organización, así que dos creaciones simultáneas no superan el límite.
- **Staff:** personas con rol `organizer` o `staff` en la organización, o `staff` en cualquiera de sus competiciones; cada persona cuenta una vez.
- **Periodo de cupo:** mes calendario UTC.
- **Equipos por competición:** inscripciones aprobadas; el cupo efectivo es el menor entre el límite del plan y el `max` de la competición.
