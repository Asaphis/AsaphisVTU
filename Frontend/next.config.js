/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  // TypeScript build settings
  typescript: {
    ignoreBuildErrors: true,
  },

  // Image optimization (migrated to remotePatterns)
  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: 'https', hostname: 'backend-066c.onrender.com' },
      { protocol: 'http', hostname: 'localhost' },
    ],
  },

  // Environment variables
  env: {
    NEXT_PUBLIC_API_BASE: process.env.NEXT_PUBLIC_API_BASE || 'https://backend-066c.onrender.com',
    NEXT_PUBLIC_BASE_URL: process.env.NEXT_PUBLIC_BASE_URL || 'https://backend-066c.onrender.com/api/v1',
    NEXT_PUBLIC_FALLBACK_API_BASE: process.env.NEXT_PUBLIC_FALLBACK_API_BASE || 'https://backend-066c.onrender.com',
    NEXT_PUBLIC_FALLBACK_BASE_URL: process.env.NEXT_PUBLIC_FALLBACK_BASE_URL || 'https://backend-066c.onrender.com/api/v1',
    NEXT_PUBLIC_AUTO_DETECT_BACKEND: process.env.NEXT_PUBLIC_AUTO_DETECT_BACKEND || 'true',
  },

  // CORS Headers
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'Access-Control-Allow-Credentials', value: 'true' },
          { key: 'Access-Control-Allow-Origin', value: '*' },
          { key: 'Access-Control-Allow-Methods', value: 'GET,OPTIONS,PATCH,DELETE,POST,PUT' },
          {
            key: 'Access-Control-Allow-Headers',
            value: 'X-CSRF-Token, X-Requested-With, Accept, Content-Type, Authorization',
          },
        ],
      },
    ]
  },

  // Keep webpack fallbacks for explicit Webpack runs; ignored by Turbopack
  webpack: (config) => {
    config.resolve = config.resolve || {};
    config.resolve.fallback = {
      ...(config.resolve.fallback || {}),
      fs: false,
      net: false,
      tls: false,
    };
    return config;
  },

  // Configure Turbopack and fix incorrect root inference due to other lockfiles
  turbopack: {
    root: __dirname,
  },
}

module.exports = nextConfig
