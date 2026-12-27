# Ejecución del 27 de diciembre de 2026

[Decisión y matriz](README.md) · [Historial SQL](migrations.txt) · [Pruebas con Postgres](postgres.txt) · [CLI](cli.txt) · [Worker](worker.txt)

## Entorno y orden

Se fijó `origin/main` en `eeee498b0110d678089813a7b08e339aacc3ef1c` tras actualizar la referencia. Incluye el corte anterior `37eaf658eb209b05888a13f167a0b8e5861f422d`. Se usaron un worktree limpio en `qa/383-certificacion-mvp` y una copia del mismo árbol para la sesión interactiva. Los cambios de la rama son de pruebas y documentación. No se modificó el producto entre las ejecuciones.

Node 24.24.0, Docker local, `postgres:17.12-alpine` publicado solo en loopback. Se comprobó el destino de las dos conexiones antes de escribir. `DATABASE_URL` de Auth y API apuntó a `futrob_e2e` recién creada, con cero tablas públicas. `TEST_DATABASE_URL` apuntó a otra base desechable del mismo contenedor, `full383`, para la suite definitiva. Las pruebas E2E autónomas crearon además una instancia por ejecución. Los únicos datos proceden de las pruebas. No se copió información de Neon, staging ni producción.

| Comando en la raíz                                                                                         | Exit | Salida observada                                                                                                                         |
| ---------------------------------------------------------------------------------------------------------- | ---: | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci --prefer-offline --no-audit --no-fund --fetch-timeout=900000`                                      |    0 | Instalación limpia                                                                                                                       |
| `npm run generate:routes`                                                                                  |    0 | Árbol de rutas generado antes del análisis                                                                                               |
| `npm run migrate -w @futrob/api`                                                                           |    0 | `applied=102 total=102`, desde 0001 hasta 0095 inclusive, 102 filas en el registro                                                       |
| `npm run migrate -w @futrob/api` por segunda vez                                                           |    0 | `applied=0 total=102`                                                                                                                    |
| `npm run check`                                                                                            |    0 | 4.087 archivos con formato correcto, 3.010 sin errores ni advertencias y lint de pruebas aprobado                                        |
| `npm run typecheck`                                                                                        |    0 | 26/26 espacios de trabajo y `typecheck:e2e`                                                                                              |
| `npm run generate:css:check -w @futrob/ui-tokens`                                                          |    0 | `tokens.css is up to date`                                                                                                               |
| `npm run openapi:check`                                                                                    |    0 | JSON y YAML regenerados sin diferencias                                                                                                  |
| `npm run test -- --run apps/api/src/http/contract/route-coverage.test.ts`                                  |    0 | 2/2                                                                                                                                      |
| `npm run build`                                                                                            |    0 | Preparó fuentes y gráficos, compiló cliente y Worker                                                                                     |
| `npm run bundle:budget` tras el build                                                                      |    0 | Entrada 39,62/250 KiB gzip. Mayor fragmento diferido o compartido 92,73/120 KiB. Cierre inicial 529,66 KiB en 151 fragmentos             |
| `npm run smoke:worker`                                                                                     |    0 | 13/13 en workerd, SSR, BFF, dos Cron, Queue, reintentos, DLQ y telemetría simulada. El 503 de planes se inyectó en el servidor de prueba |
| `npm run storybook:build`                                                                                  |    0 | `Storybook build completed successfully` con avisos del empaquetador                                                                     |
| `npm run test -- --run --maxWorkers=5 --reporter=default --reporter=json --outputFile.json="$D/full.json"` |    0 | 884/884 archivos, 9.436 aprobadas, 1 omitida, 738,45 s. `D` es el directorio temporal de evidencias                                      |
| `npm run cli -- domain-smoke`                                                                              |    0 | Sin red. Dos posiciones, estado `awaiting_provider_data`                                                                                 |
| `npm run cli -- e2e-golden-path`                                                                           |    0 | API viva, actor local. 8/8 hasta el fixture de liga, dos equipos, una ronda y un enfrentamiento                                          |
| `npm run cli -- e2e-golden-path --format swiss --superuser <actor-local>`                                  |    0 | Pro, 4 equipos, 2 rondas y 2 enfrentamientos iniciales                                                                                   |
| `npm run cli -- swiss-smoke`                                                                               |    0 | `failures=[]`, par e impar, tres descansos distintos                                                                                     |

Los 74 archivos que mencionan `TEST_DATABASE_URL` aparecen en el informe JSON. Suman 712 pruebas aprobadas entre casos de BD y casos en memoria. La única omisión es el rollback ante conflicto de calendario en la variante en memoria de [schedule-change-responses](../../../apps/api/src/http/routes/schedule-change-responses.test.ts#L1123). La variante Postgres pasó. Se ejecutaron Auth Postgres (13), auditoría de organización (3), composición de selección (22), formato suizo (11), resultados manuales (31), migraciones incrementales y presupuesto de consultas (3). También pasaron los 56 casos de ADR y las pruebas de redacción de Sentry. La revisión de archivos versionados no encontró archivos de entorno activos ni claves PEM. Se excluyeron cookies, mensajes de correo, enlaces de un solo uso, credenciales y cuerpos crudos de EA del archivo de evidencia.

## Chromium y servicios locales

Se usó [verify-futrob](../../../.agents/skills/verify-futrob/SKILL.md) con `AUTH_EMAIL_DELIVERY=log`. El Worker web apuntaba a Node local en `http://localhost:8787/v1` y `http://localhost:8788`. Las cuentas auxiliares usaron credenciales ficticias y sesiones reales de Better Auth. El adaptador EA recibió datos de [DemoEaWorld](../../../tests/series/provider.ts) en loopback (8790). El almacenamiento de imágenes fue R2 emulado localmente.

| Comando                                                      | Exit | Resultado                                                                                                             |
| ------------------------------------------------------------ | ---: | --------------------------------------------------------------------------------------------------------------------- |
| `.agents/skills/verify-futrob/helpers/verify-futrob launch`  |    0 | Web 3000, API 8787 y Auth 8788                                                                                        |
| `.agents/skills/verify-futrob/helpers/verify-futrob doctor`  |    0 | 200 en inicio, ping, salud de API con `db=ok`, salud de Auth y sesión anónima `null` del proxy                        |
| `npm run test:e2e -- --workers 1` con destino aislado        |    0 | 7/7 de acceso, salud y onboarding. Con la serie habilitada, 1/1 agregado y 1/1 independiente en ejecuciones separadas |
| `.agents/skills/verify-futrob/helpers/verify-futrob cleanup` |    0 | Detuvo el grupo propio en las tres sesiones y conservó evidencia                                                      |

Para reproducir desde el checkout con las variables locales configuradas, liberar los puertos de la sesión propia y ejecutar en serie. Los tres devolvieron 0 en la rama de QA, con 1/1, 1/1 y 7/7 respectivamente. El typecheck de la rama volvió a pasar en los 26 espacios y E2E. Cada comando gestiona Postgres, migraciones, servicios, proveedor de prueba y limpieza. Los escenarios combinan Chromium con operaciones del SDK. Las capturas adicionales de la [matriz](README.md) corresponden al recorrido interactivo con Playwright y al mapa de funcionalidades.

```sh
npm run test:e2e:series
FUTROB_E2E_SCORING=independent_matches npm run test:e2e:series
npm run test:e2e:onboarding
```

## Incidencias durante la ejecución

- La primera instalación agotó la espera de red (196). El primer `check` en el árbol limpio devolvió 1 con 418 errores antes de generar rutas. La tabla registra la instalación completa y el análisis con el mismo prerrequisito que CI.
- Una corrida exploratoria con seis workers, sin gráficos preparados y en paralelo con otros procesos devolvió 1. Fallaron siete casos de portal y dos de presupuesto de consultas (tiempo agotado y 16 frente a 15). La corrida completa tras el build con cinco workers pasó los 44 de portal y los tres de presupuesto. No se modificaron pruebas de producto, límites ni tiempos de espera. Conviene vigilar la sensibilidad a carga.
- El primer E2E de serie falló (1) al exigir el alias retirado `/api/v1` directamente en Node. Se corrigió el driver y se comprobó el 404 esperado junto a la sesión BFF por cookie y Bearer directo en `/v1`. Otro intento concurrente recibió 429 de login (1). Se aislaron las ejecuciones sin desactivar límites.
- Los selectores auxiliares de miembros y reprogramación fallaron tras mutar (1). Se verificaron las lecturas posteriores en sesiones recargadas (0). Las consultas anónimas de organización por el prefijo del BFF dieron 404. Se usó la ruta de lectura directa de Node para el JSON y la ruta SSR para el navegador.

Para repetir después de un fallo, conservar primero las lecturas saneadas, detener solo la ejecución propia, descartar su volumen y volver a migrar una instancia local nueva. Para una base existente usar su historial y las pruebas de actualización. Esta ejecución no justifica un reset ni una reversión destructiva en un entorno compartido.
