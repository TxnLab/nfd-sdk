import { lute } from '@galaxypay/use-wallet-lute'
import { WalletManager, WalletProvider } from '@txnlab/use-wallet-react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { App } from './App'

const walletManager = new WalletManager({
  wallets: [lute({ siteName: 'NFD SDK Set Primary NFD Example' })],
  defaultNetwork: 'mainnet',
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WalletProvider manager={walletManager}>
      <App />
    </WalletProvider>
  </StrictMode>,
)
