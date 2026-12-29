import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  LeaderboardEntry,
  MatchHighlight,
  MatchResults,
  PlayerIdentity,
  PlayerStats,
  RoleId,
} from '../shared/gameTypes.ts';
import { AVATAR_OPTIONS } from '../shared/gameTypes.ts';

interface StoredAccount {
  id: string;
  username?: string;
  passwordHash?: string; // scrypt salt:hash
  nickname: string;
  avatarId: string;
  outfitId: string;
  isGuest: boolean;
  unlockedAvatars: string[];
  stats: PlayerStats;
  tokenHash: string;
  createdAt: number;
  updatedAt: number;
}

interface PersistedDatabase {
  accounts: Record<string, StoredAccount>;
  usernames: Record<string, string>; // lower username -> accountId
  highlights: MatchHighlight[];
  matchHistory: MatchResults[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'last_local_store.json');

function emptyStats(): PlayerStats {
  return {
    matchesPlayed: 0,
    wins: 0,
    losses: 0,
    totalScore: 0,
    destinationsReached: 0,
    objectivesCompleted: 0,
    accurateAccusations: 0,
    falseAccusations: 0,
    favoriteRole: null,
    roleCounts: {},
    achievements: [],
  };
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function computeAchievements(stats: PlayerStats): string[] {
  const unlocked = new Set(stats.achievements);
  if (stats.matchesPlayed >= 1) unlocked.add('First Boarding');
  if (stats.wins >= 1) unlocked.add('Midnight Survivor');
  if (stats.wins >= 5) unlocked.add('Night Regular');
  if (stats.destinationsReached >= 3) unlocked.add('Right Platform');
  if (stats.accurateAccusations >= 3) unlocked.add('Sharp Whistle');
  if (stats.objectivesCompleted >= 3) unlocked.add('Hidden Agenda');
  if (stats.totalScore >= 1000) unlocked.add('First Class Legend');
  return Array.from(unlocked);
}

class PersistentStore {
  private db: PersistedDatabase;
  private saveTimer: NodeJS.Timeout | null = null;

  constructor() {
    this.db = this.load();
  }

  private load(): PersistedDatabase {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<PersistedDatabase>;
        return {
          accounts: parsed.accounts ?? {},
          usernames: parsed.usernames ?? {},
          highlights: Array.isArray(parsed.highlights) ? parsed.highlights : [],
          matchHistory: Array.isArray(parsed.matchHistory) ? parsed.matchHistory : [],
        };
      }
    } catch {
      // Corrupt or unreadable store falls back to clean empty database (no fake records).
    }
    return {
      accounts: {},
      usernames: {},
      highlights: [],
      matchHistory: [],
    };
  }

  private scheduleSave(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      try {
        if (!fs.existsSync(DATA_DIR)) {
          fs.mkdirSync(DATA_DIR, { recursive: true });
        }
        fs.writeFileSync(DB_FILE, JSON.stringify(this.db, null, 2), 'utf-8');
      } catch (err) {
        console.error('Failed to persist store:', err);
      }
    }, 150);
  }

  toPublicIdentity(account: StoredAccount): PlayerIdentity {
    return {
      id: account.id,
      nickname: account.nickname,
      avatarId: account.avatarId,
      outfitId: account.outfitId,
      isGuest: account.isGuest,
      hasAccount: Boolean(account.username),
      unlockedAvatars: account.unlockedAvatars,
      stats: account.stats,
    };
  }

  createGuest(nickname: string, avatarId: string, outfitId: string): { identity: PlayerIdentity; token: string } {
    const id = `plr_${crypto.randomBytes(8).toString('hex')}`;
    const token = crypto.randomBytes(24).toString('hex');
    const now = Date.now();
    const account: StoredAccount = {
      id,
      nickname,
      avatarId,
      outfitId,
      isGuest: true,
      unlockedAvatars: AVATAR_OPTIONS.slice(0, 6).map((a) => a.id),
      stats: emptyStats(),
      tokenHash: hashToken(token),
      createdAt: now,
      updatedAt: now,
    };
    this.db.accounts[id] = account;
    this.scheduleSave();
    return { identity: this.toPublicIdentity(account), token };
  }

  registerAccount(
    username: string,
    password: string,
    nickname: string,
    avatarId: string,
    outfitId: string,
    existingGuestId?: string
  ): { ok: true; identity: PlayerIdentity; token: string } | { ok: false; error: string } {
    const key = username.toLowerCase();
    if (this.db.usernames[key]) {
      return { ok: false, error: 'That username is already registered.' };
    }
    const token = crypto.randomBytes(24).toString('hex');
    const now = Date.now();

    if (existingGuestId && this.db.accounts[existingGuestId] && this.db.accounts[existingGuestId].isGuest) {
      const account = this.db.accounts[existingGuestId];
      account.username = username;
      account.passwordHash = hashPassword(password);
      account.nickname = nickname;
      account.avatarId = avatarId;
      account.outfitId = outfitId;
      account.isGuest = false;
      account.unlockedAvatars = AVATAR_OPTIONS.map((a) => a.id);
      account.tokenHash = hashToken(token);
      account.updatedAt = now;
      this.db.usernames[key] = account.id;
      this.scheduleSave();
      return { ok: true, identity: this.toPublicIdentity(account), token };
    }

    const id = `plr_${crypto.randomBytes(8).toString('hex')}`;
    const account: StoredAccount = {
      id,
      username,
      passwordHash: hashPassword(password),
      nickname,
      avatarId,
      outfitId,
      isGuest: false,
      unlockedAvatars: AVATAR_OPTIONS.map((a) => a.id),
      stats: emptyStats(),
      tokenHash: hashToken(token),
      createdAt: now,
      updatedAt: now,
    };
    this.db.accounts[id] = account;
    this.db.usernames[key] = id;
    this.scheduleSave();
    return { ok: true, identity: this.toPublicIdentity(account), token };
  }

  loginAccount(
    username: string,
    password: string
  ): { ok: true; identity: PlayerIdentity; token: string } | { ok: false; error: string } {
    const key = username.toLowerCase();
    const id = this.db.usernames[key];
    if (!id) {
      return { ok: false, error: 'Invalid username or password.' };
    }
    const account = this.db.accounts[id];
    if (!account || !account.passwordHash || !verifyPassword(password, account.passwordHash)) {
      return { ok: false, error: 'Invalid username or password.' };
    }
    const token = crypto.randomBytes(24).toString('hex');
    account.tokenHash = hashToken(token);
    account.updatedAt = Date.now();
    this.scheduleSave();
    return { ok: true, identity: this.toPublicIdentity(account), token };
  }

  getByToken(token: string | undefined): PlayerIdentity | null {
    if (!token || token.length < 16) return null;
    const hashed = hashToken(token);
    const match = Object.values(this.db.accounts).find((acc) => {
      if (acc.tokenHash.length !== hashed.length) return false;
      return crypto.timingSafeEqual(Buffer.from(acc.tokenHash, 'hex'), Buffer.from(hashed, 'hex'));
    });
    return match ? this.toPublicIdentity(match) : null;
  }

  getById(id: string): PlayerIdentity | null {
    const acc = this.db.accounts[id];
    return acc ? this.toPublicIdentity(acc) : null;
  }

  updateProfile(id: string, nickname: string, avatarId: string, outfitId: string): PlayerIdentity | null {
    const acc = this.db.accounts[id];
    if (!acc) return null;
    acc.nickname = nickname;
    acc.avatarId = avatarId;
    acc.outfitId = outfitId;
    acc.updatedAt = Date.now();
    this.scheduleSave();
    return this.toPublicIdentity(acc);
  }

  recordMatchResults(results: MatchResults, accurateAccusationsByPlayer: Record<string, number>, falseAccusationsByPlayer: Record<string, number>): void {
    this.db.matchHistory.unshift(results);
    if (this.db.matchHistory.length > 50) {
      this.db.matchHistory = this.db.matchHistory.slice(0, 50);
    }

    const sortedPlayers = [...results.players].sort((a, b) => b.score - a.score);
    const top = sortedPlayers[0];
    if (top) {
      const highlight: MatchHighlight = {
        matchId: results.matchId,
        roomName: results.roomName,
        routeName: results.routeName,
        mode: results.mode,
        playerCount: results.players.length,
        winningFaction: results.winningFaction,
        headline: results.headline,
        topPlayerName: top.nickname,
        topScore: top.score,
        endedAt: results.endedAt,
      };
      this.db.highlights.unshift(highlight);
      if (this.db.highlights.length > 20) {
        this.db.highlights = this.db.highlights.slice(0, 20);
      }
    }

    for (const p of results.players) {
      const acc = this.db.accounts[p.playerId];
      if (!acc) continue;
      acc.stats.matchesPlayed += 1;
      if (p.isWinner) acc.stats.wins += 1;
      else acc.stats.losses += 1;
      acc.stats.totalScore += Math.max(0, p.score);
      if (p.destinationReached) acc.stats.destinationsReached += 1;
      if (p.objectiveCompleted) acc.stats.objectivesCompleted += 1;
      acc.stats.accurateAccusations += accurateAccusationsByPlayer[p.playerId] ?? 0;
      acc.stats.falseAccusations += falseAccusationsByPlayer[p.playerId] ?? 0;

      const roleCount = (acc.stats.roleCounts[p.role] ?? 0) + 1;
      acc.stats.roleCounts[p.role] = roleCount;

      let bestRole: RoleId | null = acc.stats.favoriteRole;
      let bestCount = bestRole ? (acc.stats.roleCounts[bestRole] ?? 0) : 0;
      for (const [rKey, rVal] of Object.entries(acc.stats.roleCounts)) {
        if ((rVal ?? 0) > bestCount) {
          bestRole = rKey as RoleId;
          bestCount = rVal ?? 0;
        }
      }
      acc.stats.favoriteRole = bestRole;
      acc.stats.achievements = computeAchievements(acc.stats);
      // Unlock extra cosmetic avatars through real match milestones
      if (acc.stats.matchesPlayed >= 2) {
        acc.unlockedAvatars = AVATAR_OPTIONS.map((a) => a.id);
      }
      acc.updatedAt = Date.now();
    }

    this.scheduleSave();
  }

  getLeaderboard(limit = 20): LeaderboardEntry[] {
    return Object.values(this.db.accounts)
      .filter((acc) => acc.stats.matchesPlayed > 0)
      .map((acc) => ({
        playerId: acc.id,
        nickname: acc.nickname,
        avatarId: acc.avatarId,
        wins: acc.stats.wins,
        matchesPlayed: acc.stats.matchesPlayed,
        totalScore: acc.stats.totalScore,
        winRate: Math.round((acc.stats.wins / acc.stats.matchesPlayed) * 100),
        favoriteRole: acc.stats.favoriteRole,
        accurateAccusations: acc.stats.accurateAccusations,
      }))
      .sort((a, b) => b.totalScore - a.totalScore || b.wins - a.wins)
      .slice(0, limit);
  }

  getHighlights(limit = 10): MatchHighlight[] {
    return this.db.highlights.slice(0, limit);
  }

  getPlayerMatchHistory(playerId: string, limit = 10): MatchResults[] {
    return this.db.matchHistory
      .filter((m) => m.players.some((p) => p.playerId === playerId))
      .slice(0, limit);
  }
}

export const store = new PersistentStore();
