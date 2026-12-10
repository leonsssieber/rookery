# Rookery test app (Expo)

A small Expo app for trying Rookery on a phone without building the iOS project. It shows the Rookery website full screen in a WebView, so it has the same features as the site. It bundles and passes `expo-doctor`, but it hasn't been tried on a phone yet. It is a test shell, not the App Store app: that one is the Capacitor project in `client/ios` (see `docs/IOS.md`).

## Run it on your phone

1. Install **Expo Go** from the App Store or Google Play.
2. On your computer:

   ```
   cd mobile
   npm install
   npx expo start
   ```

3. Scan the QR code: with the Camera app on iPhone, or from inside Expo Go on Android. Phone and computer need to be on the same Wi-Fi (otherwise run `npx expo start --tunnel`).

The app opens https://rookery-0ejw.onrender.com. To try your local dev server instead, start it with the client on your network (`npm --prefix client run dev -- --host`), then:

```
EXPO_PUBLIC_ROOKERY_URL=http://192.168.1.20:5173 npx expo start
```

(use your computer's address; in PowerShell set `$env:EXPO_PUBLIC_ROOKERY_URL="http://..."` first).

## What it does

- Back button on Android and swipe-back on iPhone move back inside the site.
- Pull down to reload.
- Links to other sites open in the phone's browser.
- If the server can't be reached it shows a "Try again" screen (the free server sleeps after a quiet period).
