import { useState } from "react";
import { Share, View } from "react-native";
import { isUnauthorized } from "@/modules/api/futrob-client";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { theme } from "@/theme/theme";
import { Button, Dialog, Input, List, ListItem, ListSection, Text } from "@/ui";
import { teamOrganizationCopy } from "./team-organization-copy";

/** The system share sheet; the link is also visible on screen when sharing is unavailable. */
function shareInvitation(message: string, url: string) {
  void Share.share({ message, url }).catch(() => undefined);
}

export function InvitationDialog<Role extends string>({
  title,
  description,
  roles,
  initialRole,
  labels,
  hints,
  invitation,
  message,
  pending,
  error,
  errorMessage,
  onCreate,
  onClose,
}: {
  title: string;
  description: string;
  roles: readonly Role[];
  initialRole: Role;
  labels: Readonly<Record<Role, string>>;
  hints?: Readonly<Record<Role, string>>;
  invitation?: { url: string; expiresAt: string };
  message: (url: string) => string;
  pending: boolean;
  error: Error | null;
  errorMessage?: string;
  onCreate: (role: Role) => void;
  onClose: () => void;
}) {
  const { language } = useMobileCopy();
  const copy = teamOrganizationCopy(language);
  const [role, setRole] = useState(initialRole);
  const url = invitation?.url;
  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      description={description}
      closeLabel={copy.close}
      actions={
        url ? (
          <Button label={copy.team.share} onPress={() => shareInvitation(message(url), url)} />
        ) : (
          <Button label={copy.team.createLink} loading={pending} onPress={() => onCreate(role)} />
        )
      }
    >
      {url && invitation ? (
        <View style={{ gap: theme.spacing[2] }}>
          <Text role="caption" color="muted-foreground">
            {`${copy.team.inviteCreated} ${new Intl.DateTimeFormat(language, {
              dateStyle: "medium",
            }).format(new Date(invitation.expiresAt))}`}
          </Text>
          <Input label={copy.team.inviteLink} value={url} editable={false} selectTextOnFocus />
        </View>
      ) : roles.length > 1 ? (
        <ListSection title={copy.team.inviteRole}>
          <List label={copy.team.inviteRole}>
            {roles.map((option) => (
              <ListItem
                key={option}
                title={labels[option]}
                description={hints?.[option]}
                selected={role === option}
                disabled={pending}
                onPress={() => setRole(option)}
              />
            ))}
          </List>
        </ListSection>
      ) : null}
      {error && !isUnauthorized(error) ? (
        <Text role="caption" color="danger" accessibilityRole="alert">
          {errorMessage ?? copy.team.inviteFailed}
        </Text>
      ) : null}
    </Dialog>
  );
}
