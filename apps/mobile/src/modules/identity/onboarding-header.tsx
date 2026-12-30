import { View } from "react-native";
import type { OnboardingStepDto } from "@futrob/api-contracts";
import { theme } from "@/theme/theme";
import { Text } from "@/ui";
import { Illustration } from "@/ui/player-art";
import { useMobileCopy, type MobileCopyKey } from "./mobile-copy.ts";
import { stepsForPath } from "./onboarding-flow.ts";
import { BrandBar } from "./player-welcome";

export const ONBOARDING_STEP_LABELS = {
  intention: "intention",
  organization: "organization",
  invitation: "invitation",
  "game-account": "account",
  club: "club",
  review: "review",
} as const satisfies Record<OnboardingStepDto, MobileCopyKey>;

const PLAYER_STEPS = stepsForPath("player");

const STEP_ART = {
  intention: { name: "registration", size: 106 },
  organization: { name: "registration", size: 106 },
  invitation: { name: "invitation", size: 106 },
  "game-account": { name: "shirt", size: 106 },
  club: { name: "team", size: 94 },
  review: { name: "registration", size: 128 },
} as const satisfies Record<OnboardingStepDto, React.ComponentProps<typeof Illustration>>;

/** Brand, way back and step title; the player path also shows how far along it is. */
export function OnboardingHeader({
  step,
  playerPath,
  onBack,
}: {
  step: OnboardingStepDto;
  playerPath: boolean;
  onBack: (() => void) | undefined;
}) {
  const { language, t } = useMobileCopy();
  const es = language === "es";
  const progress = playerPath && step !== "intention" ? PLAYER_STEPS.indexOf(step) : undefined;
  const title =
    step === "game-account"
      ? es
        ? "¿Cómo apareces en EA?"
        : "What's your EA ID?"
      : step === "club"
        ? es
          ? "¿En qué club juegas?"
          : "Which club do you play for?"
        : t(ONBOARDING_STEP_LABELS[step]);
  return (
    <View style={{ gap: theme.spacing[3] }}>
      <BrandBar step={progress} back={onBack} />
      {progress !== undefined ? (
        <View
          style={{
            flexDirection: "row",
            gap: 6,
            marginTop: theme.spacing[1],
            marginBottom: theme.spacing[2],
          }}
        >
          {PLAYER_STEPS.slice(1).map((id, index) => (
            <View
              key={id}
              style={{
                flex: 1,
                height: 3,
                borderRadius: theme.corner.full,
                backgroundColor: index < progress ? theme.colors.primary : theme.colors.border,
              }}
            />
          ))}
        </View>
      ) : null}
      <Illustration {...STEP_ART[step]} />
      <Text
        role="page"
        style={{ marginTop: theme.spacing[2], marginBottom: -theme.spacing[1] }}
        accessibilityRole="header"
      >
        {title}
      </Text>
    </View>
  );
}
