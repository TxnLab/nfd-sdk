import { getSignatureType, useWallet } from '@txnlab/use-wallet-react'
import { useEffect, useState } from 'react'

/**
 * Whether the active account signs with a Falcon (post-quantum) key, which
 * the SDK needs to know to pay the extra transaction fees
 *
 * The wallet reports the account type through `emptySignature` when it can.
 * Some wallets don't (Pera's adapter 1.0.0 among them), so the user can set
 * it by hand; the detected type is the starting value.
 */
export function useFalconSigner() {
  const { activeAccount } = useWallet()
  const detected = getSignatureType(activeAccount?.emptySignature)
  const [falconSigner, setFalconSigner] = useState(detected === 'pqsig')

  // Start from the detected type again whenever the account changes
  useEffect(() => {
    setFalconSigner(detected === 'pqsig')
  }, [activeAccount?.address, detected])

  return { falconSigner, setFalconSigner, detected }
}
