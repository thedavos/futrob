import { isUnauthorized } from "@/modules/api/futrob-client";
import { Linking } from "react-native";
import { WEB_ORIGIN } from "@/config/env";
import { ClubMark, Illustration } from "@/ui/player-art";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { DeferredInvitationAction } from "@/modules/identity/deferred-invitation-action";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { StackFrame } from "@/modules/navigation/stack-frame";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";
import { InvitationCode } from "@/modules/team-organization/invitation-code";
import {
  Text,
  ErrorState,
  EmptyState,
  LoadingState,
  ListSection,
  List,
  ListItem,
  Tabs,
} from "@/ui";
import { RosterInvitationActions } from "./roster-invitation-actions";
import {
  useEntryInvitations,
  useRosterInvitations,
} from "@/modules/player-space/player-space-data";
import { LoginRedirect } from "@/modules/player-space/player-space-states";

export function InvitationsScreen() {
  const { language } = useMobileCopy();
  const es = language === "es";
  const title = es ? "Invitaciones" : "Invitations";
  const [tab, setTab] = useState<"pending" | "history">("pending");
  const generation = useSessionGeneration();
  const client = useQueryClient();
  const query = useRosterInvitations();
  const entries = useEntryInvitations();
  const [openFailed, setOpenFailed] = useState(false);
  if (isUnauthorized(query.error) || isUnauthorized(entries.error)) return <LoginRedirect />;
  const items = query.data?.invitations.filter(
    (item) => (item.status === "pending") === (tab === "pending"),
  );
  const competitions = entries.data?.invitations.filter(
    (item) => (item.status === "pending") === (tab === "pending"),
  );
  const empty =
    items?.length === 0 && competitions?.length === 0 ? (
      <EmptyState title={es ? "No hay invitaciones" : "No invitations"} />
    ) : null;
  const statusLabel = (status: "accepted" | "declined" | "revoked" | "expired" | "pending") =>
    es
      ? {
          pending: "Pendiente",
          accepted: "Aceptada",
          declined: "Rechazada",
          revoked: "Revocada",
          expired: "Vencida",
        }[status]
      : status;
  function openInvitation(id: string) {
    setOpenFailed(false);
    void Linking.openURL(`${WEB_ORIGIN}/entry-invitations/${encodeURIComponent(id)}`).catch(() =>
      setOpenFailed(true),
    );
  }
  function refresh() {
    void query.refetch();
    void client.invalidateQueries({ queryKey: mobileQueryKeys.playerHomeAll(generation) });
  }
  return (
    <StackFrame title={es ? "Perfil" : "Profile"} fallbackHref="/player/more">
      <Text role="page" accessibilityRole="header" style={{ top: -0.5 }}>
        {title}
      </Text>
      <Tabs
        label={title}
        value={tab}
        onChange={(value) => {
          setOpenFailed(false);
          setTab(value);
        }}
        items={[
          { id: "pending", label: es ? "Pendientes" : "Pending" },
          { id: "history", label: es ? "Historial" : "History" },
        ]}
      />
      {tab === "pending" ? <DeferredInvitationAction fallback={empty} /> : empty}
      {query.isError ? (
        <ErrorState
          title={es ? "No se pudieron cargar las invitaciones" : "Could not load invitations"}
          retrying={query.isFetching}
          retryLabel={es ? "Reintentar" : "Retry"}
          onRetry={refresh}
        />
      ) : !items?.length ? null : tab === "pending" ? (
        <RosterInvitationActions language={language} refresh={refresh} invitations={items} />
      ) : (
        <List>
          {items.map((item) => (
            <ListItem
              key={item.invitationId}
              leading={<ClubMark club={{ name: item.teamName, imageUrl: item.crestUrl }} />}
              title={item.teamName}
              description={statusLabel(item.status)}
            />
          ))}
        </List>
      )}
      {entries.isError ? (
        <ErrorState
          title={
            es
              ? "No se pudieron cargar las invitaciones de competición"
              : "Could not load competition invitations"
          }
          retrying={entries.isFetching}
          retryLabel={es ? "Reintentar" : "Retry"}
          onRetry={() => void entries.refetch()}
        />
      ) : competitions?.length ? (
        <ListSection prominent title={es ? "Competiciones" : "Competitions"}>
          <List>
            {competitions.map((item) => (
              <ListItem
                key={item.id}
                leading={<Illustration name="cup" size={44} />}
                title={item.competition.name}
                description={
                  tab === "pending"
                    ? es
                      ? "Acceso a la competición"
                      : "Competition access"
                    : statusLabel(item.status)
                }
                accessibilityHint={es ? "Se abre en Futrob web" : "Opens on Futrob web"}
                onPress={tab === "pending" ? () => openInvitation(item.id) : undefined}
              />
            ))}
          </List>
          {openFailed && (
            <Text color="danger" accessibilityRole="alert">
              {es ? "No se pudo abrir la invitación." : "Could not open the invitation."}
            </Text>
          )}
        </ListSection>
      ) : null}
      {query.isPending || entries.isPending ? <LoadingState label={title} /> : null}
      <InvitationCode kind="competition" label={es ? "Canjear código" : "Redeem code"} />
    </StackFrame>
  );
}
