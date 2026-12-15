# Futrob — Design

**Estado:** contrato único de diseño. **Actualizado:** 2026-12-15.
**Alcance:** marketing, producto web, portal público y aplicación nativa.

Este documento reúne identidad, arquitectura de información, composición, componentes,
implementación y aceptación UX. Toda decisión de diseño se mantiene aquí. Storybook es su
referencia ejecutable; los contratos funcionales y de dominio permanecen en `product/`.
La solicitud vigente del usuario prevalece sobre este contrato. Los valores ejecutables viven
exclusivamente en `packages/ui-tokens/src`; `packages/ui/src/tokens.css` es generado.
Si código y documento difieren, resolver la discrepancia explícitamente sin crear otro tema local.

## Cómo diseñar una pantalla

1. Identificar actor, contexto activo, datos disponibles y tarea principal. Distinguir consulta
   personal de operación competitiva y publicación pública.
2. Elegir jerarquía y estructura: cabecera, filtros, secciones y representación de datos.
   Consultar los patrones de Inicio, stats, Mis estadísticas, Mis partidos y detalle antes
   de componer.
3. Implementar con primitivas existentes y tokens semánticos; conservar permisos, estados,
   navegación de regreso y contratos de datos. Las composiciones de negocio viven en la app.
4. Verificar estados pertinentes en Storybook, anchuras estrechas, teclado, ES/EN y ambos
   selectores de tema. El trabajo termina cuando los criterios UX aplicables se cumplen,
   el CSS generado está sincronizado y las comprobaciones requeridas pasan.

La edición del juego es interna. Web y móvil usan FC 27 para los registros nuevos sin mostrar
un selector, una etiqueta ni un parámetro de edición en los enlaces nuevos. Los enlaces antiguos,
los borradores con un club seleccionado y los registros existentes conservan su edición original. La plataforma se elige y se muestra por separado.

## Identidad y dirección

Futrob es una mesa de operaciones de competición de EA SPORTS FC Clubs: precisa, rápida,
confiable y deportiva. La promesa es «del partido EA al resultado oficial». El organizador
resuelve pendientes; el capitán selecciona y confirma; el jugador entiende su rendimiento;
el espectador sigue contenido publicado. Cada superficie jerarquiza esas tareas.

La identidad visual vigente es **Grafito + Lima**. La profundidad procede de superficies
sobrias, separación, tipografía y alineación. Las filas y tablas organizan partidos, plantillas,
auditoría y rankings. Las tarjetas contienen entidades autónomas, herramientas o stats
resumidas. Un `Stat` se compone de dos formas vigentes: tesela de Inicio (icono lima +
cifra) o panel de Mis estadísticas (icono muted + hint). Una acción primaria por contexto; las acciones
destructivas se separan y confirman. El estado siempre tiene texto más icono o forma.

Evitar tarjetas anidadas, grids de tarjetas para toda clase de contenido, degradados
ornamentales, glassmorphism, colores arbitrarios y sombras en controles estáticos.
Los overlays y las variantes elevadas usan `elevation.sm|md|lg` sin borde adicional.
Una fotografía puede llevar una capa de contraste para mantener legible el texto.

## Paleta y tema único

Grafito + Lima es el valor predeterminado en todas las superficies. `:root`, `.light`,
`[data-theme="light"]`, `.dark` y `[data-theme="dark"]` producen la misma paleta y
`color-scheme: dark`. La web declara `data-theme="dark"`; la app nativa usa chrome oscuro
con texto claro en la barra de estado. La preferencia del sistema no cambia los colores.
Un tema claro real queda para una decisión futura; no presentar ahora un selector que prometa
una apariencia diferente. Los alias `LIGHT_THEME` y `DARK_THEME` referencian
`GRAPHITE_LIME_THEME`, sin dos mapas de valores mantenidos por separado.

| Uso                             | HEX sRGB  | Token semántico                                         |
| ------------------------------- | --------- | ------------------------------------------------------- |
| Fondo general, grafito profundo | `#101214` | `background`                                            |
| Sidebar y encabezado, grafito   | `#141719` | `sidebar`                                               |
| Tarjetas, gris carbón           | `#1C2023` | `surface`, `card`, `secondary`                          |
| Superficie elevada / hover      | `#262C30` | `surface-raised`, `popover`, `muted`, `secondary-hover` |
| Bordes y divisores, pizarra     | `#343B40` | `border`, `border-subtle`                               |
| Texto principal, blanco frío    | `#F5F7F8` | `foreground`, `card-foreground`                         |
| Texto secundario, gris claro    | `#ADB5BD` | `muted-foreground`                                      |
| Texto terciario (derivado)      | `#9299A0` | `text-tertiary`                                         |
| Texto inactivo (derivado)       | `#585D62` | `text-disabled`                                         |
| Principal, lima                 | `#CAFF35` | `primary`, `ring`                                       |
| Hover principal, lima suave     | `#D8FF70` | `primary-hover`                                         |
| Fondo de selección e iconos     | `#293514` | `accent`                                                |
| Texto e iconos de selección     | `#CAFF35` | `accent-foreground`                                     |
| Texto sobre lima                | `#101214` | `primary-foreground`                                    |
| Victoria / éxito                | `#4ADE80` | `success`                                               |
| Resultado oficialmente aprobado | `#4ADE80` | `approved`, `status-approved`                           |
| Empate / advertencia / revisión | `#FBBF24` | `warning`, `status-selection`                           |
| Derrota / error / disputa       | `#F87171` | `danger`, `status-dispute`                              |
| Información / sincronización    | `#60A5FA` | `info`, `status-sync`                                   |
| MVP / reconocimiento            | `#FFD166` | `emphasis`                                              |
| Cancelación                     | `#ADB5BD` | `status-cancelled`                                      |

Los estados pulsados (`primary-active`, `secondary-active`, `muted-active`,
`destructive-active`) no son colores de la paleta: mezclan en OKLab su token de hover (o
`destructive`) con `background` para quedar algo más oscuros. La app nativa no los consume.

Lima se concentra en botones principales, navegación activa y detalles destacados.
Las tarjetas permanecen en grafito y los números en blanco. Los estados pueden colorear
su texto, icono o indicador, con una etiqueta explícita; no teñir todos los valores de una stat.
`approved` conserva semántica propia aunque comparta verde con éxito: una victoria EA
no demuestra aprobación oficial. `emphasis` expresa reconocimiento, nunca aprobación.
Los escudos de clubes mantienen sus colores originales, sin filtros ni recoloración,
salvo las marcas de agua de la [superficie de partido](#superficie-de-partido)
(gris, opacidad 0.11). En las imágenes compartibles, incluida la tarjeta horizontal,
cada escudo verificado se coloca sobre un círculo claro para dar contraste a sus zonas
oscuras o transparentes. Si falta, las iniciales se mantienen sobre fondo grafito.

El texto tiene cuatro niveles: `foreground` (principal), `muted-foreground` (labels,
encabezados de tabla, ayudas de campo), `text-tertiary` (hints de stat, placeholders,
timestamps) y `text-disabled` (controles inactivos y sus labels). Los dos últimos no son
tonos nuevos: se derivan en OKLab mezclando `#ADB5BD` hacia `#101214` (85 % y 50 %).
`text-tertiary` cumple AA sobre `background`, `surface` y `surface-raised` (6.5 / 5.7 /
4.9:1). `text-disabled` solo marca UI inactiva (exenta de WCAG 1.4.3) y sustituye a la
opacidad: no atenuar controles con `opacity`. Un valor deshabilitado dentro de un input
sigue siendo legible con `text-tertiary` sobre el relleno `muted`.

Los fondos sólidos de estado usan texto grafito (`*-foreground`); las variantes sutiles
mantienen fondo grafito y texto de estado. Los gráficos usan `chart-*` con etiquetas,
leyendas o formas diferenciables; el color no es la única codificación.

### Contraste

Objetivo WCAG 2.2 AA: 4.5:1 para texto normal y 3:1 para información no textual necesaria.
`border` es un divisor estructural sutil, no el único indicador de un control. Los controles
usan `input` / `border-strong` (`#ADB5BD`) cuando necesitan un límite reconocible; el foco
usa lima. Mantener la paleta propuesta: resolver contraste mediante el rol correcto y la
composición. Medir el par renderizado, incluidas mezclas y opacidad, antes de declarar AA.

### Fuente de tokens y generación

- `packages/ui-tokens/src/scales.ts`: colores sRGB del brief convertidos a OKLCH con precisión
  suficiente para recuperar el HEX exacto; solo colores de la paleta vigente. Los pasos
  derivados (`gray-mid`, `gray-dim`, `red-soft`) se calculan con `mixOklab` a partir de esos colores.
- `theme.ts`: asignación semántica única. Los alias light/dark mantienen compatibilidad.
- `typography.ts`, `geometry.ts`, `motion.ts`: roles, medidas, duración y capas compartidos.
- `packages/ui/src/tokens.css`: artefacto generado. Nunca editar valores aquí a mano.
- `themeToHexColors()` resuelve referencias a HEX para React Native y generadores de activos.
  `resolveThemeColor()` recorre alias; `oklchToHex()` convierte a sRGB.

Editar TS, ejecutar `npm run generate:css -w @futrob/ui-tokens` y guardar ambos cambios.
`npm run generate:css:check -w @futrob/ui-tokens` y los tests de paridad impiden divergencias.
Los componentes consumen tokens semánticos, nunca escalas crudas ni temas locales.
Iconos, splash, manifest y metadata deben usar la misma identidad.

## Fundamentos y componentes

### Tipografía

Familia de interfaz autohospedada: **Satoshi Variable** (ITF Free Font License v2.0; descargada con verificación SHA-256 en `packages/ui/src/fonts/satoshi/` al ejecutar `npm run fetch:fonts` o los scripts web/Storybook, sin rastrear binarios en el repositorio público). Pesos canónicos: 400, 500, 600 y 700.
**Barlow Condensed** 700 (`--font-display`, también autohospedada) existe solo para los titulares
de marketing `typography.headline` (hero y CTA final de la landing); ningún texto de producto, tabla,
formulario ni dato la usa.

| Rol      | StyleX                | Uso principal                                                             |
| -------- | --------------------- | ------------------------------------------------------------------------- |
| Headline | `typography.headline` | Titulares de hero y CTA final de marketing, Barlow Condensed y mayúsculas |
| Display  | `typography.display`  | Headlines de marketing                                                    |
| Heading  | `typography.heading`  | Títulos de panel (20 px / 700); el `h1` de página sube a 24 px            |
| Title    | `typography.title`    | Títulos de card, sub-panel y estados vacíos (18 px / 600)                 |
| Subtitle | `typography.subtitle` | Frase de apoyo bajo un heading                                            |
| Body     | `typography.body`     | Párrafos y contenido de lectura                                           |
| Label    | `typography.label`    | Labels de formulario, navegación, columnas y estados compactos            |
| Caption  | `typography.caption`  | Hints, metadata, timestamps y texto secundario sentence-case              |
| Score    | `typography.score`    | Marcadores y valores deportivos con cifras tabular                        |

`typography.headline` es solo web y no forma parte de `TYPO_ROLES` (la app nativa no lo carga).
Su tamaño es `clamp(3rem, 18.5cqi, 7rem)`: se mide contra la columna, así que su contenedor declara
`container-type: inline-size`. Interlineado 0.9, con las líneas partidas en el copy.

Interlineado: `display` 1.1 y `score` 1.0 (tamaños grandes); `heading` 1.25
(`--leading-heading`), porque los títulos de producto de 20 px envuelven a dos líneas;
`title` y `label` 1.3; cuerpo y caption 1.55.

`typography.label` es el contrato predeterminado para etiquetas de formulario y navegación.
`typography.caption` cubre metadata y ayudas; el color secundario se aplica con tokens
(`colors.mutedForeground`), no con otro rol. Los estilos viven en
`packages/ui/src/styles/typography.ts`; los valores viven en `packages/ui/src/tokens.css`.
Ver «Implementación web con StyleX» en este documento.

### Geometría y densidad

- Altura universal de controles: `--control-height` = **44 px**.
- `dense` es la única reducción permitida: `--control-height-dense` = **36 px** en interfaces
  operativas de desktop.
- En pantallas touch, `dense` vuelve a **44 px**.
- No existen tamaños `xs`, `sm` o `lg` para controles. `size` solo expresa forma:
  `default` o `icon`.
- Esquinas, espacios, duraciones y capas provienen de tokens. No crear rampas paralelas.
- En móvil la unidad es **dp/pt** con equivalencia `1rem = 16`; ver sección [8](#8-móvil-appsmobile).

## Contrato de primitivas

Las primitivas viven en `@futrob/ui`, no conocen competiciones, EA, roles ni permisos y exponen
variantes cerradas.

### Texto

Primitivas que aplican los roles `typography.*`. El elemento semántico (`as`) elige el tag;
el look desciende con el nivel.

- `Display` — headlines de marketing (`h1` por defecto)
- `PageHeaderTitle` — el `h1` de producto: `typography.heading` a `text-2xl` (24 px / 700), un paso por encima de los `h2` de panel; `size="lg"` 30→36 px en homes de producto
- `Heading` — títulos de panel (`h2`–`h6`). Cada nivel baja por tamaño o peso: `h2` usa `typography.heading` (20 px / 700), `h3` usa `typography.title` (18 px / 600) y `h4`–`h6` usan `typography.body` en peso 600 (14 px / 600). Un `h2` con cromo de card pasa `className={typography.title}`
- `Subtitle` — frase de apoyo; `tone` `muted` por defecto
- `Body` — cuerpo flexible (`size` `md` 14px · `lg` 16px; el texto de 12 px es `Caption`); `measure` opt-in para lectura (65ch); `weight` / `tone` / `align`
- `Text` — prosa/chrome flexible (`look` `body` \| `caption` \| `label` \| `subtitle`; `as` `span` por defecto). Títulos y marcador van en `Display` / `Heading` / `SectionTitle` / `Score`
- `Caption` — metadata y hints sentence-case; `tone` `muted` por defecto
- `Score` — cualquier cifra que cambia (marcador, %, conteo, celda); `align` `start` \| `center` \| `end`; `tone` `muted` para no disponible (`—`). El color de estado vive en `StatValue`
- `Eyebrow` — kicker sobre un título (`typography.label` muted). No es un `<label>`
- `SectionTitle` — heading semántico (`h2`–`h4`) con look de label (“Rendimiento”, “Atributos”)
- `TextLink` — enlace de texto para navegación (`<a>`, no `Button variant="link"`, que se reserva para acciones inline de botón como «Reintentar» o «Editar»); `text` `body` \| `caption` \| `label`; `render` para el router
- `MetaList` — `dl` de metadata (`MetaItem` + `MetaTerm` + `MetaValue`); `columns` `1` \| `2`
- `Label` — `<label>` de formulario. Navegación y columnas reutilizan el rol vía `FieldLabel` / `TableHead`

No inventar tamaños fuera de la rampa (`text-xs`…`text-7xl`) ni un `Text` con `size` 1–9.
`Body size` solo `md`/`lg`. Títulos y cifras siguen en `Display` / `Heading` / `SectionTitle` / `Score`.

### Formularios

- `Form`
- `Field`, `FieldLabel`, `FieldDescription`, `FieldError`, `FieldValidity`
- `Input`, `Textarea`, `Select`, `Checkbox`, `Switch`
- `ChoiceGroup` para selección única con apariencias cerradas `tile` y `pill`
- `Alert`
  - `variant`: semántica (`default` | `info` | `success` | `warning` | `destructive`).
  - `elevation="flat"` (default) con borde; `elevation="elevated"` usa `elevation.md`
    sin border (paneles de aviso aislados, no alerts inline en forms densos).

Cada campo debe tener nombre accesible, descripción/error asociado y estado inválido visible.
Los formularios muestran validación junto al campo y un resumen solo cuando aporta contexto.

**Cambios sin guardar.** Un formulario editable monta `DirtyFormGuard`
(`apps/web/src/shared/presentation/forms/`) con su propio `dirty` (valor actual distinto del
último guardado) y un `onDiscard` que restaura ese valor guardado:

- Cambiar de página o volver atrás abre un `AlertDialog` «¿Descartar los cambios sin guardar?»
  con «Seguir editando» (cancelar, foco inicial) y «Descartar cambios» (`destructive`). Recargar
  o cerrar la pestaña usa el aviso nativo del navegador (`beforeunload`), activo solo mientras
  hay cambios. Un cambio de search en la misma página (paso del wizard, filtros) no pregunta.
- Las salidas que no cambian de ruta preguntan igual antes de aplicarse: el selector de contexto
  (incluido elegir otro club en `/player`, que no navega) y cerrar el diálogo Cuenta o seguir
  un acceso directo de Perfil. Se registran con `useAfterDiscard`; un overlay crea su propio
  ámbito con `DirtyFormScopeProvider` para preguntar solo por sus formularios, y un acceso que
  cambia de página pregunta por todos (`afterDiscardAll`).
- Con varios formularios sucios responde un único diálogo; descartar al salir los restaura todos.
- Un guardado fallido conserva el borrador y sigue protegido; solo un guardado correcto lo limpia.
- Formularios largos con barra de acciones (wizard de competición) muestran además «Cambios sin
  guardar» como `typography.caption` discreto junto a las acciones, sin color de alerta.

**Confirmación.** Un guardado correcto o una acción transitoria (enlace copiado) se confirma con
`Toast`, no con un `Alert` inline que empuja el formulario. Errores de campo y fallos bloqueantes
siguen inline junto a su control o en el `Alert` del formulario.

### Navegación

- `Tabs` con variantes cerradas `line` (indicador lineal, default) y `pills` (segmento relleno).
  24 px entre la lista y el contenido; el panel no añade padding inferior (el padre es dueño del gap)
- `Breadcrumb`
- `Sheet` para navegación móvil
- `Stepper` para progreso secuencial no interactivo
- `Collapsible` para secciones expandibles de detalle (Encounter, filtros, historial)

La navegación de producto usa `typography.label`. El estado activo no depende únicamente del color.

### Datos

- `Table` y primitivas de fila/celda con estilo editorial sin marco exterior (`border-collapse: collapse`, cabecera transparente en mayúsculas con `tracking-caps`, divisores horizontales finos y hover sutil solo en filas del cuerpo) para integrarse limpiamente tanto sobre el fondo de página como dentro de `Card`. `TableHead` y `TableCell` aceptan `align`
  `start` \| `center` \| `end`; `end` alinea a la derecha, mantiene `tabular-nums` y no envuelve.
  `stickyHeader` fija la fila de encabezado sobre el fondo opaco de su superficie anfitriona: el contenedor pasa a ser el scroll vertical y
  necesita un alto máximo vía `containerClassName`.
- `Badge` con variantes `approved` (solo resultados oficiales) y `emphasis` (acento categórico; no es un estado).
  `neutral` y `outline` usan peso 500 para no competir con el nombre de la fila; las variantes
  de estado mantienen 600 porque el estado es el mensaje.
  - **Mapas canónicos de `StatusBadge` (`apps/web/src/shared/presentation/status/`)**: toda vista de estado de producto consume `StatusBadge` y sus mapas exhaustivos por dominio (`competition`, `encounter`, `dispute`, `sanction`, `plan`), partiendo de `COMPETITION_STATUS_BADGE` (`competitionListBadgeVariant` delega en él). Cada estado combina variante semántica, etiqueta localizada ES/EN y un indicador no cromático (icono Phosphor `regular` por defecto o forma circular). Solo `encounter.official` usa `approved`.
- `ResponsiveDataView` (`apps/web/src/shared/presentation/data-view/responsive-data-view.tsx`): contenedor compartido para vistas de datos que alternan tabla (`>= md`) y lista editorial apilada (`< md`) solo por CSS, con `min-width: 0` y divisores horizontales (`surface="plain"` sobre página como Auditoría; `surface="card"` embebido en `Card` como Inicio de organización). Las columnas, celdas y acciones viven en cada vista; en móvil (`360 px`) exige 0 scroll horizontal y objetivos táctiles `≥ 44 px`. No forzar vistas con otra necesidad (como Clasificación, que oculta columnas secundarias).
- `Card` para entidades o resúmenes autónomos. `CardTitle` usa `typography.title`;
  `CardDescription` usa `typography.subtitle` (14 px muted), con 4 px entre ambos
  - `variant="flat"` (default): `surface` + borde estructural, sin elevación.
  - `variant="elevated"`: `surface-raised` + `elevation.md` (sombras calibradas para Grafito con hairline y bisel superior embebidos). Sin `border`/`ring` en el mismo elemento.
    Solo entidades autónomas sobre fondo plano. No usar en grids densas, forms ni cards anidadas.
- `EmptyState`: composición abierta sobre el fondo de página, sin panel dashed ni
  elevación. Ilustración opcional, heading, subtitle, CTA y pie opcional.
  `fill` ocupa el espacio restante del host. El vacío embebido de Inicio (isla de
  icono dentro de Card) no usa este primitivo.
- `Skeleton`
- `Stat` (KPI): `StatLabel` + `StatValue` + `StatHint` opcional; `StatGroup` para strips.
  El primitivo no impone layout de tesela: la presentación envuelve icono, padding y
  grid. Dos composiciones de producto vigentes: [Inicio](#composicion-stat-inicio) y
  [Mis estadísticas](#composicion-stat-perfil). Reutilizar una de las dos; no inventar
  una tercera isla de icono ni un `StatValue` fuera de `typography.score` / `compact` / `empty`.
  - `StatLabel`: `typography.label` (12 px, peso 500), `muted-foreground`.
  - `StatValue` size: `default` (`typography.score`, 30→36 px, peso 600, tabular) |
    `compact` (20 px, peso 600, tabular) | `empty` (misma caja, peso 600 y tracking que
    `score`; cuerpo 20 px para copy textual como «Sin datos»).
  - `tone`: `default` (`foreground`) | `muted` | `success` | `warning` | `error` (`error` → danger).
    `muted` para valores no disponibles (`—`). El color no comunica solo; acompaña label/hint.
    El formateo (locale, `%`, miles) es de la presentación; el primitivo no conoce dominio.
  - `StatHint`: `typography.caption` (12 px, 400), `text-tertiary`.
  - `StatGroup` `wrap`: flex, gap 32×20 px. `triple`: grid 3 columnas, gap 12 px.
    Las teselas de Inicio y perfil sustituyen ese group por un grid de producto.
- `LeadCard`: tarjeta con isla de icono circular (`tone` `primary` lima diluida \| `muted`),
  título (`typography.title`), subtítulo opcional, contenido y acción opcional; usada en
  bloques laterales de Inicio y guías rápidas.
- `ScrollArea` para listas densas y overflow controlado
- `Progress` para sync/jobs con estado explícito (texto + barra; `value={null}` = indeterminado)

`Table dense` es el patrón recomendado para auditoría y operación en desktop. Las cifras usan
`tabular-nums` y `align="end"` en la celda y su encabezado. En tablas con una cifra que ordena
(puntos en la clasificación), solo esa columna sube a peso 700; el resto de celdas `Score`
de tabla van en 500. Toda tabla debe tener encabezados y una representación móvil legible.

### Overlays

- `Dialog` / `AlertDialog`: `elevation.lg` (sin border en el popup).
- `Popover` / `SelectContent`: `elevation.md`.
- `Sheet`: `elevation.lg` (sin border perimetral; divisores internos sí). `side="adaptive"` es un
  sheet inferior por debajo de `md` (ancho completo, `max-height: 85dvh`, esquinas superiores
  `corner-xl`, `padding-bottom: env(safe-area-inset-bottom)`) y un panel derecho desde `md`
  (28rem). Como `AdaptiveDialog`, el cambio es solo CSS: girar o redimensionar no desmonta el
  contenido. Úsalo para el detalle de una fila de lista (Auditoría).
- `AdaptiveDialog`: un único popup de Base UI que se presenta como diálogo centrado desde `md`
  (48rem, ancho máximo 32rem que el consumidor puede ampliar) y como sheet inferior por debajo:
  ancho completo, `max-height: 85dvh`, esquinas superiores `corner-xl`, tirador decorativo
  (`aria-hidden`), `padding-bottom: env(safe-area-inset-bottom)` y entrada deslizando desde
  abajo. `elevation.lg` sin borde perimetral. `AdaptiveDialogBody` es la única región
  desplazable; cabecera y `AdaptiveDialogFooter` (divisor superior interno) quedan fijos. El
  breakpoint es solo StyleX/CSS: girar o redimensionar no desmonta el contenido, así que el texto
  escrito y el foco sobreviven al cruce de `md`. No alternar `<Dialog>` y `<Sheet>` con JS para el
  mismo contenido. Cerrar y filas de acción miden al menos 44 px.
  - **Command Palette del Shell (`apps/web/src/shared/presentation/shell/command-palette.tsx`)**: montado sobre `AdaptiveDialog` (`elevation.lg` sin borde, ancho máximo `36rem` en desktop) con botón visible en la barra de comandos desktop y el rail móvil, más atajo global `Cmd/Ctrl + K` (sincronizado vía `useExternalSync`). Reutiliza las opciones y acciones de `WorkspaceSelector` (`useWorkspaceActions`) y el registro de navegación (`nav-registry.ts`), validando cada destino contra el `EffectiveAccess` de su ámbito (fail-closed cuando falta permiso o falla la consulta). Soporta búsqueda ES/EN insensible a tildes, teclado completo (`ArrowUp`/`ArrowDown`/`Home`/`End`/`Enter`/`Escape`), estados de carga/vacío/sin coincidencias y retorno de foco al control previo al cerrar.
- `Tooltip`: sombra suave sin ring (no lleva borde).
- `Toast` / `ToastProvider` / `useToast` (Base UI Toast): avisos breves y transitorios. Un único
  `ToastProvider` por app (en web, `AppToastProvider` dentro de `AppProviders`); Storybook lo
  añade como decorador global. El viewport es fijo abajo (`z.toast`, gutter de 16 px en móvil,
  24rem desde `sm`, respeta `safe-area-inset-bottom`) y apila como máximo 3; los más antiguos
  quedan limitados, no se pierden. Cada aviso usa `elevation.md` sin borde, `surface` de
  popover, `corner-xl`, icono Phosphor `regular` por variante (`default` | `success` |
  `warning` | `destructive`), título, descripción opcional, una acción opcional
  (`Button outline dense`) y cerrar de 44 px. Duración 5 s (8 s con acción). Un `id` estable
  reemplaza el aviso anterior en lugar de apilar duplicados. Entra y sale con `opacity` +
  `translate` y duraciones de token (0 ms con `prefers-reduced-motion`); se puede descartar
  deslizando hacia abajo o a la derecha.
  - Accesibilidad: el viewport es la región viva (`role=region`, `aria-live=polite`, nombre
    «Notificaciones»); `destructive` sube a prioridad alta (`role=alert`). No repetir el mismo
    texto en `LiveStatusRegion` ni en otra región viva: cada aviso se anuncia una vez.
  - No usar para errores de campo, fallos que exigen acción ni estados persistentes de la página.

Base UI debe conservar focus trap, restauración de foco, Escape y asociación de título y
descripción. No mezclar borde + sombra en el mismo elemento.

### Botones

Variantes cerradas: `default`, `secondary`, `outline`, `ghost`, `destructive`, `link`.

- `default`: acción primaria de marca.
- `secondary`/`outline`: acciones de apoyo.
- `ghost`: acciones de baja prominencia.
- `destructive`: solo con semántica destructiva; normalmente dentro de confirmación.
- `link`: solo acciones botón inline de baja prominencia («Reintentar», «Editar»); para navegación (`<a>`) usar `TextLink`.
- `ButtonIcon`: isla circular distintiva exclusiva para CTA de marketing. No usarla en tablas,
  toolbars ni formularios operativos.

### Iconos

- Librería canónica: **Phosphor Icons** (`@phosphor-icons/react`).
- Importar siempre el export con sufijo `Icon` (p. ej. `EnvelopeSimpleIcon`). Los nombres
  sin sufijo están deprecados en Phosphor ≥ 2.1.8.
- Peso por defecto: `regular` en toda la UI operativa (incluidos menús `DotsThreeIcon`,
  carets de desplegables, navegación, tablas y `StatusBadge`). No mezclar `duotone`/`fill`/`bold`
  arbitrariamente en UI operativa.
- **Excepciones aprobadas** al peso `regular`:
  - **Reconocimiento y eventos deportivos sólidos (`fill`)**: estrella de MVP (`StarIcon`),
    trofeo/corona/medalla de campeón o líder (`TrophyIcon`, `CrownSimpleIcon`, `MedalIcon`) y
    tarjeta roja sólida (`RectangleIcon`).
  - **Indicadores de selección pequeños (`bold` / `fill`)**: marca de verificación en `Checkbox`,
    `ChoiceGroup`, ítems activos de menús de selección (`CheckIcon` `weight="bold"`) y tarea
    seleccionada en la cola pendiente (`weight={active ? "fill" : "regular"}`).
  - **Marketing y piezas compartibles (`fill` / `bold`)**: bloques editoriales de la landing
    y tarjetas compartibles del portal público.
- Tipar props de icono con `Icon` reexportado desde `@futrob/ui`.
- Inventario ejecutable: Storybook `Foundations/Icons` (`FUTROB_ICON_CATALOG`).

## Composición de producto

- `packages/ui`: tokens y primitivas agnósticas.
- `apps/web/src/modules/<context>/presentation`: componentes y flujos de negocio.
- Una pantalla puede decidir composición y contenido, pero no inventar nuevas variantes de
  primitivas mediante clases.
- El layout autenticado prioriza navegación contextual, header de página, filtros y contenido
  fluido. El portal público usa header de competición + tabs, sin sidebar administrativa.

## Movimiento y accesibilidad

- Animar solo `opacity`, `translate`, `scale` y, cuando es imprescindible, tamaño del indicador.
- Excepción para controles interactivos: sus cambios de estado pueden animar `background-color`, `border-color`, `color` y `box-shadow` (solo el halo de foco), con `--duration-normal` y `--ease-emphasized`; con `prefers-reduced-motion` la duración pasa a `0ms`.
- Excepción para el bracket del ejemplo de portal de la landing: el trazo de sus rutas anima `stroke-dashoffset`
  y el trofeo pasa a oro mediante `color`. No extenderla a producto.
- Respetar `prefers-reduced-motion`; los tokens de duración pasan a `0ms`. Una secuencia de entrada
  expresa duraciones y retardos como múltiplos de esos tokens, de modo que con movimiento reducido
  se pinta directamente el estado final.
- Focus visible en todos los controles.
- Objetivos táctiles de al menos 44 px.
- Estados live/sync no roban foco ni reordenan silenciosamente.
- Debe existir alternativa de lista accesible para brackets visuales.

## Storybook y control de calidad

Storybook es la referencia ejecutable de las primitivas y contiene escenarios de botones,
formularios, navegación, data tables y overlays.

```bash
npm run storybook
npm run storybook:build
```

Una primitiva nueva o una variante modificada requiere:

1. Story de estado normal, disabled, invalid o empty cuando aplique.
2. Revisión de Grafito + Lima en ambos selectores de tema y del modo `dense`.
3. Panel a11y sin violaciones conocidas.
4. `npm run typecheck`, `npm run check` y build de Storybook.

## Patrones de pantallas y secciones

### Jerarquía de texto y ritmo

| Nivel                                       | Primitiva / rol                        | Regla                                                                                                  |
| ------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Título de pantalla                          | `PageHeaderTitle`                      | Un h1; «Mis estadísticas» o «Mis partidos». Detalle admite h1 accesible con marcador como foco visual. |
| Apoyo al título                             | `PageHeaderDescription` / `Subtitle`   | Orientación útil, no repetición de datos ya presentes.                                                 |
| Sección deportiva                           | `SectionTitle` h2 / `typography.label` | «Rendimiento», «Comparación», «Destacados», «Atributos».                                               |
| Panel de lectura                            | `Heading`                              | h2–h6 según estructura; evitar saltos de nivel por apariencia.                                         |
| Título de card de sección                   | `Heading` con `typography.title`       | «Último partido», «Mis competiciones». No usar `typography.heading` (20 px / 700) en este cromo.       |
| Acción de card de sección                   | `TextLink` `caption` / peso 500        | «Ver todos», «Ver todas»; lima; chevron 16 px. No es un `Button variant="link"`.                       |
| Filtros, pestañas, columnas, nombre de stat | `typography.label` / `StatLabel`       | Identificación compacta y consistente.                                                                 |
| Cifra principal                             | `Score` / `StatValue`                  | Blanco, cifras tabulares y formato local; iguales escalas para métricas pares.                         |
| Celdas numéricas                            | `Score` con escala de tabla            | Alineación compartida con el encabezado; nunca tamaño de KPI dentro de una fila.                       |
| Explicación                                 | `Body` / `typography.body`             | Lectura; longitud cómoda, sin reducir tamaño para forzar una composición.                              |
| Fecha, muestra, unidad, ayuda               | `Caption` / `StatHint`                 | Contexto secundario cerca del dato al que pertenece.                                                   |

### Barra de filtros {#barra-de-filtros}

Las listas filtrables (Enfrentamientos, Auditoría, Disputas, Competiciones) usan la URL como
fuente de verdad: la ruta declara `validateSearch` con un esquema Zod tolerante
(`.optional().catch(undefined)`) y la página deriva los filtros del search. Un cambio de filtro
navega con `replace: true` y `resetScroll: false`, sin mover la vista; cambiar de página
(Auditoría) vuelve arriba. Recargar o abrir el enlace en otra sesión recupera filtros y página
desde la URL; Volver desde el detalle recupera además el scroll, que guarda el historial de la
sesión (`scrollRestoration` del router, `UX-NAV-005`). Un valor inválido o caducado (rango de
fechas invertido, equipo que ya no está) se ignora en lugar de mostrar un vacío falso. Cambiar un
filtro reinicia la paginación.

`FilterBar` (`apps/web/src/shared/presentation/filters/`) compone:

- Un `form` con nombre accesible («Filtrar auditoría») y los controles envueltos en
  `FilterBarField`: ancho completo en móvil, 12–16rem desde `sm`.
- Un chip `secondary dense` por filtro aplicado, «Nombre: valor» con `X`, nombre accesible
  «Quitar filtro Nombre: valor» y truncado por elipsis; la lista se llama «Filtros activos».
  Al quitar uno, el foco pasa al chip que ocupa su lugar o vuelve a los controles.
- «Limpiar filtros» (`ghost dense`) solo cuando hay chips.

Un filtro poco frecuente (el ID exacto de un actor en Auditoría) va detrás de un `Popover`
«Búsqueda avanzada» en lugar de añadir una opción técnica al selector principal.

**Detalle de una fila (Auditoría).** Una sola `Sheet side="adaptive"` por página, abierta por ID de
la fila visible; si la fila deja la página, se cierra. Cabecera: badge de acción, fecha relativa y
un titular narrativo localizado («María Torres impuso una sanción») con alternativas legibles
cuando falta el nombre; nunca un ID como título. Una transición que decide el sistema durante la
operación de otra persona (revisión de integridad, partido ya utilizado) o por sí mismo
(vencimiento, sincronización) lleva un titular sin sujeto, y el actor registrado aparece como
«Iniciado por»; en la revisión de una propuesta migrada, ese actor es quien la propuso y aparece
como «Propuesta original de». El foco inicial va al titular, no al primer control. Los enlaces de
texto del panel miden al menos 44 px de alto en teléfono y con cualquier puntero táctil
(`any-pointer: coarse`, también tabletas). Las secciones opcionales (motivo) se omiten
en lugar de mostrar «Sin motivo». Si falta el nombre de la competición (sin acceso al catálogo), la
sección muestra «Nombre no disponible» sin enlace, y el ID queda en los detalles técnicos. Las acciones rápidas reutilizan el mismo cambio de filtros que la
barra y no ofrecen el filtro que la ruta fija. Los IDs van en un `Collapsible` «Detalles técnicos»
cerrado, con copia individual y «Copiar referencia». El pie ofrece «Anterior»/«Siguiente» sobre las
filas visibles (sin atajos globales de flechas) y «Abrir recurso» como `<Link>`; cerrar devuelve
el foco al «Ver detalle» de la fila mostrada. En la tabla, la fecha es relativa con la hora exacta
en `Tooltip` al pasar o enfocar, y el pie de paginación dice «Mostrando N eventos · Página X».

Vacío filtrado: `EmptyState` propio («Sin disputas con estos filtros») con «Limpiar filtros»,
distinto del vacío de primera visita, que no muestra la barra.

Una sección responde una pregunta y tiene título, contenido y contexto cuando aporta significado.
Compartir bordes de alineación; el padre es dueño del gap. Ritmo de referencia: 4 px entre
label/valor/hint, 12 px entre icono y bloque textual, 16 px dentro de paneles y entre stats,
24 px entre paneles relacionados y 32 px entre grandes grupos. Consumir la rampa de tokens,
no acumular margins para compensar una estructura incorrecta. `min-width: 0` en celdas flex/grid.

### Stats: composiciones de producto

`Stat` / `StatLabel` / `StatValue` / `StatHint` / `StatGroup` son la primitiva. El icono,
el panel y el grid viven en presentación. Hay **dos composiciones vigentes**. Elegir una;
no mezclar isla lima con hint, ni icono muted desnudo sin hint en un dashboard de teselas.

Reglas comunes a ambas: el icono es decorativo (el label nombra el dato); el valor no es
un enlace; ausencia = «—» o copy de no disponible en `muted`, nunca un cero inventado;
formateo local en la presentación; cuatro teselas pares usan la misma escala de `StatValue`.

#### Composición Stat Inicio {#composicion-stat-inicio}

Referencia: `shared/presentation/stats/home-kpi.tsx` (`HomeKpiGroup`, `HomeKpiStat`,
`HomeKpiSkeletonGroup`), consumido en `organization-home-kpis.tsx` y `competition-overview-kpis.tsx`. Es la tesela de
dashboard: cifra grande, sin hint, icono lima como ancla. Reutilizarla en otras homes o
resúmenes de una sola cifra (organización, portal autenticado, bloques equivalentes).

- `StatGroup` sustituido por grid de producto: 2 columnas por defecto, 4 desde `lg`;
  gap 16 px (`1rem`) en ambos ejes. En Inicio de organización la fila ocupa todo el ancho bajo el héroe.
- Panel: `surface` (`#1C2023`), borde `border` 1 px (`#343B40`), `corner-lg`, padding 16 px,
  sin sombra. `Stat` aporta solo el gap interno de 4 px; el layout visible es un grid de
  dos columnas (`auto` + `minmax(0, 1fr)`), `align-items: center`, gap 12 px. Si el
  espacio interior de la tesela es de 9 rem o menos, apilar icono y texto centrados
  para que se lean el decimal del rating y «Sin datos».
- Isla de icono a la izquierda: círculo `corner-full`, padding 12 px, glifo Phosphor
  regular 32 px. Fondo `color-mix(in oklab, var(--primary) 20%, transparent)` (`#CAFF35`
  al 20 %); icono `primary`. No usar `accent` sólido (`#293514`) aquí: la isla es lima
  diluida, no un chip de selección.
- Columna textual: `StatLabel` (12 px, 500, `muted-foreground`) + `StatValue` `default`
  (30→36 px, 600, tabular, `foreground`). Gap 4 px. Sin `StatHint`. Ausencia textual
  (`Sin datos`) usa `size="empty"`: misma fila y tipo que `score` (peso 600, tracking,
  caja 30→36 px), cuerpo 20 px y `tone` `muted`, para que el copy quepa sin romper el
  ritmo de las teselas.
- Un cero real sigue en `default`. Reservar `empty` para datos ausentes.

#### Composición Stat perfil {#composicion-stat-perfil}

Referencia: `shared/presentation/stats/profile-kpi.tsx` (`ProfileKpiGroup`, `ProfileKpiStat`,
`ProfileKpiSkeletonGroup`), consumido en `player-profile-kpis.tsx` (Mis estadísticas) y
`player-match-record.tsx` (Mis partidos). Es el panel de lectura con contexto: misma tesela
de superficie, icono secundario y hint bajo la cifra. Usarla cuando el valor necesita
unidad, periodo o desglose (promedio, %, muestra filtrada o tendencia).

- Grid: 1 columna, 2 desde `sm`, 4 desde `lg`; gap 16 px.
- Panel idéntico al de Inicio (surface, borde 1 px, `corner-lg`, padding 16 px).
- Icono Phosphor regular 32 px a la izquierda, `muted-foreground`, **sin isla**. Fondo
  oliva solo si una selección o énfasis lo justifica.
- Stack: `StatLabel` + `StatValue` `default` + `StatHint` (`caption` 12 px, 400). Gap 4 px
  entre líneas; 12 px entre icono y texto. Ausencia textual usa `size="empty"` (caja y
  peso de `score`) y `muted`.
- Cuatro resúmenes en Mis estadísticas y Mis partidos: balance V–E–D con % de victorias (y muestra
  filtrada en Mis partidos), rating promedio (con tendencia o apariciones), goles totales con
  promedio (y cuota del club en Mis partidos) y asistencias totales con promedio (y G+A en Mis
  partidos). El esqueleto (`ProfileKpiSkeletonGroup`) replica la misma geometría de 4 teselas.
- Las stats compactas del detalle de partido conservan su densidad contextual y no son teselas
  de `StatGroup`. Ya no queda ningún patrón legado (`SummaryCard`) en producto.

### Inicio del jugador

Referencia: `player-home-page.tsx`, `home-card.tsx`, `home-hero.tsx`,
`home-last-match-card.tsx`, `home-competitions-card.tsx` y stories `Product/Player/Home`.
Destino `/player` tras onboarding. La matriz de 12 combinaciones (EA, partidos,
competiciones, invitaciones) decide cada bloque; ver [espacio personal](#espacio-personal-del-jugador).

#### Orden y contenido

El encabezado conserva el club activo y «Actividad» (`/player/activity`). Antes del
resumen aparece como máximo una confirmación o reprogramación abierta, sin vencer,
que el equipo deba responder. Tomar la primera aplicable de la consulta personal de
pendientes. «Ver pendientes» abre `/player/activity?filter=pending`.

Mantener el orden de lectura y objetivos táctiles de al menos 44 px.

**Escritorio** (viewport desde 64 rem). Con club activo y cuenta EA vinculada,
mostrar dos columnas (1.06fr y 1fr) separadas por 20 px. El encabezado lleva el
escudo junto al club. Las tarjetas conservan su posición durante la cuenta atrás.

- A la izquierda, «Última actuación · EA» muestra fecha, identificador, MVP si lo
  confirma EA y las cifras de rating, goles y asistencias disponibles, sin camiseta.
  En el pie, marcador con ambos escudos y «Ver mi partido». Sin participación,
  destacar el marcador del club y mostrar «No jugaste» con «Ver partido».
- A la derecha, «Próximo partido» muestra los dos equipos, hora, fecha, zona y
  «Calendario». En el pie, competición, jornada si existe y «Ver enfrentamiento».
  Este botón toma el énfasis lima de «Ver mi partido» en las dos horas previas al
  inicio, o cuando falta la actuación. Atenuar el fondo detrás de la hora.
- Debajo, los cuatro indicadores y la forma reciente ocupan el ancho completo.
  La fila siguiente sitúa la actividad a la izquierda y los accesos rápidos a la derecha.
  Si la barra lateral deja poco espacio, permitir que los botones bajen de línea.

**Móvil y tableta** (viewport menor de 64 rem). Apilar los bloques con 12 px de
separación. Desde 48 rem de contenedor, usar dos columnas (1.35fr y 1fr) separadas
por 24 px. La primera destaca el partido principal y la segunda reúne el resto.

- **Última actuación · EA** abre el resumen cuando el jugador participó en el último
  partido del club activo y faltan más de dos horas para jugar o no hay cita próxima.
  Mostrar identificador, rating, goles y asistencias disponibles, fecha y marcador.
  Conservar ceros reales, indicar si falta el rating y reservar MVP para la marca
  explícita del proveedor. El nombre y la insignia MVP van sobre la fila de cifras,
  sin camiseta. Los escudos acompañan al marcador. «Ver mi partido» abre el detalle
  del proveedor. A continuación, la fila
  compacta de «Próximo partido» muestra fecha, hora en la zona de la competición y
  rival. Mostrar ambos equipos si el club activo no identifica un único lado.
- **Próximo partido** abre el resumen desde 120 minutos antes del inicio programado
  hasta la hora de inicio inclusive, o si falta la actuación en el último partido.
  Mostrar equipos, competición, jornada si existe, fecha, hora y zona. Debajo, el
  resultado compacto de EA enlaza al detalle. Si el jugador no participó, mostrar
  «No jugaste» y omitir las cifras personales.

**En todas las vistas**

- La fila de próximo partido y «Ver enfrentamiento» abren el Centro de partido con
  `from=player-matches`. El regreso lleva a `/player/competitions/$competitionId/matches`.
  «Calendario» en escritorio y en la fila compacta abre esa lista directamente.
- «Forma reciente · EA» conserva las cuatro teselas de `HomeKpiStat` antes de los
  accesos rápidos. Usar el resumen personal de EA del club activo para partidos
  jugados, victorias, rating medio y goles más asistencias. Conservar los ceros
  reales y mostrar «Sin datos» si falta la métrica. Usar dos columnas en móvil
  y cuatro en escritorio. «Ver estadísticas» abre `/player/statistics`.
- Debajo de las teselas, mostrar hasta cinco resultados recientes con su propia
  muestra. Mantener las observaciones de EA separadas de los resultados aprobados
  de competición.
- Dejar «Mis partidos» accesible junto al último resultado o en los accesos rápidos.
  Mostrar las competiciones accesibles, las invitaciones y la cuenta EA en filas
  compactas. Si falta vincular EA, acercar esa acción al bloque principal.

#### Superficie de partido {#superficie-de-partido}

Tratamiento compartido de “escena”: no expresa W/D/L ni tiñe la fila. Misma receta en
el próximo enfrentamiento destacado y cada fila de Mis partidos.

- Foto: `apps/web/src/assets/background-match.webp`, `object-fit: cover`, `pointer-events: none`,
  bajo el contenido (`z-index` 0). Es un fondo geométrico grafito con franjas y una
  línea lima; no inventar otro wash diagonal.
- Marcas de agua: `ClubCrestAvatar` sin marco, 256 px (`16rem`), opacidad **0.11**,
  `filter: grayscale(1)`. Local: `left: -5rem`, `bottom: 0`. Visitante: `right: -5rem`,
  `top: 0`. El contenedor recorta el overflow. El contenido de lectura va a `z-index` 1.
- Escudos de identidad (los chicos del marcador) conservan color y tamaño de lectura:
  56→88 px en el próximo enfrentamiento y 64→96 px en filas de Mis partidos
  según contenedor. No aplicar grayscale al crest de lectura.

#### Marcador y actuación

En las filas de Mis partidos, conservar `ProviderMatchScore` y `MatchAppearanceStrip`.

1. **Meta:** `caption` 12 px. Badge de tipo (Liga / Copa / …) + «·» + desenlace
   (Victoria / Empate / Derrota, peso 600, icono 14 px) + «·» + `<time>` tabular
   `muted-foreground`, peso 500.
2. **Marcador:** fila centrada, gap 16 px,
   64 px desde contenedor 32 rem. Club: columna
   centrada, gap 4 px; nombre `caption` 12 px, peso 600, `muted-foreground`, ellipsis.
   Centro: chip «Finalizado» (`caption` 12 px, peso 600, `foreground` sobre `muted`,
   pill, padding 8×2 px) + pill del score (`muted`, `corner-lg`, padding 14×10 px,
   `elevation.md`). Cifras `typography.score`; dígito líder `primary` (`#CAFF35`);
   resto y «–» `foreground`. No pintar el 6–0 todo lima ni todo blanco.
3. **Actuación:** `MatchAppearanceStrip` a ancho completo (`container-type: inline-size`
   solo en este wrapper, no en el stack). Desde 32 rem: pill `surface`, `corner-full`,
   padding 16×10 px, `elevation.sm`. Gap interno 10–12 px. MVP: `Badge` `warning` /
   `emphasis` (estrella + nombre, peso 500). Goles y asistencias: `caption` muted +
   cifra `foreground` tabular. Rating: badge lima/estado con estrella y cifra peso 500.
   Sin aparición: caption «No jugaste», sin franja.

#### Estados de Inicio {#vacio-centrado-de-inicio}

Sin cuenta ni club, orientar al jugador para empezar. Con cuenta y sin club, ofrecer
la selección de club. Sin partidos de EA, ofrecer actualizar o revisar la vinculación.
Sin próximo partido, enlazar a los partidos de la única competición accesible o al
listado si hay varias. Sin competiciones, ofrecer explorar y conservar el acceso
a «Mis competiciones» sin contador. Usar esqueletos por bloque y reintento local.
Conservar los datos disponibles durante una actualización recuperable.

### Detalle de competición del jugador

En `/player/competitions/$competitionId`, las migas vuelven a Competiciones o Explorar.
Desde 56 rem de contenedor, la columna principal ocupa dos tercios y el panel de acciones
permanece visible al desplazarse. En móvil, colocar ese panel justo después de la portada.

- La portada combina la imagen existente, el estado, el nombre, la organización y las
  etiquetas de formato, plataforma y región. Si falla la imagen, mantener la
  superficie grafito. Usar el logo de la organización asociada o su monograma.
  El detalle de Explorar aporta el logo y el slug incluso sin membresía. Si una respuesta
  antigua los omite, solo usar la membresía de esa misma organización. La identidad
  visual y el acceso al portal no conceden permisos de gestión ni participación.
- Mostrar los equipos aprobados. La barra solo aparece si existe un cupo máximo.
  Mostrar las fechas disponibles y la zona horaria. Resumir las reglas públicas por fase
  y enlazar el reglamento cuando el portal tenga datos.
- «Gestionar» requiere `competitions.update` en esa organización y competición.
  Una participación confirmada o solicitud aprobada lleva a los partidos de esa competición.
  Conservar las solicitudes pendientes y rechazadas. Solo ofrecer el formulario cuando
  la inscripción esté abierta y las consultas de acceso y solicitud lo permitan.
- El enlace para jugadores abre el detalle con sesión. El enlace público usa la ruta del
  portal con el slug confirmado de la organización en estado publicado, pausado o finalizado.
  Una competición no listada conserva la navegación al portal, sin acción de copia pública.
  Ningún enlace copiado incluye precarga, invitación, parámetros ni fragmentos.

### Mis estadísticas

Referencia: `player-profile/player-statistics-page.tsx` y sus stories.
Orden de lectura: PageHeader → identidad del jugador/club y filtro de periodo → muestra EA y enlace a partidos → cuatro stats
([composición perfil](#composicion-stat-perfil), no la isla lima de Inicio)
→ aviso de datos parciales cuando aplique → evolución y forma → atributos.
Evolución tiene más ancho que forma (1.9:1 en escritorio); en estrecho se apilan. Atributos
forman otra sección, no un grid de KPIs duplicados. La consulta conserva el periodo elegido.

La implementación actual consume `PlayerGameProfileDto` mediante `useMyGameProfileQuery`:
es rendimiento personal de partidos EA. No etiquetar esas observaciones como estadísticas
competitivas oficiales. Las proyecciones oficiales continúan requiriendo aprobación en `results`.
Esta distinción corrige la antigua descripción visual de esta pantalla como solo oficial,
sin modificar reglas del backend.

El escudo del club activo (o sus iniciales), la cuenta y el selector de fechas permanecen
visibles mientras se carga la muestra. El esqueleto reproduce los cuatro KPI y los paneles.
Si cambia solo el periodo, identificar la muestra previa mientras se actualiza y ocultar
«Ver estos partidos» hasta resolver la consulta. Al cambiar de jugador, cuenta o club,
retirar los datos anteriores. Los gráficos se cargan bajo demanda al tener participaciones.

«Ver estos partidos» conserva el club asociado y el periodo en `/player/matches` mediante
`club`, `from` y `to`. Ambas fechas son locales e inclusivas. Una muestra sin participaciones
también puede llevar a partidos del club. La ventana disponible contiene hasta 50 partidos de EA.

Estados: cargando perfil, error con reintento, falta de club, falta de cuenta de juego,
muestra vacía, datos parciales y perfil listo. El filtro sigue accesible durante estos estados.
Los gráficos tienen contexto temporal, muestra y alternativa textual/tabular; tooltips accesibles
por foco además de puntero. Desconocido no equivale a cero ni a una posición en el radar.

### Mis partidos

Referencia: `player-matches-page.tsx`, `player-matches-list.tsx` y `player-match-row.tsx`.
PageHeader → contexto/filtros → resumen existente (legado) → listado agrupado y ordenado.
La fila, no una tesela `Stat`, es la unidad de navegación. Cada fila es una card `flat`
(`corner-xl`, borde 1 px, `surface`) con [superficie de partido](#superficie-de-partido)
(foto + watermarks) y cuerpo min-height 208 px, padding 16 px (24 px desde contenedor
32 rem). Mostrar ambos escudos de **identidad** (color) y nombres, marcador centrado,
fecha, tipo, resultado desde el club seleccionado y participación personal.

El score vive en pill `muted` + `elevation.md`; el dígito líder es lima, el resto
`foreground`. «Finalizado» es chip `muted`, no texto suelto blanco. W/D/L se reconocen
por texto/forma e icono (verde/ámbar/rojo), no tiñendo la fila ni el fondo. Un
reconocimiento (MVP) usa `warning` / `emphasis`; el acento lima identifica interacción
y el dígito líder, no la fila entera.

Aplicar primero el periodo válido y después la modalidad (Todos, Liga, Playoff o Amistosos).
El resumen, la agrupación y el orden usan esa selección. Mostrar el total del club y cuántos
jugó la persona. «Quitar fechas» conserva club, modalidad y orden. «Mis estadísticas» recupera
el mismo periodo. Ignorar fechas incompletas, imposibles o invertidas y clubes sin asociación.
«No jugaste»
conserva la fila del club y oculta la franja de actuación. La versión estrecha conserva
ambos equipos, score y acción sin scroll de página. Al volver del detalle, preservar
vista, orden, filtros y posición. No llamar aprobado a un partido solo porque proviene
de EA. El resumen de [Inicio del jugador](#inicio-del-jugador) conserva la misma
distinción entre el marcador del club y la actuación personal.

### Detalle del partido personal

Referencia: `provider-match-detail-page.tsx` y componentes `provider-match-detail-*`.
Breadcrumb Mis partidos → clubes; h1 accesible; fila de marcador compartida sin enlace
redundante ni franja personal; Tabs pills: Resumen, Jugadores y Datos del partido.

- **Resumen:** rendimiento personal (si existe aparición) y comparación de equipos, en dos
  columnas cuando el contenedor lo permite, apilados en estrecho; destacados debajo.
  Cada panel usa SectionTitle y separa métricas, unidades y ayudas. Sin aparición, no inventar
  una fila ni un panel de rendimiento; el marcador comunica «No jugaste».
- **Jugadores:** una plantilla por club; club seleccionado primero, rival después; rating
  descendente con valores desconocidos al final. Identidad, rol, rating y métricas legibles.
- **Datos del partido:** metadata como pares término/valor, sin convertirla en KPIs.
- Mantener cargando, falta de contexto, no encontrado y error recuperable como estados distintos.
  Un resumen cacheado no sustituye la consulta de las plantillas completas.

### Tablas, comparaciones y gráficos

`Table` con encabezados semánticos y caption accesible cuando haga falta identificar la tabla.
Texto a la izquierda; cifras y su encabezado alineados a la derecha, o score centrado cuando
la comparación deportiva lo exige. Todas las filas equivalentes comparten columnas, baselines,
unidades y precisión. Los nombres pueden envolver; no cortar datos decisivos para encajar.

La tabla ocupa el ancho necesario: mover una explicación arriba antes que comprimir columnas.
En touch priorizar identidad y cifras esenciales; scroll local solo cuando se necesita la matriz
completa. Mantener el acceso a columnas secundarias. Sorting visible y anunciado mediante
`aria-sort`; no reordenar silenciosamente por un refresh de sincronización.

Usar tablas para consulta exacta y gráficos para relaciones: tendencia temporal, comparación,
distribución o atributos. Toda barra comparable comparte escala y origen; longitud proporcional
al dato. Etiquetas, unidades, periodo y muestra junto a la evidencia. Mantener labels legibles,
sin falsa precisión y sin deducir valores ausentes. El ranking de rendimiento y la tabla oficial
se identifican por separado; brackets incluyen lista accesible y byes sin score ficticio.

## Arquitectura de información y flujos

### Principios

1. **Organización → competición → operación.** El shell deja claro el contexto activo.
2. **Enfrentamiento como centro operativo.** Calendario, partidos oficiales, candidatos EA, selección, reprogramación, disputa y auditoría se conectan desde un `Encounter` identificable.
3. **Una estructura competitiva, una modalidad piloto.** FC Clubs define labels y datos; futuras modalidades no deben forzar otra navegación base.
4. **Operar y observar son experiencias distintas.** La app autenticada privilegia excepciones y acciones; el portal privilegia seguimiento.
5. **Profundidad máxima práctica de tres niveles.** Organización, competición y recurso; tabs dentro del recurso para el resto.
6. **Estado preservado.** Volver del detalle conserva búsqueda, filtros, vista y scroll.
7. **Misma arquitectura de información, navegación propia por plataforma.** Web y mobile comparten destinos, vocabulario, permisos y contexto; no fuerzan el mismo chrome ni el mismo render tree.

### Mapa global

```text
Futrob
├── Landing pública
│   ├── Precios (/pricing)
│   ├── Funciones (bento)
│   ├── Cómo funciona (EA → candidatos → selección → oficial)
│   ├── Roles: organizadores / capitanes / jugadores
│   ├── Portal público, demo de búsqueda y precios
│   ├── Preguntas frecuentes
│   └── CTA de acceso y footer
├── Autenticación
├── Aplicación autenticada
│   ├── Espacio personal del jugador
│   │   ├── Mis partidos (modalidad y periodo opcional)
│   │   │   └── Detalle de ProviderMatch
│   │   ├── Mis estadísticas
│   │   ├── Datos de juego
│   │   └── Invitaciones y organizaciones
│   ├── Inicio de organización
│   ├── Competiciones
│   ├── Equipos y jugadores de organización
│   ├── Notificaciones
│   ├── Organización / roles
│   └── Configuración personal
├── Aplicación móvil nativa
│   ├── Auth + onboarding
│   ├── Espacio personal del jugador
│   ├── Contexto de organización / competición
│   ├── Equipos, fixtures y Match Center
│   └── Estadísticas, rankings y notificaciones in-app
├── Superusuario (plataforma)
└── Portal público de competición
    ├── Portada
    ├── Información y reglamento
    ├── Equipos y plantillas públicas
    ├── Calendario / próximos enfrentamientos
    ├── Resultados
    ├── Tabla
    ├── Bracket
    ├── Rankings
    └── Perfiles públicos
```

### Landing

Debe demostrar en pocos scrolls: Futrob opera competiciones EA SPORTS FC Clubs, obtiene partidos desde EA, deja que los capitanes elijan cuáles cuentan y publica resultados confiables.

#### Header

- Logo Futrob.
- Anclas: Cómo funciona, Funciones, Precios, Preguntas (todas en `/`, también desde `/pricing`).
- Acciones: Iniciar sesión, Crear competición. Todo CTA hacia `/signup` se llama «Crear competición»
  (header, hero y CTA final); las cards de `/pricing` conservan su copy de plan. La excepción es
  la búsqueda pública, cuyas filas llevan el club o la competición elegida al onboarding.
- Dos grupos: marca y enlaces de contenido a la izquierda; acceso a la derecha. Sin grupo central.
- Por debajo de `lg`, los enlaces de contenido pasan a un `Sheet`; por debajo de `sm`, «Iniciar sesión»
  también. La acción de crear permanece siempre en la barra.

#### Hero

- `LandingHero` abre con «Para EA SPORTS FC» y «Organiza tu / liga de Clubs.» en dos líneas.
  La segunda va en lima. Usar `typography.headline` a `min(17cqi, 6.5rem)` contra la columna.
  El texto identifica a los responsables de importar, seleccionar y aprobar cada resultado.
- «Crear competición» conserva la intención de organizador al abrir el registro. «Buscar mi club»
  lleva a `#demo`. Debajo, «Primera competición gratis» y «Sin tarjeta». No inventar métricas,
  alianzas ni promesas de automatización.
- Un solo protagonista ficticio en el estadio. La camiseta lleva el nombre de Futrob y el 10.
  La imagen es decorativa, con prioridad alta y variantes WebP de 768 y 1536 px. Las máscaras
  de contraste la funden con el grafito sin oscurecer los controles. Titular, marcador y enlaces
  son HTML. El mensaje debe seguir completo si no carga la imagen.
- En dos columnas desde `md`, la composición reserva la derecha para el jugador y el marcador.
  En móvil, las acciones preceden a la imagen. El marcador enlaza con `#portal` y muestra
  la final ficticia de la Copa Futrob, Real Cuervos 2–1 Atlético Norte, con sello y texto «Oficial».
  El color lima comunica la acción y el resultado. Reservar el oro para el trofeo.
- Entrada única con `opacity` y `translate` en las dos líneas y el marcador. Usar los tokens
  de duración también en los retardos. No rotar imágenes ni avanzar ejemplos automáticamente.

#### Recorrido

1. `CompetitionFormats` muestra los cinco formatos del catálogo con las ilustraciones de trofeos.
   Los planes detallan qué formatos incluye cada uno.
2. Cómo funciona (`#mecanismo`). El ejemplo interactivo usa tres partidos de los mismos rivales.
   El visitante elige el 2–1, confirma como rival y aprueba como organizador. Solo entonces aparece
   el resultado oficial. Anunciar cada paso sin mover el foco. «Repetir ejemplo» vuelve al inicio.
   El ejercicio es local, sin sesión ni mutaciones de producto.
3. Funciones (`#funciones`). Las pestañas de `#roles` agrupan capacidades y un ejemplo por actor.
   Organizadores ven la cola de aprobación, capitanes una reprogramación y jugadores sus partidos.
   Conservar `keepMounted` para el contenido de los tres roles.
4. Portal público (`#portal`). Alternar entre el cuadro de la misma copa y una tabla de liga
   de ejemplo con encabezados semánticos. El cuadro radial usa 16 clubes ficticios, 8 por debajo
   de `sm`. `FictionalCrest` conserva los colores propios de cada club. Al pasar el puntero,
   enfocar con el teclado o tocar un escudo se destaca el recorrido y se muestra el resultado.
   Una parada de tabulación para todo el cuadro, flechas para moverse y nombres accesibles
   con club, ronda y resultado. El pie identifica al campeón y el marcador final.
5. Búsqueda (`#demo`). «Clubes» consulta EA por nombre y plataforma. «Competiciones» muestra
   hasta seis inscripciones abiertas y permite filtrar por nombre o plataforma. Las filas enlazan
   al registro con el destino de onboarding correspondiente. Mostrar carga, error, límite temporal,
   vacío y recuperación de filtros según corresponda. Mantener la alternativa para organizadores.
6. Precios (`#precios`). Usar `PricingPlanGrid` con el mismo catálogo público que `/pricing`
   o el aviso de planes no disponibles.
7. Preguntas frecuentes (`#preguntas`). Usar `details` nativos y respuestas verificables.
8. Cierre con «Tu competición, / oficial.», «Crear competición», «Ver precios» y el trofeo de la
   campaña, de carga diferida. Pie con anclas, precios, documentos legales y aviso de independencia de EA.

#### Esqueleto de sección

- El hero y la franja de formatos comparten el ancho de 80 rem del header. Las demás secciones
  usan `LandingSection` con padding vertical de 64 px y 80 px desde `lg`. En `/pricing` la cabecera
  conserva 32 y 48 px.
- En secciones divididas, texto a la izquierda y visual a la derecha, 5:6 desde `lg`.
  En secciones apiladas el texto ocupa hasta 40 rem.
- Alternar `base` y `band` sin bordes. `LandingLabel` repite las tres barras diagonales lima con
  texto en mayúsculas para orientar al lector. Es un recurso de marketing, ajeno a los estados del producto.
- Usar `Display` y `Body` de tamaño `lg` en muted con medida de 44ch. El cierre usa `header` para
  su titular y `LandingActions` para las acciones.

#### Precios

`/pricing` se compone con `LandingSection` y `LandingFooter`: hero con `layout="stacked"` y las cards
debajo; luego una banda con lo que ningún plan limita.

- `PricingPlanCard`: nombre y destinatario; precio mensual en USD en `display`; CTA con nota;
  separador y lista de filas.
- Todas las cards listan las mismas filas en el mismo orden, con cada formato en su propia fila. Lo no
  incluido sigue visible, con icono muted y nombre accesible «No incluido»; nunca solo color.
- Una sola card destacada: borde `primary`, `surface-raised`, badge y el único CTA `default`. Las demás, `outline`.

### Shell autenticado

#### Layout

La app autenticada (fuera de onboarding) usa un marco único:

```text
sidebar izquierda | command bar + contenido con scroll + action bar opcional
```

La sidebar tiene dos diseños, disponibles en todos los planes. Cada cuenta elige el suyo en
Configuración y la preferencia se guarda en la cuenta. Scroll independiente del contenido central en ambos.

**Navegación (predeterminado).** No muestra pendientes:

1. **Header sticky:** selector de contexto sin borde + colapsar a su derecha.
2. **Content (scroll):** navegación General (Inicio, Competiciones, …).
3. **Footer sticky:** menú de cuenta (avatar + nombre abreviado), que abre hacia arriba.

**Con pendientes:**

1. **Header sticky:** fila de cuenta (avatar + nombre abreviado + colapsar) y selector de contexto.
2. **Content (scroll):** pendientes del espacio activo: filas abiertas que requieren acción de la proyección de actividad (`QueueTaskItem`). Un operador de la organización ve las de la organización (disputas); el resto ve las suyas y las de los equipos que capitanea (confirmaciones, invitaciones dirigidas). Vacío «Nada por ahora».
3. **Footer sticky:** navegación General (Inicio, Competiciones, …).

Desktop admite colapso a **icon rail** (focus mode); el control de colapso vive en el header de la sidebar. La web responsive usa Sheet con las mismas regiones del diseño elegido, sobre la misma superficie
que la sidebar de escritorio. El selector de contexto encabeza el Sheet junto a cerrar; su título
solo existe para lectores de pantalla. Seguir un enlace de navegación cierra el Sheet.

Las listas de navegación del sidebar separan sus ítems con un gap de 8 px.

La app nativa usa Expo Router con tabs para los destinos frecuentes y Stack/overlays nativos para detalle y operaciones. **Más** agrupa destinos secundarios. El selector de contexto permanece siempre accesible desde el header; cambiar de tab no cambia por sí solo el espacio, club, organización o competición activos.

El command bar muestra la identidad del jugador (identificador de juego y club seleccionado) y acciones contextuales (solo controles operativos; una función pendiente se omite o se explica deshabilitada).

#### Action bar inferior (única)

El shell tiene **una sola** barra inferior (`ShellActionBarHost` → `ActionBar`), bajo el área de
scroll, con `padding-bottom: calc(0.75rem + env(safe-area-inset-bottom))`. Las páginas registran sus
acciones con `ShellActionBarPortal`; el shell aporta sus comandos contextuales. Ninguna ruta crea
una segunda barra.

- **Un solo modelo.** `commandsFor` decide los comandos por ruta y permisos efectivos;
  `useShellCommandActions` los resuelve a copy y handler una vez. El command bar de escritorio y la
  barra inferior consumen la misma lista: no se duplican controles por ruta.
- **Desde `md`** los comandos del shell viven en el command bar superior; la barra inferior solo
  aparece cuando la página registra acciones.
- **Por debajo de `md`** el command bar se oculta y sus comandos pasan a la barra inferior. Sin
  acciones de página, el primer comando queda visible (botón de 44 px, no `dense`) y el resto va a
  `⋯`. Con acciones de página (p. ej. Guardar borrador / Continuar en Setup), estas tienen
  prioridad y **todos** los comandos del shell pasan a `⋯`.
- **`⋯` solo con secundarias reales.** Es un botón icono de 44 × 44 px con nombre accesible «Más
  acciones» que abre un `AdaptiveDialog` (hoja inferior en móvil, diálogo desde `md`). Elegir una
  fila cierra la hoja, ejecuta el mismo handler que escritorio y devuelve el foco a `⋯`; Escape
  también lo devuelve.
- Storybook: `Product/Shell/Action bar` cubre 360 y 390 px, teclado, retorno de foco, coexistencia
  con Setup y escritorio.

#### Selector de contexto (único)

El caret se coloca inmediatamente a la derecha del texto seleccionado, con el gap del control.
El trigger ajusta su ancho al icono, texto y caret; el hover y el foco no cubren el espacio
libre de la fila. Los nombres largos se truncan dentro del ancho disponible.
El menú usa una barra de desplazamiento nativa angosta (`scrollbar-width: thin`).

Un control en el header de la sidebar, en ambos diseños, agrupa:

- **Espacio personal**
- **Competiciones** (accesibles al actor)
- **Clubes EA** (asociaciones del PlayerProfile + Añadir club). Elegir un club deja el espacio personal activo y fija el `ExternalClub` de contexto: Mis partidos consulta solo ese club.
- **Organización** (memberships + Crear organización)

Solo un ítem está activo. El club elegido es el ítem activo del espacio personal. El valor inicial sigue el `ONBOARDING_PATH` completado:

- `player` → Espacio personal
- `organization` → organización creada
- `invitation` → competición de la invitación

Visitas posteriores pueden recordar la última selección en el cliente. La URL y el selector se mantienen alineados.

Con un formulario sin guardar, elegir otro ítem pregunta antes de aplicar el cambio (también el
cambio de club, que no navega); ver [Cambios sin guardar](#formularios).

#### Onboarding autenticado

Después del registro, el usuario pasa directamente por onboarding: al ser una cuenta nueva no se
consulta estado previo ni membresías. Después del login, la plataforma consulta primero
`actor_onboarding`; si está incompleto vuelve al onboarding y, solo si está completo, consulta
membresías para resolver el destino. En onboarding puede:

- crear una organización y abrir su inicio, sin exigir una competición; la cuenta de juego se ofrece como desvío opcional desde «Crea tu cuenta» junto a «Continuar»;
- aceptar una invitación a una competición y navegar directamente a ella;
- continuar como jugador hacia `/player` sin organización.

Los tres caminos aseguran un perfil personal de jugador. El identificador de EA es opcional y se
configura en el paso **Cuenta** o posteriormente desde Datos de juego. Los recorridos son:

- Organizador: Intención → Organización → Competición → Cuenta → Confirmar.
- Invitación: Intención → Invitación → Cuenta → Confirmar.
- Jugador: Intención → Cuenta → Club → Confirmar.

El paso **Club** permite asociar un `ExternalClub` al `PlayerProfile`. Más asociaciones se
añaden después desde el selector de contexto. Un enlace puede abrir el onboarding con algo ya
elegido (`OnboardingHandoff`): `/onboarding/invitation?invitation=<código>` abre Invitación con el
código, y `/onboarding/club?club=<id>&platform=<p>` (desde la búsqueda de la landing)
consulta el club para la sesión y abre Confirmar en el camino Jugador con él seleccionado. Si la
consulta falla, abre Club sin selección. Un actor que ya terminó el onboarding va a Clubes EA. Es opcional y no crea un
Team de competición, una inscripción ni una membresía de plantilla. `/onboarding/club` es la ruta
canónica. `/onboarding/team` solo redirige para recuperar sesiones o marcadores anteriores.

La competición inicial solicita identidad, plataforma, región, timezone y formato, nace
como `draft` con reglas seguras y continúa en su pantalla de configuración. No se publican equipos,
stages ni fixture durante onboarding.

La tercera opción completa y persiste el onboarding personal; no requiere invitación y deja
disponibles las otras dos opciones para más adelante. El estado se consulta en cada entrada a
`/player`: un actor incompleto vuelve a `/onboarding`, mientras que un actor completo y sin
membresías usa `/player` como destino posterior al acceso.

#### Espacio personal del jugador

Es el destino posterior al onboarding cuando el usuario elige continuar como jugador. No requiere
crear una organización ni aceptar una invitación.

**General (personal):** Inicio · Competiciones · Clubes EA · Invitaciones.

- **Inicio del jugador:** pendientes urgentes, actuación personal o próximo partido según la hora y la participación, forma reciente de EA, accesos rápidos y actividad. Ver [Inicio del jugador](#inicio-del-jugador).
- **Actividad personal** (`/player/activity`). «Todas» es la vista inicial. «Pendientes» pide al servidor acciones abiertas antes de paginar. «Partidos» e «Invitaciones» filtran las páginas cargadas y mantienen «Cargar más» mientras haya cursor. El filtro se conserva en la URL. Agrupar por día local en Hoy, Ayer, Esta semana (desde el lunes) y Anteriores. Las filas enlazan al recurso que permite responder. Al fallar una página, conservar las filas y reintentar. Al perder acceso, ocultarlas y ofrecer volver a Inicio.
- **Mis partidos:** una lista de `ProviderMatch` del `ExternalClub` seleccionado en el selector de contexto (requiere `PlayerExternalClubAssociation`; si hay varios, el primero hasta que el jugador elija otro). La vista inicial es Todos. Los enlaces antiguos con `view=recent` abren Todos. Las filas muestran el tipo de partido (liga, playoff, amistoso) y las tarjetas de la aparición cuando el jugador alineó con ese club. Si no alineó con ese club (identificador en el rival o ausente del partido), la fila permanece con el badge «No jugaste» y sin estadísticas personales; el marcador y el W/D/L siguen el club seleccionado. Un badge de hat-trick, póker o repóker aparece cuando la aparición del club seleccionado tiene 3, 4 o 5+ goles. El historial competitivo oficial se consulta mediante `GET /players/me/matches`; no confundirlo con el perfil EA de Mis estadísticas.
- **Detalle de partido personal:** `/player/matches/:providerKey/:externalMatchId` abre desde el último partido de Inicio o una fila de Mis partidos y conserva `club`, `from`, `to`, `view`, `sort` y la posición de la lista al volver. Busca solo en la misma ventana final de 50 `ProviderMatch`: no es un registro persistido ni un acceso directo del proveedor. Un breadcrumb (Mis partidos → clubes) sustituye el enlace de volver; debajo reutiliza la misma fila de marcador de Mis partidos, sin el enlace de abrir el partido ni la franja de aparición. La fila puede aparecer desde la caché de la lista, pero el detalle consulta su recurso para obtener las plantillas completas. Debajo, pestañas tipo pills cubren Resumen (comparación de equipos, rendimiento personal y destacados), Jugadores (plantillas) y Datos del partido. Presenta primero el club seleccionado y después el rival; dentro de cada plantilla ordena por rating descendente, deja ratings desconocidos al final y muestra todas las estadísticas persistidas sin convertir `null` en cero. Si el jugador participó, el resumen muestra su rendimiento; si no participó, la fila indica «No jugaste» y no se muestra un panel personal ficticio. Una identidad inválida o ausente usa un estado `not_found`; una ventana parcial incompleta conserva el error recuperable del proveedor.
- **Mis estadísticas:** perfil de rendimiento personal EA, según el patrón de pantalla de este documento; las proyecciones oficiales son una fuente separada.
- **Competiciones / Clubes EA:** listados; al abrir una entidad se activa el grupo Contexto.
- **Datos de juego:** vincular o actualizar identificador de jugador (subdestino desde Clubes EA o perfil).
- **Invitaciones:** aceptar una invitación o crear una organización como acciones secundarias.

La vista personal no muestra disputas, payloads EA crudos, tokens ni datos administrativos de organizaciones en las que el actor no sea miembro.

#### Actividad de la organización

El inicio de organización incluye la sección **Actividad reciente**: las últimas 10 actividades de todo tipo (disputas, selecciones por confirmar, invitaciones dirigidas, competiciones publicadas), abiertas o cerradas, de la más reciente a la más antigua. Cada fila lleva icono con tono de estado, título que nombra lo que hay que hacer o lo que pasó, nombres del enfrentamiento o equipo y tiempo relativo. La cabecera ofrece «Ver toda la actividad» (`TextLink` caption + chevron) hacia `/orgs/:orgId/activity`, que pagina 25 filas con «Cargar más». Sin filas, la sección muestra su vacío y no el enlace. Solo quien opera la organización lee esta actividad; a los demás la sección no se muestra y la pantalla completa explica el acceso.

#### Navegación de organización (General)

- Inicio
- Competiciones
- Equipos
- Miembros y roles
- Plan y uso
- Auditoría
- Ajustes

No hay entrada de Jugadores: `/orgs/:orgId/players` redirige a Equipos hasta que exista un
directorio que respete el acceso de cada plantilla. Las invitaciones de la organización viven
en Miembros y roles; `/orgs/:orgId/invitations` lleva a esa sección a quien las gestiona y
muestra acceso denegado al resto.

#### Miembros y roles

La página conserva la cabecera y el CTA «Invitar miembro», condicionado por permisos. Con
`organizations.audit.read`, la cabecera añade «Ver auditoría» (botón `outline` con enlace) hacia
el visor de Auditoría, que es donde se consultan los cambios de roles y permisos.
Debajo compone hasta tres secciones: listado a la izquierda, detalle del miembro seleccionado
a la derecha e «Invitaciones» a todo el ancho. En anchuras estrechas se apilan
en ese orden, según el espacio disponible en el contenido.
El gap entre secciones y la distancia de la cabecera de página al contenido son
16 px (`1rem`), como en Inicio.

- El listado con datos ofrece búsqueda por nombre/correo, filtro de rol y tabla con
  Miembro, Rol, Accesos a competiciones y Acciones. La selección por fila, teclado
  o «Ver detalle» actualiza el panel de detalle sin cambiar de ruta.
- Sin selección, el detalle explica «Selecciona un miembro». Al seleccionar muestra
  identidad, rol de organización, incorporación y alcance de los accesos competitivos.
- «Invitaciones» (ancla `#invitations`) solo aparece con `organizations.invitations.manage` y
  pide sus datos por separado del listado. Un `ChoiceGroup` `pill` filtra por estado
  (Pendientes por defecto, Aceptadas, Caducadas, Revocadas). La tabla muestra Destinatario
  (correo, o «Enlace» con sus usos si admite varios), Rol, Creada y Caduca. Solo las
  pendientes ofrecen «Revocar», que confirma en un `AlertDialog` con acción `destructive`.
  Si otra persona aceptó la invitación antes, el diálogo lo explica y el listado se actualiza.
  Sin pendientes, el vacío remite a «Invitar miembro»; en otro estado, ofrece «Ver pendientes».
- Con `authorization.grants.manage`, el detalle añade «Permisos específicos»: grupos `h4` por
  ámbito («Organización» primero, luego cada competición por nombre y «Otro ámbito» para
  equipo o encuentro). Cada fila muestra nombre y descripción localizados (nunca la clave
  técnica; uno desconocido es «Permiso avanzado»), `Badge` `neutral` «Permitido» o
  `destructive` «Denegado» y «Revocar», que confirma en un `AlertDialog` `destructive`.
  Debajo, «Otorgar permiso» ofrece en «Ámbito» las competiciones primero y «Toda la
  organización» al final (mínimo privilegio) y agrupa «Permiso» por tarea. Sin permisos:
  «Sin permisos delegados». Un 402 muestra el upsell de staff; 403 y 409 se explican en línea.
- Listado e invitaciones tienen carga, vacío, permiso y error locales. Los filtros se
  conservan sin coincidencias y pueden limpiarse. Un fallo de actualización conserva
  los datos anteriores. Si falta la integración de lectura, se explica la indisponibilidad;
  los datos de demostración se limitan a Storybook.
- En esta página, incluidos menús y diálogo, el peso mínimo de texto es medium (500).
  La fila seleccionada conserva su fondo habitual y se identifica con una barra lateral
  `primary` de 3 px y el nombre en peso 600. Conserva el estado accesible y el foco de teclado.

#### Plan y uso

Ruta `/orgs/:orgId/settings/plan`, visible con `billing.read` (organizer y staff). Compone
«Uso» (competiciones activas, staff y sincronizaciones con EA del mes, cada una con valor
«N de M» y barra; «sin límite» no dibuja barra), «Plan actual» (nombre, estado como `Badge`
y enlace «Ver planes»), «Incluido en tu plan» (icono check lima o círculo muted con texto,
nunca solo color) y «Cambios de plan» a todo el ancho. Al alcanzar un límite, la fila muestra
un `Alert` warning que explica qué se frena y que lo ya en marcha sigue. Sin permiso: vacío
de permiso, no un plan vacío. La compra no existe en la Fase 0: no hay botón de pago.

**Upsell (402).** Una acción que el plan no incluye responde 402. La UI muestra un `Alert`
warning con el motivo y el enlace «Ver plan y uso»; nunca lo disfraza de error de permiso.
Una pantalla completa fuera del plan (ranking de rendimiento) usa `EmptyState` con salida a
la tabla oficial. Mobile oculta lo que el plan no incluye y no muestra precios ni CTA de compra.

#### Inicio de organización

Referencia: `organization-home-page.tsx` en `/orgs/:orgId`.

Orden: PageHeader → tres teselas de [Inicio](#composicion-stat-inicio) → vacío o dos secciones.
El nombre de la organización es el título; la descripción es «Vista general de tu organización».

- «Crear competición» en el encabezado solo cuando ya hay competiciones y el actor tiene
  `competitions.update`. En el primer uso el CTA vive en el vacío, no en el encabezado.
- KPIs: competiciones activas (`registration`, `published`, `paused`), equipos y borradores.
  No existe una cola de actividades pendientes; el borrador es el trabajo medible. Un cero
  real sigue en cero. Si equipos no carga, el valor es «Sin datos».
- Sin competiciones: `EmptyState` con `illustration-create-competition.webp`, «Tu organización
  empieza aquí» y el CTA de crear. No es un error ni una carga.
- Con competiciones: tabla «Competiciones» (nombre, estado, equipos aprobados, inicio y
  menú de acciones) y la sección «Actividad reciente» del feed (`OrganizationRecentActivity`).
  Sin fecha de inicio: «Sin fecha». Si el conteo de equipos no carga: «Sin datos», no un cero.

#### Navegación dentro de competición (Contexto activo)

| Destino         | Propósito                                       |
| --------------- | ----------------------------------------------- |
| Resumen         | Estado operativo, pendientes, salud EA resumida |
| Calendario      | Enfrentamientos programados                     |
| Enfrentamientos | Detalle operativo del Encounter                 |
| Clasificación   | Tabla oficial                                   |
| Bracket         | Eliminación (si aplica)                         |
| Rankings        | Goleadores, asistencias, rating, rendimiento    |
| Equipos         | Inscripciones y plantillas                      |
| Disputas        | Desacuerdos y revisión                          |
| Analíticas      | Premium / operativa                             |
| Reglamento      | Reglamento y configuración                      |

Web responsive: Sheet con la misma sidebar. App nativa: tabs + Más/Stack con la misma arquitectura de destinos. Nada crítico queda solo en una sidebar oculta y el selector de contexto es accesible en ambas superficies.

#### Menú de cuenta

En el footer de la sidebar (diseño Navegación) o en su cabecera (diseño Con pendientes): Perfil · Configuración · Cerrar sesión.

El trigger de cuenta ajusta su ancho al avatar, nombre y caret; el hover y el foco cubren ese
control, sin extenderse al espacio libre de la fila.

- **Perfil** y **Configuración** abren el mismo diálogo `Cuenta` (`AdaptiveDialog`) sobre la
  vista actual, en la sección Perfil o Preferencias, sin cambiar la URL ni los filtros. Desde
  `md` es un split-pane: rail izquierdo sobre `sidebar` con grupos Personal (Perfil,
  Preferencias), Acceso (Seguridad, Sesiones) y Peligro (Eliminar cuenta), iconos Phosphor
  `regular`, sección activa con barra de 2 px `primary` y chip de usuario (avatar, nombre y
  contexto activo) al pie. La cabecera es un breadcrumb `Cuenta / <Sección>` alineado con la
  `×`; no hay botón «Cerrar» en el pie. Por debajo de `md` es una sheet inferior con tabs
  horizontales desplazables de 44 px. Cruzar `md` no remonta el contenido: conserva lo escrito y
  el foco. Elegir una sección mueve el foco a su panel; Escape y cerrar devuelven el foco al
  disparador del menú, aunque se haya movido al cambiar la barra lateral.
- Cada sección se compone con `SettingsGroup` (título, descripción y filas sobre `surface`) y
  `SettingRow` (etiqueta y ayuda a la izquierda, control a la derecha desde `md`; apiladas por
  debajo). Los controles guardan al cambiar, sin CTA de grupo: `Select` de Idioma, `ChoiceGroup`
  `pill` de Barra lateral y `Switch` de Avisos informativos por email, cuya ayuda aclara que los
  avisos críticos y las acciones pendientes siempre llegan. Idioma y avisos comparten el bloqueo
  `EMAIL_PREFERENCES_WRITE_KEY`; mientras un guardado propio está en curso el control queda
  `readOnly` para conservar el foco.
- **Perfil** permite guardar el nombre visible con Better Auth y muestra avatar o iniciales y el
  correo en solo lectura. Lista las cuentas EA vinculadas como filas con logo de plataforma,
  identificador y nombre de la plataforma; estados cargando (skeleton), error con
  «Reintentar» y vacío. Debajo, accesos directos (≥ 44 px) a Datos de juego y Mis estadísticas;
  seguir uno cierra el overlay y la navegación móvil. Con el nombre editado sin guardar, cerrar
  el diálogo o seguir un acceso directo pregunta antes («Seguir editando» / «Descartar
  cambios»); un acceso que cambia de página pregunta una sola vez por todos los formularios sin
  guardar, también los de la página de debajo. No ofrece subida de avatar.
  `/player/profile` sigue siendo la entrada directa con el mismo `ProfileContent` y es el retorno
  de la confirmación de cambio de correo.
- **Seguridad** cambia correo y contraseña con Better Auth; el cambio de contraseña revoca las
  otras sesiones. **Sesiones** lista dispositivos con «Esta sesión» y revocación. **Eliminar
  cuenta** enumera qué se borra y qué se conserva y confirma antes de programar el borrado.
- Contáctanos y Enviar feedback se retiran del menú hasta que exista un canal operativo. Configuración no crea una ruta de página.

La navegación y los diálogos usan destinos tipados. Abrirlos conserva el espacio activo,
la URL y los filtros. Los overlays mantienen el contrato de foco de Base UI.

La navegación General vive en el contenido de la sidebar (diseño Navegación) o en su footer sticky (diseño Con pendientes).

### Match Center (recurso central)

Ruta conceptual web: `/orgs/:orgId/competitions/:competitionId/encounters/:encounterId`. Mobile conserva los mismos identificadores en una ruta Expo equivalente y en sus deep links; no inventa un recurso `Match` alternativo.

#### Cabecera

- Ambos Teams, jornada/ronda, horario (zona de competición), estado del Encounter.
- Acciones según permiso: reprogramar, proponer selección, confirmar, escalar, anular.

#### Tabs / secciones

1. **Overview** — resumen de serie (independiente o agregado) y próximos pasos.
2. **Official matches** — slots 1..N con horario propio y estado.
3. **EA candidates** — lista de partidos EA con stats y asignación a slots.
4. **Selection** — propuesta, preview, confirmaciones.
5. **Schedule** — historial de reprogramaciones.
6. **Stats** — estadísticas oficiales cuando existan.
7. **Dispute / History** — disputas y auditoría (permiso).

### Flujos críticos

#### Inscripción y club EA

Equipos → crear/editar Team → buscar club EA → seleccionar asociación operativa → gestionar inscripción. La selección no verifica cuenta ni propiedad.

#### Reprogramación

Encounter → solicitar cambio (encuentro o partido) → rival responde → aceptación actualiza horarios → notificaciones.

#### Oficialización

Sync EA → candidatos → capitán asigna → preview → rival confirma → aprobado → proyecciones.

#### Registro de jugador independiente

Registro → onboarding → continuar como jugador → vincular identificador de juego y club externo (ambos opcionales) → confirmar → crear o asegurar el perfil personal → espacio personal → consultar Mis partidos y Mis estadísticas si hay club asociado → aceptar invitación o crear organización más adelante.

#### Acceso de usuario existente

Login → consultar `actor_onboarding` → si está incompleto, onboarding → si está completo, consultar
membresías → resolver espacio personal, organización única o selector de organizaciones.

### Portal público

Sin sidebar administrativo. Header de competición + tabs horizontales sticky. Solo contenido publicado. Deep links a enfrentamientos muestran proyección pública, nunca candidatos internos ni acciones de capitán.

La portada prioriza el último marcador oficial por fecha de partido y el siguiente cruce
programado. La hora incluye la zona de la competición y, si difiere, la hora local del
espectador tras la hidratación. Mostrar cada partido oficial de una serie por separado.
En tarjetas estrechas con nombres largos, marcadores de dos dígitos o dos partidos,
alinear un club por fila y los goles en columnas por partido en el orden publicado
(P1/P2 en español, M1/M2 en inglés). Conservar el marcador centrado en los demás casos.
Bajo cada club del resultado destacado, mostrar su posición y puntos netos actuales.
Separar las sanciones y evitar atribuir cambios al resultado. Solo comparar cuando los
dos nombres identifican sin ambigüedad a equipos activos de la misma tabla publicada.
En grupos, nombrar el grupo, mostrar su minitabla y enlazar su sección en Tabla.
Conservar las cinco primeras filas de la minitabla e incluir también a los dos
equipos del resultado destacado en el orden publicado, sin repetirlos. Identificarlos
con un balón y una leyenda distinta de la zona de clasificación. Si se omiten filas
entre dos equipos visibles, indicar cuántos equipos hay entre ellos. Contar las
filas publicadas para respetar empates y saltos de posición.
Si no hay coincidencia, conservar la primera tabla con datos sin asociarla al partido.
En eliminatorias enlazar el cuadro. Con calendario, presentar formato, región, equipos,
fechas y progreso disponible en la cabecera de portada, antes de las pestañas.
En escritorio, si hay un único partido destacado y una minitabla, alinearlos en paralelo
y distribuir los líderes en una fila a todo el ancho debajo. Cuando haya más partidos,
mantener tabla y líderes en la columna derecha. En móvil, apilar estos bloques.

En liga o suizo finalizados, abrir con el podio en móvil y situarlo junto al último
resultado en escritorio. Mostrarlo solo cuando el campeón confirmado coincide con
el único primer puesto activo de la tabla general. Si falta esa confirmación,
conservar la minitabla. Mostrar los puestos publicados del primero al tercero,
incluidos los compartidos, sin ascender a nadie por una retirada. Junto a cada equipo
mostrar partidos, victorias, empates, derrotas y puntos netos. Separar los descuentos
y los descansos suizos. Mantener el enlace a la tabla completa.

Antes del primer resultado oficial, destacar el primer partido programado con
«vs» entre los clubes. Debajo, mostrar «Torneo · ciudad», hora y fecha en la
zona de la competición. Si la zona del espectador difiere, añadir a la derecha
«Tu hora · ciudad» con su hora y fecha locales. Alinear ambos horarios y darles
el mismo peso visual. En el HTML inicial y cuando las zonas coincidan, centrar
el único horario del torneo. Si solo hay partidos
pendientes de resultado, conservar el estado y «vs». Agrupar Equipos y Reglamento
en una fila bajo el partido o bajo el aviso de calendario sin publicar.
En la portada sin calendario, colocar la ilustración junto a «Calendario pendiente».
Bajo «Equipos», mostrar el total de confirmados, incluido el cero. Bajo «Reglamento»,
mostrar el formato de la competición. Desde 40 rem, alinear los dos accesos a la
derecha del aviso. Debajo de los accesos, alinear «Región» y «Fechas del torneo»
en dos columnas, sin repetir el formato ni los equipos. Si solo se publicó una
fecha, identificar si es el inicio o el fin. Sin fechas, mostrar solo la región.
Reservar este bloque para una portada con calendario vacío confirmado.

En una competición finalizada sin resultados oficiales, tabla ni líderes que
mostrar, usar «Competición finalizada» y «Sin resultados oficiales publicados».
Ofrecer una sola fila. Si hay equipos confirmados, enlazar el directorio con su
recuento. En caso contrario, enlazar la página pública de la organización con
el mismo nombre y destino que en la cabecera. Mantener el resumen del torneo.

Debajo del resultado destacado, Tabla y Bracket comparten una fila de enlaces con icono y
texto. Si solo hay un destino, ocupa todo el ancho. Alinear el próximo cruce a la
izquierda, con los nombres separados por «vs». Usar los mismos horarios compactos
del resumen del calendario. Colocarlos debajo de los clubes en móvil y a su derecha
cuando quepan ambos bloques en la tarjeta. Mostrar siempre la hora del torneo,
con la hora local al lado si la zona es distinta. Conservar la fecha de cada zona.

Al pie de cada lista de partidos de portada, enlazar las jornadas visibles en
el orden de los partidos. Si solo hay una jornada distinta, alinear «Ver jornada N»
a la derecha. Si hay dos, dividir el pie en dos enlaces de igual ancho con un
separador vertical y «Jornada N» en cada mitad. Cada enlace mide al menos 44 px
de alto y lleva al encabezado de esa jornada en el calendario sin filtros.
En liga con playoffs o grupos con eliminatorias, dos fases pueden repetir la
numeración. Si el número figura en varios partidos, enlazar el encuentro exacto
por jornada, hora y clubes publicados, sin inferir su fase. Si ambas filas
comparten número, distinguir sus enlaces por fecha u hora del torneo. Si la cifra
visible coincide, mostrar el club local en cada enlace («J1 · Atlético Norte»)
o el visitante si se repite el local. Permitir que los nombres largos ocupen
varias líneas. Anunciar ambos clubes y enfocar el encuentro al llegar al calendario.

En cada partido de portada, el nombre del club y su escudo, cuando se muestra,
abren su calendario filtrado. Esto incluye el destacado, el próximo cruce y las listas
de resultados y próximos partidos. Si el nombre no admite un enlace de calendario,
mostrarlo como texto. Conservar el acceso al calendario completo. El resumen del
equipo precede a los filtros y se oculta al limitar por jornada o estado. La minitabla
enlaza a la ficha solo con referencia pública. La ficha ofrece «Ver partidos» y vuelve
a la sección de origen o a Equipos si se abre desde fuera. Mantener la sección activa
visible al entrar desde un enlace. En móvil con JavaScript, mostrar hasta cuatro
pestañas completas según el espacio disponible. Al deslizar, alinear la barra con
una pestaña y evitar recortes de nombres o del contador de Equipos. Al recorrer
los enlaces con teclado, revelar el enlace enfocado. Junto a las pestañas,
«Ver todas las secciones» abre una `Sheet` con los mismos destinos públicos y el
foco en la sección actual. En una ficha se marca Equipos. Cerrar con Escape devuelve
el foco al botón. Antes de que cargue JavaScript o si está desactivado, mostrar en móvil
la sección actual con su icono y «Secciones» en una sola barra. Desplegar los enlaces
del formato en dos columnas con un control nativo, con una marca en la sección actual.
En escritorio mantener siempre las pestañas como enlaces.

Por debajo de 40 rem, Calendario y resultados, Tabla, Equipos, las fichas de
equipo, Rankings y Reglamento comparten la cabecera compacta con el escudo,
el título, el estado y la plataforma. Mantener visible al campeón
confirmado. Toda la cabecera de la competición despliega el formato,
la región, los equipos, las fechas y el progreso disponible. Iniciar plegada
y permitir abrirla con teclado y sin JavaScript. Al cambiar entre estas secciones,
conservar la posición de las pestañas para el mismo estado de la cabecera.
Desde 40 rem, mantener la cabecera completa con los detalles siempre visibles.

Si el calendario no tiene partidos publicados, colocar la ilustración a la
izquierda del texto. Debajo, una fila completa abre Equipos con el número de
equipos confirmados. Si son cero, ofrecer «Ver reglamento». Desde 40 rem,
alinear el enlace a la derecha del texto. En competiciones finalizadas, evitar
prometer fechas futuras. Si solo faltan coincidencias al filtrar, mantener
«Limpiar filtros».

En el calendario de varias jornadas, mostrar el último resultado oficial y el próximo
partido programado antes de los filtros. Bajo el cruce programado del resumen,
reutilizar los horarios de la portada con la ciudad y la fecha de cada zona.
Conservar la hora del torneo en el resultado oficial y las filas compactas
en Por jornadas y Agenda. Si se elige un equipo, limitar el resumen
a sus partidos. Encabezar el resumen con el nombre del equipo y «Todos los equipos»,
incluso si solo tiene partidos pendientes. Enlazar los nombres de los rivales a sus
calendarios y mantener el orden local–visitante. El equipo seleccionado no se enlaza
a sí mismo. Sin selección, ambos nombres abren sus calendarios. Al cambiar de equipo
por enlace, mantener la vista y llevar el foco al nuevo resumen. Si falta el resultado
o el próximo partido, indicarlo sin anunciar más partidos en una competición finalizada.
Cada enlace de jornada lleva al partido exacto en la vista activa. Destacar ese
partido con un fondo elevado. Solo en su pie, centrar «Volver al resumen» con
una flecha hacia arriba y hacer pulsable todo el ancho, con al menos 44 px de alto.
El separador del pie indica el foco de teclado al llegar al partido. Reservar la
franja lateral lima para el equipo seleccionado.
Con la competición en pausa, usar «Programado». Al
finalizarla, omitir el próximo partido del resumen. En móvil, mantener «Por jornadas», «Agenda» y el selector de equipo en una fila.
Al entrar desde un enlace de equipo, dejar «Jornada y estado» plegado. Contar solo
esos dos filtros y permitir quitarlos por separado aunque el panel esté cerrado.
Si hay una sola jornada, ofrecer solo «Estado» en ese panel. Mostrar el recuento
junto a la ciudad del torneo. Desde 48 rem, alinear los selectores disponibles
junto a las vistas. Mantener «Limpiar filtros» y el acceso a «Todos los equipos».
Si un equipo válido queda sin partidos al filtrar, indicar el estado y la
jornada que limitan la lista. Ofrecer «Ver los 3 partidos de Real Sur» con
el total publicado del equipo y adaptar el singular. Al pulsarlo, quitar solo
jornada y estado, mantener el equipo y la vista, y enfocar el resumen del club.
Dejar «Limpiar filtros» como acción secundaria para volver a todos los equipos.
Si el equipo del enlace ya no está en el calendario, ofrecer solo la limpieza.

En Agenda, cuando los filtros salgan por encima de las pestañas, mostrar debajo
una barra fija de 44 px con «Agenda» y el equipo activo o «Todos los equipos».
Ocultarla al regresar a los filtros, sin partidos visibles o sin equipos alternativos.
Abrir el selector desde abajo en móvil y desde la derecha en escritorio. Marcar
el equipo actual y devolver el foco a la barra al cancelar. Al elegir otro equipo,
conservar jornada y estado, y enfocar la fecha consultada. Dar prioridad a la
fecha enlazada si su título sigue visible. Si no hay partidos ese día, usar la
primera fecha posterior disponible o, si no queda ninguna, la última anterior.
En el selector, mostrar la fecha de referencia y los filtros activos de jornada
y estado. Conservar el orden alfabético. Solo si cambia el día, añadir junto al
club una flecha y la fecha corta en la zona del torneo, con año si cambia y
fecha completa para lectores de pantalla. Si el club no tiene encuentros con
esos filtros, indicar «Sin partidos» y permitir seleccionarlo.

En Por jornadas y Agenda, resumir solo los partidos visibles de cada grupo.
Con un único encuentro mostrar «1 partido», cualquiera que sea su estado.
Sin resultados oficiales mostrar el total de partidos. Con resultados parciales
usar «1 oficial de 3» o «2 oficiales de 3» y, si todos son oficiales, «3 oficiales».
Si hay varias jornadas o fechas visibles, colocar las flechas anterior y siguiente
junto a este resumen. En Por jornadas, el título abre una
cuadrícula de hasta cinco columnas con un máximo de 30 jornadas por bloque.
Reducir las columnas al ampliar el texto para evitar el desplazamiento horizontal.
Las flechas verticales avanzan una fila según las columnas visibles. Empezar
en el bloque del título pulsado, con su número destacado en lima. Mostrar los
números publicados aunque no sean consecutivos. Ajustar el ancho si hay menos
de cinco jornadas. Solo con más de 30, añadir el rango y las flechas de bloque.
Usar objetivos de al menos 44 px, anunciar el nombre completo de cada jornada
y permitir navegar con flechas, Inicio y Fin. Escape vuelve al título de origen.
En Agenda, abreviar la fecha del torneo en el encabezado. Abrir el selector
en el mes y año de esa fecha, con el día seleccionado en lima y una marca.
Listar el número de día, el día de la semana y la cantidad de partidos visibles.
Anunciar la fecha completa con año y cantidad. Las flechas recorren solo meses
con partidos tras aplicar los filtros y se ocultan si hay un solo mes. Mantener
el mes a la vista al desplazar los días. Conservar la lista
completa, los filtros y la vista al saltar y llevar el foco al encabezado de destino.
Al abrir una jornada desde un enlace compartido o un QR, enfocar y destacar el
mismo encabezado que desde la portada sin cambiar el fragmento de la URL.
Destacar la cabecera enlazada con un fondo tenue, un contorno interior fino y
el título en lima. Conservar la posición del título, el recuento y las flechas.
En Por jornadas y Agenda, el resaltado sigue el destino visible del enlace. Si
no hay destino visible, dejar las cabeceras neutras. Mantener el foco de teclado
distinguible y la franja lateral reservada al equipo seleccionado.
Sin JavaScript, conservar las flechas como enlaces en la vista por jornadas. Si solo
hay una sección, mostrar el título y el recuento sin controles de salto.

En Por jornadas y Agenda, si se filtra por equipo, destacar solo su nombre y escudo
en cada fila con fondo de selección tenue, nombre en negrita y una franja lima.
En móvil la franja queda a la izquierda y en filas anchas junto al marcador.
Anunciar la selección a los lectores de pantalla. Mantener el orden local–visitante
y retirar el destacado al volver a «Todos los equipos».

En las listas de portada, calendario y ficha de equipo, adaptar cada partido al
ancho de la lista. En espacios estrechos, colocar fecha y estado sobre los equipos
y alinear cada marcador con su equipo. En las listas de portada y en Agenda,
anteponer a la hora del torneo un indicador neutro de la jornada publicada
(«J4» en español, «R4» en inglés) y anunciar la jornada completa al lector de
pantalla. En Agenda, identificar cada partido aunque coincidan varias jornadas
en una fecha. Omitir la etiqueta en Por jornadas y en la ficha de equipo. Conservar el orden
cronológico aunque las jornadas se repitan. Si hay dos partidos oficiales, mostrar
P1 y P2 en el orden publicado, sin inferir un global. En listas anchas, centrar
el marcador entre los equipos. Mostrar los goles y el origen solo para resultados
oficiales. En las filas de partidos programados, alinear las horas a la izquierda.
Mostrar primero la hora, la ciudad y la fecha del torneo. En Agenda, la cabecera
del día ya indica esa fecha. Si la zona del espectador difiere, añadir debajo
«Tu hora» con la hora y la fecha locales, incluso si cambia el día.

En Bracket, por debajo de 40 rem, usar la cabecera compacta de la portada.
Mostrar formato, región, equipos, fechas y progreso después de Cuadro o Lista,
antes del pie de página. Desde 40 rem, mantener esos datos en la cabecera.

Si no hay cruces publicados, explicar qué cuadro corresponde al formato. Mostrar
el formato en la fila de acceso a Tabla para liga con playoffs y grupos con
eliminación, o a Calendario para eliminación directa. Si ya terminó el torneo,
evitar prometer futuros cruces. En liga y sistema suizo, mantener la pestaña
oculta y explicar en los enlaces directos que no hay eliminatorias, con acceso
a Tabla.

En el cuadro, seguir a un equipo destaca su última ronda asignada. La lista filtrada
muestra sus cruces desde esa ronda hacia atrás, sin adelantar rivales. Si el cruce
destacado está programado, usar en Cuadro y Lista el mismo diseño de la portada.
Colocar «vs» entre los rivales y los horarios debajo, con la ciudad y la fecha
de cada zona. Si coinciden las zonas, centrar el único horario del torneo.
Debajo, resumir los resultados en filas
con ida y vuelta separadas y en orden local–visitante. En los descansos, alinear
«Descanso» a la derecha del encabezado del cruce y mostrar el equipo debajo,
sin hora ni marcador. Solo se anuncia el campeón confirmado de la competición
finalizada. Compartir conserva la ruta pública y los filtros válidos de equipo, vista
del cuadro o tipo de ranking. En las cabeceras públicas, mantener «Compartir» compacto
con un área táctil de 44 px. Antes de cargar JavaScript o sin él, desplegar bajo la
barra el enlace público completo y seleccionable. Si se abrió durante la carga,
mantener el campo y la selección hasta cerrar el desplegable. Con JavaScript activo,
usar el menú del sistema, con copia del enlace como alternativa.

En Cuadro y Lista, abrir el mismo `AdaptiveDialog` desde cada cruce. En Lista,
solo el título del cruce abre el detalle. Usar texto lima con el icono de ampliar
y un área táctil mínima de 44 px. Mostrar «Cruce 1» bajo el título de cada ronda
y «Ronda 2 · Cruce 1» cuando se filtra por equipo. Mantener el estado, los
marcadores y los horarios como texto de consulta.
El detalle incluye la ronda, el cruce, el estado y los nombres
completos. Mostrar los horarios de cada zona si está programado, los marcadores
publicados por separado si es oficial y solo el equipo si descansa.
En el detalle de la final de la última etapa, sustituir «Ganador» por un trofeo
y «Campeón» en la misma línea solo si el ganador oficial coincide con el campeón
publicado de la competición finalizada. Conservar la fecha debajo del resultado.
En ese mismo caso, la tarjeta del campeón ofrece «Ver final» bajo el nombre en
Cuadro y a su derecha en la lista completa. El atajo del trofeo enfoca la acción
sin abrir el detalle. Si no hay acción, enfoca la tarjeta. Sin JavaScript,
mantener visible el nombre y omitir el botón.
Cerrar devuelve el foco al control que abrió el detalle. «Seguir a un equipo»
solo admite clubes conocidos. Al elegirlo, conservar la vista y llevar el foco
al selector. Activar el botón y mostrar el icono tras la hidratación.
En Bracket, mantener «Cuadro», «Lista» y el selector «Equipo» en una fila con y
sin JavaScript. En móvil, mostrar debajo los contadores de estado o el club seleccionado
con el número de cruces asignados y la acción de quitar el filtro. En escritorio,
usar el espacio entre las vistas y el selector para ese resumen. Sin JavaScript,
las vistas y las opciones del desplegable nativo son enlaces. Al cambiar de vista,
conservar el equipo válido. Al elegir un club o quitar el filtro, conservar la vista.
Omitir el selector si aún no se conocen clubes. Ambas vistas deben ser legibles sin JavaScript.

Desde un resultado oficial o un descanso, mostrar el siguiente cruce solo si hay
una conexión inequívoca en la misma etapa y el ganador o el equipo que descansa
ya ocupa la plaza publicada. Mantener el descanso sin hora ni marcador.
No deducir el pase del marcador ni de una plaza genérica de ganador. Antes de las
acciones de seguimiento, reutilizar la vista previa del cruce con escudos o
iniciales, «Siguiente cruce», la ronda y los rivales en orden local–visitante.
Respetar las plazas pendientes y los descansos sin inventar un rival.
Abrir el cruce en el mismo detalle. Volver recupera el foco en la acción de origen
y Escape devuelve el foco al cruce que abrió el detalle.

Cuando una plaza identifica al ganador de un cruce anterior de la misma etapa,
mantener la plaza con un signo de interrogación hasta que se publique el equipo.
Debajo del horario o resultado, mostrar una vista previa por cruce de origen
en orden local–visitante. Incluir ronda, cruce y los equipos o plazas publicados.
En un descanso, mostrar solo el equipo y «Descanso». La vista previa completa
abre el partido dentro del detalle. Sin una referencia válida, conservar el texto
de la plaza sin vista previa. Volver recupera la vista previa y Escape devuelve el foco
a la tarjeta inicial. Consultar otros cruces conserva el filtro y la URL.

En Cuadro, la ronda y el número de cruce del resumen del equipo permiten centrar
y enfocar su tarjeta exacta sin abrir el detalle. La flecha hacia arriba de los
accesos de ronda devuelve el foco al resumen. Si el cuadro cabe completo, Escape
desde la tarjeta permite volver al resumen. Sin JavaScript, conservar la ronda
y el cruce como texto en ambas vistas.

Si el cuadro no cabe, mantener los accesos a las rondas bajo la navegación del
portal. Usar los números publicados y mostrar el trofeo solo si hay una tarjeta
de campeón. El indicador señala la columna visible o enfocada, sin atribuir
avances deportivos. Al elegir una ronda, centrar y enfocar el cruce del equipo
seguido o el primero disponible. Escape desde la tarjeta vuelve a los accesos.
Deslizar y saltar entre rondas conservan el filtro y la URL.

En Lista sin filtro de equipo, repartir el ancho entre las rondas disponibles.
Usar las filas de partido del calendario para alinear equipos y marcadores. Conservar
los dos resultados oficiales por separado y mostrar el ganador publicado o «Ganador
por definir». Un descanso muestra un solo equipo y el estado. Si hay horario
programado, colocar las horas compactas del torneo y del espectador debajo de los
rivales, aunque falte por definir alguno de ellos.

En Tabla, si todas las clasificaciones están vacías, colocar el podio junto al
título y explicar que la tabla aparecerá con el primer resultado oficial. Ofrecer
«Ver calendario» debajo del texto y, desde 40 rem, a la derecha en la misma fila.
Abrir el calendario de la competición sin filtros, aunque aún no haya fechas.

Cuando haya filas, abrir con el resumen estadístico antes de la clasificación oficial.
Distribuir líder, mejor ataque, mejor defensa y resultados en dos columnas en móvil y
cuatro desde 64 rem. Con 17 rem o menos de ancho útil, apilar las tarjetas para admitir
texto ampliado. Omitir el líder global con varias tablas. En teselas estrechas
priorizar etiqueta, cifra y contexto sobre el icono. Mostrar la actualización junto a
la tabla una sola vez.
En móvil, mantener visibles posición, equipo, forma, PJ, DG, Buchholz si corresponde
y puntos netos con las deducciones aparte. «Más estadísticas» despliega G, E, P,
GF y GC debajo de cada equipo. Usar el mismo contorno compacto y área táctil de
44 px que «Compartir» para mostrar y ocultar las estadísticas, también sin
JavaScript. Conservar el estado y el foco al cargar los scripts. En escritorio
son columnas. Con varios grupos, en móvil (< 48 rem) el título de cada grupo
abre el menú de grupos y las flechas permiten ir al anterior o al siguiente,
como en Calendario. Marcar el grupo actual y desactivar las flechas en los
extremos. En escritorio o sin JavaScript, mantener el índice de enlaces y la
vuelta a «Grupos». Conservar los enlaces directos y llevar el foco al título
de destino. Todas las tablas siguen visibles en el orden y con el corte publicados.
Con varios grupos, junto a las flechas en móvil o al enlace «Grupos» en escritorio,
ofrecer un icono de compartir de 44 px con el nombre del grupo en su etiqueta
accesible. Usar el enlace público de Tabla y el fragmento del encabezado publicado.
Usar la etiqueta única del grupo para que el enlace no cambie al reordenar las
tablas. Si la etiqueta se repite, distinguir las tablas por su posición.
Sin JavaScript se puede seleccionar el enlace sin cerrar «Más estadísticas».
El botón de la cabecera sigue compartiendo la tabla completa.
Al volver desde la ficha con «Volver a la tabla», centrar y enfocar la fila de
origen si coinciden la tabla, el grupo, la etapa y la referencia pública del
equipo. El contorno lima y el fondo tenue duran mientras la fila tenga el foco.
Guardar el origen solo en el historial de navegación. Si falta la referencia
o ha cambiado la tabla, no elegir otra fila por nombre o posición.

En Tabla y en la ficha del equipo, mostrar los últimos cinco resultados de forma
publicados, con el más reciente destacado a la derecha. Si hay entre uno y cuatro,
completar a la izquierda con puntos decorativos. Si falta toda la serie, omitir
la tira en móvil y en la ficha. En la columna Forma de la tabla de escritorio,
mostrar una raya y anunciar que la forma no está disponible. No deducir resultados
a partir de los totales de la clasificación.

En Rankings, Equipos y la página pública de la organización, integrar la búsqueda
y el selector de equipo, grupo o estado en una fila con un único contorno y un
separador corto. Cada control mantiene su foco de teclado y un área táctil de
44 px. Sin selector, la búsqueda ocupa su contenedor completo. En Equipos sin selector,
limitarlo a 16 rem desde 40 rem. En Rankings, reservar 22 rem al control combinado
desde 64 rem. En móvil, aprovechar todo el ancho.
La × limpia solo el texto. «Limpiar filtros» restablece también el selector.
Ambas acciones devuelven el foco al buscador. Mantener visibles los resultados
publicados mientras los controles esperan a que cargue JavaScript.

En Rankings sin filas publicadas, identificar la categoría y explicar su criterio
una sola vez junto a la ilustración. «Ver calendario» abre el calendario completo
de la competición. Mostrar en esa fila el número de partidos oficiales sobre el
total publicado cuando se conozca y el total sea positivo. Una categoría sin
estadísticas no implica que falten resultados oficiales. Si la búsqueda no tiene
coincidencias, conservar los filtros y la acción para limpiarlos.

En los líderes de portada y en rankings, destacar al primer jugador de cada listado
junto a su club, partidos y cifra. Mostrar el margen frente al siguiente jugador
publicado a partir de las cifras visibles o indicar que coinciden, sin cambiar el orden oficial.
En portada, colocar «Líderes individuales» y «Ver rankings» sobre una franja
con el fondo tenue del partido destacado. Usar una cifra lima grande a la izquierda
del jugador, club y PJ. Desde 54 rem de ancho del bloque, distribuir las categorías
en columnas con icono y nombre arriba y la comparación bajo un separador.
En móvil y en la columna lateral, apilar las categorías en filas, con la comparación
bajo el club y la flecha en el extremo derecho. Con texto ampliado y muy poco ancho,
pasar la cifra encima del nombre. Omitir la comparación si solo hay un jugador y
enlazar cada bloque completo a su categoría.
El filtro de equipo conserva las posiciones generales y destaca al primero de ese club.
Al cambiar de categoría, recordar el equipo aunque no figure en la lista intermedia.
Compartir conserva el equipo solo si figura en la categoría. La búsqueda libre se queda
en la página. En móvil, mantener el resumen encima de la búsqueda y el club bajo
el jugador. Desde 64 rem, usar todo el ancho para la tabla y separar el equipo
en su propia columna. Alinear categoría y recuento con el buscador. Destacar
al líder en su propia fila con corona, ventaja o empate, cifra y «Detalles».
Desplegar el rendimiento justo debajo de esa fila y comparar con el siguiente jugador
publicado del mismo ámbito. Mostrar club, cifra, PJ y promedio por partido cuando
corresponda. Si solo hay un jugador, mostrar su rendimiento individual. El rating
ya es un promedio. Mantener los datos de la categoría como contexto secundario.
Si el texto de búsqueda oculta la fila, conservar el líder, «Detalles» y su estado en
el resumen sobre la tabla. Nunca atribuir el liderato a otra coincidencia.

En Equipos sin participantes confirmados, usar la misma disposición que en el
calendario vacío. La fila «Reglamento» muestra el formato publicado y abre las
reglas de esa competición. Si ya finalizó, omitir el aviso de futuras inscripciones.
Cuando la búsqueda no devuelva coincidencias, conservar la opción de limpiar filtros.

En Equipos, buscar por nombre y filtrar por grupo cuando haya varios. Usar una lista
continua con separadores. Colocar la posición y la tabla bajo el nombre, con los puntos
netos y las sanciones por separado. Mostrar las demás clasificaciones del equipo debajo,
sin repetir los enlaces. En móvil, situar el balance y la forma en la segunda línea.
El botón de calendario conserva un área de 44 px y un nombre accesible que incluye al
equipo. Desde 64 rem, alinear el balance, la forma y los puntos en columnas y mostrar
«Ver partidos» junto al icono. Si falla la tabla, conservar los enlaces al equipo y a
sus partidos.

Al abrir una ficha desde Equipos, «Volver a la lista» y Atrás recuperan la búsqueda
y el grupo de esa visita. Enfocar el club por su referencia pública, con un contorno
lima mientras la fila tenga el foco. Descartar los filtros que ya no estén disponibles.
La búsqueda queda en el historial local y fuera de los enlaces compartidos. Desde
un enlace directo o sin JavaScript, «Todos los equipos» abre el directorio completo.

En la ficha de equipo, si hay una sola tabla, reunir nombre, posición, grupo o tabla,
puntos netos y sanción en la cabecera. Debajo van el balance y la forma reciente.
Con varias tablas, mantener una fila por clasificación. Destacar el último marcador
oficial y ordenar los demás del más reciente al más antiguo. Mostrar el total de
cuentas junto a «Plantilla». En móvil, colocar la plantilla en dos columnas después
de los resultados. En escritorio, va a la derecha de la ficha en una sola columna.

En Reglamento, abrir con las etapas publicadas. Mostrar los puntos de victoria,
empate y derrota junto al enlace a la tabla. En eliminatorias, dar prioridad al
criterio de pase y enlazar el cuadro. Los puntos de la etapa se pueden desplegar.
Separar el orden de la tabla de la resolución de un cruce empatado y mostrar
las reglas de la plataforma a la derecha en escritorio.

Sin reglas publicadas, mostrar el formato y una sola fila de acceso. Si hay partidos
publicados, abrir el calendario y mostrar cuántos son oficiales cuando el recuento
sea coherente. En su defecto, abrir Equipos con el número de confirmados si hay al
menos uno. Si tampoco hay equipos confirmados, abrir la portada.

En la página pública de la organización, conservar el orden de las competiciones
listadas por la API. «Publicada» indica visibilidad. Evitar cualquier señal de
actividad en directo. En cada tarjeta, agrupar la imagen, el nombre, el formato
y las fechas en un enlace a la portada. A la derecha, separar «Partidos» con
un divisor vertical y un icono de calendario. El nombre accesible del enlace
incluye el torneo. Omitir la insignia de estado solo si ya se filtra por ese estado.
A partir de cuatro competiciones, permitir buscar por nombre y filtrar por estado
si hay varios. Compartir usa la ruta pública de la organización sin los filtros locales.
Si los filtros dejan visible solo una parte de la lista, mantener el número de
resultados en el título y ofrecer «Ver las N» con el total de competiciones listadas.
La acción borra nombre y estado, conserva el orden y devuelve el foco al buscador.
Si todas siguen visibles con filtros activos, conservar «Limpiar filtros».
Al volver con Atrás desde la portada o «Partidos», recuperar el nombre y
estado de esa entrada del historial. Si la clave del torneo sigue en los resultados,
enfocar su tarjeta y mantenerla visible con un borde lima mientras tenga el foco.
Una visita nueva al directorio empieza sin filtros. Compartir conserva la URL canónica.
En listas con resultados, cuando el buscador salga por completo por arriba de la
pantalla, fijar un resumen con el nombre buscado y el estado activo. Acortar el
nombre antes que el estado. Sin filtros, mostrar «Todas las competiciones».
«Editar» devuelve el foco al buscador y selecciona el texto sin borrar el estado.
Al reaparecer el campo, retirar el resumen. Mantener visibles la tarjeta de regreso
y los enlaces que reciban el foco del teclado.
Si la organización es pública y la lista está vacía, colocar la ilustración del estadio
junto a «No hay torneos en la lista» y orientar al espectador al enlace del mensaje.
Evitar afirmar que no hay torneos públicos o revelar competiciones no listadas.
Cuando el estado elegido oculte todas las coincidencias por nombre, indicar
cuántas se recuperarían y ofrecer «Quitar filtro de estado». Conservar el texto
original y el orden del directorio. Si tampoco coincide el nombre, mostrar
«Limpiar filtros» para restablecer ambos controles. Devolver el foco al buscador.

Al ampliar el texto al 200 %, el portal se ajusta al ancho de la ventana. Los filtros y
botones admiten varias líneas. Cuando no caben los dos equipos y el marcador en una fila,
se apilan en orden local, marcador y visitante. Las pestañas y tablas conservan su propio
desplazamiento horizontal sin ensanchar la página.

En el cuadro de eliminatorias, cada tarjeta cabe a lo ancho de la zona desplazable.
Las rondas, las tarjetas y sus conectores se ajustan juntos al tamaño de letra. La
vista Lista permite leer los nombres completos y conserva el filtro de equipo y los
marcadores de ida, vuelta y global.

En el calendario, «Compartir resultado» acompaña al marcador oficial con referencia pública
para imágenes, tanto por jornada como en agenda. El botón de la cabecera conserva el enlace a la
página. La acción del marcador abre una hoja en móvil o un diálogo en escritorio y devuelve el
foco al cerrarse sin perder los filtros. Si el dispositivo permite compartir archivos, «Compartir
imagen» abre el selector del sistema. En los demás dispositivos la acción principal es «Descargar
PNG». «Copiar enlace» ofrece una URL seleccionable si falla el portapapeles. Cancelar conserva la
vista previa. Si el resultado deja de estar disponible, se retiran las acciones del diálogo.

En las filas de «Por jornadas» y «Agenda», «Compartir partido» y «Compartir resultado»
aparecen en la esquina superior derecha de la tarjeta en móvil, a la altura de la fecha
u hora. El icono mide 14 px y el marco 28 × 28 px con radio de 8 px. A partir de 40 rem,
el botón se sitúa junto al estado, con un icono de 16 px y un marco de 32 × 32 px con radio de 9 px.
El área táctil mide 44 × 44 px. Al pasar el puntero o enfocar con el teclado se muestra
la acción en el idioma configurado. El nombre accesible incluye la acción y ambos equipos.
En la página individual del resultado, el botón conserva el texto.

En «Por jornadas», «Compartir jornada» aparece junto al título si al menos dos encuentros
forman una jornada completa y todos se pueden compartir. El título, el filtro y la imagen
identifican la fase y el número de jornada. Una jornada de liga y una ronda de playoffs
con el mismo número tienen enlaces y exportaciones independientes. Los encuentros de
cada jornada deben ser todos futuros o todos
oficiales. Se oculta en Agenda, en jornadas mixtas o con resultados pendientes y cuando un
filtro deja fuera algún encuentro. Al abrir o volver a la pestaña se consulta el calendario
público. Se actualizan los horarios y marcadores. Si cambia el conjunto de encuentros,
su estado o su disponibilidad, se retiran el texto y las acciones.

La vista previa es un texto de solo lectura en el idioma configurado. Muestra la competición
y la jornada. Para partidos futuros, agrupa los equipos por fecha y hora local de inicio,
con zona horaria y desfase UTC. Para resultados oficiales, ordena los marcadores por hora
de inicio, conserva cada partido de una serie por separado y señala el origen administrativo.
«Copiar texto» incluye un único enlace al calendario con el ancla de la jornada, sin
filtros. «Copiar enlace» copia solo esa dirección. Si falla el portapapeles, se selecciona
el texto completo o solo el enlace según la acción elegida, dentro de la misma vista previa.
Cuando está disponible, «Compartir» aparece debajo de las dos acciones de copia y abre el
menú del dispositivo. Al cancelar se conserva la vista previa y al cerrar se vuelve al botón.

«Imagen única» vuelve a comprobar el calendario y compone en el navegador un PNG con
todos los encuentros, sin pedir los PNG individuales. Publicación mide 1080 × 1350 e
Historia 1080 × 1920. Muestra la competición, jornada, escudos y marcadores oficiales
por partido o las fechas y horas en la zona de la competición. Los escudos verificados
proceden del detalle público de cada encuentro. Si falta un escudo o no se puede cargar,
solo ese equipo usa iniciales. Al cambiar de formato se reutilizan los escudos. Si un
detalle no coincide con el calendario o deja de ser público, se retira toda la imagen.
A partir de 11 encuentros el QR y el dominio pasan a la cabecera para dar más altura
a los cruces. El QR apunta a la misma jornada que el enlace del texto. El texto accesible conserva los nombres completos. Se puede ampliar, descargar,
copiar el texto o el enlace y, si el dispositivo lo admite, compartir un archivo con un
toque. Al cerrar se libera la imagen y se vuelve al texto. Si se pierde el acceso se
retira la vista previa. Las copias ya descargadas quedan fuera del portal.

«Imágenes · ZIP» permite elegir Publicación (4:5) o Historia (9:16) antes de solicitar
las imágenes de una jornada. Prepara un PNG por encuentro en el idioma configurado y
los numera por orden de inicio. Muestra el avance y permite cancelar o reanudar tras un
error. Si el servidor indica cuánto esperar al alcanzar el límite, conserva el progreso
y reanuda desde el primer archivo pendiente. Permite cancelar durante la espera. Tras dos
reintentos automáticos o sin un plazo válido, ofrece «Reanudar».
Antes de ofrecer «Descargar ZIP», comprueba de nuevo cada versión y el calendario.
Si cambia la jornada o se pierde el acceso, se descarta el archivo completo. El cierre
del diálogo de imágenes libera los archivos temporales y vuelve al texto de la jornada.
Al llegar la hora de inicio se vuelve a consultar la jornada programada.

Si el dispositivo acepta el conjunto completo, «Compartir imágenes» abre el menú del
sistema con los PNG individuales, en el mismo orden que el ZIP. Cuando el dispositivo lo
permite, incluye el texto de la jornada y un único enlace directo al calendario. El envío
siempre requiere pulsar el botón.
«Descargar ZIP» sigue disponible si se cancela o falla el envío, o si el dispositivo solo
acepta una imagen. Al volver a la pestaña, se ocultan ambas acciones mientras se comprueban
las versiones y la jornada. Si siguen vigentes, se reutilizan los mismos archivos.

En resultados, partidos, tablas y campeones, la imagen, su descripción, el texto compartido
y el código de idioma del archivo siguen automáticamente el idioma configurado en Futrob.
El diálogo permite elegir el formato y, en la tabla, la página. El enlace público es el mismo
en ambos idiomas. Durante la carga se retiran la imagen anterior y sus acciones.

Antes de ofrecer «Compartir imagen» o «Compartir imágenes», se comprueba que el
dispositivo admite todos los archivos seleccionados por sí solos. Se usa la primera
combinación que acepta con los mismos PNG, en este orden de preferencia.

1. Título, texto y enlace.
2. Texto y enlace sin título.
3. Texto con el enlace al final en un único campo.
4. Enlace sin texto.
5. Solo imágenes.

En los dos últimos casos la vista previa avisa qué se enviará. Si no se pueden adjuntar
todos los PNG, se mantiene la descarga del PNG o del ZIP sin reducir el conjunto.
Cada pulsación abre el menú del sistema una sola vez. Cancelar o denegar el envío
conserva la selección. Reintentar o copiar el enlace requiere otra acción explícita.

Si el servidor limita la preparación del PNG, la vista previa indica cuánto esperar
antes de reintentar. Si no se conoce el plazo, pide esperar un momento. El reintento
es manual y conserva el formato. Una imagen retirada deja de ofrecer reintentos.

Al tocar la vista previa o activar «Ampliar imagen» con el teclado, el mismo PNG se abre
ajustado al ancho del visor. «Tamaño real» permite recorrer los detalles en ambos ejes con
gestos o flechas. «Ajustar al ancho» vuelve a la escala inicial. El cierre queda visible y
devuelve el foco a la vista previa sin cambiar el formato ni la página de la tabla. La imagen
ampliada desaparece si la vista previa deja de estar disponible.

Cuando el navegador permite copiar imágenes PNG y no admite compartir archivos, «Copiar
imagen» aparece junto a «Descargar PNG». Copia solo la imagen de la vista previa, con el formato
y la página elegidos. La confirmación distingue la imagen del texto y del enlace. Si falla el
portapapeles, se puede volver a intentar o descargar el PNG sin perder la selección.

«Copiar texto» prepara un mensaje con los datos de la imagen y un solo
enlace público al final. Identifica cada
partido de una serie y conserva los nombres completos. En la tabla usa abreviaturas de las
columnas y solo las filas de la página elegida. El texto alternativo mantiene los nombres
completos de las columnas. «Copiar enlace» conserva la URL sola. Ambas acciones se distinguen
en la confirmación. Si falla la copia, el mensaje aparece seleccionado en un campo de solo
lectura y la imagen se adapta al espacio restante. El formato y la página siguen disponibles.
La copia manual del enlace también enfoca y selecciona la URL completa en cada intento.
Al cancelar el envío, el foco permanece en «Compartir imagen». Con texto ampliado, las
acciones pasan a una columna desplazable bajo la cabecera y el cierre sigue visible.

Al abrir el enlace público de un resultado con imágenes habilitadas, «Compartir resultado»
es la acción principal debajo del marcador. Abre el mismo diálogo que el calendario y devuelve
el foco al botón al cerrar. «Ver calendario completo» sigue disponible junto a la acción en
escritorio y debajo en móvil. Si las imágenes están desactivadas, solo se ofrece el calendario.
La página vuelve a consultar el resultado al abrir el diálogo para reflejar correcciones y retiradas.

«Compartir partido» aparece en partidos futuros habilitados del calendario. Conserva los
formatos, márgenes, equipos y controles de «Compartir resultado». En el centro se lee «VS».
Debajo de los equipos se muestran la fecha local y la hora de inicio en lima, en formato de
24 horas con el desfase UTC de la competición para esa fecha. No se muestra marcador ni sello
oficial. El QR y «Copiar enlace» abren el calendario vigente. Una aprobación anterior al
inicio sustituye la acción del partido por la del resultado al actualizar el calendario.

«Compartir campeón» aparece en Portada cuando la competición finalizada permite difundir el
título. Se mantiene la acción de enlace de la cabecera. En el PNG, la copa y el nombre de la
competición preceden a «CAMPEÓN» en lima. Dos ramas de laurel enmarcan el escudo verificado
o las iniciales del ganador. El nombre del equipo se ajusta a dos líneas y se conserva completo
en el texto alternativo. El QR y «Copiar enlace» llevan a la portada. Se usan los mismos
formatos, controles y estados del resultado.

«Compartir tabla» se ofrece por tabla oficial apta en la sección Tabla. Si hay más de cinco
equipos, el selector muestra los puestos de cada página sin mezclar grupos. Al navegar por
las opciones se mantiene la posición de la tabla detrás del diálogo. Al cerrar se vuelve al
botón «Compartir tabla» del mismo grupo sin desplazar el documento. El PNG conserva
el orden oficial y destaca los puntos netos en lima. Incluye posición, nombre, partidos jugados,
diferencia de goles o Buchholz en suizo, descuentos y retiros. El texto alternativo conserva
los nombres completos. La tabla y el PNG indican la hora de actualización en UTC. El QR y
«Copiar enlace» llevan a la tabla completa del grupo. Si cambia la versión, se retiran las
acciones y se indica que hay que actualizar la página.

Si la tabla tiene varias páginas, la vista ampliada permite avanzar y retroceder dentro del
mismo grupo. Entre las flechas se anuncian los puestos visibles y la página actual. Al cambiar
de página se ajusta la nueva imagen al ancho. Durante la carga se retira la anterior y se
mantiene la navegación. Al cerrar el visor, el selector, la imagen, el texto y las acciones de
compartir corresponden a la última página elegida. Se mantienen el formato y el enlace del grupo.

Si hay varias páginas y la vista previa está lista, debajo del selector se ofrecen
«Imagen única» y «Todas». «Imagen única» reúne todas las filas de la tabla o grupo en un
PNG de Publicación (1080 × 1350) o Historia (1080 × 1920). Si la tabla ya cabe en una
página se usa el PNG existente. La vista completa se abre en el formato seleccionado.
Cambiarlo dentro de esa vista conserva la página y el formato de origen al volver.
A partir de 13 equipos el QR y el dominio comparten la cabecera con la competición y la
fecha de actualización. El resto de la zona segura queda disponible para la clasificación.

En las tablas de hasta cinco equipos, cada página de las tablas largas, el ZIP y la imagen
única, el escudo verificado va entre la posición y el nombre, sobre un círculo claro.
Cada equipo conserva sus colores y su lugar en la clasificación, incluso si hay nombres
iguales. Si falta un escudo o la imagen no carga, se usan las iniciales de ese equipo.
La imagen única reutiliza los escudos al cambiar de formato y vuelve a consultarlos al
regresar a la pestaña. Un cambio de escudo invalida todas las páginas del grupo.

Antes de componer el PNG en el navegador, al cambiar de formato y al regresar a la pestaña,
se consulta la tabla pública y se comprueban las versiones de todas las páginas del grupo.
Durante la comprobación se ocultan las exportaciones. Un fallo temporal permite reintentar.
Si cambia la tabla o se pierde el acceso, se retira la vista. El portal no puede revocar las copias ya
descargadas. En tablas largas se lee cada columna de arriba abajo,
de izquierda a derecha. La imagen destaca el primer puesto y los puntos netos. El texto
accesible y «Copiar texto» conservan los nombres completos y el enlace del grupo.

«Todas» conserva el envío por páginas.
En navegadores sin envío de imágenes se llama «Todas · ZIP». Prepara los PNG numerados
del grupo actual, en el formato elegido y el idioma configurado. El diálogo muestra el
avance y permite cancelar. Si se interrumpe la preparación, «Reanudar» conserva las
páginas listas mientras siga abierto el diálogo.

En «Tabla completa», «Copiar tabla» reúne las filas de todas las páginas del grupo en
orden oficial, con un solo encabezado, la actualización en UTC y un único enlace al final.
Usa el idioma configurado y las mismas columnas que «Copiar texto». Está disponible
cuando todas las páginas están listas. Si el portapapeles falla, el texto se muestra
seleccionado para copiarlo manualmente. Se conservan la descarga y el envío de imágenes.

Cuando el navegador acepta el conjunto completo, «Compartir imágenes» abre el menú
del sistema con los PNG en orden. Si el dispositivo lo permite, incluye el nombre de la
competición, la identificación de la tabla, la hora de actualización y el enlace del grupo.
«Descargar ZIP» está
disponible en cuanto estén listas todas las páginas. Si se cancela el envío o falla,
se puede volver a intentar o descargar el ZIP. Si al regresar se comprueba el acceso,
las acciones se ocultan hasta confirmar la misma versión. Una versión retirada invalida
la exportación completa. Al cerrar se conservan la página y el formato y se descartan
los archivos temporales.

La propuesta de premio individual vive solo en Storybook, en «Product / Public portal /
Player award preview». Muestra un alias ficticio, el premio, la cifra con su unidad, los
partidos jugados, el equipo y la competición. La marca «DEMO» permanece en ambos formatos.
Las acciones son simuladas. Si falta la decisión oficial o la autorización de difusión, la
demo omite la identidad y la acción. La retirada durante la interacción sustituye la imagen
y los controles por un aviso genérico. El primer puesto de un ranking y el nombre de una
cuenta de juego no acreditan un premio ni autorizan su difusión.

La vista previa del resultado oficial presenta el PNG real con texto alternativo en ES o EN.
Publicación usa 1080 × 1350 y reserva 72 px a los lados y 96 px arriba y abajo. Historia usa
1080 × 1920 y reserva 84 px a los lados, 250 px arriba y 320 px abajo. Ambas muestran
competición, etapa y jornada, escudos o iniciales, nombres y marcador por partido en el orden
oficial. Lima destaca la cifra mayor de cada partido. Un empate conserva ambas cifras blancas.
El pie incluye Futrob, el sitio y un QR al resultado vigente. Las pestañas cambian el formato
con teclado y la acción de retorno abre el resultado sin vista previa.

La tarjeta horizontal de 1200 × 630 aparece al compartir el enlace de un resultado. Reserva
64 px laterales. Arriba lleva la competición y la marca Futrob. En el centro, los escudos o
iniciales y los nombres a dos líneas flanquean el marcador. En series de dos partidos, cada
marcador tiene su propia etiqueta. El pie muestra etapa, jornada y origen oficial. La tarjeta
enlaza directamente al resultado, sin QR ni una tercera pestaña de descarga. El texto
alternativo conserva los nombres completos y los dos marcadores cuando corresponda.

### Estados vacíos y permisos

- Ruta no aplicable al formato: omitir.
- Ruta aplicable sin datos: empty state con siguiente acción.
- Inicio sin muestra, club o calendario: ver [estados de Inicio](#vacio-centrado-de-inicio).
- Jugador sin club asociado en Mis partidos: empty state para asociar un club; el identificador de juego no alcanza.
- Si el periodo no contiene partidos, ofrecer «Quitar fechas» y permitir cambiar la modalidad.
- Jugador sin muestra en Mis estadísticas: empty state que explica la ausencia de apariciones para el contexto/periodo. En una vista de estadísticas oficiales, explicar que los datos aparecen tras aprobar resultados; no exigir invitación como condición universal.
- Sin permiso: 403 con salida segura; no disfrazar como vacío. Usar `AccessDeniedState`
  (`apps/web/src/shared/presentation/access-denied-state.tsx`): ilustración de permisos, copy ES/EN
  genérico o el de la página y una salida obligatoria que la ruta pasa como `<Link>` tipado
  (organización, competición…), nunca `<a href>`. Auditoría, Plan y Sanciones ya lo usan.
- Fallo de lectura recuperable: `RetryAlert` (mensaje + «Reintentar» que relanza la lectura real).
  `variant="warning"` cuando los datos anteriores siguen en pantalla. No componer
  `Alert variant="destructive"` + botón a mano.

### Estructura de página (`PageScaffold`)

`PageScaffold` (`apps/web/src/shared/presentation/page-scaffold.tsx`) es el marco de toda página
del shell: `h1` y subtítulo desde `pages.<id>.title` / `pages.<id>.subtitle`, slot `actions`
(`PageHeaderActions`), breadcrumb opcional y ancho.

| `width`   | Máximo          | Uso                                                 |
| --------- | --------------- | --------------------------------------------------- |
| `narrow`  | 36rem           | Formularios y ajustes de una columna                |
| `default` | 72rem           | La mayoría de pantallas operativas (cards y listas) |
| `wide`    | toda la columna | Tablas densas, calendario, bracket, auditoría       |

- `breadcrumb`: lista de `{ label, link? }`; los ancestros llevan su `<Link>` tipado y el último
  ítem es la página actual (`aria-current="page"`).
- `loading`: texto de carga anunciado **una sola vez** por el `LiveStatusRegion` que monta el layout
  (`useLiveStatus`). La página no monta su propio `role="status"`; el `aria-busy` va solo en la
  región que se está cargando.
- `fill`: estira la página al alto restante para un `EmptyState fill` centrado.
- Adopción por tandas: Ajustes de la organización, Resumen de competición (miembro) y Mis
  competiciones migrados junto a las que ya lo usaban. Las cabeceras armadas a mano con
  `PageHeader` restantes migran al tocarlas.

## Aceptación UX

Se conservan los IDs `UX-*` para trazabilidad. Son criterios de aceptación, no evidencia de pruebas realizadas.

### Alcance y coherencia

- **UX-SCP-001** Landing, web, app nativa y portal se identifican como Futrob y comparten tipografía, tokens y lenguaje visual; web y React Native mantienen render trees propios.
- **UX-SCP-002** La UI web y la app nativa React Native + Expo presentan ligas/copas EA SPORTS FC Clubs. No ofrecen fantasy, streaming propio, fútbol real ni OCR como camino feliz.
- **UX-SCP-003** La navegación base no cambia por formato; se ocultan destinos no aplicables (p. ej. bracket en liga pura).
- **UX-SCP-004** Toda UI de resultado distingue Enfrentamiento, Partido oficial, Partido EA y Serie (resolución).
- **UX-SCP-005** Candidatos EA y resultados oficiales tienen presentación visual distinta.

### Landing

- **UX-LND-001** Primer viewport: marca Futrob, una promesa, una frase de apoyo, CTA group y visual dominante del producto.
- **UX-LND-002** Explica el flujo EA → candidatos → selección → confirmación sin prometer automatización perfecta.
- **UX-LND-003** No hay métricas de clientes inventadas ni logos de sponsors.
- **UX-LND-004** En 360 px no hay scroll horizontal de página.
- **UX-LND-005** Todo CTA lleva a ruta o estado real.

### Shell y navegación

- **UX-NAV-001** La app muestra organización activa y, dentro de competición, la competición activa.
- **UX-NAV-002** Sidebar expandida/colapsada usable; iconos colapsados con nombre accesible.
- **UX-NAV-003** Web responsive usa Sheet; la app nativa usa tabs para destinos frecuentes + Más/Stack. Nada crítico queda solo en una sidebar oculta.
- **UX-NAV-004** Destino activo con `aria-current="page"` y no solo color.
- **UX-NAV-005** Volver desde detalle conserva filtros/scroll.
- **UX-NAV-006** URL directa de Encounter renderiza página completa.
- **UX-NAV-007** Sin permiso → 403 con salida segura (`AccessDeniedState` con `<Link>` tipado).
- **UX-NAV-015** En web móvil los comandos contextuales del shell siguen accesibles en la action bar inferior, con objetivos ≥ 44 px; las acciones de la página tienen prioridad y `⋯` solo aparece con acciones secundarias reales.
- **UX-NAV-008** Un registro exitoso entra directamente al onboarding; un login exitoso comprueba primero onboarding y, solo si está completo, resuelve organizaciones.
- **UX-NAV-009** La navegación personal distingue Mis partidos, Mis estadísticas, Datos de juego e Invitaciones sin mostrar una organización ficticia.
- **UX-NAV-010** `/player` no renderiza el espacio personal hasta confirmar que el actor completó el onboarding; si está incompleto o la comprobación falla, vuelve de forma segura a `/onboarding`.
- **UX-NAV-011** Invitados y organizadores atraviesan Cuenta; omitir los datos EA conserva un perfil personal utilizable.
- **UX-NAV-012** El organizador termina en la configuración de su competición draft sin una consulta de destino adicional.
- **UX-NAV-013** La app nativa conserva el contexto activo —espacio personal, club EA, organización o competición— al navegar entre tabs y al reanudar desde background.
- **UX-NAV-014** Un deep link de invitación recibido sin sesión reanuda la aceptación después del login/signup y nunca pierde ni registra el token en telemetría.

### Wizard / creación de competición

- **UX-WIZ-001** Configuración reanudable en cinco pasos: información (identidad/plataforma/modalidad), formato, reglas (1–2 partidos, independiente/agregado), participantes y revisión; publicación valida participantes y estructura.
- **UX-WIZ-002** Borrador guardable/reanudable.
- **UX-WIZ-003** Cambiar formato o partidos-por-enfrentamiento pide confirmación antes de borrar datos incompatibles.
- **UX-WIZ-004** Errores junto al campo + resumen enlazable.
- **UX-WIZ-005** La revisión muestra el resumen guardado (información, formato, reglas y participantes, cada bloque con Editar) junto a la vista previa y la lista para publicar. Las fechas son opcionales. Publicar exige reglas válidas y al menos `teams.min` equipos aprobados.
- **UX-WIZ-006** El onboarding del organizador crea solo la organización (zona horaria detectada del dispositivo, respaldo `UTC`) y asegura el perfil personal. El camino principal es intención → organización → confirmación. La cuenta de juego es un desvío opcional desde «Crea tu cuenta»; el stepper incorpora Cuenta solo si se elige. La primera competición se crea después desde el inicio de organización.
- **UX-WIZ-007** El Stepper de cinco pasos no produce scroll horizontal y en móvil anuncia número, total y nombre del paso actual.
- **UX-WIZ-008** Continuar no aparece en revisión. Abrir o cerrar inscripciones está en participantes y en revisión; publicar solo en revisión.

### Match Center

- **UX-MAT-001** Una fila permite identificar jornada/fecha, ambos equipos, marcador u horario, estado y acción.
- **UX-MAT-002** Mobile conserva identidad de ambos equipos; no colapsa a “A vs B” ambiguo.
- **UX-MAT-003** En series agregadas, el score primario y el agregado están etiquetados; no se confunden goles con “partido ganado”.
- **UX-MAT-004** Estados de selección/sync/disputa tienen texto e icono.
- **UX-MAT-005** Lista de candidatos muestra hora, resultado, duración, sides, jugadores clave y estado de uso.
- **UX-MAT-006** Asignar candidato a OfficialMatch 1/2 muestra preview antes de proponer.
- **UX-MAT-007** Confirmación rival, rechazo y contrapropuesta son acciones explícitas.
- **UX-MAT-008** Datos stale de sync muestran última actualización y acción de reintento segura.

### Reprogramación

- **UX-SCH-001** El usuario elige alcance: enfrentamiento completo o partido oficial concreto.
- **UX-SCH-002** Propuesta muestra horario anterior, nuevo, motivo y expiración.
- **UX-SCH-003** Historial de propuestas/contrapropuestas es legible y auditado en UI autorizada.
- **UX-SCH-004** Partidos aprobados no ofrecen CTA de reprogramación; el control aparece deshabilitado con razón.

### Standings, bracket y rankings

- **UX-STD-001** Tabla oficial legible en móvil con columnas prioritarias.
- **UX-BRK-001** Bracket tiene vista visual y lista accesible equivalente.
- **UX-BRK-002** Byes no muestran marcadores ficticios.
- **UX-RNK-001** Rankings muestran criterio y elegibilidad.
- **UX-RNK-002** Ranking de rendimiento de equipos está separado visualmente de la tabla oficial.

### Portal público

- **UX-PUB-001** Sin acciones de capitán/organizador.
- **UX-PUB-002** Sin candidatos internos, payloads EA crudos ni disputas privadas.
- **UX-PUB-003** Branding de competición visible; navegación por tabs claras.

### Accesibilidad y i18n

- **UX-A11Y-001** Web ofrece teclado completo, foco visible y restauración en diálogos; mobile expone labels, roles, hints y orden de lectura correctos a VoiceOver/TalkBack.
- **UX-A11Y-002** Contraste AA; estado no solo por color; targets ≥ 44 px en web touch y ≥ 44 dp en la app nativa.
- **UX-A11Y-003** Web respeta `prefers-reduced-motion`; mobile respeta la preferencia equivalente del sistema.
- **UX-I18N-001** Flujos críticos web y mobile en `es` y `en`.
- **UX-I18N-002** Horarios muestran zona de competición cuando el contexto de fixture lo requiere.

## Aplicación nativa (`apps/mobile`)

**Base técnica:** React Native + Expo (SDK 57), Expo Router, `react-native-svg`.

La marca y el lenguaje visual son los mismos que en web; cambia la plataforma de render.

### Unidades

| Web                  | Móvil       | Regla                                                                                |
| -------------------- | ----------- | ------------------------------------------------------------------------------------ |
| `rem` (1rem = 16 px) | `dp` / `pt` | Conversión fija `1rem = 16`. Los tokens no se redefinen.                             |
| px CSS               | dp/pt       | Igual equivalencia.                                                                  |
| OKLCH (`oklch()`)    | sRGB hex    | RN no interpreta `oklch()`; `@futrob/ui-tokens` resuelve a hex al construir el tema. |

### Medidas y densidad

- La altura universal de control se mantiene: **44dp** (`--control-height`).
- **`dense` no existe en móvil**: toda superficie es touch; nunca por debajo de 44dp.
- Rampa de esquinas idéntica (`corner-xs…full`) convertida a dp.
- Sin hover ni focus-visible análogo: estados `pressed`/`focused` nativos con los mismos
  tokens (`--primary-hover`, `--ring`, `--muted`).

### Tipografía

- Satoshi (pesos 400/500/700 estáticos autohospedados vía `expo-font`; descargados con verificación
  SHA-256 en `apps/mobile/assets/fonts/` al ejecutar `npm run fetch:fonts` o los scripts de Expo,
  sin rastrear binarios en el repositorio público).
  Cada peso se carga como una familia propia (`Satoshi-Regular`, `Satoshi-Medium`, `Satoshi-Bold`):
  el peso lo elige `fontFamily` y nunca se combina con `fontWeight`, porque Android buscaría una variante
  bold inexistente y caería a la fuente del sistema. Como Fontshare no distribuye un archivo estático
  `600` (y la licencia prohíbe modificar las fuentes), el rol `semibold` mapea a `Satoshi-Bold`.
- Mismos roles `typography.*`; tamaños convertidos rem→dp; `letterSpacing` derivado de
  `em × tamaño` del rol. `typography.headline` (Barlow Condensed) es solo de la landing web.
- `typography.label` usa tracking ligero (`0.04em`). Mayúsculas son opt-in (p. ej. kicker de landing), no el default;
  cuando se usan, aplicar `--tracking-caps` (`0.06em`).
- `typography.score` aplica `fontVariant: ["tabular-nums"]` también en nativo; las pantallas no lo repiten.

### Color y tema

- Grafito + Lima en ambos modos, resuelto desde `GRAPHITE_LIME_THEME`; misma semántica web/nativa.

### Primitivas móviles

Viven en `apps/mobile/src/ui/` — espejo de contrato, no de implementación:

- `Text` (roles cerrados), `Button` (`primary | secondary | outline | ghost | destructive`),
  `Input` (label + error + hint + estado no editable), `Card` (`flat` con título `title`),
  `List` / `ListItem` / `ListSection`, `Dialog` (bottom sheet modal), `Tabs` (`line` \| `pills`,
  con scroll horizontal), `Skeleton`, `EmptyState` (composición abierta sin panel dashed),
  `LoadingState`, `ErrorState`, `Icon`, `Screen`, `Logo`.
- Variantes cerradas: prohibido inventar variantes o colores ad hoc, igual que en web.
- Elevación: solo overlays futuros usarían elevación nativa; nunca combinar borde y sombra.
- Iconos: `Icon` provee el subconjunto SVG operativo vigente; catálogo Phosphor RN completo pendiente.

### Marca de app

Iconos y splash se generan desde el logo canónico de `packages/ui` mediante
`npm run generate:assets -w @futrob/mobile` con colores de `@futrob/ui-tokens`.
Fondo de splash e icono usan `background` grafito. El generador consume tokens semánticos.

## Implementación web con StyleX

### Setup

| Piece        | Location                                                                                         |
| ------------ | ------------------------------------------------------------------------------------------------ |
| Runtime      | `@stylexjs/stylex`                                                                               |
| Compiler     | `@stylexjs/unplugin` via `tools/stylex/vite-plugin.ts`                                           |
| Web Vite     | StyleX before React / Start in `apps/web/vite.config.ts`                                         |
| Storybook    | `.storybook/main.ts`                                                                             |
| Tokens       | `packages/ui/src/styles/tokens.stylex.ts`, `media.stylex.ts` (import those files, not a barrel)  |
| Roles        | `packages/ui/src/styles/typography.ts`, `elevation.ts`                                           |
| Apply helper | `packages/ui/src/styles/apply.ts` (`applyProps`, `applyStyles`)                                  |
| Document CSS | `packages/ui/src/styles.css` in `@layer reset`; StyleX lists that layer in `useCSSLayers.before` |

Dev first paint loads `/virtual:stylex.css` from the root document `<head>`. `virtual:stylex:runtime` stays on a client module for HMR only. Production CSS is appended to the existing `styles.css` asset. `tools/stylex/guard-unplugin-css.cjs` keeps Vite from crashing if LightningCSS sees a transient empty selector while `defineConsts` are still resolving ([StyleX #1497](https://github.com/facebook/stylex/issues/1497)).

### Practices

Reglas de authoring:

- Colocate `stylex.create` with the component. Do not rebuild a utility library.
- Import `colors` from `@futrob/ui/styles/tokens.stylex` and `media` from `@futrob/ui/styles/media.stylex` inside `stylex.create`. StyleX cannot follow `defineVars` / `defineConsts` through a re-export. The package barrel is for runtime helpers (`applyProps`, `typography`).
- Conditions require `default`. Last `applyProps` / `stylex.props` argument wins for the same property.
- Longhand or single-value shorthands only.
- `stylex.when.*` + markers replace `group` / `peer`. Remaining descendant rules live in `slots.css`.
- Elevation is `elevation.sm|md|lg`. Do not combine with border/ring.

#### Overrides en primitivas

En primitivas que aceptan tokens de StyleX en `className`, pasa el token directamente.
La primitiva usa `applyProps` para componer sus estilos base con el override. Usa
`applyStyles` al aplicar estilos a un elemento HTML que no añade otros estilos internamente.

```tsx
import * as stylex from "@stylexjs/stylex";
import { applyStyles, CardContent } from "@futrob/ui";

const styles = stylex.create({
  content: {
    paddingInline: 0,
    paddingBottom: 0,
  },
});

// CardContent compone el token con sus estilos base.
<CardContent className={styles.content}>Resumen de tu organización</CardContent>;

// En un elemento HTML, applyStyles convierte el token en props del DOM.
<div {...applyStyles(styles.content)}>Resumen de tu organización</div>;
```

Pasar `className={applyStyles(styles.content).className}` a la primitiva convierte
el token en un string antes de componerlo; `applyProps` solo puede concatenar esas clases.
Para quitar el padding de `CardContent`, el ejemplo sobrescribe sus mismas propiedades:
`paddingInline` y `paddingBottom`. La configuración actual de StyleX prioriza propiedades
específicas sobre shorthands: `padding: 0` por sí solo no sustituye esos valores base.

### What is not StyleX

- Generated `tokens.css` (OKLCH + semantic theme).
- Reset and document defaults in `styles.css` (`@layer reset`).
- Hairline-ring shadows in `elevation.css`.
- React Native styles in `apps/mobile`.

### Folder per primitive

New primitives live in their own directory. Existing flat files migrate in later PRs.

```text
components/heading/
  heading.tsx
  heading.test.ts
  heading.styles.ts    # only if stylex.create would push the file past ~400 lines
  heading.stories.tsx
  index.ts
```

Do not name component styles `*.stylex.ts`. That suffix is reserved for `defineVars` / `defineConsts`.

Keep composition stories (`forms`, `overlays`, `navigation`, `app-shell`, `data-table`, `icons`, `typography`) under `src/stories/patterns/`. Public imports stay `@futrob/ui`. `#components/*` still resolves flat `*.tsx`; folder primitives are imported from the package barrel.

### Consumo de primitivas

La aplicación importa los estilos una sola vez:

```css
@import "@futrob/ui/styles.css";
```

Los estilos de producto se escriben con StyleX. Importa `colors` desde
`@futrob/ui/styles/tokens.stylex` y `media` desde `@futrob/ui/styles/media.stylex`
(el compilador no sigue reexportaciones). Ver la sección StyleX de este documento.

Los componentes se importan desde la API pública:

```tsx
import { Button, Field, FieldError, FieldLabel, Form, Input, InputWithIcon, Logo, readFormString } from "@futrob/ui";
import { CheckCircleIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";

const logo = stylex.create({ mark: { height: "2rem", width: "auto" } });

<Logo className={logo.mark} title="Futrob" />
<Form validationMode="onBlur">
  <Field
    name="name"
    validate={(value) => readFormString(value).trim() ? null : "Este campo es obligatorio."}
  >
    <FieldLabel>Nombre de la competición</FieldLabel>
    <Input name="name" />
    <FieldError />
  </Field>
</Form>
<InputWithIcon
  startIcon={MagnifyingGlassIcon}
  endIcon={CheckCircleIcon}
  placeholder="Equipo, jornada o rival"
/>
<Button>Continuar</Button>
```

`Form` consolida validación, errores de servidor y foco del primer control inválido. Cada
`FieldError` debe vivir dentro de su `Field`; las validaciones personalizadas retornan `null`
cuando el valor es válido, siguiendo el contrato de Base UI. Usa `readFormString` para
estrechar el `unknown` de `Field.validate` a string.

Los iconos del producto usan **Phosphor** (`@phosphor-icons/react`) con peso `regular`. Importa
siempre el export con sufijo `Icon` (p. ej. `MagnifyingGlassIcon`). Tipa props de icono con
`Icon` reexportado desde `@futrob/ui`. El inventario vive en Storybook (`Foundations/Icons`).

Para composición polimórfica usa `render` de Base UI; evita envolver un link en un button:

```tsx
<Button render={<Link to="/competitions/new" />}>Crear competición</Button>
```

### Aplicación de densidad

El tamaño universal es el default. Usa `dense` solo en tablas, filtros y toolbars de escritorio
con alta frecuencia de uso. El shell autenticado de producto aplica `data-density="dense"` y
controles densos de forma contextual; onboarding y marketing se quedan en altura universal.

```tsx
<Input dense />
<Button dense variant="outline">Editar fila</Button>
<Table dense>{/* … */}</Table>
```

No reduzcas manualmente altura o padding. En mobile, la primitiva preserva el
objetivo táctil de 44 px.

### Stories de primitivas y producto

Configuración en el root: `.storybook/`.

```bash
npm run storybook           # http://localhost:6006
npm run storybook:build     # build estático
```

(`ui:storybook` / `ui:storybook:build` siguen como alias.)

Lee stories de:

- `packages/ui/src/**/*.stories.tsx` — primitivas y patrones del design system
- `apps/web/src/**/*.stories.tsx` — composiciones de producto (alias `@/` → `apps/web/src`)

El addon a11y está habilitado. Toda primitiva o cambio de variante debe actualizar una story con
sus estados relevantes. Las stories de `apps/web` que importen auth/router deben proveer mocks o
decorators; no asumas que el runtime de Workers está disponible.

### Añadir o actualizar una primitiva

shadcn es una fuente de comportamiento inicial, no el dueño del estilo final:

```bash
npx shadcn@latest add dialog -c packages/ui
```

Después:

1. Revisa el diff; no aceptes un overwrite automático de tokens o primitivas afinadas.
2. Reduce la API a variantes cerradas y restylea con StyleX + tokens Futrob. No dejes Tailwind/`cn()`/`cva`.
3. Coloca la primitiva nueva en `src/components/<name>/` (`<name>.tsx`, `<name>.test.ts`,
   `<name>.stories.tsx`, `index.ts`). Extrae `<name>.styles.ts` solo si `stylex.create`
   empujaría el archivo por encima de ~400 líneas. No uses el sufijo `*.stylex.ts` para
   estilos de componente.
4. Exporta desde `src/index.ts`.
5. Añade o actualiza stories.
6. Ejecuta `npm run typecheck`, `npm run check` y `npm run storybook:build`.

## Recursos de marca

### Logo

El componente público está en [`packages/ui/src/logo.tsx`](/packages/ui/src/logo.tsx):

```tsx
import { Logo } from "@futrob/ui";
import * as stylex from "@stylexjs/stylex";

const logo = stylex.create({ mark: { height: "2rem", width: "auto" } });

<Logo className={logo.mark} title="Futrob" />
<Logo className={logo.mark} monochrome />
```

- Sin `title`, el SVG es decorativo. Úsalo así junto al wordmark visible “Futrob”.
- Con `title`, el mark se anuncia como imagen accesible.
- `monochrome` usa `currentColor`; la variante normal usa `primary`.
- No deformar, rotar, añadir sombras ni cambiar la relación interna del mark.
- Espacio de seguridad mínimo: la mitad del ancho de la `F` alrededor del escudo.
- Tamaño mínimo recomendado: `20 px` en UI y `32 px` en impresión.

### Activos web

| Activo                                        | Uso                                     |
| --------------------------------------------- | --------------------------------------- |
| `/logo.svg`                                   | Marca vectorial independiente           |
| `/favicon.svg` y `/favicon.ico`               | Navegadores modernos y fallback         |
| `/icons/favicon-32.png`                       | Favicon raster                          |
| `/icons/apple-touch-icon.png`                 | Guardado en pantalla de inicio de Apple |
| `/icons/icon-192.png` y `/icons/icon-512.png` | Instalación web                         |
| `/icons/icon-maskable-512.png`                | Icono adaptativo Android                |
| `/safari-pinned-tab.svg`                      | Safari pinned tabs                      |
| `/og/futrob-default.png`                      | Open Graph y X/Twitter, `1200 × 630`    |
| `/site.webmanifest`                           | Nombre, tema e iconos instalables       |

Fondos de producto (no son marca; viven en `apps/web/src/assets/`):

| Activo                    | Uso                                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------------------ |
| `background-match.webp`   | [Superficie de partido](#superficie-de-partido): próximo enfrentamiento y filas de Mis partidos. |
| `background-default.webp` | Cards de onboarding / vacío con foto, sin escena de partido.                                     |

Regenerar los SVG del logo, favicons e imágenes web con
`npm run generate:assets -w @futrob/web`. El generador toma el trazado canónico de
`packages/ui/src/logo.tsx` y los colores semánticos de `@futrob/ui-tokens`;
la composición Open Graph se mantiene en `/og/futrob-default.svg`.

La metadata global está conectada en
[`apps/web/src/routes/__root.tsx`](/apps/web/src/routes/__root.tsx). Cuando exista dominio de
producción, las rutas públicas deben emitir una URL absoluta para `og:image` y una URL canónica.
Las competiciones con branding propio podrán reemplazar la imagen OG por ruta sin alterar la
identidad global.

## Estado de ejecución y pendientes

La base implementada incluye tokens compartidos, Satoshi, controles universales/dense,
formularios, navegación, tablas, estados vacíos, overlays Base UI y Storybook con addon a11y.
El shell y las tres pantallas personales tienen composiciones y stories en el código actual.
El reset de enlaces debe preservar los colores de variantes de botones y enlaces.

El inventario anterior de trabajo pendiente se conserva como alcance de revisión, no como
certificación de funcionalidad: listado/detalle de competiciones; auditoría de resultados con
tabla densa y diálogos; bracket responsive con lista equivalente; regresión visual representativa.
Verificar cobertura real en el código antes de declarar cualquiera de esos flujos completo.

Pendientes de diseño explícitos: reemplazar los KPI de Mis partidos por la
[composición Stat Inicio](#composicion-stat-inicio) o la
[de perfil](#composicion-stat-perfil), y diseñar un tema claro futuro. Ninguno forma
parte de la migración de composición actual. Las capturas del MVP anterior están
obsoletas; regenerar referencias desde stories o pantallas actuales, incluyendo
escritorio y 360 px. Una captura histórica no manda sobre este contrato.

## Mantenimiento y comprobaciones

Este es el único documento de diseño. Mantener aquí nuevas decisiones de marca, UX,
arquitectura de información, primitivas y criterios de aceptación. `AGENTS.md`, reglas y skills
locales solo enlazan este contrato para diseño; las ADR conservan decisiones de arquitectura.
Las referencias ejecutables son `packages/ui/src/**/*.stories.tsx` y las stories de producto,
no otros manuales de diseño. No convertir planes pendientes en afirmaciones de implementación.

Para cambios de tokens/primitivas: generación y check de CSS, tests de tokens, `npm run check`,
`npm run test`, `npm run typecheck` y `npm run storybook:build`. Validar pantalla y estados
relevantes; revisar equivalencia visual light/dark, teclado, foco, reducido movimiento,
texto ES/EN, ausencia de overflow y contraste medido. Registrar limitaciones de verificación.

Enlaces de contexto: [PRD](/product/prd.md), [glosario](/product/domain-glossary.md),
[requisitos](/product/mvp-requirements.md), [criterios funcionales](/product/acceptance-criteria.md),
[arquitectura](/docs/architecture/overview.md). Estos documentos mantienen contratos de producto
y arquitectura, no una segunda especificación visual.
