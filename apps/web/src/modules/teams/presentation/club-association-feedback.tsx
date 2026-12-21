import { createContext, useContext, useState, type ReactNode } from "react";
import { useExternalSync, useToast } from "@futrob/ui";
import type { PlayerExternalClubAssociationDto } from "@futrob/api-contracts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { WorkspaceSelectionContext } from "@/shared/presentation/shell/workspace-selection-context.ts";
import { selectionAfterAssociatingClub } from "@/shared/presentation/shell/workspace-selection.ts";

const ClubFeedback = createContext<{
  readonly recentId: string | undefined;
  readonly linked: (club: PlayerExternalClubAssociationDto, alreadyLinked?: boolean) => void;
} | null>(null);

export function useClubFeedback() {
  return useContext(ClubFeedback);
}

// Keep feedback across the workspace selector's navigation without changing the active club.
export function ClubAssociationFeedback({ children }: { readonly children: ReactNode }) {
  const { t } = useI18n();
  const toast = useToast();
  const workspace = useContext(WorkspaceSelectionContext);
  const [recent, setRecent] = useState<PlayerExternalClubAssociationDto>();
  useExternalSync(() => {
    if (!recent) return;
    const timer = window.setTimeout(() => setRecent(undefined), 12000);
    return () => window.clearTimeout(timer);
  }, [recent]);

  function linked(club: PlayerExternalClubAssociationDto, alreadyLinked = false) {
    // The next profile fetch can return the most recently added club first.
    workspace?.select(selectionAfterAssociatingClub(workspace.selection));
    setRecent(alreadyLinked ? undefined : club);
    toast.show({
      id: "player-club-added",
      title: t(alreadyLinked ? "player.gameData.clubs.updated" : "player.gameData.clubs.linked"),
      description: club.externalClubName,
      variant: "success",
    });
  }

  return (
    <ClubFeedback.Provider value={{ recentId: recent?.externalClubId, linked }}>
      {children}
    </ClubFeedback.Provider>
  );
}
