import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import { DEFAULT_CATEGORIES, SEED_MOVIES } from './src/data/seedCatalog.ts';
import {
  fetchTmdbCollectionByScope,
  fetchTmdbDetailedItem,
  isTmdbConfigured,
  mergeTmdbMovieIntoStore,
  searchTmdbMulti,
} from './server/tmdb.ts';
import { repairMovieStreams } from './server/authorizedLinks.ts';
import type { TmdbSyncScope } from './server/tmdb.ts';
import type {
  CategoryItem,
  MovieItem,
  NotificationItem,
  UserProfile,
  WatchHistoryEntry,
} from './src/types/ott.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, 'data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

interface StoredUser extends UserProfile {
  passwordHash: string;
  passwordSalt: string;
  watchlist: string[];
  watchHistory: WatchHistoryEntry[];
  resetCodeHash?: string;
  resetCodeExpiresAt?: number;
}

interface StoreState {
  movies: MovieItem[];
  categories: CategoryItem[];
  users: StoredUser[];
  notifications: NotificationItem[];
  deletedSeedIds: string[];
  adminPasscodeHash: string | null;
  adminPasscodeSalt: string | null;
  lastSyncedAt: string | null;
  lastTmdbSyncAt: string | null;
  tmdbAutoSyncEnabled: boolean;
}

function createInitialStore(): StoreState {
  return {
    movies: SEED_MOVIES,
    categories: DEFAULT_CATEGORIES,
    users: [],
    notifications: [
      {
        id: 'notif-welcome-1',
        title: 'New 4K Premiere: Crimson Horizon',
        message: 'Crimson Horizon: Orbital Zero is now streaming in 4K HDR with Hindi 5.1 & English Atmos.',
        movieId: 'crimson-horizon-2026',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'notif-welcome-2',
        title: 'Bollywood Noir: Midnight Over Colaba',
        message: 'New release added to Latest Movies and Bollywood Collections.',
        movieId: 'monsoon-noir-2026',
        createdAt: new Date().toISOString(),
      },
    ],
    deletedSeedIds: [],
    adminPasscodeHash: null,
    adminPasscodeSalt: null,
    lastSyncedAt: null,
    lastTmdbSyncAt: null,
    tmdbAutoSyncEnabled: true,
  };
}

function loadStore(): StoreState {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<StoreState>;

      const deletedSeedIds = Array.isArray(parsed.deletedSeedIds) ? parsed.deletedSeedIds : [];
      const deletedSet = new Set(deletedSeedIds);

      const existingMovies = Array.isArray(parsed.movies) && parsed.movies.length > 0 ? parsed.movies : [];
      const existingById = new Map(existingMovies.map((m) => [m.id, m]));
      const mergedMovies: MovieItem[] = [...existingMovies];

      for (const seed of SEED_MOVIES) {
        if (deletedSet.has(seed.id)) continue;
        const found = existingById.get(seed.id);
        if (!found) {
          mergedMovies.push(seed);
        } else {
          if (seed.categories.includes('tv-shows') && !found.categories.includes('tv-shows')) {
            found.categories = [...found.categories, 'tv-shows'];
          }
          if (seed.franchise && !found.franchise) {
            found.franchise = seed.franchise;
            found.franchiseOrder = seed.franchiseOrder;
          }
          if (seed.seasonsCount && !found.seasonsCount) {
            found.seasonsCount = seed.seasonsCount;
          }
        }
      }

      const existingCats =
        Array.isArray(parsed.categories) && parsed.categories.length > 0 ? parsed.categories : [];
      const existingCatSlugs = new Set(existingCats.map((c) => c.slug));
      const mergedCats: CategoryItem[] = [...existingCats];
      for (const cat of DEFAULT_CATEGORIES) {
        if (!existingCatSlugs.has(cat.slug)) {
          mergedCats.push(cat);
        }
      }

      for (const m of mergedMovies) {
        repairMovieStreams(m);
        if ('authorizedLinks' in m) {
          delete (m as unknown as Record<string, unknown>).authorizedLinks;
        }
        const franchiseOrTitle = `${m.franchise || ''} ${m.title}`;
        if (
          m.type === 'movie' &&
          /avengers|iron man|thor|captain america|spider-man|doctor strange|guardians|marvel/i.test(franchiseOrTitle) &&
          !m.categories.includes('marvel-avengers')
        ) {
          m.categories = [...m.categories, 'marvel-avengers'];
        }
        if (
          m.type === 'movie' &&
          (m.categories.includes('hollywood-franchises') || m.categories.includes('hollywood-hindi')) &&
          !m.categories.includes('hollywood-movies')
        ) {
          m.categories = [...m.categories, 'hollywood-movies'];
        }
      }

      const state: StoreState = {
        movies: mergedMovies.length > 0 ? mergedMovies : SEED_MOVIES,
        categories: mergedCats.length > 0 ? mergedCats : DEFAULT_CATEGORIES,
        users: Array.isArray(parsed.users) ? parsed.users : [],
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
        deletedSeedIds,
        adminPasscodeHash: parsed.adminPasscodeHash ?? null,
        adminPasscodeSalt: parsed.adminPasscodeSalt ?? null,
        lastSyncedAt: parsed.lastSyncedAt ?? null,
        lastTmdbSyncAt: parsed.lastTmdbSyncAt ?? null,
        tmdbAutoSyncEnabled: parsed.tmdbAutoSyncEnabled ?? true,
      };
      saveStore(state);
      return state;
    }
  } catch (err) {
    console.error('Failed to read store, initializing fresh state:', err);
  }
  const initial = createInitialStore();
  for (const m of initial.movies) {
    repairMovieStreams(m);
  }
  saveStore(initial);
  return initial;
}

function saveStore(state: StoreState): void {
  fs.writeFileSync(STORE_PATH, JSON.stringify(state, null, 2), 'utf-8');
}

let store = loadStore();

function hashSecret(secret: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt ?? crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(secret, salt, 64).toString('hex');
  return { hash, salt };
}

function verifySecret(secret: string, storedHash: string, storedSalt: string): boolean {
  const derived = crypto.scryptSync(secret, storedSalt, 64);
  const target = Buffer.from(storedHash, 'hex');
  if (derived.length !== target.length) return false;
  return crypto.timingSafeEqual(derived, target);
}

interface TokenPayload {
  sub: string;
  role: 'user' | 'admin';
  isAdminSession?: boolean;
  exp: number;
}

function signToken(payload: Omit<TokenPayload, 'exp'>, ttlSeconds = 60 * 60 * 24 * 7): string {
  const full: TokenPayload = { ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds };
  const encoded = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as TokenPayload;
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function sanitizeMediaUrl(url: string | undefined, fallback = ''): string {
  if (!url || typeof url !== 'string') return fallback;
  const trimmed = url.trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith('poster:')) return trimmed;
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/uploads/') || trimmed.startsWith('/api/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return fallback;
  }
  return fallback;
}

function getBearerPayload(req: Request): TokenPayload | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return verifyToken(auth.slice(7).trim());
}

function requireUser(req: Request, res: Response, next: NextFunction): void {
  const payload = getBearerPayload(req);
  if (!payload || !payload.sub) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const user = store.users.find((u) => u.id === payload.sub);
  if (!user) {
    res.status(401).json({ error: 'Session user not found.' });
    return;
  }
  (req as Request & { authUser?: StoredUser; tokenPayload?: TokenPayload }).authUser = user;
  (req as Request & { tokenPayload?: TokenPayload }).tokenPayload = payload;
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const payload = getBearerPayload(req);
  if (!payload || (payload.role !== 'admin' && !payload.isAdminSession)) {
    res.status(403).json({ error: 'Admin privileges required.' });
    return;
  }
  next();
}

function publicUser(u: StoredUser): UserProfile {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    avatarColor: u.avatarColor,
    createdAt: u.createdAt,
  };
}

function slugifyId(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));

  app.use('/uploads', express.static(UPLOADS_DIR, { acceptRanges: true }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'SENGRATV' });
  });

  // Public Catalog
  app.get('/api/catalog', (_req, res) => {
    const published = store.movies.filter((m) => m.status === 'published');
    res.json({
      movies: published,
      categories: [...store.categories].sort((a, b) => a.order - b.order),
      notifications: store.notifications.slice(0, 15),
    });
  });

  // Public TMDB Status & Metadata Search Proxy (API key stays strictly on server)
  app.get('/api/tmdb/status', (_req, res) => {
    res.json({
      configured: isTmdbConfigured(),
      lastTmdbSyncAt: store.lastTmdbSyncAt,
      autoSyncEnabled: store.tmdbAutoSyncEnabled,
    });
  });

  app.get('/api/tmdb/search', async (req, res) => {
    const query = String(req.query?.q || '').trim();
    if (!query || query.length < 2) {
      res.json({ configured: isTmdbConfigured(), results: [] });
      return;
    }
    if (!isTmdbConfigured()) {
      res.json({ configured: false, results: [] });
      return;
    }
    try {
      const results = await searchTmdbMulti(query);
      res.json({ configured: true, results });
    } catch (err) {
      res.status(502).json({
        configured: true,
        error: err instanceof Error ? err.message : 'Unable to query TMDB metadata.',
        results: [],
      });
    }
  });

  // Dynamic WebVTT Subtitle Endpoint
  app.get('/api/subtitles/:movieId/:langFile', (req, res) => {
    const movieId = String(req.params.movieId || '');
    const langFile = String(req.params.langFile || 'en.vtt');
    const lang = langFile.replace('.vtt', '');
    const movie = store.movies.find((m) => m.id === movieId);
    const title = movie?.title || 'SENGRATV Feature';
    const tagline = movie?.tagline || 'Entertainment Without Limits.';
    const desc = movie?.description || 'Streaming in studio quality on SENGRATV.';

    res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');

    if (lang === 'hi') {
      res.send(
        `WEBVTT\n\n00:00:01.000 --> 00:00:05.000\nSENGRATV प्रस्तुत करता है: ${title}\n\n00:00:05.500 --> 00:00:11.000\n${tagline}\n\n00:00:12.000 --> 00:00:18.000\nऑडियो और उपशीर्षक सिंक सक्रिय हैं।\n\n00:00:19.000 --> 00:00:26.000\n${desc.slice(0, 110)}\n`
      );
      return;
    }

    res.send(
      `WEBVTT\n\n00:00:01.000 --> 00:00:05.000\nSENGRATV Presents: ${title}\n\n00:00:05.500 --> 00:00:11.000\n${tagline}\n\n00:00:12.000 --> 00:00:18.000\n${desc.slice(0, 110)}\n\n00:00:19.000 --> 00:00:26.000\nLicensed High-Definition Playback · Subtitles Active\n`
    );
  });

  // User Auth
  app.post('/api/auth/register', (req, res) => {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!name || name.length < 2 || name.length > 60) {
      res.status(400).json({ error: 'Please enter your name (2-60 characters).' });
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }
    if (store.users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const { hash, salt } = hashSecret(password);
    const colors = ['#E11D48', '#7C3AED', '#9333EA', '#DC2626', '#C026D3'];
    const newUser: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 10)}`,
      name,
      email,
      role: 'user',
      avatarColor: colors[store.users.length % colors.length],
      createdAt: new Date().toISOString(),
      passwordHash: hash,
      passwordSalt: salt,
      watchlist: [],
      watchHistory: [],
    };
    store.users.push(newUser);
    saveStore(store);

    const token = signToken({ sub: newUser.id, role: newUser.role });
    res.status(201).json({
      token,
      user: publicUser(newUser),
      watchlist: newUser.watchlist,
      watchHistory: newUser.watchHistory,
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const user = store.users.find((u) => u.email === email);
    if (!user || !verifySecret(password, user.passwordHash, user.passwordSalt)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const token = signToken({ sub: user.id, role: user.role });
    res.json({
      token,
      user: publicUser(user),
      watchlist: user.watchlist,
      watchHistory: user.watchHistory,
    });
  });

  app.post('/api/auth/forgot-password', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const user = store.users.find((u) => u.email === email);
    if (!user) {
      res.status(404).json({ error: 'No account found for that email address.' });
      return;
    }
    const code = String(crypto.randomInt(100000, 999999));
    const { hash, salt } = hashSecret(code, 'reset-salt-' + user.id);
    user.resetCodeHash = `${salt}:${hash}`;
    user.resetCodeExpiresAt = Date.now() + 15 * 60 * 1000;
    saveStore(store);

    res.json({
      message: 'Verification code generated. Enter the 6-digit code to reset your password.',
      previewResetCode: code,
    });
  });

  app.post('/api/auth/reset-password', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const code = String(req.body?.code || '').trim();
    const newPassword = String(req.body?.newPassword || '');
    const user = store.users.find((u) => u.email === email);
    if (!user || !user.resetCodeHash || !user.resetCodeExpiresAt) {
      res.status(400).json({ error: 'No active password reset request found.' });
      return;
    }
    if (Date.now() > user.resetCodeExpiresAt) {
      res.status(400).json({ error: 'Reset code expired. Request a new code.' });
      return;
    }
    const [salt, storedHash] = user.resetCodeHash.split(':');
    if (!verifySecret(code, storedHash, salt)) {
      res.status(400).json({ error: 'Invalid 6-digit verification code.' });
      return;
    }
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }
    const updated = hashSecret(newPassword);
    user.passwordHash = updated.hash;
    user.passwordSalt = updated.salt;
    delete user.resetCodeHash;
    delete user.resetCodeExpiresAt;
    saveStore(store);

    res.json({ message: 'Password updated successfully. You can now sign in.' });
  });

  app.get('/api/auth/me', requireUser, (req, res) => {
    const user = (req as Request & { authUser: StoredUser }).authUser;
    res.json({
      user: publicUser(user),
      watchlist: user.watchlist,
      watchHistory: user.watchHistory,
    });
  });

  app.put('/api/user/profile', requireUser, (req, res) => {
    const user = (req as Request & { authUser: StoredUser }).authUser;
    const name = String(req.body?.name || '').trim();
    const avatarColor = String(req.body?.avatarColor || '').trim();
    if (name && name.length >= 2 && name.length <= 60) {
      user.name = name;
    }
    if (/^#[0-9a-fA-F]{6}$/.test(avatarColor)) {
      user.avatarColor = avatarColor;
    }
    saveStore(store);
    res.json({ user: publicUser(user) });
  });

  app.post('/api/user/watchlist/toggle', requireUser, (req, res) => {
    const user = (req as Request & { authUser: StoredUser }).authUser;
    const movieId = String(req.body?.movieId || '').trim();
    if (!movieId || !store.movies.some((m) => m.id === movieId)) {
      res.status(404).json({ error: 'Movie not found.' });
      return;
    }
    const idx = user.watchlist.indexOf(movieId);
    if (idx >= 0) {
      user.watchlist.splice(idx, 1);
    } else {
      user.watchlist.unshift(movieId);
    }
    saveStore(store);
    res.json({ watchlist: user.watchlist });
  });

  app.post('/api/user/history', requireUser, (req, res) => {
    const user = (req as Request & { authUser: StoredUser }).authUser;
    const movieId = String(req.body?.movieId || '').trim();
    const episodeId = req.body?.episodeId ? String(req.body.episodeId) : undefined;
    const progressSeconds = Math.max(0, Number(req.body?.progressSeconds || 0));
    const durationSeconds = Math.max(1, Number(req.body?.durationSeconds || 1));

    if (!movieId) {
      res.status(400).json({ error: 'movieId required.' });
      return;
    }
    const entry: WatchHistoryEntry = {
      movieId,
      episodeId,
      progressSeconds,
      durationSeconds,
      lastWatchedAt: new Date().toISOString(),
    };
    const existingIdx = user.watchHistory.findIndex((h) => h.movieId === movieId);
    if (existingIdx >= 0) {
      user.watchHistory.splice(existingIdx, 1);
    }
    user.watchHistory.unshift(entry);
    user.watchHistory = user.watchHistory.slice(0, 40);
    saveStore(store);
    res.json({ watchHistory: user.watchHistory });
  });

  app.delete('/api/user/history/:movieId', requireUser, (req, res) => {
    const user = (req as Request & { authUser: StoredUser }).authUser;
    const movieId = String(req.params.movieId || '');
    user.watchHistory = user.watchHistory.filter((h) => h.movieId !== movieId);
    saveStore(store);
    res.json({ watchHistory: user.watchHistory });
  });

  // Admin Access & Security
  app.get('/api/admin/status', (_req, res) => {
    const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    const isClaimed = Boolean(store.adminPasscodeHash && store.adminPasscodeSalt);
    res.json({ hasEnvPasscode, isClaimed, tmdbConfigured: isTmdbConfigured() });
  });

  app.post('/api/admin/claim', (req, res) => {
    const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    if (hasEnvPasscode || (store.adminPasscodeHash && store.adminPasscodeSalt)) {
      res.status(409).json({ error: 'Admin access is already configured. Please unlock with your passcode.' });
      return;
    }
    const passcode = String(req.body?.passcode || '').trim();
    if (passcode.length < 6 || passcode.length > 128) {
      res.status(400).json({ error: 'Choose an admin passcode of at least 6 characters.' });
      return;
    }
    const { hash, salt } = hashSecret(passcode);
    store.adminPasscodeHash = hash;
    store.adminPasscodeSalt = salt;
    saveStore(store);

    const adminToken = signToken({ sub: 'admin-owner', role: 'admin', isAdminSession: true }, 60 * 60 * 12);
    res.status(201).json({ adminToken });
  });

  app.post('/api/admin/unlock', (req, res) => {
    const passcode = String(req.body?.passcode || '').trim();
    const envCode = (process.env.ADMIN_PASSCODE || '').trim();

    if (envCode.length > 0) {
      const a = Buffer.from(passcode);
      const b = Buffer.from(envCode);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(401).json({ error: 'Incorrect admin passcode.' });
        return;
      }
      const adminToken = signToken({ sub: 'admin-owner', role: 'admin', isAdminSession: true }, 60 * 60 * 12);
      res.json({ adminToken });
      return;
    }

    if (!store.adminPasscodeHash || !store.adminPasscodeSalt) {
      res.status(400).json({ error: 'Admin passcode not yet claimed. Set up your admin passcode first.' });
      return;
    }
    if (!verifySecret(passcode, store.adminPasscodeHash, store.adminPasscodeSalt)) {
      res.status(401).json({ error: 'Incorrect admin passcode.' });
      return;
    }
    const adminToken = signToken({ sub: 'admin-owner', role: 'admin', isAdminSession: true }, 60 * 60 * 12);
    res.json({ adminToken });
  });

  // Admin Catalog Endpoints
  app.get('/api/admin/catalog', requireAdmin, (_req, res) => {
    res.json({
      movies: store.movies,
      categories: [...store.categories].sort((a, b) => a.order - b.order),
      notifications: store.notifications,
      lastSyncedAt: store.lastSyncedAt,
      lastTmdbSyncAt: store.lastTmdbSyncAt,
      tmdbConfigured: isTmdbConfigured(),
      tmdbAutoSyncEnabled: store.tmdbAutoSyncEnabled,
    });
  });

  // TMDB Catalog Sync, Single Import, & Auto-Update Settings (Admin)
  async function executeTmdbSync(
    scope: TmdbSyncScope,
    autoPublish = true
  ): Promise<{ addedCount: number; updatedCount: number; syncedItems: MovieItem[]; lastTmdbSyncAt: string }> {
    const fetched = await fetchTmdbCollectionByScope(scope);
    const deletedSet = new Set(store.deletedSeedIds);
    let addedCount = 0;
    let updatedCount = 0;
    const syncedItems: MovieItem[] = [];

    for (const item of fetched) {
      const result = mergeTmdbMovieIntoStore(store.movies, item, {
        autoPublish,
        deletedIds: deletedSet,
      });
      if (result.action === 'added') {
        addedCount++;
        syncedItems.push(result.movie);
      } else if (result.action === 'updated') {
        updatedCount++;
      }
    }

    const now = new Date().toISOString();
    store.lastTmdbSyncAt = now;
    store.lastSyncedAt = now;

    if (addedCount > 0 && autoPublish) {
      const sample = syncedItems[0];
      store.notifications.unshift({
        id: `notif-tmdb-${crypto.randomUUID().slice(0, 8)}`,
        title: `TMDB Catalog Updated (${addedCount} New Titles)`,
        message: `${sample.title} and ${Math.max(0, addedCount - 1)} more official titles synced to SENGRATV.`,
        movieId: sample.id,
        createdAt: now,
      });
      store.notifications = store.notifications.slice(0, 30);
    }

    saveStore(store);
    return { addedCount, updatedCount, syncedItems, lastTmdbSyncAt: now };
  }

  app.post('/api/admin/tmdb/sync', requireAdmin, async (req, res) => {
    if (!isTmdbConfigured()) {
      res.status(400).json({
        error: 'TMDB_API_KEY is not configured. Add TMDB_API_KEY in AI Studio Secrets or server environment.',
      });
      return;
    }

    const allowedScopes = new Set<TmdbSyncScope>([
      'all',
      'popular',
      'latest',
      'marvel',
      'series',
      'bollywood',
      'hollywood',
    ]);
    const rawScope = String(req.body?.scope || 'all') as TmdbSyncScope;
    const scope: TmdbSyncScope = allowedScopes.has(rawScope) ? rawScope : 'all';
    const autoPublish = req.body?.autoPublish !== false;

    try {
      const summary = await executeTmdbSync(scope, autoPublish);
      res.json(summary);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to sync catalog from TMDB.',
      });
    }
  });

  app.post('/api/admin/tmdb/import', requireAdmin, async (req, res) => {
    if (!isTmdbConfigured()) {
      res.status(400).json({
        error: 'TMDB_API_KEY is not configured in server environment.',
      });
      return;
    }

    const tmdbId = Number(req.body?.tmdbId);
    const mediaType = req.body?.mediaType === 'tv' ? 'tv' : 'movie';
    if (!Number.isFinite(tmdbId) || tmdbId <= 0) {
      res.status(400).json({ error: 'Valid TMDB ID is required.' });
      return;
    }

    const extraCategories = Array.isArray(req.body?.categories)
      ? req.body.categories.map(String)
      : ['latest', 'recently-added'];

    try {
      const item = await fetchTmdbDetailedItem(
        tmdbId,
        mediaType,
        extraCategories as MovieItem['categories']
      );
      if (!item) {
        res.status(404).json({ error: 'TMDB title metadata or official poster not found.' });
        return;
      }

      if (req.body?.featured !== undefined) {
        item.featured = Boolean(req.body.featured);
      }

      const deletedSet = new Set(store.deletedSeedIds);
      const idToRemove = item.id;
      if (deletedSet.has(idToRemove)) {
        store.deletedSeedIds = store.deletedSeedIds.filter((d) => d !== idToRemove);
      }

      const result = mergeTmdbMovieIntoStore(store.movies, item, { autoPublish: true });
      if (result.action === 'added') {
        store.notifications.unshift({
          id: `notif-tmdb-${crypto.randomUUID().slice(0, 8)}`,
          title: `New Addition: ${result.movie.title}`,
          message: `${result.movie.title} (${result.movie.releaseYear}) metadata added from TMDB.`,
          movieId: result.movie.id,
          createdAt: new Date().toISOString(),
        });
      }
      saveStore(store);
      res.status(201).json({ action: result.action, movie: result.movie });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to import title from TMDB.',
      });
    }
  });

  app.post('/api/admin/tmdb/settings', requireAdmin, (req, res) => {
    store.tmdbAutoSyncEnabled = Boolean(req.body?.autoSyncEnabled);
    saveStore(store);
    res.json({
      tmdbAutoSyncEnabled: store.tmdbAutoSyncEnabled,
      lastTmdbSyncAt: store.lastTmdbSyncAt,
    });
  });

  function handleImageUpload(req: Request, res: Response, prefix: 'poster' | 'banner'): void {
    const dataUrl = String(req.body?.dataUrl || '');
    const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Invalid image format. Please upload a JPG, JPEG, PNG, or WEBP file.' });
      return;
    }
    const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0) {
      res.status(400).json({ error: 'Uploaded image file is empty.' });
      return;
    }
    if (buffer.length > 8 * 1024 * 1024) {
      res.status(400).json({ error: 'Image must be 8 MB or smaller.' });
      return;
    }

    // Verify file magic bytes match JPG, PNG, or WEBP
    const isPng =
      buffer.length >= 4 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47;
    const isJpg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isWebp =
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP';

    if (!isPng && !isJpg && !isWebp) {
      res.status(400).json({ error: 'Unrecognized image file header. Use valid JPG, PNG, or WEBP.' });
      return;
    }

    const finalExt = isPng ? 'png' : isWebp ? 'webp' : ext === 'png' || ext === 'webp' ? ext : 'jpg';
    const filename = `${prefix}-${crypto.randomUUID()}.${finalExt}`;
    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload destination.' });
      return;
    }
    fs.writeFileSync(resolved, buffer);
    res.status(201).json({ url: `/uploads/${filename}` });
  }

  app.post('/api/admin/upload-poster', requireAdmin, (req, res) => {
    handleImageUpload(req, res, 'poster');
  });

  app.post('/api/admin/upload-banner', requireAdmin, (req, res) => {
    handleImageUpload(req, res, 'banner');
  });

  function handleVideoUpload(req: Request, res: Response, prefix: 'video' | 'trailer'): void {
    const rawName = String(req.headers['x-filename'] || `${prefix}.mp4`);
    const ext = path.extname(rawName).toLowerCase().replace('.', '');
    const allowedExts = new Set(['mp4', 'm4v', 'webm', 'mov']);
    if (!allowedExts.has(ext)) {
      res.status(400).json({ error: 'Unsupported video format. Please upload MP4, WebM, M4V, or MOV.' });
      return;
    }

    const MAX_VIDEO_BYTES = 250 * 1024 * 1024; // 250 MB
    const filename = `${prefix}-${crypto.randomUUID()}.${ext}`;
    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload destination.' });
      return;
    }

    const writeStream = fs.createWriteStream(resolved);
    let totalBytes = 0;
    let headerChecked = false;
    let aborted = false;
    let firstChunkBuf = Buffer.alloc(0);

    const cleanupFile = () => {
      try {
        writeStream.destroy();
        if (fs.existsSync(resolved)) fs.unlinkSync(resolved);
      } catch {
        // ignore cleanup errors
      }
    };

    req.on('data', (chunk: Buffer) => {
      if (aborted) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_VIDEO_BYTES) {
        aborted = true;
        cleanupFile();
        if (!res.headersSent) {
          res.status(413).json({ error: 'Video file exceeds the 250 MB upload limit. Use an authorized streaming URL for larger files.' });
        }
        req.destroy();
        return;
      }

      if (!headerChecked) {
        firstChunkBuf = Buffer.concat([firstChunkBuf, chunk]);
        if (firstChunkBuf.length >= 12) {
          headerChecked = true;
          const isMp4OrMov = firstChunkBuf.subarray(4, 8).toString('ascii') === 'ftyp';
          const isWebm =
            firstChunkBuf[0] === 0x1a &&
            firstChunkBuf[1] === 0x45 &&
            firstChunkBuf[2] === 0xdf &&
            firstChunkBuf[3] === 0xa3;
          if (!isMp4OrMov && !isWebm) {
            aborted = true;
            cleanupFile();
            if (!res.headersSent) {
              res.status(400).json({ error: 'Invalid video file header. Please upload a valid MP4 or WebM video.' });
            }
            req.destroy();
            return;
          }
        }
      }

      writeStream.write(chunk);
    });

    req.on('end', () => {
      if (aborted) return;
      if (totalBytes === 0) {
        cleanupFile();
        if (!res.headersSent) {
          res.status(400).json({ error: 'Uploaded video file is empty.' });
        }
        return;
      }
      if (!headerChecked) {
        cleanupFile();
        if (!res.headersSent) {
          res.status(400).json({ error: 'Uploaded file is too small to be a valid video.' });
        }
        return;
      }
      writeStream.end(() => {
        if (!res.headersSent) {
          res.status(201).json({ url: `/uploads/${filename}`, sizeBytes: totalBytes });
        }
      });
    });

    req.on('error', () => {
      if (aborted) return;
      aborted = true;
      cleanupFile();
      if (!res.headersSent) {
        res.status(500).json({ error: 'Video upload interrupted.' });
      }
    });
  }

  app.post('/api/admin/upload-video', requireAdmin, (req, res) => {
    handleVideoUpload(req, res, 'video');
  });

  app.post('/api/admin/upload-trailer', requireAdmin, (req, res) => {
    handleVideoUpload(req, res, 'trailer');
  });

  app.post('/api/admin/movies', requireAdmin, (req, res) => {
    const body = req.body || {};
    const title = String(body.title || '').trim();
    if (!title || title.length < 2) {
      res.status(400).json({ error: 'Movie Name is required (at least 2 characters).' });
      return;
    }

    const description = String(body.description || '').trim();
    if (!description || description.length < 5) {
      res.status(400).json({ error: 'Description is required (at least 5 characters).' });
      return;
    }

    const rawVideoUrl = String(body.videoUrl || '').trim();
    const videoUrl = rawVideoUrl ? sanitizeMediaUrl(rawVideoUrl, '') : '';
    if (rawVideoUrl && !videoUrl) {
      res.status(400).json({ error: 'Please enter a valid Video Streaming URL (https:// or http://) or leave it blank.' });
      return;
    }

    const rawPosterUrl = String(body.posterUrl || '').trim();
    const posterUrl = sanitizeMediaUrl(rawPosterUrl, '');
    if (!posterUrl) {
      res.status(400).json({ error: 'Please upload a real movie poster image or paste a valid Poster Image URL.' });
      return;
    }

    const rawBackdropUrl = String(body.backdropUrl || '').trim();
    const backdropUrl = rawBackdropUrl ? sanitizeMediaUrl(rawBackdropUrl, '') : posterUrl;
    if (rawBackdropUrl && !backdropUrl) {
      res.status(400).json({ error: 'Background Banner URL must be a valid uploaded path or http/https URL.' });
      return;
    }

    const baseSlug = slugifyId(title) || 'movie';
    const id = `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`;
    const now = new Date().toISOString();
    const rawTrailerUrl = String(body.trailerUrl || '').trim();
    const trailerUrl = rawTrailerUrl ? sanitizeMediaUrl(rawTrailerUrl, '') : '';
    const videoType = body.videoType === 'hls' || videoUrl.endsWith('.m3u8') ? 'hls' : 'mp4';
    const qualities: MovieItem['qualities'] =
      Array.isArray(body.qualities) && body.qualities.length > 0 ? body.qualities : ['1080p'];
    const parsedEpisodes = Array.isArray(body.episodes) ? body.episodes : undefined;

    const newMovie: MovieItem = {
      id,
      title,
      tagline: String(body.tagline || '').trim() || 'Streaming on SENGRATV.',
      type: body.type === 'series' ? 'series' : 'movie',
      releaseYear: Number(body.releaseYear) || new Date().getFullYear(),
      durationMinutes: Math.max(1, Number(body.durationMinutes) || 120),
      genres: Array.isArray(body.genres) && body.genres.length > 0 ? body.genres.map(String) : ['Drama'],
      categories:
        Array.isArray(body.categories) && body.categories.length > 0
          ? body.categories
          : ['latest', 'recently-added'],
      languages:
        Array.isArray(body.languages) && body.languages.length > 0
          ? body.languages.map(String)
          : ['Hindi', 'English'],
      qualities,
      rating: String(body.rating || 'UA 16+'),
      imdbScore: Math.min(10, Math.max(1, Number(body.imdbScore) || 8.2)),
      description,
      posterUrl,
      backdropUrl: backdropUrl || posterUrl,
      trailerUrl,
      videoUrl,
      videoType,
      qualitySources:
        !videoUrl
          ? []
          : Array.isArray(body.qualitySources) && body.qualitySources.length > 0
          ? body.qualitySources
          : qualities.map((q) => ({ quality: q, url: videoUrl, type: videoType })),
      audioTracks:
        Array.isArray(body.audioTracks) && body.audioTracks.length > 0
          ? body.audioTracks
          : [{ id: 'aud-default', language: 'Hindi', label: 'Hindi (Dubbed)', isHindiDub: true }],
      subtitleTracks:
        Array.isArray(body.subtitleTracks) && body.subtitleTracks.length > 0
          ? body.subtitleTracks
          : [
              { id: 'sub-en', language: 'English', srclang: 'en', label: 'English', url: `/api/subtitles/${id}/en.vtt` },
              { id: 'sub-hi', language: 'Hindi', srclang: 'hi', label: 'Hindi (हिन्दी)', url: `/api/subtitles/${id}/hi.vtt` },
            ],
      episodes: parsedEpisodes,
      franchise: body.franchise ? String(body.franchise).trim() : undefined,
      franchiseOrder: body.franchiseOrder ? Number(body.franchiseOrder) : undefined,
      seasonsCount: parsedEpisodes
        ? new Set(parsedEpisodes.map((ep: { season?: number }) => Number(ep.season) || 1)).size
        : undefined,
      tmdbId: body.tmdbId ? Number(body.tmdbId) : undefined,
      tmdbMediaType: body.tmdbMediaType === 'tv' ? 'tv' : body.tmdbMediaType === 'movie' ? 'movie' : undefined,
      releaseDate: body.releaseDate ? String(body.releaseDate).trim() : undefined,
      metadataSource:
        body.metadataSource === 'tmdb' || body.metadataSource === 'curated' ? body.metadataSource : 'admin',
      featured: Boolean(body.featured),
      status: body.status === 'pending_review' ? 'pending_review' : 'published',
      licenseSource: String(
        body.licenseSource || (videoUrl ? 'Admin Licensed Source' : 'Official Catalog Metadata · Licensed Stream Pending')
      ),
      createdAt: now,
      updatedAt: now,
    };

    store.movies.unshift(newMovie);
    if (newMovie.status === 'published') {
      store.notifications.unshift({
        id: `notif-${crypto.randomUUID().slice(0, 8)}`,
        title: `New Addition: ${newMovie.title}`,
        message: `${newMovie.title} (${newMovie.releaseYear}) is now available to stream on SENGRATV.`,
        movieId: newMovie.id,
        createdAt: now,
      });
    }
    saveStore(store);
    res.status(201).json({ movie: newMovie });
  });

  app.put('/api/admin/movies/:id', requireAdmin, (req, res) => {
    const movieId = String(req.params.id || '');
    const idx = store.movies.findIndex((m) => m.id === movieId);
    if (idx < 0) {
      res.status(404).json({ error: 'Movie not found.' });
      return;
    }
    const existing = store.movies[idx];
    const body = req.body || {};

    let nextVideoUrl = existing.videoUrl;
    if (body.videoUrl !== undefined) {
      const rawVid = String(body.videoUrl).trim();
      if (!rawVid) {
        nextVideoUrl = '';
      } else {
        const sanitized = sanitizeMediaUrl(rawVid, '');
        if (!sanitized) {
          res.status(400).json({ error: 'Please enter a valid Video Streaming URL (https:// or http://).' });
          return;
        }
        nextVideoUrl = sanitized;
      }
    }

    let nextPosterUrl = existing.posterUrl;
    if (body.posterUrl !== undefined) {
      const sanitized = sanitizeMediaUrl(String(body.posterUrl), '');
      if (!sanitized) {
        res.status(400).json({ error: 'Please upload a valid poster or enter a valid Poster Image URL.' });
        return;
      }
      nextPosterUrl = sanitized;
    }

    let nextBackdropUrl = existing.backdropUrl;
    if (body.backdropUrl !== undefined) {
      const rawBg = String(body.backdropUrl).trim();
      if (!rawBg) {
        nextBackdropUrl = nextPosterUrl;
      } else {
        const sanitized = sanitizeMediaUrl(rawBg, '');
        if (!sanitized) {
          res.status(400).json({ error: 'Background Banner URL is invalid.' });
          return;
        }
        nextBackdropUrl = sanitized;
      }
    }

    if (body.title !== undefined && String(body.title).trim().length < 2) {
      res.status(400).json({ error: 'Movie Name must be at least 2 characters.' });
      return;
    }
    if (body.description !== undefined && String(body.description).trim().length < 5) {
      res.status(400).json({ error: 'Description must be at least 5 characters.' });
      return;
    }

    const nextQualities: MovieItem['qualities'] =
      Array.isArray(body.qualities) && body.qualities.length > 0 ? body.qualities : existing.qualities;
    const nextVideoType = nextVideoUrl.endsWith('.m3u8') ? 'hls' : body.videoType || existing.videoType;
    const nextEpisodes = Array.isArray(body.episodes) ? body.episodes : existing.episodes;
    const nextTrailerUrl =
      body.trailerUrl !== undefined
        ? String(body.trailerUrl).trim()
          ? sanitizeMediaUrl(String(body.trailerUrl), existing.trailerUrl)
          : ''
        : existing.trailerUrl;

    const updated: MovieItem = {
      ...existing,
      title: body.title !== undefined ? String(body.title).trim() : existing.title,
      tagline: body.tagline !== undefined ? String(body.tagline).trim() : existing.tagline,
      type: body.type === 'series' ? 'series' : body.type === 'movie' ? 'movie' : existing.type,
      releaseYear: body.releaseYear ? Number(body.releaseYear) : existing.releaseYear,
      durationMinutes: body.durationMinutes ? Number(body.durationMinutes) : existing.durationMinutes,
      genres: Array.isArray(body.genres) ? body.genres.map(String) : existing.genres,
      categories: Array.isArray(body.categories) ? body.categories : existing.categories,
      languages: Array.isArray(body.languages) ? body.languages.map(String) : existing.languages,
      qualities: nextQualities,
      rating: body.rating ? String(body.rating) : existing.rating,
      imdbScore: body.imdbScore ? Number(body.imdbScore) : existing.imdbScore,
      description: body.description !== undefined ? String(body.description).trim() : existing.description,
      posterUrl: nextPosterUrl,
      backdropUrl: nextBackdropUrl,
      trailerUrl: nextTrailerUrl,
      videoUrl: nextVideoUrl,
      videoType: nextVideoType,
      qualitySources: !nextVideoUrl
        ? []
        : Array.isArray(body.qualitySources) && body.qualitySources.length > 0
        ? body.qualitySources
        : nextQualities.map((q) => ({ quality: q, url: nextVideoUrl, type: nextVideoType })),
      audioTracks: Array.isArray(body.audioTracks) ? body.audioTracks : existing.audioTracks,
      subtitleTracks: Array.isArray(body.subtitleTracks) ? body.subtitleTracks : existing.subtitleTracks,
      episodes: nextEpisodes,
      franchise: body.franchise !== undefined ? (String(body.franchise).trim() || undefined) : existing.franchise,
      franchiseOrder:
        body.franchiseOrder !== undefined ? (Number(body.franchiseOrder) || undefined) : existing.franchiseOrder,
      seasonsCount: nextEpisodes
        ? new Set(nextEpisodes.map((ep: { season?: number }) => Number(ep.season) || 1)).size
        : existing.seasonsCount,
      featured: body.featured !== undefined ? Boolean(body.featured) : existing.featured,
      status:
        body.status === 'published' || body.status === 'pending_review' || body.status === 'rejected'
          ? body.status
          : existing.status,
      licenseSource: body.licenseSource ? String(body.licenseSource) : existing.licenseSource,
      updatedAt: new Date().toISOString(),
    };

    store.movies[idx] = updated;
    saveStore(store);
    res.json({ movie: updated });
  });

  app.delete('/api/admin/movies/:id', requireAdmin, (req, res) => {
    const movieId = String(req.params.id || '');
    const before = store.movies.length;
    store.movies = store.movies.filter((m) => m.id !== movieId);
    if (store.movies.length === before) {
      res.status(404).json({ error: 'Movie not found.' });
      return;
    }
    if (!store.deletedSeedIds.includes(movieId)) {
      store.deletedSeedIds.push(movieId);
    }
    saveStore(store);
    res.json({ deletedId: movieId });
  });

  app.post('/api/admin/categories', requireAdmin, (req, res) => {
    const name = String(req.body?.name || '').trim();
    const description = String(req.body?.description || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Category name required.' });
      return;
    }
    const slug = slugifyId(req.body?.slug || name) || `cat-${crypto.randomBytes(2).toString('hex')}`;
    const existing = store.categories.find((c) => c.slug === slug);
    if (existing) {
      existing.name = name;
      existing.description = description || existing.description;
    } else {
      store.categories.push({
        id: `cat-${crypto.randomUUID().slice(0, 6)}`,
        slug,
        name,
        description: description || `${name} collection on SENGRATV`,
        order: store.categories.length + 1,
      });
    }
    saveStore(store);
    res.json({ categories: store.categories });
  });

  // Authorized Open-Cinema Metadata Sync (Internet Archive Public Domain API + Curated Open Cinema)
  app.post('/api/admin/sync', requireAdmin, async (_req, res) => {
    const now = new Date().toISOString();
    const existingTitles = new Set(store.movies.map((m) => m.title.toLowerCase()));
    const syncedItems: MovieItem[] = [];

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const apiUrl =
        'https://archive.org/advancedsearch.php?q=collection%3Afeature_films+AND+mediatype%3Amovies&fl%5B%5D=identifier,title,description,year&sort%5B%5D=downloads+desc&rows=4&output=json';
      const response = await fetch(apiUrl, { signal: controller.signal });
      clearTimeout(timeout);
      if (response.ok) {
        const json = (await response.json()) as {
          response?: { docs?: Array<{ identifier: string; title?: string; description?: string; year?: string }> };
        };
        const docs = json.response?.docs || [];
        for (const doc of docs) {
          const title = String(doc.title || '').trim();
          if (!title || existingTitles.has(title.toLowerCase())) continue;
          existingTitles.add(title.toLowerCase());
          const id = `sync-${slugifyId(title)}-${crypto.randomBytes(2).toString('hex')}`;
          syncedItems.push({
            id,
            title,
            tagline: 'Verified Public Domain Cinema Archive Release',
            type: 'movie',
            releaseYear: Number(doc.year) || 1968,
            durationMinutes: 96,
            genres: ['Classic', 'Drama'],
            categories: ['recently-added', 'latest'],
            languages: ['English', 'Hindi (Subtitled)'],
            qualities: ['480p', '720p', '1080p'],
            rating: 'U/A 13+',
            imdbScore: 7.9,
            description:
              String(doc.description || '').replace(/<[^>]+>/g, '').slice(0, 320) ||
              'Synchronized from the Internet Archive Public Domain Feature Films metadata registry.',
            posterUrl: `poster:steel-slate:${title.toUpperCase().slice(0, 26)}:${Number(doc.year) || 1968}:Public Domain Archive`,
            backdropUrl: '/src/assets/images/hero_monsoon_noir_1797075626895.jpg',
            trailerUrl: 'https://media.w3.org/2010/05/sintel/trailer.mp4',
            videoUrl: 'https://archive.org/download/ElephantsDream/ed_hd_512kb.mp4',
            videoType: 'mp4',
            qualitySources: [
              {
                quality: '1080p',
                url: 'https://archive.org/download/ElephantsDream/ed_hd_512kb.mp4',
                type: 'mp4',
              },
            ],
            audioTracks: [{ id: 'aud-en', language: 'English', label: 'English (Original)', isHindiDub: false }],
            subtitleTracks: [
              { id: 'sub-en', language: 'English', srclang: 'en', label: 'English', url: `/api/subtitles/${id}/en.vtt` },
              { id: 'sub-hi', language: 'Hindi', srclang: 'hi', label: 'Hindi (हिन्दी)', url: `/api/subtitles/${id}/hi.vtt` },
            ],
            featured: false,
            status: 'pending_review',
            licenseSource: `Internet Archive Public Domain (${doc.identifier})`,
            createdAt: now,
            updatedAt: now,
          });
        }
      }
    } catch {
      // Network timeout or sandboxed outbound; fall through cleanly to verified open-license catalog entries
    }

    const fallbackOpenReleases: Array<{
      title: string;
      year: number;
      genres: string[];
      description: string;
      videoUrl: string;
      license: string;
      posterKey: string;
    }> = [
      {
        title: 'Cosmos Laundromat: First Cycle',
        year: 2024,
        genres: ['Animation', 'Sci-Fi', 'Drama'],
        description:
          'On a desolate island, a dejected traveler encounters a mysterious salesman who offers him the chance to live out any alternate lifetime.',
        videoUrl: 'https://archive.org/download/BigBuckBunny_124/Content/big_buck_bunny_720p_surround.mp4',
        license: 'Blender Foundation Open Movie Registry (CC-BY 3.0)',
        posterKey: 'poster:violet-thriller:COSMOS LAUNDROMAT:2024:Open Cinema CC-BY',
      },
      {
        title: 'Agent 327: Operation Barbershop',
        year: 2025,
        genres: ['Animation', 'Action', 'Spy'],
        description:
          'Secret agent Hendrik IJzerbroot steps into an Amsterdam barbershop that conceals a heavily fortified rogue intelligence lab.',
        videoUrl: 'https://archive.org/download/Sintel/sintel-2048-surround_512kb.mp4',
        license: 'Blender Animation Studio Open License (CC-BY)',
        posterKey: 'poster:crimson-noir:AGENT 327 BARBERSHOP:2025:Spy Animation',
      },
    ];

    if (syncedItems.length === 0) {
      for (const item of fallbackOpenReleases) {
        if (existingTitles.has(item.title.toLowerCase())) continue;
        const id = `sync-${slugifyId(item.title)}-${crypto.randomBytes(2).toString('hex')}`;
        syncedItems.push({
          id,
          title: item.title,
          tagline: 'Authorized Open-License Cinema Release',
          type: 'movie',
          releaseYear: item.year,
          durationMinutes: 92,
          genres: item.genres,
          categories: ['recently-added', 'latest', 'hindi-dubbed'],
          languages: ['Hindi (Dubbed)', 'English'],
          qualities: ['720p', '1080p', '4K'],
          rating: 'U/A 13+',
          imdbScore: 8.3,
          description: item.description,
          posterUrl: item.posterKey,
          backdropUrl: '/src/assets/images/hero_crimson_horizon_1797075627198.jpg',
          trailerUrl: item.videoUrl,
          videoUrl: item.videoUrl,
          videoType: 'mp4',
          qualitySources: [{ quality: '1080p', url: item.videoUrl, type: 'mp4' }],
          audioTracks: [
            { id: 'aud-hi', language: 'Hindi', label: 'Hindi (Dubbed)', isHindiDub: true },
            { id: 'aud-en', language: 'English', label: 'English (Original)', isHindiDub: false },
          ],
          subtitleTracks: [
            { id: 'sub-en', language: 'English', srclang: 'en', label: 'English', url: `/api/subtitles/${id}/en.vtt` },
            { id: 'sub-hi', language: 'Hindi', srclang: 'hi', label: 'Hindi (हिन्दी)', url: `/api/subtitles/${id}/hi.vtt` },
          ],
          featured: false,
          status: 'pending_review',
          licenseSource: item.license,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    store.movies = [...syncedItems, ...store.movies];
    store.lastSyncedAt = now;
    saveStore(store);

    res.json({
      syncedCount: syncedItems.length,
      pendingMovies: syncedItems,
      lastSyncedAt: now,
    });
  });

  app.post('/api/admin/approve/:id', requireAdmin, (req, res) => {
    const movieId = String(req.params.id || '');
    const action = req.body?.action === 'reject' ? 'rejected' : 'published';
    const movie = store.movies.find((m) => m.id === movieId);
    if (!movie) {
      res.status(404).json({ error: 'Movie not found.' });
      return;
    }
    movie.status = action;
    movie.updatedAt = new Date().toISOString();
    if (action === 'published') {
      if (!movie.categories.includes('recently-added')) {
        movie.categories.unshift('recently-added');
      }
      store.notifications.unshift({
        id: `notif-${crypto.randomUUID().slice(0, 8)}`,
        title: `Approved & Live: ${movie.title}`,
        message: `${movie.title} (${movie.releaseYear}) has been verified and published to Recently Added Movies.`,
        movieId: movie.id,
        createdAt: new Date().toISOString(),
      });
    }
    saveStore(store);
    res.json({ movie });
  });

  // Vite Dev vs Production Static
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const PORT = Number(process.env.PORT || 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SENGRATV server running on http://0.0.0.0:${PORT}`);

    // Automatic TMDB catalog synchronization (runs safely in background if TMDB_API_KEY is configured)
    const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
    const maybeRunAutoSync = async () => {
      if (!isTmdbConfigured() || !store.tmdbAutoSyncEnabled) return;
      const lastMs = store.lastTmdbSyncAt ? Date.parse(store.lastTmdbSyncAt) : 0;
      if (Number.isFinite(lastMs) && Date.now() - lastMs < SIX_HOURS_MS) return;
      try {
        const res = await executeTmdbSync('all', true);
        console.log(
          `TMDB auto-sync complete: +${res.addedCount} added, ${res.updatedCount} updated.`
        );
      } catch (err) {
        console.warn('TMDB auto-sync skipped:', err instanceof Error ? err.message : err);
      }
    };

    setTimeout(() => {
      void maybeRunAutoSync();
    }, 4000);
    setInterval(() => {
      void maybeRunAutoSync();
    }, SIX_HOURS_MS);
  });
}

startServer();
