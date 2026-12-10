// Rookery test app (Expo): the Rookery website in a full-screen WebView.
// Set EXPO_PUBLIC_ROOKERY_URL to load another address, e.g. your computer's dev server on the same Wi-Fi.
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { WebView as RNWebView } from "react-native-webview";

// react-native-webview 14's typings don't line up with the React 19.3 types this SDK ships
// (its props collapse to `never`), so the component is typed loosely here.
const WebView = RNWebView as unknown as React.ComponentType<any>;
type WebViewHandle = { goBack: () => void };

const SITE = (process.env.EXPO_PUBLIC_ROOKERY_URL || "https://rookery-0ejw.onrender.com").replace(/\/$/, "");
const BG = "#181b20";

export default function App() {
  const web = useRef<WebViewHandle>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [key, setKey] = useState(0);

  // Android back button goes back inside the site before leaving the app
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!canGoBack) return false;
      web.current?.goBack();
      return true;
    });
    return () => sub.remove();
  }, [canGoBack]);

  if (failed) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={[styles.fill, styles.center]}>
          <StatusBar style="light" />
          <Text style={styles.title}>Can't reach Rookery</Text>
          <Text style={styles.body}>Check your connection. The free server also sleeps after a quiet period and takes up to a minute to wake up.</Text>
          <Text style={styles.small}>{failed}</Text>
          <Pressable style={styles.button} onPress={() => { setFailed(null); setKey((k) => k + 1); }}>
            <Text style={styles.buttonText}>Try again</Text>
          </Pressable>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.fill} edges={["top", "left", "right", "bottom"]}>
        <StatusBar style="light" />
        <WebView
          key={key}
          ref={web}
          source={{ uri: SITE }}
          style={styles.fill}
          containerStyle={{ backgroundColor: BG }}
          originWhitelist={["*"]}
          javaScriptEnabled
          domStorageEnabled
          sharedCookiesEnabled
          mediaPlaybackRequiresUserAction={false}
          allowsInlineMediaPlayback
          allowsBackForwardNavigationGestures
          pullToRefreshEnabled
          setSupportMultipleWindows={false}
          applicationNameForUserAgent="RookeryExpo"
          startInLoadingState
          renderLoading={() => (
            <View style={[StyleSheet.absoluteFill, styles.center]}>
              <ActivityIndicator color="#e3b341" size="large" />
            </View>
          )}
          onNavigationStateChange={(s: { canGoBack: boolean }) => setCanGoBack(s.canGoBack)}
          // Links to other sites (GitHub, Lichess, mail) open in the phone's browser
          onShouldStartLoadWithRequest={(req: { url: string; navigationType?: string }) => {
            if (req.url.startsWith(SITE) || req.url.startsWith("about:") || req.url.startsWith("blob:") || req.url.startsWith("data:")) return true;
            if (Platform.OS === "ios" && req.navigationType !== "click") return true; // iframes and redirects
            Linking.openURL(req.url).catch(() => {});
            return false;
          }}
          onError={(e: { nativeEvent: { description?: string } }) => setFailed(e.nativeEvent.description || "Network error")}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: BG },
  center: { alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: BG },
  title: { color: "#f0eee9", fontSize: 22, fontWeight: "700", marginBottom: 10 },
  body: { color: "#b9bdc4", fontSize: 15, textAlign: "center", lineHeight: 21, marginBottom: 8 },
  small: { color: "#7d838c", fontSize: 12, marginBottom: 20 },
  button: { backgroundColor: "#1d7f6c", paddingVertical: 12, paddingHorizontal: 26, borderRadius: 10 },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
});
