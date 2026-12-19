import type { NextConfig } from "next";
import os from "node:os";

// Allow phones on the same Wi-Fi to load the dev server (QR demo from a laptop).
const lan = Object.values(os.networkInterfaces())
  .flat()
  .filter((a) => a && a.family === "IPv4" && !a.internal)
  .map((a) => a!.address);

const nextConfig: NextConfig = {
  poweredByHeader: false,
  allowedDevOrigins: lan,
  images: { unoptimized: true },
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
};

export default nextConfig;
