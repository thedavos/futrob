import type { ReactNode } from "react";
import {
  DownloadSimpleIcon,
  ImageIcon,
  LinkSimpleIcon,
  ShareNetworkIcon,
  CopyIcon,
} from "@phosphor-icons/react";
import {
  Input,
  Textarea,
  AdaptiveDialogBody,
  AdaptiveDialogClose,
  AdaptiveDialogDescription,
  AdaptiveDialogFooter,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
  applyStyles,
  Button,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  typography,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { styles } from "./result-share-dialog.styles.ts";

export type ShareTopic =
  | "roundShare"
  | "resultShare"
  | "fixtureShare"
  | "standingsShare"
  | "championShare";
type Format = "feed" | "story";

export function ShareMessage({
  errorText,
  loading,
  retry,
  unavailableText,
}: {
  readonly errorText?: string;
  readonly loading?: boolean;
  readonly unavailableText?: string;
  readonly retry?: (() => void) | undefined;
}) {
  const { t } = useI18n();
  return loading ? (
    <div role="status" {...applyStyles(typography.body, styles.message)}>
      <Skeleton className={styles.placeholder} />
      {t("portal.resultShare.loading")}
    </div>
  ) : (
    <div role="alert" {...applyStyles(typography.body, styles.message)}>
      {retry
        ? (errorText ?? t("portal.resultShare.error"))
        : (unavailableText ?? t("portal.resultShare.unavailable"))}
      {retry ? (
        <Button variant="outline" onClick={retry}>
          {t("common.retry")}
        </Button>
      ) : (
        <AdaptiveDialogClose render={<Button variant="outline" />}>
          {t("common.close")}
        </AdaptiveDialogClose>
      )}
    </div>
  );
}

export function SharePanel({
  title,
  notice,
  format = "feed",
  onFormatChange,
  artwork,
  pages,
  message,
  actions,
}: {
  readonly title: string;
  readonly notice?: string | undefined;
  readonly format?: Format;
  readonly onFormatChange?: (value: Format) => void;
  readonly artwork?: ReactNode;
  readonly pages?: ReactNode;
  readonly message?: ReactNode;
  readonly actions?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <>
      <AdaptiveDialogHeader>
        <AdaptiveDialogTitle>{title}</AdaptiveDialogTitle>
        {notice && (
          <AdaptiveDialogDescription className={styles.description} aria-live="polite">
            {notice}
          </AdaptiveDialogDescription>
        )}
      </AdaptiveDialogHeader>
      <div {...applyStyles(styles.shareSections)}>
        <AdaptiveDialogBody className={styles.body}>
          {artwork ? (
            <Tabs
              value={format}
              onValueChange={(value) => {
                if (value === "story" || value === "feed") onFormatChange?.(value);
              }}
              variant="pills"
            >
              <TabsList
                className={styles.formats}
                aria-label={t("portal.resultShare.format")}
                activateOnFocus
              >
                <TabsTrigger className={styles.formatOption} value="feed">
                  {t("portal.resultShare.feed")} · 4:5
                </TabsTrigger>
                <TabsTrigger className={styles.formatOption} value="story">
                  {t("portal.resultShare.story")} · 9:16
                </TabsTrigger>
              </TabsList>
              {pages}
              {(["feed", "story"] as const).map((tab) => (
                <TabsContent key={tab} value={tab} className={styles.panel}>
                  {tab === format ? artwork : null}
                </TabsContent>
              ))}
            </Tabs>
          ) : (
            message
          )}
        </AdaptiveDialogBody>
        {/* Keep the footer mounted while paging so Base UI keeps it inert behind the viewer. */}
        {(pages || actions) && (
          <AdaptiveDialogFooter className={actions ? styles.actions : styles.hiddenActions}>
            {actions}
          </AdaptiveDialogFooter>
        )}
      </div>
    </>
  );
}

export function selectManualText(field: HTMLTextAreaElement | HTMLInputElement | null) {
  if (!field) return;
  field.focus();
  field.select();
}

export function ManualCaption({
  caption,
  fieldRef = selectManualText,
}: {
  readonly caption: string;
  readonly fieldRef?: typeof selectManualText;
}) {
  const { t } = useI18n();
  return (
    <Textarea
      className={styles.caption}
      lang={t.locale}
      aria-label={t("portal.resultShare.manualCaption")}
      ref={fieldRef}
      readOnly
      rows={3}
      value={caption}
      onFocus={(event) => event.currentTarget.select()}
    />
  );
}

export function ShareActions({
  onShare,
  onDownload,
  onCopy,
  onCopyImage,
  onCopyCaption,
  manualCaption,
  manualFieldRef = selectManualText,
  busy,
  manualLink,
  topic = "resultShare",
}: {
  readonly onShare?: (() => void) | undefined;
  readonly onDownload?: (() => void) | undefined;
  readonly onCopy: () => void;
  readonly onCopyImage?: (() => void) | undefined;
  readonly onCopyCaption?: (() => void) | undefined;
  readonly manualFieldRef?: typeof selectManualText;
  readonly manualCaption?: string | undefined;
  readonly busy?: boolean;
  readonly manualLink?: string | undefined;
  readonly topic?: ShareTopic;
}) {
  const { t } = useI18n();
  return (
    <>
      {manualCaption && <ManualCaption caption={manualCaption} fieldRef={manualFieldRef} />}
      {manualLink && (
        <Input
          className={styles.share}
          aria-label={t(`portal.${topic}.manual`)}
          readOnly
          ref={manualFieldRef}
          value={manualLink}
          onFocus={(event) => event.currentTarget.select()}
        />
      )}
      {onShare && (
        <Button
          className={onCopyCaption ? styles.action : styles.share}
          disabled={busy}
          focusableWhenDisabled
          onClick={onShare}
        >
          <ShareNetworkIcon aria-hidden="true" />
          {t("portal.resultShare.share")}
        </Button>
      )}
      {onDownload && (
        <Button
          className={onCopyCaption && !onShare && !onCopyImage ? styles.share : styles.action}
          variant={onShare ? "outline" : "default"}
          onClick={onDownload}
        >
          <DownloadSimpleIcon aria-hidden="true" />
          {t("portal.resultShare.download")}
        </Button>
      )}
      {onCopyImage && (
        <Button
          className={styles.action}
          variant="outline"
          disabled={busy}
          focusableWhenDisabled
          onClick={onCopyImage}
        >
          <ImageIcon aria-hidden="true" />
          {t("portal.resultShare.copyImage")}
        </Button>
      )}
      {onCopyCaption && (
        <Button
          className={styles.action}
          variant="outline"
          disabled={!!onCopyImage && busy}
          onClick={onCopyCaption}
        >
          <CopyIcon aria-hidden="true" />
          {t("portal.resultShare.copyCaption")}
        </Button>
      )}
      <Button
        className={!onDownload ? styles.share : styles.action}
        variant="outline"
        disabled={!!onCopyImage && busy}
        onClick={onCopy}
      >
        <LinkSimpleIcon aria-hidden="true" />
        {t("portal.resultShare.copy")}
      </Button>
    </>
  );
}
