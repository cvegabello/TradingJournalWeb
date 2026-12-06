import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Build ligero portable para servidor Linux / Docker (portable-linux-deploy)
  output: 'standalone',
  // Evita que Next empaquete el addon nativo de better-sqlite3
  serverExternalPackages: ['better-sqlite3'],
};

export default nextConfig;
