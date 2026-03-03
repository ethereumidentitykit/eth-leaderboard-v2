const { withPlausibleProxy } = require('next-plausible');

module.exports = withPlausibleProxy()({
  transpilePackages: ['@eth-leaderboard/shared', '@rainbow-me/rainbowkit'],
  images: {
    remotePatterns: [
      { hostname: 'metadata.ens.domains' },
      { hostname: 'unavatar.io' },
      { hostname: 'pbs.twimg.com' },
      { hostname: 'abs.twimg.com' },
    ],
    minimumCacheTTL: 86400,
  },
  webpack(config) {
    config.module.rules.push({
      test: /\.svg$/,
      use: ['@svgr/webpack'],
    });
    config.resolve.fallback = {
      ...config.resolve.fallback,
      '@react-native-async-storage/async-storage': false,
    };
    return config;
  },
});
