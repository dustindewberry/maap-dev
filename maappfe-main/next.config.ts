import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${process.env.DJANGO_ORIGIN}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
