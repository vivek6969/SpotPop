/**
 * SpotPop Vulgarity Reduction & Soft-Masking Engine
 *
 * Mandate:
 * Reduce vulgar, abusive, and profane language across Text, Sketches, Comments,
 * Bio, and Titles WITHOUT hard-blocking users, using soft-masking (e.g. f**k, b***h)
 * and gentle non-intrusive warnings.
 */

export interface VulgarityCheckResult {
  hasVulgarity: boolean;
  count: number;
  detectedWords: string[];
  cleanText: string;
  warningMessage?: string;
}

// Comprehensive dictionary of common profanities, vulgarities, slurs, and aggressive insults.
// Standard English + common internet slang + common multilingual expressions.
const VULGAR_PATTERNS: Array<{ regex: RegExp; replacement: (match: string) => string }> = [
  // F-word variants
  {
    regex: /\b(f+[u*@#]+c+k+(?:ing|er|ers|ed|s|y)?|f+[u*@#]+k+|f+u+c+k+i+n)\b/gi,
    replacement: (m) => maskWord(m),
  },
  // Motherfucker variants
  {
    regex: /\b(mother\s*f+[u*@#]+c+k+(?:er|ers|ing)?|mf)\b/gi,
    replacement: (m) => maskWord(m),
  },
  // S-word variants (shit, shitty, bullshit)
  {
    regex: /\b((?:bull)?s+[h*@#]+[i*@#1!]+t+(?:ting|ter|ty|s)?)\b/gi,
    replacement: (m) => maskWord(m),
  },
  // B-word variants (bitch, bitches, bitching)
  {
    regex: /\b(b+[i*@#1!]+t+c+h+(?:es|ing|y)?)\b/gi,
    replacement: (m) => maskWord(m),
  },
  // Ass / Asshole (avoiding classic, grass, pass, asset, assume, assistant, glass)
  {
    regex: /\b(a+[s*@#$]{2,}(?:hole|holes|hat|clown|wipe)?)\b/gi,
    replacement: (m) => maskWord(m),
  },
  // Bastard
  {
    regex: /\b(b+[a*@#]+s+t+[a*@#]+r+d+(?:s)?)\b/gi,
    replacement: (m) => maskWord(m),
  },
  // D-word (dick, dicks, dickhead - avoiding Dickens)
  {
    regex: /\b(d+[i*@#1!]+c+k+(?:head|heads|s)?)\b/gi,
    replacement: (m) => maskWord(m),
  },
  // C-word (cunt, cunts)
  {
    regex: /\b(c+[u*@#]+n+t+(?:s)?)\b/gi,
    replacement: (m) => maskWord(m),
  },
  // P-word (pussy, pussies)
  {
    regex: /\b(p+[u*@#]+s+s+y|p+[u*@#]+s+s+i+e+s)\b/gi,
    replacement: (m) => maskWord(m),
  },
  // Slut, Whore
  {
    regex: /\b(s+l+[u*@#]+t+(?:s|ty)?|w+h+[o*@#0]+r+e+(?:s)?)\b/gi,
    replacement: (m) => maskWord(m),
  },
  // Dipshit, Jackass, Dumbass
  {
    regex: /\b(d+i+p+s+h+i+t|j+a+c+k+a+s+s|d+u+m+b+a+s+s)\b/gi,
    replacement: (m) => maskWord(m),
  },
  // Hate slurs (strictly softened and masked)
  {
    regex: /\b(n+[i*@#1!]+g+g+[e*@#3]+r+(?:s)?|n+[i*@#1!]+g+g+[a*@#]+(?:s)?|f+[a*@#]+g+g+[o*@#0]+t+(?:s)?|f+[a*@#]+g+(?:s)?)\b/gi,
    replacement: (m) => maskWord(m),
  },
  // Common abusive Hinglish / Hindi terms often seen in online canvas abuse
  {
    regex: /\b(c+h+u+t+[i*!1]+y+[a*]+(?:e|on)?|m+a+d+a+r+c+h+[o*0]+d+|b+h+[o*0]+s+d+[i*1!]+k+[e*]+|r+a+n+d+[i*1!]+|g+a+a+n+d+|h+a+r+a+m+[i*1!]+)\b/gi,
    replacement: (m) => maskWord(m),
  },
];

/**
 * Masks a single vulgar word preserving first and last characters and casing.
 * e.g., "fuck" -> "f**k", "FUCK" -> "F**K", "bitch" -> "b***h", "asshole" -> "a*****e"
 */
export function maskWord(word: string): string {
  if (word.length <= 2) {
    return '*'.repeat(word.length);
  }
  const first = word[0];
  const last = word[word.length - 1];
  const middleLen = word.length - 2;
  return `${first}${'*'.repeat(middleLen)}${last}`;
}

/**
 * Checks and softens vulgar language in any text string.
 * Returns cleanText and whether changes were made, without blocking the user.
 */
export function checkAndSoftenVulgarity(text: string | undefined | null): VulgarityCheckResult {
  if (!text || typeof text !== 'string') {
    return {
      hasVulgarity: false,
      count: 0,
      detectedWords: [],
      cleanText: text || '',
    };
  }

  let cleanText = text;
  const detectedWords: string[] = [];

  for (const { regex, replacement } of VULGAR_PATTERNS) {
    cleanText = cleanText.replace(regex, (match) => {
      detectedWords.push(match);
      return replacement(match);
    });
  }

  const hasVulgarity = detectedWords.length > 0;
  const warningMessage = hasVulgarity
    ? '✨ Gentle Notice: We softened some strong language (e.g. f**k) to keep SpotPop welcoming for everyone.'
    : undefined;

  return {
    hasVulgarity,
    count: detectedWords.length,
    detectedWords,
    cleanText,
    warningMessage,
  };
}

/**
 * Convenient shorthand helper that directly returns the softened text.
 */
export function softenVulgarText(text: string | undefined | null): string {
  if (!text) return '';
  return checkAndSoftenVulgarity(text).cleanText;
}

/**
 * Checks if a string contains vulgarity without modifying it.
 */
export function hasVulgarity(text: string | undefined | null): boolean {
  if (!text) return false;
  return checkAndSoftenVulgarity(text).hasVulgarity;
}
