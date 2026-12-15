import { useCallback, useRef, useState, type ReactNode, type RefObject } from "react";
import { ArrowsOutSimpleIcon } from "@phosphor-icons/react";
import {
  AdaptiveDialog,
  AdaptiveDialogBody,
  AdaptiveDialogContent,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
  AdaptiveDialogTrigger,
  applyStyles,
  Button,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { styles } from "./result-share-dialog.styles.ts";

export type ArchivePreview = {
  readonly preview: Uint8Array<ArrayBuffer>;
  readonly supportsFiles: boolean;
  readonly checking: boolean;
};

export type SharePages = {
  readonly version: string;
  readonly hasPoster: boolean;
  readonly picker: ReactNode;
  readonly tableActions: (preview: ArchivePreview) => ReactNode;
  readonly pickerRef: RefObject<HTMLButtonElement | null>;
  readonly navigation: ReactNode;
};

type ImageProps = {
  readonly alt: string;
  readonly urlRef: RefObject<string | null>;
};

export function ShareImageViewer({
  children,
  pages,
  fallback,
  ...image
}: ImageProps & {
  readonly children: ReactNode;
  readonly pages?: SharePages | undefined;
  readonly fallback?: ReactNode;
}) {
  const { t } = useI18n();
  const label = t("portal.resultShare.enlarge");
  const trigger = useRef<HTMLButtonElement>(null);
  if (fallback && !pages) return fallback;
  return (
    <AdaptiveDialog>
      {fallback ?? (
        <div {...applyStyles(styles.thumbnail)}>
          {children}
          <AdaptiveDialogTrigger
            ref={trigger}
            aria-label={label}
            title={label}
            {...applyStyles(styles.enlarge)}
          >
            <span {...applyStyles(styles.enlargeBadge)}>
              <ArrowsOutSimpleIcon aria-hidden="true" size={16} />
            </span>
          </AdaptiveDialogTrigger>
        </div>
      )}
      <AdaptiveDialogContent
        className={[styles.viewer, !!pages && styles.pagedViewer]}
        closeLabel={t("common.close")}
        finalFocus={pages ? () => trigger.current ?? pages.pickerRef.current : true}
      >
        {fallback ? (
          <>
            <AdaptiveDialogHeader className={styles.viewerHeader}>
              <AdaptiveDialogTitle>{t("portal.resultShare.expanded")}</AdaptiveDialogTitle>
            </AdaptiveDialogHeader>
            <AdaptiveDialogBody className={styles.viewerBody}>{fallback}</AdaptiveDialogBody>
          </>
        ) : (
          <ExpandedImage key={pages?.version} {...image} />
        )}
        {pages?.navigation}
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}

function ExpandedImage({ alt, urlRef }: ImageProps) {
  const { t, locale } = useI18n();
  const viewport = useRef<HTMLDivElement>(null);
  const [actualSize, setActualSize] = useState(false);
  const center = useRef<number | null>(null);

  function toggleSize() {
    const body = viewport.current;
    if (body && body.scrollHeight) {
      center.current = (body.scrollTop + body.clientHeight / 2) / body.scrollHeight;
    }
    setActualSize(!actualSize);
  }

  // Keep the same part of the score or table in view when the image changes size.
  const positionImage = useCallback(
    (image: HTMLImageElement | null) => {
      if (!image) return;
      if (!image.src && urlRef.current) image.src = urlRef.current;
      const body = viewport.current;
      if (!body || center.current === null) return;
      body.scrollLeft = actualSize ? (body.scrollWidth - body.clientWidth) / 2 : 0;
      body.scrollTop = center.current * body.scrollHeight - body.clientHeight / 2;
      center.current = null;
    },
    [actualSize, urlRef],
  );
  const title = t("portal.resultShare.expanded");
  return (
    <>
      <AdaptiveDialogHeader className={styles.viewerHeader}>
        <AdaptiveDialogTitle>{title}</AdaptiveDialogTitle>
        <Button variant="ghost" className={styles.action} onClick={toggleSize}>
          {t(actualSize ? "portal.resultShare.fitWidth" : "portal.resultShare.actualSize")}
        </Button>
      </AdaptiveDialogHeader>
      <AdaptiveDialogBody
        ref={viewport}
        className={styles.viewerBody}
        role="region"
        aria-label={title}
        tabIndex={0}
      >
        <img
          alt={alt}
          lang={locale}
          data-outline="none"
          ref={positionImage}
          {...applyStyles(styles.png, actualSize && styles.actualSize)}
        />
      </AdaptiveDialogBody>
    </>
  );
}
