// Central icon set (Phosphor). Every screen imports icons from here so the
// whole app shares one consistent, crisp style.
import {
  House as PhHouse, UsersThree as PhUsersThree, PaperPlaneTilt as PhPaperPlaneTilt, ClockCounterClockwise as PhClockCounterClockwise, GearSix as PhGearSix, MagnifyingGlass as PhMagnifyingGlass, Bell as PhBell, CaretRight as PhCaretRight, CaretLeft as PhCaretLeft, ArrowRight as PhArrowRight, ArrowUp as PhArrowUp, ArrowDown as PhArrowDown, Plus as PhPlus, X as PhX, Check as PhCheck, GraduationCap as PhGraduationCap, Clock as PhClock, WarningCircle as PhWarningCircle, XCircle as PhXCircle, CalendarDots as PhCalendarDots, FileText as PhFileText, Star as PhStar, Stack as PhStack, Tray as PhTray, PencilSimpleLine as PhPencilSimpleLine, PencilSimple as PhPencilSimple, CurrencyInr as PhCurrencyInr, Megaphone as PhMegaphone, Student as PhStudent, WhatsappLogo as PhWhatsappLogo, Sparkle as PhSparkle, UserMinus as PhUserMinus, UserPlus as PhUserPlus, UserGear as PhUserGear, FloppyDisk as PhFloppyDisk, UploadSimple as PhUploadSimple, ListChecks as PhListChecks, Trash as PhTrash, Archive as PhArchive, ArrowsMerge as PhArrowsMerge, ArrowCounterClockwise as PhArrowCounterClockwise, Pause as PhPause, Play as PhPlay, ArrowClockwise as PhArrowClockwise, DownloadSimple as PhDownloadSimple, SignOut as PhSignOut, Repeat as PhRepeat, Key as PhKey, QrCode as PhQrCode, DeviceMobile as PhDeviceMobile, ShieldCheck as PhShieldCheck, Eye as PhEye, EyeSlash as PhEyeSlash, SpinnerGap as PhSpinnerGap, Users as PhUsers, Warning as PhWarning, ChartBar as PhChartBar, Lightning as PhLightning, CaretDown as PhCaretDown, Scan as PhScan, Palette as PhPalette,
} from '@phosphor-icons/react';

const wrap = (Icon, defaultWeight = 'bold') => {
  const C = ({ size = 20, weight, color, className, style, title }) => (
    <Icon size={size} weight={weight || defaultWeight} color={color} className={className} style={style} aria-hidden={title ? undefined : true} alt={title} />
  );
  return C;
};

// navigation & chrome
export const House = wrap(PhHouse);
export const Users = wrap(PhUsersThree);
export const Send = wrap(PhPaperPlaneTilt);
export const RotateCcwClock = wrap(PhClockCounterClockwise);
export const Settings = wrap(PhGearSix);
export const Search = wrap(PhMagnifyingGlass);
export const Bell = wrap(PhBell);
export const ChevronRight = wrap(PhCaretRight);
export const ChevronLeft = wrap(PhCaretLeft);
export const ArrowRight = wrap(PhArrowRight);
export const ArrowUp = wrap(PhArrowUp);
export const ArrowDown = wrap(PhArrowDown);
export const Plus = wrap(PhPlus);
export const X = wrap(PhX);
export const Check = wrap(PhCheck);

// stats & content
export const GraduationCap = wrap(PhGraduationCap);
export const Clock = wrap(PhClock);
export const CircleExclamationPoint = wrap(PhWarningCircle);
export const CircleX = wrap(PhXCircle);
export const CalendarDays = wrap(PhCalendarDots);
export const FileText = wrap(PhFileText);
export const Star = wrap(PhStar);
export const Layers = wrap(PhStack);
export const Inbox = wrap(PhTray);
export const PencilLine = wrap(PhPencilSimpleLine);
export const Pencil = wrap(PhPencilSimple);
export const IndianRupee = wrap(PhCurrencyInr);
export const Megaphone = wrap(PhMegaphone);
export const Student = wrap(PhStudent);
export const WhatsApp = wrap(PhWhatsappLogo, 'fill');

// actions
export const Sparkles = wrap(PhSparkle);
export const UserMinus = wrap(PhUserMinus);
export const UserPlus = wrap(PhUserPlus);
export const UserCog = wrap(PhUserGear);
export const Save = wrap(PhFloppyDisk);
export const Upload = wrap(PhUploadSimple);
export const ListChecks = wrap(PhListChecks);
export const Trash = wrap(PhTrash);
export const Archive = wrap(PhArchive);
export const Merge = wrap(PhArrowsMerge);
export const Undo = wrap(PhArrowCounterClockwise);
export const Pause = wrap(PhPause);
export const Play = wrap(PhPlay);
export const RefreshCw = wrap(PhArrowClockwise);
export const Download = wrap(PhDownloadSimple);
export const LogOut = wrap(PhSignOut);
export const Repeat = wrap(PhRepeat);
export const KeyRound = wrap(PhKey);
export const QrCode = wrap(PhQrCode);
export const Smartphone = wrap(PhDeviceMobile);
export const Shield = wrap(PhShieldCheck);
export const Eye = wrap(PhEye);
export const EyeOff = wrap(PhEyeSlash);
export const Loader = wrap(PhSpinnerGap);
export const UsersTwo = wrap(PhUsers);
export const Warning = wrap(PhWarning);
export const ChartBar = wrap(PhChartBar);
export const Lightning = wrap(PhLightning);
export const CaretDown = wrap(PhCaretDown);
export const ScanQr = wrap(PhScan);
export const Palette = wrap(PhPalette);
