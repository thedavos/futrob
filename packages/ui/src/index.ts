/**
 * Public UI exports.
 * Primitives live under `src/components` (shadcn / Base UI). Compose business UI in apps/web.
 */

export { Logo } from "./logo";
export type { LogoProps } from "./logo";

export { ActionBar, ActionBarEnd, ActionBarStart } from "./components/action-bar";
export {
  AdaptiveDialog,
  AdaptiveDialogBody,
  AdaptiveDialogClose,
  AdaptiveDialogContent,
  AdaptiveDialogDescription,
  AdaptiveDialogFooter,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
  AdaptiveDialogTrigger,
} from "./components/adaptive-dialog";
export type { AdaptiveDialogContentProps } from "./components/adaptive-dialog";
export { Alert, AlertDescription, AlertTitle } from "./components/alert";
export type { AlertElevation, AlertVariant } from "./components/alert";
export {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "./components/alert-dialog";
export { Badge, badgeVariants } from "./components/badge";
export { Avatar, AvatarFallback, AvatarImage } from "./components/avatar";
export {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "./components/card";
export type { CardProps, CardVariant } from "./components/card";
export {
  ChoiceGroup,
  ChoiceGroupIndicator,
  ChoiceGroupItem,
  choiceGroupItemVariants,
} from "./components/choice-group";
export type { ChoiceGroupItemProps } from "./components/choice-group";
export {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "./components/breadcrumb";
export { Button, buttonVariants } from "./components/button";
export type { ButtonProps } from "./components/button";
export { ButtonIcon } from "./components/button-icon";
export { Checkbox } from "./components/checkbox";
export { Collapsible, CollapsibleContent, CollapsibleTrigger } from "./components/collapsible";
export {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuActionsTrigger,
  DropdownMenuTrigger,
} from "./components/dropdown-menu";
export {
  Dialog,
  DialogBackdrop,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./components/dialog";
export type { DialogContentProps } from "./components/dialog";
export {
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateFooter,
  EmptyStateIcon,
  EmptyStateTitle,
} from "./components/empty-state";
export type { EmptyStateProps } from "./components/empty-state";
export { Field, FieldDescription, FieldError, FieldLabel, FieldValidity } from "./components/field";
export type { FieldActions } from "./components/field";
export { Form } from "./components/form";
export type { FormErrors, FormProps } from "./components/form";
export { readFormString, type FormFieldValue } from "./lib/read-form-string";
export { hasBrowserWindow } from "./lib/browser-runtime";
export { Input } from "./components/input";
export type { InputProps } from "./components/input";
export { InputWithIcon } from "./components/input-with-icon";
export type { InputWithIconProps } from "./components/input-with-icon";
export { Body } from "./components/body";
export type { BodyElement, BodyProps, BodySize } from "./components/body";
export { Caption } from "./components/caption";
export type { CaptionElement, CaptionProps } from "./components/caption";
export { Display } from "./components/display";
export type { DisplayLevel, DisplayProps } from "./components/display";
export { Eyebrow } from "./components/eyebrow";
export type { EyebrowElement, EyebrowProps } from "./components/eyebrow";
export { Heading } from "./components/heading";
export type { HeadingLevel, HeadingProps } from "./components/heading";
export { Label } from "./components/label";
export type { LabelProps } from "./components/label";
export { LeadCard } from "./components/lead-card";
export type { LeadCardProps, LeadCardTone } from "./components/lead-card";
export { MetaItem, MetaList, MetaTerm, MetaValue } from "./components/meta-list";
export type { MetaListColumns, MetaListProps, MetaValueProps } from "./components/meta-list";
export { Score } from "./components/score";
export type { ScoreAlign, ScoreElement, ScoreProps, ScoreSize } from "./components/score";
export { SectionTitle } from "./components/section-title";
export type { SectionTitleLevel, SectionTitleProps } from "./components/section-title";
export { Subtitle } from "./components/subtitle";
export type { SubtitleElement, SubtitleProps } from "./components/subtitle";
export { Text } from "./components/text";
export type { TextElement, TextLook, TextProps } from "./components/text";
export { TextLink } from "./components/text-link";
export type { TextLinkProps, TextLinkText } from "./components/text-link";
export { MasterDetail } from "./components/master-detail";
export type { MasterDetailProps } from "./components/master-detail";
export {
  PageHeader,
  PageHeaderActions,
  PageHeaderDescription,
  PageHeaderEyebrow,
  PageHeaderTitle,
} from "./components/page-header";
export type { PageHeaderTitleSize } from "./components/page-header";
export {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "./components/popover";
export {
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
} from "./components/progress";
export { ScrollArea, ScrollAreaContent, ScrollBar } from "./components/scroll-area";
export { SearchableSelect, hasOptionSearch } from "./components/searchable-select";
export {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "./components/select";
export type { SelectTriggerProps } from "./components/select";
export { Separator } from "./components/separator";
export {
  Sheet,
  SheetBody,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  sheetVariants,
} from "./components/sheet";
export {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuLink,
  SidebarProvider,
  SidebarRail,
  sidebarMenuButtonStyles,
  sidebarMenuButtonVariants,
  useSidebar,
} from "./components/sidebar";
export { Skeleton, LoadingPass, LoadingIndicator } from "./components/skeleton";
export { Stat, StatGroup, StatHint, StatLabel, StatValue } from "./components/stat";
export type { StatGroupLayout, StatGroupProps, StatProps, StatValueProps } from "./components/stat";
export { Stepper } from "./components/stepper";
export type { StepperStep } from "./components/stepper";
export { Switch } from "./components/switch";
export {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableEmpty,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "./components/table";
export type { TableAlign, TableCellProps, TableHeadProps, TableProps } from "./components/table";
export {
  Tabs,
  TabsContent,
  TabsCount,
  TabsIndicator,
  TabsList,
  TabsTrigger,
} from "./components/tabs";
export type { TabsProps, TabsVariant } from "./components/tabs";
export { Textarea } from "./components/textarea";
export { ToastProvider, useToast } from "./components/toast";
export type { ToastAction, ToastOptions, ToastVariant } from "./components/toast";
export type { TextareaProps } from "./components/textarea";
export {
  InfoTooltip,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "./components/tooltip";
export { useCopyToClipboard } from "./hooks/use-copy-to-clipboard";
export { useExternalSync } from "./hooks/use-external-sync";
export { useObjectUrl } from "./hooks/use-object-url";
export type { Icon, IconProps, IconWeight } from "./lib/icon";
export { FUTROB_ICON_CATALOG } from "./icons/catalog";
export type { FutrobIconEntry } from "./icons/catalog";
export { applyProps, applyStyles } from "./styles/apply";
export type { HostClassName, StyleXStyles } from "./styles/apply";
export { typography } from "./styles/typography";
export type { TextTone } from "./styles/typography";
export type { TextAlign } from "./styles/text-align";
export type { TextWeight } from "./styles/text-weight";
export { elevation } from "./styles/elevation";
export { animatePageEntry, motion } from "./styles/motion";
export { vis } from "./styles/sr-only";
