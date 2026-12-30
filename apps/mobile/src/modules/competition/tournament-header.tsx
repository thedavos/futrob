import { MOBILE_PERMISSION } from "@/modules/authorization/permissions";
import { useCompetitionStandings } from "./competition-queries";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { workspaceContextPath, workspaceContextName } from "@futrob/sdk";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { nativeRoute } from "@/modules/identity/native-route";
import { playerHomeCopy } from "@/modules/player-home/player-home-copy";
import { useMyCompetition } from "@/modules/player-space/player-space-data";
import { useWorkspaceOptions } from "@/modules/navigation/use-workspace-options";
import { contextTabs } from "@/modules/navigation/nav-registry";
import { useContextAccessQuery } from "@/modules/navigation/use-context-access";
import { Icon, Tabs, Text } from "@/ui";
import { Illustration } from "@/ui/player-art";
import type { CompetitionScope } from "./competition-queries";

type Section = "standings" | "fixture" | "team";

export function useTournamentTable(
  scope: CompetitionScope,
  mode: "header" | "upcoming" | "inactive",
) {
  const access = useContextAccessQuery({ kind: "competition", ...scope }, mode !== "inactive");
  const allowed = !!access.data?.has(MOBILE_PERMISSION.statisticsRead);
  const { data } = useCompetitionStandings(scope, allowed && mode === "upcoming", false);
  const snapshot = allowed && data && "standings" in data ? data.standings : null;
  return { access, table: snapshot?.tables.find((table) => table.stageKind === "league")?.rows };
}

export function TournamentTitle({
  name,
  subtitle,
  count,
}: {
  name: string;
  subtitle?: string;
  count?: number;
}) {
  const { language } = useMobileCopy();
  return (
    <View style={{ flexDirection: "row", gap: 16, alignItems: "center" }}>
      <Illustration name="trophy" size={54} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text role="heading">{name}</Text>
        {subtitle ? (
          <Text role="small" color="muted-foreground">
            {subtitle}
            {count ? " · " + count + (language === "es" ? " equipos" : " teams") : ""}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export function TournamentHeader({
  scope,
  section,
}: {
  scope: CompetitionScope;
  section: Section;
}) {
  const { language } = useMobileCopy();
  const es = language === "es";
  const router = useRouter();
  const context = { kind: "competition" as const, ...scope };
  const path = workspaceContextPath(context);
  const tournament = useMyCompetition(scope);
  const options = useWorkspaceOptions();
  const title =
    tournament?.name ??
    workspaceContextName(context, options.data) ??
    (es ? "Torneo" : "Tournament");
  const { access, table } = useTournamentTable(scope, "header");
  const available = contextTabs(context, access.data);
  const sections: { id: Section; label: string }[] = [
    { id: "standings", label: es ? "Tabla" : "Table" },
    { id: "fixture", label: es ? "Partidos" : "Matches" },
    { id: "team", label: es ? "Mi equipo" : "My team" },
  ];
  const back = es ? "Mis torneos" : "My tournaments";
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={back}
        onPress={() => router.replace(nativeRoute("/player/competitions"))}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 16,
          minHeight: 44,
          paddingBottom: 4,
          marginTop: section === "team" ? 4 : 0,
        }}
      >
        <Icon name="back" size={23} color="foreground" />
        <Text role="title" style={{ flex: 1 }}>
          {section === "standings" ? back : title}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={es ? "Resumen del torneo" : "Tournament overview"}
        onPress={() => router.push(nativeRoute(path))}
      >
        <TournamentTitle
          count={table?.length}
          name={title}
          subtitle={tournament ? playerHomeCopy(language).format[tournament.format] : undefined}
        />
      </Pressable>
      {section === "team" ? (
        <View style={{ marginBottom: -4 }}>
          <Tabs<Section>
            label={title}
            value={section}
            items={sections.filter(
              ({ id }) => id === section || available.some((tab) => tab.id === id && tab.allowed),
            )}
            onChange={(id) => {
              if (id !== section) router.replace(nativeRoute(path + "/" + id));
            }}
          />
        </View>
      ) : null}
    </>
  );
}
