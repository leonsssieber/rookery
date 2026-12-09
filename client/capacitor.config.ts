import type { CapacitorConfig } from "@capacitor/cli";

// iOS app configuration. The web app is bundled inside the app (no remote URL),
// and talks to the hosted server set in VITE_API_URL at build time.
const config: CapacitorConfig = {
  appId: "com.example.rookery", // CHANGE to your own reverse-domain ID before publishing
  appName: "Rookery",
  webDir: "dist",
  ios: {
    contentInset: "never",
    backgroundColor: "#1b2027",
  },
  plugins: {
    SplashScreen: { launchShowDuration: 600, backgroundColor: "#1b2027", showSpinner: false },
    StatusBar: { style: "DARK", backgroundColor: "#1b2027" },
  },
};

export default config;
