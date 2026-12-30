import { buildEntryInvitationShareUrl } from "@futrob/sdk";
import { Linking, Pressable, View } from "react-native";
import { WEB_ORIGIN } from "@/config/env";
import { useState } from "react";
import { usePathname, useRouter } from "expo-router";
import { rosterInvitationLinkRoute } from "@/modules/identity/invitation-routes";
import { nativeRoute } from "@/modules/identity/native-route";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { Button, Dialog, Input, Text, Icon } from "@/ui";
import { Illustration, StadiumBackdrop } from "@/ui/player-art";

type InvitationKind = "roster" | "competition";

function invitationTarget(value: string, kind: InvitationKind) {
  const valid = /^[a-zA-Z0-9_-]+$/;
  if (valid.test(value)) return { kind, token: value };
  for (const [prefix, linkKind] of [
    ["/roster-invitations/accept/", "roster"],
    ["/entry-invitations/link/", "competition"],
  ] as const) {
    const base = [WEB_ORIGIN + prefix, "futrob:/" + prefix, prefix].find((part) =>
      value.startsWith(part),
    );
    if (!base) continue;
    const token = value.slice(base.length).split(/[?#]/)[0];
    if (token && valid.test(token)) return { kind: linkKind, token };
  }
  return undefined;
}

export function InvitationCode({
  label,
  kind = "roster",
}: {
  label?: string;
  kind?: InvitationKind;
}) {
  const competition = kind === "competition";
  const [linkFailed, setLinkFailed] = useState(false);
  const { language, t } = useMobileCopy();
  const es = language === "es";
  const router = useRouter();
  const pathname = usePathname();
  const [pasteError, setPasteError] = useState(false);
  const [pasting, setPasting] = useState(false);
  async function paste() {
    setLinkFailed(false);
    setPasting(true);
    try {
      const clipboard = await import("expo-clipboard");
      const text = (await clipboard.getStringAsync()).trim();
      if (!invitationTarget(text, kind)) {
        setPasteError(true);
        return;
      }
      setPasteError(false);
      setCode((current) => (current === null ? null : text));
    } catch {
      setPasteError(true);
    } finally {
      setPasting(false);
    }
  }
  const [code, setCode] = useState<string | null>(null);
  const [review, setReview] = useState(false);
  const close = () => {
    setReview(false);
    setCode(null);
  };
  const title = es ? "Tengo un código de equipo" : "I have a team code";
  const target = invitationTarget(code?.trim() ?? "", kind);
  return (
    <>
      <Button
        label={label ?? title}
        variant="outline"
        onPress={() => {
          setPasteError(false);
          setLinkFailed(false);
          setCode("");
        }}
      />
      <Dialog
        fullScreen
        background={<StadiumBackdrop />}
        header={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={es ? "Cerrar" : "Close"}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 16,
              marginLeft: -8,
              minHeight: 44,
              paddingBottom: 4,
            }}
            onPress={close}
          >
            <Icon name="back" color="foreground" size={23} />
            <Text role="title">{es ? "Invitaciones" : "Invitations"}</Text>
          </Pressable>
        }
        open={code !== null}
        title={
          review
            ? es
              ? "Revisar invitación"
              : "Review invitation"
            : es
              ? "Canjear código"
              : "Redeem code"
        }
        closeLabel={es ? "Cerrar" : "Close"}
        onClose={close}
        actions={
          <>
            <Button
              label={
                review
                  ? es
                    ? "Aceptar invitación"
                    : "Accept invitation"
                  : es
                    ? "Revisar invitación"
                    : "Review invitation"
              }
              disabled={pasting || (!competition && !target)}
              onPress={() => {
                if (!target) return setPasteError(true);
                if (target.kind === "competition") {
                  setLinkFailed(false);
                  void Linking.openURL(
                    buildEntryInvitationShareUrl(WEB_ORIGIN, target.token),
                  ).catch(() => setLinkFailed(true));
                  return;
                }
                if (!review) return setReview(true);
                close();
                router.push(nativeRoute(rosterInvitationLinkRoute(target.token)));
              }}
            />
            <Button
              label={review ? t("back") : es ? "Cancelar" : "Cancel"}
              variant="ghost"
              onPress={() => (review ? setReview(false) : close())}
            />
          </>
        }
      >
        <View style={{ marginTop: 8, marginBottom: 3 }}>
          <Illustration name="invitation" size={122} />
        </View>
        <Text role="page">
          {review
            ? es
              ? "Revisar invitación"
              : "Review invitation"
            : es
              ? "Canjear código"
              : "Redeem code"}
        </Text>
        {!review ? (
          <>
            <Text
              role="description"
              color="muted-foreground"
              style={{ marginTop: -11, marginBottom: 4 }}
            >
              {competition
                ? es
                  ? "Pega el enlace o el código que recibiste para acceder a la competición."
                  : "Paste the link or code you received to access the competition."
                : es
                  ? "Pega el enlace o el código que recibiste para unirte al equipo."
                  : "Paste your invitation link or code to join the team."}
            </Text>
            <Input
              icon="ticket"
              editable={!pasting}
              trailing={
                <Pressable
                  accessibilityRole="button"
                  disabled={pasting}
                  onPress={() => void paste()}
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    alignItems: "flex-end",
                    justifyContent: "center",
                  }}
                >
                  <Text role="link" color="primary">
                    {es ? "Pegar" : "Paste"}
                  </Text>
                </Pressable>
              }
              placeholder={es ? "Escribe el código" : "Enter the code"}
              label={es ? "Código o enlace" : "Code or link"}
              autoCorrect={false}
              error={
                linkFailed
                  ? es
                    ? "No se pudo abrir la invitación."
                    : "Could not open the invitation."
                  : pasteError || (code?.trim() && !target)
                    ? es
                      ? "Comprueba el código o enlace de Futrob."
                      : "Check your Futrob code or link."
                    : null
              }
              autoCapitalize="none"
              value={code ?? ""}
              onChangeText={(value) => {
                setLinkFailed(false);
                setCode(value);
                setPasteError(false);
              }}
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                close();
                if (pathname !== "/player/invitations")
                  router.push(nativeRoute("/player/invitations"));
              }}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                minHeight: 44,
                marginTop: -9,
              }}
            >
              <Text role="link" color="primary">
                {es ? "Tengo una invitación de plantilla" : "I have a roster invitation"}
              </Text>
              <Icon name="chevron-right" color="primary" size={16} />
            </Pressable>
          </>
        ) : (
          <>
            <Text role="title">{es ? "Invitación de plantilla" : "Roster invitation"}</Text>
            <Text color="muted-foreground">
              {es
                ? "Al aceptar te unirás a la plantilla del equipo que te invitó."
                : "Accept to join the roster of the team that invited you."}
            </Text>
          </>
        )}
      </Dialog>
    </>
  );
}
