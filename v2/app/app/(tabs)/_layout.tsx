import { Platform } from "react-native";

// Metro also scans the fallback layout on web. Keep the island in the web route chunk.
export default Platform.OS === "web"
  ? null
  : (require("@/theme/TabIsland") as typeof import("@/theme/TabIsland")).default;
