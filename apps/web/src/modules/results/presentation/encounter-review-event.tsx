import { useState, type ReactNode } from "react";
import type { OfficialSelectionActionDto } from "@futrob/api-contracts";
import {
  CaretUpIcon,
  CaretDownIcon,
  CheckCircleIcon,
  ClockCounterClockwiseIcon,
  FileTextIcon,
  ProhibitIcon,
  ScalesIcon,
  SealCheckIcon,
} from "@phosphor-icons/react";
import { applyStyles, Caption, typography } from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { review } from "./encounter-review.styles.ts";

function eventMarker(type: OfficialSelectionActionDto["type"]) {
  switch (type) {
    case "approved":
    case "administrative_result_approved":
    case "dispute_resolved_approved":
      return { Icon: SealCheckIcon, tone: review.positive };
    case "confirmed":
      return { Icon: CheckCircleIcon };
    case "voided":
    case "rejected":
      return { Icon: ProhibitIcon, tone: review.danger };
    case "dispute_opened":
    case "review_started":
    case "integrity_review_required":
    case "legacy_review_required":
      return { Icon: ScalesIcon, tone: review.pending };
    case "proposed":
    case "alternative_proposed":
      return { Icon: FileTextIcon };
    case "confirmation_expired":
    case "reference_reuse_rejected":
    case "returned_to_selection":
      return { Icon: ClockCounterClockwiseIcon };
  }
}

/** History only refers to the proposal identified by that action, never the latest draft. */
export function ReviewEvent({
  action,
  last,
  children,
  meta,
  t,
}: {
  readonly action: OfficialSelectionActionDto;
  readonly last: boolean;
  readonly children: ReactNode;
  readonly meta: ReactNode;
  readonly t: Translator;
}) {
  const [open, setOpen] = useState(false);
  const { Icon, tone } = eventMarker(action.type);
  const Caret = open ? CaretUpIcon : CaretDownIcon;
  return (
    <li {...applyStyles(!last && review.event)}>
      <button
        type="button"
        {...applyStyles(review.toggle, review.historyButton)}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span {...applyStyles(review.marker, tone)}>
          <Icon size={15} aria-hidden />
        </span>
        <span {...applyStyles(review.body)}>
          <span {...applyStyles(review.eventName)}>
            {t(`encounter.selection.history.action.${action.type}`)}
          </span>
          <span {...applyStyles(typography.caption, review.muted)}>{meta}</span>
        </span>
        <Caret size={14} aria-hidden {...applyStyles(review.expand, review.eventArrow)} />
      </button>
      {open && (
        <div {...applyStyles(review.details, review.eventBody)}>
          {children}
          <Caption>
            {t("encounter.selection.version", { version: action.versionAfter })}
            {action.toStatus && " · " + t(`encounter.selection.status.${action.toStatus}`)}
          </Caption>
        </div>
      )}
    </li>
  );
}
