import { ShareNetworkIcon } from "@phosphor-icons/react";
import type { GetPublicCoverResponse } from "@futrob/api-contracts";
import { AdaptiveDialog, AdaptiveDialogTrigger, AdaptiveDialogContent, Button } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { styles } from "./result-share-dialog.styles.ts";
import { coverStyles } from "./public-portal-cover.styles.ts";
import type { PortalRef } from "./public-portal-model.ts";
import { ShareGraphic } from "./result-share-dialog.tsx";
import { sharedStyles } from "./public-portal-shared.styles.ts";
import { useShareFormat } from "./use-result-graphic.ts";

type Props = {
  readonly portalRef: PortalRef;
  readonly graphic: NonNullable<GetPublicCoverResponse["championGraphic"]>;
};

export function ChampionShareButton(props: Props) {
  const { t } = useI18n();
  const title = t("portal.championShare.title");
  return (
    <AdaptiveDialog>
      <AdaptiveDialogTrigger
        render={
          <Button
            className={[coverStyles.championAction, sharedStyles.wrapLabel]}
            variant="outline"
          />
        }
        aria-label={title + " · " + props.graphic.champion.name}
      >
        <ShareNetworkIcon aria-hidden="true" />
        {title}
      </AdaptiveDialogTrigger>
      <AdaptiveDialogContent className={styles.shareDialog} closeLabel={t("common.close")}>
        <ChampionContent {...props} />
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}

function ChampionContent({ portalRef, graphic }: Props) {
  const formatOptions = useShareFormat();
  return <ShareGraphic portalRef={portalRef} result={graphic} {...formatOptions} />;
}
