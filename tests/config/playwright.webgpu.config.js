import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "../webgpu",
  outputDir: "../../test-results/webgpu-run",
  timeout: 120000,
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:4173",
    browserName: "chromium",
    launchOptions: {
      ignoreDefaultArgs: ["--disable-dev-shm-usage"],
      args: [
        "--enable-unsafe-webgpu",
        "--ignore-gpu-blocklist",
        "--enable-gpu",
        "--enable-features=Vulkan",
        "--use-vulkan=swiftshader",
        "--use-webgpu-adapter=swiftshader",
        "--enable-dawn-features=allow_unsafe_apis",
        "--disable-dawn-features=use_dxc",
        "--enable-webgpu-developer-features",
        "--use-gpu-in-tests",
        "--enable-accelerated-2d-canvas",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
      ],
    },
  },
  webServer: {
    cwd: "../..",
    command: "npm run preview -- --port 4173",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI,
  },
});
