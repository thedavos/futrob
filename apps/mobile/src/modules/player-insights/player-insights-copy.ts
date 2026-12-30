import type {
  GetMyPlayerInsightsResponse,
  PlayerFindingDto,
  PlayerInsightsScopeDto,
  PlayerRecommendationDto,
} from "@futrob/api-contracts";
import type { MobileLanguage } from "@/modules/identity/mobile-copy";
import type { InsightsPeriodId } from "./insights-period";
import type { PlayerCardThemeId } from "./player-card-themes";
import { playerInsightsCopyEn } from "./player-insights-copy-en";

export type InsightsTab = "form" | "report" | "teammates" | "streaks" | "card";
type ReadyInsights = Extract<GetMyPlayerInsightsResponse, { status: "ready" }>;
type Role = PlayerRecommendationDto["role"];
type Attribute = PlayerFindingDto["attribute"];
type Withheld = ReadyInsights["findings"]["withheld"][number];

/** `target` arrives formatted with its unit. `any` covers the roles without their own advice. */
type Advice = { any: (target: string) => string } & Partial<
  Record<Role, (target: string) => string>
>;

const matches = (count: number) => (count === 1 ? "1 partido" : `${count} partidos`);

type AdviceByCode = { readonly [Code in PlayerRecommendationDto["code"]]: Advice };

const advice: AdviceByCode = {
  raise_average_rating: {
    any: (target) => `Busca acciones sencillas y constantes para pasar de ${target}.`,
    attack: (target) => `Participa más en cada ataque para pasar de ${target}.`,
    midfield: (target) => `Ofrécete en cada salida y asegura el pase para pasar de ${target}.`,
    defense: (target) => `Prioriza la posición y evita pérdidas atrás para pasar de ${target}.`,
    goalkeeper: (target) => `Asegura la colocación antes de salir para pasar de ${target}.`,
  },
  improve_pass_accuracy: {
    any: (target) => `Elige el pase seguro bajo presión hasta llegar al ${target}.`,
    attack: (target) => `Descarga de cara antes de girarte hasta llegar al ${target} de acierto.`,
    midfield: (target) => `Busca apoyos cortos antes del pase largo hasta llegar al ${target}.`,
    defense: (target) => `Sal con pases cortos por banda hasta llegar al ${target}.`,
    goalkeeper: (target) => `Saca en corto cuando haya un central libre hasta llegar al ${target}.`,
  },
  improve_shot_conversion: {
    any: (target) => `Tira desde posiciones más claras hasta convertir el ${target}.`,
    attack: (target) => `Entra más al área antes de tirar hasta convertir el ${target}.`,
    midfield: (target) => `Cambia tiros lejanos por un pase más hasta convertir el ${target}.`,
  },
  increase_goal_involvement: {
    any: (target) => `Acompaña más ataques hasta sumar ${target} entre goles y asistencias.`,
    attack: (target) =>
      `Ataca el área en cada centro hasta sumar ${target} entre goles y asistencias.`,
    midfield: (target) =>
      `Llega desde segunda línea hasta sumar ${target} entre goles y asistencias.`,
  },
  improve_tackle_success: {
    any: (target) => `Entra solo cuando el balón esté separado hasta ganar el ${target}.`,
    midfield: (target) => `Cierra la línea de pase antes de entrar hasta ganar el ${target}.`,
    defense: (target) => `Aguanta la posición y entra al control largo hasta ganar el ${target}.`,
  },
  avoid_red_cards: {
    any: (target) => `Evita entradas por detrás para bajar de ${target}.`,
    defense: (target) => `Temporiza cuando seas el último defensor para bajar de ${target}.`,
    goalkeeper: (target) => `Mide las salidas fuera del área para bajar de ${target}.`,
  },
  maintain_strength: {
    any: (target) => `Es una fortaleza. Referencia para mantenerla: ${target}.`,
    attack: (target) => `Es una fortaleza en ataque. Referencia para mantenerla: ${target}.`,
    midfield: (target) => `Es una fortaleza en el medio. Referencia para mantenerla: ${target}.`,
    defense: (target) => `Es una fortaleza en defensa. Referencia para mantenerla: ${target}.`,
    goalkeeper: (target) => `Es una fortaleza en portería. Referencia para mantenerla: ${target}.`,
  },
};

const es = {
  locale: "es-ES",
  percent: (value: string) => `${value}\u00a0%`,
  title: "Player Plus",
  tabsLabel: "Análisis de Player Plus",
  tabs: {
    form: "Forma",
    report: "Informe",
    teammates: "Compañeros",
    streaks: "Rachas",
    card: "Tarjeta",
  } satisfies Record<InsightsTab, string>,
  period: {
    label: "Periodo",
    ids: {
      recent: "Reciente",
      week: "7 días",
      month: "30 días",
      quarter: "90 días",
    } satisfies Record<InsightsPeriodId, string>,
    showAll: "Ver todos los recientes",
    emptyTitle: "No jugaste en este periodo",
    uncoveredTitle: "No encontramos apariciones en los datos de EA para este periodo",
    emptyDescription: "Prueba con un periodo más amplio. EA solo conserva los últimos partidos.",
  },
  loading: "Cargando tu análisis…",
  error: "No pudimos cargar este análisis",
  errorDescription: "Tus estadísticas siguen disponibles. Inténtalo de nuevo.",
  forbidden: "Este club ya no está asociado a tu perfil",
  noData: "sin dato",
  matches,
  sample: (count: number, total: number) => `${count} de ${matches(total)}`,
  attributes: {
    attack: "Ataque",
    pass: "Pase",
    defense: "Defensa",
    impact: "Impacto",
    discipline: "Disciplina",
  } satisfies Record<Attribute, string>,
  roles: {
    attack: "Ataque",
    midfield: "Medio",
    defense: "Defensa",
    goalkeeper: "Portería",
    unknown: "Sin posición",
  } satisfies Record<Role, string>,
  coverage: {
    title: "Datos incompletos",
    gaps: {
      provider_error: "EA no devolvió algún tipo de partido.",
      missing_lineups: "Faltan alineaciones de algún partido.",
      starts_after_period: "EA ya no conserva el inicio de este periodo.",
    } satisfies Record<PlayerInsightsScopeDto["coverage"]["gaps"][number], string>,
    missingLineups: (count: number) =>
      count === 1
        ? "Falta la alineación de 1 partido."
        : `Faltan alineaciones de ${count} partidos.`,
    since: (date: string) => `Hay partidos desde el ${date}.`,
  },
  form: {
    title: "Player Plus · Últimos 10 partidos",
    previous: "Goles y asistencias totales en cada bloque de 5 partidos.",
    error: "No pudimos cargar la comparativa de Player Plus.",
    rating: "Rating promedio",
    goals: "Goles",
    assists: "Asistencias",
    accuracy: "Precisión de pase",
    points: (value: string) => `${value} p. p.`,
    row: (label: string, previous: string, current: string, change: string | null) =>
      `${label}: antes ${previous}, ahora ${current}${change ? `, cambio ${change}` : ""}`,
    byRole: "Rating por posición",
    partial: "EA devolvió datos incompletos.",
    partialReasons: {
      provider_error: "Falta algún tipo de partido y no podemos comparar sin él.",
      missing_lineup: "A algún partido le falta la alineación y no sabemos si jugaste.",
    },
    few: (required: number) => `Necesitas al menos ${required} partidos jugados.`,
    progress: (count: number, required: number, missing: number) =>
      `Tienes ${count} de ${required}. ${missing === 1 ? "Falta 1" : `Faltan ${missing}`}.`,
    notCovered: "EA no conserva el inicio del periodo: puede que jugaras más partidos.",
  },
  report: {
    title: "Resumen del periodo",
    matches: "Partidos",
    record: "V–E–D",
    unknown: (count: number) => `${count} sin marcador`,
    winRate: "Victorias",
    rating: "Rating promedio",
    goals: "Goles",
    assists: "Asistencias",
    mvps: "MVP",
    perMatch: (value: string) => `${value} por partido`,
    bestMatch: "Mejor actuación",
    versus: (opponent: string) => `vs ${opponent}`,
    noScore: "Sin marcador de EA",
    ratingValue: (value: string) => `Rating ${value}`,
    openMatch: "Abre el detalle del partido",
    recommendation: "Qué trabajar",
    emptyTitle: "Aún no hay partidos que analizar",
    emptyDescription: "El informe aparece cuando EA registre una aparición tuya.",
  },
  findings: {
    strengths: "Fortalezas",
    opportunities: "Oportunidades de mejora",
    none: "Ninguna métrica destaca todavía en este periodo.",
    withheld: "Sin conclusión todavía",
    ratingTarget: (value: string) => `${value} de rating`,
    attempts: (count: string) => `${count} intentos`,
    metrics: {
      averageRating: "Rating promedio",
      passAccuracy: "Precisión de pase",
      shotConversion: "Conversión de tiros",
      goalInvolvementsPerMatch: "Goles y asistencias",
      tackleSuccess: "Entradas ganadas",
      redCardsPerMatch: "Tarjetas rojas",
    } satisfies Record<PlayerFindingDto["metric"], string>,
    units: {
      ratings: (count: number) => `${count} ratings`,
      attempts: (count: number) => `${count} intentos`,
      matches: (count: number) => `${count} partidos`,
    } satisfies Record<Withheld["requiredUnit"], (count: number) => string>,
    insufficient: (observed: number, required: string) =>
      `Muestra corta: ${observed} de ${required}`,
    reasons: {
      missing_data: "EA no envió este dato",
      zero_denominator: "Sin intentos registrados",
    } satisfies Record<Exclude<Withheld["reason"], "insufficient_sample">, string>,
    advice,
  },
  teammates: {
    chemistry: "Química",
    chemistryDescription:
      "Tus resultados cuando juegas con cada compañero. Es una asociación, no una causa.",
    baseline: "Tu referencia del periodo",
    baselineNote: "Incluye los partidos con compañeros.",
    record: (wins: number, draws: number, losses: number) => `${wins}V–${draws}E–${losses}D`,
    winRate: (value: string) => `${value} de victorias`,
    ownRating: (value: string) => `tu rating ${value}`,
    together: (count: number) => (count === 1 ? "1 partido juntos" : `${count} partidos juntos`),
    bestPair: "Tu mejor pareja",
    noBestPair: (required: number, most: number) =>
      `Hacen falta ${required} partidos juntos para destacar una pareja. El máximo es ${most}.`,
    pick: "Elige un compañero para compararte",
    pickHint: "Compara vuestros partidos juntos",
    emptyTitle: "Sin compañeros en este periodo",
    emptyDescription: "Aparecen cuando compartes un partido de tu club con ellos.",
    change: "Cambiar compañero",
    clear: "Quitar comparación",
    close: "Cerrar",
    loading: "Cargando la comparación…",
    comparison: (name: string) => `Tú y ${name}`,
    notFoundTitle: "No hay partidos juntos en este periodo",
    notFoundDescription: "Cambia el periodo o elige a otro compañero.",
    notFoundPartialTitle: "No encontramos partidos juntos",
    notFoundPartialDescription: "Faltan datos de EA, así que puede que sí jugarais juntos.",
    you: "Tú",
    attributes: "Atributos",
    metrics: "Partidos compartidos",
    metric: "Métrica",
    stats: {
      rating: "Rating",
      goals: "Goles por partido",
      assists: "Asistencias por partido",
      mvps: "MVP",
      shots: "Tiros por partido",
      passesMade: "Pases por partido",
      tacklesMade: "Entradas por partido",
      saves: "Paradas por partido",
      passAccuracy: "Precisión de pase",
      shotConversion: "Conversión de tiros",
      tackleSuccess: "Entradas ganadas",
    },
    noAttempts: "0 intentos",
    row: (label: string, own: string, name: string, theirs: string, sample: string | null) =>
      `${label}: tú ${own}, ${name} ${theirs}${sample ? `. Muestra: ${sample}` : ""}`,
  },
  streaks: {
    title: "Rachas",
    recent: "Récords de los partidos recientes de EA, no de toda tu carrera.",
    kinds: {
      wins: "Victorias seguidas",
      scoring: "Partidos marcando",
      assisting: "Partidos asistiendo",
    },
    current: "Racha actual",
    longest: "Mejor",
    atLeast: (value: string) => `Al menos ${value}`,
    unknown: "No se puede confirmar",
    none: "Sin racha",
    unavailable: {
      no_appearances: "Aún no hay partidos tuyos en este periodo.",
      incomplete_window: "Falta algún tipo de partido de EA y no podemos confirmar rachas.",
    },
    consistency: "Consistencia",
    deviation: (value: string) => `±${value} puntos de rating`,
    mean: "Media",
    range: "Mínimo y máximo",
    sampleLabel: "Muestra",
    ratings: (count: number) => (count === 1 ? "1 rating" : `${count} ratings`),
    formula: "Cuanto menor sea el valor, más regular es tu rating.",
    insufficient: (count: number, required: number) =>
      `Necesitas ${required} partidos con rating. Tienes ${count}.`,
    missing: "EA no envió ratings en este periodo.",
  },
  card: {
    title: "Tarjeta de jugador",
    description: "Nada se publica hasta que la compartas.",
    showRadar: "Ver radar",
    showBars: "Ver barras",
    themeLabel: "Diseño de la tarjeta",
    themes: { graphite: "Grafito", lime: "Lima", olive: "Oliva" } satisfies Record<
      PlayerCardThemeId,
      string
    >,
    rating: "Valoración Futrob",
    ratingUnavailable: "Sin valoración: falta algún atributo.",
    formula: (weights: string) =>
      `Valoración Futrob de 0 a 99, calculada con tus atributos: ${weights}. No es una valoración de EA.`,
    matches: "Partidos",
    goals: "Goles",
    assists: "Asistencias",
    footer: (sample: string, period: string | null) =>
      [sample, period, "Datos de EA"].filter(Boolean).join(" · "),
    partialCount: (label: string, sample: string) => `${label}: dato disponible en ${sample}.`,
    share: "Compartir tarjeta",
    shareFailed: "No se pudo compartir la tarjeta. Inténtalo de nuevo.",
    shareUnavailable: "Este dispositivo no permite compartir archivos. Guarda la tarjeta como PNG.",
    save: "Guardar PNG",
    saved: "Tarjeta guardada en la carpeta elegida.",
    saveFailed: "No se pudo guardar la tarjeta. Inténtalo de nuevo.",
    emptyTitle: "Tu tarjeta necesita al menos un partido",
    emptyDescription: "Prueba con un periodo más amplio.",
  },
};

export type PlayerInsightsCopy = typeof es;

export function playerInsightsCopy(language: MobileLanguage): PlayerInsightsCopy {
  return language === "es" ? es : playerInsightsCopyEn;
}
