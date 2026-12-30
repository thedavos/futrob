import { memo } from "react";
import { ArrowUpRightIcon } from "phosphor-react-native/src/icons/ArrowUpRight";
import { ArrowDownRightIcon } from "phosphor-react-native/src/icons/ArrowDownRight";
import { EqualsIcon } from "phosphor-react-native/src/icons/Equals";
import { NotepadIcon } from "phosphor-react-native/src/icons/Notepad";
import { TrendUpIcon } from "phosphor-react-native/src/icons/TrendUp";
import { ChartLineUpIcon } from "phosphor-react-native/src/icons/ChartLineUp";
import { SneakerMoveIcon } from "phosphor-react-native/src/icons/SneakerMove";
import { GameControllerIcon } from "phosphor-react-native/src/icons/GameController";
import { EyeIcon } from "phosphor-react-native/src/icons/Eye";
import { ArrowRightIcon } from "phosphor-react-native/src/icons/ArrowRight";
import { ShareNetworkIcon } from "phosphor-react-native/src/icons/ShareNetwork";
import { ArrowLeftIcon } from "phosphor-react-native/src/icons/ArrowLeft";
import { LightningIcon } from "phosphor-react-native/src/icons/Lightning";
import { InfoIcon } from "phosphor-react-native/src/icons/Info";
import { WarningIcon } from "phosphor-react-native/src/icons/Warning";
import { ArrowsClockwiseIcon } from "phosphor-react-native/src/icons/ArrowsClockwise";
import { SlidersHorizontalIcon } from "phosphor-react-native/src/icons/SlidersHorizontal";
import { ShieldCheckIcon } from "phosphor-react-native/src/icons/ShieldCheck";
import { EnvelopeSimpleIcon } from "phosphor-react-native/src/icons/EnvelopeSimple";
import { KeyIcon } from "phosphor-react-native/src/icons/Key";
import { LockSimpleIcon } from "phosphor-react-native/src/icons/LockSimple";
import { MagnifyingGlassIcon } from "phosphor-react-native/src/icons/MagnifyingGlass";
import { PencilSimpleIcon } from "phosphor-react-native/src/icons/PencilSimple";
import { TicketIcon } from "phosphor-react-native/src/icons/Ticket";
import { IdentificationCardIcon } from "phosphor-react-native/src/icons/IdentificationCard";
import { IdentificationBadgeIcon } from "phosphor-react-native/src/icons/IdentificationBadge";
import { UserIcon } from "phosphor-react-native/src/icons/User";
import { TrashIcon } from "phosphor-react-native/src/icons/Trash";
import { CheckCircleIcon } from "phosphor-react-native/src/icons/CheckCircle";
import { DevicesIcon } from "phosphor-react-native/src/icons/Devices";
import { UsersThreeIcon } from "phosphor-react-native/src/icons/UsersThree";
import { HouseIcon } from "phosphor-react-native/src/icons/House";
import { SoccerBallIcon } from "phosphor-react-native/src/icons/SoccerBall";
import { ChartBarIcon } from "phosphor-react-native/src/icons/ChartBar";
import { TrophyIcon } from "phosphor-react-native/src/icons/Trophy";
import { UserCircleIcon } from "phosphor-react-native/src/icons/UserCircle";
import { SquaresFourIcon } from "phosphor-react-native/src/icons/SquaresFour";
import { CalendarBlankIcon } from "phosphor-react-native/src/icons/CalendarBlank";
import { RankingIcon } from "phosphor-react-native/src/icons/Ranking";
import { StarIcon } from "phosphor-react-native/src/icons/Star";
import { TargetIcon } from "phosphor-react-native/src/icons/Target";
import { BellIcon } from "phosphor-react-native/src/icons/Bell";
import { CaretRightIcon } from "phosphor-react-native/src/icons/CaretRight";
import { CaretDownIcon } from "phosphor-react-native/src/icons/CaretDown";
import { CheckIcon } from "phosphor-react-native/src/icons/Check";
import { XIcon } from "phosphor-react-native/src/icons/X";
import { TranslateIcon } from "phosphor-react-native/src/icons/Translate";
import { theme, type ThemeColorName } from "@/theme/theme";

const ICONS = {
  win: ArrowUpRightIcon,
  loss: ArrowDownRightIcon,
  draw: EqualsIcon,
  report: NotepadIcon,
  growth: TrendUpIcon,
  trend: ChartLineUpIcon,
  assist: SneakerMoveIcon,
  gamepad: GameControllerIcon,
  eye: EyeIcon,
  arrow: ArrowRightIcon,
  share: ShareNetworkIcon,
  back: ArrowLeftIcon,
  bolt: LightningIcon,
  info: InfoIcon,
  warning: WarningIcon,
  refresh: ArrowsClockwiseIcon,
  filters: SlidersHorizontalIcon,
  shield: ShieldCheckIcon,
  mail: EnvelopeSimpleIcon,
  key: KeyIcon,
  lock: LockSimpleIcon,
  search: MagnifyingGlassIcon,
  edit: PencilSimpleIcon,
  ticket: TicketIcon,
  id: IdentificationBadgeIcon,
  playerCard: IdentificationCardIcon,
  person: UserIcon,
  trash: TrashIcon,
  verified: CheckCircleIcon,
  devices: DevicesIcon,
  team: UsersThreeIcon,
  home: HouseIcon,
  matches: SoccerBallIcon,
  statistics: ChartBarIcon,
  competitions: TrophyIcon,
  more: UserCircleIcon,
  overview: SquaresFourIcon,
  fixture: CalendarBlankIcon,
  standings: RankingIcon,
  star: StarIcon,
  target: TargetIcon,
  bell: BellIcon,
  "chevron-right": CaretRightIcon,
  "chevron-down": CaretDownIcon,
  check: CheckIcon,
  close: XIcon,
  language: TranslateIcon,
} as const;

export type IconName = keyof typeof ICONS;

export const Icon = memo(function Icon({
  name,
  size = 16,
  filled = false,
  color = "muted-foreground",
}: {
  name: IconName;
  filled?: boolean;
  size?: number;
  color?: ThemeColorName;
}) {
  const Glyph = ICONS[name];
  return (
    <Glyph
      size={size}
      color={theme.colors[color]}
      weight={filled ? "fill" : "regular"}
      testID=""
      style={{ pointerEvents: "none" }}
      aria-hidden
    />
  );
});
