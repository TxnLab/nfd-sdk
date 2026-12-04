import type { getSignatureType } from '@txnlab/use-wallet-react'

interface FalconToggleProps {
  falconSigner: boolean
  detected: ReturnType<typeof getSignatureType>
  onChange: (falconSigner: boolean) => void
}

/** A checkbox for the Falcon flag, showing what the wallet reported */
export function FalconToggle({
  falconSigner,
  detected,
  onChange,
}: FalconToggleProps) {
  return (
    <div style={{ marginBottom: '20px' }}>
      <label>
        <input
          type="checkbox"
          checked={falconSigner}
          onChange={(e) => onChange(e.target.checked)}
        />{' '}
        Falcon account (pays 0.002 ALGO more per transaction)
      </label>
      <div style={{ fontSize: '0.85em', color: '#666', marginTop: '4px' }}>
        {detected === undefined
          ? 'The wallet did not report the account type, so set this by hand.'
          : detected === 'pqsig'
            ? 'The wallet reports a Falcon account.'
            : `The wallet reports a non-Falcon account (${detected}).`}
      </div>
    </div>
  )
}
