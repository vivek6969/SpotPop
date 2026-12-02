export type ProductTier = 'mini_pop' | 'big_pop';

export interface ProductConfig {
  id: ProductTier;
  name: string;
  tagline: string;
  priceINR: number;
  pricePaise: number;
  width: number;
  height: number;
  features: string[];
  restrictions: string[];
}

export const PRODUCTS: Record<ProductTier, ProductConfig> = {
  mini_pop: {
    id: 'mini_pop',
    name: 'Mini Pop',
    tagline: 'A cute, affordable personal space',
    priceINR: 29,
    pricePaise: 2900,
    width: 170,
    height: 170,
    features: [
      'Sticky note or classic mini card',
      'Custom text & personal message',
      'Full freehand drawing & neon pens',
      'Curated aesthetic fonts',
      'Colourful sticky & themed backgrounds',
      'Tape, pin & washi frame styles',
      'Drag & resize stickers freely',
      'Instant permanent canvas spot',
      'Personal share kit & QR code',
    ],
    restrictions: [
      'No photo upload',
      'No voice notes',
      'Single card space',
    ],
  },
  big_pop: {
    id: 'big_pop',
    name: 'Big Pop',
    tagline: 'Photo & artwork canvas matching classic card size',
    priceINR: 99,
    pricePaise: 9900,
    width: 170,
    height: 210,
    features: [
      '2.5× larger canvas space',
      'Photo upload with free crop & zoom',
      'Polaroid, poster, sticker & frame shapes',
      'Draw anywhere across the full card space',
      '8 brush styles: Neon, Calligraphy, Spray, Watercolor & more',
      'Halloween, Christmas, Love & Galaxy themes',
      'Customize & position every sticker and layer',
      'HD viral social media share kit',
    ],
    restrictions: [],
  },
};

export type SpotShape =
  | 'sticky'
  | 'polaroid'
  | 'classic'
  | 'cutout'
  | 'poster'
  | 'graffiti'
  | 'transparent'
  | 'frameless'
  | 'glass'
  | 'gold'
  | 'comic'
  | 'holographic'
  | 'ticket'
  | 'stamp'
  | 'cyber';
export type FrameStyle =
  | 'none'
  | 'tape'
  | 'pin'
  | 'washi'
  | 'neon'
  | 'gold_crown'
  | 'film_strip'
  | 'cyber_glitch'
  | 'comic'
  | 'stamp'
  | 'duct_tape'
  // Seasonal
  | 'spring_blossom'
  | 'summer_sun'
  | 'autumn_leaves'
  | 'winter_frost'
  // Festivals & Celebrations
  | 'christmas_lights'
  | 'halloween_bat'
  | 'diwali_diya'
  | 'new_year_sparkle'
  | 'valentine_hearts'
  | 'birthday_bunting'
  | 'ramadan_crescent'
  | 'holi_colors'
  | 'lucky_clover'
  // Aesthetic & Animated
  | 'cyber_pulse'
  | 'rainbow_holo'
  | 'binder_clip'
  | 'cat_paws'
  | 'golden_ribbon';

export interface StickerItem {
  id: string;
  emojiOrIcon: string;
  x: number;
  y: number;
  size: number;
  rotation: number;
  opacity?: number;
}

export type LayerType = 'image' | 'text' | 'shape' | 'sticker' | 'drawing';

export type BlendMode =
  | 'normal'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'color-dodge'
  | 'color-burn'
  | 'hard-light'
  | 'soft-light'
  | 'difference'
  | 'exclusion';

export interface PhotoAdjustments {
  brightness?: number; // -100 to 100
  contrast?: number;   // -100 to 100
  saturation?: number; // -100 to 100
  exposure?: number;   // -100 to 100
  temperature?: number;// -100 to 100 (cool to warm)
  tint?: number;       // -100 to 100 (green to magenta)
  hue?: number;        // -180 to 180
  vignette?: number;   // 0 to 100
  grain?: number;      // 0 to 100
  blur?: number;       // 0 to 30
  blurType?: 'gaussian' | 'motion' | 'radial' | 'background';
  sharpen?: number;    // 0 to 100
  highlights?: number; // -100 to 100
  shadows?: number;    // -100 to 100
  filter?: string;
  effect?: 'none' | 'glitch' | 'sketch' | 'magic' | 'halftone' | 'pixelate' | 'artistic' | 'duotone';
  flipH?: boolean;
  flipV?: boolean;
  rotationAngle?: number; // 0, 90, 180, 270 or free angle
  aspectRatio?: 'free' | 'full' | '1:1' | '4:5' | '9:16' | '16:9' | 'circle';
  perspectiveSkewX?: number; // -30 to 30
  perspectiveSkewY?: number; // -30 to 30
  // Retouch & Beautify
  retouchSmooth?: number; // 0 to 100 (Skin smoothing)
  blemishRemoval?: number; // 0 to 100 (Blemish softening)
  faceGlow?: number; // 0 to 100 (Face & portrait enhancement)
  teethWhitening?: number; // 0 to 100
  reshapeAmount?: number; // -50 to 50
  hairTint?: string; // hex color or preset
  // HSL Color adjustments
  hslRed?: number; // -100 to 100
  hslGreen?: number;
  hslBlue?: number;
  hslYellow?: number;
  // Curves
  curveRgb?: string; // e.g. 'linear' | 'punch' | 'matte' | 'cross' | 'deep_black'
}

export interface SpotLayer {
  id: string;
  type: LayerType;
  name: string;
  visible: boolean;
  locked: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  blendMode?: BlendMode;
  zIndex?: number;
  // Image layer specific
  imageUrl?: string;
  adjustments?: PhotoAdjustments;
  photoAdjustments?: PhotoAdjustments;
  content?: string;
  // Text layer specific
  text?: string;
  fontFamily?: string;
  fontSize?: number;
  textColor?: string;
  textGradient?: string;
  letterSpacing?: number;
  lineHeight?: number;
  strokeColor?: string;
  strokeWidth?: number;
  shadowColor?: string;
  shadowBlur?: number;
  shadowOffsetX?: number;
  shadowOffsetY?: number;
  outlineColor?: string;
  outlineWidth?: number;
  textGlow?: string | boolean;
  textStroke?: string;
  text3D?: boolean;
  curved?: boolean;
  curveRadius?: number;
  bgBadgeColor?: string;
  alignment?: 'left' | 'center' | 'right';
  // Shape layer specific
  shapeType?: 'rectangle' | 'circle' | 'heart' | 'star' | 'speech_bubble' | 'arrow' | 'cloud' | 'diamond' | 'flower' | 'lightning';
  fillColor?: string;
  borderColor?: string;
  borderWidth?: number;
  // Sticker layer specific
  emojiOrIcon?: string;
  // Drawing layer specific
  drawingData?: string;
  // Masking
  clippingMask?: boolean;
  layerMask?: string;
}

export interface SpotAudio {
  url: string;           // Asset URL (e.g. /uploads/audio/aud_xxx.webm)
  storageKey: string;    // Object storage identifier (e.g. aud_xxx.webm)
  duration: number;      // Duration in seconds (max 15.0)
  mimeType: string;      // MIME type (audio/webm, audio/mp4, etc.)
  size: number;          // Size in bytes (max 500 KB)
  type: 'voice' | 'music'; // 'voice' for personal recording, 'music' for short sound clip
}

export interface SpotSocialLinks {
  whatsapp?: string;
  instagram?: string;
  facebook?: string;
  x?: string;
  youtube?: string;
  website?: string;
}

export interface SpotContent {
  headline?: string;
  headlineX?: number;
  headlineY?: number;
  isCurvedText?: boolean;
  curveRadius?: number;
  textStroke?: string;
  textGlow?: string;
  text3D?: boolean;
  textGradient?: string;
  circularText?: boolean;
  badgeColor?: string;
  customFontUrl?: string;
  letterSpacing?: number;
  lineHeight?: number;
  text?: string;
  subtextX?: number;
  subtextY?: number;
  subtextSize?: number;
  subtextFontFamily?: string;
  subtextColor?: string;
  subtextOpacity?: number;
  subtextStroke?: string;
  subtextGlow?: string;
  subtext3D?: boolean;
  subtextGradient?: string;
  subtextLetterSpacing?: number;
  author?: string;
  authorX?: number;
  authorY?: number;
  authorSize?: number;
  authorOpacity?: number;
  authorFontFamily?: string;
  authorColor?: string;
  authorStroke?: string;
  authorGlow?: string;
  author3D?: boolean;
  textColor: string;
  fontFamily: string;
  fontSize: number;
  textOpacity?: number;
  alignment: 'left' | 'center' | 'right';
  imageUrl?: string;
  removeImage?: boolean;
  imageFit?: 'cover' | 'contain';
  photoOpacity?: number;
  photoZoom?: number;
  photoOffsetX?: number;
  photoOffsetY?: number;
  photoAdjustments?: PhotoAdjustments;
  stickers: StickerItem[];
  layers?: SpotLayer[];
  drawingData?: string; // SVG path or stroke data
  drawingOpacity?: number;
  frameStyle: FrameStyle;
  badge?: string;
  isPermanentCenter?: boolean;
  title?: string;
  description?: string;
  location?: string;
  tags?: string[];
  taggedUsers?: string[];
  connectedSpotIds?: string[];
  nearSpotId?: string;
  socialLinks?: SpotSocialLinks;
  audio?: SpotAudio; // Optional voice note or sound clip (Big Pop only)
}

export interface Spot {
  id: string;
  ownerId: string;
  creatorName: string;
  slug: string;
  tier: ProductTier;
  title?: string;
  description?: string;
  location?: string;
  tags?: string[];
  taggedUsers?: string[];
  connectedSpotIds?: string[];
  nearSpotId?: string;
  socialLinks?: SpotSocialLinks;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  shape: SpotShape;
  background: string;
  borderColor?: string;
  content: SpotContent;
  createdAt: string;
  status: 'published' | 'hidden' | 'unlisted';
  visibility?: 'public' | 'friends_only' | 'private';
  isLocked?: boolean;
  isPermanentCenter?: boolean;
  moderationStatus: 'approved' | 'flagged' | 'under_review' | 'removed';
  viewsCount: number;
  sharesCount: number;
  likesCount?: number;
  likedUserIds?: string[];
  allowComments?: boolean;
  commentsCount?: number;
  reactions?: Record<string, number>;
  orderId?: string;
}

export interface Comment {
  id: string;
  spotId: string;
  authorName: string;
  authorAvatar?: string;
  text: string;
  createdAt: string;
  likesCount?: number;
  likedUserIds?: string[];
  replyToId?: string;
  replies?: Comment[];
}

export type FollowStatus = 'not_following' | 'pending' | 'accepted';

export interface FollowRelation {
  id: string;
  followerId: string;
  followingId: string;
  status: FollowStatus;
  createdAt: string;
  acceptedAt?: string;
}

export interface FollowRequestItem {
  id: string;
  followerId: string;
  followingId: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  createdAt: string;
}

export interface FollowResponse {
  success: boolean;
  followStatus: FollowStatus;
  isFollowing: boolean;
  isRequested: boolean;
  followersCount: number;
  followingCount: number;
}

export interface User {
  id: string;
  email: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  bio?: string;
  websiteUrl?: string;
  category?: string;
  isPrivate?: boolean;
  role: 'user' | 'admin';
  passwordHash?: string;
  totpSecret?: string;
  createdAt: string;
  ownedSpotIds: string[];
  followersCount?: number;
  followingCount?: number;
  pendingRequestsCount?: number;
}

export interface Order {
  id: string;
  userId: string;
  productId: ProductTier;
  amountINR: number;
  currency: 'INR';
  status: 'pending' | 'paid' | 'failed' | 'refunded';
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
  spotDraft: Partial<Spot>;
  allocatedSpotId?: string;
  createdAt: string;
  paidAt?: string;
}

export interface ModerationReport {
  id: string;
  spotId?: string;
  reporterEmail?: string;
  reporterUsername?: string;
  reason: 'inappropriate' | 'hate_speech' | 'harassment' | 'copyright' | 'spam' | 'bug' | 'help' | 'payment' | 'other' | string;
  type?: 'help' | 'bug' | 'inappropriate' | 'payment' | 'feedback' | 'other' | string;
  details: string;
  status: 'pending' | 'resolved' | 'dismissed';
  createdAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
}

export interface ActivityEvent {
  id: string;
  type: 'claimed' | 'shared' | 'milestone' | 'liked';
  spotId?: string;
  creatorName: string;
  tier: ProductTier;
  message: string;
  timestamp: string;
}

export interface CanvasStats {
  onlineCount: number;
  claimedCount: number;
  spotsLeft: number;
  totalCapacity: number;
  miniPopCount: number;
  bigPopCount: number;
  totalRevenueINR: number;
}
