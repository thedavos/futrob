import type { GetPublicResultResponse } from "@futrob/api-contracts";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  applyStyles,
  Button,
  PageHeaderTitle,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  typography,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { PortalStandaloneFrame } from "./public-portal-organization.tsx";
import { resultSummary } from "./result-summary.ts";
import { styles } from "./result-share-dialog.styles.ts";
import {
  graphicUnavailable,
  graphicErrorText,
  useResultGraphic,
  type GraphicProps,
} from "./use-result-graphic.ts";

type Props = GraphicProps & { readonly result: GetPublicResultResponse["result"] };
function PreviewImage({ portalRef, result, format }: Props) {
  const { t } = useI18n();
  const query = useResultGraphic({ portalRef, result, format });
  if (query.isError) {
    const denied = graphicUnavailable(query.error);
    return (
      <div role="alert" {...applyStyles(typography.body, styles.message)}>
        {denied ? t("portal.resultShare.graphicUnavailable") : graphicErrorText(query.error, t)}
        {!denied && (
          <Button variant="outline" onClick={() => void query.refetch()}>
            {t("common.retry")}
          </Button>
        )}
      </div>
    );
  }
  if (query.isPending || query.isFetching)
    return (
      <div role="status" {...applyStyles(typography.body, styles.message)}>
        <Skeleton className={styles.placeholder} />
        {t("portal.resultShare.loading")}
      </div>
    );
  const bytes = query.data;
  return (
    <img
      alt={resultSummary(result, t) + " · Futrob · " + result.url}
      data-outline="none"
      {...applyStyles(styles.artwork, styles.png, format === "story" && styles.storyPng)}
      ref={(image) => {
        if (!image) return;
        const url = URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
        image.src = url;
        return () => URL.revokeObjectURL(url);
      }}
    />
  );
}

/** Direct review URL only. The calendar and its share controls are separate. */
export function ResultGraphicPreview(props: Props) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const params = { ...props.portalRef, resultRef: props.result.ref };
  const to = "/$organizationSlug/$competitionKey/results/$resultRef";
  return (
    <PortalStandaloneFrame>
      <div {...applyStyles(styles.previewPage)}>
        <PageHeaderTitle>{t("portal.resultShare.graphicPreview")}</PageHeaderTitle>
        <Tabs
          value={props.format}
          variant="pills"
          onValueChange={(preview) => {
            if (preview === "feed" || preview === "story")
              void navigate({ to, params, search: { preview }, replace: true, resetScroll: false });
          }}
        >
          <TabsList
            className={styles.formats}
            aria-label={t("portal.resultShare.format")}
            activateOnFocus
          >
            <TabsTrigger value="feed">{t("portal.resultShare.feed")} · 4:5</TabsTrigger>
            <TabsTrigger value="story">{t("portal.resultShare.story")} · 9:16</TabsTrigger>
          </TabsList>
          {(["feed", "story"] as const).map((format) => (
            <TabsContent key={format} value={format} className={styles.panel}>
              <PreviewImage {...props} format={format} />
            </TabsContent>
          ))}
        </Tabs>
        <Button render={<Link to={to} params={params} search={{}} />} role="link" variant="outline">
          {t("portal.resultShare.viewResult")}
        </Button>
      </div>
    </PortalStandaloneFrame>
  );
}
