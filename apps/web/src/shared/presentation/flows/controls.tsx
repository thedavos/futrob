import * as stylex from "@stylexjs/stylex";
import { ArrowCounterClockwiseIcon, ArrowLeftIcon, HouseIcon } from "@phosphor-icons/react";
import { applyStyles, Button, Caption, Logo, Text } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useCanGoBack, useLocation, useRouter } from "@tanstack/react-router";
import { OptionSelect } from "../option-select.tsx";
import { create, portal, profiles, useFlow, type Profile } from "./session.tsx";

export const styles = stylex.create({
  canvas: { minHeight: "100svh", backgroundColor: colors.background, color: colors.foreground },
  bar: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "0.5rem",
    paddingInline: "1rem",
    paddingBlock: "0.5rem",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  end: {
    marginInlineStart: "auto",
    display: "flex",
    alignItems: "center",
    gap: "0.25rem",
    flexWrap: "wrap",
  },
  frame: {
    marginInline: "auto",
    width: "min(100%, 76rem)",
    padding: { default: "1rem", "@media (min-width: 48rem)": "2rem" },
    minWidth: 0,
  },
  auth: { display: "grid", gap: "1.5rem" },
  actionBar: { position: "sticky", bottom: 0 },
  jump: { width: "min(100%, 15rem)" },
});
const org = profiles.Organizer.home;
const competition = org + "/competitions/competition-1";
const season = org + "/competitions/season";
const steps = {
  Organizer: [
    ["Organización", org],
    ["Crear competición", create],
    ["Configuración", competition + "/setup"],
    ["Resumen", competition],
    ["Equipos", competition + "/teams"],
    ["Calendario", competition + "/fixture"],
    ["Calendario suizo", season + "/fixture"],
    ["Enfrentamientos", competition + "/encounters"],
    ["Centro de partido", "/match"],
    ["Sanciones", competition + "/sanctions"],
    ["Estadísticas", season + "/stats"],
    ["Rendimiento", season + "/team-performance"],
    ["Rankings", season + "/rankings"],
    ["Ajustes", org + "/settings"],
    ["Miembros", org + "/settings/members"],
    ["Auditoría", org + "/settings/audit"],
    ["Plan", org + "/settings/plan"],
    ["Clasificación", portal + "/standings"],
  ],
  Captain: [
    ["Plantilla", competition + "/team/roster"],
    ["Invitaciones", competition + "/team/invitations"],
    ["Aceptar invitación", "/roster-invitations/accept"],
    ["Partidos", competition + "/encounters"],
    ["Centro de partido", "/match"],
    ["Clasificación", portal + "/standings"],
  ],
  Player: [
    ["Inicio", "/player"],
    ["Datos de juego", "/player/game-accounts"],
    ["Mis partidos", "/player/matches"],
    ["Mis estadísticas", "/player/statistics"],
    ["Mis competiciones", "/player/competitions"],
    ["Mi equipo", "/player/competitions/competition-1/team"],
    ["Estadísticas oficiales", "/player/competitions/competition-1/stats"],
    ["Explorar competiciones", "/player/competitions/explore"],
    ["Invitaciones", "/invitations"],
    ["Actividad", "/player/activity"],
    ["Cuenta", "/player/profile"],
    ["Iniciar sesión", "/login"],
  ],
  Admin: [
    ["Planes y solicitudes", "/admin/billing"],
    ["Disputas", "/admin/billing/disputes"],
    ["Estado del proveedor", "/admin/provider-health"],
  ],
  Spectator: [
    ["Portada", "/"],
    ["Portal", "/liga-norte"],
    ["Calendario", portal + "/calendar"],
    ["Clasificación", portal + "/standings"],
  ],
} satisfies Record<Profile, readonly (readonly [string, string])[]>;
export function Toolbar() {
  const { profile, league, restart, go } = useFlow();
  const router = useRouter();
  const path = useLocation({ select: (loc) => loc.pathname });
  const back = useCanGoBack();
  const items = steps[profile].map(([label, value]) => ({ label, value }));
  if (profile === "Player")
    items.push({ label: "Revisar como organizador", value: "/review-entry" });
  if (league.decision === "official")
    items.push({ label: "Resultado oficial", value: portal + "/results/partido" });
  if (path === "/forgot-password")
    items.push({ label: "Abrir correo de prueba", value: "/reset-password" });
  if (league.sent) items.push({ label: "Confirmar eliminación", value: "/account/delete/confirm" });
  if (league.deletion) items.push({ label: "Volver a iniciar sesión", value: "/restore" });
  return (
    <nav aria-label="Recorrido de Storybook" {...applyStyles(styles.bar)}>
      <Logo height={26} title="Futrob" />
      <Text weight="medium">{profiles[profile].label}</Text>
      <Caption>Simulación local</Caption>
      <div {...applyStyles(styles.jump)}>
        <OptionSelect
          dense
          aria-label="Paso de la simulación"
          items={items}
          value={items.find((item) => item.value === path)?.value ?? ""}
          placeholder="Ir a un paso"
          onValueChange={(value) => {
            if (value) go(value);
          }}
        />
      </div>
      <div {...applyStyles(styles.end)}>
        <Button dense variant="ghost" disabled={!back} onClick={() => router.history.back()}>
          <ArrowLeftIcon aria-hidden />
          Volver
        </Button>
        <Button dense variant="ghost" onClick={() => go(profiles[profile].home)}>
          <HouseIcon aria-hidden />
          Inicio
        </Button>
        <Button dense variant="outline" onClick={restart}>
          <ArrowCounterClockwiseIcon aria-hidden />
          Reiniciar
        </Button>
      </div>
    </nav>
  );
}
