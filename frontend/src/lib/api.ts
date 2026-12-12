// ---------------------------------------------------------------------------
// VEILBORN Backend API Client
// Talks to the Express + MongoDB backend (VITE_API_URL) when configured.
// Uses localStorage only when no backend URL is configured; failed remote writes are not queued.
// ---------------------------------------------------------------------------

const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") || "";

export interface BackendUser {
  address: string;
  username: string;
  xp: number;
  wins: number;
  losses: number;
  createdAt: string;
  updatedAt: string;
}

export interface SavedSquad { id: string; name: string; fighterIds: [number, number, number]; }
export interface SavedSquadSet { version: number; squads: SavedSquad[]; }

export interface BackendFight {
  _id?: string;
  playerA: string;
  playerB: string;
  mode: "lobby" | "raid";
  winner: string | null;
  laneResults: boolean[];
  battleId: number;
  createdAt?: string;
}

let session: { address: string; token: string; expiresAt: number } | null = null;

const LS_USERS_KEY = "veilborn_users_v1";
const LS_FIGHTS_KEY = "veilborn_fights_v1";

function readLS<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLS(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage unavailable — ignore
  }
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error || `API ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  async signIn(address: string, signMessage: (message: string) => Promise<string>): Promise<void> {
    if (!API_URL) return;
    const key = address.toLowerCase();
    if (session && session.address === key && session.expiresAt > Date.now() + 30000) return;
    const challenge = await apiFetch<{ nonce: string; message: string }>("/api/auth/challenge", { method: "POST", body: JSON.stringify({ address: key }) });
    const signature = await signMessage(challenge.message);
    const result = await apiFetch<{ token: string; address: string; expiresIn: number }>("/api/auth/verify", { method: "POST", body: JSON.stringify({ nonce: challenge.nonce, signature }) });
    if (result.address !== key) throw new Error("Authentication returned a different wallet");
    session = { address: key, token: result.token, expiresAt: Date.now() + result.expiresIn * 1000 };
  },
  get enabled() {
    return API_URL.length > 0;
  },

  async tournamentPage(contract:string,before?:string):Promise<{events:Array<{id:string;host:string;prize:string;deadline:number;count:number;capacity:number;status:number;name:string;recipient:string}>;nextBefore:string|null}> {
    if (!API_URL) throw Error("Backend not configured");
    return apiFetch(`/api/tournaments/${encodeURIComponent(contract)}${before?`?before=${encodeURIComponent(before)}`:''}`);
  },

  /** Health check — true when backend is reachable */
  async health(): Promise<boolean> {
    if (!API_URL) return false;
    try {
      await apiFetch<{ ok: boolean }>("/api/health");
      return true;
    } catch {
      return false;
    }
  },

  async getSquads(address: string, arena: string): Promise<SavedSquadSet> {
    const key=`veilborn_squads_v1:${address.toLowerCase()}:${arena.toLowerCase()}`;
    if (!API_URL) return readLS<SavedSquadSet>(key, {version:0,squads:[]});
    if (!session || session.address !== address.toLowerCase() || session.expiresAt <= Date.now()) throw new Error("Sign in with your wallet first");
    return apiFetch<SavedSquadSet>(`/api/squads/${arena}`, {headers:{"Content-Type":"application/json",Authorization:`Bearer ${session.token}`}});
  },
  async saveSquads(address:string, arena:string, data:SavedSquadSet):Promise<SavedSquadSet> {
    const key=`veilborn_squads_v1:${address.toLowerCase()}:${arena.toLowerCase()}`;
    if (!API_URL) {
      const current=readLS<SavedSquadSet>(key,{version:0,squads:[]});
      if(current.version!==data.version) throw Error("Squads changed elsewhere. Refresh before saving.");
      const result={version:data.version+1,squads:data.squads};
      localStorage.setItem(key,JSON.stringify(result));return result;
    }
    if (!session || session.address !== address.toLowerCase() || session.expiresAt <= Date.now()) throw new Error("Sign in with your wallet first");
    return apiFetch<SavedSquadSet>(`/api/squads/${arena}`,{method:"PUT",headers:{"Content-Type":"application/json",Authorization:`Bearer ${session.token}`},body:JSON.stringify(data)});
  },

  async telegram(action: "link" | "status" | "unlink", address: string): Promise<{url?: string; linked?: boolean}> {
    if (!API_URL || !session || session.address !== address.toLowerCase() || session.expiresAt <= Date.now()) throw new Error("Sign in with your wallet first");
    return apiFetch(`/api/telegram/${action}`, { method: action === "status" ? "GET" : "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.token}` } });
  },

  /** Fetch a user's profile (username) by wallet address */
  async getUser(address: string): Promise<BackendUser | null> {
    const key = address.toLowerCase();
    if (API_URL) {
      try {
        return await apiFetch<BackendUser>(`/api/users/${key}`);
      } catch {
        return null;
      }
    }
    const users = readLS<Record<string, BackendUser>>(LS_USERS_KEY, {});
    return users[key] || null;
  },

  /** Create or update a username for a wallet address */
  async setUsername(address: string, username: string): Promise<BackendUser> {
    const key = address.toLowerCase();
    const clean = username.trim().slice(0, 24);
    if (API_URL) {
      if (!session || session.address !== key || session.expiresAt <= Date.now()) throw new Error("Sign in with your wallet first");
      return apiFetch<BackendUser>("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.token}` },
        body: JSON.stringify({ address: key, username: clean }),
      });
    }
    const users = readLS<Record<string, BackendUser>>(LS_USERS_KEY, {});
    const existing = users[key];
    if (Object.values(users).some(u => u.address.toLowerCase() !== key && u.username.toLowerCase() === clean.toLowerCase())) throw new Error("Username already taken");
    const now = new Date().toISOString();
    const user: BackendUser = {
      address: key,
      username: clean,
      xp: existing?.xp ?? 0,
      wins: existing?.wins ?? 0,
      losses: existing?.losses ?? 0,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    users[key] = user;
    writeLS(LS_USERS_KEY, users);
    return user;
  },

  /** Check whether a username is available */
  async isUsernameAvailable(username: string): Promise<boolean> {
    const clean = username.trim().toLowerCase();
    if (API_URL) {
      const response = await fetch(`${API_URL}/api/users/username/${encodeURIComponent(clean)}`);
      if (response.status === 404) return true;
      if (response.status === 409) return false;
      throw new Error(`Username check failed (HTTP ${response.status}). Please try again.`);
    }
    const users = readLS<Record<string, BackendUser>>(LS_USERS_KEY, {});
    return !Object.values(users).some((u) => u.username.toLowerCase() === clean);
  },

  /** Fetch all known users (for lobby/leaderboard username display) */
  async getAllUsers(): Promise<Record<string, BackendUser>> {
    if (API_URL) {
      try {
        const list = await apiFetch<BackendUser[]>("/api/users");
        return Object.fromEntries(list.map((u) => [u.address.toLowerCase(), u]));
      } catch {
        return {};
      }
    }
    return readLS<Record<string, BackendUser>>(LS_USERS_KEY, {});
  },

  /** XP-ranked leaderboard */
  async getLeaderboard(limit = 50): Promise<BackendUser[]> {
    if (API_URL) {
      try {
        return await apiFetch<BackendUser[]>(`/api/leaderboard?limit=${limit}`);
      } catch {
        return [];
      }
    }
    const users = readLS<Record<string, BackendUser>>(LS_USERS_KEY, {});
    return Object.values(users)
      .sort((a, b) => b.xp - a.xp)
      .slice(0, limit);
  },

  /** Record a completed fight */
  async recordFight(fight: BackendFight): Promise<void> {
    if (API_URL) {
      try {
        await apiFetch("/api/fights", {
          method: "POST",
          body: JSON.stringify(fight),
        });
      } catch {
        // non-fatal — fight already settled onchain
      }
      return;
    }
    const fights = readLS<BackendFight[]>(LS_FIGHTS_KEY, []);
    fights.push({ ...fight, createdAt: new Date().toISOString() });
    writeLS(LS_FIGHTS_KEY, fights.slice(-200));
  },

  /** Fetch fight history for a wallet */
  async getFightHistory(address: string): Promise<BackendFight[]> {
    const key = address.toLowerCase();
    if (API_URL) {
      try {
        return await apiFetch<BackendFight[]>(`/api/users/${key}/fights`);
      } catch {
        return [];
      }
    }
    const fights = readLS<BackendFight[]>(LS_FIGHTS_KEY, []);
    return fights.filter(
      (f) => f.playerA.toLowerCase() === key || f.playerB.toLowerCase() === key,
    );
  },
};

export function isValidUsername(name: string): boolean {
  return /^[a-zA-Z0-9_]{3,24}$/.test(name.trim());
}
