import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // El proyecto no incluye configuracion de ESLint; sin esto "next build"
  // puede detenerse pidiendo configurarlo de forma interactiva.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
