import React from 'react';
import {
  Home,
  Compass,
  Flame,
  Zap,
  Camera,
  Image,
  StickyNote,
  Palette,
  Quote,
  Users,
  User,
  Search,
  Bell,
  Download,
  Smartphone,
  Plus,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Minimize2,
  MapPin,
  Crosshair,
  Map,
  Settings,
  X,
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Share2,
  Heart,
  MessageCircle,
  Upload,
  Volume2,
  VolumeX,
  Mic,
  Music,
  Pencil,
  Trash2,
  Check,
  Copy,
  ExternalLink,
  Flag,
  AlertTriangle,
  Lock,
  Unlock,
  Shield,
  Sparkles,
  Clapperboard,
  Film,
  Layers,
  Paintbrush,
  Type,
  Smile,
  SlidersHorizontal,
  Calendar,
  Clock,
  Hash,
  Info,
  RotateCcw,
  RotateCw,
  Eye,
  EyeOff,
  Grid,
  Crop,
  Square,
  Play,
  Pause,
  Link,
  LucideIcon,
  LucideProps,
  QrCode,
  UserPlus,
  Mail,
  LogIn,
  LogOut,
  Send,
} from 'lucide-react';

export type AppIconName =
  | 'home'
  | 'explore'
  | 'trending'
  | 'flame'
  | 'newest'
  | 'photos'
  | 'photo'
  | 'camera'
  | 'image'
  | 'sticky'
  | 'note'
  | 'artwork'
  | 'palette'
  | 'themes'
  | 'quotes'
  | 'quote'
  | 'friends'
  | 'users'
  | 'profile'
  | 'user'
  | 'search'
  | 'notifications'
  | 'bell'
  | 'install'
  | 'download'
  | 'smartphone'
  | 'plus'
  | 'add'
  | 'create'
  | 'zoom-in'
  | 'zoom-out'
  | 'fullscreen'
  | 'maximize'
  | 'minimize'
  | 'map'
  | 'location'
  | 'pin'
  | 'crosshair'
  | 'center'
  | 'wall'
  | 'fit'
  | 'settings'
  | 'close'
  | 'x'
  | 'back'
  | 'arrow-left'
  | 'forward'
  | 'arrow-right'
  | 'chevron-left'
  | 'chevron-right'
  | 'chevron-down'
  | 'chevron-up'
  | 'share'
  | 'heart'
  | 'like'
  | 'comment'
  | 'chat'
  | 'message-circle'
  | 'upload'
  | 'audio'
  | 'volume'
  | 'volume-x'
  | 'mute'
  | 'mic'
  | 'music'
  | 'edit'
  | 'pencil'
  | 'delete'
  | 'trash'
  | 'save'
  | 'check'
  | 'copy'
  | 'external'
  | 'link'
  | 'report'
  | 'flag'
  | 'alert'
  | 'warning'
  | 'lock'
  | 'unlock'
  | 'shield'
  | 'sparkles'
  | 'stories'
  | 'reels'
  | 'film'
  | 'clapperboard'
  | 'layers'
  | 'draw'
  | 'brush'
  | 'text'
  | 'sticker'
  | 'emoji'
  | 'adjust'
  | 'sliders'
  | 'filter'
  | 'calendar'
  | 'clock'
  | 'hashtag'
  | 'info'
  | 'undo'
  | 'redo'
  | 'refresh'
  | 'eye'
  | 'eye-off'
  | 'grid'
  | 'crop'
  | 'square'
  | 'play'
  | 'pause'
  | 'qr-code'
  | 'user-plus'
  | 'inbox'
  | 'mail'
  | 'login'
  | 'log-in'
  | 'logout'
  | 'log-out'
  | 'send'
  | 'volume-2';

const ICON_MAP: Record<AppIconName, LucideIcon> = {
  home: Home,
  explore: Compass,
  trending: Flame,
  flame: Flame,
  newest: Zap,
  photos: Image,
  photo: Camera,
  camera: Camera,
  image: Image,
  sticky: StickyNote,
  note: StickyNote,
  artwork: Palette,
  palette: Palette,
  themes: Palette,
  quotes: Quote,
  quote: Quote,
  friends: Users,
  users: Users,
  profile: User,
  user: User,
  search: Search,
  notifications: Bell,
  bell: Bell,
  install: Download,
  download: Download,
  smartphone: Smartphone,
  plus: Plus,
  add: Plus,
  create: Plus,
  'zoom-in': ZoomIn,
  'zoom-out': ZoomOut,
  fullscreen: Maximize2,
  maximize: Maximize2,
  minimize: Minimize2,
  map: Map,
  location: MapPin,
  pin: MapPin,
  crosshair: Crosshair,
  center: Crosshair,
  wall: Crosshair,
  fit: Maximize2,
  settings: Settings,
  close: X,
  x: X,
  back: ArrowLeft,
  'arrow-left': ArrowLeft,
  forward: ArrowRight,
  'arrow-right': ArrowRight,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  'chevron-down': ChevronDown,
  'chevron-up': ChevronUp,
  share: Share2,
  heart: Heart,
  like: Heart,
  comment: MessageCircle,
  chat: MessageCircle,
  'message-circle': MessageCircle,
  upload: Upload,
  audio: Volume2,
  volume: Volume2,
  'volume-x': VolumeX,
  mute: VolumeX,
  mic: Mic,
  music: Music,
  edit: Pencil,
  pencil: Pencil,
  delete: Trash2,
  trash: Trash2,
  save: Check,
  check: Check,
  copy: Copy,
  external: ExternalLink,
  link: Link,
  report: Flag,
  flag: Flag,
  alert: AlertTriangle,
  warning: AlertTriangle,
  lock: Lock,
  unlock: Unlock,
  shield: Shield,
  sparkles: Sparkles,
  stories: Clapperboard,
  reels: Clapperboard,
  film: Film,
  clapperboard: Clapperboard,
  layers: Layers,
  draw: Paintbrush,
  brush: Paintbrush,
  text: Type,
  sticker: Smile,
  emoji: Smile,
  adjust: SlidersHorizontal,
  sliders: SlidersHorizontal,
  filter: SlidersHorizontal,
  calendar: Calendar,
  clock: Clock,
  hashtag: Hash,
  info: Info,
  undo: RotateCcw,
  redo: RotateCw,
  refresh: RotateCcw,
  eye: Eye,
  'eye-off': EyeOff,
  grid: Grid,
  crop: Crop,
  square: Square,
  play: Play,
  pause: Pause,
  'qr-code': QrCode,
  'user-plus': UserPlus,
  inbox: Mail,
  mail: Mail,
  login: LogIn,
  'log-in': LogIn,
  logout: LogOut,
  'log-out': LogOut,
  send: Send,
  'volume-2': Volume2,
};

const SIZE_PRESETS: Record<'xs' | 'sm' | 'md' | 'lg' | 'xl', number> = {
  xs: 14,
  sm: 16,
  md: 20,
  lg: 24,
  xl: 32,
};

export interface AppIconProps extends Omit<LucideProps, 'size'> {
  name: AppIconName;
  size?: number | 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  strokeWidth?: number;
  className?: string;
  color?: string;
  fill?: string;
  title?: string;
  'aria-label'?: string;
  'aria-hidden'?: boolean;
}

/**
 * SPOTPOP Global Standard Icon Component.
 * Powered by Lucide Icons with consistent default stroke width (1.85px),
 * rounded caps/joins, and centralized semantic mappings.
 */
export const AppIcon: React.FC<AppIconProps> = ({
  name,
  size = 'md',
  strokeWidth = 1.85,
  className = '',
  color,
  fill = 'none',
  title,
  'aria-label': ariaLabel,
  'aria-hidden': ariaHidden,
  ...rest
}) => {
  const IconComponent = ICON_MAP[name] || Sparkles;
  const numericSize = typeof size === 'number' ? size : SIZE_PRESETS[size] || 20;

  return (
    <IconComponent
      size={numericSize}
      strokeWidth={strokeWidth}
      className={`inline-block shrink-0 select-none align-middle ${className}`}
      color={color}
      fill={fill}
      aria-label={ariaLabel || title}
      aria-hidden={ariaHidden ?? (ariaLabel || title ? undefined : true)}
      {...rest}
    />
  );
};
