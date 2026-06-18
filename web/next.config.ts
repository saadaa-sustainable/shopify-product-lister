import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  serverExternalPackages: ['googleapis'],
  devIndicators: false,
  experimental: {
    // Tree-shake barrel imports so only used icons/motion components ship.
    optimizePackageImports: ['framer-motion', 'lucide-react'],
  },
}

export default nextConfig