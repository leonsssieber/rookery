import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomInt } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { config } from "./config.js";
import { get, run } from "./db.js";
import { validateUsername } from "./users.js";

export interface Identity {
  id: number; // registered users: DB id; guests: negative number
  username: string;
  guest: boolean;
}

export function signToken(identity: Identity) {
  return jwt.sign(identity, config.jwtSecret, { expiresIn: identity.guest ? "7d" : "90d" });
}

export function verifyToken(token: string | undefined): Identity | null {
  if (!token) return null;
  try {
    const p = jwt.verify(token, config.jwtSecret) as any;
    return { id: p.id, username: p.username, guest: !!p.guest };
  } catch {
    return null;
  }
}

export function identityFromReq(req: Request): Identity | null {
  const h = req.headers.authorization;
  return verifyToken(h?.startsWith("Bearer ") ? h.slice(7) : undefined);
}

export async function userExists(id: number) {
  return !!(await get("SELECT 1 FROM users WHERE id=?", [id]));
}

export function requireUser(req: Request, res: Response, next: NextFunction) {
  const id = identityFromReq(req);
  if (!id || id.guest) return res.status(401).json({ error: "Please log in" });
  // Tokens of deleted accounts stay cryptographically valid, so check the account still exists.
  userExists(id.id).then((ok) => {
    if (!ok) return res.status(401).json({ error: "This account no longer exists" });
    (req as any).user = id;
    next();
  }, next);
}

export async function register(username: string, password: string) {
  const err = validateUsername(username);
  if (err) return { error: err };
  if (typeof password !== "string" || password.length < 8) return { error: "Password must be at least 8 characters" };
  if (password.length > 200) return { error: "Password too long" };
  const exists = await get("SELECT id FROM users WHERE username=?", [username]);
  if (exists) return { error: "Username is taken" };
  const hash = await bcrypt.hash(password, 11);
  const r = await run("INSERT INTO users (username, password_hash, created_at) VALUES (?,?,?)", [username, hash, Date.now()]);
  const identity: Identity = { id: Number(r.lastInsertRowid), username, guest: false };
  return { token: signToken(identity), user: identity };
}

export async function login(username: string, password: string) {
  const u = await get<any>("SELECT id, username, password_hash FROM users WHERE username=?", [String(username || "")]);
  if (!u || !(await bcrypt.compare(String(password || ""), u.password_hash))) return { error: "Wrong username or password" };
  const identity: Identity = { id: Number(u.id), username: u.username, guest: false };
  return { token: signToken(identity), user: identity };
}

export async function checkPassword(userId: number, password: string) {
  const u = await get<any>("SELECT password_hash FROM users WHERE id=?", [userId]);
  return !!u && (await bcrypt.compare(String(password || ""), u.password_hash));
}

export async function changePassword(userId: number, newPassword: string) {
  if (typeof newPassword !== "string" || newPassword.length < 8) return { error: "Password must be at least 8 characters" };
  await run("UPDATE users SET password_hash=? WHERE id=?", [await bcrypt.hash(newPassword, 11), userId]);
  return { ok: true };
}

let guestCounter = 0;
export function guestIdentity(): Identity {
  guestCounter = (guestCounter + 1) % 1_000_000;
  const n = randomInt(10000, 99999);
  return { id: -(Date.now() % 1e9) * 10 - guestCounter, username: `Guest${n}`, guest: true };
}
