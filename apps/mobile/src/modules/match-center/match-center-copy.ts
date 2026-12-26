import type { OfficialSelectionActionDto, OfficialSelectionViewDto } from "@futrob/api-contracts";
import type { OperatorCommand, TeamCommand } from "@futrob/sdk";
import type { MobileLanguage } from "@/modules/identity/mobile-copy";
import { en } from "./match-center-copy-en";
import { withManualWording } from "./manual-copy";
import { listOf, type SearchedRange } from "./searched-ranges";

type SelectionStatus = NonNullable<OfficialSelectionViewDto["selection"]>["status"];
type DisputeStatus = OfficialSelectionViewDto["disputes"][number]["status"];
type FlagCode = OfficialSelectionViewDto["integrityFlags"][number]["code"];
type ActionType = OfficialSelectionActionDto["type"];

interface CommandCopy {
  readonly trigger: string;
  readonly title: string;
  readonly description: string;
  readonly submit: string;
  readonly success: string;
}

/** Same wording as web's `encounter.*` catalog, so both clients name things alike. */
export const es = {
  back: "Volver",
  nextPick: (slot: number, team: string) => `Elige el partido ${slot} para ${team}.`,
  nextReview: "Revisa los partidos antes de enviar la propuesta.",
  nextWait: (team: string) => `Le toca responder a ${team}.`,
  nextRespond: (team: string) => `Revisa la propuesta de ${team}.`,
  nextOrganization: "La organización debe revisar el caso.",
  nextTake: "Toma el caso para revisar las propuestas.",
  nextResolve: "Revisa las pruebas y resuelve la disputa.",
  nextVoid: "Resultado anulado. Ya no cuenta en la tabla ni en las estadísticas.",
  nextApproved: "El resultado aprobado cuenta en la tabla y en las estadísticas.",
  nextPending: "Solo los resultados aprobados cuentan en la tabla y en las estadísticas.",
  existingDispute: "La disputa ya estaba abierta. No se añadió tu motivo.",
  nextCorrection: "Si elegiste mal, abre una disputa y explica qué partido debe cambiar.",
  nextAlternative: "Elige todos los partidos de tu alternativa.",
  sameAlternative:
    "Son los mismos partidos. Enviar esta selección confirma la propuesta del rival.",
  differentAlternative: "La selección cambia. La organización resolverá la disputa.",
  missingEvidence:
    "Faltan partidos EA para comprobar la propuesta. Actualiza los candidatos antes de confirmar.",
  resolveDenied: "No tienes permiso para responder por este equipo.",
  resolveFailed: "No pudimos comprobar tu permiso. Actualiza la selección para reintentar.",
  reversed: "Localía invertida",
  candidateOfficial: (slot: number) => `Oficial · Partido ${slot}`,
  candidateProposed: (slot: number) => `Propuesto · Partido ${slot}`,
  sync: {
    idle: "Sin sincronización de EA",
    syncing: "Sincronizando con EA",
    failed: "Falló la sincronización con EA. Conservamos los candidatos guardados.",
    succeeded: "Sincronización de EA completada",
  },
  syncAction: "Sincronizar con EA",
  syncCost:
    "Sincronizar usa cupo de la organización. Actualizar candidatos solo consulta partidos guardados.",
  syncProgress: "Los candidatos se actualizarán al terminar.",
  syncCooldown: (time: string) => `Podrás volver a sincronizar el ${time}.`,
  syncUnavailable:
    "No pudimos iniciar la sincronización con EA. Inténtalo de nuevo en unos minutos.",
  syncUnknown:
    "No pudimos comprobar el estado de EA. Actualiza los candidatos antes de volver a sincronizar.",
  syncQuota: "La organización agotó su cupo de sincronizaciones con EA.",
  syncPartial: "Solo se inició parte de la sincronización. Se agotó el cupo de la organización.",
  syncPlan: "Ver plan y uso",
  syncPlanError: "No pudimos abrir el plan. Consúltalo en la web de Futrob.",
  retryAt: (time: string) => `Próximo intento a partir de ${time}`,
  administrative: {
    manual_result: "Resultado administrativo",
    walkover: "Victoria por incomparecencia",
    administrative_defeat: "Derrota administrativa",
  },
  vs: "VS",
  round: (number: number, total: number | null) =>
    total ? `Jornada ${number} de ${total}` : `Jornada ${number}`,
  timeZone: (zone: string) => `Horarios en ${zone}`,
  loading: "Cargando enfrentamiento",
  error: "No pudimos cargar el enfrentamiento.",
  notFoundTitle: "Enfrentamiento no disponible",
  notFoundDescription: "No existe en esta competición o tu cuenta no tiene acceso a él.",
  retry: "Reintentar",
  slotsTitle: "Partidos oficiales",
  slotsDescription:
    "Asigna un partido EA a cada partido oficial para ver el resultado antes de proponerlo.",
  slot: (slot: number) => `Partido ${slot}`,
  slotUnassigned: "Sin partido EA asignado",
  slotUnmatched: "Los clubes de este partido EA no son los de ambos equipos.",
  slotClear: (slot: number) => `Quitar partido EA del partido ${slot}`,
  previewNote: "Borrador local. Puedes cambiar o quitar partidos antes de enviarlo.",
  previewIncomplete: "Asigna un partido EA a cada partido oficial para ver la serie.",
  previewAggregate: "Global",
  previewResult: "Resultado",
  previewIndependent: "Cada partido cuenta por separado; esta competición no usa marcador global.",
  previewModeUnknown:
    "La competición todavía no define cómo se resuelve la serie; revisa cada marcador.",
  win: (team: string) => `Gana ${team}`,
  draw: "Empate",
  candidatesTitle: "Partidos EA candidatos",
  candidatesDescription:
    "Partidos EA entre los clubes de ambos equipos cerca del horario de cada partido. Elegir uno no envía nada.",
  candidatesWindow: (ranges: readonly SearchedRange[]) =>
    `Buscados ${listOf(
      ranges.map(({ from, to }) => `entre ${from} y ${to}`),
      "y",
    )}`,
  candidatesUpdated: (time: string) => `Candidatos consultados a las ${time}`,
  candidatesRefresh: "Actualizar candidatos",
  candidatesRefreshFailed: "No pudimos actualizar. Ves los últimos candidatos cargados.",
  candidatesEmptyTitle: "Sin partidos EA todavía",
  candidatesEmptyDescription:
    "No hay partidos EA entre ambos clubes cerca del horario. Actualiza después de jugar.",
  notConnectedTitle: "Falta conectar un club EA",
  notConnectedSide: (team: string) => `${team} no tiene un club EA conectado.`,
  notConnectedDescription: "Los candidatos aparecen cuando ambos equipos conectan su club EA.",
  providerMismatchTitle: "Clubes de proveedores distintos",
  providerMismatchDescription:
    "Los clubes de ambos equipos usan proveedores de datos distintos, así que sus partidos no se pueden comparar.",
  candidatesForbiddenTitle: "Candidatos restringidos",
  candidatesForbiddenDescription:
    "Solo los equipos del enfrentamiento y la organización ven los partidos EA candidatos.",
  candidatesError: "No pudimos cargar los partidos EA candidatos.",
  candidateLabel: (home: string, away: string, time: string) => `${home} contra ${away}, ${time}`,
  candidateDuration: (minutes: number) => `${minutes} min`,
  candidateDurationUnknown: "Duración desconocida",
  candidateDisconnected: "Hubo desconexión",
  candidateForfeit: "Victoria por abandono",
  candidatePartial: "Datos parciales",
  candidateUnverified: "Datos sin verificar",
  candidatePlayers: (count: number) =>
    count === 1 ? "1 jugador registrado" : `${count} jugadores registrados`,
  candidateUseIn: (slot: number) => `Usar en partido ${slot}`,
  candidateUsedIn: (slot: number) => `En partido ${slot}`,
  candidateUnused: "Sin usar",
  selectionTitle: "Selección oficial",
  selectionDescription: "Comprueba la hora, el marcador y la referencia EA de cada partido.",
  actingAs: "Actúas por",
  selectionLoading: "Cargando la selección oficial",
  selectionError: "No pudimos cargar la selección oficial.",
  selectionForbidden: "No puedes ver ni operar la selección oficial de este enfrentamiento.",
  selectionRefresh: "Actualizar selección",
  selectionRefreshFailed:
    "No pudimos actualizar la selección. Los datos mostrados pueden haber cambiado.",
  selectionEmptyTitle: "Aún no hay propuesta",
  selectionEmptyDescription:
    "Asigna un partido EA a cada partido oficial y propón la selección al rival.",
  status: {
    none: "Sin propuesta",
    awaiting_provider_data: "Esperando datos del proveedor",
    candidates_available: "Candidatos disponibles",
    selection_in_progress: "Selección en curso",
    awaiting_opponent_confirmation: "Esperando confirmación del rival",
    confirmed: "Confirmada",
    disputed: "En disputa",
    organizer_review: "En revisión de la organización",
    approved: "Aprobada",
    voided: "Anulada",
  } satisfies Record<SelectionStatus | "none", string>,
  version: (version: number) => `Versión ${version}`,
  deadline: (date: string) => `Plazo para responder hasta ${date}`,
  approved: "Resultado oficial aprobado",
  notOfficial: "Todavía no es un resultado oficial y no genera estadísticas.",
  noCommands: "No hay acciones disponibles para tu equipo en este estado.",
  disputeTitle: "Disputa",
  disputeStatus: {
    open: "Abierta",
    under_review: "En revisión",
    resolved: "Resuelta",
  } satisfies Record<DisputeStatus, string>,
  disputeOpenedBy: (team: string) => `Abierta por ${team}`,
  flagsTitle: "Avisos de integridad",
  flag: {
    provider_data_incomplete: (match: string) =>
      `Datos incompletos del proveedor en el partido EA ${match}`,
    provider_match_disconnected: (match: string) => `Hubo desconexión en el partido EA ${match}`,
  } satisfies Record<FlagCode, (match: string) => string>,
  proposalsTitle: "Propuestas",
  proposalLabel: (sequence: number, round: number) => `Propuesta ${sequence} · ronda ${round}`,
  proposalCurrent: "Vigente",
  proposalBy: (team: string) => `De ${team}`,
  slotScore: (slot: number, home: string, homeGoals: number, awayGoals: number, away: string) =>
    `Partido ${slot}: ${home} ${homeGoals}–${awayGoals} ${away}`,
  slotUnmatchedScore: (slot: number) => `Partido ${slot}: jugado por otros clubes`,
  slotMissing: (slot: number) => `Partido ${slot}: ya no figura entre los candidatos`,
  slotMatch: (match: string) => `Partido EA ${match}`,
  slotPlayed: (match: string, time: string) => `Partido EA ${match} · jugado ${time}`,
  historyTitle: "Historial de la selección",
  historyHide: "Ocultar historial",
  historyByOperator: "Organización",
  historyBySystem: "Sistema",
  history: {
    proposed: "Propuesta enviada",
    confirmed: "Propuesta confirmada",
    approved: "Resultado aprobado",
    integrity_review_required: "Revisión de integridad requerida",
    rejected: "Propuesta rechazada",
    alternative_proposed: "Alternativa propuesta",
    dispute_opened: "Disputa abierta",
    review_started: "Revisión iniciada",
    dispute_resolved_approved: "Disputa resuelta con aprobación",
    returned_to_selection: "Devuelta a selección",
    voided: "Resultado anulado",
    reference_reuse_rejected: "Partido EA ya usado en otro enfrentamiento",
    legacy_review_required: "Revisión requerida por datos anteriores",
    confirmation_expired: "Plazo de confirmación vencido",
    administrative_result_approved: "Resultado administrativo aprobado",
  } satisfies Record<ActionType, string>,
  teamUnknown: "Equipo sin identificar",
  command: {
    propose: {
      trigger: "Proponer selección",
      title: "Proponer la selección al rival",
      description:
        "El rival recibirá estos partidos EA para confirmarlos, rechazarlos o proponer otros.",
      submit: "Enviar propuesta",
      success: "Propuesta enviada al rival.",
    },
    confirm: {
      trigger: "Confirmar propuesta",
      title: "Confirmar la propuesta del rival",
      description:
        "Si no hay avisos de integridad, la selección queda aprobada como resultado oficial.",
      submit: "Confirmar",
      success: "Propuesta confirmada.",
    },
    reject: {
      trigger: "Rechazar",
      title: "Rechazar la propuesta",
      description: "La selección pasa a disputa y la organización decide. Nada se vuelve oficial.",
      submit: "Rechazar propuesta",
      success: "Propuesta rechazada. La selección queda en disputa.",
    },
    propose_alternative: {
      trigger: "Proponer alternativa",
      title: "Proponer otros partidos EA",
      description:
        "Si eliges los mismos partidos de la propuesta vigente, cuenta como confirmación. Si eliges otros, la selección pasa a disputa y la organización decide cuáles cuentan.",
      submit: "Enviar alternativa",
      success:
        "Alternativa enviada. Si coincide con la propuesta vigente, cuenta como confirmación; si no, la organización resolverá la disputa.",
    },
    open_dispute: {
      trigger: "Abrir disputa",
      title: "Abrir una disputa",
      description: "La organización revisará el caso. Mientras tanto, nada se vuelve oficial.",
      submit: "Abrir disputa",
      success: "Disputa abierta.",
    },
  } satisfies Record<TeamCommand, CommandCopy>,
  cancel: "Cancelar",
  close: "Cerrar",
  dialogSlots: "Partidos que envías",
  dialogSlotsIncomplete: "Asigna un partido EA a cada partido oficial antes de enviar.",
  dialogTarget: "Propuesta a la que respondes",
  reasonLabel: "Motivo",
  reasonHelp: "Obligatorio. Lo verán el rival y la organización. Máximo 1000 caracteres.",
  reasonRequired: "Escribe un motivo para continuar.",
  conflict: (from: number, to: number) =>
    `La selección cambió: leíste la versión ${from} y ahora está en la ${to}. Revisa el estado actual; tu borrador se conserva y no se reenvió nada.`,
  unavailable: "Esta acción ya no está disponible en el estado actual.",
  unknown:
    "No sabemos si se guardó porque falló la conexión. Reintentar envía la misma solicitud y no la duplica.",
  invalidMessage: (code: string | null): string => {
    switch (code ?? "") {
      case "results.reason_required":
        return "Escribe un motivo para continuar.";
      case "results.administrative_origin_mismatch":
        return "La decisión de origen ya no respalda este resultado. Cierra el formulario y revisa la sanción o la reprogramación.";
      case "results.invalid_selection":
        return "La selección no es válida. Revisa los partidos EA asignados.";
      case "results.duplicate_provider_match":
        return "Usaste el mismo partido EA en dos partidos oficiales.";
      case "results.captured_slot_mismatch":
        return "Ese marcador se cargó para otro partido oficial. Elige uno de este partido o cárgalo de nuevo.";
      case "scheduling.advancement_not_reversible":
        return "Este cambio movería a un equipo que ya juega la siguiente fase. No se guardó nada.";
      case "results.integrity_flags_not_acknowledged":
        return "Confirma que revisaste los avisos de integridad para aprobar.";
      default:
        return "No se pudo enviar. Revisa los datos e inténtalo de nuevo.";
    }
  },
  reviewTitle: "Revisión de la organización",
  reviewDescription:
    "Revisa el expediente y decide el resultado. Solo lo ve quien aprueba resultados y no se publica.",
  reviewLoading: "Cargando el expediente",
  reviewError: "No pudimos cargar el expediente.",
  reviewForbidden: "No puedes revisar disputas de este enfrentamiento.",
  reviewRefresh: "Actualizar expediente",
  reviewRefreshFailed:
    "No pudimos actualizar el expediente. Los datos mostrados pueden haber cambiado.",
  reviewEmpty: "Aún no hay propuestas en este enfrentamiento.",
  reviewNoCommands: "No hay decisiones pendientes para la organización en este estado.",
  reviewReasonHelp:
    "Obligatorio. Queda en el historial y lo verán ambos equipos. Máximo 1000 caracteres.",
  correctionHint: "Para corregir el marcador, anula el resultado y registra uno nuevo.",
  decisionType: "Tipo de decisión",
  manualResult: "Resultado manual",
  winner: "Equipo ganador",
  manualScore: "Marcador administrativo",
  eaMatch: "Partido EA",
  goalsFor: (team: string) => `Goles de ${team}`,
  reviewResult: "Revisar resultado",
  recordWalkover: "Oficializar walkover",
  walkoverApproved: "Walkover oficializado. Ya cuenta para la clasificación.",
  walkoverOrigin: "La resolución de la reprogramación fija el ganador de este walkover.",
  editResult: "Editar resultado",
  adminReason: "Explica la decisión. Solo la ven quienes aprueban resultados.",
  voidReason: "Explica por qué se anula. El motivo queda en la auditoría.",
  confirmResult: "Confirmo que se aplica de inmediato. Para corregirlo tendré que anularlo.",
  metricsNote:
    "Los marcadores administrativos cuentan para la tabla y el cuadro, sin sumar estadísticas de jugadores ni de equipo.",
  resultMissing: {
    kind: "Elige el tipo de decisión.",
    winner: "Elige el equipo ganador.",
    score: "Escribe de 0 a 99 goles por equipo en cada marcador.",
    provider_match: "Elige un partido EA disponible o escribe el marcador.",
    administrative_slot: "Esta decisión requiere al menos un marcador administrativo.",
    contradiction: "Cada marcador administrativo debe favorecer al ganador.",
    confirmation: "Confirma la decisión para continuar.",
  },
  review: {
    record_administrative_result: {
      trigger: "Registrar resultado administrativo",
      title: "Resultado administrativo",
      description: "Oficializa el resultado sin acuerdo de los equipos.",
      submit: "Oficializar resultado",
      success: "Resultado administrativo oficializado.",
    },
    void: {
      trigger: "Anular resultado",
      title: "Anular el resultado oficial",
      description:
        "Se retira de la tabla, las estadísticas y el cuadro. Se conserva el historial y podrás registrar otro resultado.",
      submit: "Confirmar anulación",
      success: "Resultado anulado. Puedes registrar otro resultado.",
    },
    review_dispute: {
      trigger: "Tomar el caso",
      title: "Tomar el caso",
      description:
        "La disputa pasa a revisión de la organización y los equipos ya no pueden cambiarla. Tomar el caso no aprueba nada.",
      submit: "Tomar el caso",
      success: "Tomaste el caso. Está en revisión de la organización.",
    },
    approve_proposal: {
      trigger: "Aprobar una propuesta",
      title: "Aprobar una propuesta",
      description: "La propuesta que elijas pasa a ser el resultado oficial y genera estadísticas.",
      submit: "Aprobar propuesta",
      success: "Propuesta aprobada. El resultado ya es oficial.",
    },
    return_to_selection: {
      trigger: "Devolver a selección",
      title: "Devolver el caso a selección",
      description:
        "Las propuestas de esta ronda se cierran y los equipos deben acordar una selección nueva.",
      submit: "Devolver a selección",
      success: "Caso devuelto a selección.",
    },
  } satisfies Record<OperatorCommand | "record_administrative_result" | "void", CommandCopy>,
  reviewChoose: "Propuesta que apruebas",
  reviewChooseRequired: "Elige la propuesta que vas a aprobar.",
  reviewFlags: "Avisos de integridad de esta propuesta",
  reviewAcknowledge: "Revisé los avisos de integridad y apruebo igualmente",
  reviewAcknowledgeRequired: "Confirma que revisaste los avisos de integridad para aprobar.",
  disputesTitle: "Disputas",
  disputesLoading: "Cargando disputas",
  disputesError: "No pudimos cargar las disputas.",
  disputesEmptyTitle: "No hay disputas pendientes",
  disputesEmptyDescription:
    "Aparecerán aquí cuando un equipo impugne la selección oficial o un caso pase a revisión del organizador.",
  disputesNotFoundTitle: "Competición no disponible",
  disputesNotFoundDescription:
    "No existe en esta organización o tu cuenta no puede revisar sus disputas.",
  disputesOpen: (home: string, away: string) => `Revisar la disputa de ${home} vs ${away}`,
  disputesKickoff: (when: string) => `Partido el ${when}`,
  disputesStatus: {
    disputed: "En disputa",
    organizer_review: "Revisión del organizador",
  },
  disputesTeamUnnamed: "Equipo sin nombre disponible",
};

export type MatchCenterCopy = typeof es;

/** `manual` competitions never name EA: their results are typed in. */
export function matchCenterCopy(language: MobileLanguage, manual = false): MatchCenterCopy {
  const base = language === "en" ? en : es;
  return manual ? withManualWording(base, language) : base;
}

/** Date and time in the competition's zone, as web's Encounter page shows them. */
export function formatInCompetitionZone(
  iso: string,
  timeZone: string,
  language: MobileLanguage,
): string {
  return new Intl.DateTimeFormat(language === "en" ? "en-GB" : "es", {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

export function formatClock(epochMs: number, language: MobileLanguage, timeZone: string): string {
  return new Intl.DateTimeFormat(language === "en" ? "en-GB" : "es", {
    timeStyle: "short",
    timeZone,
  }).format(new Date(epochMs));
}
