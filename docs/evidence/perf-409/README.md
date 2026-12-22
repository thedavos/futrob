# Issue #409: mediciones

Fecha: 2026-12-21. Postgres 17.12 local y desechable, API en el mismo equipo (sin latencia de red).
Liga sembrada de 20 equipos y 190 enfrentamientos, 60 peticiones por ruta. No hay datos de Neon ni
de Railway.

```bash
TEST_DATABASE_URL=postgres://… npm run measure:reads -w @futrob/api
```

## Lecturas más pesadas

| Lectura                       | p50 ms | p95 ms | Queries (p95) |
| ----------------------------- | -----: | -----: | ------------: |
| Enfrentamientos (privada)     |   10,4 |   14,2 |            16 |
| Portada pública (competición) |    9,1 |   11,9 |            25 |
| Tabla (privada)               |    6,7 |    9,3 |            66 |
| Rankings (privada)            |    6,2 |    8,0 |            59 |
| Calendario público            |    6,7 |    7,6 |             9 |
| Bracket público               |    5,8 |    6,6 |             8 |
| Tabla pública                 |    4,0 |    5,4 |            14 |
| Ranking público por tipo      |    2,5 |    3,6 |             6 |
| Equipos públicos              |    1,6 |    2,3 |             4 |
| Reglas públicas               |    1,3 |    1,9 |             3 |
| Ficha pública de competición  |    1,0 |    1,5 |             2 |

Ninguna sentencia pasó de 100 ms. Tabla y rankings privados lanzan 59–66 sentencias en paralelo, más
que las 15 conexiones del pool: la espera sumada llega a 59 ms y 35,5 ms (p95). Queda fuera de #409.

## Ráfaga de 25 peticiones iguales

| Sección    | Adquisiciones del pool antes | Después | Tiempo antes |  Después |
| ---------- | ---------------------------: | ------: | -----------: | -------: |
| Portada    |                          625 |  79–106 |   129–133 ms | 27–34 ms |
| Calendario |                          225 |      57 |     61–63 ms | 20–21 ms |
| Bracket    |                          200 |      56 |     47–51 ms | 11–13 ms |

Cada préstamo del pool cuenta, también cuando reutiliza una conexión: no son conexiones distintas ni
simultáneas, que nunca pasan de 15. Las que quedan son sobre todo la puerta de publicación, que cada
petición comprueba. «Después» varía entre ejecuciones (cuatro, el mismo día) porque solo se comparten
las lecturas que coinciden en el tiempo; en otro equipo la portada llegó a 225.

## Presupuestos de `statement_timeout`

| Operación                                 | Medida                                      |
| ----------------------------------------- | ------------------------------------------- |
| Aprobar un resultado                      | 105 sentencias, lock 91–107 ms              |
| Reconstruir las tablas de una competición | p50 1331 ms, máximo 1403 ms (5 ejecuciones) |

## Marcadores de `official_results`

188 resultados de dos partidos, 5,2 KB almacenados y 17,3 KB de JSON por fila.

| Lectura de la temporada                    | p50 ms | p95 ms |
| ------------------------------------------ | -----: | -----: |
| Fila completa                              |   24,0 |   26,2 |
| Lector ligero de #405                      |    5,6 |    6,7 |
| Proyección escalar ideal (tabla de prueba) |    1,6 |   2,05 |

La proyección ahorraría unos 4 ms por lectura completa, así que no se crea migración
([ADR-0037](/docs/adr/0037-api-observability-single-flight-and-client-freshness.md)).
