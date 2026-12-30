import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";

const LANGUAGE_KEY = "futrob.mobile.language";
export type MobileLanguage = "es" | "en";

const messages = {
  es: {
    retry: "Reintentar",
    retryInvitation: "Reintentar invitación",
    back: "Atrás",
    continue: "Continuar",
    skip: "Omitir",
    confirm: "Confirmar",
    intention: "¿Cómo quieres empezar?",
    organization: "Organización",
    competition: "Primera competición",
    invitation: "Invitación",
    account: "Cuenta de juego",
    club: "Club EA",
    review: "Revisa tu perfil",
    playerPath: "Continuar como jugador",
    organizationPath: "Crear una organización",
    invitationPath: "Aceptar invitación",
    createGameAccount: "Crea tu cuenta",
    orgName: "Nombre de la organización",
    competitionName: "Nombre de la competición",
    platform: "Plataforma",
    region: "Región",
    timezone: "Zona horaria",
    format: "Formato",
    identifier: "ID de EA",
    optionalAccount: "La cuenta de juego es opcional.",
    verifyInvitation:
      "Si recibiste la invitación por correo, verifica esa dirección y vuelve a la app para revisar el código.",
    verifyInvitationLink:
      "Si recibiste la invitación por correo, verifica esa dirección y vuelve a la app para reintentar.",
    invitationToken: "Código de invitación",
    inspect: "Comprobar invitación",
    expires: "Caduca",
    clubSearch: "Nombre o ID del club",
    search: "Buscar",
    noClubs: "No encontramos clubes para esa búsqueda.",
    organizationTaken: "Ese nombre no está disponible.",
    required: "Completa los campos requeridos.",
    incompleteAccount: "Completa los tres datos de cuenta o déjalos vacíos.",
    selectClub: "Seleccionar",
    removeClub: "Quitar club",
    selected: "Seleccionado",
    noSession: "Tu sesión terminó. Inicia sesión de nuevo.",
    genericError: "No se pudo completar. Intenta de nuevo.",
    networkError: "Comprueba tu conexión e inténtalo de nuevo.",
    rateLimit: "Demasiados intentos. Espera antes de continuar.",
    otherInvitationError:
      "No pudimos abrir el nuevo enlace. Puedes confirmar la invitación guardada.",
    invalidInvitation: "La invitación no es válida o ya no está disponible.",
    edit: "Editar",
    language: "English",
    saved: "Tus datos se guardan en este dispositivo.",
    loginTitle: "Inicia sesión",
    loginSubtitle: "Vuelve a tus partidos de FC Clubs.",
    signupTitle: "Crea tu cuenta",
    signupSubtitle: "Guarda tus partidos y estadísticas en un solo lugar.",
    email: "Correo electrónico",
    password: "Contraseña",
    name: "Nombre",
    emailPlaceholder: "ejemplo@correo.com",
    passwordPlaceholder: "Ingresa tu contraseña",
    newPasswordPlaceholder: "Crea una contraseña",
    namePlaceholder: "Tu nombre",
    login: "Iniciar sesión",
    signup: "Crear cuenta",
    signupConsentLead: "Al crear tu cuenta aceptas los",
    signupConsentJoiner: " y la ",
    signupConsentEnd: ".",
    terms: "Términos de uso",
    privacy: "Política de privacidad",
    noAccount: "¿Eres nuevo?",
    hasAccount: "¿Ya tienes cuenta?",
    gateErrorTitle: "No pudimos comprobar tu acceso",
    gateErrorDescription: "Comprueba la conexión e inténtalo de nuevo.",
    invitationLoading: "Abriendo invitación…",
    invitationErrorTitle: "No pudimos abrir la invitación",
    invitationErrorDescription: "Comprueba el enlace e inténtalo de nuevo.",
    goHome: "Ir al inicio",
    invitationForbiddenTitle: "Esta invitación es para otro jugador",
    invitationForbiddenDescription:
      "Entra con la cuenta invitada y abre el enlace otra vez, o pídele una invitación al capitán.",
    wait: "Espera",
    forgotPassword: "¿Olvidaste tu contraseña?",
    forgotTitle: "Recupera tu cuenta",
    forgotSubtitle: "Te enviaremos un enlace para cambiar tu contraseña.",
    sendLink: "Enviar enlace",
    linkSentTitle: "Revisa tu correo",
    linkSent:
      "Si hay una cuenta con ese correo, te enviamos un enlace para cambiar tu contraseña. Vence en 1 hora y solo funciona una vez.",
    backToLogin: "Volver a iniciar sesión",
    resetTitle: "Elige una contraseña nueva",
    newPassword: "Contraseña nueva",
    savePassword: "Guardar contraseña",
    passwordUpdatedTitle: "Contraseña actualizada",
    passwordUpdated: "Cerramos todas tus sesiones. Inicia sesión con tu contraseña nueva.",
    invalidLinkTitle: "Este enlace ya no sirve",
    invalidLink: "Ya se usó o venció. Pide otro y usa el más reciente que te llegue.",
    requestAnotherLink: "Pedir otro enlace",
  },
  en: {
    retry: "Retry",
    retryInvitation: "Retry invitation",
    back: "Back",
    continue: "Continue",
    skip: "Skip",
    confirm: "Confirm",
    intention: "How would you like to start?",
    organization: "Organization",
    competition: "First competition",
    invitation: "Invitation",
    account: "Game account",
    club: "EA club",
    review: "Review your details",
    playerPath: "Continue as a player",
    organizationPath: "Create an organization",
    invitationPath: "Accept invitation",
    createGameAccount: "Create your account",
    orgName: "Organization name",
    competitionName: "Competition name",
    platform: "Platform",
    region: "Region",
    timezone: "Time zone",
    format: "Format",
    identifier: "Game identifier",
    optionalAccount: "A game account is optional.",
    verifyInvitation:
      "If you received the invitation by email, verify that address and return to the app to review the code.",
    verifyInvitationLink:
      "If you received the invitation by email, verify that address and return to the app to try again.",
    invitationToken: "Invitation code",
    inspect: "Check invitation",
    expires: "Expires",
    clubSearch: "Search EA clubs",
    search: "Search",
    noClubs: "No clubs matched your search.",
    organizationTaken: "That name is unavailable.",
    required: "Complete the required fields.",
    incompleteAccount: "Complete all three account fields or leave them empty.",
    selectClub: "Select",
    removeClub: "Remove club",
    selected: "Selected",
    noSession: "Your session ended. Sign in again.",
    genericError: "We couldn't finish. Please try again.",
    networkError: "Check your connection and try again.",
    rateLimit: "Too many attempts. Wait before continuing.",
    otherInvitationError: "We couldn’t open the new link. You can confirm the saved invitation.",
    invalidInvitation: "The invitation is invalid or no longer available.",
    edit: "Edit",
    language: "Español",
    saved: "Your details are saved on this device.",
    loginTitle: "Welcome back",
    loginSubtitle: "Get back to your FC Clubs matches.",
    signupTitle: "Create an account",
    signupSubtitle: "Keep your matches and stats in one place.",
    email: "Email",
    password: "Password",
    name: "Name",
    emailPlaceholder: "name@example.com",
    passwordPlaceholder: "Enter your password",
    newPasswordPlaceholder: "Create a password",
    namePlaceholder: "Your name",
    login: "Sign in",
    signup: "Create account",
    signupConsentLead: "By creating an account you accept the",
    signupConsentJoiner: " and the ",
    signupConsentEnd: ".",
    terms: "Terms of service",
    privacy: "Privacy policy",
    noAccount: "Don't have an account?",
    hasAccount: "Already have an account?",
    gateErrorTitle: "We couldn't verify your access",
    gateErrorDescription: "Check your connection and try again.",
    invitationLoading: "Opening invitation…",
    invitationErrorTitle: "We couldn't open the invitation",
    invitationErrorDescription: "Check the link and try again.",
    goHome: "Go home",
    invitationForbiddenTitle: "This invitation is for another player",
    invitationForbiddenDescription:
      "Sign in with the invited account and open the link again, or ask your captain for an invitation.",
    wait: "Wait",
    forgotPassword: "Forgot your password?",
    forgotTitle: "Recover your password",
    forgotSubtitle: "We'll email you a link to choose a new password.",
    sendLink: "Send link",
    linkSentTitle: "Check your email",
    linkSent:
      "If an account uses that email, we sent it a link to choose a new password. It expires in 1 hour and works once.",
    backToLogin: "Back to sign in",
    resetTitle: "Choose a new password",
    newPassword: "New password",
    savePassword: "Save password",
    passwordUpdatedTitle: "Password updated",
    passwordUpdated: "We signed you out everywhere. Sign in with your new password.",
    invalidLinkTitle: "This link no longer works",
    invalidLink: "It was already used or it expired. Ask for another and use the newest one.",
    requestAnotherLink: "Ask for another link",
  },
} as const;

export type MobileCopyKey = keyof typeof messages.es;

const AUTH_ENGLISH_ERRORS = {
  "Este campo es obligatorio.": "This field is required.",
  "Ingresa un correo electrónico válido.": "Enter a valid email address.",
  "Mínimo 8 caracteres, con letras y números.":
    "At least 8 characters, including letters and numbers.",
  "Usa al menos 8 caracteres.": "Use at least 8 characters.",
  "Incluye al menos una letra.": "Include at least one letter.",
  "Incluye al menos un número.": "Include at least one number.",
  "El correo o la contraseña no son correctos.": "The email or password is incorrect.",
  "Ya existe una cuenta con este correo.": "An account with this email already exists.",
  "No se pudo conectar. Revisa tu conexión e intenta de nuevo.":
    "Couldn't connect. Check your connection and try again.",
  "No se pudo completar. Intenta de nuevo.": "Couldn't complete the request. Try again.",
  "Demasiados intentos. Espera un minuto e intenta de nuevo.":
    "Too many attempts. Wait a minute and try again.",
} as const;

export function localizeAuthMessage(
  message: string | null | undefined,
  language: MobileLanguage,
): string | null {
  if (!message) return null;
  return language === "en"
    ? (Object.entries(AUTH_ENGLISH_ERRORS).find(([source]) => source === message)?.[1] ?? message)
    : message;
}

/**
 * One language for the whole app: every screen, header and tab reads the same store, so a
 * switch in «Más» also relabels the tabs that stay mounted. The saved choice is read again
 * whenever the first reader mounts.
 */
let currentLanguage: MobileLanguage = "es";
let languageVersion = 0;
const languageListeners = new Set<() => void>();

function emitLanguage() {
  for (const listener of languageListeners) listener();
}

function subscribeLanguage(listener: () => void) {
  if (languageListeners.size === 0) {
    const version = languageVersion;
    void SecureStore.getItemAsync(LANGUAGE_KEY).then((saved) => {
      const next: MobileLanguage = saved === "en" ? "en" : "es";
      if (version !== languageVersion || next === currentLanguage) return;
      currentLanguage = next;
      emitLanguage();
    });
  }
  languageListeners.add(listener);
  return () => {
    languageListeners.delete(listener);
  };
}

function setMobileLanguage(next: MobileLanguage) {
  languageVersion += 1;
  currentLanguage = next;
  emitLanguage();
  void SecureStore.setItemAsync(LANGUAGE_KEY, next);
}

export const readLanguage = () => currentLanguage;

export function useMobileCopy() {
  const language = useSyncExternalStore(subscribeLanguage, readLanguage, readLanguage);
  function toggleLanguage() {
    setMobileLanguage(language === "es" ? "en" : "es");
  }
  return { language, t: (key: MobileCopyKey) => messages[language][key], toggleLanguage };
}
