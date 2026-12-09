import cors from "cors";
import express from "express";
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { Server } from "socket.io";
import { config } from "./config.js";
import { migrate } from "./db.js";
import { loadPuzzleRatings } from "./puzzles.js";
import { apiRouter } from "./routes.js";
import { setupSockets } from "./socket.js";

await migrate();
loadPuzzleRatings();

const app = express();
app.set("trust proxy", 1); // behind Render's / Fly's proxy

// The iOS app runs at capacitor://localhost; local dev at localhost:5173.
const allowedOrigins = ["capacitor://localhost", "ionic://localhost", "http://localhost", "https://localhost", "http://localhost:5173", "http://127.0.0.1:5173", ...config.extraOrigins];
const corsOptions: cors.CorsOptions = {
  origin: (origin, cb) => cb(null, !origin || allowedOrigins.includes(origin) || (!config.isProd && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))),
};
app.use(cors(corsOptions));
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

const server = createServer(app);
const io = new Server(server, { cors: { origin: corsOptions.origin as any }, pingInterval: 10_000, pingTimeout: 8_000 });
const manager = setupSockets(io, config.appName);

app.use("/api", apiRouter(manager));

// Serve the built web client (single deployment: API + website on one URL).
const dist = path.resolve(config.clientDist);
if (existsSync(dist)) {
  app.use(express.static(dist, { maxAge: "1h", redirect: false, setHeaders: (res, p) => { if (p.endsWith("index.html")) res.setHeader("Cache-Control", "no-cache"); } }));
  app.get(/^(?!\/api|\/socket\.io).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

server.listen(config.port, () => console.log(`${config.appName} server listening on http://localhost:${config.port}`));
