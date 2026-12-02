import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Next.js's badge in development would otherwise cover the signed-in user
  // at the bottom of the sidebar.
  devIndicators: {
    position: "bottom-right",
  },
  images: {
    // Google profile pictures, shown in the sidebar after sign-in.
    remotePatterns: [new URL("https://lh3.googleusercontent.com/**")],
  },
};

export default nextConfig;
