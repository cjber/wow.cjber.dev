import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:8799";

export default defineConfig({
  testDir: "tests",
  forbidOnly: true,
  webServer: {
    command: "python3 -m http.server 8799 --bind 127.0.0.1 --directory site",
    url: baseURL,
  },
  use: { baseURL },
});
