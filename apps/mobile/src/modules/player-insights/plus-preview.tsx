import { storeKey } from "./player-store";
import { PlayerStoreActions } from "./player-store-actions";
import { PlayerBar } from "@/modules/navigation/context-tabs-layout";
import { theme } from "@/theme/theme";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { Button, Icon, Dialog, List, ListItem, Text } from "@/ui";
import { Avatar, Badge, Scene } from "@/ui/player-art";

/** Local examples only. Never request insights to advertise them. */
export function PlusPreview({ profile = false }: { profile?: boolean }) {
  const { language } = useMobileCopy();
  const es = language === "es";
  const returnLabel = profile
    ? es
      ? "Volver a mi perfil"
      : "Back to my profile"
    : es
      ? "Volver a mis estadísticas"
      : "Back to my stats";
  const nativeStore = Boolean(storeKey());
  const [panel, setPanel] = useState<"example" | "plans" | null>(null);
  const close = () => setPanel(null);
  return (
    <>
      {profile ? (
        <ListItem
          leading={<Icon name="bolt" size={22} />}
          accessibilityLabel={es ? "Free · Descubre Player Plus" : "Free · Discover Player Plus"}
          title="Player Plus"
          description={es ? "Ver un ejemplo" : "View a sample"}
          onPress={() => setPanel("example")}
        />
      ) : (
        <List>
          <ListItem
            leading={
              <View style={{ backgroundColor: theme.colors.accent, borderRadius: 12, padding: 10 }}>
                <Icon name="bolt" color="primary" size={20} />
              </View>
            }
            title={es ? "Descubre Player Plus" : "Discover Player Plus"}
            description={es ? "Ver un análisis de ejemplo" : "View a sample analysis"}
            onPress={() => setPanel("example")}
          />
        </List>
      )}
      {panel !== null ? (
        <Dialog
          open
          fullScreen
          key={panel}
          header={
            panel === "plans" ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={es ? "Volver" : "Back"}
                style={{
                  flexDirection: "row",
                  gap: theme.spacing[4],
                  minHeight: 44,
                  alignItems: "center",
                  paddingBottom: theme.spacing[1],
                }}
                onPress={() => setPanel("example")}
              >
                <Icon name="back" size={23} color="foreground" />
                <Text role="title">{es ? "Planes de jugador" : "Player plans"}</Text>
              </Pressable>
            ) : null
          }
          footer={
            panel === "plans" ? (
              <PlayerBar active={profile ? "more" : "statistics"} onNavigate={close} />
            ) : null
          }
          onClose={close}
          closeLabel={es ? "Cerrar" : "Close"}
          title={
            panel === "plans"
              ? es
                ? "Planes de jugador"
                : "Player plans"
              : es
                ? "Descubre Player Plus"
                : "Discover Player Plus"
          }
          actions={
            <>
              {panel === "example" ? (
                <Button
                  endIcon="arrow"
                  label={es ? "Qué incluye Player Plus" : "What's in Player Plus"}
                  onPress={() => setPanel("plans")}
                />
              ) : null}
              {panel === "plans" && nativeStore ? <PlayerStoreActions /> : null}
              <Button
                variant={panel === "plans" ? "outline" : "ghost"}
                style={panel === "plans" ? { marginBottom: theme.spacing[5] } : undefined}
                label={panel === "plans" ? returnLabel : es ? "Seguir con Free" : "Stay on Free"}
                onPress={close}
              />
            </>
          }
        >
          <View
            style={{
              gap: panel === "plans" ? theme.spacing[3] : theme.spacing[5],
              paddingTop: panel === "plans" ? 0 : theme.spacing[2],
            }}
          >
            {panel === "example" ? (
              <>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Badge plus>Player Plus</Badge>
                  <Badge>{es ? "Datos de ejemplo" : "Sample data"}</Badge>
                </View>
                <Text role="page">
                  {es ? "¿Con quién ganas más?" : "Who do you win with most?"}
                </Text>
                <Text color="muted-foreground" role="description" style={{ marginTop: -16 }}>
                  {es
                    ? "Descubre tu porcentaje de victorias y tu rating cuando juegas con cada compañero."
                    : "See your win rate and rating alongside each teammate."}
                </Text>
                <Scene>
                  <Text role="small" color="muted-foreground">
                    {es ? "Mejor pareja" : "Best pairing"}
                  </Text>
                  <Text role="heading">Vale09 + Dany7</Text>
                  <Text role="score" tabular>
                    80 %
                  </Text>
                  <Text role="strong">
                    {es ? "8 victorias en 10 partidos" : "8 wins in 10 shared matches"}
                  </Text>
                </Scene>
                <List>
                  <ListItem
                    leading={<Avatar name="Fer11" />}
                    title="Fer11"
                    description={es ? "8 partidos · Rating 8,1" : "8 matches · Rating 8.1"}
                    trailing={
                      <Text role="strong" tabular>
                        75 %
                      </Text>
                    }
                  />
                  <ListItem
                    leading={<Avatar name="Leo14" />}
                    title="Leo14"
                    description={es ? "6 partidos · Rating 7,5" : "6 matches · Rating 7.5"}
                    trailing={
                      <Text role="strong" tabular>
                        50 %
                      </Text>
                    }
                  />
                </List>
              </>
            ) : panel === "plans" ? (
              <>
                <Scene gap={11}>
                  <Badge plus>Player Plus</Badge>
                  <Text role="heading" style={{ maxWidth: 142 }}>
                    {es ? "Más allá del marcador" : "Beyond the score"}
                  </Text>
                </Scene>
                <Text role="title">{es ? "Tu plan Free" : "Your Free plan"}</Text>
                <List>
                  <ListItem
                    leading={<Icon name="verified" size={22} />}
                    size="two-line"
                    title={es ? "Partidos y estadísticas" : "Matches and stats"}
                    description={es ? "Rating, goles y asistencias" : "Rating, goals and assists"}
                  />
                  <ListItem
                    leading={<Icon name="verified" size={22} />}
                    size="compact"
                    title={es ? "Evolución, forma y atributos" : "Trends, form and attributes"}
                  />
                </List>
                <Text role="title">{es ? "Player Plus añade" : "Player Plus adds"}</Text>
                <List>
                  {(es
                    ? [
                        "Comparación y posiciones",
                        "Química con compañeros",
                        "Informe, rachas y tarjeta",
                      ]
                    : ["Comparison and positions", "Teammate chemistry", "Report, streaks and card"]
                  ).map((title, i) => (
                    <ListItem
                      leading={
                        <Icon name={i === 0 ? "trend" : i === 1 ? "team" : "id"} size={22} />
                      }
                      key={title}
                      size={i === 0 ? "two-line" : "compact"}
                      tabular
                      description={
                        i === 0
                          ? es
                            ? "Últimos 5 frente a los 5 anteriores"
                            : "Last 5 vs. previous 5"
                          : undefined
                      }
                      title={title}
                    />
                  ))}
                </List>
                {!nativeStore ? (
                  <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
                    <Icon name="info" size={18} />
                    <Text role="hint" color="muted-foreground" style={{ flex: 1 }}>
                      {es
                        ? "La suscripción se gestiona en Mis estadísticas de Futrob Web."
                        : "Manage your subscription in My statistics on Futrob Web."}
                    </Text>
                  </View>
                ) : null}
              </>
            ) : null}
          </View>
        </Dialog>
      ) : null}
    </>
  );
}
