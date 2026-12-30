/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
  transpilePackages: ['@qalart/shared'],
  reactStrictMode: true,
  env: {
    NEXT_PUBLIC_QALART_DEMO: process.env.NEXT_PUBLIC_QALART_DEMO ?? '0',
  },
  webpack: (config) => {
    config.resolve.extensionAlias = {
      '.js': ['.ts', '.tsx', '.js'],
    };
    return config;
  },
};

export default nextConfig;
