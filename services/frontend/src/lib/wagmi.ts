import { getDefaultConfig } from '@rainbow-me/rainbowkit';
import { mainnet } from 'wagmi/chains';

const projectId = process.env.NEXT_PUBLIC_WALLETCONNECT_ID || 'placeholder';

export const wagmiConfig = getDefaultConfig({
  appName: 'ETH Leaderboard',
  projectId,
  chains: [mainnet],
  ssr: true,
});
