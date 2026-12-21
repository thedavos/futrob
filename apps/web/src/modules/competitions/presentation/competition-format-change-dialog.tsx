"use client";

import { TreeStructureIcon } from "@phosphor-icons/react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

export function FormatChangeConfirmDialog({
  open,
  onCancel,
  onConfirm,
}: Readonly<{
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}>) {
  const { t } = useI18n();

  return (
    <AlertDialog
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onCancel();
      }}
      open={open}
    >
      <AlertDialogContent>
        <AlertDialogHeader icon={<TreeStructureIcon size={21} />} tone="danger">
          <AlertDialogTitle>{t("competitions.setup.confirmFormatChangeTitle")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("competitions.setup.confirmFormatChange")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel render={<Button dense variant="ghost" />}>
            {t("common.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} render={<Button dense variant="destructive" />}>
            {t("competitions.setup.confirmFormatChangeAction")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
