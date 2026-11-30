const fs = require('fs');
const path = require('path');

const DB_FILE = path.resolve(__dirname, '..', 'server-db.json');

const USERS = [
  { id: 'usr_user1', username: 'user1', displayName: 'User 1' },
  { id: 'usr_user2', username: 'user2', displayName: 'User 2' },
  { id: 'usr_user3', username: 'user3', displayName: 'User 3' },
  { id: 'usr_user4', username: 'user4', displayName: 'User 4' },
  { id: 'usr_user5', username: 'user5', displayName: 'User 5' },
];

const SHAPES = ['polaroid', 'acrylic', 'comic', 'gold', 'holographic', 'ticket', 'stamp', 'frameless'];
const FRAMES = ['tape', 'pin', 'clip', 'neon', 'double_tape', 'stamp'];
const BACKGROUNDS = [
  '#FFFFFF', '#FFFDF0', '#FEF08A', '#0A0D14', '#1A1A24', '#F8FAFC',
  'linear-gradient(135deg, #FF2E93, #FF8A00)',
  'linear-gradient(135deg, #00F0FF, #7000FF)',
  'linear-gradient(135deg, #FF6A88, #FF99AC)',
  'linear-gradient(135deg, #F59E0B, #FDE68A)',
  'linear-gradient(135deg, #10B981, #064E3B)',
  'linear-gradient(135deg, #6366F1, #312E81)',
  'linear-gradient(135deg, #EC4899, #8B5CF6)'
];

const EMOJI_POOLS = ['✨', '💖', '🔥', '🌸', '⚡', '💫', '🎨', '🚀', '🌟', '💎', '🎉', '🍀', '🌈', '🦋', '🧸'];

// Generate organic 2D random scatter coordinates without overlapping
function generateScatterPositions(count, existingSpots) {
  const positions = [];
  const placed = existingSpots.map(s => ({ x: s.x, y: s.y }));

  const minDist = 160;
  const maxAttempts = 2000;

  for (let i = 0; i < count; i++) {
    let bestPos = null;
    let attempts = 0;

    while (attempts < maxAttempts) {
      attempts++;
      // Radial distribution expanding as count increases
      const maxRadius = Math.max(2200, 1500 + Math.sqrt(i) * 110);
      const r = Math.pow(Math.random(), 0.6) * maxRadius + 140;
      const angle = Math.random() * Math.PI * 2;
      const jitterX = (Math.random() - 0.5) * 80;
      const jitterY = (Math.random() - 0.5) * 80;

      const candX = Math.round(Math.cos(angle) * r + jitterX);
      const candY = Math.round(Math.sin(angle) * r + jitterY);

      let tooClose = false;
      for (const p of placed) {
        const dx = candX - p.x;
        const dy = candY - p.y;
        if (Math.abs(dx) < minDist && Math.abs(dy) < minDist && (dx * dx + dy * dy < minDist * minDist)) {
          tooClose = true;
          break;
        }
      }

      if (!tooClose) {
        bestPos = { x: candX, y: candY };
        break;
      }
    }

    if (!bestPos) {
      const angle = Math.random() * Math.PI * 2;
      const r = 2500 + Math.random() * 800 + i * 2;
      bestPos = {
        x: Math.round(Math.cos(angle) * r),
        y: Math.round(Math.sin(angle) * r)
      };
    }

    placed.push(bestPos);
    positions.push(bestPos);
  }

  return positions;
}

function run() {
  const TOTAL_COUNT = 1000; // Continuous numbers 1 through 1000
  console.log(`Loading database from ${DB_FILE}...`);
  const rawDb = fs.readFileSync(DB_FILE, 'utf-8');
  const db = JSON.parse(rawDb);
  db.spots = db.spots || [];
  db.users = db.users || [];

  console.log(`Current spots count: ${db.spots.length}`);
  console.log(`Generating ${TOTAL_COUNT} GIF image pops (GIF 1 to GIF 1000)...`);

  const positions = generateScatterPositions(TOTAL_COUNT, db.spots);
  const now = Date.now();
  const newSpots = [];

  // Track owned spots for the 5 users
  const userMap = new Map();
  for (const u of db.users) {
    userMap.set(u.id, u);
  }

  for (let i = 1; i <= TOTAL_COUNT; i++) {
    // Pick random account from the 5 test accounts
    const user = USERS[(i - 1) % USERS.length];
    const pos = positions[i - 1];
    const headline = `GIF ${i}`;
    const url = `https://placehold.co/300x200.gif?text=GIF+${i}`;
    const shape = SHAPES[(i - 1) % SHAPES.length];
    const bg = shape === 'polaroid' ? '#FFFFFF' : BACKGROUNDS[(i - 1) % BACKGROUNDS.length];
    const frame = FRAMES[(i - 1) % FRAMES.length];
    const rotation = parseFloat(((Math.random() * 8) - 4).toFixed(1));

    // Stagger timestamp over last 14 days
    const createdAgoMs = Math.floor(Math.random() * 14 * 24 * 3600 * 1000);
    const createdAt = new Date(now - createdAgoMs).toISOString();

    const views = Math.floor(Math.random() * 2500) + 50;
    const likes = Math.floor(views * (0.12 + Math.random() * 0.2));
    const shares = Math.floor(likes * (0.08 + Math.random() * 0.15));

    // 1-2 random stickers
    const stickers = [];
    const numStickers = (i % 3 === 0) ? 2 : 1;
    for (let s = 0; s < numStickers; s++) {
      stickers.push({
        id: `stk_${now}_${i}_${s}`,
        emojiOrIcon: EMOJI_POOLS[(i * 3 + s) % EMOJI_POOLS.length],
        x: Math.floor(Math.random() * 80) + 40,
        y: Math.floor(Math.random() * 100) + 30,
        size: Math.floor(Math.random() * 12) + 24,
        rotation: Math.floor((Math.random() - 0.5) * 24),
        opacity: 0.95
      });
    }

    const slug = `gif-${i}-${Math.random().toString(36).substring(2, 6)}`;
    const spotId = `sp_gif_${now}_${i}`;

    const spot = {
      id: spotId,
      ownerId: user.id,
      creatorName: user.displayName,
      slug,
      tier: 'big_pop',
      x: pos.x,
      y: pos.y,
      width: 170,
      height: 210,
      rotation,
      shape,
      background: bg,
      visibility: 'public',
      status: 'published',
      moderationStatus: 'approved',
      viewsCount: views,
      likesCount: likes,
      sharesCount: shares,
      allowComments: true,
      commentsCount: Math.floor(Math.random() * 5),
      createdAt,
      title: headline,
      description: `Animated GIF Pop #${i} created by @${user.username} on SpotPop!`,
      content: {
        headline,
        text: `Animated Loop #${i} ✨`,
        author: user.displayName,
        imageUrl: url,
        imageFit: 'cover',
        textColor: (bg === '#0A0D14' || bg === '#1A1A24') ? '#FFFFFF' : '#0F172A',
        fontFamily: 'Caveat',
        fontSize: 22,
        alignment: 'center',
        frameStyle: frame,
        stickers,
        photoOpacity: 1,
        photoZoom: 1,
        photoOffsetX: 0,
        photoOffsetY: 0,
        layers: [],
      }
    };

    newSpots.push(spot);

    // Link spot to the user in database
    const dbUser = userMap.get(user.id);
    if (dbUser) {
      dbUser.ownedSpotIds = dbUser.ownedSpotIds || [];
      if (!dbUser.ownedSpotIds.includes(spotId)) {
        dbUser.ownedSpotIds.push(spotId);
      }
    }
  }

  db.spots.push(...newSpots);

  console.log(`Writing updated database with ${db.spots.length} spots to ${DB_FILE}...`);
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8');
  console.log(`✅ Success! Added ${newSpots.length} GIF spots (from GIF 1 to GIF ${TOTAL_COUNT}). Total spots on canvas: ${db.spots.length}`);
}

run();
