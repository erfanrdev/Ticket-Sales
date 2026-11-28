import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// در حالت توسعه، درخواست‌های API به بک‌اند (پورت 3000) پروکسی می‌شوند.
// توجه: مسیر صفحه‌ی داشبورد هم /admin است، پس پروکسی /admin فقط برای
// مسیرهای API (trips و add) فعال است تا با روت SPA تداخل نکند.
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
