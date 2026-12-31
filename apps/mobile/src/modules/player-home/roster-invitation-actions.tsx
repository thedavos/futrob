import { View } from "react-native";
import { teamOrganizationCopy } from "@/modules/team-organization/team-organization-copy";
import { useMyCompetitions } from "@/modules/player-space/player-space-data";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { RosterInvitationInboxItemDto } from "@futrob/api-contracts";
import { getFutrobClient } from "@/modules/api/futrob-client";
import type { MobileLanguage } from "@/modules/identity/mobile-copy";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { Button, Dialog, Text } from "@/ui";
import { ClubMark, Scene } from "@/ui/player-art";

export function RosterInvitationActions({
  invitations,
  language,
  refresh,
}: {
  invitations: RosterInvitationInboxItemDto[];
  language: MobileLanguage;
  refresh: () => void;
}) {
  const es = language === "es";
  const roles = teamOrganizationCopy(language).rosterRoles;
  const mine = useMyCompetitions();
  const competitionName = (invite: RosterInvitationInboxItemDto) =>
    mine.data?.competitions.find(
      ({ competition }) =>
        competition.id === invite.competitionId &&
        competition.organizationId === invite.organizationId,
    )?.competition.name;
  const date = new Intl.DateTimeFormat(language, { day: "numeric", month: "short" });
  const [selected, setSelected] = useState<string | null>(null);
  const pending = invitations.filter((item) => item.status === "pending");
  const item = pending.find((x) => x.invitationId === selected);
  const client = useQueryClient();
  const generation = useSessionGeneration();
  const mutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "accept" | "decline" }) =>
      getFutrobClient().teams.rosterInvitations.respond(id, { action }),
    onSuccess: (_response, { action }) => {
      setSelected(null);
      refresh();
      if (action !== "accept") return;
      // Joining a Team changes which competitions, Teams and contexts are mine.
      for (const queryKey of [
        mobileQueryKeys.playerSpace(generation),
        mobileQueryKeys.teamOrganization(generation),
        mobileQueryKeys.workspaceOptions(generation),
      ]) {
        void client.invalidateQueries({ queryKey });
      }
    },
  });
  if (!pending.length) return null;
  const title = es ? "Invitación de equipo" : "Team invitation";
  function close() {
    if (!mutation.isPending) {
      setSelected(null);
      mutation.reset();
    }
  }
  return (
    <>
      {pending.map((invitation) => (
        <Scene key={invitation.invitationId}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <ClubMark
              size={44}
              club={{ name: invitation.teamName, imageUrl: invitation.crestUrl }}
            />
            <Text role="strong">{invitation.teamName}</Text>
          </View>
          <Text role="heading">{es ? "Únete a la plantilla" : "Join the roster"}</Text>
          <Text role="small">
            {[competitionName(invitation), roles[invitation.role]].filter(Boolean).join(" · ")}
          </Text>
          <Text role="small" color="muted-foreground">
            {invitation.invitedBy.displayName} · {es ? "Vence el " : "Expires "}
            {date.format(new Date(invitation.expiresAt))}
          </Text>
          <Button
            label={es ? "Revisar invitación" : "Review invitation"}
            accessibilityLabel={
              (es ? "Revisar invitación de " : "Review invitation from ") + invitation.teamName
            }
            onPress={() => setSelected(invitation.invitationId)}
          />
        </Scene>
      ))}
      {item ? (
        <Dialog
          open
          title={title}
          customHeader
          closeLabel={es ? "Cerrar" : "Close"}
          onClose={close}
          actions={
            <>
              {(["accept", "decline"] as const).map((action) => (
                <Button
                  key={action}
                  variant={action === "accept" ? "primary" : "outline"}
                  label={
                    action === "accept"
                      ? es
                        ? "Unirme a la plantilla"
                        : "Join roster"
                      : es
                        ? "Rechazar invitación"
                        : "Decline invitation"
                  }
                  accessibilityLabel={
                    action === "accept" ? (es ? "Aceptar" : "Accept") : es ? "Rechazar" : "Decline"
                  }
                  disabled={mutation.isPending}
                  loading={mutation.isPending && mutation.variables.action === action}
                  onPress={() => mutation.mutate({ id: item.invitationId, action })}
                />
              ))}
              <Button
                variant="ghost"
                disabled={mutation.isPending}
                label={es ? "Volver" : "Back"}
                onPress={close}
              />
            </>
          }
        >
          <View style={{ alignItems: "center" }}>
            <ClubMark club={{ name: item.teamName, imageUrl: item.crestUrl }} size={56} />
          </View>
          <Text role="page" accessibilityRole="header" style={{ textAlign: "center" }}>
            {es ? "¿Te unes a " + item.teamName + "?" : "Join " + item.teamName + "?"}
          </Text>
          {item.clubName !== item.teamName ? <Text>{item.clubName}</Text> : null}
          <Text
            color="muted-foreground"
            role="description"
            style={{
              textAlign: "center",
              marginTop: item.clubName === item.teamName ? -12 : 0,
            }}
          >
            {item.invitedBy.displayName}
            {es ? " te invita a jugar" : " invited you to play"}
            {item.recipientIdentifier
              ? (es ? " como " : " as ") + item.recipientIdentifier
              : ""}.{" "}
            {[
              competitionName(item),
              roles[item.role],
              (es ? "Vence el " : "Expires ") + date.format(new Date(item.expiresAt)),
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
          {item.message ? <Text>{item.message}</Text> : null}
          {mutation.isError ? (
            <Text color="danger" accessibilityRole="alert">
              {es ? "No se pudo responder. Inténtalo de nuevo." : "Couldn't respond. Try again."}
            </Text>
          ) : null}
        </Dialog>
      ) : null}
    </>
  );
}
