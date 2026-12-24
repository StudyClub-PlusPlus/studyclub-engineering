/**
 * @studyclub/ui — design-system.md §9 구현. 사용자 사이트 + 운영자 콘솔 공용.
 *
 * 규칙:
 * - 색·간격·라운딩은 @studyclub/design 의 semantic 토큰만 참조한다 (raw HEX 금지).
 * - Tailwind v4 는 소스를 정적 스캔하므로 클래스명을 동적으로 조립하지 않는다.
 */
export { cx } from './cx';

export { Button, IconButton } from './Button';
export type { ButtonProps, ButtonSize, ButtonVariant, ButtonState, IconButtonProps, IconButtonSize } from './Button';

export { Badge } from './Badge';
export type { BadgeProps, BadgeTone } from './Badge';

export { Card } from './Card';
export type { CardProps } from './Card';

export { FieldShell, Input, Select, Textarea } from './Field';
export type { FieldShellProps, InputProps, InputSize, SelectProps, SelectSize, TextareaProps } from './Field';

export { FilterChip } from './Chip';
export type { FilterChipProps } from './Chip';

export { Avatar } from './Avatar';
export type { AvatarProps, AvatarSize } from './Avatar';

export { StatCard, rateToneClass } from './StatCard';
export type { StatCardProps } from './StatCard';

export { CapacityBar, CAPACITY_WARN_THRESHOLD, capacityPercent, isClosingSoon } from './CapacityBar';
export type { CapacityBarProps } from './CapacityBar';

export { Checkbox } from './Checkbox';
export type { CheckboxProps } from './Checkbox';

export { Radio } from './Radio';
export type { RadioProps } from './Radio';

export { Switch } from './Switch';
export type { SwitchProps, SwitchTone } from './Switch';

export { Modal } from './Modal';
export { SelectionCount, TableActionBar } from './TableActionBar';
export type { SelectionCountProps, TableActionBarProps } from './TableActionBar';
export type { ModalProps } from './Modal';

export { EmptyState } from './EmptyState';
export type { EmptyStateProps } from './EmptyState';

export { Toaster, toast } from './Toast';
export type { Toast, ToasterProps } from './Toast';

export { StudyCard } from './StudyCard';
export type { StudyCardProps } from './StudyCard';

export { Tabs } from './Tabs';
export type { TabsProps, TabItem } from './Tabs';

export { Nav } from './Nav';
export type { NavProps, NavItem } from './Nav';

export { Segmented } from './Segmented';
export type { SegmentedProps, SegmentedOption } from './Segmented';

export { Pagination } from './Pagination';
export type { PaginationProps } from './Pagination';

export { AutoTextarea } from './AutoTextarea';
export type { AutoTextareaProps } from './AutoTextarea';

export { MarkdownLite } from './MarkdownLite';

export { HotBadge } from './HotBadge';

export { DiscordGlyph } from './DiscordGlyph';

export { StudyThumb, categoryArtUrl, categoryMeta, categoryGradient, categoryTint } from './StudyThumb';
export type { StudyThumbProps } from './StudyThumb';

export {
  IMAGE_ACCEPT,
  IMAGE_MAX_BYTES,
  IMAGE_SIZE_ERROR,
  IMAGE_TYPE_ERROR,
  imageFileProblem,
  imageUploadForm,
  useImageUpload,
} from './useImageUpload';
export type { ImagePurpose, UploadedImage, UseImageUploadOptions } from './useImageUpload';

export { ButtonLink } from './ButtonLink';
export type { ButtonLinkProps } from './ButtonLink';

export { HelpPopover } from './HelpPopover';
export type { HelpPopoverProps } from './HelpPopover';

export { DatePicker } from './DatePicker';
export type { DatePickerProps } from './DatePicker';

export { TimePicker } from './TimePicker';
export type { TimePickerProps } from './TimePicker';

export { TimeZonePicker } from './TimeZonePicker';
export type { TimeZoneOption, TimeZonePickerProps } from './TimeZonePicker';

export { HeatGrid, heatLevel } from './HeatGrid';
export type { HeatGridCell, HeatGridProps } from './HeatGrid';
export { TimeZoneField, zoneName } from './TimeZoneField';

export { MonthStepper } from './MonthStepper';
export type { MonthStepperProps } from './MonthStepper';

export { DayAttendanceBoard } from './DayAttendanceBoard';
export type { DayAttendanceBoardProps, DayBoardMember, DayBoardSubmit } from './DayAttendanceBoard';
export { attendedDays, monthDays, rosterLabels, seoulDay, toDayBoard, toDayUpdates } from './day-attendance';
export type { DayAttendanceBook, DayAttendanceStatus, DayRosterResponse, DayUpdate } from './day-attendance';

export { TableCard } from './TableCard';
export type { TableCardProps } from './TableCard';

export { SearchCombobox } from './SearchCombobox';
export type { SearchComboboxOption, SearchComboboxProps } from './SearchCombobox';

export { Flash } from './Flash';
export type { FlashProps } from './Flash';
export { MarkdownEditor, applyMarkdown } from './MarkdownEditor';
export type { MarkdownEditorProps } from './MarkdownEditor';
