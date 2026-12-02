import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { Spot, User, Order, ModerationReport, ActivityEvent, CanvasStats, ProductTier, Comment, FollowRelation, FollowStatus } from '../src/types/index.ts';

function hashSeedPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

const DEMO_SEED_HASH = hashSeedPassword('demo123');
const TEST_SEED_HASH = hashSeedPassword('test123');
import { PRODUCTS } from '../src/types/index.ts';
import { SpatialIndex } from './spatialIndex.ts';
import { imageService } from './imageService.ts';
import { audioService } from './audioService.ts';

interface DatabaseSchema {
  users: User[];
  spots: Spot[];
  orders: Order[];
  reports: ModerationReport[];
  activity: ActivityEvent[];
  comments?: Comment[];
  follows?: FollowRelation[];
  systemSettings: {
    maintenanceMode: boolean;
    allowNewClaims: boolean;
    testPaymentMode: boolean;
    maxCanvasSize: number;
    initialOffsetClaims: number; // Base offset to display community size
  };
}

const DB_FILE = process.env.SPOTPOP_DB_FILE
  ? path.resolve(process.env.SPOTPOP_DB_FILE)
  : path.resolve(process.cwd(), 'server-db.json');

// Initial seed data inspired directly by SpotPop canvas screenshot
const INITIAL_SPOTS: Spot[] = [
  {
    id: 'sp_spotpop_hero',
    ownerId: 'usr_admin',
    creatorName: 'SpotPop Team',
    slug: 'spotpop-origin',
    tier: 'big_pop',
    x: 0,
    y: 0,
    width: 480,
    height: 316,
    rotation: 0,
    shape: 'transparent',
    background: 'transparent',
    isPermanentCenter: true,
    isLocked: false,
    content: {
      isPermanentCenter: true,
      imageUrl: '/assets/spotpop-centerpiece.png',
      imageFit: 'contain',
      photoAdjustments: { aspectRatio: 'full' },
      textColor: '#FFFFFF',
      fontFamily: 'Outfit',
      fontSize: 24,
      alignment: 'center',
      stickers: [],
      frameStyle: 'none',
      badge: 'ORIGIN',
      description: 'SpotPop — Buy a Pop. Claim your Spot on the Internet.',
    },
    createdAt: '2026-11-01T10:00:00.000Z',
    status: 'published',
    moderationStatus: 'approved',
    viewsCount: 14209,
    sharesCount: 3840,
  },
  {
    id: 'sp_riya_kabir',
    ownerId: 'usr_riya',
    creatorName: 'Riya & Kabir',
    slug: 'riya-kabir-2024',
    tier: 'mini_pop',
    x: -30,
    y: -377,
    width: 175,
    height: 175,
    rotation: 2.5,
    shape: 'sticky',
    background: '#FF80BF',
    content: {
      headline: 'Riya ♡ Kabir',
      text: 'Since 2024 ♡',
      author: 'Riya & Kabir',
      textColor: '#2E0854',
      fontFamily: 'Caveat',
      fontSize: 28,
      alignment: 'center',
      stickers: [
        { id: 'stk_heart', emojiOrIcon: '💖', x: 135, y: 20, size: 22, rotation: 10 },
      ],
      frameStyle: 'pin',
    },
    createdAt: '2026-11-02T14:22:00.000Z',
    status: 'published',
    moderationStatus: 'approved',
    viewsCount: 3820,
    sharesCount: 910,
  },
  {
    id: 'sp_vivek_polaroid',
    ownerId: 'usr_vivek',
    creatorName: 'Vivek',
    slug: 'vivek-vibes',
    tier: 'big_pop',
    x: -233,
    y: -161,
    width: 170,
    height: 210,
    rotation: -4,
    shape: 'polaroid',
    background: '#FFFFFF',
    content: {
      headline: 'Vivek ♡',
      text: 'Living on the edge of the internet.',
      author: 'Vivek',
      textColor: '#1A1A1A',
      fontFamily: 'Caveat',
      fontSize: 24,
      alignment: 'center',
      imageUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=600&q=80',
      imageFit: 'cover',
      stickers: [
        { id: 'stk_crown', emojiOrIcon: '👑', x: 18, y: 15, size: 30, rotation: -18 },
      ],
      frameStyle: 'tape',
      badge: 'FEATURED',
    },
    createdAt: '2026-11-03T09:15:00.000Z',
    status: 'published',
    moderationStatus: 'approved',
    viewsCount: 8490,
    sharesCount: 2150,
  },
  {
    id: 'sp_david_bubblegum',
    ownerId: 'usr_artlover',
    creatorName: 'Renaissance Pop',
    slug: 'david-shades-bubblegum',
    tier: 'big_pop',
    x: 169,
    y: -180,
    width: 170,
    height: 210,
    rotation: 3,
    shape: 'classic',
    background: '#1F2438',
    borderColor: '#FF2E93',
    content: {
      headline: 'Classics Never Die',
      text: 'Chew bubblegum & conquer world.',
      author: 'Florence Studio',
      textColor: '#FFFFFF',
      fontFamily: 'Outfit',
      fontSize: 16,
      alignment: 'center',
      imageUrl: 'https://images.unsplash.com/photo-1579783900882-c0d3dad7b119?auto=format&fit=crop&w=600&q=80',
      stickers: [
        { id: 'stk_glasses', emojiOrIcon: '🕶️', x: 80, y: 70, size: 38, rotation: 0 },
        { id: 'stk_bubble', emojiOrIcon: '🫧', x: 105, y: 95, size: 30, rotation: 0 },
        { id: 'stk_heart_8bit', emojiOrIcon: '❤️‍🔥', x: 130, y: 22, size: 26, rotation: 12 },
      ],
      frameStyle: 'washi',
    },
    createdAt: '2026-11-02T19:40:00.000Z',
    status: 'published',
    moderationStatus: 'approved',
    viewsCount: 9410,
    sharesCount: 3120,
  },
  {
    id: 'sp_just_a_cat',
    ownerId: 'usr_cat',
    creatorName: 'Just a Cat',
    slug: 'just-a-cat-glasses',
    tier: 'big_pop',
    x: 244,
    y: 135,
    width: 170,
    height: 210,
    rotation: -3,
    shape: 'polaroid',
    background: '#FFFFFF',
    content: {
      headline: 'Just a Cat 😎',
      text: 'Meow meow, no thoughts just treats.',
      author: 'Captain Whiskers',
      textColor: '#1E293B',
      fontFamily: 'Outfit',
      fontSize: 18,
      alignment: 'center',
      imageUrl: 'https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba?auto=format&fit=crop&w=600&q=80',
      stickers: [
        { id: 'stk_glasses_cat', emojiOrIcon: '🕶️', x: 60, y: 55, size: 36, rotation: 0 },
      ],
      frameStyle: 'tape',
    },
    createdAt: '2026-11-03T16:10:00.000Z',
    status: 'published',
    moderationStatus: 'approved',
    viewsCount: 7120,
    sharesCount: 1980,
  },
  {
    id: 'sp_naruto_forever',
    ownerId: 'usr_aryan',
    creatorName: 'Aryan',
    slug: 'naruto-forever',
    tier: 'mini_pop',
    x: -226,
    y: 151,
    width: 170,
    height: 160,
    rotation: -5,
    shape: 'sticky',
    background: '#FFD700',
    content: {
      headline: 'Naruto Forever! ♡',
      text: 'Believe it! 🍥 Dattebayo!',
      author: 'Aryan',
      textColor: '#5B2C00',
      fontFamily: 'Caveat',
      fontSize: 26,
      alignment: 'center',
      stickers: [
        { id: 'stk_ramen', emojiOrIcon: '🍥', x: 125, y: 18, size: 24, rotation: 0 },
      ],
      frameStyle: 'pin',
    },
    createdAt: '2026-11-03T11:04:00.000Z',
    status: 'published',
    moderationStatus: 'approved',
    viewsCount: 4500,
    sharesCount: 1230,
  },
  {
    id: 'sp_ahmedabad',
    ownerId: 'usr_pooja',
    creatorName: 'Pooja',
    slug: 'from-ahmedabad',
    tier: 'mini_pop',
    x: 94,
    y: 11,
    width: 165,
    height: 165,
    rotation: 1,
    shape: 'sticky',
    background: '#FFF8E7',
    content: {
      headline: 'From Ahmedabad ♡',
      text: 'Sabarmati sunset & chai vibes ☕',
      author: 'Pooja',
      textColor: '#3A2E2B',
      fontFamily: 'Caveat',
      fontSize: 24,
      alignment: 'center',
      stickers: [
        { id: 'stk_chai', emojiOrIcon: '☕', x: 120, y: 110, size: 24, rotation: 8 },
      ],
      frameStyle: 'tape',
    },
    createdAt: '2026-11-03T13:45:00.000Z',
    status: 'published',
    moderationStatus: 'approved',
    viewsCount: 3100,
    sharesCount: 840,
  },
  {
    id: 'sp_good_vibes',
    ownerId: 'usr_dev',
    creatorName: 'Dev',
    slug: 'good-vibes-only',
    tier: 'mini_pop',
    x: 316,
    y: -31,
    width: 155,
    height: 155,
    rotation: 4,
    shape: 'sticky',
    background: '#FFE066',
    content: {
      headline: 'Good Vibes Only ✌️',
      text: 'Stay hydrated & dream big!',
      author: 'Dev',
      textColor: '#332700',
      fontFamily: 'Caveat',
      fontSize: 25,
      alignment: 'center',
      stickers: [
        { id: 'stk_peace', emojiOrIcon: '✌️', x: 115, y: 20, size: 22, rotation: 12 },
        { id: 'stk_sun', emojiOrIcon: '✨', x: 20, y: 110, size: 20, rotation: 0 },
      ],
      frameStyle: 'pin',
    },
    createdAt: '2026-11-03T18:00:00.000Z',
    status: 'published',
    moderationStatus: 'approved',
    viewsCount: 2900,
    sharesCount: 670,
  },
  {
    id: 'sp_chasing_dreams',
    ownerId: 'usr_sid',
    creatorName: 'Siddharth',
    slug: 'chasing-dreams',
    tier: 'mini_pop',
    x: 410,
    y: -167,
    width: 170,
    height: 150,
    rotation: -2,
    shape: 'sticky',
    background: '#FFB3BA',
    content: {
      headline: 'Chasing Dreams... ♡',
      text: 'Never let anyone dull your shine ✨',
      author: 'Siddharth',
      textColor: '#4A1521',
      fontFamily: 'Caveat',
      fontSize: 24,
      alignment: 'center',
      stickers: [
        { id: 'stk_star', emojiOrIcon: '⭐', x: 130, y: 15, size: 22, rotation: 15 },
      ],
      frameStyle: 'tape',
    },
    createdAt: '2026-11-02T11:20:00.000Z',
    status: 'published',
    moderationStatus: 'approved',
    viewsCount: 3450,
    sharesCount: 880,
  },
  {
    id: 'sp_anime_art',
    ownerId: 'usr_akira',
    creatorName: 'Akira',
    slug: 'anime-art-girl',
    tier: 'big_pop',
    x: 412,
    y: 134,
    width: 170,
    height: 210,
    rotation: 2,
    shape: 'classic',
    background: '#181424',
    content: {
      headline: 'ART ♡',
      text: 'Lo-fi beats to code and chill.',
      author: 'Akira',
      textColor: '#FF7AC6',
      fontFamily: 'Outfit',
      fontSize: 20,
      alignment: 'center',
      imageUrl: 'https://images.unsplash.com/photo-1578632767115-351597cf2477?auto=format&fit=crop&w=600&q=80',
      stickers: [
        { id: 'stk_hp', emojiOrIcon: '🎧', x: 20, y: 20, size: 28, rotation: -10 },
        { id: 'stk_game', emojiOrIcon: '🎮', x: 130, y: 165, size: 26, rotation: 10 },
      ],
      frameStyle: 'neon',
    },
    createdAt: '2026-11-01T21:00:00.000Z',
    status: 'published',
    moderationStatus: 'approved',
    viewsCount: 8200,
    sharesCount: 2400,
  },
  {
    id: 'sp_doge_space',
    ownerId: 'usr_crypto',
    creatorName: 'Doge Cadet',
    slug: 'doge-in-space',
    tier: 'big_pop',
    x: -58,
    y: -10,
    width: 170,
    height: 210,
    rotation: -1,
    shape: 'cutout',
    background: '#FFFAED',
    content: {
      headline: 'Much Wow 🚀',
      text: 'Such space, very internet.',
      author: 'Doge Cadet',
      textColor: '#854D0E',
      fontFamily: 'Outfit',
      fontSize: 16,
      alignment: 'center',
      imageUrl: 'https://images.unsplash.com/photo-1583511655857-d19b40a7a54e?auto=format&fit=crop&w=600&q=80',
      stickers: [
        { id: 'stk_rocket', emojiOrIcon: '🚀', x: 130, y: 15, size: 26, rotation: 25 },
        { id: 'stk_planet', emojiOrIcon: '🪐', x: 15, y: 140, size: 24, rotation: -10 },
      ],
      frameStyle: 'washi',
    },
    createdAt: '2026-11-02T08:30:00.000Z',
    status: 'published',
    moderationStatus: 'approved',
    viewsCount: 6400,
    sharesCount: 1890,
  },
  {
    id: 'sp_sunset_polaroid',
    ownerId: 'usr_tanvi',
    creatorName: 'Tanvi',
    slug: 'golden-sunset-couple',
    tier: 'big_pop',
    x: -80,
    y: -204,
    width: 170,
    height: 210,
    rotation: 3,
    shape: 'polaroid',
    background: '#FFFFFF',
    content: {
      headline: 'Forever Dusk ♡',
      text: 'Chasing horizons together.',
      author: 'Tanvi',
      textColor: '#334155',
      fontFamily: 'Caveat',
      fontSize: 20,
      alignment: 'center',
      imageUrl: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=600&q=80',
      stickers: [
        { id: 'stk_sun_emoji', emojiOrIcon: '🌅', x: 125, y: 10, size: 20, rotation: 0 },
      ],
      frameStyle: 'pin',
    },
    createdAt: '2026-11-03T17:15:00.000Z',
    status: 'published',
    moderationStatus: 'approved',
    viewsCount: 5200,
    sharesCount: 1400,
  },
  {
    id: 'sp_pepe_chill',
    ownerId: 'usr_frog',
    creatorName: 'Pepe',
    slug: 'pepe-cool-chill',
    tier: 'mini_pop',
    x: -375,
    y: 140,
    width: 160,
    height: 160,
    rotation: 4,
    shape: 'sticky',
    background: '#9AE6B4',
    content: {
      headline: 'Comfy Zone 🐸',
      text: 'Feels good man.',
      author: 'Pepe',
      textColor: '#1A4731',
      fontFamily: 'Outfit',
      fontSize: 20,
      alignment: 'center',
      stickers: [
        { id: 'stk_frog_glasses', emojiOrIcon: '🕶️', x: 55, y: 50, size: 34, rotation: 0 },
        { id: 'stk_leaf', emojiOrIcon: '🍃', x: 120, y: 120, size: 20, rotation: 10 },
      ],
      frameStyle: 'tape',
    },
    createdAt: '2026-11-02T22:00:00.000Z',
    status: 'published',
    moderationStatus: 'approved',
    viewsCount: 4900,
    sharesCount: 1150,
  },
  {
    id: 'sp_great_wave',
    ownerId: 'usr_hokusai',
    creatorName: 'Kanagawa Wave',
    slug: 'the-great-wave',
    tier: 'big_pop',
    x: -396,
    y: -80,
    width: 170,
    height: 210,
    rotation: -3,
    shape: 'classic',
    background: '#0F172A',
    borderColor: '#38BDF8',
    content: {
      headline: 'Ocean Power',
      text: 'Riding every wave that comes.',
      author: 'Hokusai Fan',
      textColor: '#BAE6FD',
      fontFamily: 'Outfit',
      fontSize: 16,
      alignment: 'center',
      imageUrl: 'https://images.unsplash.com/photo-1518837695005-2083093ee35b?auto=format&fit=crop&w=600&q=80',
      stickers: [
        { id: 'stk_wave_crown', emojiOrIcon: '👑', x: 15, y: 15, size: 24, rotation: -15 },
        { id: 'stk_water', emojiOrIcon: '🌊', x: 150, y: 145, size: 22, rotation: 0 },
      ],
      frameStyle: 'washi',
    },
    createdAt: '2026-11-01T15:20:00.000Z',
    status: 'published',
    moderationStatus: 'approved',
    viewsCount: 6700,
    sharesCount: 1720,
  },
  {
    id: 'sp_retro_gamepad',
    ownerId: 'usr_gamer',
    creatorName: 'Rohan',
    slug: 'retro-game-pad',
    tier: 'mini_pop',
    x: -80,
    y: 287,
    width: 170,
    height: 120,
    rotation: 5,
    shape: 'sticky',
    background: '#E2E8F0',
    content: {
      headline: 'Player 1 🎮',
      text: 'Insert coin to play!',
      author: 'Rohan',
      textColor: '#334155',
      fontFamily: 'Outfit',
      fontSize: 18,
      alignment: 'center',
      stickers: [
        { id: 'stk_controller', emojiOrIcon: '🕹️', x: 120, y: 35, size: 26, rotation: 10 },
      ],
      frameStyle: 'pin',
    },
    createdAt: '2026-11-03T19:30:00.000Z',
    status: 'published',
    moderationStatus: 'approved',
    viewsCount: 3800,
    sharesCount: 940,
  },
  {
    id: 'sp_gengar_ghost',
    ownerId: 'usr_ghost',
    creatorName: 'Shadow',
    slug: 'gengar-grin',
    tier: 'mini_pop',
    x: -249,
    y: 1,
    width: 160,
    height: 150,
    rotation: -4,
    shape: 'sticky',
    background: '#D6BCFA',
    content: {
      headline: 'Spooky Good 👻',
      text: 'Midnight mischief guaranteed.',
      author: 'Shadow',
      textColor: '#44337A',
      fontFamily: 'Caveat',
      fontSize: 24,
      alignment: 'center',
      stickers: [
        { id: 'stk_ghost_emoji', emojiOrIcon: '😈', x: 115, y: 15, size: 24, rotation: 12 },
      ],
      frameStyle: 'pin',
    },
    createdAt: '2026-11-02T23:15:00.000Z',
    status: 'published',
    moderationStatus: 'approved',
    viewsCount: 4100,
    sharesCount: 1020,
  },
];

// Generate additional background mini stickies to form dense vibrant collage
const COLORS = [
  '#FEF08A', '#FDE047', '#FECDD3', '#FBCFE8', '#F5D0FE',
  '#E9D5FF', '#DDD6FE', '#C7D2FE', '#BFDBFE', '#BAE6FD',
  '#A7F3D0', '#BBF7D0', '#FED7AA', '#FFEDD5', '#FFFFFF'
];
const QUOTES = [
  'Dream big ♡', 'Code all night', 'Be kind always', 'Mumbai to Delhi 🚂',
  'Coffee > Sleep ☕', 'Just keep swimming', 'Stay curious ✨', 'Music is life 🎵',
  'Never give up!', 'Sunny days ☀️', 'Love you 3000', 'Blink and you miss',
  'Peace & calm 🌿', 'Future is bright', 'Keep smiling :)', 'Wild & free',
  'Pizza lover 🍕', 'Art is rebellion', 'Gotta catch em all', 'Travel more ✈️',
  'Breathe in, breathe out', 'Good morning world!', 'Hello SpotPop!', 'Happy thoughts only'
];

for (let i = 0; i < 45; i++) {
  const angle = (i / 45) * Math.PI * 2 + (i % 3) * 0.2;
  const radius = 450 + (i % 5) * 80 + Math.random() * 60;
  const x = Math.round(Math.cos(angle) * radius);
  const y = Math.round(Math.sin(angle) * radius);
  const color = COLORS[i % COLORS.length];
  const quote = QUOTES[i % QUOTES.length];

  INITIAL_SPOTS.push({
    id: `sp_bg_${i + 1}`,
    ownerId: `usr_demo_${i % 10}`,
    creatorName: `Pop_${i + 101}`,
    slug: `spot-${i + 101}`,
    tier: 'mini_pop',
    x,
    y,
    width: 130 + (i % 3) * 10,
    height: 130 + (i % 2) * 10,
    rotation: Math.round((Math.random() * 8 - 4) * 10) / 10,
    shape: 'sticky',
    background: color,
    content: {
      headline: quote,
      text: `Spot #${i + 200}`,
      author: `Pop_${i + 101}`,
      textColor: '#1E293B',
      fontFamily: i % 2 === 0 ? 'Caveat' : 'Outfit',
      fontSize: 20,
      alignment: 'center',
      stickers: [
        { id: `s_${i}`, emojiOrIcon: i % 3 === 0 ? '♡' : i % 3 === 1 ? '✨' : '✌️', x: 100, y: 15, size: 18, rotation: 0 }
      ],
      frameStyle: i % 2 === 0 ? 'tape' : 'pin',
    },
    createdAt: new Date(Date.now() - (i + 1) * 3600000 * 4).toISOString(),
    status: 'published',
    moderationStatus: 'approved',
    viewsCount: 100 + i * 15,
    sharesCount: 10 + i * 2,
  });
}

export const TEST_USERS: User[] = [
  {
    id: 'usr_user1',
    email: 'user1@spotpop.in',
    username: 'user1',
    displayName: 'User 1',
    avatarUrl: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80',
    role: 'user',
    bio: 'Test Account 1 • SpotPop Beta Explorer',
    createdAt: '2026-11-30T10:00:00.000Z',
    ownedSpotIds: [],
    followersCount: 0,
    followingCount: 0,
  },
  {
    id: 'usr_user2',
    email: 'user2@spotpop.in',
    username: 'user2',
    displayName: 'User 2',
    avatarUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=200&q=80',
    role: 'user',
    bio: 'Test Account 2 • Digital Art & Vibes',
    createdAt: '2026-11-30T10:00:00.000Z',
    ownedSpotIds: [],
    followersCount: 0,
    followingCount: 0,
  },
  {
    id: 'usr_user3',
    email: 'user3@spotpop.in',
    username: 'user3',
    displayName: 'User 3',
    avatarUrl: 'https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?auto=format&fit=crop&w=200&q=80',
    role: 'user',
    bio: 'Test Account 3 • Music & Beats Curator',
    createdAt: '2026-11-30T10:00:00.000Z',
    ownedSpotIds: [],
    followersCount: 0,
    followingCount: 0,
  },
  {
    id: 'usr_user4',
    email: 'user4@spotpop.in',
    username: 'user4',
    displayName: 'User 4',
    avatarUrl: 'https://images.unsplash.com/photo-1580489944761-15a19d654956?auto=format&fit=crop&w=200&q=80',
    role: 'user',
    bio: 'Test Account 4 • Polaroid Collector',
    createdAt: '2026-11-30T10:00:00.000Z',
    ownedSpotIds: [],
    followersCount: 0,
    followingCount: 0,
  },
  {
    id: 'usr_user5',
    email: 'user5@spotpop.in',
    username: 'user5',
    displayName: 'User 5',
    avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=200&q=80',
    role: 'user',
    bio: 'Test Account 5 • Neon Canvas Specialist',
    createdAt: '2026-11-30T10:00:00.000Z',
    ownedSpotIds: [],
    followersCount: 0,
    followingCount: 0,
  },
];

const INITIAL_USERS: User[] = [
  {
    id: 'usr_admin',
    email: 'admin@spotpop.in',
    username: 'admin',
    displayName: 'SpotPop Admin',
    avatarUrl: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80',
    role: 'admin',
    createdAt: '2026-11-01T00:00:00.000Z',
    ownedSpotIds: ['sp_spotpop_hero'],
    passwordHash: DEMO_SEED_HASH,
  },
  {
    id: 'usr_vivek',
    email: 'vivek@spotpop.in',
    username: 'vivek',
    displayName: 'Vivek',
    avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80',
    role: 'user',
    createdAt: '2026-11-03T09:00:00.000Z',
    ownedSpotIds: ['sp_vivek_polaroid'],
    passwordHash: DEMO_SEED_HASH,
  },
  {
    id: 'usr_riya',
    email: 'riya@spotpop.in',
    username: 'riya',
    displayName: 'Riya',
    role: 'user',
    createdAt: '2026-11-02T14:00:00.000Z',
    ownedSpotIds: ['sp_riya_kabir'],
    passwordHash: DEMO_SEED_HASH,
  },
  ...TEST_USERS.map(u => ({ ...u, passwordHash: TEST_SEED_HASH })),
];

const INITIAL_ACTIVITY: ActivityEvent[] = [
  {
    id: 'act_1',
    type: 'claimed',
    spotId: 'sp_vivek_polaroid',
    creatorName: 'Vivek',
    tier: 'big_pop',
    message: 'Vivek claimed a Big Pop Polaroid on the canvas!',
    timestamp: new Date(Date.now() - 5 * 60000).toISOString(),
  },
  {
    id: 'act_2',
    type: 'claimed',
    spotId: 'sp_riya_kabir',
    creatorName: 'Riya & Kabir',
    tier: 'mini_pop',
    message: 'Riya & Kabir pinned their love note on the canvas.',
    timestamp: new Date(Date.now() - 15 * 60000).toISOString(),
  },
  {
    id: 'act_3',
    type: 'shared',
    spotId: 'sp_david_bubblegum',
    creatorName: 'Renaissance Pop',
    tier: 'big_pop',
    message: 'Someone shared David Bubblegum to Instagram Story!',
    timestamp: new Date(Date.now() - 28 * 60000).toISOString(),
  },
  {
    id: 'act_4',
    type: 'claimed',
    spotId: 'sp_just_a_cat',
    creatorName: 'Captain Whiskers',
    tier: 'big_pop',
    message: 'Just a Cat 😎 joined the SpotPop wall.',
    timestamp: new Date(Date.now() - 42 * 60000).toISOString(),
  },
];

class Database {
  private data: DatabaseSchema;
  private spatialIndex: SpatialIndex = new SpatialIndex(500);

  public isPersistent: boolean = true;
  public lastDeletedSpotIds: string[] = [];

  constructor(isPersistent: boolean = true) {
    this.isPersistent = isPersistent;
    this.data = this.load();
    this.rebuildSpatialIndex();
    this.purgeOrphanedData();
  }

  private rebuildSpatialIndex() {
    this.spatialIndex.clear();
    this.spatialIndex.bulkInsert(this.data.spots);
  }

  private load(): DatabaseSchema {
    if (!this.isPersistent) {
      return {
        users: JSON.parse(JSON.stringify(INITIAL_USERS)),
        spots: JSON.parse(JSON.stringify(INITIAL_SPOTS)),
        orders: [],
        reports: [],
        activity: JSON.parse(JSON.stringify(INITIAL_ACTIVITY)),
        comments: [],
        follows: [],
        systemSettings: {
          maintenanceMode: false,
          allowNewClaims: true,
          testPaymentMode: true,
          maxCanvasSize: 10000,
          initialOffsetClaims: 234700,
        },
      };
    }
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        parsed.comments = parsed.comments || [];
        parsed.follows = parsed.follows || [];

        // Ensure seed creators with private/friends_only spots are registered with Instagram private account settings
        const privateUserSeeds = [
          { id: 'usr_mira_c', username: 'Mira_C', displayName: 'Mira_C', isPrivate: true, bio: 'Visual artist & pop creator 🌸 Friends-only pops. Follow to unlock!' },
          { id: 'usr_neotokio', username: 'NeoTokio', displayName: 'NeoTokio', isPrivate: true, bio: 'Cyberpunk beats & midnight aesthetics 🌃' },
          { id: 'usr_simran_b', username: 'Simran_B', displayName: 'Simran_B', isPrivate: true, bio: 'Design & coffee notes ☕ Follow to unlock!' },
        ];
        parsed.users = parsed.users || [];
        for (const seed of privateUserSeeds) {
          const existing = parsed.users.find((u: any) => u.id?.toLowerCase() === seed.id.toLowerCase() || u.username?.toLowerCase() === seed.username.toLowerCase());
          if (existing) {
            if (existing.isPrivate === undefined) existing.isPrivate = true;
          } else {
            parsed.users.push({
              ...seed,
              role: 'user',
              createdAt: new Date().toISOString(),
              ownedSpotIds: [],
              followersCount: 0,
              followingCount: 0,
            });
          }
        }

        // Ensure seeded demo/admin accounts & test users exist and have salted password hashes in non-production
        let didSeedUsers = false;
        if (process.env.NODE_ENV !== 'production') {
          const coreDemoSeeds = INITIAL_USERS.filter(u => ['usr_admin', 'usr_vivek', 'usr_riya'].includes(u.id));
          for (const seedUser of coreDemoSeeds) {
            const existing = parsed.users.find((u: any) =>
              u.id?.toLowerCase() === seedUser.id.toLowerCase() ||
              u.username?.toLowerCase() === seedUser.username.toLowerCase() ||
              u.email?.toLowerCase() === seedUser.email.toLowerCase()
            );
            if (!existing) {
              parsed.users.push({ ...seedUser });
              didSeedUsers = true;
            } else if (!existing.passwordHash) {
              existing.passwordHash = seedUser.passwordHash;
              didSeedUsers = true;
            }
          }
        }

        // Ensure 5 instant test login users (user1 .. user5) exist in database
        for (const testUser of TEST_USERS) {
          const existing = parsed.users.find((u: any) =>
            u.id?.toLowerCase() === testUser.id.toLowerCase() ||
            u.username?.toLowerCase() === testUser.username.toLowerCase() ||
            u.email?.toLowerCase() === testUser.email.toLowerCase()
          );
          if (!existing) {
            parsed.users.push({
              ...testUser,
              passwordHash: TEST_SEED_HASH,
            });
            didSeedUsers = true;
          } else if (process.env.NODE_ENV !== 'production' && !existing.passwordHash) {
            existing.passwordHash = TEST_SEED_HASH;
            didSeedUsers = true;
          }
        }

        if (didSeedUsers) {
          this.save(parsed);
        }

        // Ensure permanent centerpiece sp_spotpop_hero is synced with official sticky-note artwork at (0, 0)
        parsed.spots = parsed.spots || [];
        const heroSeed = INITIAL_SPOTS.find(s => s.id === 'sp_spotpop_hero')!;
        const existingHeroIdx = parsed.spots.findIndex((s: any) => s.id === 'sp_spotpop_hero');
        if (existingHeroIdx >= 0) {
          const prev = parsed.spots[existingHeroIdx];
          parsed.spots[existingHeroIdx] = {
            ...heroSeed,
            viewsCount: prev.viewsCount ?? heroSeed.viewsCount,
            sharesCount: prev.sharesCount ?? heroSeed.sharesCount,
            likesCount: prev.likesCount ?? heroSeed.likesCount,
            likedUserIds: prev.likedUserIds ?? heroSeed.likedUserIds,
            commentsCount: prev.commentsCount ?? heroSeed.commentsCount,
            connectedSpotIds: prev.connectedSpotIds ?? heroSeed.connectedSpotIds,
          };
        } else {
          parsed.spots.unshift(JSON.parse(JSON.stringify(heroSeed)));
        }

        return parsed;
      }
    } catch (e) {
      console.warn('Error reading db file, using fresh seeds', e);
    }
    const fresh: DatabaseSchema = {
      users: INITIAL_USERS,
      spots: INITIAL_SPOTS,
      orders: [],
      reports: [],
      activity: INITIAL_ACTIVITY,
      comments: [],
      follows: [],
      systemSettings: {
        maintenanceMode: false,
        allowNewClaims: true,
        testPaymentMode: true,
        maxCanvasSize: 10000,
        initialOffsetClaims: 234700, // Sync with visual counter in screenshot: ~2,34,721
      },
    };
    this.save(fresh);
    return fresh;
  }

  private saveDebounceTimer: NodeJS.Timeout | null = null;
  private pendingDirty: boolean = false;

  public saveDebounced(delayMs: number = 2000): void {
    if (!this.isPersistent) return;
    this.pendingDirty = true;
    if (this.saveDebounceTimer) return;
    this.saveDebounceTimer = setTimeout(() => {
      this.saveDebounceTimer = null;
      if (this.pendingDirty) {
        this.save();
      }
    }, delayMs);
  }

  public save(data?: DatabaseSchema) {
    if (!this.isPersistent) return;
    if (this.saveDebounceTimer) {
      clearTimeout(this.saveDebounceTimer);
      this.saveDebounceTimer = null;
    }
    this.pendingDirty = false;
    try {
      const payload = JSON.stringify(data || this.data, null, 2);
      const tmpFile = `${DB_FILE}.tmp.${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      fs.writeFileSync(tmpFile, payload, 'utf-8');
      let committed = false;
      for (let attempt = 0; attempt < 5 && !committed; attempt++) {
        try {
          fs.renameSync(tmpFile, DB_FILE);
          committed = true;
        } catch (renameErr: any) {
          // Resilient fallback for Windows EPERM / EBUSY file-lock contention
          if (renameErr.code === 'EPERM' || renameErr.code === 'EBUSY') {
            try {
              fs.copyFileSync(tmpFile, DB_FILE);
              try { fs.unlinkSync(tmpFile); } catch {}
              committed = true;
            } catch (copyErr: any) {
              if (attempt < 4) {
                const sleepUntil = Date.now() + 15;
                while (Date.now() < sleepUntil) { /* spin-wait for handle release */ }
              } else {
                try { fs.unlinkSync(tmpFile); } catch {}
              }
            }
          } else {
            try { fs.unlinkSync(tmpFile); } catch {}
            throw renameErr;
          }
        }
      }
    } catch (e) {
      console.error('Error writing db file', e);
    }
  }

  public createBackup(): string | null {
    if (!this.isPersistent) return null;
    try {
      const backupDir = path.resolve(process.cwd(), 'backups');
      if (!fs.existsSync(backupDir)) {
        fs.mkdirSync(backupDir, { recursive: true });
      }
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupPath = path.join(backupDir, `server-db-${timestamp}.json`);
      fs.copyFileSync(DB_FILE, backupPath);

      // Maintain rolling window of latest 7 daily snapshots
      const files = fs.readdirSync(backupDir)
        .filter(f => f.startsWith('server-db-') && f.endsWith('.json'))
        .map(f => ({ name: f, path: path.join(backupDir, f), mtime: fs.statSync(path.join(backupDir, f)).mtimeMs }))
        .sort((a, b) => b.mtime - a.mtime);

      if (files.length > 7) {
        for (const file of files.slice(7)) {
          try { fs.unlinkSync(file.path); } catch { }
        }
      }
      return backupPath;
    } catch (err) {
      console.error('Failed to create database backup:', err);
      return null;
    }
  }

  public getBackupsList(): { filename: string; sizeBytes: number; createdAt: string }[] {
    try {
      const backupDir = path.resolve(process.cwd(), 'backups');
      if (!fs.existsSync(backupDir)) return [];
      const files = fs.readdirSync(backupDir).filter(f => f.endsWith('.json'));
      return files.map(file => {
        const filePath = path.join(backupDir, file);
        const stats = fs.statSync(filePath);
        return {
          filename: file,
          sizeBytes: stats.size,
          createdAt: stats.mtime.toISOString(),
        };
      }).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } catch {
      return [];
    }
  }

  public restoreBackup(filename: string): boolean {
    try {
      const backupDir = path.resolve(process.cwd(), 'backups');
      const safeFilename = path.basename(filename);
      const targetPath = path.join(backupDir, safeFilename);
      if (!fs.existsSync(targetPath)) return false;
      const raw = fs.readFileSync(targetPath, 'utf8');
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.spots)) {
        return false;
      }
      this.data = parsed;
      this.save();
      return true;
    } catch {
      return false;
    }
  }

  // Spots
  private redactLockedSpot(s: Spot, resolvedCreator: string): Spot {
    return {
      ...s,
      creatorName: resolvedCreator,
      isLocked: true,
      title: undefined,
      description: undefined,
      location: undefined,
      tags: [],
      taggedUsers: [],
      connectedSpotIds: [],
      nearSpotId: undefined,
      socialLinks: undefined,
      content: {
        headline: '',
        text: '',
        author: '',
        textColor: s.content?.textColor || '#FFFFFF',
        fontFamily: s.content?.fontFamily || 'Plus Jakarta Sans',
        fontSize: 16,
        alignment: 'center',
        stickers: [],
        frameStyle: s.content?.frameStyle || 'minimal',
      },
    };
  }

  private resolveSpotForViewer(
    s: Spot,
    rawViewer: string,
    viewerId: string,
    viewerUsername: string
  ): Spot | null {
    const isPermanent = s.id === 'sp_spotpop_hero' || Boolean(s.isPermanentCenter);
    if (
      !isPermanent &&
      (s.status === 'hidden' || (s.moderationStatus && s.moderationStatus !== 'approved'))
    ) {
      return null;
    }

    const ownerUser = s.ownerId ? this.getUserById(s.ownerId) : null;
    const resolvedCreator = (s.creatorName && s.creatorName !== 'Spotter')
      ? s.creatorName
      : (ownerUser?.username || s.creatorName || 'Spotter');

    const viewerNorm = (viewerUsername || rawViewer).toLowerCase().replace(/[^a-z0-9]/g, '');
    const creatorNorm = resolvedCreator.toLowerCase().replace(/[^a-z0-9]/g, '');
    const isOwner = Boolean(
      rawViewer &&
      (
        (s.ownerId && viewerId && s.ownerId.toLowerCase() === viewerId) ||
        (s.ownerId && viewerNorm && s.ownerId.toLowerCase() === `usr_${viewerNorm}`) ||
        (creatorNorm && creatorNorm === viewerNorm) ||
        resolvedCreator.toLowerCase() === viewerUsername ||
        resolvedCreator.toLowerCase() === viewerId
      )
    );

    if (s.visibility === 'private') {
      return isOwner ? { ...s, creatorName: resolvedCreator, isLocked: false } : null;
    }

    // If friends only, NEVER expose to unauthenticated callers
    if (s.visibility === 'friends_only' && !rawViewer) {
      return null;
    }

    if (isPermanent) {
      return { ...s, creatorName: resolvedCreator, isLocked: false };
    }

    const creatorUser = s.ownerId ? ownerUser : this.getUserByUsername(resolvedCreator);
    const isPrivateCreator = creatorUser?.isPrivate ?? false;

    if (s.visibility === 'friends_only' || isPrivateCreator) {
      if (isOwner) return { ...s, creatorName: resolvedCreator, isLocked: false };
      if (!rawViewer) return this.redactLockedSpot(s, resolvedCreator);

      const isFollowing =
        this.isUserFollowing(viewerId, resolvedCreator) ||
        this.isUserFollowing(viewerUsername, resolvedCreator) ||
        (s.ownerId ? (this.isUserFollowing(viewerId, s.ownerId) || this.isUserFollowing(viewerUsername, s.ownerId)) : false);

      return isFollowing
        ? { ...s, creatorName: resolvedCreator, isLocked: false }
        : this.redactLockedSpot(s, resolvedCreator);
    }

    return { ...s, creatorName: resolvedCreator };
  }

  getPublicSpotForViewer(idOrSlug: string, viewerIdOrName?: string): Spot | null {
    const rawSpot = this.getSpotByIdOrSlug(idOrSlug);
    if (!rawSpot) return null;
    const rawViewer = (viewerIdOrName || '').trim().toLowerCase();
    const viewerUser = rawViewer ? (this.getUserById(rawViewer) || this.getUserByUsername(rawViewer)) : null;
    const viewerId = viewerUser?.id.toLowerCase() || rawViewer;
    const viewerUsername = viewerUser?.username.toLowerCase() || rawViewer;
    return this.resolveSpotForViewer(rawSpot, rawViewer, viewerId, viewerUsername);
  }

  getSpots(viewerIdOrName?: string): Spot[] {
    const rawViewer = (viewerIdOrName || '').trim().toLowerCase();
    const viewerUser = rawViewer ? (this.getUserById(rawViewer) || this.getUserByUsername(rawViewer)) : null;
    const viewerId = viewerUser?.id.toLowerCase() || rawViewer;
    const viewerUsername = viewerUser?.username.toLowerCase() || rawViewer;

    const results: Spot[] = [];
    for (const s of this.data.spots) {
      const resolved = this.resolveSpotForViewer(s, rawViewer, viewerId, viewerUsername);
      if (resolved) results.push(resolved);
    }
    return results;
  }

  getAllSpotsForAdmin(): Spot[] {
    return this.data.spots;
  }

  getSpotByIdOrSlug(idOrSlug: string): Spot | undefined {
    return this.data.spots.find(s => s.id === idOrSlug || s.slug === idOrSlug);
  }

  getSpotById(id: string): Spot | undefined {
    return this.data.spots.find(s => s.id === id);
  }

  addSpot(spot: Spot): Spot {
    this.data.spots.push(spot);
    this.spatialIndex.insert(spot);
    // Add activity with mention detection
    const mentions = ((spot.title || '') + ' ' + (spot.description || '')).match(/@[a-zA-Z0-9_]+/g) || [];
    const tagged = (spot.taggedUsers || []).map(u => u.startsWith('@') ? u : `@${u}`);
    const allTagged = Array.from(new Set([...mentions, ...tagged]));
    const mentionTag = allTagged.length > 0 ? ` (tagging ${allTagged.slice(0, 3).join(', ')})` : '';
    this.addActivity({
      id: `act_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      type: 'claimed',
      spotId: spot.id,
      creatorName: spot.creatorName,
      tier: spot.tier,
      message: `${spot.creatorName} claimed a ${spot.tier === 'big_pop' ? 'Big Pop' : 'Mini Pop'} on SpotPop!${mentionTag}`,
      timestamp: new Date().toISOString(),
    });
    this.save();
    return spot;
  }

  updateSpot(id: string, updates: Partial<Spot>): Spot | null {
    const idx = this.data.spots.findIndex(s => s.id === id);
    if (idx === -1) return null;
    const oldSpot = this.data.spots[idx];
    const isHero = oldSpot.id === 'sp_spotpop_hero' || Boolean(oldSpot.isPermanentCenter);
    const merged = { ...oldSpot, ...updates };
    if (isHero) {
      merged.x = 0;
      merged.y = 0;
      merged.rotation = 0;
      merged.isPermanentCenter = true;
      merged.isLocked = false;
    }
    this.data.spots[idx] = merged;
    this.spatialIndex.insert(this.data.spots[idx]);
    this.save();

    // If media changed, immediately purge any orphaned files
    if (
      updates.content?.imageUrl !== undefined ||
      updates.content?.audio !== undefined
    ) {
      this.cleanupUnreferencedMedia();
    }

    return this.data.spots[idx];
  }

  deleteSpot(id: string): boolean {
    if (id === 'sp_spotpop_hero') return false;
    const target = this.data.spots.find(s => s.id === id);
    if (target?.isPermanentCenter) return false;
    const initialLen = this.data.spots.length;
    this.data.spots = this.data.spots.filter(s => s.id !== id);
    if (this.data.spots.length !== initialLen) {
      this.spatialIndex.remove(id);

      // 1. Cascade delete ALL comments on this spot
      if (this.data.comments) {
        this.data.comments = this.data.comments.filter(c => c.spotId !== id);
      }

      // 2. Cascade delete ALL activities related to this spot
      if (this.data.activity) {
        this.data.activity = this.data.activity.filter(a => a.spotId !== id);
      }

      // 3. Cascade delete ALL moderation reports on this spot
      if (this.data.reports) {
        this.data.reports = this.data.reports.filter(r => r.spotId !== id);
      }

      // 4. Clean up connectedSpotIds in other spots
      for (const remainingSpot of this.data.spots) {
        if (remainingSpot.connectedSpotIds && remainingSpot.connectedSpotIds.length > 0) {
          remainingSpot.connectedSpotIds = remainingSpot.connectedSpotIds.filter(cid => cid !== id);
        }
      }

      // 5. Clean up ownedSpotIds in all users
      for (const user of this.data.users) {
        if (user.ownedSpotIds && user.ownedSpotIds.length > 0) {
          user.ownedSpotIds = user.ownedSpotIds.filter(sid => sid !== id);
        }
      }

      this.save();
      // Immediately purge deleted spot's media files from disk
      this.cleanupUnreferencedMedia();
      return true;
    }
    return false;
  }

  deleteSpots(ids: string[]): number {
    const filteredIds = ids.filter(id => id !== 'sp_spotpop_hero');
    const idsSet = new Set(filteredIds);
    const initialLen = this.data.spots.length;
    this.data.spots = this.data.spots.filter(s => s.id === 'sp_spotpop_hero' || s.isPermanentCenter || !idsSet.has(s.id));
    const deletedCount = initialLen - this.data.spots.length;
    if (deletedCount > 0) {
      for (const id of filteredIds) {
        this.spatialIndex.remove(id);
      }

      // 1. Cascade delete comments on these spots
      if (this.data.comments) {
        this.data.comments = this.data.comments.filter(c => !idsSet.has(c.spotId));
      }

      // 2. Cascade delete activities related to these spots
      if (this.data.activity) {
        this.data.activity = this.data.activity.filter(a => !a.spotId || !idsSet.has(a.spotId));
      }

      // 3. Cascade delete reports on these spots
      if (this.data.reports) {
        this.data.reports = this.data.reports.filter(r => !r.spotId || !idsSet.has(r.spotId));
      }

      // 4. Prune connectedSpotIds in remaining spots
      for (const remainingSpot of this.data.spots) {
        if (remainingSpot.connectedSpotIds && remainingSpot.connectedSpotIds.length > 0) {
          remainingSpot.connectedSpotIds = remainingSpot.connectedSpotIds.filter(cid => !idsSet.has(cid));
        }
      }

      // 5. Prune ownedSpotIds in users
      for (const user of this.data.users) {
        if (user.ownedSpotIds && user.ownedSpotIds.length > 0) {
          user.ownedSpotIds = user.ownedSpotIds.filter(sid => !idsSet.has(sid));
        }
      }

      this.save();
      // Immediately purge deleted spots' media files from disk
      this.cleanupUnreferencedMedia();
    }
    return deletedCount;
  }

  deleteAllSpots(): number {
    const total = this.data.spots.length;
    const permanentHero = this.data.spots.find(s => s.id === 'sp_spotpop_hero' || s.isPermanentCenter);
    this.data.spots = permanentHero ? [permanentHero] : [];
    this.spatialIndex.clear();
    if (permanentHero) {
      this.spatialIndex.insert(permanentHero);
    }

    // Cascade delete ALL comments, spot-related activities, reports, etc.
    this.data.comments = [];
    if (this.data.activity) {
      this.data.activity = this.data.activity.filter(a => !a.spotId);
    }
    if (this.data.reports) {
      this.data.reports = this.data.reports.filter(r => !r.spotId);
    }
    for (const user of this.data.users) {
      user.ownedSpotIds = [];
    }

    this.save();
    // Immediately purge all spot media from disk
    this.cleanupUnreferencedMedia();
    return total;
  }

  /**
   * Scans all spots in database, finds all unreferenced image folders and audio files,
   * and permanently erases them from disk. Also cleans up redundant image files.
   */
  cleanupUnreferencedMedia(): { deletedImages: number; deletedAudio: number; freedBytes: number } {
    // Safety guard: in automated test runs or non-persistent databases, NEVER purge real media files from disk
    if (
      process.env.NODE_ENV === 'test' ||
      !this.isPersistent ||
      Boolean(process.env.NODE_TEST_CONTEXT) ||
      process.env.npm_lifecycle_event === 'test'
    ) {
      return { deletedImages: 0, deletedAudio: 0, freedBytes: 0 };
    }

    const activeHashes = new Set<string>();
    const activeAudioKeys = new Set<string>();

    const checkUrl = (url?: string) => {
      if (!url) return;
      const match = url.match(/\/uploads\/images\/([a-f0-9]+)\//i);
      if (match) activeHashes.add(match[1]);
    };

    for (const s of this.data.spots) {
      checkUrl((s as any).imageUrl);
      checkUrl((s as any).thumbnail);
      checkUrl(s.content?.imageUrl);
      if (Array.isArray(s.content?.layers)) {
        for (const l of s.content.layers) {
          checkUrl(l.imageUrl);
          checkUrl(l.content);
        }
      }
      if (s.content?.audio?.storageKey) {
        activeAudioKeys.add(s.content.audio.storageKey);
      }
      if (s.content?.audio?.url) {
        activeAudioKeys.add(path.basename(s.content.audio.url));
      }
    }

    // Also preserve media referenced in pending orders
    for (const o of this.data.orders) {
      checkUrl((o.spotDraft as any)?.imageUrl);
      checkUrl(o.spotDraft?.content?.imageUrl);
      if (Array.isArray(o.spotDraft?.content?.layers)) {
        for (const l of o.spotDraft.content.layers) {
          checkUrl(l.imageUrl);
          checkUrl(l.content);
        }
      }
    }

    const imgResult = imageService.cleanupOrphans(activeHashes);
    const audResult = audioService.cleanOrphanedAudio(activeAudioKeys, true);

    return {
      deletedImages: imgResult.deletedCount,
      deletedAudio: audResult.deletedCount,
      freedBytes: imgResult.freedBytes + audResult.freedBytes,
    };
  }

  /**
   * Comprehensive Integrity Sweep: Permanently purges all orphaned comments, activities,
   * reports, connectedSpotIds, and ownedSpotIds referencing deleted spots or non-existent users.
   */
  purgeOrphanedData(): { purgedComments: number; purgedActivities: number; purgedReports: number } {
    const validSpotIds = new Set(this.data.spots.map(s => s.id));
    const validUserIds = new Set(this.data.users.map(u => u.id));
    const validUsernames = new Set(this.data.users.map(u => (u.username || '').toLowerCase()));

    // 1. Purge orphaned comments (spots that no longer exist)
    const initialComments = (this.data.comments || []).length;
    this.data.comments = (this.data.comments || []).filter(c => {
      return Boolean(c.spotId && validSpotIds.has(c.spotId));
    });
    const purgedComments = initialComments - this.data.comments.length;

    // 2. Purge orphaned activities (spots that no longer exist or deleted creators)
    const initialActivities = (this.data.activity || []).length;
    this.data.activity = (this.data.activity || []).filter(a => {
      if (a.spotId && a.spotId !== 'network' && !validSpotIds.has(a.spotId)) return false;
      if (a.creatorName && !validUsernames.has(a.creatorName.toLowerCase())) return false;
      return true;
    });
    const purgedActivities = initialActivities - this.data.activity.length;

    // 3. Purge orphaned reports (spots that no longer exist)
    const initialReports = (this.data.reports || []).length;
    this.data.reports = (this.data.reports || []).filter(r => {
      if (r.spotId && r.spotId !== 'General' && !validSpotIds.has(r.spotId)) return false;
      return true;
    });
    const purgedReports = initialReports - this.data.reports.length;

    // 4. Prune connectedSpotIds in remaining spots and sync commentsCount
    for (const spot of this.data.spots) {
      if (spot.connectedSpotIds && spot.connectedSpotIds.length > 0) {
        spot.connectedSpotIds = spot.connectedSpotIds.filter(cid => validSpotIds.has(cid));
      }
      const actualCount = this.data.comments.filter(c => c.spotId === spot.id).length;
      spot.commentsCount = actualCount;
    }

    // 5. Prune ownedSpotIds in users
    for (const user of this.data.users) {
      if (user.ownedSpotIds && user.ownedSpotIds.length > 0) {
        user.ownedSpotIds = user.ownedSpotIds.filter(sid => validSpotIds.has(sid));
      }
    }

    // 6. Prune follows graph
    if (this.data.follows) {
      this.data.follows = this.data.follows.filter(
        f => validUserIds.has(f.followerId) && validUserIds.has(f.followingId)
      );
    }
    if ((this.data as any).followRequests) {
      (this.data as any).followRequests = (this.data as any).followRequests.filter(
        (r: any) => validUserIds.has(r.requesterId) && validUserIds.has(r.targetId)
      );
    }

    if (purgedComments > 0 || purgedActivities > 0 || purgedReports > 0) {
      this.save();
    }

    return { purgedComments, purgedActivities, purgedReports };
  }

  queryViewport(minX: number, minY: number, maxX: number, maxY: number, limit: number = 2000, viewerIdOrName?: string): Spot[] {
    const rawSpots = this.spatialIndex.queryBBox(minX, minY, maxX, maxY, limit);
    const rawViewer = (viewerIdOrName || '').trim().toLowerCase();
    const viewerUser = rawViewer ? (this.getUserById(rawViewer) || this.getUserByUsername(rawViewer)) : null;
    const viewerId = viewerUser?.id.toLowerCase() || rawViewer;
    const viewerUsername = viewerUser?.username.toLowerCase() || rawViewer;

    const results: Spot[] = [];
    for (const s of rawSpots) {
      const resolved = this.resolveSpotForViewer(s, rawViewer, viewerId, viewerUsername);
      if (resolved) results.push(resolved);
    }
    return results;
  }

  reserveCoordinate(x: number, y: number, width: number, height: number, ttlMs: number = 300000): string {
    return this.spatialIndex.reserveCoordinate(x, y, width, height, ttlMs);
  }

  releaseReservation(id: string): void {
    this.spatialIndex.releaseReservation(id);
  }

  incrementSpotViews(id: string): Spot | null {
    const spot = this.data.spots.find(s => s.id === id);
    if (spot) {
      spot.viewsCount = (spot.viewsCount || 0) + 1;
      this.saveDebounced(2500);
      return spot;
    }
    return null;
  }

  incrementSpotShares(id: string) {
    const spot = this.data.spots.find(s => s.id === id);
    if (spot) {
      spot.sharesCount = (spot.sharesCount || 0) + 1;
      this.addActivity({
        id: `act_${Date.now()}`,
        type: 'shared',
        spotId: spot.id,
        creatorName: spot.creatorName,
        tier: spot.tier,
        message: `${spot.creatorName}'s spot was just shared! 🚀`,
        timestamp: new Date().toISOString(),
      });
      this.save();
    }
  }

  toggleSpotLike(id: string, increment: boolean = true, userKey?: string) {
    const spot = this.data.spots.find(s => s.id === id);
    if (spot) {
      spot.likedUserIds = spot.likedUserIds || [];
      if (userKey) {
        const cleanKey = userKey.trim().toLowerCase();
        if (increment) {
          if (!spot.likedUserIds.some(u => u.toLowerCase() === cleanKey)) {
            spot.likedUserIds.push(userKey);
          }
        } else {
          spot.likedUserIds = spot.likedUserIds.filter(u => u.toLowerCase() !== cleanKey);
        }
        spot.likesCount = spot.likedUserIds.length;
      } else {
        if (increment) {
          spot.likesCount = (spot.likesCount || 0) + 1;
        } else {
          spot.likesCount = Math.max(0, (spot.likesCount || 1) - 1);
        }
      }

      if (increment) {
        this.addActivity({
          id: `act_${Date.now()}`,
          type: 'liked',
          spotId: spot.id,
          creatorName: spot.creatorName,
          tier: spot.tier,
          message: `${spot.creatorName}'s spot received some love! ❤️`,
          timestamp: new Date().toISOString(),
        });
      }
      this.save();
      return spot;
    }
    return null;
  }

  getCommentsBySpotId(spotId: string): Comment[] {
    const all = this.data.comments || [];
    const spotComments = all.filter(c => c.spotId === spotId);
    const rootComments = spotComments.filter(c => !c.replyToId);
    return rootComments.map(root => ({
      ...root,
      replies: spotComments.filter(c => c.replyToId === root.id),
    }));
  }

  addComment(spotId: string, data: { authorName: string; text: string; replyToId?: string; authorAvatar?: string }): Comment {
    this.data.comments = this.data.comments || [];
    const comment: Comment = {
      id: `cmt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      spotId,
      authorName: data.authorName || 'Spotter',
      authorAvatar: data.authorAvatar,
      text: data.text.trim(),
      createdAt: new Date().toISOString(),
      likesCount: 0,
      replyToId: data.replyToId,
    };
    this.data.comments.push(comment);

    const spot = this.data.spots.find(s => s.id === spotId);
    if (spot) {
      spot.commentsCount = (spot.commentsCount || 0) + 1;
      const mentions = (comment.text.match(/@[a-zA-Z0-9_]+/g) || []).map(m => m.slice(1));
      let mentionText = '';
      if (mentions.length > 0) {
        mentionText = ` (mentioning @${mentions.slice(0, 2).join(', @')})`;
      }
      this.addActivity({
        id: `act_${Date.now()}`,
        type: 'shared',
        spotId: spot.id,
        creatorName: comment.authorName,
        tier: spot.tier,
        message: `${comment.authorName} commented on ${spot.creatorName}'s pop${mentionText}: "${comment.text.length > 45 ? comment.text.slice(0, 45) + '...' : comment.text}"`,
        timestamp: new Date().toISOString(),
      });
    }
    this.save();
    return comment;
  }

  likeComment(commentId: string): Comment | null {
    this.data.comments = this.data.comments || [];
    const comment = this.data.comments.find(c => c.id === commentId);
    if (comment) {
      comment.likesCount = (comment.likesCount || 0) + 1;
      this.save();
      return comment;
    }
    return null;
  }

  addReaction(spotId: string, emoji: string): { spot: Spot; reactions: Record<string, number> } | null {
    const spot = this.data.spots.find(s => s.id === spotId);
    if (spot) {
      spot.reactions = spot.reactions || {};
      spot.reactions[emoji] = (spot.reactions[emoji] || 0) + 1;
      this.save();
      return { spot, reactions: spot.reactions };
    }
    return null;
  }

  getAllComments(): (Comment & { spotTitle?: string })[] {
    const validSpotIds = new Set(this.data.spots.map(s => s.id));
    const comments = (this.data.comments || []).filter(c => Boolean(c.spotId && validSpotIds.has(c.spotId)));
    const spotMap = new Map(this.data.spots.map(s => [s.id, s.content.headline || s.title || s.creatorName]));
    return comments.map(c => ({
      ...c,
      spotTitle: spotMap.get(c.spotId) || 'Untitled Spot',
    }));
  }

  deleteComment(commentId: string): boolean {
    this.data.comments = this.data.comments || [];
    const idx = this.data.comments.findIndex(c => c.id === commentId);
    if (idx === -1) return false;
    const comment = this.data.comments[idx];
    this.data.comments.splice(idx, 1);
    const spot = this.data.spots.find(s => s.id === comment.spotId);
    if (spot && spot.commentsCount && spot.commentsCount > 0) {
      spot.commentsCount -= 1;
    }
    this.save();
    return true;
  }

  // Users
  getSuggestions(query: string, type: string = 'all', limit: number = 8, viewer?: string): {
    users: Array<{ id: string; username: string; displayName: string; avatarUrl?: string; isPrivate?: boolean; spotCount: number }>;
    hashtags: Array<{ tag: string; count: number }>;
    locations: Array<{ name: string; spotCount: number }>;
    spots: Array<{ id: string; headline: string; title?: string; description?: string; creatorName: string; imageUrl?: string; tier: string }>;
  } {
    const raw = (query || '').trim();
    const isAtMention = raw.startsWith('@');
    const isHashtag = raw.startsWith('#');
    const clean = raw.replace(/^[@#]/, '').toLowerCase();
    const visibleSpots = this.getSpots(viewer);
    const unlockedSpots = visibleSpots.filter(s => !s.isLocked);

    // 1. Users matching
    const shouldIncludeUsers = type === 'all' || type === 'users' || isAtMention;
    let matchingUsers: Array<{ id: string; username: string; displayName: string; avatarUrl?: string; isPrivate?: boolean; spotCount: number }> = [];

    if (shouldIncludeUsers) {
      const spotsCountMap = new Map<string, number>();
      for (const s of visibleSpots) {
        if (s.ownerId) spotsCountMap.set(s.ownerId, (spotsCountMap.get(s.ownerId) || 0) + 1);
        if (s.creatorName) {
          const cKey = s.creatorName.toLowerCase();
          spotsCountMap.set(cKey, (spotsCountMap.get(cKey) || 0) + 1);
        }
      }

      const viewerRaw = (viewer || '').trim().toLowerCase().replace(/^@/, '');
      const viewerUser = viewerRaw ? (this.getUserById(viewerRaw) || this.getUserByUsername(viewerRaw)) : null;
      const viewerId = viewerUser ? viewerUser.id.toLowerCase() : (viewerRaw ? this.normalizeUserKey(viewerRaw).toLowerCase() : null);
      const viewerUsername = viewerUser ? viewerUser.username.toLowerCase() : viewerRaw;
      const viewerDisplayName = (viewerUser?.displayName || '').toLowerCase();

      matchingUsers = this.data.users
        .filter(u => {
          const uId = u.id.toLowerCase();
          const uUname = u.username.toLowerCase();
          const uDname = (u.displayName || '').toLowerCase();

          // Strictly filter out viewer from suggestions so user never sees themselves to follow
          if (viewerRaw) {
            if (
              (viewerId && uId === viewerId) ||
              (viewerUsername && uUname === viewerUsername) ||
              (viewerDisplayName && uDname && uDname === viewerDisplayName) ||
              uUname === viewerRaw ||
              uId === viewerRaw
            ) {
              return false;
            }
          }

          if (!clean) return true;
          return uUname.includes(clean) || uDname.includes(clean);
        })
        .map(u => ({
          id: u.id,
          username: u.username,
          displayName: u.displayName || u.username,
          avatarUrl: u.avatarUrl,
          isPrivate: u.isPrivate,
          spotCount: spotsCountMap.get(u.id) || spotsCountMap.get(u.username.toLowerCase()) || 0,
        }))
        .sort((a, b) => b.spotCount - a.spotCount)
        .slice(0, limit);
    }

    // 2. Hashtags matching
    const shouldIncludeHashtags = type === 'all' || type === 'hashtags' || isHashtag;
    let matchingHashtags: Array<{ tag: string; count: number }> = [];

    if (shouldIncludeHashtags) {
      const tagCounts = new Map<string, number>();
      const DEFAULT_POPULAR_TAGS = ['#art', '#photography', '#travel', '#love', '#friends', '#memories', '#music', '#summer', '#vibes', '#cool', '#spotpop', '#canvas', '#creative', '#nature', '#sunset', '#party', '#birthday'];
      for (const tag of DEFAULT_POPULAR_TAGS) {
        tagCounts.set(tag.toLowerCase(), 1);
      }

      for (const s of unlockedSpots) {
        const inlineText = `${s.title || ''} ${s.description || ''} ${s.content?.title || ''} ${s.content?.description || ''}`;
        const inlineMatches = inlineText.match(/#[a-zA-Z0-9_]+/g) || [];
        const spotTags = new Set(
          [...(s.tags || []), ...(s.content?.tags || []), ...inlineMatches]
            .map(t => (t.startsWith('#') ? t : `#${t}`).toLowerCase())
        );
        for (const norm of spotTags) {
          tagCounts.set(norm, (tagCounts.get(norm) || 0) + 1);
        }
      }

      matchingHashtags = Array.from(tagCounts.entries())
        .map(([tag, count]) => ({ tag, count }))
        .filter(item => {
          if (!clean) return true;
          return item.tag.toLowerCase().includes(clean);
        })
        .sort((a, b) => b.count - a.count)
        .slice(0, limit);
    }

    // 3. Locations matching
    const shouldIncludeLocations = type === 'all' || type === 'locations';
    let matchingLocations: Array<{ name: string; spotCount: number }> = [];

    if (shouldIncludeLocations && !isAtMention && !isHashtag) {
      const locCounts = new Map<string, number>();
      const POPULAR_LOCATIONS = [
        'Mumbai, India', 'Delhi, India', 'Bengaluru, India', 'Goa, India',
        'Paris, France', 'New York, USA', 'Tokyo, Japan', 'London, UK',
        'Berlin, Germany', 'Sydney, Australia', 'Dubai, UAE', 'Toronto, Canada'
      ];
      for (const loc of POPULAR_LOCATIONS) {
        locCounts.set(loc, 1);
      }

      for (const s of unlockedSpots) {
        const loc = s.location || s.content?.location;
        if (loc) {
          locCounts.set(loc, (locCounts.get(loc) || 0) + 1);
        }
      }

      matchingLocations = Array.from(locCounts.entries())
        .map(([name, spotCount]) => ({ name, spotCount }))
        .filter(item => {
          if (!clean) return true;
          return item.name.toLowerCase().includes(clean);
        })
        .sort((a, b) => b.spotCount - a.spotCount)
        .slice(0, limit);
    }

    // 4. Spots matching
    const shouldIncludeSpots = (type === 'all' || type === 'spots') && !isAtMention && !isHashtag;
    let matchingSpots: Array<{ id: string; headline: string; title?: string; creatorName: string; imageUrl?: string; tier: string }> = [];

    if (shouldIncludeSpots && clean) {
      matchingSpots = unlockedSpots
        .filter(s => {
          const headline = (s.content?.headline || '').toLowerCase();
          const title = (s.title || s.content?.title || '').toLowerCase();
          const creator = (s.creatorName || '').toLowerCase();
          const description = (s.description || s.content?.description || '').toLowerCase();
          return headline.includes(clean) || title.includes(clean) || creator.includes(clean) || description.includes(clean);
        })
        .slice(0, limit)
        .map(s => ({
          id: s.id,
          headline: s.content?.headline || s.title || s.creatorName,
          title: s.title || s.content?.title,
          description: s.description || s.content?.description,
          creatorName: s.creatorName,
          imageUrl: s.content?.imageUrl,
          tier: s.tier,
        }));
    }

    return {
      users: matchingUsers,
      hashtags: matchingHashtags,
      locations: matchingLocations,
      spots: matchingSpots,
    };
  }

  getUsers(): User[] {
    return this.data.users;
  }

  getUserById(id: string): User | undefined {
    return this.data.users.find(u => u.id === id);
  }

  getUserByUsername(username: string): User | undefined {
    return this.data.users.find(u => u.username?.toLowerCase() === username.toLowerCase());
  }

  getUserByEmail(email: string): User | undefined {
    return this.data.users.find(u => u.email?.toLowerCase() === email.toLowerCase());
  }

  addUser(user: User): User {
    this.data.users.push(user);
    this.save();
    return user;
  }

  updateUser(id: string, updates: Partial<User>): User | null {
    const idx = this.data.users.findIndex(u => u.id === id);
    if (idx === -1) return null;

    const oldUser = this.data.users[idx];
    const oldUsername = oldUser.username;

    this.data.users[idx] = { ...oldUser, ...updates };

    // If username changed, propagate to spots and follows
    if (updates.username && updates.username.toLowerCase() !== oldUsername.toLowerCase()) {
      const newUsername = updates.username.toLowerCase();
      // Update owned spots creatorName if matching oldUsername
      for (const s of this.data.spots) {
        if (s.ownerId === id || s.creatorName.toLowerCase() === oldUsername.toLowerCase()) {
          s.ownerId = id;
          if (updates.displayName) s.creatorName = updates.displayName;
        }
      }
      // Update follows relations
      for (const f of this.data.follows || []) {
        if (f.followerId.toLowerCase() === oldUsername.toLowerCase() || f.followerId.toLowerCase() === `usr_${oldUsername.toLowerCase()}`) {
          f.followerId = id;
        }
        if (f.followingId.toLowerCase() === oldUsername.toLowerCase() || f.followingId.toLowerCase() === `usr_${oldUsername.toLowerCase()}`) {
          f.followingId = id;
        }
      }
    }

    this.save();
    return this.data.users[idx];
  }

  deleteUser(id: string): boolean {
    const idx = this.data.users.findIndex(u => u.id === id);
    if (idx === -1) {
      this.lastDeletedSpotIds = [];
      return false;
    }
    const user = this.data.users[idx];

    // Find all spots owned by this user
    const username = (user.username || '').toLowerCase();
    const ownedSpotIdSet = new Set<string>(user.ownedSpotIds || []);

    const userSpots = this.data.spots.filter(
      s => s.ownerId === id ||
        s.ownerId === user.id ||
        ownedSpotIdSet.has(s.id) ||
        (s.creatorName && s.creatorName.toLowerCase() === username)
    );
    const deletedSpotIds = userSpots.map(s => s.id);
    this.lastDeletedSpotIds = deletedSpotIds;

    // 1. Cascade delete spots from spots array and spatial index
    if (deletedSpotIds.length > 0) {
      const deletedSpotIdsSet = new Set(deletedSpotIds);
      this.data.spots = this.data.spots.filter(s => !deletedSpotIdsSet.has(s.id));
      for (const spotId of deletedSpotIds) {
        this.spatialIndex.remove(spotId);
      }

      // 2. Clean up comments on deleted spots
      if (this.data.comments) {
        this.data.comments = this.data.comments.filter(c => !deletedSpotIdsSet.has(c.spotId));
      }

      // 3. Clean up connectedSpotIds in other spots
      for (const remainingSpot of this.data.spots) {
        if (remainingSpot.connectedSpotIds && remainingSpot.connectedSpotIds.length > 0) {
          remainingSpot.connectedSpotIds = remainingSpot.connectedSpotIds.filter(cid => !deletedSpotIdsSet.has(cid));
        }
      }

      // 4. Clean up reports on deleted spots
      if (this.data.reports) {
        this.data.reports = this.data.reports.filter(r => !r.spotId || !deletedSpotIdsSet.has(r.spotId));
      }

      // 5. Clean up activities on deleted spots
      if (this.data.activity) {
        this.data.activity = this.data.activity.filter(a => !a.spotId || !deletedSpotIdsSet.has(a.spotId));
      }
    }

    // 6. Clean up comments authored by this user
    if (this.data.comments) {
      this.data.comments = this.data.comments.filter(
        c => (c as any).authorId !== id &&
          (c as any).authorId !== user.id &&
          (!c.authorName || c.authorName.toLowerCase() !== username)
      );
    }

    // 7. Clean up activities created by or referencing this user
    if (this.data.activity) {
      this.data.activity = this.data.activity.filter(a => {
        if ((a as any).userId === id || (a as any).userId === user.id) return false;
        if (a.creatorName && a.creatorName.toLowerCase() === username) return false;
        if (a.message && a.message.toLowerCase().includes(`@${username}`)) return false;
        return true;
      });
    }

    // 8. Clean up reports filed by this user
    if (this.data.reports) {
      this.data.reports = this.data.reports.filter(
        r => (!r.reporterUsername || r.reporterUsername.toLowerCase() !== username)
      );
    }

    // 9. Clean up orders placed by this user
    if (this.data.orders) {
      this.data.orders = this.data.orders.filter(o => o.userId !== id && o.userId !== user.id);
    }

    // 10. Clean up follows graph & follow requests
    if (this.data.follows) {
      this.data.follows = this.data.follows.filter(f => f.followerId !== id && f.followingId !== id);
    }
    if ((this.data as any).followRequests) {
      (this.data as any).followRequests = (this.data as any).followRequests.filter(
        (r: any) => r.requesterId !== id && r.targetId !== id
      );
    }

    // 11. Remove user
    this.data.users.splice(idx, 1);

    // 12. Purge unreferenced media from disk
    this.cleanupUnreferencedMedia();

    // 13. Deep integrity sweep to guarantee zero orphaned records
    this.purgeOrphanedData();

    // 14. Persist
    this.save();
    return true;
  }

  deleteUsers(ids: string[]): number {
    const idSet = new Set(ids);
    const usersToDelete = this.data.users.filter(u => idSet.has(u.id));
    if (usersToDelete.length === 0) {
      this.lastDeletedSpotIds = [];
      return 0;
    }

    const usernameSet = new Set(usersToDelete.map(u => (u.username || '').toLowerCase()));
    const ownedSpotIdSet = new Set<string>();
    usersToDelete.forEach(u => {
      u.ownedSpotIds?.forEach(sid => ownedSpotIdSet.add(sid));
    });

    // Find all spots owned by any of these users
    const spotsToDelete = this.data.spots.filter(
      s => (s.ownerId && idSet.has(s.ownerId)) ||
        ownedSpotIdSet.has(s.id) ||
        (s.creatorName && usernameSet.has(s.creatorName.toLowerCase()))
    );
    const deletedSpotIds = spotsToDelete.map(s => s.id);
    this.lastDeletedSpotIds = deletedSpotIds;

    if (deletedSpotIds.length > 0) {
      const deletedSpotIdsSet = new Set(deletedSpotIds);
      this.data.spots = this.data.spots.filter(s => !deletedSpotIdsSet.has(s.id));
      for (const spotId of deletedSpotIds) {
        this.spatialIndex.remove(spotId);
      }

      if (this.data.comments) {
        this.data.comments = this.data.comments.filter(c => !deletedSpotIdsSet.has(c.spotId));
      }

      for (const remainingSpot of this.data.spots) {
        if (remainingSpot.connectedSpotIds && remainingSpot.connectedSpotIds.length > 0) {
          remainingSpot.connectedSpotIds = remainingSpot.connectedSpotIds.filter(cid => !deletedSpotIdsSet.has(cid));
        }
      }

      if (this.data.reports) {
        this.data.reports = this.data.reports.filter(r => !r.spotId || !deletedSpotIdsSet.has(r.spotId));
      }

      if (this.data.activity) {
        this.data.activity = this.data.activity.filter(a => !a.spotId || !deletedSpotIdsSet.has(a.spotId));
      }
    }

    if (this.data.comments) {
      this.data.comments = this.data.comments.filter(
        c => (!(c as any).authorId || !idSet.has((c as any).authorId)) &&
          (!c.authorName || !usernameSet.has(c.authorName.toLowerCase()))
      );
    }

    if (this.data.activity) {
      this.data.activity = this.data.activity.filter(a => {
        if (idSet.has((a as any).userId)) return false;
        if (a.creatorName && usernameSet.has(a.creatorName.toLowerCase())) return false;
        return true;
      });
    }

    if (this.data.reports) {
      this.data.reports = this.data.reports.filter(
        r => (!r.reporterUsername || !usernameSet.has(r.reporterUsername.toLowerCase()))
      );
    }

    if (this.data.orders) {
      this.data.orders = this.data.orders.filter(o => !idSet.has(o.userId));
    }

    if (this.data.follows) {
      this.data.follows = this.data.follows.filter(f => !idSet.has(f.followerId) && !idSet.has(f.followingId));
    }
    if ((this.data as any).followRequests) {
      (this.data as any).followRequests = (this.data as any).followRequests.filter(
        (r: any) => !idSet.has(r.requesterId) && !idSet.has(r.targetId)
      );
    }

    const initialLen = this.data.users.length;
    this.data.users = this.data.users.filter(u => !idSet.has(u.id));
    const deletedCount = initialLen - this.data.users.length;

    this.cleanupUnreferencedMedia();
    this.purgeOrphanedData();
    this.save();
    return deletedCount;
  }

  // Follows & Social Graph
  normalizeUserKey(identifier: string): string {
    const raw = (identifier || '').trim().toLowerCase().replace(/^@/, '');
    const user = this.data.users.find(
      u => u.id.toLowerCase() === raw || u.username.toLowerCase() === raw || u.displayName.toLowerCase() === raw
    );
    if (user) return user.id;
    return `usr_${raw.replace(/[^a-z0-9_]/g, '_')}`;
  }

  followUser(followerInput: string, targetInput: string): {
    followStatus: FollowStatus;
    isFollowing: boolean;
    isRequested: boolean;
    followersCount: number;
    followingCount: number;
    followerUsername?: string;
    followerDisplayName?: string;
    followerAvatar?: string;
    targetUsername?: string;
  } {
    this.data.follows = this.data.follows || [];

    // Strictly enforce registered follower identity (unauthenticated guests cannot follow)
    const followerUser = this.getUserById(followerInput) || this.getUserByUsername(followerInput);
    if (!followerUser) {
      const counts = this.getFollowCounts(targetInput);
      return { followStatus: 'not_following', isFollowing: false, isRequested: false, ...counts };
    }

    const followerId = followerUser.id;
    const targetId = this.normalizeUserKey(targetInput);
    const targetRaw = (targetInput || '').trim().toLowerCase().replace(/^@/, '');

    const isSelf =
      followerId.toLowerCase() === targetId.toLowerCase() ||
      followerUser.username.toLowerCase() === targetRaw ||
      (followerUser.displayName && followerUser.displayName.toLowerCase() === targetRaw) ||
      followerId.toLowerCase() === targetRaw;

    if (!followerId || !targetId || isSelf) {
      const counts = this.getFollowCounts(targetInput);
      return { followStatus: 'not_following', isFollowing: false, isRequested: false, ...counts };
    }

    const existingIdx = this.data.follows.findIndex(
      f => (f.followerId.toLowerCase() === followerId.toLowerCase() || f.followerId.toLowerCase() === followerInput.toLowerCase()) &&
        (f.followingId.toLowerCase() === targetId.toLowerCase() || f.followingId.toLowerCase() === targetInput.toLowerCase())
    );

    let followStatus: FollowStatus = 'not_following';

    if (existingIdx !== -1) {
      // Unfollow or Cancel Request
      this.data.follows.splice(existingIdx, 1);
      followStatus = 'not_following';
    } else {
      // Always create a pending follow request so the creator must accept before unlocking Friends-Only Pops
      const targetUser = this.getUserById(targetId) || this.getUserByUsername(targetInput);
      const followerName = followerUser?.displayName || followerInput;
      const targetName = targetUser?.displayName || targetInput;

      followStatus = 'pending';
      this.data.follows.push({
        id: `flw_req_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        followerId,
        followingId: targetId,
        status: 'pending',
        createdAt: new Date().toISOString(),
      });

      this.addActivity({
        id: `act_${Date.now()}`,
        type: 'shared',
        spotId: 'network',
        creatorName: followerName,
        tier: 'mini_pop',
        message: `${followerName} requested to follow @${targetName}. 📩`,
        timestamp: new Date().toISOString(),
      });
    }

    const counts = this.getFollowCounts(targetInput);

    // Sync counts back to User objects if present
    const tUser = this.data.users.find(u => u.id.toLowerCase() === targetId.toLowerCase() || u.username.toLowerCase() === targetInput.toLowerCase());
    if (tUser) tUser.followersCount = counts.followersCount;

    const fUser = this.data.users.find(u => u.id.toLowerCase() === followerId.toLowerCase() || u.username.toLowerCase() === followerInput.toLowerCase());
    if (fUser) {
      fUser.followingCount = this.data.follows.filter(
        f => (f.status === 'accepted' || !f.status) &&
          (f.followerId.toLowerCase() === followerId.toLowerCase() || f.followerId.toLowerCase() === followerInput.toLowerCase())
      ).length;
    }

    this.save();
    return {
      followStatus,
      isFollowing: (followStatus as FollowStatus) === 'accepted',
      isRequested: followStatus === 'pending',
      followersCount: counts.followersCount,
      followingCount: counts.followingCount,
      followerUsername: fUser?.username || followerInput,
      followerDisplayName: fUser?.displayName || followerInput,
      followerAvatar: fUser?.avatarUrl,
      targetUsername: tUser?.username || targetInput,
    };
  }

  unfollowUser(followerInput: string, targetInput: string): {
    success: boolean;
    followStatus: FollowStatus;
    isFollowing: boolean;
    isRequested: boolean;
    followersCount: number;
    followingCount: number;
  } {
    this.data.follows = this.data.follows || [];

    // Strictly enforce registered follower identity (unauthenticated guests cannot unfollow)
    const followerUser = this.getUserById(followerInput) || this.getUserByUsername(followerInput);
    if (!followerUser) {
      const counts = this.getFollowCounts(targetInput);
      return {
        success: false,
        followStatus: 'not_following',
        isFollowing: false,
        isRequested: false,
        followersCount: counts.followersCount,
        followingCount: counts.followingCount,
      };
    }

    const followerId = followerUser.id;
    const targetId = this.normalizeUserKey(targetInput);

    if (!followerId || !targetId) {
      const counts = this.getFollowCounts(targetInput);
      return {
        success: false,
        followStatus: 'not_following',
        isFollowing: false,
        isRequested: false,
        followersCount: counts.followersCount,
        followingCount: counts.followingCount,
      };
    }

    const initialLen = this.data.follows.length;
    this.data.follows = this.data.follows.filter(
      f => !(
        (f.followerId.toLowerCase() === followerId.toLowerCase() || f.followerId.toLowerCase() === followerInput.toLowerCase()) &&
        (f.followingId.toLowerCase() === targetId.toLowerCase() || f.followingId.toLowerCase() === targetInput.toLowerCase())
      )
    );

    if (this.data.follows.length !== initialLen) {
      // Sync counts back to User records
      const counts = this.getFollowCounts(targetInput);
      const tUser = this.data.users.find(u => u.id.toLowerCase() === targetId.toLowerCase() || u.username.toLowerCase() === targetInput.toLowerCase());
      if (tUser) tUser.followersCount = counts.followersCount;

      const fUser = this.data.users.find(u => u.id.toLowerCase() === followerId.toLowerCase() || u.username.toLowerCase() === followerInput.toLowerCase());
      if (fUser) {
        fUser.followingCount = this.data.follows.filter(
          f => (f.status === 'accepted' || !f.status) &&
            (f.followerId.toLowerCase() === followerId.toLowerCase() || f.followerId.toLowerCase() === followerInput.toLowerCase())
        ).length;
      }
      this.save();
    }

    const counts = this.getFollowCounts(targetInput);
    return {
      success: true,
      followStatus: 'not_following',
      isFollowing: false,
      isRequested: false,
      followersCount: counts.followersCount,
      followingCount: counts.followingCount,
    };
  }

  getFollowStatus(followerInput?: string, targetInput?: string): FollowStatus {
    if (!followerInput || !targetInput) return 'not_following';
    this.data.follows = this.data.follows || [];
    const followerId = this.normalizeUserKey(followerInput);
    const targetId = this.normalizeUserKey(targetInput);
    if (followerId.toLowerCase() === targetId.toLowerCase()) return 'not_following';

    const relation = this.data.follows.find(
      f => (f.followerId.toLowerCase() === followerId.toLowerCase() || f.followerId.toLowerCase() === followerInput.toLowerCase()) &&
        (f.followingId.toLowerCase() === targetId.toLowerCase() || f.followingId.toLowerCase() === targetInput.toLowerCase())
    );

    if (!relation) return 'not_following';
    if (relation.status === 'pending') return 'pending';
    return 'accepted';
  }

  isUserFollowing(followerInput?: string, targetInput?: string): boolean {
    if (!followerInput || !targetInput) return false;
    this.data.follows = this.data.follows || [];
    const followerId = this.normalizeUserKey(followerInput);
    const targetId = this.normalizeUserKey(targetInput);
    return this.data.follows.some(
      f => (f.status === 'accepted' || !f.status) &&
        (f.followerId.toLowerCase() === followerId.toLowerCase() || f.followerId.toLowerCase() === followerInput.toLowerCase()) &&
        (f.followingId.toLowerCase() === targetId.toLowerCase() || f.followingId.toLowerCase() === targetInput.toLowerCase())
    );
  }

  getFollowRequests(targetInput: string): Array<{
    id: string;
    followerId: string;
    followingId: string;
    username: string;
    displayName: string;
    avatarUrl?: string;
    createdAt: string;
  }> {
    this.data.follows = this.data.follows || [];
    const targetId = this.normalizeUserKey(targetInput);
    const pendingRelations = this.data.follows.filter(
      f => f.status === 'pending' &&
        (f.followingId.toLowerCase() === targetId.toLowerCase() || f.followingId.toLowerCase() === targetInput.toLowerCase())
    );

    return pendingRelations.map(r => {
      const u = this.getUserById(r.followerId) || this.getUserByUsername(r.followerId);
      const rawName = r.followerId.replace(/^usr_/, '');
      return {
        id: r.id,
        followerId: r.followerId,
        followingId: r.followingId,
        username: u?.username || rawName,
        displayName: u?.displayName || (rawName.startsWith('v_') ? 'Spot Explorer' : rawName),
        avatarUrl: u?.avatarUrl,
        createdAt: r.createdAt,
      };
    });
  }

  acceptFollowRequest(requestId: string, targetInput: string): {
    success: boolean;
    followerName: string;
    followerId: string;
    followerUsername?: string;
    targetUsername?: string;
    followersCount: number;
    followingCount: number;
  } | null {
    this.data.follows = this.data.follows || [];
    const targetId = this.normalizeUserKey(targetInput);

    const relation = this.data.follows.find(
      f => f.id === requestId &&
        (f.followingId.toLowerCase() === targetId.toLowerCase() || f.followingId.toLowerCase() === targetInput.toLowerCase())
    );

    if (!relation) return null;

    relation.status = 'accepted';
    relation.acceptedAt = new Date().toISOString();

    const followerUser = this.getUserById(relation.followerId) || this.getUserByUsername(relation.followerId);
    const targetUser = this.getUserById(targetId) || this.getUserByUsername(targetInput);
    const followerName = followerUser?.displayName || relation.followerId;
    const targetName = targetUser?.displayName || targetInput;

    this.addActivity({
      id: `act_${Date.now()}`,
      type: 'shared',
      spotId: 'network',
      creatorName: targetName,
      tier: 'mini_pop',
      message: `@${targetName} accepted ${followerName}'s follow request! ✨`,
      timestamp: new Date().toISOString(),
    });

    const counts = this.getFollowCounts(targetInput);
    if (targetUser) targetUser.followersCount = counts.followersCount;
    if (followerUser) {
      followerUser.followingCount = this.data.follows.filter(
        f => (f.status === 'accepted' || !f.status) &&
          (f.followerId.toLowerCase() === followerUser.id.toLowerCase() || f.followerId.toLowerCase() === followerUser.username.toLowerCase())
      ).length;
    }

    this.save();
    return {
      success: true,
      followerName,
      followerId: relation.followerId,
      followerUsername: followerUser?.username || relation.followerId,
      targetUsername: targetUser?.username || targetInput,
      followersCount: counts.followersCount,
      followingCount: counts.followingCount,
    };
  }

  declineFollowRequest(requestId: string, targetInput: string): boolean {
    this.data.follows = this.data.follows || [];
    const targetId = this.normalizeUserKey(targetInput);

    const idx = this.data.follows.findIndex(
      f => f.id === requestId &&
        (f.followingId.toLowerCase() === targetId.toLowerCase() || f.followingId.toLowerCase() === targetInput.toLowerCase())
    );

    if (idx === -1) return false;

    this.data.follows.splice(idx, 1);
    this.save();
    return true;
  }

  removeFollower(followerInput: string, targetInput: string): boolean {
    this.data.follows = this.data.follows || [];
    const followerId = this.normalizeUserKey(followerInput);
    const targetId = this.normalizeUserKey(targetInput);

    const idx = this.data.follows.findIndex(
      f => (f.followerId.toLowerCase() === followerId.toLowerCase() || f.followerId.toLowerCase() === followerInput.toLowerCase()) &&
        (f.followingId.toLowerCase() === targetId.toLowerCase() || f.followingId.toLowerCase() === targetInput.toLowerCase())
    );

    if (idx === -1) return false;

    this.data.follows.splice(idx, 1);

    const counts = this.getFollowCounts(targetInput);
    const tUser = this.data.users.find(u => u.id.toLowerCase() === targetId.toLowerCase() || u.username.toLowerCase() === targetInput.toLowerCase());
    if (tUser) tUser.followersCount = counts.followersCount;

    const fUser = this.data.users.find(u => u.id.toLowerCase() === followerId.toLowerCase() || u.username.toLowerCase() === followerInput.toLowerCase());
    if (fUser) {
      fUser.followingCount = this.data.follows.filter(
        f => (f.status === 'accepted' || !f.status) &&
          (f.followerId.toLowerCase() === followerId.toLowerCase() || f.followerId.toLowerCase() === followerInput.toLowerCase())
      ).length;
    }

    this.save();
    return true;
  }

  setAccountPrivacy(userInput: string, isPrivate: boolean): boolean {
    const user = this.getUserById(userInput) || this.getUserByUsername(userInput);
    if (!user) return false;
    user.isPrivate = isPrivate;
    this.save();
    return true;
  }

  getUserFollowers(targetInput: string): Array<{ id: string; username: string; displayName: string; avatarUrl?: string }> {
    this.data.follows = this.data.follows || [];
    const targetId = this.normalizeUserKey(targetInput);
    const relations = this.data.follows.filter(
      f => (f.status === 'accepted' || !f.status) &&
        (f.followingId.toLowerCase() === targetId.toLowerCase() || f.followingId.toLowerCase() === targetInput.toLowerCase())
    );

    return relations.map(r => {
      const u = this.getUserById(r.followerId);
      if (u) {
        return { id: u.id, username: u.username, displayName: u.displayName, avatarUrl: u.avatarUrl };
      }
      const rawName = r.followerId.replace(/^usr_/, '');
      return {
        id: r.followerId,
        username: rawName,
        displayName: rawName.startsWith('v_') ? 'Spot Explorer' : rawName,
      };
    });
  }

  getUserFollowing(followerInput: string): Array<{ id: string; username: string; displayName: string; avatarUrl?: string }> {
    this.data.follows = this.data.follows || [];
    const followerId = this.normalizeUserKey(followerInput);
    const relations = this.data.follows.filter(
      f => (f.status === 'accepted' || !f.status) &&
        (f.followerId.toLowerCase() === followerId.toLowerCase() || f.followerId.toLowerCase() === followerInput.toLowerCase())
    );

    return relations.map(r => {
      const u = this.getUserById(r.followingId);
      if (u) {
        return { id: u.id, username: u.username, displayName: u.displayName, avatarUrl: u.avatarUrl };
      }
      const rawName = r.followingId.replace(/^usr_/, '');
      return {
        id: r.followingId,
        username: rawName,
        displayName: rawName.startsWith('v_') ? 'Spot Explorer' : rawName,
      };
    });
  }

  getOutgoingRequestedUsernames(followerInput: string): string[] {
    this.data.follows = this.data.follows || [];
    const followerId = this.normalizeUserKey(followerInput);
    const pendingRelations = this.data.follows.filter(
      f =>
        f.status === 'pending' &&
        (f.followerId.toLowerCase() === followerId.toLowerCase() || f.followerId.toLowerCase() === followerInput.toLowerCase())
    );
    return pendingRelations.map(r => {
      const u = this.getUserById(r.followingId) || this.getUserByUsername(r.followingId);
      return u?.username || r.followingId.replace(/^usr_/, '');
    });
  }

  getFollowCounts(userInput: string): { followersCount: number; followingCount: number } {
    this.data.follows = this.data.follows || [];
    const userKey = this.normalizeUserKey(userInput);
    const followersCount = this.data.follows.filter(
      f => (f.status === 'accepted' || !f.status) &&
        (f.followingId.toLowerCase() === userKey.toLowerCase() || f.followingId.toLowerCase() === userInput.toLowerCase())
    ).length;
    const followingCount = this.data.follows.filter(
      f => (f.status === 'accepted' || !f.status) &&
        (f.followerId.toLowerCase() === userKey.toLowerCase() || f.followerId.toLowerCase() === userInput.toLowerCase())
    ).length;
    return { followersCount, followingCount };
  }

  // Orders
  getOrders(): Order[] {
    return this.data.orders;
  }

  getOrderById(id: string): Order | undefined {
    return this.data.orders.find(o => o.id === id);
  }

  addOrder(order: Order): Order {
    this.data.orders.push(order);
    this.save();
    return order;
  }

  updateOrder(id: string, updates: Partial<Order>): Order | null {
    const idx = this.data.orders.findIndex(o => o.id === id);
    if (idx === -1) return null;
    this.data.orders[idx] = { ...this.data.orders[idx], ...updates };
    this.save();
    return this.data.orders[idx];
  }

  deleteOrder(id: string): boolean {
    const idx = this.data.orders.findIndex(o => o.id === id);
    if (idx === -1) return false;
    this.data.orders.splice(idx, 1);
    this.save();
    return true;
  }

  // Reports
  getReports(): ModerationReport[] {
    const validSpotIds = new Set(this.data.spots.map(s => s.id));
    return (this.data.reports || []).filter(r => !r.spotId || r.spotId === 'General' || validSpotIds.has(r.spotId));
  }

  addReport(report: Partial<ModerationReport> & { details: string }): ModerationReport {
    this.data.reports = this.data.reports || [];
    const fullReport: ModerationReport = {
      id: report.id || `rep_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      spotId: report.spotId || 'General',
      reason: report.reason || 'general_help',
      type: report.type || 'help',
      details: report.details,
      reporterEmail: report.reporterEmail,
      reporterUsername: report.reporterUsername,
      status: report.status || 'pending',
      createdAt: report.createdAt || new Date().toISOString(),
    };
    this.data.reports.push(fullReport);
    this.save();
    return fullReport;
  }

  updateReport(id: string, updates: Partial<ModerationReport>): ModerationReport | null {
    this.data.reports = this.data.reports || [];
    const idx = this.data.reports.findIndex(r => r.id === id);
    if (idx === -1) return null;
    this.data.reports[idx] = { ...this.data.reports[idx], ...updates };
    this.save();
    return this.data.reports[idx];
  }

  deleteReport(id: string): boolean {
    this.data.reports = this.data.reports || [];
    const idx = this.data.reports.findIndex(r => r.id === id);
    if (idx === -1) return false;
    this.data.reports.splice(idx, 1);
    this.save();
    return true;
  }

  // Activity - Global feed
  getActivity(): ActivityEvent[] {
    const validSpotIds = new Set(this.data.spots.map(s => s.id));
    return (this.data.activity || [])
      .filter(a => !a.spotId || a.spotId === 'network' || validSpotIds.has(a.spotId))
      .slice(-30)
      .reverse();
  }

  // Personalized Activity - Curated strictly for the viewing user:
  // 1. Pops created by creators the user follows or is friends with
  // 2. Explicit @mentions of the current user
  // 3. Interactions on the current user's spots (likes, shares, comments)
  // 4. Social events directed at or involving the user (follow requests, follow acceptance)
  // 5. Official platform milestones, updates, and feature announcements
  getPersonalizedActivity(viewerInput?: string): ActivityEvent[] {
    const validSpotIds = new Set(this.data.spots.map(s => s.id));
    const allActivities = (this.data.activity || []).filter(
      a => !a.spotId || a.spotId === 'network' || validSpotIds.has(a.spotId)
    );

    if (!viewerInput) {
      // Unauthenticated guest: return only official announcements & milestones without stranger spam
      const guestFeed = allActivities.filter(a =>
        a.type === 'milestone' ||
        (a as any).type === 'system' ||
        (a as any).type === 'announcement' ||
        (a as any).isSystem === true
      );
      if (guestFeed.length === 0) {
        return [
          {
            id: 'act_welcome_guest',
            type: 'milestone',
            creatorName: 'SpotPop',
            tier: 'big_pop',
            message: '🎉 Welcome to SpotPop! Follow friends or create a pop to receive personalized live updates.',
            timestamp: new Date().toISOString(),
          } as ActivityEvent
        ];
      }
      return guestFeed.slice(-20).reverse();
    }

    const cleanInput = viewerInput.trim().toLowerCase();
    const user = this.getUserByUsername(cleanInput) || this.getUserById(cleanInput) || this.getUserByEmail(cleanInput);
    const username = (user?.username || cleanInput).toLowerCase();
    const userId = (user?.id || `usr_${username}`).toLowerCase();
    const displayName = (user?.displayName || username).toLowerCase();

    // 1. Users this person follows or requested to follow
    const followingRelations = (this.data.follows || []).filter(
      f => f.followerId.toLowerCase() === userId.toLowerCase() || f.followerId.toLowerCase() === username
    );
    const followingIds = new Set(followingRelations.map(f => f.followingId.toLowerCase()));
    const followingUsernames = new Set<string>();
    for (const fId of followingIds) {
      const u = this.getUserById(fId);
      if (u) followingUsernames.add(u.username.toLowerCase());
      followingUsernames.add(fId.replace(/^usr_/, '').toLowerCase());
    }

    // 2. Users following this person
    const followerRelations = (this.data.follows || []).filter(
      f => f.followingId.toLowerCase() === userId.toLowerCase() || f.followingId.toLowerCase() === username
    );
    const followerIds = new Set(followerRelations.map(f => f.followerId.toLowerCase()));
    const followerUsernames = new Set<string>();
    for (const fId of followerIds) {
      const u = this.getUserById(fId);
      if (u) followerUsernames.add(u.username.toLowerCase());
      followerUsernames.add(fId.replace(/^usr_/, '').toLowerCase());
    }

    // Combined friend network
    const networkUsernames = new Set([...followingUsernames, ...followerUsernames]);
    const networkIds = new Set([...followingIds, ...followerIds]);

    // 3. User's owned spots
    const userOwnedSpotIds = new Set<string>(user?.ownedSpotIds || []);
    for (const s of this.data.spots) {
      if (
        (s.ownerId && s.ownerId.toLowerCase() === userId) ||
        (s.creatorName && s.creatorName.toLowerCase() === username)
      ) {
        userOwnedSpotIds.add(s.id);
      }
    }

    // 4. Filter activities to only relevant events
    const filtered = allActivities.filter(act => {
      const msg = (act.message || '').toLowerCase();
      const creator = (act.creatorName || '').toLowerCase();

      // Official announcements, milestones, updates, new features
      if (
        act.type === 'milestone' ||
        (act as any).type === 'system' ||
        (act as any).type === 'announcement' ||
        (act as any).isSystem === true
      ) {
        return true;
      }

      // Explicit @mention or tag of current user
      if (
        msg.includes(`@${username}`) ||
        msg.includes(`@${displayName}`) ||
        (username.length > 2 && msg.includes(`@${username.replace(/[^a-z0-9]/g, '')}`))
      ) {
        return true;
      }

      // Network / follow events directed at or involving current user
      if (act.spotId === 'network') {
        if (
          msg.includes(`@${username}`) ||
          msg.includes(displayName) ||
          creator === username
        ) {
          return true;
        }
      }

      // Any interaction on the current user's spot (like, share, comment)
      if (act.spotId && userOwnedSpotIds.has(act.spotId)) {
        return true;
      }

      // Friend (user they follow or who follows them) created a new pop
      if (act.type === 'claimed') {
        if (networkUsernames.has(creator) || creator === username) {
          return true;
        }
      }

      // Friend shared or liked something
      if ((act.type === 'shared' || act.type === 'liked') && followingUsernames.has(creator)) {
        return true;
      }

      return false;
    });

    if (filtered.length === 0) {
      return [
        {
          id: `act_hint_${Date.now()}`,
          type: 'milestone',
          creatorName: 'SpotPop',
          tier: 'mini_pop',
          message: `👋 Hey @${user?.displayName || username}! Follow friends or get mentioned to see real-time updates here.`,
          timestamp: new Date().toISOString(),
        } as ActivityEvent
      ];
    }

    return filtered.slice(-30).reverse();
  }

  addActivity(act: ActivityEvent) {
    this.data.activity.push(act);
    if (this.data.activity.length > 100) {
      this.data.activity = this.data.activity.slice(-50);
    }
    this.save();
  }

  // High-performance placement engine with spatial hash collision detection & concurrency reservation
  allocateCoordinate(
    width: number,
    height: number,
    autoReserve: boolean = false,
    nearSpotId?: string
  ): { x: number; y: number; rotation: number; reservationId?: string } {
    // Generous gap between spots: at least 38px of breathing room on all sides
    const PADDING = 38;

    // 1. If nearSpotId is provided: search available space in that neighbor area first
    if (nearSpotId) {
      const neighbor = this.data.spots.find(s => s.id === nearSpotId && s.status !== 'hidden');
      if (neighbor) {
        const nW = neighbor.width || 170;
        const nH = neighbor.height || 170;

        const stepX = Math.round((nW / 2) + PADDING + (width / 2));
        const stepY = Math.round((nH / 2) + PADDING + (height / 2));

        // Immediate adjacent candidates around the neighbor
        const candidates: Array<{ x: number; y: number }> = [
          { x: neighbor.x + stepX, y: neighbor.y },                  // Right
          { x: neighbor.x - stepX, y: neighbor.y },                  // Left
          { x: neighbor.x, y: neighbor.y + stepY },                  // Bottom
          { x: neighbor.x, y: neighbor.y - stepY },                  // Top
          { x: neighbor.x + stepX, y: neighbor.y - stepY },          // Top-Right
          { x: neighbor.x + stepX, y: neighbor.y + stepY },          // Bottom-Right
          { x: neighbor.x - stepX, y: neighbor.y + stepY },          // Bottom-Left
          { x: neighbor.x - stepX, y: neighbor.y - stepY },          // Top-Left
        ];

        for (const cand of candidates) {
          if (!this.spatialIndex.checkCollision(cand.x, cand.y, width, height, PADDING)) {
            const rotation = Math.round((Math.random() * 7 - 3.5) * 10) / 10;
            let reservationId: string | undefined;
            if (autoReserve) {
              reservationId = this.spatialIndex.reserveCoordinate(cand.x, cand.y, width, height);
            }
            return { x: cand.x, y: cand.y, rotation, reservationId };
          }
        }

        // Search in a tight local ring around the neighbor up to ~550px radius
        const localMaxRadius = Math.max(stepX, stepY) * 2.2;
        let localAngle = Math.random() * Math.PI * 2;
        let localRadius = Math.min(stepX, stepY);
        const localStepAngle = 0.4;
        const localStepRadius = 14;

        while (localRadius <= localMaxRadius) {
          const candX = Math.round(neighbor.x + Math.cos(localAngle) * localRadius);
          const candY = Math.round(neighbor.y + Math.sin(localAngle) * localRadius);

          if (!this.spatialIndex.checkCollision(candX, candY, width, height, PADDING)) {
            const rotation = Math.round((Math.random() * 7 - 3.5) * 10) / 10;
            let reservationId: string | undefined;
            if (autoReserve) {
              reservationId = this.spatialIndex.reserveCoordinate(candX, candY, width, height);
            }
            return { x: candX, y: candY, rotation, reservationId };
          }

          localAngle += localStepAngle;
          localRadius += localStepRadius;
        }

        // If no space is available in that area: do not force overlapping placement.
        // Fall through to the default spiral placement logic ("Unless use whatever logic is now").
      }
    }

    // 2. Default logic: Spiral search outward starting from the center and expanding outward to find open pockets or frontier slots
    let angle = Math.random() * Math.PI * 2;
    let radius = 220;
    const stepAngle = 0.38;
    const stepRadius = 3.6;

    // Search up to radius ~16,000px
    for (let i = 0; i < 4500; i++) {
      const x = Math.round(Math.cos(angle) * radius);
      const y = Math.round(Math.sin(angle) * radius);

      // Fast O(1) collision check against local spatial cells & active reservations
      if (!this.spatialIndex.checkCollision(x, y, width, height, PADDING)) {
        // Subtle organic rotation angle (-3.5 to +3.5 deg)
        const rotation = Math.round((Math.random() * 7 - 3.5) * 10) / 10;
        let reservationId: string | undefined;
        if (autoReserve) {
          reservationId = this.spatialIndex.reserveCoordinate(x, y, width, height);
        }
        return { x, y, rotation, reservationId };
      }

      angle += stepAngle;
      radius += stepRadius;
    }

    // Dynamic frontier placement: place outside the outermost spot extent with guaranteed gap
    const maxExtent = this.data.spots.reduce((max, s) => {
      if (s.status === 'hidden') return max;
      return Math.max(max, Math.hypot(s.x, s.y));
    }, 7500);

    let fallbackRadius = maxExtent + width + PADDING * 2;
    let fallbackAngle = Math.random() * Math.PI * 2;
    let fallbackX = Math.round(Math.cos(fallbackAngle) * fallbackRadius);
    let fallbackY = Math.round(Math.sin(fallbackAngle) * fallbackRadius);

    // Ensure fallback also has 0 collision
    while (this.spatialIndex.checkCollision(fallbackX, fallbackY, width, height, PADDING)) {
      fallbackRadius += PADDING * 2;
      fallbackAngle += 0.5;
      fallbackX = Math.round(Math.cos(fallbackAngle) * fallbackRadius);
      fallbackY = Math.round(Math.sin(fallbackAngle) * fallbackRadius);
    }

    const fallbackRot = Math.round((Math.random() * 6 - 3) * 10) / 10;
    let reservationId: string | undefined;
    if (autoReserve) {
      reservationId = this.spatialIndex.reserveCoordinate(fallbackX, fallbackY, width, height);
    }
    return {
      x: fallbackX,
      y: fallbackY,
      rotation: fallbackRot,
      reservationId,
    };
  }

  // =================== CONNECTED POPS & TAGGING ===================

  canUserConnectSpot(userKey: string, spot: Spot): boolean {
    if (!userKey || !spot) return false;
    const cleanUser = userKey.toLowerCase().replace(/^@/, '');

    // 1. Is user the owner of this spot?
    const isOwner =
      spot.ownerId?.toLowerCase() === cleanUser ||
      spot.ownerId?.toLowerCase() === `usr_${cleanUser}` ||
      spot.creatorName?.toLowerCase() === cleanUser;
    if (isOwner) return true;

    // 2. Is user tagged in this spot?
    const tags = [
      ...(spot.taggedUsers || []),
      ...(spot.content?.taggedUsers || []),
    ].map((t) => t.toLowerCase().replace(/^@/, ''));
    if (tags.includes(cleanUser)) return true;

    // 3. Does user follow the creator of this spot?
    const followsCreator =
      this.isUserFollowing(cleanUser, spot.creatorName) ||
      (spot.ownerId ? this.isUserFollowing(cleanUser, spot.ownerId) : false);
    if (followsCreator) return true;

    return false;
  }

  connectSpots(
    spotAId: string,
    spotBId: string,
    userKey?: string
  ): { success: boolean; error?: string; spotA?: Spot; spotB?: Spot } {
    if (spotAId === spotBId) {
      return { success: false, error: 'Cannot connect a Pop to itself' };
    }

    const spotA = this.getSpotByIdOrSlug(spotAId);
    const spotB = this.getSpotByIdOrSlug(spotBId);

    if (!spotA || !spotB) {
      return { success: false, error: 'One or both Pops were not found' };
    }

    // Permission check: authentication required; user must be authorized on at least one Pop
    // and never connect an unauthorized private or friends-only Pop
    if (!userKey) {
      return {
        success: false,
        error: 'Authentication required to connect Pops.',
      };
    }
    const canA = this.canUserConnectSpot(userKey, spotA);
    const canB = this.canUserConnectSpot(userKey, spotB);
    if (!canA && !canB) {
      return {
        success: false,
        error:
          'You can only connect Pops that you created, are tagged in, or created by creators you follow.',
      };
    }

    const isRestrictedSpot = (spot: Spot) => {
      if (spot.visibility === 'private' || spot.visibility === 'friends_only') return true;
      const owner = spot.ownerId ? this.getUserById(spot.ownerId) : this.getUserByUsername(spot.creatorName);
      return Boolean(owner?.isPrivate);
    };

    if ((!canA && isRestrictedSpot(spotA)) || (!canB && isRestrictedSpot(spotB))) {
      return {
        success: false,
        error: 'Cannot connect a private or friends-only Pop without permission.',
      };
    }

    // Mutual bidirectional connection
    spotA.connectedSpotIds = Array.from(new Set([...(spotA.connectedSpotIds || []), spotB.id]));
    spotB.connectedSpotIds = Array.from(new Set([...(spotB.connectedSpotIds || []), spotA.id]));

    if (spotA.content) {
      spotA.content.connectedSpotIds = spotA.connectedSpotIds;
    }
    if (spotB.content) {
      spotB.content.connectedSpotIds = spotB.connectedSpotIds;
    }

    this.save();
    return { success: true, spotA, spotB };
  }

  disconnectSpots(
    spotAId: string,
    spotBId: string,
    userKey?: string
  ): { success: boolean; error?: string; spotA?: Spot; spotB?: Spot } {
    const spotA = this.getSpotByIdOrSlug(spotAId);
    const spotB = this.getSpotByIdOrSlug(spotBId);

    if (!spotA || !spotB) {
      return { success: false, error: 'One or both Pops were not found' };
    }

    if (!userKey) {
      return { success: false, error: 'Authentication required to disconnect Pops.' };
    }
    const canA = this.canUserConnectSpot(userKey, spotA);
    const canB = this.canUserConnectSpot(userKey, spotB);
    if (!canA && !canB) {
      return { success: false, error: 'Permission denied to disconnect these Pops' };
    }

    spotA.connectedSpotIds = (spotA.connectedSpotIds || []).filter((id) => id !== spotB.id);
    spotB.connectedSpotIds = (spotB.connectedSpotIds || []).filter((id) => id !== spotA.id);

    if (spotA.content) {
      spotA.content.connectedSpotIds = spotA.connectedSpotIds;
    }
    if (spotB.content) {
      spotB.content.connectedSpotIds = spotB.connectedSpotIds;
    }

    this.save();
    return { success: true, spotA, spotB };
  }

  getConnectedSpots(spotId: string, viewerKey?: string): Spot[] {
    const rootSpot = this.getPublicSpotForViewer(spotId, viewerKey);
    if (!rootSpot || rootSpot.isLocked || !rootSpot.connectedSpotIds || rootSpot.connectedSpotIds.length === 0) {
      return [];
    }

    const connected: Spot[] = [];
    for (const id of rootSpot.connectedSpotIds) {
      const resolved = this.getPublicSpotForViewer(id, viewerKey);
      if (resolved) connected.push(resolved);
    }
    return connected;
  }

  getConnectableSpots(userKey: string, currentSpotId?: string): Spot[] {
    if (!userKey) return [];
    const visible = this.getSpots(userKey).filter(
      (s) => s.id !== currentSpotId && !s.isLocked
    );
    return visible.filter((s) => this.canUserConnectSpot(userKey, s));
  }

  getSystemSettings() {
    return this.data.systemSettings;
  }

  // System Stats
  getStats(): CanvasStats {
    const totalCapacity = 300000;
    const miniPopCount = this.data.spots.filter(s => s.tier === 'mini_pop').length;
    const bigPopCount = this.data.spots.filter(s => s.tier === 'big_pop').length;
    const actualClaimed = this.data.spots.length;
    const baseOffset = this.data.systemSettings.initialOffsetClaims || 234700;
    const claimedCount = baseOffset + actualClaimed;
    const spotsLeft = Math.max(0, totalCapacity - claimedCount);

    // Calculate revenue
    const revenueINR = this.data.orders
      .filter(o => o.status === 'paid')
      .reduce((sum, o) => sum + o.amountINR, 0) + (miniPopCount * PRODUCTS.mini_pop.priceINR) + (bigPopCount * PRODUCTS.big_pop.priceINR);

    return {
      onlineCount: Math.max(1, this.data.users.length), // Authentic active community members count
      claimedCount,
      spotsLeft,
      totalCapacity,
      miniPopCount,
      bigPopCount,
      totalRevenueINR: revenueINR,
    };
  }
}

export { Database };
export const db = new Database();
