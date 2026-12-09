# Building and publishing the iOS app (on your Mac)

The iOS app is the same web app, bundled inside a native shell (Capacitor 9). It runs fully from the app bundle: puzzles, Stockfish and the analysis board work offline. Online games and accounts use your hosted server.

The Xcode project was generated on Windows and **has not been compiled yet**. The first build on the Mac is the real test. The usual first-build hiccups (signing team, Swift package resolution) are covered below.

## What you need

- A Mac with **Xcode 16 or newer** (free from the Mac App Store)
- **Node.js 22.15+** (nodejs.org)
- An **Apple Developer Program** membership (99 USD/year) to publish. Testing on your own iPhone works with a free Apple ID.
- The server deployed first (see `DEPLOY.md`), so you know its URL.

## 1. Copy the project to the Mac

Copy the whole `ChessApp` folder to the Mac. You can leave out the `node_modules` folders, `data/raw` and `server/data`, or clone it from GitHub.

## 2. Build

In Terminal:

```bash
cd ChessApp/client
npm install
# Put your server URL into .env.ios first (the build stops until you do)
npm run build:ios      # builds the web app and copies it into ios/ (cap sync)
npm run open:ios       # opens Xcode
```

`cap sync` also sets up the Swift packages. That step couldn't run on Windows.

## 3. Set up in Xcode

1. Click **App** (blue icon, top left), then the target **App** and **Signing & Capabilities**:
   - Choose your **Team**.
   - Set a **Bundle Identifier** you own, e.g. `com.yourname.rookery`, and also change `appId` in `client/capacitor.config.ts` to match.
2. **Privacy manifest:** drag `ios/App/App/PrivacyInfo.xcprivacy` from Finder into the `App` folder in Xcode's file list, and tick "Add to target: App".
3. **General → Identity:** Display name "Rookery", Version 1.0, Build 1. The app icon is already in `Assets.xcassets`.
4. Pick an iPhone simulator at the top and press ▶. Check: board, puzzles, computer, then log in and play a game against a browser.
5. To try it on your iPhone: connect it, select it at the top, press ▶. On the phone, trust the developer under Settings → General → VPN & Device Management.

## 4. Publish

1. In **App Store Connect** (appstoreconnect.apple.com): **Apps → + → New App**. Use the same bundle ID, name "Rookery" (or your name), primary language, and an SKU like `rookery-ios`.
2. In Xcode, pick **Any iOS Device (arm64)**, then **Product → Archive**. In the Organizer, choose **Distribute App → App Store Connect → Upload**.
3. In App Store Connect, fill in:
   - **Screenshots:** 6.9" iPhone (1320 × 2868), taken in the simulator with ⌘S. Add iPad ones if you keep iPad support.
   - **Description, keywords, support URL** (your website), **privacy policy URL**: `https://YOUR-SITE/privacy`.
   - **App Privacy:** "Data linked to you: User ID, Gameplay content – App functionality. No tracking." This matches the privacy manifest.
   - **Age rating:** answer the questionnaire. Chess with only preset chat messages usually lands at 4+. Say "No" to unrestricted web access. Profile bios count as user-generated content, which is covered by the filter, reporting and blocking.
   - **Encryption:** already answered in Info.plist (`ITSAppUsesNonExemptEncryption = NO`; HTTPS only).
   - **Review notes:** give the reviewer a test account (username and password you create on the live site) and mention that games against the computer work without an account.
4. Submit for review. It usually takes 1–3 days.

## Things App Review checks (already built in)

- **Account deletion inside the app** (Settings → Delete account). Required by guideline 5.1.1(v).
- **Report and block** other players, from the game screen and from every profile (guideline 1.2). Usernames and bios go through a word filter. Chat is limited to preset messages. The only free text users write is their profile bio, which is filtered and reportable.
- **Not just a website in a frame:** the app bundles all its files, works offline for puzzles, computer play and analysis, and uses native safe-area handling.
- **Privacy policy** reachable in the app and in App Store Connect.

## GPL note

The app contains GPL-3 code (Stockfish, Chessground). Keep the full source code public (e.g. on GitHub), link it on the Licenses page (`OPERATOR.sourceUrl` in `client/src/pages/Legal.tsx`), and don't add extra restrictions. Apple's App Store terms and the GPL are a known grey area: the FSF considers them in conflict, and VLC was pulled in 2011 after a developer complained. Many GPL chess apps, including Stockfish-based ones, are on the App Store today. The risk is low, but it isn't zero.

## Updating the app later

Change the code, then run `npm run build:ios`. Raise the Build number in Xcode, then Archive and Upload again. Website updates only need a `git push`, because Render redeploys automatically.
