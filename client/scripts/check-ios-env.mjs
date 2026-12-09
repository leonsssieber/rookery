// Stops "npm run build:ios" if the server address in .env.ios hasn't been set.
import fs from "node:fs";
const env = fs.existsSync(".env.ios") ? fs.readFileSync(".env.ios", "utf8") : "";
const url = env.match(/^VITE_API_URL=(.*)$/m)?.[1]?.trim() || "";
if (!/^https:\/\/[^\s]+$/.test(url) || url.includes("YOUR-")) {
  console.error("\n  Set VITE_API_URL in client/.env.ios to your deployed server first, e.g. https://my-chess.onrender.com\n");
  process.exit(1);
}
console.log(`iOS app will use the server at ${url}`);
