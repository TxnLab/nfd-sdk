import { lute } from '@galaxypay/use-wallet-lute'
import { pera } from '@perawallet/use-wallet-pera'
import { WalletManager, WalletProvider } from '@txnlab/use-wallet-react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { App } from './App'

const walletManager = new WalletManager({
  wallets: [lute({ siteName: 'NFD SDK Link Address Example' }), pera()],
  defaultNetwork: 'testnet',
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WalletProvider manager={walletManager}>
      <App />
    </WalletProvider>
  </StrictMode>,
)
