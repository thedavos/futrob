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

En la web, las fotos de personas son circulares. Las organizaciones usan un cuadrado
de esquinas redondeadas con el logo completo y margen interior. Si falta la imagen o
falla la carga, mostrar hasta dos iniciales. Las competiciones conservan su portada o
trofeo. En listas densas, usar 24–32 px para la imagen sin reducir el área de interacción.
El espacio activo mantiene la marca de verificación lima.

Los clubes muestran el escudo completo y sin recortar. Si falta o falla, usar una
silueta de escudo grafito con iniciales. Reservar el tamaño durante la carga. Si el
dibujo es mayormente oscuro, añadir un círculo claro detrás del escudo, sin contar
el margen transparente. Si el navegador impide analizarlo, conservar la imagen original.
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

En web, usar un contorno sólido de 2 px para el foco de teclado cuando el borde del control
no lo distinga. Las primitivas comparten `focusRing.outset` con separación de 2 px y
`focusRing.inset` para filas y paneles que puedan recortar el contorno. En campos inválidos
usar `danger` para el contorno de foco y conservar el mensaje de error.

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
- Comprobar el área pulsable de los controles independientes en toda su extensión, también
  cuando el icono o el interruptor sea más pequeño. Evitar que se superponga con otra acción.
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
  - `variant` indica el estado (`default`, `info`, `success`, `warning`, `destructive`) o una
    acción pendiente (`primary`, en lima). Sobre grafito, aplicar un matiz suave del estado
    y una insignia de 32 px con icono Phosphor de 20 px. La variante aporta el icono por
    defecto. Pasar `icon` para sustituirlo por el del contexto (correo, invitación, permisos).
  - Usar 8 px de espacio vertical y 14 px lateral. Título de 14 px en semibold y descripción
    de 14 px en texto secundario. En avisos de una línea basta con el mensaje.
  - `ActionNotice` y `RetryAlert` mantienen la acción visible. El botón usa el color del aviso,
    texto de 12 px y superficie de 32 px con área pulsable de 36 px en escritorio y 44 px en
    móvil y pantallas táctiles. Si falta espacio, pasa debajo del texto.
  - `ConnectionNotice` usa una franja compacta con 6 px de espacio vertical, 10 px lateral y
    descripción de 12 px. El icono de reintento conserva el nombre «Reintentar» y un área táctil
    de al menos 44 × 44 px. Mostrar también el texto cuando caben 17 rem junto al icono de estado.
  - `SupportErrorAlert` mantiene visibles el error y el plazo de reintento. Solo si hay un
    identificador de solicitud se ofrece «Código de soporte», cerrado por defecto. Al abrirlo
    se puede leer y copiar el código, con la confirmación en un único toast.
  - `elevation="flat"` (default) con borde; `elevation="elevated"` usa `elevation.md`
    sin border (paneles de aviso aislados, no alerts inline en forms densos).

En creación breve, mostrar los campos directamente. Para editar ajustes independientes, usar
filas con etiqueta, valor y lápiz. Abrir una fila a la vez, conservar el borrador al cerrarla
y abrir la fila que contiene el primer error. Si se edita una identidad, actualizar su ficha
de vista previa con el borrador sin simular disponibilidad ni persistencia.

Para listas de datos, usar `OptionSelect` de web con `SearchableSelect` de UI. Hasta ocho
opciones, abrir la lista directamente. A partir de nueve, incluir búsqueda dentro del
desplegable, conservar los grupos, mostrar el estado sin coincidencias y aceptar solo
opciones de la lista. Escape mantiene el valor anterior. En listas de equipos usar el
escudo disponible o las iniciales. Conservar el disparador de 44 px en formularios y
reservar `dense` para barras operativas. Las filas miden como mínimo 36 px o 44 px en táctil.

En elecciones de formato, indicar la selección con marca y lima. Actualizar la estimación
al cambiar el formato o las vueltas. Usar `Checkbox` para una opción del formulario y
`Switch` para una preferencia de aplicación inmediata. Describir el efecto junto al control.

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

- Usar `Tabs` con `variant="pills"` para alternar vistas de una misma pantalla. La franja
  grafito destaca la selección con fondo suave y texto lima. `TabsList` incorpora el indicador
  deslizante de las píldoras. Usar `line` (predeterminada)
  para vistas densas como Rankings, con un indicador inferior de 2 px.
- Usar `typography.label`, controles de 36 px en escritorio y 44 px en táctil. Los iconos
  opcionales de 16 px ceden espacio al texto en móvil. Usar `TabsCount` para las cantidades.
  Dejar 24 px hasta el contenido. El padre controla el espacio después del panel.
- En listas que puedan desbordarse, pasar `moreLabel` traducido a `TabsList`. «Más» aparece
  solo cuando falta espacio y permite elegir cualquier pestaña. Mostrar siempre completa la
  pestaña elegida al cambiar de vista y la enfocada al navegar con el teclado. Conservar
  el desplazamiento horizontal y la navegación por flechas. Usar enlaces para cambiar de ruta.
- `Breadcrumb`
- `Sheet` para navegación pública móvil y `AdaptiveDialog` para «Más» en el área privada
- `Stepper` para progreso secuencial no interactivo
- `Collapsible` para secciones expandibles de detalle (Encounter, filtros, historial)

La navegación de producto usa `typography.label`. El estado activo no depende únicamente del color.

### Datos

- `Table` y primitivas de fila/celda con estilo editorial sin marco exterior (`border-collapse: collapse`, cabecera transparente en mayúsculas con `tracking-caps`, divisores horizontales finos y hover sutil solo en filas del cuerpo) para integrarse limpiamente tanto sobre el fondo de página como dentro de `Card`. `TableHead` y `TableCell` aceptan `align`
  `start` \| `center` \| `end`; `end` alinea a la derecha, mantiene `tabular-nums` y no envuelve.
  `stickyHeader` fija la fila de encabezado sobre el fondo opaco de su superficie anfitriona: el contenedor pasa a ser el scroll vertical y
  necesita un alto máximo vía `containerClassName`.
- `Badge` con variantes `approved` (solo resultados oficiales) y `emphasis` (acento categórico; no es un estado).
  - `appearance="soft"` por defecto. Etiqueta de 12 px con interlineado de 16 px, alto mínimo de 22 px, radio `corner-sm` y fondo del tono semántico al 11 %. `outline` mantiene el fondo transparente y borde tenue. Peso 500 para `neutral` y `outline`, 600 para los demás tonos. Los textos largos pueden ocupar varias líneas.
  - `appearance="inline"` para contadores y tablas densas. Alto mínimo de 20 px, peso 500, cifras tabulares, sin relleno ni borde. En los estados, el icono lleva el tono semántico y el texto se mantiene neutro.
  - **Mapas canónicos de `StatusBadge` (`apps/web/src/shared/presentation/status/`)**. Las vistas de estado usan el icono Phosphor `regular` de 14 px y la etiqueta localizada ES/EN de cada dominio (`competition`, `entry`, `invitation`, `encounter`, `dispute`, `sanction`, `plan`, `providerHealth`, `billingDispute`). Solo `encounter.official` usa `approved`. Mantener nombres y estados legibles sin depender del color.
- `ResponsiveDataView` (`apps/web/src/shared/presentation/data-view/responsive-data-view.tsx`): contenedor compartido para vistas de datos que alternan tabla (`>= md`) y lista editorial apilada (`< md`) solo por CSS, con `min-width: 0` y divisores horizontales (`surface="plain"` sobre página; `surface="card"` embebido en `Card` como Inicio de organización). Las columnas, celdas y acciones viven en cada vista; en móvil (`360 px`) exige 0 scroll horizontal y objetivos táctiles `≥ 44 px`. No forzar vistas con otra necesidad (como Clasificación, que oculta columnas secundarias).
- En la web, usar `SectionHeading` para las cabeceras de sección de Inicio y Estadísticas.
  El título es un h2 de 18 px y peso 600. En las tarjetas de resumen, un icono contextual
  de 18 px sobre fondo lima tenue de 30 px identifica el contenido. Las listas y tablas
  llevan el título directamente sobre la página, sin añadir otra tarjeta.
  - Alinear `SectionLink` a la derecha. Usar texto lima de 12 px, flecha de 16 px y
    un área interactiva de 36 px en escritorio y 44 px en móvil y pantallas táctiles.
  - Para detalles extensos, usar `SectionDetail` con un botón de apertura en el h3.
    Al cerrar, mostrar un dato representativo en el mismo renglón.
- `Card` para entidades o resúmenes autónomos. `CardTitle` usa `typography.title`;
  `CardDescription` usa `typography.subtitle` (14 px muted), con 4 px entre ambos
  - `variant="flat"` (default): `surface` + borde estructural, sin elevación.
  - `variant="elevated"`: `surface-raised` + `elevation.md` (sombras calibradas para Grafito con hairline y bisel superior embebidos). Sin `border`/`ring` en el mismo elemento.
    Solo entidades autónomas sobre fondo plano. No usar en grids densas, forms ni cards anidadas.
- `EmptyState`: composición abierta sobre el fondo de página, sin panel dashed ni
  elevación. Ilustración opcional, heading, subtitle, CTA y pie opcional.
  `fill` ocupa el espacio restante del host. El vacío embebido de Inicio (isla de
  icono dentro de Card) no usa este primitivo.
  - En el panel, usar `visual={TrophyIcon}` u otro icono Phosphor del contexto para
    la pizarra táctica. Reservarla para el primer uso, la ausencia de datos y los
    requisitos pendientes. El título explica qué falta y la descripción indica
    qué aparecerá. Ofrecer una acción principal solo si el usuario puede realizarla.
  - Si no hay coincidencias, usar `visual="filtered"` con lupa compacta. Mantener
    los filtros y una forma de quitarlos, sin duplicar el botón de la barra.
  - Ambas variantes usan título de 18 px, descripción de 14 px, 6 px entre textos
    y 14 px entre bloques. Las acciones usan `dense` (36 px en escritorio y 44 px
    en móvil o pantalla táctil). En secciones pequeñas como Actividad reciente,
    usar un icono de 22 px en una isla de 40 px junto al texto de 14 y 12 px.
  - Conservar los tratamientos específicos de carga, fallos, recursos inaccesibles
    y permisos. Las ilustraciones personalizadas siguen usando `EmptyStateIcon`.
- `Skeleton` y `LoadingIndicator` (web)
  - Conservar títulos, filtros y etiquetas conocidos. Reservar el espacio de los datos con
    siluetas neutras que pulsan al mismo ritmo (2 s). Evitar cifras y gráficos ficticios.
  - Un pase corto en lima acompaña al estado de carga de la región. Usar `LoadingStatus`
    cuando se necesite montar primero el aviso accesible. El pase y las siluetas son decorativos.
  - Mostrar cada bloque cuando esté listo. Conservar los datos válidos durante una actualización
    del mismo ámbito y ocultarlos al perder acceso. Esperar la respuesta antes de mostrar un vacío.
  - La entrada de contenido usa `motion.reveal` (180 ms). Con movimiento reducido, el pase,
    las siluetas y el contenido permanecen estáticos. Mantener «Saque inicial» para la sesión.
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

- `DropdownMenuContent` admite `contextLabel` para identificar el partido, competición
  o cuenta de la acción. Omitirlo en listas sencillas. Agrupar filtros y acciones con
  separadores. Iconos de 16 px, filas de 36 px en escritorio y 44 px en táctil, ampliables
  si el texto ocupa más de una línea. Separar las acciones de salida y peligro, conservar
  las confirmaciones y devolver el foco al disparador cuando se cancela.

- `Dialog` / `AlertDialog`: `elevation.lg` (sin border en el popup).
- Para una decisión breve, usar la confirmación compacta con icono, título y explicación.
  Para varias consecuencias, usar `AlertDialogContent layout="impact"` con `ImpactConfirmation`.
  Mostrar qué cambia, qué se conserva y si se puede deshacer. En móvil, el panel se abre
  desde abajo con cabecera y acciones fijas. Solo se desplazan las consecuencias y los campos.
  Al abrir la confirmación desde «Gestionar», cerrar el menú y devolver el foco al botón
  «Gestionar» al cancelar o pulsar Escape. Usar botones densos de 36 px en escritorio y
  al menos 44 px en móvil o con pantalla táctil.
- `Popover` y `SelectContent` usan `elevation.md`. Para acciones o formularios, usar
  `Popover mobileSheet` con título contextual, icono y botón de cierre. En escritorio,
  señalar el disparador con una flecha y usar controles densos. Por debajo de 48 rem,
  abrir una hoja modal inferior con `elevation.lg`, altura máxima de 85 dvh y cuerpo
  desplazable. Conservar el borrador y el foco al girar el dispositivo. Al cancelar
  o pulsar Escape, devolver el foco al disparador.
- `DateField` y `DateRangePicker` comparten el calendario mensual de lunes a domingo.
  Mantener la escritura directa, indicar el día actual con un punto y distinguir los extremos
  del rango en lima. En partidos, mostrar la zona de la competición, atajos de hora y ajuste
  independiente de horas y minutos. Las sugerencias no indican disponibilidad. En estadísticas,
  contar ambos días en la zona local. Auditoría usa UTC y admite un solo extremo.
  Los atajos actualizan el borrador. Aplicar confirma la selección y Cancelar o Escape la
  descartan. En la hoja móvil, mantener visibles las acciones al desplazar el contenido.
- `Sheet`: `elevation.lg` (sin border perimetral; divisores internos sí). `side="adaptive"` es un
  sheet inferior por debajo de `md` (ancho completo, `max-height: 85dvh`, esquinas superiores
  `corner-xl`, `padding-bottom: env(safe-area-inset-bottom)`) y un panel derecho desde `md`
  (28rem). Como `AdaptiveDialog`, el cambio es solo CSS: girar o redimensionar no desmonta el
  contenido. Úsalo para el detalle de una fila de lista (Auditoría).
- `Dialog` y `AdaptiveDialog` comparten la misma superficie y comportamiento. Usar
  `DialogHeader`, `DialogBody` y `DialogFooter` o sus equivalentes adaptables. El título
  usa 20 px y peso 700. Si el nombre del recurso o la jornada evitan confundir dos
  operaciones, mostrarlos en la cabecera. Mantener los formularios sencillos en un paso.
  Usar acciones densas en escritorio, con 44 px en táctil. Solo el cuerpo debe desplazarse.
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
    - Agrupar las páginas por espacio. Primero el espacio activo y luego las coincidencias en otras competiciones u organizaciones, con el nombre del espacio, el destino y el rol. Separar los cambios de espacio de las acciones. Marcar el destino actual con un check y «Actual», y resaltar la opción de teclado con fondo suave e icono lima, sin línea lateral.
    - Mostrar «Todo», «Páginas», «Espacios» y «Acciones» solo cuando haya varias categorías con resultados accesibles. Conservar el filtro activo y «Todo» para poder volver. Si hay coincidencias en otra categoría, «Ver todos los resultados» conserva la consulta. Al reabrir, empezar en «Todo».
- `Tooltip` usa fondo elevado, flecha, sombra suave sin borde y texto de 12 px con
  interlineado de 16 px. El icono lima es opcional. Para una insignia o botón dedicado
  a explicar un dato, usar `InfoTooltip` con foco, cursor y toque. Los botones de acción
  conservan su acción al primer toque. Los enlaces y formularios van en un `Popover`.
- `Toast` / `ToastProvider` / `useToast` (Base UI Toast): avisos breves y transitorios. Un único
  `ToastProvider` por app (en web, `AppToastProvider` dentro de `AppProviders`); Storybook lo
  añade como decorador global. Los avisos se ajustan al contenido hasta 24 rem desde `sm`.
  Van centrados abajo en móvil y a la derecha desde `sm`, con un margen mínimo de 16 px.
  El viewport fijo (`z.toast`) respeta el área segura y deja 16 px sobre la barra inferior
  del shell cuando está visible. Apilar como máximo tres avisos y mantener los anteriores en cola.
  - Usar `elevation.md` sin borde, fondo de popover, `corner-xl` e insignia de 32 px con
    icono Phosphor regular y fondo suave según el estado (`default`, `success`, `warning`,
    `destructive`). Mostrar el título y la descripción opcional. La acción opcional
    va junto al mensaje o debajo cuando falta espacio. El contorno se ajusta al texto
    de 12 px y conserva un área pulsable de 36 px de alto en escritorio y 44 px en móvil.
    Cerrar mide 44 px.
  - Confirmar guardados, envíos y copias puntuales con un solo aviso. Para copiar, usar
    `useCopyFeedback` y mantener el nombre del botón. El icono puede cambiar a un check.
    No repetir la confirmación en otra región viva ni incluir el contenido del portapapeles.
    Los enlaces generados, las opciones de copia manual, los errores de campo y el estado de
    autoguardado permanecen junto al control.
  - Duración de 5 s o de 8 s con acción. Solo los avisos con acción y plazo muestran una
    barra de tiempo. Se pausa junto con el aviso al pasar el cursor, enfocar la pila o perder
    el foco de la ventana. Repetir el mismo `id` actualiza el aviso y reinicia el plazo.
    La entrada y salida usan `opacity` y `translate` con duraciones de token. Con movimiento
    reducido, omitir la barra y las transiciones. Deslizar hacia abajo o a la derecha descarta el aviso.
  - Accesibilidad: el viewport es la región viva (`role=region`, `aria-live=polite`, nombre
    «Notificaciones»); `destructive` sube a prioridad alta (`role=alert`). No repetir el mismo
    texto en `LiveStatusRegion` ni en otra región viva: cada aviso se anuncia una vez.
  - No usar para errores de campo, fallos que exigen acción ni estados persistentes de la página.

Base UI debe conservar focus trap, restauración de foco, Escape y asociación de título y
descripción. No mezclar borde + sombra en el mismo elemento.

### Botones

Variantes cerradas: `default`, `secondary`, `outline`, `ghost`, `destructive`, `link`.

- Usar `dense` en acciones operativas (36 px en escritorio, 44 px en móvil o táctil).
  Conservar los 44 px universales en acceso, onboarding y llamadas de marketing.
- `default` identifica la acción principal en lima. Durante una operación, usar
  `aria-busy` y `disabled` con el texto de progreso. Conservar el foco visible al navegar con teclado.
- `secondary` usa un fondo gris diferenciado del panel para acciones como «Guardar borrador».
  `outline` identifica herramientas de apoyo como «Exportar». `ghost` resta peso a «Cancelar».
- `destructive` con `destructiveTrigger` usa rojo tenue al abrir una confirmación.
  Reservar el relleno rojo sólido para la decisión final.
- `link` identifica acciones en línea como «Reintentar». Para navegar, usar `TextLink`
  subrayado dentro del texto y `TextLink standalone` con flecha para accesos independientes.
  Mantener el chevron de «Ver todos» en cabeceras de sección.
- En filas con varias acciones, mantener visible la principal y agrupar las secundarias
  en `DropdownMenu` con `DropdownMenuActionsTrigger`. Nombrar el botón según la fila y
  restaurar el foco al cerrarlo. En acciones con texto, añadir iconos solo si facilitan reconocerlas.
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
- Los controles pueden animar `background-color`, `border-color`, `color` y `box-shadow` (solo el halo
  de foco). Reutilizar los tokens de duración, `--ease-emphasized` para desplazamientos y
  `--ease-standard` para fundidos. Los patrones compartidos viven en `@futrob/ui`.
- **Respuesta rápida** (`--duration-fast`, 120 ms) para botones, enlaces, campos de búsqueda,
  selección, filtros y estados al pasar el puntero. El valor y el foco cambian de inmediato.
- **Navegación fluida** (`--duration-normal`, 180 ms) para el indicador de pestaña, la entrada
  del panel en la dirección de la selección, los gráficos, menús y diálogos de escritorio.
  Al cambiar la ruta autenticada, animar solo el contenido después del render. Conservar
  la barra superior, la lateral y el desplazamiento del navegador. Cambiar parámetros,
  recuperar el foco o refrescar datos en la misma ruta no reinicia la entrada de página.
  Una nueva navegación interrumpe la anterior.
- **Entradas destacadas** (`--duration-slow`, 280 ms) para paneles laterales e inferiores
  y para el detalle de partido. Los equipos entran desde lados opuestos y el marcador
  aparece un instante después, dentro de esos mismos 280 ms. Reservar el pulso breve
  para el logro individual del detalle, el sello de aprobación y el icono de éxito de los
  avisos. Mantener quietas las filas del historial. No demorar la lectura ni las acciones.
- Excepción para el bracket del ejemplo de portal de la landing: el trazo de sus rutas anima `stroke-dashoffset`
  y el trofeo pasa a oro mediante `color`. No extenderla a producto.
- Respetar `prefers-reduced-motion`; los tokens de duración pasan a `0ms`. Una secuencia de entrada
  expresa duraciones y retardos como múltiplos de esos tokens, de modo que con movimiento reducido
  se pinta directamente el estado final.
- **Saque inicial** acompaña la verificación de acceso y el onboarding web a pantalla completa.
  Tras 400 ms, el escudo flota sobre el centro del campo, con ondas y tres marcas de actividad.
  La misma escena permanece visible mientras se verifican la sesión y la cuenta. Solo cambia
  el mensaje según la operación en curso. El retardo de entrada se aplica una sola vez.
  Al terminar, el estadio visible se funde con la pantalla de destino en 280 ms, sin bloquear
  los controles. Si la verificación termina antes de que aparezca el estadio, se omite el fundido.
  Con movimiento reducido, la escena es estática y la transición es inmediata.
  El error mantiene el estadio atenuado y ofrece
  «Reintentar». Dentro del panel se conserva el estado compacto sin estadio ni escudo.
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

`FilterBar` (`apps/web/src/shared/presentation/filters/`) agrupa los controles en un formulario
con nombre accesible. Usar 36 px en escritorio y 44 px en pantallas pequeñas o táctiles.

- `FilterTabs` y `FilterChoices` presentan los estados frecuentes en una fila desplazable. Usar
  pestañas para vistas y opciones de selección única para filtrar una lista. Resaltar la selección
  en lima. Mostrar solo recuentos conocidos y correspondientes a los filtros actuales.
- `FilterSearch` conserva la lupa y permite borrar el texto con la X sin perder el foco ni
  modificar otros filtros. Mantener el orden y los selectores simples a la vista.
- `FilterPanel` agrupa criterios secundarios en un popover o una hoja inferior en móvil.
  Indicar cuántos están activos. «Aplicar filtros» confirma el conjunto y cerrar descarta
  el borrador. Dentro del panel, limpiar solo restablece el borrador.
- Un chip `secondary dense` por criterio adicional, con el nombre accesible «Quitar filtro
  Nombre: valor». Omitir la búsqueda y el estado ya visibles. Al quitar un chip, el foco
  pasa al siguiente control disponible.
- «Limpiar filtros» aparece al filtrar o buscar. Restablece los criterios y conserva el orden.
  Durante una actualización del mismo listado se pueden mantener los resultados anteriores
  con un indicador de carga. No mostrar recuentos anteriores en el nuevo estado.

Un filtro poco frecuente (el ID exacto de un actor en Auditoría) va detrás de un `Popover`
«Búsqueda avanzada» en lugar de añadir una opción técnica al selector principal.

**Paginación y carga incremental.** Usar los pies compartidos de
`apps/web/src/shared/presentation/pagination/`, con acciones de 36 px en escritorio y 44 px en
pantallas pequeñas o táctiles. Una línea fina separa los resultados de los controles.

- `PageNavigation` muestra el rango y permite saltar entre páginas en Rankings. En espacios
  estrechos conserva los extremos, la página actual y las flechas. Con cursores, usar solo
  «Anterior» y «Siguiente» e indicar la página mientras se conozca.
- `LoadMore` añade resultados al final y conserva los anteriores durante la carga. Con total
  conocido, mostrar el avance en lima. Con cursores sin total, indicar cuántos registros se
  cargaron. En Actividad usar la variante discreta. Un fallo recuperable permite reintentar.
  Ante una denegación de acceso, ocultar los datos restringidos.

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
sección muestra «Nombre no disponible» sin enlace, y el ID queda en los detalles técnicos. Las acciones «Filtrar» se sitúan junto al actor o la competición y
respetan el ámbito de la ruta. «Abrir recurso» enlaza desde el objeto afectado. Los IDs van en
«Detalles técnicos», plegado por defecto, con copia individual y «Copiar referencia».
«Eventos de esta página» permite saltar entre filas en el orden visible, incluso al agrupar.
El pie fijo incluye posición, «Anterior» y «Siguiente». Cerrar devuelve
el foco al «Ver detalle» de la fila mostrada. El historial muestra la hora local y el detalle conserva la fecha exacta. El pie muestra el número de eventos y el orden. «Página X» va entre las flechas mientras se conoce la posición.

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

La composición compartida vive en `shared/presentation/stats/home-kpi.tsx`.
`HomeKpiGroup` agrupa las tarjetas `HomeKpiStat`. Cada una presenta una cifra sin
texto de apoyo. Una línea de campo tenue en la esquina inferior derecha y un
icono lima de 18 px identifican el conjunto.

- En Inicio del jugador, usar dos columnas en móvil y cuatro desde `lg`.
  Separar las tarjetas 8 px en móvil y 10 px desde `lg`. Mantener la fila de
  resultados recientes fuera de las tarjetas.
- En Inicio de organización, mantener tres columnas. Hasta 35 rem disponibles,
  centrar el icono sin fondo sobre la etiqueta y abreviar «Competiciones activas»
  a «Activas». Conservar el acceso directo a los filtros y al directorio de
  equipos cuando haya competiciones y el dato esté disponible.
- Usar `surface`, borde de 1 px, `corner-lg` y 10 px de relleno vertical.
  Dejar 4 px entre la etiqueta de 12 px y la cifra tabular de 30 px, peso 600.
  Situar el icono a la derecha de la cifra sobre un cuadrado redondeado de
  28 px con lima al 9 %. En la variante estrecha de organización, usar
  8 px de relleno vertical y cifras de 24 px.
- Mantener los ceros reales. Mostrar «Sin datos» en tono secundario cuando
  falte una métrica. Durante la carga usar `HomeKpiSkeletonGroup` o, si ya
  se conocen las etiquetas, sustituir únicamente el valor por una silueta.

#### Composición Stat perfil {#composicion-stat-perfil}

`ProfileKpiGroup` y `ProfileKpiStat` se definen en `shared/presentation/stats/profile-kpi.tsx`.
Los usan `player-profile-kpis.tsx` (Mis estadísticas) y `player-match-record.tsx`
(Mis partidos). Es el panel de lectura con contexto: misma tesela
de superficie, icono secundario y hint bajo la cifra. Usarla cuando el valor necesita
unidad, periodo o desglose (promedio, %, muestra filtrada o tendencia).

- Grid: 1 columna, 2 desde `sm`, 4 desde `lg`; gap 16 px.
- Panel idéntico al de Inicio (surface, borde 1 px, `corner-lg`, padding 16 px).
- Icono Phosphor regular 32 px a la izquierda, `muted-foreground`, **sin isla**. Fondo
  oliva solo si una selección o énfasis lo justifica.
- Stack: `StatLabel` + `StatValue` `default` + `StatHint` (`caption` 12 px, 400). Gap 4 px
  entre líneas; 12 px entre icono y texto. Ausencia textual usa `size="empty"` (caja y
  peso de `score`) y `muted`.
- En Mis estadísticas, la variante integrada reúne las cuatro cifras en una franja con
  la identidad, separadores verticales e iconos secundarios de 16 px. El valor llega a
  24 px. Usar 12 px de relleno vertical y 2 px entre etiqueta, cifra y contexto.
  Por debajo de 57 rem de ancho disponible, colocar la identidad encima de
  los indicadores y ocultar la marca de agua del escudo. Por debajo de 44 rem,
  distribuir las cifras en dos filas de dos, separadas por 12 px.
- En Mis partidos, la variante compacta distribuye las cuatro teselas en dos columnas
  y pasa a cuatro desde 44 rem de ancho disponible. El icono lima se sitúa sobre un
  círculo oliva o en la esquina superior si falta espacio. En anchos mínimos se oculta.
  El balance cabe en una línea, incluso con cifras de dos dígitos.
- Cuatro resúmenes en Mis estadísticas y Mis partidos: balance V–E–D con % de victorias (y muestra
  filtrada en Mis partidos), rating promedio (con tendencia o apariciones), goles totales con
  promedio (y cuota del club en Mis partidos) y asistencias totales con promedio (y G+A en Mis
  partidos). `RecordLoading`, en `player-match-record.tsx`, conserva las cuatro etiquetas y sus iconos.
- Las stats compactas del detalle de partido conservan su densidad contextual y no son teselas
  de `StatGroup`. Ya no queda ningún patrón legado (`SummaryCard`) en producto.

### Inicio del jugador

Referencia: `player-home-page.tsx`, `player-stadium.tsx`, `home-notices.tsx`, `home-card.tsx`, `home-hero.tsx`,
`home-last-match-card.tsx`, `home-competitions-card.tsx` y stories `Product/Player/Home`.
Destino `/player` tras onboarding. La matriz de 12 combinaciones (EA, partidos,
competiciones, invitaciones) decide cada bloque; ver [espacio personal](#espacio-personal-del-jugador).

#### Orden y contenido

El encabezado muestra «Inicio» y el enlace «Actividad» (`/player/activity`). La barra
superior identifica el club activo en escritorio y móvil. Antes del resumen aparece
como máximo una confirmación o reprogramación abierta, sin vencer,
que el equipo deba responder. Priorizar la que vence antes y mostrar la fecha y hora
locales cuando existan. «Ver pendientes» abre `/player/activity?filter=pending`.

Mostrar hasta dos avisos. Dar prioridad al partido, después a un fallo de asociación
al salir del onboarding y al correo sin confirmar. Sin club, destacar la invitación
de plantilla vigente si hay espacio. Si no cabe, mostrar el recuento en Invitaciones.
Con club, conservar la invitación en los accesos rápidos del resumen. Mostrar la sección
de actividad reciente solo cuando tenga filas, esté cargando o necesite un reintento.
La página de Actividad conserva su explicación cuando está vacía.

El aviso «Confirma tu correo» comparte componente y acción «Reenviar enlace» con
las demás páginas autenticadas. En espacio reducido, alinear el título, el correo
y la acción en una columna junto al icono. Permitir que las direcciones largas
ocupen varias líneas. Mantener el área táctil de 44 px.

Mantener el orden de lectura y objetivos táctiles de al menos 44 px.

**Escritorio** (viewport desde 64 rem). Con club activo y cuenta EA vinculada,
separar las dos columnas principales por 16 px. Desde 56 rem de contenido, la primera ocupa 1.45fr y la segunda 1fr.
Con menos espacio, repartir el ancho por igual.

- **Tu rendimiento** destaca «Última actuación · EA» con el estadio de fondo.
  Mostrar fecha, identificador, MVP si lo confirma EA y las cifras disponibles de
  rating, goles y asistencias. En el pie, «Ver mi partido» y marcador con escudos.
  A la derecha, mostrar el próximo partido con acceso al calendario desde la
  jornada. Debajo, resumir hasta cinco resultados de EA y enlazar a «Mis partidos».
- **La previa** ocupa la primera columna desde 120 minutos antes del inicio
  programado hasta la hora de inicio inclusive. Mostrar ambos equipos, hora,
  fecha, zona, calendario, competición, jornada si existe y «Ver enfrentamiento».
  La última actuación pasa a la derecha. Si el jugador se perdió el último
  partido, conservar el resultado del club con «No jugaste» y «Ver partido».
- Sin historial de EA ni cita próxima, destacar «Actualizar partidos» y ofrecer
  «Revisar identificador». No mostrar estadísticas hasta tener partidos.
- Los cuatro indicadores ocupan el ancho completo. Debajo, situar la actividad
  a la izquierda y «Mis competiciones» sobre los accesos rápidos a la derecha.
  Sin actividad, la columna derecha ocupa todo el ancho. Sin competiciones,
  mostrar solo los accesos rápidos en esa columna.

**Móvil y tableta** (viewport menor de 64 rem). Apilar los bloques con 12 px de
separación. Desde 48 rem de contenedor, usar dos columnas (1.35fr y 1fr) separadas
por 24 px. La primera destaca el partido principal y la segunda reúne el resto.

- **Última actuación · EA** abre el resumen cuando el jugador participó en el último
  partido del club activo y faltan más de dos horas para jugar o no hay cita próxima.
  Mostrar identificador, rating, goles y asistencias disponibles, fecha y marcador.
  Conservar ceros reales, indicar si falta el rating y reservar MVP para la marca
  explícita del proveedor. El nombre y la insignia MVP van sobre la fila de cifras,
  con el estadio atenuado de fondo. Los escudos acompañan al marcador. «Ver mi partido» abre el detalle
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
- Cuando los últimos resultados no tengan tarjeta propia, mostrar hasta cinco en
  la cabecera de «Forma reciente · EA» e indicar cuántos son. Mantener las
  observaciones de EA separadas de los resultados aprobados de competición.
- Dejar «Mis partidos» accesible junto a los resultados o en los accesos rápidos.
  En el panel del jugador, mostrar hasta dos competiciones accesibles con su formato,
  estado, enlace a partidos y «Ver todas». Sin competiciones, conservar el acceso
  en la lista junto a las invitaciones y la cuenta EA. Si falta vincular EA,
  acercar esa acción al bloque principal.

#### Superficie de partido {#superficie-de-partido}

Tratamiento compartido de “escena”: no expresa W/D/L ni tiñe la fila. Misma receta en
el próximo enfrentamiento destacado y cada fila de Mis partidos.

- Foto: `apps/web/src/assets/background-match.webp`, `object-fit: cover`, `pointer-events: none`,
  bajo el contenido (`z-index` 0). Es un fondo geométrico grafito con franjas y una
  línea lima; no inventar otro wash diagonal.
- Marcas de agua: `ClubCrestAvatar` sin marco, 256 px (`16rem`), opacidad **0.11**,
  `filter: grayscale(1)`. Local: `left: -5rem`, `bottom: 0`. Visitante: `right: -5rem`,
  `top: 0`. El contenedor recorta el overflow. El contenido de lectura va a `z-index` 1.
- Los escudos del marcador conservan el color. Miden 56–88 px en el próximo
  enfrentamiento y 44–56 px en el detalle. En el historial compacto miden 38 px en
  la fila horizontal y 50 px en la tarjeta estrecha.

#### Marcador y actuación

En la web, `MatchMarker` centra la hora, el «VS» o el marcador entre los escudos.
`MatchScore` usa cifras tabulares sobre grafito. La cifra del equipo que va por
delante usa lima y negrita. En un empate ambas cifras usan `foreground`. En el
cuadro de eliminatorias, alinear cada cifra con su equipo y conservar los parciales.
Destacar al clasificado solo cuando esté confirmado.

1. **Resultado y hora.** Usar `caption` para la modalidad y la hora tabular.
   Victoria, empate y derrota llevan texto e icono. La cápsula usa
   verde, ámbar o rojo según el resultado del club seleccionado.
2. **Marcador.** El historial y el detalle de EA comparten `ProviderMatchScore`.
   Usar 16 px en filas compactas de competición y 20 px en las tarjetas del historial.
   Anunciar «Finalizado» a lectores de pantalla. En el detalle, mostrar el estado a la
   derecha y los nombres bajo los escudos. Las cifras usan `Score` con `elevation.md`
   y se ajustan de 20 a 30 px según el espacio. Mantener visibles las expulsiones.
3. **Actuación.** `MatchAppearanceStrip` reúne goles, asistencias, amarillas y rating.
   Cuando falte espacio, conservar las etiquetas de las cifras para lectores de pantalla.
   Destacar el MVP en ámbar e incluir el nombre si es otro jugador. Conservar las
   distinciones por goles. Si el jugador no participó, mostrar «No jugaste» en su lugar.

#### Estados de Inicio {#vacio-centrado-de-inicio}

**Sin club**. «Salida al estadio» saluda al jugador sobre la foto del estadio.
Usar el título de panel de 20 px, títulos de tarjeta de 18 px y texto de apoyo
de 14 px en todos los anchos. El ajuste de la imagen conserva la legibilidad.
«Buscar mi club» abre el diálogo para añadir un club de EA. Si falta el identificador,
ofrecer «Registrar identificador» en Datos de juego. Omitir el club es una elección
válida. Reservar el aviso de error y «Buscar de nuevo» para una asociación fallida.
Los accesos ilustrados llevan a Explorar o Mis competiciones y a Invitaciones. Si ya
hay una invitación destacada y cuenta vinculada, usar el segundo acceso para Datos de
juego. Apilarlos por debajo de 48 rem de contenedor.

**Con club**. Sin partidos de EA, ofrecer actualizar o revisar la vinculación.
Sin próximo partido, enlazar a los partidos de la única competición accesible o al
listado si hay varias. Sin competiciones, ofrecer explorar y conservar el acceso
a «Mis competiciones» sin contador. Usar esqueletos por bloque y reintento local.
Conservar los datos disponibles durante una actualización recuperable.

### Mis competiciones del jugador

En `/player/competitions` cada tarjeta representa una competición en la que el jugador
pertenece a una plantilla. La tarjeta completa abre Partidos. Muestra equipo y rol, además
de la portada, estado y formato cuando estén disponibles. Si falla la imagen, usar el trofeo
genérico. Si falla una consulta complementaria, conservar las tarjetas y ofrecer reintento.

- Con varias competiciones, colocar el próximo partido encima de la vitrina solo si pertenece
  a una de las competiciones visibles. La hora incluye la zona de la competición.
- Usar una columna en móvil, dos desde 44 rem de contenido y tres desde 84 rem.
  Filtrar por estado y, si hay varios equipos, por equipo. Desde cuatro competiciones,
  ofrecer búsqueda por nombre de torneo o equipo sin distinguir tildes ni mayúsculas.
  Mantener `q`, `team` y `tab` en la URL. Un resultado vacío conserva los controles.
- Con una competición, destacar la ficha sin filtros y colocar el partido debajo.
  Sin competiciones, priorizar Explorar y ofrecer Invitaciones. Cambiar club solo aparece
  si el jugador tiene más de un club asociado.

### Explorar competiciones

En `/player/competitions/explore` la vitrina conserva las columnas de Mis competiciones.
Mantener el buscador y el orden visibles, con pestañas desplazables por estado. Agrupar
formato, plataforma y región en «Filtros». Al aplicar, conservar el resto de la búsqueda y
mostrar los filtros activos. Cerrar sin aplicar descarta los cambios. Limpiar la búsqueda
y los filtros conserva el orden.

- Separar el estado del nombre y permitir que el nombre ocupe varias líneas. Mostrar
  la portada o el trofeo genérico, la organización, el formato, la plataforma y la región.
  Incluir las fechas disponibles y los equipos aprobados. La barra de ocupación solo
  aparece cuando hay un máximo.
- «Ver competición» abre el detalle para jugadores. Compartir copia ese enlace sin filtros.
  Distinguir «Tu equipo participa» del enlace de gestión y conservar el control de acceso
  del destino. La tarjeta tiene varias acciones independientes.

### Detalle de competición del jugador

En `/player/competitions/$competitionId`, las migas vuelven a Competiciones o Explorar.
La portada de estadio ocupa todo el ancho. La franja de fechas, zona horaria y equipos
inscritos cierra la portada. Debajo, colocar las acciones del jugador, el reglamento
disponible y la copia del enlace para jugadores. Desde 56 rem de contenedor, alinear la
acción principal a la derecha de su explicación. En móvil, apilarlas en ese orden.

- La fotografía del estadio se oscurece detrás del trofeo o la portada del torneo,
  el estado, el nombre, la organización y las etiquetas de formato, plataforma y región.
  Si falla la fotografía, mantener la superficie grafito. Usar el logo de la organización asociada o su monograma.
  El detalle de Explorar aporta el logo y el slug incluso sin membresía. Si una respuesta
  antigua los omite, solo usar la membresía de esa misma organización. La identidad
  visual y el acceso al portal no conceden permisos de gestión ni participación.
- Mostrar los equipos aprobados. La barra solo aparece si existe un cupo máximo.
  Hasta 32 equipos, cada segmento representa una plaza. Para cupos mayores usar una
  barra continua. Diferenciar inicio, fin, intervalo y fechas por confirmar.
  Resumir las reglas públicas por fase
  y enlazar el reglamento cuando el portal tenga datos.
- «Gestionar» requiere `competitions.update` en esa organización y competición.
  Una participación confirmada o solicitud aprobada lleva a los partidos de esa competición.
  Conservar las solicitudes pendientes y rechazadas. Solo ofrecer el formulario cuando
  la inscripción esté abierta y las consultas de acceso y solicitud lo permitan.
- El enlace para jugadores abre el detalle con sesión. El enlace público usa la ruta del
  portal con el slug confirmado de la organización en estado publicado, pausado o finalizado.
  Una competición no listada conserva la navegación al portal, sin acción de copia pública.
  Ningún enlace copiado incluye precarga, invitación, parámetros ni fragmentos.

### Enfrentamientos de la organización

- Abrir la primera jornada y priorizar las jornadas y los cruces con resultado pendiente.
  Permitir el orden cronológico en ambos sentidos y desplegar varias jornadas a la vez.
- Los indicadores Todos, Pendientes, Oficiales y Programados filtran por estado. Calcular
  sus cifras y la proporción de resultados oficiales con los filtros de jornada y equipo,
  antes de aplicar el estado. En móvil, distribuir los indicadores en dos columnas.
- Incluir fase cuando se repitan jornadas y mostrar la fecha en cada fila si la jornada
  abarca varios días. Indicar la zona horaria y el formato común al pie. Si el formato
  varía, mostrarlo en cada cruce. Presentar solo marcadores oficiales disponibles.
- La fila abre el detalle. Su menú independiente permite consultar la ficha, ver la
  jornada completa o filtrar por cualquiera de los dos equipos. Conservar el orden, los
  filtros y las jornadas desplegadas al volver.

### Detalle del enfrentamiento de la organización

- Centrar la hora de inicio o el marcador oficial entre los escudos sobre la cancha.
  Agrupar fecha, zona horaria y formato al pie. Bajo la cabecera, explicar el siguiente
  paso o el efecto del resultado en la clasificación.
- Reunir el caso actual y el historial en Expediente. Situar las propuestas y acciones
  a la izquierda y la cronología a la derecha. En móvil, plegar el historial debajo de las acciones.
  Mantener Partidos EA, Horario y Resumen en la misma navegación, según los permisos.
- Desplegar la evidencia de cada partido y de cada decisión en su propia fila. Mostrar
  el global solo en series acumuladas y distinguir el propuesto del oficial. Conservar
  los controles de decisión en el caso actual y el historial como consulta.
- En disputas con dos propuestas EA de la misma ronda, mostrar primero los partidos
  con referencias distintas. Alinear una fila por equipo con fecha, registro EA,
  marcador y global propuesto cuando corresponda. Resumir cada coincidencia en una
  fila desplegable. Mantener los motivos completos accesibles y aclarar que tomar
  el caso inicia la revisión de la organización y deja el resultado pendiente.
- En Partidos EA, separar la cercanía al horario de la asignación propuesta. En
  Horario, comparar el inicio vigente con el solicitado. En Resumen, identificar
  los marcadores pendientes sin anticipar su efecto en la clasificación.

### Clasificación de la organización

- La cabecera reúne el estado oficial, los equipos y los resultados computados. Mostrar
  el primero de la tabla con sus puntos y su ventaja. En caso de empate, comparar solo
  el primer criterio que separe a los dos primeros según la fórmula publicada. Omitir
  el líder general en grupos. Respetar el orden y las posiciones que devuelve la API.
- Usar filas compactas con escudo, forma reciente y puntos. Desplegar los datos del
  equipo en la misma tabla. En móvil, priorizar nombre, PJ, DG, puntos y Buchholz
  cuando corresponda. Ofrecer la matriz completa mediante «Ver todas las columnas».
- Mantener visibles las deducciones, los descansos, las retiradas y el corte de cada
  grupo o fase. Al pie, incluir los criterios de desempate, la fecha de actualización
  y una franja de dos estadísticas con el mejor ataque y la mejor defensa.

### Estadísticas de equipos de la competición

- En el menú del organizador, colocar «Estadísticas de equipos» entre «Rankings» y
  «Rendimiento de equipos». Mantener los tres destinos separados. Mostrar el acceso
  a las estadísticas de equipos solo con `statistics.read`.

- Indicar el origen oficial, el número de equipos y la fecha de actualización junto al
  título. La unidad elegida rige la franja de líderes, la tabla y el cara a cara.
  PJ y minutos conservan sus totales y el rating siempre es un promedio.
- Agrupar la tabla compacta por ataque, pases, defensa, disciplina y premios. Mostrar
  una barra proporcional en la columna ordenada y desplegar la ficha completa desde el
  nombre del equipo. En móvil, llevar PJ y minutos debajo del nombre.
- Con dos o más equipos, ofrecer «Cara a cara» con selectores intercambiables, barras
  sobre la misma escala por métrica y opción de ver todas las cifras. Conservar unidad,
  categoría y orden al volver. Distinguir el cero, el dato parcial (*) y la ausencia (—).

### Estadísticas del jugador en una competición

- En el espacio personal, abrir «Estadísticas» desde la cabecera de «Partidos».
  Las migas permiten regresar al calendario del torneo o a «Competiciones».
  «Mis estadísticas» del menú personal conserva el perfil de EA.
- Indicar la muestra de resultados oficiales y los minutos si están completos.
  Reunir rating, goles, asistencias y premios MVP en una franja. Alternar entre
  totales, por partido y por 90 minutos. El rating conserva el promedio por partido.
- Abrir «Ataque» de inicio. Permitir abrir y cerrar Ataque, Pases, Defensa y
  Disciplina por separado para comparar categorías. Al cambiar de unidad,
  conservar las secciones abiertas y actualizar también los resúmenes plegados.
- Calcular la conversión de tiros, la precisión de pase y las entradas ganadas
  con los totales de la misma muestra. Acompañar cada porcentaje con los aciertos
  y los intentos. Con cero intentos, datos ausentes o parciales, explicar el motivo
  y omitir el porcentaje. Reservar 0 % para intentos sin aciertos.

### Partidos de la competición

Las rutas de jugador `/player/competitions/$competitionId/matches` y
`/orgs/$orgId/competitions/$competitionId/matches` comparten calendario. Mantener
«Enfrentamientos» de administración agrupado por jornadas. En Partidos, las migas
vuelven a Competiciones y al detalle. Mostrar la zona horaria del torneo.

- Aplicar estado, jornada y equipo a los cruces autorizados antes de destacar el
  programado con el inicio futuro más cercano. Recalcular al llegar la hora. Si no hay
  ninguno, mostrar directamente el calendario. Conservar el estado que informa la API.
- Cada cruce aparece una sola vez. Los filtros cuentan el conjunto completo y el
  calendario cuenta las filas restantes. Omitir la sección si solo queda el destacado.
- Usar la [superficie de partido](#superficie-de-partido) con escudos de iniciales
  cuando solo se conocen los nombres. Mostrar jornada, fase si corresponde, fecha,
  equipos y hora o resultado oficial. Diferenciar resultados pendientes, administrativos,
  globales y partidos independientes. La fila completa abre el enfrentamiento.
- Conservar el origen y los filtros al regresar. El enlace «Ver partido» del destacado
  comparte el mismo destino y nombre accesible que una fila.

### Mi equipo

Las rutas `/player/competitions/$competitionId/team` y
`/orgs/$orgId/competitions/$competitionId/team` comparten la vista. La pantalla de
gestión «Plantilla» conserva su propia cabecera.

- La portada muestra el escudo de iniciales, equipo, competición y estado de la
  plantilla sobre la foto de estadio. Debajo se agrupan plazas, rol propio y club EA.
  Segmentar la barra por plaza hasta 32 plazas y usar una barra continua para más.
- Combinar el buscador por nombre con Todos, Capitanes o Jugadores. Capitanes incluye
  a los subcapitanes. Conservar los totales del equipo y la sección de sanciones al
  filtrar. «Limpiar filtros» restablece ambas opciones y devuelve el foco al buscador.
- Identificar la fila propia con «Tú». En móvil, colocar la plataforma bajo el nombre.
  Mostrar las acciones según los permisos efectivos. Si la plantilla está cerrada
  o llena, ofrecer «Invitaciones» a quien pueda gestionarlas.

### Plantilla

En las rutas de gestión `/player/competitions/$competitionId/team/roster` y
`/orgs/$orgId/competitions/$competitionId/team/roster`, usar el resumen compacto de
Invitaciones del equipo. Incluir el club EA y permitir editarlo según los permisos.

- Alinear «Cerrar plantilla» con «Invitar jugador» en la cabecera. Usar borde para
  cerrar o abrir y reservar la lima para invitar. En móvil, mantener el grupo bajo
  el título. Confirmar el cambio de estado y mostrar «Invitaciones» si la plantilla
  está completa o cerrada.
- Compartir los filtros de Mi equipo y añadir las cantidades por rol. Ordenar por
  fecha de alta, con los primeros integrantes arriba. En escritorio, «Alta» invierte
  el orden. En móvil, priorizar nombre, plataforma y rol.
- Al transferir la capitanía, indicar quién pasa a jugador antes de confirmar.
  Conservar las sanciones del equipo debajo de la tabla.

### Invitaciones del equipo

En `/player/competitions/$competitionId/team/invitations` y
`/orgs/$orgId/competitions/$competitionId/team/invitations`, el resumen compacto
identifica al equipo y la competición. Comparte el indicador de plazas de Mi equipo.
El estado de la plantilla y el cupo se muestran por separado.

- Mostrar tres opciones de selección única en una fila, apiladas en móvil. «Por ID de
  juego» exige el identificador registrado del destinatario. «Enlace individual» es
  la selección inicial y admite un solo uso. «Enlace de grupo» admite varios usos
  y siempre asigna el rol de jugador.
- Solo quien puede gestionar roles elige otro rol en las dos modalidades de un uso.
  Al cambiar de modalidad, volver al rol de jugador y mantener los mensajes separados.
- Mostrar la vigencia y una sola acción principal. Al crear la invitación, ofrecer
  «Copiar enlace» y «Nueva invitación». El enlace solo está disponible en esta vista
  hasta salir, recargar o iniciar otra invitación.
- Con la plantilla cerrada o llena, explicar el impedimento en lugar del formulario.
  Enlazar a Plantilla si la persona puede gestionarla. Respetar las restricciones de
  la inscripción y las de acceso al equipo.

### Mis estadísticas

Referencia: `player-profile/player-statistics-page.tsx` y sus stories.
La cabecera reúne el título, la ventana de EA, el filtro de periodo y «Ver estos partidos».
Por debajo de 24 rem disponibles, el título conserva sus 24 px y ocupa una fila completa.
El periodo y el enlace quedan debajo del texto de apoyo. Durante la carga, el indicador
compacto mantiene la etiqueta accesible y deja espacio al filtro.
Debajo va la franja de identidad y cuatro indicadores de la
[composición perfil](#composicion-stat-perfil), seguida del aviso de datos parciales cuando corresponda.

- **Rating por partido** comparte fila con **Últimos 5 partidos** en proporción 1.9:1
  desde 50 rem disponibles. En espacios más estrechos se oculta la lista si hay gráfico.
  Las barras van en orden cronológico con escala de 0 a 10, valor, fecha y letra del
  resultado. Una línea discontinua marca la media del periodo cuando el resumen ofrece
  un rating completo. Un guion identifica un rating ausente y el cero conserva su valor.
  El gráfico abre por el extremo más reciente y admite desplazamiento horizontal.
  La lista va del partido más reciente al más antiguo. La selección en lima sincroniza
  la barra, la fila y el detalle con fecha, hora, resultado y rating. Se puede elegir un
  partido con los botones anterior y siguiente, al tocar una barra o fila y con las
  flechas, Inicio y Fin sobre el gráfico.
- **Atributos** reúne radar, barras de 0 a 100 y desglose en una sección. Empieza en
  Ataque si está disponible. Tocar un vértice, una etiqueta o una barra actualiza la
  selección y el detalle. Las barras admiten teclado con flechas, Inicio y Fin.
  El punto fuerte se destaca por separado. Con menos de tres categorías se mantienen
  los valores y el detalle sin trazar el radar.
- **Comparación de equipos** en el resumen del partido personal enfrenta al club
  seleccionado en lima y al rival en azul. El marcador, los escudos y las cifras
  identifican los lados. Las cantidades comparten una escala por fila y los porcentajes
  usan la escala de 0 a 100. «Ataque», «Pase» y «Defensa» filtran las filas en la
  propia tarjeta. «Todo» muestra las ocho métricas y es la opción inicial.

- **Player Plus** ocupa una sola sección al final de Mis estadísticas. El acceso desde
  precios o Plan y uso (`?plus=manage`) la coloca al principio y conserva esa ubicación
  al cambiar de periodo. Sin acceso, la portada de estadio presenta la comparativa,
  el precio de USD 3 al mes sin prueba o la activación voluntaria del beneficio incluido.
  Antes de la activación, mostrar una demostración local rotulada «Datos de ejemplo»
  bajo la portada, salvo si ya hay un pedido o una suscripción personal. «Rendimiento»
  alterna entre rating, goles, asistencias y pase. En «Posiciones», el campo y la lista
  comparten la selección. La demostración nunca solicita datos premium y se sustituye
  por la comparación real al activar el acceso.
  La contratación requiere confirmación explícita. Gestión, pagos y comprobantes se
  abren en un diálogo, presentado como panel inferior en móvil.
- La suscripción muestra el precio mensual junto al título. En Player Plus y en Plan y uso,
  «País de facturación» usa un selector con búsqueda por nombre en el idioma de la interfaz.
  Escribir solo filtra. Elegir otro país actualiza la pasarela y borra la aceptación anterior.
  Si el país no admite pagos en línea, mantener el selector disponible.
- Con acceso, comparar los 5 partidos anteriores con los últimos 5 mediante barras
  emparejadas para rating, goles, asistencias y precisión de pase. Elegir una fila
  muestra su detalle y volver a elegirla lo cierra. Las diferencias de precisión se
  muestran en puntos porcentuales. Un valor desconocido se representa con una raya.
  El campo sitúa la valoración media por posición y la lista incluye el número de
  partidos. Las posiciones desconocidas aparecen solo en la lista. Con menos de 10
  apariciones, ofrecer el filtro de fechas y el progreso si EA confirma la muestra.
  Si EA devuelve datos parciales, mostrar el aviso sin inferir el progreso.
- Debajo de la comparación, cuatro pestañas: **Informe** (resumen, consejo, mejor partido,
  fortalezas y oportunidades), **Compañeros** (química y comparación), **Regularidad**
  (consistencia y rachas) y **Tarjeta**. Cada análisis muestra su muestra y periodo. La química
  se presenta como un patrón observado, no como una causa. Si faltan datos de EA, el aviso de
  cobertura precede al análisis y una ausencia no se da por confirmada.
- La **tarjeta** es una imagen PNG de 1080 × 1350 con tres colores (Grafito, Lima y Oliva) y dos
  diseños (Radar y Barras). La vista previa es la misma imagen que se descarga. Incluye solo
  gamertag, club, posición, atributos, totales y periodo. La Valoración Futrob muestra su fórmula
  y se omite con una raya si falta un atributo con peso.
- Un 402, un 403 o un error del análisis se explica dentro de Player Plus. Las estadísticas
  gratuitas siguen completas. El aviso de plan indica USD 3 al mes, sin prueba gratuita, y el
  beneficio de Pro y Liga.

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
Los gráficos tienen contexto temporal, muestra y alternativa textual. El detalle se consulta
con teclado, puntero o toque. Un rating desconocido se identifica con un guion y «Sin datos».

### Mis partidos

Referencia: `player-matches-page.tsx`, `player-matches-list.tsx` y `player-match-row.tsx`.
La cabecera enlaza a Mis estadísticas e indica la ventana de hasta 50 partidos de EA.
Mostrar diez partidos por tanda. Calcular el resumen con toda la selección y conservar las
tandas visibles al volver del detalle. Cambiar el club, periodo, vista u orden reinicia la lista.
Debajo van el periodo, los filtros, el recuento de partidos, el orden y el
[resumen de perfil compacto](#composicion-stat-perfil). Agrupar el historial por día.

Cada partido tiene un enlace que cubre toda la [superficie de partido](#superficie-de-partido),
con foco visible y nombre accesible que incluye ambos equipos y el marcador.
Desde 44 rem, alinear modalidad y hora a la izquierda, equipos y marcador al centro
y resultado y distinciones a la derecha. En anchos menores, colocar el duelo debajo
de la cabecera, con los nombres en hasta dos líneas bajo los escudos. Una línea fina
separa la actuación personal del resultado del club. «Ver partido» cierra la franja
a la derecha y se reduce a una flecha cuando el contenedor mide menos de 24 rem.

Aplicar primero el periodo válido y después la modalidad (Todos, Liga, Playoff o Amistosos).
El resumen, la agrupación y el orden usan esa selección. Mostrar el total del club y cuántos
jugó la persona. «Quitar fechas» conserva club, modalidad y orden. «Mis estadísticas» recupera
el mismo periodo. Ignorar fechas incompletas, imposibles o invertidas y clubes sin asociación.
«No jugaste» conserva la fila del club y oculta la franja de actuación. La versión estrecha conserva
ambos equipos, score y acción sin scroll de página. Al volver del detalle, preservar
vista, orden, filtros y posición. No llamar aprobado a un partido solo porque proviene
de EA. El resumen de [Inicio del jugador](#inicio-del-jugador) conserva la misma
distinción entre el marcador del club y la actuación personal.

### Detalle del partido personal

Referencia: `provider-match-detail-page.tsx` y componentes `provider-match-detail-*`.
La ruta de navegación permite volver a Mis partidos con los filtros y la posición de la lista.
El marcador compacto reúne el resultado, la modalidad, la fecha y la hora con los dos escudos
y el estado del partido. Debajo, las pestañas Resumen, Jugadores y Datos del partido usan
el mismo control segmentado que el historial, con la selección en lima.

- **Resumen.** Si jugaste, una franja muestra tu identidad, posición, minutos y MVP cuando
  corresponda, junto con el rating, los goles, las asistencias y los tiros. En móvil, las
  cuatro cifras van debajo de la identidad. En anchos mínimos se distribuyen en dos filas.
- **Comparación.** Mostrar el club seleccionado primero. Los recuentos comparten la escala
  del mayor valor de cada par. La precisión de pase usa una escala del 0 al 100 %.
  A partir de 48 rem, colocar a la derecha el desglose personal de pases, entradas y
  tarjetas seguido de los destacados. En pantallas estrechas, apilar en ese orden.
- **Destacados.** Cada fila identifica la distinción, al jugador y su cifra principal.
  Los datos secundarios se pueden desplegar con el teclado o al pulsar la fila.
- **Sin participación.** Mostrar «No jugaste» en el marcador y conservar la comparación
  y los destacados. Omitir la franja y el desglose personal. Los datos desconocidos
  se distinguen de un cero y las precisiones sin intentos se muestran sin barra.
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

En las tablas de competición, usar cabeceras transparentes en mayúsculas, cifras tabulares y
divisores finos. En escritorio, una fila sencilla mide 36–40 px y una segunda línea puede
aumentar su altura. Los controles táctiles conservan al menos 44 px. En Clasificación agrupar
visualmente G · E · P y GF : GC, manteniendo un encabezado semántico por cifra. Resaltar la
posición del líder en lima y conservar las marcas de clasificación y desempate.

Al desplegar una fila, el resumen y sus datos comparten superficie. El control indica
`aria-expanded` y señala el detalle visible mediante `aria-controls`. En Sanciones, la flecha
despliega el motivo y el efecto o la revocación. El resto de la fila abre el panel completo.
Las acciones de gestión conservan los permisos y confirmaciones de cada pantalla.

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
   o el aviso de planes no disponibles. Debajo va el bloque personal de Player Plus.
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
- En `#precios` y `/pricing`, `PricingPlayerPlus` ocupa todo el ancho debajo de los planes de
  organización, incluso si falla el catálogo. «Para jugadores» identifica el plan
  personal. Mostrar USD 3/mes y el
  beneficio del creador que sigue organizando en Pro o Liga. «Obtener Player Plus»
  (`outline`) pasa por el registro y la revisión del perfil si hacen falta y abre
  `/player/statistics?plus=manage`. En móvil se apilan título, descripción y acción.

### Shell autenticado

#### Layout

La app autenticada (fuera de onboarding) usa un marco único:

```text
sidebar izquierda | command bar + contenido con scroll + action bar opcional
```

La sidebar tiene dos diseños, disponibles en todos los planes. Cada cuenta elige el suyo en
Configuración y la preferencia se guarda en la cuenta. Scroll independiente del contenido central en ambos.

**Navegación (predeterminado).** No muestra pendientes:

1. **Header sticky:** selector de contexto sin borde, con el tipo de espacio sobre el nombre y un detalle de cancha al fondo. El control para contraer queda a la derecha.
   - El selector abierto ocupa la esquina superior del sidebar en escritorio y se presenta como panel inferior sobre la navegación atenuada en móvil. La cabecera identifica el espacio activo y el rol. No repetirlo en la lista. Agrupar los demás destinos en Clubes EA, Competiciones y Organizaciones con el rol visible y omitir los grupos vacíos.
   - A partir de seis espacios disponibles, incluido el activo, mostrar búsqueda local por nombre sin distinguir mayúsculas ni tildes. Excluir las acciones del recuento. Al volver de «Añadir o crear», conservar la consulta. Al cerrar, limpiarla. Si la cuenta aún no tiene espacios, ofrecer directamente añadir un club o crear una competición u organización.
   - «Añadir club» usa un diálogo centrado en escritorio y un panel inferior en móvil. Mostrar la plataforma junto al buscador y hasta tres tarjetas con escudo, nombre e ID. Si falla la imagen, usar las iniciales. Al elegir, mostrar el club en la cabecera de cancha y habilitar la confirmación en el pie. Permitir cambiar de tarjeta sin repetir la búsqueda. Editar el nombre o cambiar de plataforma limpia la selección.
2. **Content (scroll):** enlaces agrupados después de aplicar permisos. El espacio personal distingue General, Mi juego y Comunidad. En la organización se separan General y Administración. En la competición aparecen Competición, Equipo o Administración según el acceso. Se omiten los grupos vacíos.
3. **Footer sticky:** menú de cuenta con avatar, nombre abreviado y «Mi cuenta». Abre hacia arriba.

**Con pendientes:**

1. **Header sticky:** fila de cuenta (avatar + nombre abreviado + colapsar) y selector de contexto.
2. **Content (scroll):** pendientes del espacio activo: filas abiertas que requieren acción de la proyección de actividad (`QueueTaskItem`). Un operador de la organización ve las de la organización (disputas); el resto ve las suyas y las de los equipos que capitanea (confirmaciones, invitaciones dirigidas). El encabezado muestra el número de pendientes cuando hay tareas y añade «+» si hay otra página. En vacío muestra «Nada por ahora».
3. **Footer sticky:** los mismos enlaces en una lista sin títulos de grupo, con desplazamiento propio si falta altura.

En escritorio la barra se contrae a 56 px con iconos centrados, nombres accesibles y control para volver a expandir. Se ocultan los títulos y el dibujo de la cancha.

**Navegación web móvil.** Por debajo de `md`, la barra inferior muestra hasta cuatro enlaces del espacio y «Más». Usar iconos de 22 px, etiquetas de 12 px, áreas táctiles de al menos 44 × 44 px y fondo grafito con área segura. El destino actual usa texto e icono lima con fondo lima tenue detrás del icono. Si está en «Más», resaltar ese botón y el destino dentro del panel.

- Jugador tiene Inicio, Partidos, Estadísticas y Torneos. Organización tiene Inicio, Torneos, Equipos y Actividad.
- En competición, el organizador tiene Resumen, Calendario, Tabla y Cruces. El jugador tiene Resumen, Partidos, Estadísticas y Mi equipo. Usar solo enlaces permitidos del registro activo.
- «Más» abre un panel inferior con los accesos restantes en tres columnas, cambiar de espacio, buscar y el menú de cuenta al pie. Un punto lima indica tareas pendientes del espacio. Mostrar la primera tarea con «Ver más» o la lista completa si se eligió «Con pendientes». Seguir un enlace o una tarea cierra el panel.

Las listas separan sus ítems con un gap de 8 px. Las filas miden al menos 36 px en escritorio y 44 px en pantallas táctiles o en el panel móvil. El destino actual lleva `aria-current="page"`, icono y texto lima sobre un fondo lima tenue. En la barra contraída se conserva el icono lima sobre fondo grafito. El foco de teclado se distingue de la selección.

La app nativa usa Expo Router con tabs para los destinos frecuentes y Stack/overlays nativos para detalle y operaciones. **Más** agrupa destinos secundarios. El selector de contexto permanece siempre accesible desde el header; cambiar de tab no cambia por sí solo el espacio, club, organización o competición activos.

La barra superior mide 56 px y comparte el fondo grafito del sidebar. La ficha de juego muestra el identificador de EA en 14 px y el club seleccionado en 12 px. Si solo hay un dato, ocupa la primera línea. Con el sidebar expandido aparece la marca de EA sobre un fondo lima tenue. Con la barra lateral contraída o en móvil, el escudo del club sustituye a la marca de EA. Si falta la imagen se usan las iniciales y, si no hay club, se conserva la marca de EA. En una organización o competición se muestran el icono del espacio, su nombre y el rol disponible.

El buscador de escritorio muestra «Buscar o ir a…» y el atajo de teclado. Cuando queda poco espacio usa «Buscar…». En móvil la ficha abre el selector de espacios. La lupa y la cuenta quedan a la derecha con áreas de 44 × 44 px. Se conservan las acciones contextuales según la ruta y los permisos.

#### Conexión en la web autenticada

`ConnectionScope` muestra un único aviso al inicio del contenido. `InlineConnection` permite
colocarlo debajo de la cabecera, junto a los datos afectados. `PageScaffold` ya incluye ese espacio.
Mantener el formulario, los filtros y los datos que la persona aún tiene permiso para consultar.

- **Sin conexión.** Usar ámbar cuando el navegador detecta la desconexión. En Clasificación y
  Actividad indicar la fecha y hora de la última consulta correcta si están disponibles. Esta hora
  es distinta de la fecha de cálculo de la tabla. En la primera lectura en pausa evitar una
  animación de carga indefinida y no afirmar que faltan resultados.
- **Reconectando.** Al volver la red o pulsar «Reintentar», comprobar el acceso a la web con
  `meta.ping`. Mostrar el indicador azul sin giro si se prefiere movimiento reducido.
- **Conexión restablecida.** Mostrar la confirmación en lima durante un máximo de tres segundos,
  solo tras una respuesta válida. Cada consulta confirma su propia actualización. Si vuelve a
  fallar una lectura, conservar el aviso específico y el reintento de esa consulta.
- **Fallos por separado.** Distinguir la web inaccesible de un fallo del servicio, una denegación
  de acceso y los problemas de sincronización con EA. La comprobación de red no reenvía formularios
  ni modifica las políticas de reintento de las operaciones.

#### Action bar inferior (única)

El shell tiene **una sola** barra inferior (`ShellActionBarHost` → `ActionBar`), bajo el área de
scroll. Para acciones se usa `padding-bottom: calc(0.75rem + env(safe-area-inset-bottom))`. Las páginas registran sus
acciones con `ShellActionBarPortal`; el shell aporta sus comandos contextuales. Ninguna ruta crea
una segunda barra.

- **Un solo modelo.** `commandsFor` decide los comandos por ruta y permisos efectivos;
  `useShellCommandActions` los resuelve a copy y handler una vez. El command bar de escritorio y la
  barra inferior consumen la misma lista: no se duplican controles por ruta.
- **Desde `md`** los comandos del shell viven en el command bar superior; la barra inferior solo
  aparece cuando la página registra acciones.
- **Por debajo de `md`** la barra muestra los destinos del espacio cuando no hay acciones. Si hay comandos del shell, el botón de menú a la izquierda abre todos los destinos. El primer comando queda visible con un área táctil de 44 px y el resto va a `⋯`. Cuando la página registra acciones como Guardar y Continuar, el menú pasa a la cabecera y todos los comandos del shell pasan a `⋯`.
- **`⋯` solo con secundarias reales.** Es un botón icono de 44 × 44 px con nombre accesible «Más
  acciones» que abre un `AdaptiveDialog` (hoja inferior en móvil, diálogo desde `md`). Elegir una
  fila cierra la hoja, ejecuta el mismo handler que escritorio y devuelve el foco a `⋯`; Escape
  también lo devuelve.
- Storybook incluye `Product/Shell/Mobile navigation` con los tres espacios y el panel de pendientes. `Product/Shell/Action bar` cubre 360 y 390 px, teclado, retorno de foco, coexistencia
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

- crear una organización y abrir su inicio, sin exigir una competición; la cuenta de juego se ofrece como desvío opcional desde «Añadir cuenta de juego» junto a «Continuar»;
- aceptar una invitación a una competición y navegar directamente a ella;
- continuar como jugador hacia `/player` sin organización.

En la web, «Vestuario» abre el onboarding con «¿Cómo quieres empezar?» sobre el estadio de
«Saque inicial». Las tres tarjetas ilustradas son botones de avance directo. «Organizar torneos»
abre Organización, «Usar una invitación» abre Invitación y «Empezar como jugador» abre Cuenta.
En móvil se apilan con la ilustración a la izquierda. El indicador de progreso aparece al entrar
en el camino elegido. «Volver» permite cambiar la elección. Repetir el mismo camino conserva
su borrador y elegir otro lo reinicia.

En la web, los pasos siguientes usan «En el centro del campo». El estadio se mantiene de fondo.
La cabecera reúne la marca, el progreso, «Volver» y el selector de idioma. En pantallas estrechas
el progreso pasa a una segunda fila. Cuenta, Club, Invitación y Organización muestran su
ilustración sobre el título y una columna de controles centrada. Confirmar recupera la ilustración
del camino elegido y permite editar los datos. En móvil, la acción principal va primero.

Los tres caminos aseguran un perfil personal de jugador. El identificador de EA es opcional y se
configura en el paso **Cuenta** o posteriormente desde Datos de juego. Los recorridos son:

- Organizador: Intención → Organización → Cuenta (opcional) → Confirmar.
- Invitación: Intención → Invitación → Cuenta → Confirmar.
- Jugador: Intención → Cuenta → Club → Confirmar.

El paso **Club** permite asociar un `ExternalClub` al `PlayerProfile`. Más asociaciones se
añaden después desde el selector de contexto. Un enlace puede abrir el onboarding con algo ya
elegido (`OnboardingHandoff`): `/onboarding/invitation?invitation=<código>` abre Invitación con el
código, y `/onboarding/club?club=<id>&platform=<p>` (desde la búsqueda de la landing)
consulta el club para la sesión y abre Confirmar en el camino Jugador con él seleccionado. Si la
consulta falla, abre Club sin selección. Un actor que ya terminó el onboarding va a Datos de juego. Es opcional y no crea un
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

**General (personal):** Inicio · Competiciones · Datos de juego · Mis partidos · Mis estadísticas · Invitaciones · Actividad.

- **Inicio del jugador:** pendientes urgentes, actuación personal o próximo partido según la hora y la participación, forma reciente de EA, accesos rápidos y actividad. Ver [Inicio del jugador](#inicio-del-jugador).
- **Actividad personal** (`/player/activity`). «Todas» es la vista inicial. «Pendientes» pide al servidor acciones abiertas antes de paginar. «Partidos» e «Invitaciones» filtran las páginas cargadas y mantienen «Cargar más» mientras haya cursor. El filtro se conserva en la URL. Agrupar por día local en Hoy, Ayer, Esta semana (desde el lunes) y Anteriores. En la cronología «Minuto a minuto», mostrar la hora local junto al icono y el plazo solo para acciones vigentes. En móvil, poner la hora bajo el icono y el plazo bajo el asunto. Al desplegar una fila, cerrar la anterior y mostrar el contexto y el enlace al recurso si está disponible. Al fallar una página, conservar las filas y reintentar. Al perder acceso, ocultarlas y ofrecer volver a Inicio.
- **Mis partidos:** una lista de `ProviderMatch` del `ExternalClub` seleccionado en el selector de contexto (requiere `PlayerExternalClubAssociation`; si hay varios, el primero hasta que el jugador elija otro). La vista inicial es Todos. Los enlaces antiguos con `view=recent` abren Todos. Las filas muestran el tipo de partido (liga, playoff, amistoso) y las tarjetas de la aparición cuando el jugador alineó con ese club. Si no alineó con ese club (identificador en el rival o ausente del partido), la fila permanece con el badge «No jugaste» y sin estadísticas personales; el marcador y el W/D/L siguen el club seleccionado. Un badge de hat-trick, póker o repóker aparece cuando la aparición del club seleccionado tiene 3, 4 o 5+ goles. El historial competitivo oficial se consulta mediante `GET /players/me/matches`; no confundirlo con el perfil EA de Mis estadísticas.
- **Detalle de partido personal:** `/player/matches/:providerKey/:externalMatchId` abre desde el último partido de Inicio o una fila de Mis partidos y conserva `club`, `from`, `to`, `view`, `sort` y la posición de la lista al volver. Busca solo en la misma ventana final de 50 `ProviderMatch`: no es un registro persistido ni un acceso directo del proveedor. Un breadcrumb (Mis partidos → clubes) sustituye el enlace de volver; debajo reutiliza el marcador de Mis partidos en formato ampliado, sin el enlace de abrir el partido ni la franja de aparición. La fila puede aparecer desde la caché de la lista, pero el detalle consulta su recurso para obtener las plantillas completas. Debajo, pestañas tipo pills cubren Resumen (comparación de equipos, rendimiento personal y destacados), Jugadores (plantillas) y Datos del partido. Presenta primero el club seleccionado y después el rival; dentro de cada plantilla ordena por rating descendente, deja ratings desconocidos al final y muestra todas las estadísticas persistidas sin convertir `null` en cero. Si el jugador participó, el resumen muestra su rendimiento; si no participó, la fila indica «No jugaste» y no se muestra un panel personal ficticio. Una identidad inválida o ausente usa un estado `not_found`; una ventana parcial incompleta conserva el error recuperable del proveedor.
- **Mis estadísticas:** perfil de rendimiento personal EA, según el patrón de pantalla de este documento; las proyecciones oficiales son una fuente separada.
- **Competiciones** usa la vitrina de Mis competiciones. Al abrir una entidad se activa el grupo Contexto.
- **Datos de juego** (`/player/game-accounts`). La portada muestra el club activo con accesos a
  Mis partidos y Mis estadísticas. Al elegir otra fila, el club anterior ocupa su lugar y se
  conserva la selección del espacio personal. El identificador de EA se edita en su propia
  tarjeta. Invitaciones abre la bandeja personal. Con un solo club se ofrece añadir otro.
  Cada club muestra su ID, plataforma y fecha de asociación. Añadir uno confirma la acción y
  destaca brevemente el club nuevo sin cambiar el que ya estaba activo. Los enlaces antiguos
  a `/player/ea-clubs` redirigen aquí.
  Con clubes y sin identificador, «Registrar identificador» solo pide plataforma e ID de EA.
  Con identificador y sin club se ofrece buscarlo. Si faltan ambos, se puede añadir solo el
  club o completar el registro en tres pasos.
- **Invitaciones** (`/invitations`). Pendientes cuenta las invitaciones vigentes de equipo y de
  competición. La invitación de equipo más próxima a vencer entre los resultados de búsqueda
  ocupa la portada con la foto del estadio, escudo o iniciales, rol, remitente, fechas y mensaje.
  Permitir ver el detalle y confirmar la aceptación o el rechazo. Debajo, mostrar las demás
  invitaciones de equipo por vencimiento y las de competición con enlace a su propia inscripción.
  Historial solo muestra invitaciones de equipo y permite consultar el detalle sin responder.
  El buscador filtra por club, persona o competición. Ofrecer el canje de código una sola vez,
  en la cabecera o en el vacío si ambas consultas terminaron sin pendientes.
- **Aceptar invitación** (`/invitations/accept`). Mostrar una entrada de estadio con
  la foto a la izquierda y el formulario a la derecha. En móvil colocar la foto
  arriba. Volver a Competiciones, Invitaciones o Tus organizaciones según el origen.
  El campo admite un código de competición o un enlace de acceso del mismo sitio.
  «Pegar» lee el portapapeles bajo demanda. Reconocer el formato del enlace no
  confirma su vigencia. Enviar solo el código al pulsar «Aceptar invitación».
  Conservar el valor ante un fallo, explicar el reintento y permitir borrarlo.
- **Unirse a una plantilla** (`/roster-invitations/accept`). En «Canjear código»,
  desplegar «¿Dónde encuentro mi invitación?» para acceder al formulario de plantilla.
  Mostrar la camiseta del vestuario a la izquierda, arriba en móvil, y la cuenta
  de Futrob con la que se realizará el canje. Volver a Invitaciones desde la cabecera.
  Si el enlace corresponde al otro formulario, ofrecer el cambio sin transferir
  el código. El canje manual requiere confirmar «Unirme a la plantilla».
  Abrir directamente el enlace con código conserva el canje automático y la vuelta
  a Inicio. Ante un fallo, mostrar su motivo y permitir reintentar al vencer la espera.
- **Invitación para inscribir un equipo** (`/entry-invitations/$invitationId` y
  `/entry-invitations/link/$code`). En Tribuna, la copa y la competición van a la
  izquierda del formulario, arriba en móvil. Mostrar organización, edición, plataforma
  y, cuando corresponda, vencimiento y mensaje. Los clubes de EA sugieren nombres.
  Con varios, permitir elegir sin selección inicial o escribir otro. Con uno, dejar
  editar la sugerencia. Sin clubes, pedir el nombre. Previsualizar el escudo con
  iniciales, el nombre y el rol de capitán mientras se edita. «Aceptar e inscribir
  equipo» abre Mi equipo. Solo las invitaciones directas se pueden rechazar, previa
  confirmación. Cancelar conserva el nombre. Sin sesión, el enlace compartido permite
  crear cuenta o iniciar sesión y volver a la invitación.

La vista personal no muestra disputas, payloads EA crudos, tokens ni datos administrativos de organizaciones en las que el actor no sea miembro.

#### Actividad de la organización

En Inicio, **Actividad reciente** muestra cuatro eventos agrupados por fecha local y permite desplegar hasta diez. «Ver toda la actividad» abre `/orgs/:orgId/activity`. Si no hay eventos, Inicio muestra el estado vacío sin enlace. Solo se ven los eventos que la persona puede consultar en la organización. Ante una denegación se ocultan los datos y se ofrece volver a Inicio.

En **Todas**, la franja «Requieren tu atención» muestra un pendiente y permite elegir entre otros dos sin salir de la pantalla. Cada tarea identifica su competición, el equipo o enfrentamiento y el plazo cuando existe. «Ver pendientes» lleva a la lista completa de acciones abiertas y vigentes. El historial omite esas tareas. Si no hay pendientes, empieza directamente con la actividad. «Partidos» e «Inscripciones» filtran los eventos cargados, incluidos los que requieren acción.

El selector de competición filtra tanto el historial como los pendientes antes de paginar, sin salir de la organización. La URL guarda el filtro, la competición y la vista. «Cronología» agrupa por día local e identifica la competición en cada fila. «Por competición» agrupa los eventos cargados por identificador de competición, en orden de última actividad, y permite desplegar un grupo a la vez. Los eventos sin competición conservan su propio grupo. Al abrir una fila se puede consultar la fecha y acceder al recurso cuando esté disponible. «Cargar más» incorpora hasta 25 eventos por página.

#### Auditoría de la competición

En `/orgs/:orgId/competitions/:competitionId/audit`, **Cronología** presenta cada cambio con hora local, icono, relato de la acción, recurso y una línea de motivo si existe. Agrupa las filas compactas por fecha local. Las decisiones automáticas conservan su relato sin atribuirlas a la persona que inició la operación. El enlace del recurso lleva a su pantalla y el resto de la fila abre el detalle adaptable. En móvil, «Filtros» despliega los controles.

**Por recurso** (`?view=resource`) agrupa solo los eventos de la página actual. Ordena los grupos por su último cambio, muestra el número de eventos y despliega uno a la vez. Las inscripciones que comparten el identificador de la competición se distinguen por la etiqueta del equipo. Sin etiqueta se muestran por separado. El detalle recorre la página en el orden de la vista elegida y abre el grupo de destino para devolver el foco al evento al cerrar. Cambiar de vista conserva filtros y página.

#### Sanciones de la competición

La vista del organizador agrupa por ID de equipo las sanciones al club y a sus jugadores. El grupo con la sanción más reciente aparece primero y solo se despliega un equipo a la vez. La cabecera incluye escudo con iniciales, fecha del último registro y recuentos de vigentes y revocadas. Cada fila compacta abre el detalle adaptable con motivo, efecto, datos de auditoría y revocación cuando corresponda. En móvil se conserva el destinatario, el tipo, la cantidad, la fecha y el estado.

Las pestañas Todas, Vigentes y Revocadas cuentan las coincidencias de la búsqueda y los filtros de tipo y destinatario. La URL guarda los filtros. Al registrar una sanción se vuelve al listado completo para mostrarla. Revocar y oficializar una derrota se ofrecen en el detalle según los permisos de gestión y aprobación respectivos. Mi equipo y Plantilla mantienen su tabla de solo lectura.

#### Reglamento de la competición

La cabecera muestra el estado y el nombre de la competición. «Editar reglas» abre el paso de reglas de Configuración cuando la competición está en borrador y la persona puede editarla. En los demás casos se indica «Solo lectura». La franja con la cancha resume formato, equipos y límite de plantilla.

Con una sola etapa se muestran directamente los enfrentamientos, los puntos por resultado y la reprogramación. Con dos etapas se usan pestañas y «Comparar etapas». La tabla agrupa las reglas, resalta las diferencias y permite filtrar con «Solo diferencias». El guion indica que la regla no aplica en esa etapa. Al volver se conserva la pestaña elegida.

«Reglas de Futrob» reúne el orden de clasificación, el gol de visitante y la validación de resultados. El panel va a la derecha en escritorio, debajo en móvil y se puede desplegar debajo de la comparación.

#### Actividad de la competición

Desde una competición, **Actividad** conserva su navegación en `/orgs/:orgId/competitions/:competitionId/activity`. El historial y los pendientes se consultan por separado con el mismo identificador de competición en cada página. Solo se muestran a quien puede aprobar resultados en esa competición.

La primera franja destaca un pendiente y permite elegir otros dos. «Ver pendientes» abre la lista completa cuando hay más. En móvil, las demás opciones se colocan debajo. Sin pendientes, la cronología ocupa el primer lugar. Agrupa los eventos por fecha local, permite desplegar una fila a la vez y evita repetir los pendientes. Una disputa abierta lleva al caso seleccionado y una resuelta lleva a su enfrentamiento.

Las pestañas son **Todas**, **Pendientes**, **Partidos** e **Inscripciones**. La URL conserva el filtro y el orden. «Cargar más» añade hasta 25 eventos. El orden y los filtros por tipo se aplican a los eventos cargados.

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

#### Auditoría de la organización

En `/orgs/:orgId/settings/audit`, **Cronología** agrupa por día local los eventos de la organización y sus competiciones. Cada fila compacta muestra la hora, quién hizo qué, el recurso, el motivo si existe y el ámbito. Las sincronizaciones sin nombre se distinguen por la hora con segundos y conservan la referencia en el detalle. En móvil el ámbito aparece debajo del recurso y «Filtros» despliega los controles.

**Por ámbito** (`?view=scope`) muestra primero los eventos de la organización y luego las competiciones según su cambio más reciente. Cada grupo se pliega de forma independiente y cuenta solo los eventos de la página actual. Las competiciones se separan por ID aunque coincidan los nombres o falte acceso al catálogo. El historial mantiene los filtros y la página al cambiar de vista. «Anterior» y «Siguiente» en el detalle siguen el orden de la vista, abren el grupo de destino y permiten volver al evento al cerrar.

#### Miembros y roles

La página conserva la cabecera y el CTA «Invitar miembro», condicionado por permisos. Con
`organizations.audit.read`, la cabecera añade «Ver auditoría» (botón `outline` con enlace) hacia
el visor de Auditoría, que es donde se consultan los cambios de roles y permisos.
La cabecera muestra la organización. En móvil «Ver auditoría» conserva el icono y el nombre
accesible, e «Invitar miembro» se abrevia a «Invitar». Las acciones usan la densidad compacta
de escritorio y mantienen un área táctil mínima de 44 px. La separación entre secciones es de 16 px.

- «Miembros» agrupa las filas por rol en el orden Organizadores, Staff y Miembros. Cada grupo
  se puede plegar y cuenta las coincidencias de la búsqueda por nombre o correo y del filtro de rol.
  Al cambiar los filtros se abren los grupos con coincidencias.
- La fila resume el acceso a competiciones debajo de la identidad en móvil y a su derecha
  en escritorio. Un clic, Intro o Espacio abre o cierra el detalle en la propia fila.
  Solo se muestra un detalle a la vez. Incluye rol, incorporación, accesos y restricciones.
  «Cambiar rol» y «Otorgar permiso» despliegan los formularios según los permisos del usuario.
- La pestaña «Miembros» muestra el total. La de invitaciones cuenta solo las pendientes
  y añade «+» si quedan páginas por cargar. Volver a «Miembros» conserva los filtros.
- «Invitaciones» (ancla `#invitations`) solo aparece con `organizations.invitations.manage` y
  pide sus datos por separado del listado. Un `ChoiceGroup` `pill` filtra por estado
  (Pendientes por defecto, Aceptadas, Caducadas, Revocadas). En móvil las filas apilan los datos. La tabla muestra Destinatario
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

#### Tus organizaciones

En `/orgs`, con el onboarding completo y sin otro destino tras el inicio de sesión,
quien pertenece a varias organizaciones elige una. Una sola membresía abre su inicio
directamente. Sin membresías, el inicio de sesión lleva al espacio personal.

La cabecera ofrece «Unirme a otra» y «Crear organización». De dos a cinco membresías
se muestran fichas con detalles de cancha, escudo o iniciales, nombre y rol. En móvil
se apilan y cada ficha se lee en una fila. A partir de seis, la lista compacta permite
buscar por nombre sin distinguir mayúsculas ni tildes. El umbral depende del total,
incluso al filtrar. Limpiar la búsqueda restaura la lista y el foco en el campo.
Toda la ficha o fila abre la organización. Un error de acceso oculta la lista y un
fallo temporal permite reintentar.

#### Crear organización

En `/orgs/new`, el nombre genera la dirección pública hasta que el usuario la edita. La
zona horaria parte de la del navegador. Ambas filas muestran su valor y permiten editarlo
sin salir del formulario. Solo se abre una a la vez. Si la dirección falla al enviar,
se abre la fila, se enfoca el campo y se ofrece la sugerencia del servidor cuando exista.

La ficha muestra el escudo opcional o las iniciales, el nombre y la dirección. A partir de
39 rem de contenido va a la derecha e incluye la zona horaria. Por debajo aparece arriba
como franja. El portal se activa al publicar la primera competición. «Crear organización»
abre Competiciones. Si falla la subida del escudo después de crear, se puede reintentar
solo la subida o continuar sin escudo. El alta durante el onboarding y el diálogo de creación
de competición mantienen sus propios flujos.

#### Ajustes de la organización

Ruta `/orgs/:orgId/settings`. La franja reúne el escudo o las iniciales, el nombre, la
dirección pública y el estado del portal. La vista previa refleja el borrador. «Abrir portal»
apunta a la dirección guardada y solo aparece si hay alguna competición pública.

Con `organizations.update`, el botón de cámara permite elegir un escudo local. Nombre y
dirección comparten fila desde 40 rem de contenido. La zona horaria se aplica a las competiciones
nuevas. «Revisar cambios» valida la dirección editada y abre un `AdaptiveDialog` con los valores
anteriores y nuevos de cada cambio. «Volver» conserva el borrador, «Descartar» lo restaura y
«Guardar cambios» confirma la escritura. Si falla el escudo después de guardar el perfil,
queda pendiente solo el escudo.

En modo de lectura se conservan la franja y los datos del perfil. Administración ofrece
Miembros y roles, Plan y uso y Auditoría según cada permiso. Los accesos se apilan por debajo de
40 rem. Si se deniega la lectura del perfil, se ofrece una salida al espacio personal.

#### Plan y uso

Ruta `/orgs/:orgId/settings/plan`. Cabecera con el nombre de la organización. La franja reúne
el plan actual, su estado, la comparación y tres indicadores seleccionables de uso. Desde
40 rem de contenido se muestran en columnas y por debajo se apilan. Cada indicador muestra
consumo, límite y saldo. Al 80 % avisa de la proximidad del límite y al agotarlo explica qué
acción se bloquea. Un cupo sin límite se identifica con texto y se omite la barra. La fecha
de reinicio y el uso justo corresponden solo a las sincronizaciones con EA.

Al elegir un indicador, se abre debajo de la franja la explicación y la comparación por plan.
Volver a seleccionarlo cierra el detalle. El plan vigente usa los cupos efectivos de la
organización y los demás, el catálogo público. La comparación completa se abre en un diálogo
adaptable. Las funciones disponibles aparecen primero, con el detalle de formatos bajo demanda.
Las funciones de planes superiores y las próximas se despliegan por separado. El historial
ocupa todo el ancho. En Pro y Liga, el enlace personal a Player Plus va después del historial.

`billing.read` permite consultar y comparar. Sin ese permiso se muestra el estado de acceso
denegado con salida a la organización. La gestión exige `billing.plans.request` y respeta
la disponibilidad de pagos y solicitudes manuales que determine el servidor. Una solicitud
pendiente se puede retirar. Consultar los cupos no cambia el plan.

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
- Con competiciones, las teselas de activas y borradores eligen la pestaña correspondiente. Equipos abre el directorio de la organización.
- «Recientes» muestra las cinco últimas competiciones actualizadas. «Activas» y «Borradores» filtran la lista completa. «Ver todas» amplía la lista en Inicio y «Ver recientes» recupera la selección inicial. La URL conserva el filtro con `homeTab`.
- La tabla compacta muestra el nombre, el formato, el estado, los equipos aprobados y el cupo cuando existe, la fecha de inicio y el menú de acciones. En móvil se apilan los datos y se omite el formato. Sin fecha se muestra «Sin fecha». Si el conteo falla se muestra «Sin datos».
- «Actividad reciente» agrupa por día local los cuatro eventos más recientes. Se pueden desplegar hasta diez y volver a contraerlos. «Ver toda la actividad» abre el historial de la organización.

#### Competiciones de la organización

Referencia: `organization-competitions-page.tsx` en `/orgs/:orgId/competitions`.

- «Activas», «Borradores» y «Finalizadas y archivadas» muestran el número de coincidencias y se pueden plegar. El historial empieza cerrado si hay otros grupos. Buscar por nombre o filtrar por estado despliega las coincidencias.
- Cada grupo se ordena por última actualización, nombre o número de equipos aprobados. La URL conserva búsqueda, estado, orden y grupos plegados al volver de una competición.
- Las filas compactas siguen el patrón de Inicio. En escritorio, el acceso rápido abre Equipos durante las inscripciones, Enfrentamientos en las publicadas, Configurar en los borradores y Resumen en las demás. En móvil las acciones están en el menú de tres puntos.
- «Crear competición» requiere `competitions.update`. Si la organización aún no tiene competiciones, «Nueva competición» aparece en el estado vacío. Sin coincidencias se ofrece «Limpiar filtros».

#### Equipos de la organización

Referencia: `organization-teams-page.tsx` en `/orgs/:orgId/teams`.

- El encabezado identifica la organización e indica cuántos equipos hay. El buscador por nombre y los filtros por inscripción y competición preceden a la lista compacta.
- Cada equipo aparece una vez. «Con pendientes» separa el número de equipos del número de solicitudes. Le siguen «Sin pendientes», «Solo rechazadas» y «Sin competiciones». Este último grupo empieza plegado si hay otros grupos y se abre al filtrar. Si faltan datos, «Inscripciones sin verificar» evita dar por hecho que no hay solicitudes pendientes.
- La fila muestra las iniciales en un escudo, el nombre, la primera competición y el estado prioritario. Al desplegarla aparecen las inscripciones de la competición elegida o de todas. La fecha de creación pasa al detalle en móvil. Cada enlace a una plantilla requiere permiso para leer participantes y esa plantilla.
- La URL conserva los filtros, los grupos plegados y el equipo abierto al volver de una plantilla.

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

#### Resumen de competición del organizador

En `/orgs/$orgId/competitions/$competitionId`, con `competitions.update`, la portada muestra
estado, nombre, datos de la competición y trofeo. En borrador permite continuar la configuración,
durante las inscripciones lleva a Equipos y con portal disponible ofrece «Ver portal público».

- Debajo de la portada, la franja mantiene «Mostrar en Explorar» a la vista salvo en competiciones
  archivadas. Ocultar la competición conserva el acceso por enlace. «Gestionar» reúne la zona
  horaria y el reglamento. Con `competitions.publish` incluye el estado, su efecto en el cupo
  del plan y las acciones disponibles. Al finalizar, avisar de los cruces sin resultado oficial.
- Cuatro indicadores compactos con `Stat`, `MetricStatValue` y `StatLabel` en dos columnas
  en móvil y cuatro desde `md`. Antes de jugar, mostrar los límites de equipos. Con calendario,
  mostrar cruces oficiales y próximos. La barra mide cupos cubiertos durante inscripciones o
  resultados oficiales sobre los enfrentamientos definidos.
- Distribuir los próximos cruces o los últimos oficiales junto a pendientes y equipos.
  En borrador e inscripciones dar prioridad a los equipos. Apilar las secciones en móvil.
  Las filas de equipo conservan el club EA, el tamaño de la plantilla y el estado de inscripción.
  Usar las iniciales del equipo en el escudo cuando la respuesta carece de imagen.

#### Calendario de competición del organizador

En `/orgs/$orgId/competitions/$competitionId/fixture`, abrir «Jornadas» en la jornada del
próximo cruce programado o en la del último si ya pasaron todos. Conservar las fechas de
una misma jornada bajo una sola portada. El formato suizo mantiene la vista operativa
con descansos, retiradas y cierre de ronda.

- «Agenda» permite recorrer las fechas en orden. «Mes» muestra los cruces del día junto
  al selector mensual en escritorio y debajo en móvil. Conservar la vista, los filtros
  y la selección al volver del detalle. En móvil reunir los filtros en un botón.
- En Agenda y Jornadas, centrar la hora entre ambos escudos en escritorio. En móvil
  y en la lista compacta de Mes, apilar los equipos junto a la hora.
- Cada fila abre el enfrentamiento. Si se permite editar, el botón de tres puntos
  identifica a ambos equipos y ofrece «Ver enfrentamiento» y «Editar enfrentamiento».
  Al cancelar, devolver el foco al botón. Usar las iniciales cuando falte el escudo.
- Al editar, mostrar el cruce sobre el campo. Los nombres permiten elegir equipo solo en
  cruces editables. Separar fecha y hora, conservar la zona de la competición y exigir el
  motivo. «Revisar cambios» compara los valores modificados antes de enviar. «Editar»
  conserva el borrador y «Guardar cambios» confirma el envío.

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
  horizontales desplazables de 44 px. Mantener visible la pestaña activa. Cruzar `md` no remonta el contenido: conserva lo escrito y
  el foco. Elegir una sección mueve el foco a su panel; Escape y cerrar devuelven el foco al
  disparador del menú, aunque se haya movido al cambiar la barra lateral.
- Las secciones de configuración usan `SettingsGroup` y `SettingRow` para agrupar controles.
- **Preferencias** comparte el fondo grafito de Perfil. Barra lateral presenta dos miniaturas
  seleccionables en un `ChoiceGroup` de tarjetas, también en móvil. Marcar la elección con
  borde lima e icono de confirmación. Debajo, mostrar en orden los bloques del diseño elegido.
  Actualizar la vista previa al elegir con clic, toque o teclado y restaurarla si falla el guardado.
  Idioma (`Select`) y avisos informativos por email (`Switch`) usan filas compactas con icono,
  ayuda y control a la derecha. Aclarar que los avisos críticos y las acciones pendientes
  siempre llegan. Los cambios se guardan al elegir. Mostrar «Guardado» solo al terminar
  todas las escrituras sin errores. Idioma y avisos comparten el bloqueo
  `EMAIL_PREFERENCES_WRITE_KEY`. El selector de barra y el interruptor usan `readOnly`
  durante su propio guardado para conservar el foco.
- **Perfil** comparte su contenido entre Cuenta y la página directa. La portada de estadio
  muestra el avatar o las iniciales, el nombre visible y el correo de solo lectura. Si falla
  la foto, conservar el fondo grafito. El lápiz abre la edición del nombre bajo la portada
  y lleva el foco al campo. Actualizar las iniciales al escribir. Mostrar «Guardar» y
  «Cancelar» solo si el nombre cambia tras recortar los espacios. Guardar con Better Auth,
  conservar el borrador si falla y devolver el foco al lápiz al guardar o cancelar.
  Mostrar las cuentas EA en filas con logo, identificador y plataforma. «Gestionar»
  abre Datos de juego. Sin cuentas, ofrecer «Añadir cuenta» en su lugar. Mantener el
  esqueleto, el reintento y el acceso ilustrado a Mis estadísticas. Los accesos tienen
  al menos 44 px de alto y cierran el diálogo y la navegación móvil al seguirlos.
  Si hay cambios sin guardar, pedir confirmación antes de cerrar el diálogo o seguir
  un acceso directo («Seguir editando» / «Descartar cambios»). Al cambiar de página,
  preguntar una sola vez por todos los formularios pendientes, incluidos los de la
  página de debajo. El perfil no permite subir un avatar.
  `/player/profile` sigue siendo la entrada directa con el mismo `ProfileContent` y es el retorno
  de la confirmación de cambio de correo. En esa ruta, ninguna opción del menú lateral
  queda seleccionada. «Inicio» solo se activa en `/player`. Abrir Perfil como diálogo
  conserva la selección de la página de origen.
- **Seguridad** comparte con Preferencias las tarjetas seleccionables sobre grafito.
  «Contraseña» se abre primero. Alternar entre tarjetas o secciones conserva los borradores
  mientras el diálogo sigue abierto y vuelve a ocultar las contraseñas. Cada campo tiene un
  control de visibilidad independiente. Mostrar en vivo la longitud admitida por el SDK y la
  coincidencia de las dos contraseñas nuevas. Habilitar el envío cuando el formulario sea válido.
  Avisar antes de guardar que se cerrarán las demás sesiones. «Correo de acceso» muestra el
  correo actual y permite enviar un enlace al nuevo. El actual sigue vigente hasta confirmar.
  Ambos cambios requieren envío explícito y usan Better Auth. Al completarse, limpiar el
  formulario correspondiente y mostrar una confirmación que se pueda cerrar.
- **Sesiones** usa el fondo grafito y una lista por actividad. Primero aparece «Esta sesión»
  en lima, sin acción de cierre. Las demás se ordenan por última actividad, con la más
  reciente desplegada al entrar. Abrir una fila pliega la anterior y muestra cuándo inició.
  Confirmar el cierre de una sesión dentro de su fila. Ofrecer «Cerrar las demás» con
  confirmación y cantidad solo cuando hay dos o más sesiones adicionales. Al cancelar o
  pulsar Escape en la confirmación, devolver el foco al disparador. Si no se identifica
  la sesión actual, ofrecer reintentar antes de habilitar cierres.
- **Eliminar cuenta** presenta el plazo de 30 días en una cabecera de grafito con una
  ilustración de cancha. Debajo, dos filas explican qué se borra y qué se conserva.
  Si hay requisitos pendientes, un aviso ámbar los enumera en lugar de la cabecera.
  Mostrar «Revisar eliminación» solo si la cuenta está habilitada para solicitarla.
  Abre una confirmación sobre el panel con la fecha prevista, el cierre de todas las
  sesiones y la contraseña actual. Reservar el botón rojo para «Programar eliminación».
  Al cancelar, borrar la contraseña y devolver el foco al disparador. Usar botones de
  36 px en escritorio y de al menos 44 px en pantallas táctiles. Durante el plazo,
  volver a iniciar sesión permite cancelar la eliminación antes de la fecha indicada.
- Contáctanos y Enviar feedback se retiran del menú hasta que exista un canal operativo. Configuración no crea una ruta de página.

La navegación y los diálogos usan destinos tipados. Abrirlos conserva el espacio activo,
la URL y los filtros. Los overlays mantienen el contrato de foco de Base UI.

La navegación General vive en el contenido de la sidebar (diseño Navegación) o en su footer sticky (diseño Con pendientes).

### Administración de Futrob

Las pantallas bajo `/admin` comparten un layout que comprueba si la cuenta es de superusuario
antes de mostrar cualquiera de ellas. Mientras comprueba, el área de contenido muestra
«Comprobando permisos…». Si la comprobación falla, aparecen el título «Administración» y un
`RetryAlert`. Sin permiso, `AccessDeniedState` ofrece «Volver al espacio personal». Las pantallas
no repiten estos estados. Solo muestran el acceso denegado cuando su propia lectura responde 403.

### Salud del proveedor EA

En `/admin/provider-health`, mostrar el estado de EA Clubs y el circuito en un marcador
con la cancha decorativa. La franja de tres `StatValue` compactos resume llamadas, éxito
y latencia media. Acompañar la barra proporcional de resultados con ambos conteos y la
fecha y hora del último éxito y fallo. En móvil, apilar las fechas y conservar el botón
«Actualizar» con icono y nombre accesible.

«Caché» desglosa los aciertos, los datos antiguos servidos y las consultas sin acierto.
Si solo hay caché, omitir la barra y mostrar «Sin datos» para éxito y latencia. En
«Diagnóstico», desplegar el circuito, los últimos resultados y el cálculo de la muestra
sin perder la selección al actualizar. Cerrar con el periodo observado y la hora de lectura.

### Planes y solicitudes de Futrob

El superusuario abre `/admin/billing` desde el menú de cuenta. La cabecera enlaza a
«Disputas y reembolsos». La pestaña «Organizaciones» indica el total de solicitudes
pendientes y permite buscar por nombre o ID, filtrar por plan y asignar por ID.
En escritorio, cada fila muestra organización, plan pedido, fecha y acción. En móvil,
la fecha pasa debajo del nombre. Solo se abre un editor a la vez.

Antes de confirmar, mostrar el destino con su ID, el plan elegido y el motivo. «Editar»
recupera el borrador. Si el plan difiere del solicitado, avisar que la solicitud seguirá
pendiente. La pestaña «Player Plus» permite consultar el acceso personal y revisar la
activación o cancelación antes de confirmarla. La URL conserva la pestaña y los filtros
de organizaciones. El ID de la cuenta personal y el motivo se mantienen fuera de la URL.

#### Disputas y reembolsos

En `/admin/billing/disputes`, presentar una lista compacta con un expediente desplegable
a la vez. Indicar que la búsqueda por ID, recibo o motivo y los filtros de proveedor y
estado se aplican a la página actual. En móvil, el estado y el plazo pasan a una segunda
línea. Mostrar primero las disputas abiertas sin respuesta que vencen en las próximas
72 horas, ordenadas por vencimiento. Separar las vencidas, las que ya tienen pruebas
enviadas y los casos finalizados. Conservar el estado que comunica el proveedor.

«Registrar caso» separa las disputas de las devoluciones que el proveedor ya confirmó.
Aceptar importes con coma o punto decimal y revisar importe, moneda y recibo antes de
guardar. Registrar una devolución no mueve dinero. El expediente permite descargar el
PDF y guardar notas. Si el servidor permite responder a Stripe, mostrar el texto que
se enviará y pedir autorización explícita para ese expediente. Volver a la edición o
cambiar el contenido invalida la autorización.

### Match Center (recurso central)

Ruta conceptual web: `/orgs/:orgId/competitions/:competitionId/encounters/:encounterId`. Mobile conserva los mismos identificadores en una ruta Expo equivalente y en sus deep links; no inventa un recurso `Match` alternativo.

#### Cabecera

- Mostrar ambos equipos sobre la superficie de partido del calendario. Usar el escudo
  del club o las iniciales, el rol local o visitante, la jornada y el estado.
- Centrar la hora de inicio hasta tener un marcador aprobado. Distinguir el global de
  los resultados independientes. Debajo, reunir fecha, zona horaria y formato.
- En la web, para quien solo puede consultar el encuentro y tiene los candidatos EA
  restringidos, abrir con «Estado del partido». Mostrar horario, revisión y resultado
  oficial junto a los detalles desplegables. En móvil, apilarlos. Abrir las solicitudes
  pendientes con el horario vigente y la propuesta diferenciados.
- Mantener las pestañas de trabajo para los equipos y la organización.
- Acciones según permiso: reprogramar, proponer selección, confirmar, escalar, anular.

#### Sincronización con EA

En «Partidos EA candidatos», mostrar el recuento y «Actualizar candidatos» junto al
título. Esta acción consulta la lista guardada en Futrob sin consumir cupo. Conservar
el nombre accesible cuando solo quepa el icono. Si el usuario puede sincronizar y el
cruce sigue abierto, reunir el logotipo de EA, el estado y la acción en una franja
compacta. En contenedores de hasta 28 rem, colocar la acción debajo del estado.

- Usar azul y progreso indeterminado durante la consulta, verde al completarse y ámbar
  para la espera, el fallo o el límite del plan. Indicar cada estado con texto e icono.
- Durante la espera, mostrar la hora de reintento automático o la próxima hora de uso
  manual según corresponda. El proveedor determina cuándo se habilita la acción.
- Mantener visibles los candidatos guardados. Si se agota el cupo cuando ya hay
  trabajos en curso, conservar el progreso junto al enlace a «Plan y uso».
- Debajo, distinguir la hora de lectura de la lista de la última sincronización con EA.
  «¿Qué actualiza cada acción?» explica el consumo de cupo y la aprobación de resultados.
  Actualizar el estado sin mover el foco ni cerrar la explicación.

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
los enlaces con teclado, revelar el enlace enfocado. Cuando no caben todas las pestañas,
«Más» (nombre accesible «Más secciones») abre una `Sheet` con los mismos destinos públicos y el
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

### Documentos legales

- Términos, Privacidad y Reembolsos conservan la cabecera y el pie de la landing. El
  selector de documento usa enlaces a las tres rutas públicas. Identificar el actual con
  subrayado, color y `aria-current`.
- Mostrar ilustración, título, descripción y fecha de la versión aceptada en el checkout.
  Mantener el aviso de borrador mientras los documentos sigan en revisión.
- Los accesos rápidos a eliminación de cuenta, datos de EA y cancelaciones abren el apartado
  y llevan el foco a su título. Son enlaces informativos y no ejecutan operaciones.
- Usar apartados numerados con despliegue nativo, el primero abierto y una acción para
  expandirlos o contraerlos todos. Incluir el contenido completo en el HTML del servidor.

### Baja de avisos por correo

- En `/email/unsubscribe`, usar `StadiumPage` con la marca en la esquina superior y el
  sobre en el centro del campo. El título explica el estado sin depender de la ilustración.
- «¿Qué correos incluye?» distingue los avisos informativos de los que seguirán llegando.
  Abrir la página o el detalle deja las preferencias intactas. «Desactivar avisos» pide
  la baja y «Salir sin cambios» vuelve al inicio.
- Durante el guardado, bloquear ambas acciones. Tras la baja, indicar cómo reactivar
  los avisos desde Cuenta → Preferencias. Si el enlace falta o es inválido, orientar al
  usuario hacia un correo reciente o sus preferencias. Reservar «Reintentar» para fallos
  temporales.

### Estados vacíos y permisos

- En la 404 global y el error inesperado, usar `RouteScoreboard` con el estadio de
  «Saque inicial», la marca en la esquina superior y un mensaje legible sin el gráfico.
  El marcador indica 404 o pausa, respectivamente. Ofrecer «Volver al inicio» al visitante,
  «Ir a tu espacio» al jugador y «Reintentar» cuando falla la carga. Conservar los estados
  específicos de sesión, onboarding y recursos del portal.
- Dentro del panel, «Acceso restringido» muestra un candado, el título y la explicación
  de la sección junto a la ilustración de permisos. Por debajo de 35 rem de contenedor,
  centrar el texto y poner la ilustración encima. Usar un botón primario compacto para
  volver y un secundario si hay otra salida. Si falta la competición en Sanciones,
  mostrar la ilustración del estadio y omitir la etiqueta de permisos.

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
  `Alert variant="destructive"` + botón a mano. Las páginas con `InlineConnection` pueden entregar
  el fallo y el reintento de la lectura principal en `connectionRead` para usar el mismo espacio.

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
  ítem es la página actual (`aria-current="page"`). `PageTrail` muestra los ancestros a 12 px y
  evita repetir el título visible. En detalles sin título visible, usar `showCurrent`. En móvil,
  la flecha vuelve al nivel anterior y el botón «Ir a…» muestra la ruta completa con la página actual.
- `PageHeading` reúne la ruta, el título de 24 px, el estado y las acciones. Usar una identidad
  de 40 px cuando añada contexto y evitar repetir el escudo del espacio activo. Las acciones
  principales usan `dense` (36 px en escritorio y 44 px en pantallas pequeñas o táctiles).
  Pasar las adicionales ya autorizadas a `moreActions` como `DropdownMenuItem`. Omitir el menú
  cuando no haya más acciones.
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

Antes del asistente, «Crear competición» reúne los datos iniciales y una vista previa de la portada que se actualiza al editar. En escritorio van en dos columnas. En móvil, la vista previa compacta aparece antes de los campos y el selector de portada queda al final. «Formato inicial» y «Comparar formatos» comparten la selección. El comparador muestra los cinco formatos con un diagrama y una descripción por opción. Las fechas opcionales se despliegan al editarlas o si hay un error. «Crear borrador» abre el primer paso sin publicar la competición.

Desde el selector de espacios o el buscador, «Crear competición» permite crear una organización si no hay ninguna disponible, entra directamente si hay una y pide elegir si hay varias.

- **UX-WIZ-001** Configuración reanudable en cinco pasos: información (identidad/plataforma/modalidad), formato, reglas (1–2 partidos, independiente/agregado), participantes y revisión; publicación valida participantes y estructura.
- **UX-WIZ-002** Borrador guardable/reanudable.
- **UX-WIZ-003** Cambiar formato o partidos-por-enfrentamiento pide confirmación antes de borrar datos incompatibles.
- **UX-WIZ-004** Errores junto al campo + resumen enlazable.
- **UX-WIZ-005** La revisión muestra el resumen guardado (información, formato, reglas y participantes, cada bloque con Editar) junto a la vista previa y la lista para publicar. Las fechas son opcionales. Publicar exige reglas válidas y al menos `teams.min` equipos aprobados.
- **UX-WIZ-006** El onboarding del organizador crea solo la organización (zona horaria detectada del dispositivo, respaldo `UTC`) y asegura el perfil personal. El camino principal es intención → organización → confirmación. La cuenta de juego es un desvío opcional desde «Añadir cuenta de juego»; el stepper incorpora Cuenta solo si se elige. La primera competición se crea después desde el inicio de organización.
- **UX-WIZ-007** La navegación de los cinco pasos es horizontal y compacta en todas las anchuras. En móvil muestra el nombre del paso activo y los indicadores de los demás sin desplazamiento horizontal. Cada botón anuncia el nombre y la posición del paso. Se puede ir directamente a una sección sin perder los cambios locales.
- En Participantes y Revisión, por debajo de 48 rem, agrupar «Guardar borrador» y la acción de inscripciones en «Más acciones» cuando ambas estén disponibles. Mantener «Continuar» o «Publicar» fuera del menú.
- **UX-WIZ-008** Continuar no aparece en revisión. Abrir o cerrar inscripciones está en participantes y en revisión; publicar solo en revisión.

En «Configurar competición» se conserva la cabecera de competición y el estado. La pizarra de Formato usa los cinco diagramas de creación y separa cruces y partidos. La estimación aplica la cantidad de partidos por cruce de cada fase. Los equipos previstos y las vueltas se mantienen al navegar durante la edición y solo se usan para estimar. El cuadro de eliminación muestra la estructura de 2, 4, 8 o 16 equipos. Para otros tamaños se usa el símbolo del formato.

En Reglas, los ajustes de reprogramación se despliegan al solicitarlos o si hay un error de plazo. Participantes muestra el avance hasta el mínimo de equipos aprobados. Revisión utiliza los datos guardados. Si hay cambios pendientes, se deben guardar antes de abrir inscripciones o publicar.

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
- **UX-RNK-001** Rankings muestran criterio y elegibilidad. Las pestañas mantienen un área
  interactiva de 44 px de alto cuando el panel mide 38 rem o menos. Al cargar plantillas,
  cada equipo conserva sus nombres resueltos. La tabla, la comparación y el detalle distinguen
  un nombre pendiente de uno que no está disponible.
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

### Mi tarjeta

Bajo la vista previa, un botón `ghost` alterna el gráfico en un toque. Su texto indica la acción
disponible («Ver barras» o «Ver radar»). A su derecha, un grupo de muestras circulares permite
elegir el fondo. Cada muestra incluye su nombre visible debajo del círculo y el mismo nombre
accesible. Ambos comparten un área táctil de al menos 44 dp. La opción elegida lleva un aro
y una marca de verificación.
Si falta espacio, el grupo pasa completo a la fila siguiente. Si faltan atributos para el radar,
se muestran las barras y se conserva el selector de color. Compartir es la acción primaria.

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
  aria-label="Buscar equipo, jornada o rival"
  placeholder="Equipo, jornada o rival"
/>
<Button>Continuar</Button>
```

Dentro de `Field`, deja que Base UI asocie `FieldLabel` con `Input`, `InputWithIcon`,
`Textarea` y `Checkbox`. Omite `htmlFor` aunque el control tenga un `id` propio, ya que
el HTML inicial usa el identificador de `Field`. Los selectores con un `id` explícito en
el disparador sí necesitan el mismo `htmlFor` en `FieldLabel` antes de la hidratación.
Si la validación es personalizada, indica los campos obligatorios con `aria-required` cuando
añadir `required` alteraría el envío del formulario.
Usa `FieldDescription` para la ayuda y `FieldError` para los errores. Para controles nativos
fuera de `Field`, vincula `Label` al `id` del control mediante `htmlFor`.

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

Queda pendiente diseñar un tema claro. Las capturas del MVP anterior están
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
