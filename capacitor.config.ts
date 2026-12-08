import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "movies.karthik.app",
  appName: "KARTHIK.MOVIES",
  webDir: "dist",
  server: {
    androidScheme: "https",
  },
  ios: {
    contentInset: "automatic",
  },
};

export default config;
