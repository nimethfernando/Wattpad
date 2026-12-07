/** @type {import('next').NextConfig} */
const isStaticExport = process.env.STATIC_EXPORT === 'true';

const nextConfig = {
  reactStrictMode: true,
  ...(isStaticExport
    ? {
        output: 'export',
        trailingSlash: true,
        experimental: {
          cpus: 2,
        },
      }
    : {}),
  env: {
    NEXT_PUBLIC_STATIC_EXPORT: isStaticExport ? 'true' : 'false',
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
      {
        protocol: 'http',
        hostname: '**',
      },
    ],
  },
  ...(!isStaticExport
    ? {
        async redirects() {
          return [
            {
              source: '/:path*',
              has: [
                {
                  type: 'host',
                  value: 'wattpad-sigma.vercel.app',
                },
              ],
              destination: 'https://www.avoralibrary.com/:path*',
              permanent: true,
            },
            {
              source: '/:path*',
              has: [
                {
                  type: 'host',
                  value: 'avoralibrary.vercel.app',
                },
              ],
              destination: 'https://www.avoralibrary.com/:path*',
              permanent: true,
            },
          ];
        },
      }
    : {}),
};

module.exports = nextConfig;
