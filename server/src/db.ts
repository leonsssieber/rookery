import { createClient, type InValue } from "@libsql/client";
import { mkdirSync } from "node:fs";
import { config } from "./config.js";

if (config.databaseUrl.startsWith("file:")) {
  mkdirSync("./data", { recursive: true });
}

export const db = createClient({ url: config.databaseUrl, authToken: config.databaseAuthToken });

export async function all<T = any>(sql: string, args: InValue[] = []): Promise<T[]> {
  const r = await db.execute({ sql, args });
  return r.rows as unknown as T[];
}
export async function get<T = any>(sql: string, args: InValue[] = []): Promise<T | undefined> {
  return (await all<T>(sql, args))[0];
}
export async function run(sql: string, args: InValue[] = []) {
  return db.execute({ sql, args });
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    bio TEXT NOT NULL DEFAULT '',
    country TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    chesscom_username TEXT,
    chesscom_verified INTEGER NOT NULL DEFAULT 0,
    chesscom_code TEXT,
    chesscom_data TEXT,
    chesscom_imported_at INTEGER
  )`,
  `CREATE TABLE IF NOT EXISTS ratings (
    user_id INTEGER NOT NULL,
    category TEXT NOT NULL,
    rating REAL NOT NULL,
    rd REAL NOT NULL,
    vol REAL NOT NULL,
    games INTEGER NOT NULL DEFAULT 0,
    best REAL,
    PRIMARY KEY (user_id, category)
  )`,
  `CREATE TABLE IF NOT EXISTS games (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL DEFAULT 'live',
    owner_id INTEGER,
    white_id INTEGER,
    black_id INTEGER,
    white_name TEXT NOT NULL,
    black_name TEXT NOT NULL,
    white_rating INTEGER,
    black_rating INTEGER,
    white_diff INTEGER,
    black_diff INTEGER,
    time_control TEXT NOT NULL,
    category TEXT NOT NULL,
    rated INTEGER NOT NULL DEFAULT 0,
    result TEXT NOT NULL,
    termination TEXT NOT NULL,
    pgn TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    ended_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS games_white ON games(white_id, ended_at)`,
  `CREATE INDEX IF NOT EXISTS games_black ON games(black_id, ended_at)`,
  `CREATE INDEX IF NOT EXISTS games_owner ON games(owner_id, ended_at)`,
  `CREATE TABLE IF NOT EXISTS puzzle_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    puzzle_id TEXT NOT NULL,
    solved INTEGER NOT NULL,
    rating_after INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS puzzle_attempts_user ON puzzle_attempts(user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reporter_id INTEGER NOT NULL,
    target_username TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS blocks (
    user_id INTEGER NOT NULL,
    blocked_id INTEGER NOT NULL,
    PRIMARY KEY (user_id, blocked_id)
  )`,
];

export async function migrate() {
  for (const stmt of SCHEMA) await db.execute(stmt);
}
