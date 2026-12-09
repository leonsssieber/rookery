import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, HashRouter } from "react-router-dom";
import App from "./App";
import { AuthProvider } from "./lib/auth";
import "./index.css";
import "./pieces.css";
import { applyTheme, loadPack } from "./lib/theme";

applyTheme();
void loadPack();

// The iOS app serves files from capacitor://localhost, where hash URLs are more robust.
const Router = location.protocol === "capacitor:" ? HashRouter : BrowserRouter;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Router>
      <AuthProvider>
        <App />
      </AuthProvider>
    </Router>
  </StrictMode>,
);
