import path from "node:path";
import dotenv from "dotenv";
import type { NextConfig } from "next";

// Load monorepo root .env so apps/web shares DATABASE_URL without duplicating secrets
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const nextConfig: NextConfig = {
  transpilePackages: ["@pulsescope/sdk-node", "@pulsescope/shared", "@pulsescope/worker"],
  poweredByHeader: false,
};

export default nextConfig;
