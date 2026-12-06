import type { NextConfig } from "next";
const config: NextConfig = {
  serverExternalPackages: ["exceljs"],
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
};
export default config;
