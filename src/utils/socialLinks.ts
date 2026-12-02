import type { Spot, SpotContent, SpotSocialLinks } from '../types';

export type SocialPlatform = keyof SpotSocialLinks;

export interface SocialPlatformMeta {
  id: SocialPlatform;
  label: string;
  icon: string;
  placeholder: string;
  pillClass: string;
}

export const SOCIAL_PLATFORMS: SocialPlatformMeta[] = [
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    icon: '💬',
    placeholder: '+91 98765 43210 or wa.me/...',
    pillClass:
      'bg-emerald-500/20 hover:bg-emerald-500/35 border-emerald-400/50 text-emerald-200',
  },
  {
    id: 'instagram',
    label: 'Instagram',
    icon: '📸',
    placeholder: '@username or instagram.com/...',
    pillClass:
      'bg-gradient-to-r from-pink-500/25 to-purple-500/25 hover:from-pink-500/40 hover:to-purple-500/40 border-pink-400/50 text-pink-200',
  },
  {
    id: 'facebook',
    label: 'Facebook',
    icon: '📘',
    placeholder: 'username or facebook.com/...',
    pillClass:
      'bg-blue-500/20 hover:bg-blue-500/35 border-blue-400/50 text-blue-200',
  },
  {
    id: 'x',
    label: 'X / Twitter',
    icon: '𝕏',
    placeholder: '@handle or x.com/...',
    pillClass:
      'bg-slate-700/60 hover:bg-slate-600/80 border-white/25 text-white',
  },
  {
    id: 'youtube',
    label: 'YouTube',
    icon: '▶️',
    placeholder: '@channel or youtube.com/...',
    pillClass:
      'bg-rose-500/20 hover:bg-rose-500/35 border-rose-400/50 text-rose-200',
  },
  {
    id: 'website',
    label: 'Website',
    icon: '🌐',
    placeholder: 'https://your-link.com',
    pillClass:
      'bg-cyan-500/20 hover:bg-cyan-500/35 border-cyan-400/50 text-cyan-200',
  },
];

const UNSAFE_SCHEME_REGEX = /^\s*(javascript|data|vbscript|file|about):/i;

/**
 * Resolves user-supplied handle, phone number, or URL into a safe external http(s) URL.
 * Returns null if the input is empty or uses a dangerous URI scheme.
 */
export function normalizeSocialHref(
  platform: SocialPlatform,
  rawValue?: string | null
): string | null {
  const trimmed = (rawValue || '').trim();
  if (!trimmed || UNSAFE_SCHEME_REGEX.test(trimmed)) return null;

  // Allow explicit http:// or https:// URLs after protocol validation
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.toString();
      }
      return null;
    } catch {
      return null;
    }
  }

  // Reject any other explicit unknown scheme (e.g. foo:bar) unless phone digits / domain
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return null;
  }

  switch (platform) {
    case 'whatsapp': {
      if (/^(wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com)\//i.test(trimmed)) {
        return `https://${trimmed}`;
      }
      const digits = trimmed.replace(/[^\d]/g, '');
      if (digits.length < 7) return null;
      return `https://wa.me/${digits}`;
    }
    case 'instagram': {
      if (/^(www\.)?(instagram\.com|instagr\.am)\//i.test(trimmed)) {
        return `https://${trimmed}`;
      }
      const handle = trimmed.replace(/^@+/, '').replace(/\s+/g, '');
      if (!handle) return null;
      return `https://instagram.com/${encodeURIComponent(handle)}`;
    }
    case 'facebook': {
      if (/^(www\.|m\.)?(facebook\.com|fb\.com|fb\.me)\//i.test(trimmed)) {
        return `https://${trimmed}`;
      }
      const handle = trimmed.replace(/^@+/, '').replace(/\s+/g, '');
      if (!handle) return null;
      return `https://facebook.com/${encodeURIComponent(handle)}`;
    }
    case 'x': {
      if (/^(www\.)?(x\.com|twitter\.com)\//i.test(trimmed)) {
        return `https://${trimmed}`;
      }
      const handle = trimmed.replace(/^@+/, '').replace(/\s+/g, '');
      if (!handle) return null;
      return `https://x.com/${encodeURIComponent(handle)}`;
    }
    case 'youtube': {
      if (/^(www\.)?(youtube\.com|youtu\.be)\//i.test(trimmed)) {
        return `https://${trimmed}`;
      }
      const clean = trimmed.replace(/\s+/g, '');
      if (!clean) return null;
      const slug = clean.startsWith('@') ? clean : `@${clean}`;
      return `https://youtube.com/${slug}`;
    }
    case 'website': {
      if (!trimmed.includes('.') || /\s/.test(trimmed)) return null;
      try {
        const parsed = new URL(`https://${trimmed}`);
        return parsed.toString();
      } catch {
        return null;
      }
    }
  }
}

export function sanitizeSocialLinks(
  raw?: SpotSocialLinks | null
): SpotSocialLinks | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const cleaned: SpotSocialLinks = {};
  let count = 0;
  for (const platform of SOCIAL_PLATFORMS) {
    const val = typeof raw[platform.id] === 'string' ? raw[platform.id]!.trim().slice(0, 200) : '';
    if (val && normalizeSocialHref(platform.id, val)) {
      cleaned[platform.id] = val;
      count++;
    }
  }
  return count > 0 ? cleaned : undefined;
}

export interface ResolvedSocialEntry extends SocialPlatformMeta {
  rawValue: string;
  href: string;
}

export function getPopSocialEntries(
  spot?: Partial<Spot> | null,
  content?: Partial<SpotContent> | null
): ResolvedSocialEntry[] {
  const merged: SpotSocialLinks = {
    ...(content?.socialLinks || {}),
    ...(spot?.content?.socialLinks || {}),
    ...(spot?.socialLinks || {}),
  };
  const entries: ResolvedSocialEntry[] = [];
  for (const platform of SOCIAL_PLATFORMS) {
    const rawValue = merged[platform.id]?.trim();
    if (!rawValue) continue;
    const href = normalizeSocialHref(platform.id, rawValue);
    if (href) {
      entries.push({ ...platform, rawValue, href });
    }
  }
  return entries;
}
