import { describe, it, expect, vi, beforeEach } from 'vitest'

import { NfdClient } from '../../src/client'
import { MintingModule } from '../../src/modules/minting'
import { builtTxnFees, expectFalconFees } from '../helpers/fees'

import type { Nfd } from '../../src/types'

const BUYER_ADDRESS =
  'ZZAF5ARA4MEC5PVDOP64JM5O5MQST63Q2KOY2FLYFLXXD3PFSNJJBYAFZM'

const mockMintedNfd: Nfd = {
  name: 'fresh.algo',
  appID: 999,
  state: 'owned',
  owner: BUYER_ADDRESS,
}

const mockAlgorand = {
  createTransaction: {
    payment: vi.fn().mockResolvedValue({ id: 'mock-payment-txn' }),
  },
  setSigner: vi.fn(),
}

// The mint group: four gas calls for opcode budget, then mintNfd, whose
// return (the new app ID) is the fifth
const mockMintGroup = {
  gas: vi.fn().mockReturnThis(),
  mintNfd: vi.fn().mockReturnThis(),
  send: vi.fn().mockResolvedValue({
    returns: [undefined, undefined, undefined, undefined, 999n],
  }),
}

const mockRegistryClient = {
  appAddress: 'mock-registry-address',
  newGroup: vi.fn(() => mockMintGroup),
}

vi.mock('algosdk', () => ({
  isValidAddress: vi.fn((addr: string) => addr.length === 58),
  Address: {
    fromString: vi.fn((addr: string) => ({
      toString: () => addr,
      publicKey: new Uint8Array(32),
    })),
  },
}))

vi.mock('@algorandfoundation/algokit-utils', () => ({
  AlgorandClient: {
    mainNet: vi.fn(() => mockAlgorand),
  },
}))

describe('MintingModule', () => {
  let client: NfdClient
  let minting: MintingModule
  const signer = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()

    client = new NfdClient()
    minting = new MintingModule(client)

    vi.spyOn(client, 'resolve').mockResolvedValue(mockMintedNfd)

    /* eslint-disable @typescript-eslint/no-explicit-any */
    vi.spyOn(minting as any, 'getAppIdFromName').mockResolvedValue(null)
    vi.spyOn(minting as any, 'getConstraints').mockResolvedValue({
      maxYearsAllowed: 20n,
    })
    vi.spyOn(minting as any, 'getPriceInfo').mockResolvedValue({
      oneYearPrice: 5_000_000n,
      carryCost: 1_000_000n,
    })
    vi.spyOn(minting as any, 'getRegistryClient').mockReturnValue(
      mockRegistryClient,
    )
    /* eslint-enable @typescript-eslint/no-explicit-any */
  })

  /** Every transaction the last mint built, with its fee params */
  function builtFees() {
    return builtTxnFees({
      payment: mockAlgorand.createTransaction.payment,
      gas: mockMintGroup.gas,
      mintNfd: mockMintGroup.mintNfd,
    })
  }

  describe('getMintQuote', () => {
    const params = { buyer: BUYER_ADDRESS, years: 2 }

    it('quotes no Falcon fee by default', async () => {
      const quote = await minting.getMintQuote('fresh.algo', params)

      expect(quote.falconSignerFee).toBe(0n)
      // 2 × 5 ALGO + 1 ALGO carry cost + 10000 mint fee
      expect(quote.totalPrice).toBe(11_010_000n)
    })

    it('adds 2000 microAlgo per mint transaction for a Falcon signer', async () => {
      const quote = await minting.getMintQuote('fresh.algo', {
        ...params,
        falconSigner: true,
      })

      // Six transactions: the payment, four gas calls and mintNfd
      expect(quote.falconSignerFee).toBe(12_000n)
      expect(quote.extraFee).toBe(10_000n)
      expect(quote.totalPrice).toBe(11_022_000n)
    })

    it('quotes exactly the Falcon fee mint() adds', async () => {
      const { falconSignerFee } = await minting.getMintQuote('fresh.algo', {
        ...params,
        falconSigner: true,
      })

      const totalFee = () =>
        builtFees().reduce(
          (sum, fee) => sum + (fee.staticFee ?? 0n) + fee.extraFee,
          0n,
        )

      client.setSigner(BUYER_ADDRESS, signer)
      await minting.mint('fresh.algo', params)
      const ed25519 = totalFee()

      vi.clearAllMocks()
      client.setSigner(BUYER_ADDRESS, signer, { falconSigner: true })
      await minting.mint('fresh.algo', params)

      expect(totalFee() - ed25519).toBe(falconSignerFee)
    })
  })

  describe('mint', () => {
    it('pays the price for the years asked plus the carry cost', async () => {
      client.setSigner(BUYER_ADDRESS, signer)

      const result = await minting.mint('fresh.algo', {
        buyer: BUYER_ADDRESS,
        years: 2,
      })

      expect(mockAlgorand.createTransaction.payment).toHaveBeenCalledWith({
        sender: BUYER_ADDRESS,
        receiver: 'mock-registry-address',
        amount: expect.objectContaining({ microAlgo: 11_000_000n }),
      })
      expect(mockMintGroup.gas).toHaveBeenCalledTimes(4)
      expect(mockMintGroup.mintNfd).toHaveBeenCalledWith(
        expect.objectContaining({
          extraFee: expect.objectContaining({ microAlgo: 10_000n }),
        }),
      )
      expect(result).toEqual(mockMintedNfd)
    })

    it.each([
      ['an NFD', 'fresh.algo'],
      ['a segment', 'seg.fresh.algo'],
    ])(
      'raises each of the six transactions minting %s by 2000 microAlgo for a Falcon signer',
      async (_, name) => {
        // A segment checks its parent's minting permissions first, and pays
        // a larger extraFee for the extra inner transactions
        vi.spyOn(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          minting as any,
          'validateSegmentMinting',
        ).mockResolvedValue(undefined)

        const params = { buyer: BUYER_ADDRESS, years: 1 }

        client.setSigner(BUYER_ADDRESS, signer)
        await minting.mint(name, params)
        const ed25519 = builtFees()

        vi.clearAllMocks()
        client.setSigner(BUYER_ADDRESS, signer, { falconSigner: true })
        await minting.mint(name, params)

        // The payment, four gas calls and mintNfd are all the buyer's to sign
        expectFalconFees(ed25519, builtFees(), 6)
      },
    )

    it("keeps mintNfd's inner-transaction fee and adds the signature's on top", async () => {
      client.setSigner(BUYER_ADDRESS, signer, { falconSigner: true })

      await minting.mint('fresh.algo', { buyer: BUYER_ADDRESS, years: 1 })

      expect(mockMintGroup.mintNfd).toHaveBeenCalledWith(
        expect.objectContaining({
          extraFee: expect.objectContaining({ microAlgo: 12_000n }),
        }),
      )
    })
  })
})
