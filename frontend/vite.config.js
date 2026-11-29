import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In development, API requests are proxied to the backend (port 3000).
// Note: the dashboard page route is also /admin, so the /admin proxy is enabled
// only for the API paths (trips and add) to avoid clashing with the SPA route.
export default defineConfig({
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    port: 5173,
    allowedHosts: true,
    proxy: {
      "/trips": "http://localhost:3000",
      "/auth": "http://localhost:3000",
      "^/admin/(trips|add)": "http://localhost:3000",
    },
  },
});
