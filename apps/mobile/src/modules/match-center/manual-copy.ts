import type { MobileLanguage } from "@/modules/identity/mobile-copy";
import type { MatchCenterCopy } from "./match-center-copy";
import type { ManualIssue, ManualStat } from "./manual-result";

/** Copy of the results typed in by hand, for competitions with a `manual` result source. */
export interface ManualCopy {
  readonly title: string;
  readonly description: string;
  readonly statsDescription: string;
  readonly forbidden: string;
  readonly error: string;
  readonly errorDescription: string;
  readonly earlyTitle: string;
  readonly earlyDescription: (time: string) => string;
  readonly check: string;
  readonly openTeam: string;
  readonly openOperator: string;
  readonly hide: string;
  readonly fill: string;
  readonly slotStart: (slot: string, time: string) => string;
  readonly players: (team: string) => string;
  readonly hidePlayers: (team: string) => string;
  readonly playersCount: (count: number) => string;
  readonly playersHelp: string;
  readonly emptyRoster: (team: string) => string;
  readonly played: string;
  readonly playedLabel: (player: string) => string;
  readonly playerUnnamed: (position: number) => string;
  readonly playerGone: string;
  readonly stat: Readonly<Record<ManualStat, string>>;
  readonly statCount: Readonly<Record<ManualStat, (count: number) => string>>;
  readonly submitTeam: string;
  readonly submitOperator: string;
  readonly operatorReady: string;
  readonly note: string;
  readonly typedIn: string;
  readonly organization: string;
  readonly capturedBy: (author: string, time: string) => string;
  readonly issue: Readonly<Record<ManualIssue["kind"], string>>;
  readonly unknown: string;
  readonly failure: (code: string) => string;
}

const es: ManualCopy = {
  title: "Cargar marcador",
  description:
    "Escribe los goles de cada partido oficial. Nada cuenta hasta que el rival o la organización lo confirme.",
  statsDescription: "También puedes registrar quién jugó, sus goles, asistencias y tarjetas.",
  forbidden: "Los capitanes y la organización cargan y confirman el marcador de este partido.",
  error: "No pudimos cargar los marcadores de este enfrentamiento.",
  errorDescription: "Lo que escribiste se conserva. Inténtalo de nuevo.",
  earlyTitle: "El enfrentamiento aún no se juega",
  earlyDescription: (time) => `Podrás cargar el marcador desde ${time}.`,
  check: "Comprobar de nuevo",
  openTeam: "Cargar otro marcador",
  openOperator: "Cargar marcador",
  hide: "Ocultar formulario",
  fill: "Partir del último marcador cargado",
  slotStart: (slot, time) => `${slot} · ${time}`,
  players: (team) => `Jugadores de ${team}`,
  hidePlayers: (team) => `Ocultar jugadores de ${team}`,
  playersCount: (count) => (count === 1 ? "1 jugó" : `${count} jugaron`),
  playersHelp: "Marca a todos los que jugaron para contar sus partidos.",
  emptyRoster: (team) => `La plantilla de ${team} no tiene jugadores.`,
  played: "jugó",
  playedLabel: (player) => `${player} jugó`,
  playerUnnamed: (position) => `Jugador ${position} sin cuenta de juego`,
  playerGone: "Jugador fuera de la plantilla",
  stat: {
    goals: "Goles",
    assists: "Asistencias",
    yellowCards: "Amarillas",
    redCards: "Rojas",
  },
  statCount: {
    goals: (count) => (count === 1 ? "1 gol" : `${count} goles`),
    assists: (count) => (count === 1 ? "1 asistencia" : `${count} asistencias`),
    yellowCards: (count) => (count === 1 ? "1 amarilla" : `${count} amarillas`),
    redCards: (count) => (count === 1 ? "1 roja" : `${count} rojas`),
  },
  submitTeam: "Revisar marcador",
  submitOperator: "Revisar y oficializar",
  operatorReady: "Usa el marcador que acabas de cargar. Explica la decisión para oficializarlo.",
  note: "Revisarás el marcador antes de enviarlo.",
  typedIn: "Marcador cargado a mano",
  organization: "la organización",
  capturedBy: (author, time) => `Cargado por ${author} · ${time}`,
  issue: {
    score: "Escribe de 0 a 99 goles para cada equipo.",
    stats: "Revisa a los jugadores: máximo 2 amarillas y 1 roja por partido.",
    totals: "Los goles y asistencias de los jugadores no pueden superar los goles de su equipo.",
  },
  unknown: "No sabemos si se guardó porque falló la conexión. Reintentar no duplica el marcador.",
  failure: (code) => {
    switch (code) {
      case "game_data.manual_capture_slot_not_started":
        return "Un partido todavía no ha comenzado. Carga el marcador cuando llegue su hora de inicio.";
      case "game_data.manual_capture_forbidden":
        return "No tienes permiso para cargar el marcador de este enfrentamiento.";
      case "game_data.manual_capture_encounter_not_found":
        return "Este enfrentamiento ya no está disponible.";
      case "game_data.encounter_result_source_not_manual":
        return "Esta competición ya no usa resultados manuales. Actualiza la pantalla.";
      case "game_data.manual_player_stats_disabled":
        return "Esta competición ya no registra estadísticas de jugadores. Actualiza la pantalla.";
      case "game_data.manual_capture_invalid_slots":
        return "Los partidos oficiales cambiaron. Actualiza la pantalla y vuelve a cargar el marcador.";
      case "game_data.manual_capture_invalid_player":
        return "Un jugador ya no está en la plantilla de su equipo. Actualiza la pantalla.";
      case "game_data.manual_capture_invalid_score":
        return es.issue.score;
      case "game_data.manual_capture_invalid_stats":
        return es.issue.stats;
      case "game_data.manual_capture_invalid_totals":
        return es.issue.totals;
      default:
        return "No se pudo guardar el marcador. Revisa los datos e inténtalo de nuevo.";
    }
  },
};

const en: ManualCopy = {
  title: "Enter the score",
  description:
    "Enter the goals of each official match. Nothing counts until the opponent or the organization confirms it.",
  statsDescription: "You can also record who played, their goals, assists and cards.",
  forbidden: "The captains and the organization enter and confirm this fixture's score.",
  error: "We couldn't load this fixture's scores.",
  errorDescription: "What you typed is kept. Try again.",
  earlyTitle: "This fixture hasn't been played yet",
  earlyDescription: (time) => `You can enter the score from ${time}.`,
  check: "Check again",
  openTeam: "Enter a different score",
  openOperator: "Enter score",
  hide: "Hide form",
  fill: "Start from the last score entered",
  slotStart: (slot, time) => `${slot} · ${time}`,
  players: (team) => `${team} players`,
  hidePlayers: (team) => `Hide ${team} players`,
  playersCount: (count) => `${count} played`,
  playersHelp: "Select everyone who played so their matches count.",
  emptyRoster: (team) => `${team} has no players on its roster.`,
  played: "played",
  playedLabel: (player) => `${player} played`,
  playerUnnamed: (position) => `Player ${position} without a game account`,
  playerGone: "Player no longer on the roster",
  stat: {
    goals: "Goals",
    assists: "Assists",
    yellowCards: "Yellow cards",
    redCards: "Red cards",
  },
  statCount: {
    goals: (count) => (count === 1 ? "1 goal" : `${count} goals`),
    assists: (count) => (count === 1 ? "1 assist" : `${count} assists`),
    yellowCards: (count) => (count === 1 ? "1 yellow card" : `${count} yellow cards`),
    redCards: (count) => (count === 1 ? "1 red card" : `${count} red cards`),
  },
  submitTeam: "Review score",
  submitOperator: "Review and make official",
  operatorReady: "It uses the score you just entered. Explain the decision to make it official.",
  note: "You'll review the score before sending it.",
  typedIn: "Score entered by hand",
  organization: "the organization",
  capturedBy: (author, time) => `Entered by ${author} · ${time}`,
  issue: {
    score: "Enter 0 to 99 goals for each team.",
    stats: "Check the players: up to 2 yellow cards and 1 red card per match.",
    totals: "Players' goals and assists can't exceed their team's goals.",
  },
  unknown:
    "We don't know whether it was saved because the connection failed. Trying again doesn't duplicate the score.",
  failure: (code) => {
    switch (code) {
      case "game_data.manual_capture_slot_not_started":
        return "A match hasn't started yet. Enter the score once its start time arrives.";
      case "game_data.manual_capture_forbidden":
        return "You don't have permission to enter this fixture's score.";
      case "game_data.manual_capture_encounter_not_found":
        return "This fixture is no longer available.";
      case "game_data.encounter_result_source_not_manual":
        return "This competition no longer uses manual results. Refresh the screen.";
      case "game_data.manual_player_stats_disabled":
        return "This competition no longer records player statistics. Refresh the screen.";
      case "game_data.manual_capture_invalid_slots":
        return "The official matches changed. Refresh the screen and enter the score again.";
      case "game_data.manual_capture_invalid_player":
        return "A player is no longer on their team's roster. Refresh the screen.";
      case "game_data.manual_capture_invalid_score":
        return en.issue.score;
      case "game_data.manual_capture_invalid_stats":
        return en.issue.stats;
      case "game_data.manual_capture_invalid_totals":
        return en.issue.totals;
      default:
        return "We couldn't save the score. Check the details and try again.";
    }
  },
};

export function manualCopy(language: MobileLanguage): ManualCopy {
  return language === "en" ? en : es;
}

/** The Match Center wording that names EA matches, said in terms of typed-in scores. */
export function withManualWording(
  base: MatchCenterCopy,
  language: MobileLanguage,
): MatchCenterCopy {
  const { command, resultMissing, flag, history, status } = base;
  if (language === "en") {
    return {
      ...base,
      nextPick: (slot, team) => `Enter the score of match ${slot} for ${team}.`,
      nextReview: "Review the score before sending your proposal.",
      nextCorrection: "Wrong score? Open a dispute and explain what to change.",
      nextAlternative: "Review your score before sending it.",
      sameAlternative:
        "It's the same entry (score and stats). Sending it confirms the opponent’s proposal.",
      differentAlternative:
        "The entry differs (score or stats). The organizer will resolve the dispute.",
      missingEvidence: "We couldn't load the proposed score. Refresh before confirming.",
      slotUnassigned: "No score yet",
      slotUnmatched: "This score belongs to other teams.",
      slotClear: (slot) => `Discard the score of match ${slot}`,
      previewIncomplete: "Every official match needs a score.",
      previewNote: "Not sent yet. You can change it before proposing.",
      selectionTitle: "Result",
      selectionDescription: "Check each match’s score before you confirm it.",
      selectionLoading: "Loading the result",
      selectionEmptyDescription: "Enter the score and propose it to the opponent.",
      status: {
        ...status,
        awaiting_provider_data: "Waiting for the score",
        candidates_available: "Score entered",
      },
      flag: {
        ...flag,
        provider_data_incomplete: () => "The score has incomplete data",
        provider_match_disconnected: () => "A match was interrupted",
      },
      slotUnmatchedScore: (slot) => `Match ${slot}: score of other teams`,
      slotMissing: (slot) => `Match ${slot}: score unavailable`,
      slotMatch: () => "Score entered by hand",
      slotPlayed: (_match, time) => `Match on ${time}`,
      history: { ...history, reference_reuse_rejected: "Score already used in another fixture" },
      command: {
        ...command,
        propose: {
          ...command.propose,
          trigger: "Propose score",
          title: "Propose the score to the opponent",
          description: "The opponent can confirm it, reject it or propose another one.",
        },
        propose_alternative: {
          ...command.propose_alternative,
          trigger: "Propose another score",
          title: "Propose another score",
          description:
            "The full entry (score and stats) is compared. Matching the current proposal confirms it; any change opens a dispute.",
        },
      },
      dialogSlots: "Score you send",
      dialogSlotsIncomplete: "Enter the score of every official match before sending.",
      invalidMessage: (code) =>
        code === "results.invalid_selection" || code === "results.duplicate_provider_match"
          ? "The score isn't valid. Enter it again."
          : base.invalidMessage(code),
      eaMatch: "Entered score",
      resultMissing: {
        ...resultMissing,
        provider_match: "Choose an entered score or write the administrative one.",
      },
    };
  }
  return {
    ...base,
    nextPick: (slot, team) => `Carga el marcador del partido ${slot} para ${team}.`,
    nextReview: "Revisa el marcador antes de enviar la propuesta.",
    nextCorrection: "Si el marcador está mal, abre una disputa y explica qué debe cambiar.",
    nextAlternative: "Revisa tu marcador antes de enviarlo.",
    sameAlternative:
      "Es la misma captura (marcador y estadísticas). Enviarla confirma la propuesta del rival.",
    differentAlternative:
      "La captura cambia (marcador o estadísticas). La organización resolverá la disputa.",
    missingEvidence: "No pudimos cargar el marcador propuesto. Actualiza antes de confirmar.",
    slotUnassigned: "Sin marcador",
    slotUnmatched: "Este marcador es de otros equipos.",
    slotClear: (slot) => `Descartar marcador del partido ${slot}`,
    previewIncomplete: "Cada partido oficial necesita un marcador.",
    previewNote: "Aún no se ha enviado. Puedes cambiarlo antes de proponerlo.",
    selectionTitle: "Resultado",
    selectionDescription: "Comprueba el marcador de cada partido antes de confirmarlo.",
    selectionLoading: "Cargando el resultado",
    selectionEmptyDescription: "Carga el marcador y propónselo al rival.",
    status: {
      ...status,
      awaiting_provider_data: "Esperando el marcador",
      candidates_available: "Marcador cargado",
    },
    flag: {
      ...flag,
      provider_data_incomplete: () => "El marcador tiene datos incompletos",
      provider_match_disconnected: () => "Un partido se interrumpió",
    },
    slotUnmatchedScore: (slot) => `Partido ${slot}: marcador de otros equipos`,
    slotMissing: (slot) => `Partido ${slot}: marcador no disponible`,
    slotMatch: () => "Marcador cargado a mano",
    slotPlayed: (_match, time) => `Partido del ${time}`,
    history: { ...history, reference_reuse_rejected: "Marcador ya usado en otro enfrentamiento" },
    command: {
      ...command,
      propose: {
        ...command.propose,
        trigger: "Proponer marcador",
        title: "Proponer el marcador al rival",
        description: "El rival podrá confirmarlo, rechazarlo o proponer otro.",
      },
      propose_alternative: {
        ...command.propose_alternative,
        trigger: "Proponer otro marcador",
        title: "Proponer otro marcador",
        description:
          "Se compara toda la captura (marcador y estadísticas). Si coincide con la propuesta vigente, cuenta como confirmación; si cambia algún dato, pasa a disputa.",
      },
    },
    dialogSlots: "Marcador que envías",
    dialogSlotsIncomplete: "Carga el marcador de cada partido oficial antes de enviar.",
    invalidMessage: (code) =>
      code === "results.invalid_selection" || code === "results.duplicate_provider_match"
        ? "El marcador no es válido. Cárgalo de nuevo."
        : base.invalidMessage(code),
    eaMatch: "Marcador cargado",
    resultMissing: {
      ...resultMissing,
      provider_match: "Elige un marcador cargado o escribe el administrativo.",
    },
  };
}
