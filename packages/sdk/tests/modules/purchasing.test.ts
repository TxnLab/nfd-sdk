import { describe, it, expect, vi, beforeEach } from 'vitest'

import { NfdClient } from '../../src/client'
import { PurchasingModule } from '../../src/modules/purchasing'
import { builtTxnFees, expectFalconFees } from '../helpers/fees'

import type { Nfd } from '../../src/types'

// Valid Algorand addresses for testing
const BUYER_ADDRESS =
  'ZZAF5ARA4MEC5PVDOP64JM5O5MQST63Q2KOY2FLYFLXXD3PFSNJJBYAFZM'
const SELLER_ADDRESS =
  'BBAF5ARA4MEC5PVDOP64JM5O5MQST63Q2KOY2FLYFLXXD3PFSNJJBYAFZM'
const OTHER_ADDRESS =
  'CCAF5ARA4MEC5PVDOP64JM5O5MQST63Q2KOY2FLYFLXXD3PFSNJJBYAFZM'

// Mock NFD data for different scenarios
const mockReservedNfd: Nfd = {
  name: 'reserved.algo',
  appID: 123,
  state: 'reserved',
  reservedFor: BUYER_ADDRESS,
  owner: 'some-nfd-account',
  sellAmount: 500000, // 0.5 ALGO
  properties: {
    internal: {
      mintingKickoffAmount: '100000', // 0.1 ALGO
    },
  },
}

const mockForSaleNfd: Nfd = {
  name: 'forsale.algo',
  appID: 456,
  state: 'forSale',
  sellAmount: 1000000, // 1 ALGO
  owner: SELLER_ADDRESS,
}

const mockForSaleReservedNfd: Nfd = {
  name: 'forsale-reserved.algo',
  appID: 789,
  state: 'forSale',
  sellAmount: 2000000, // 2 ALGO
  reservedFor: BUYER_ADDRESS,
  owner: SELLER_ADDRESS,
  properties: {
    internal: {
      mintingKickoffAmount: '500000', // 0.5 ALGO
    },
  },
}

const mockOwnedNfd: Nfd = {
  name: 'owned.algo',
  appID: 321,
  state: 'owned',
  owner: OTHER_ADDRESS,
}

// Mock types
interface MockAlgorand {
  createTransaction: {
    payment: ReturnType<typeof vi.fn>
  }
  setSigner: ReturnType<typeof vi.fn>
}

interface MockInstanceClient {
  appAddress: string
  newGroup: ReturnType<typeof vi.fn>
}

interface MockSigner {
  addr: { toString: () => string }
  signer: ReturnType<typeof vi.fn>
}

// Mock Algorand client
const mockAlgorand: MockAlgorand = {
  createTransaction: {
    payment: vi.fn().mockResolvedValue({ id: 'mock-txn' }),
  },
  setSigner: vi.fn(),
}

// Mock NFD instance client
const mockInstanceClient: MockInstanceClient = {
  appAddress: 'mock-app-address',
  newGroup: vi.fn().mockReturnValue({
    purchase: vi.fn().mockReturnValue({
      send: vi.fn().mockResolvedValue({}),
    }),
    postOffer: vi.fn().mockReturnValue({
      send: vi.fn().mockResolvedValue({}),
    }),
  }),
}

// Mock the dependencies
vi.mock('algosdk', () => ({
  isValidAddress: vi.fn((addr: string) => addr.length === 58),
  Address: {
    fromString: vi.fn((addr: string) => {
      // Throw error for invalid addresses (less than 58 characters)
      if (addr.length !== 58) {
        throw new Error('Invalid address')
      }
      return {
        toString: () => addr,
        publicKey: new Uint8Array(32),
      }
    }),
  },
}))

vi.mock('@algorandfoundation/algokit-utils', () => ({
  AlgorandClient: {
    mainNet: vi.fn(() => mockAlgorand),
  },
  AlgoAmount: {
    MicroAlgos: vi.fn((amount) => ({
      amountInMicroAlgo: typeof amount === 'bigint' ? amount : BigInt(amount),
      microAlgos: typeof amount === 'bigint' ? amount : BigInt(amount),
    })),
  },
}))

vi.mock('../src/utils/error-parser', () => ({
  parseTransactionError: vi.fn((error) => error.message || 'Unknown error'),
}))

describe('PurchasingModule', () => {
  let client: NfdClient
  let purchasing: PurchasingModule
  let mockSigner: MockSigner

  beforeEach(() => {
    vi.clearAllMocks()

    // Create mock signer
    mockSigner = {
      addr: { toString: () => BUYER_ADDRESS },
      signer: vi.fn(),
    }

    // Create client and purchasing module
    client = new NfdClient()
    client.setSigner(BUYER_ADDRESS, mockSigner.signer)
    purchasing = new PurchasingModule(client)

    // Mock client methods. App IDs may arrive as a number or a bigint, so
    // match on the numeric value rather than the exact type.
    vi.spyOn(client, 'resolve').mockImplementation(async (nameOrAppId) => {
      const key =
        typeof nameOrAppId === 'string' ? nameOrAppId : Number(nameOrAppId)

      if (key === 'reserved.algo' || key === 123) {
        return mockReservedNfd
      }
      if (key === 'forsale.algo' || key === 456) {
        return mockForSaleNfd
      }
      if (key === 'forsale-reserved.algo' || key === 789) {
        return mockForSaleReservedNfd
      }
      if (key === 'owned.algo' || key === 321) {
        return mockOwnedNfd
      }
      throw new Error('NFD not found')
    })

    // Name → app ID, which is a single registry box read in production
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.spyOn(purchasing as any, 'parseAppId').mockImplementation(
      async (nameOrAppId: unknown) => {
        const appIds: Record<string, bigint> = {
          'reserved.algo': 123n,
          'forsale.algo': 456n,
          'forsale-reserved.algo': 789n,
          'owned.algo': 321n,
        }
        const appId = appIds[String(nameOrAppId)]
        if (appId === undefined) {
          throw new Error(`NFD not found: ${String(nameOrAppId)}`)
        }
        return appId
      },
    )

    // Mock getInstanceClient method
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.spyOn(purchasing as any, 'getInstanceClient').mockReturnValue(
      mockInstanceClient,
    )
  })

  describe('getPurchaseQuote', () => {
    it('should return a valid quote for a reserved NFD', async () => {
      const quote = await purchasing.getPurchaseQuote(
        'reserved.algo',
        BUYER_ADDRESS,
      )

      expect(quote).toEqual({
        nfdName: 'reserved.algo',
        buyer: BUYER_ADDRESS,
        canClaim: true,
        canBuy: false,
        price: BigInt(400000), // sellAmount (500000) - mintingKickoffAmount (100000)
        reservedFor: BUYER_ADDRESS,
        sellAmount: BigInt(500000),
        state: 'reserved',
        authorized: true,
        authorizationError: undefined,
      })
    })

    it('should return a valid quote for an NFD for sale', async () => {
      const quote = await purchasing.getPurchaseQuote(
        'forsale.algo',
        BUYER_ADDRESS,
      )

      expect(quote).toEqual({
        nfdName: 'forsale.algo',
        buyer: BUYER_ADDRESS,
        canClaim: false,
        canBuy: true,
        price: BigInt(1000000),
        reservedFor: undefined,
        sellAmount: BigInt(1000000),
        state: 'forSale',
        authorized: true,
        authorizationError: undefined,
      })
    })

    it('should return unauthorized for NFD reserved for someone else', async () => {
      const quote = await purchasing.getPurchaseQuote(
        'reserved.algo',
        OTHER_ADDRESS,
      )

      expect(quote).toEqual({
        nfdName: 'reserved.algo',
        buyer: OTHER_ADDRESS,
        canClaim: false,
        canBuy: false,
        price: BigInt(0), // No price calculated since not authorized
        reservedFor: BUYER_ADDRESS,
        sellAmount: BigInt(500000),
        state: 'reserved',
        authorized: false,
        authorizationError: `NFD is reserved for ${BUYER_ADDRESS}, but buyer is ${OTHER_ADDRESS}`,
      })
    })

    it('should return unauthorized for owned NFD', async () => {
      const quote = await purchasing.getPurchaseQuote(
        'owned.algo',
        BUYER_ADDRESS,
      )

      expect(quote).toEqual({
        nfdName: 'owned.algo',
        buyer: BUYER_ADDRESS,
        canClaim: false,
        canBuy: false,
        price: BigInt(0),
        reservedFor: undefined,
        sellAmount: undefined,
        state: 'owned',
        authorized: false,
        authorizationError: 'NFD is not available for purchase (state: owned)',
      })
    })

    it('should return a valid quote for an NFD for sale but reserved for buyer', async () => {
      const quote = await purchasing.getPurchaseQuote(
        'forsale-reserved.algo',
        BUYER_ADDRESS,
      )

      expect(quote).toEqual({
        nfdName: 'forsale-reserved.algo',
        buyer: BUYER_ADDRESS,
        canClaim: true, // Should be claimable since it's reserved for the buyer
        canBuy: false, // Cannot buy since it's reserved
        price: BigInt(1500000), // sellAmount (2000000) - mintingKickoffAmount (500000)
        reservedFor: BUYER_ADDRESS,
        sellAmount: BigInt(2000000),
        state: 'forSale',
        authorized: true,
        authorizationError: undefined,
      })
    })

    it('should throw error for invalid buyer address', async () => {
      await expect(
        purchasing.getPurchaseQuote('reserved.algo', 'invalid-address'),
      ).rejects.toThrow('Invalid buyer: invalid-address')
    })
  })

  describe('claim', () => {
    it('should successfully claim a reserved NFD', async () => {
      const result = await purchasing.claim('reserved.algo')

      expect(mockAlgorand.createTransaction.payment).toHaveBeenCalledWith({
        sender: BUYER_ADDRESS,
        receiver: 'mock-app-address',
        amount: expect.objectContaining({
          amountInMicroAlgo: BigInt(400000), // sellAmount (500000) - mintingKickoffAmount (100000)
        }),
      })

      expect(mockInstanceClient.newGroup).toHaveBeenCalled()
      expect(mockInstanceClient.newGroup().purchase).toHaveBeenCalledWith({
        args: { payment: { id: 'mock-txn' } },
        staticFee: expect.objectContaining({
          amountInMicroAlgo: BigInt(9000),
        }),
      })
      expect(
        mockInstanceClient.newGroup().purchase().send,
      ).toHaveBeenCalledWith({
        populateAppCallResources: true,
      })

      expect(result).toEqual(mockReservedNfd)
    })

    it('should throw error if claimer is not authorized', async () => {
      // Set up a different signer for this test
      const otherSigner: MockSigner = {
        addr: { toString: () => OTHER_ADDRESS },
        signer: vi.fn(),
      }
      client.setSigner(OTHER_ADDRESS, otherSigner.signer)
      const purchasing2 = new PurchasingModule(client)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      vi.spyOn(purchasing2 as any, 'getInstanceClient').mockReturnValue(
        mockInstanceClient,
      )

      await expect(purchasing2.claim('reserved.algo')).rejects.toThrow(
        'NFD is reserved for ZZAF5ARA4MEC5PVDOP64JM5O5MQST63Q2KOY2FLYFLXXD3PFSNJJBYAFZM, but buyer is CCAF5ARA4MEC5PVDOP64JM5O5MQST63Q2KOY2FLYFLXXD3PFSNJJBYAFZM',
      )
    })

    it('should successfully claim an NFD that is for sale but reserved for claimer', async () => {
      const result = await purchasing.claim('forsale-reserved.algo')

      expect(mockAlgorand.createTransaction.payment).toHaveBeenCalledWith({
        sender: BUYER_ADDRESS,
        receiver: 'mock-app-address',
        amount: expect.objectContaining({
          amountInMicroAlgo: BigInt(1500000), // sellAmount (2000000) - mintingKickoffAmount (500000)
        }),
      })

      expect(result).toEqual(mockForSaleReservedNfd)
    })

    it('should throw error for NFD that cannot be claimed', async () => {
      await expect(purchasing.claim('forsale.algo')).rejects.toThrow(
        'Cannot claim NFD: forsale.algo (state: forSale)',
      )
    })
  })

  describe('buy', () => {
    it('should successfully buy an NFD for sale', async () => {
      const result = await purchasing.buy('forsale.algo')

      expect(mockAlgorand.createTransaction.payment).toHaveBeenCalledWith({
        sender: BUYER_ADDRESS,
        receiver: 'mock-app-address',
        amount: expect.objectContaining({
          amountInMicroAlgo: BigInt(1000000),
        }),
      })

      expect(mockInstanceClient.newGroup).toHaveBeenCalled()
      expect(mockInstanceClient.newGroup().purchase).toHaveBeenCalledWith({
        args: { payment: { id: 'mock-txn' } },
        staticFee: expect.objectContaining({
          amountInMicroAlgo: BigInt(9000),
        }),
      })
      expect(
        mockInstanceClient.newGroup().purchase().send,
      ).toHaveBeenCalledWith({
        populateAppCallResources: true,
      })

      expect(result).toEqual(mockForSaleNfd)
    })

    it('should throw error if buyer is not authorized', async () => {
      // Set up a different signer for this test
      const otherSigner: MockSigner = {
        addr: { toString: () => OTHER_ADDRESS },
        signer: vi.fn(),
      }
      client.setSigner(OTHER_ADDRESS, otherSigner.signer)
      const purchasing2 = new PurchasingModule(client)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      vi.spyOn(purchasing2 as any, 'getInstanceClient').mockReturnValue(
        mockInstanceClient,
      )

      await expect(purchasing2.buy('forsale-reserved.algo')).rejects.toThrow(
        'NFD is reserved for ZZAF5ARA4MEC5PVDOP64JM5O5MQST63Q2KOY2FLYFLXXD3PFSNJJBYAFZM, but buyer is CCAF5ARA4MEC5PVDOP64JM5O5MQST63Q2KOY2FLYFLXXD3PFSNJJBYAFZM',
      )
    })

    it('should throw error for NFD that cannot be bought', async () => {
      await expect(purchasing.buy('owned.algo')).rejects.toThrow(
        'NFD is not available for purchase (state: owned)',
      )
    })
  })

  describe('canClaim', () => {
    it('should return true for claimable NFD', async () => {
      const result = await purchasing.canClaim('reserved.algo', BUYER_ADDRESS)
      expect(result).toBe(true)
    })

    it('should return false for non-claimable NFD', async () => {
      const result = await purchasing.canClaim('forsale.algo', BUYER_ADDRESS)
      expect(result).toBe(false)
    })

    it('should return false on error', async () => {
      const result = await purchasing.canClaim(
        'nonexistent.algo',
        BUYER_ADDRESS,
      )
      expect(result).toBe(false)
    })
  })

  describe('canBuy', () => {
    it('should return true for buyable NFD', async () => {
      const result = await purchasing.canBuy('forsale.algo', BUYER_ADDRESS)
      expect(result).toBe(true)
    })

    it('should return false for non-buyable NFD', async () => {
      const result = await purchasing.canBuy('owned.algo', BUYER_ADDRESS)
      expect(result).toBe(false)
    })

    it('should return false on error', async () => {
      const result = await purchasing.canBuy('nonexistent.algo', BUYER_ADDRESS)
      expect(result).toBe(false)
    })
  })

  describe('makeOffer', () => {
    it('should successfully make an offer on an NFD', async () => {
      const result = await purchasing.makeOffer(
        'forsale.algo',
        5000000n,
        'I want this NFD',
      )

      expect(mockInstanceClient.newGroup).toHaveBeenCalled()
      expect(mockInstanceClient.newGroup().postOffer).toHaveBeenCalledWith({
        args: {
          offer: 5000000n,
          note: 'I want this NFD',
        },
        staticFee: expect.objectContaining({
          amountInMicroAlgo: 3000n,
        }),
      })
      expect(
        mockInstanceClient.newGroup().postOffer().send,
      ).toHaveBeenCalledWith({
        populateAppCallResources: true,
      })

      // Posting the offer only needs the app ID, so the NFD is resolved once —
      // afterwards, to return the updated record
      expect(client.resolve).toHaveBeenCalledTimes(1)
      expect(client.resolve).toHaveBeenCalledWith(456n, { view: 'full' })
      expect(result).toEqual(mockForSaleNfd)
    })

    it('should accept numeric amount', async () => {
      await purchasing.makeOffer('forsale.algo', 5000000)

      expect(mockInstanceClient.newGroup().postOffer).toHaveBeenCalledWith({
        args: {
          offer: 5000000n,
          note: '',
        },
        staticFee: expect.objectContaining({
          amountInMicroAlgo: 3000n,
        }),
      })
    })

    it('should reject a fractional amount', async () => {
      await expect(purchasing.makeOffer('forsale.algo', 1.5)).rejects.toThrow(
        'Offer amount must be a whole number, got 1.5',
      )
    })

    it('should reject a negative amount', async () => {
      await expect(purchasing.makeOffer('forsale.algo', -1)).rejects.toThrow(
        'Offer amount must not be negative, got -1',
      )
    })

    it('should throw if the NFD cannot be found', async () => {
      await expect(
        purchasing.makeOffer('noapp.algo', 5000000n),
      ).rejects.toThrow('NFD not found: noapp.algo')
    })

    it('should wrap transaction errors', async () => {
      mockInstanceClient.newGroup.mockReturnValueOnce({
        postOffer: vi.fn().mockReturnValue({
          send: vi.fn().mockRejectedValue(new Error('txn failed')),
        }),
      })

      await expect(
        purchasing.makeOffer('forsale.algo', 5000000n),
      ).rejects.toThrow('Failed to make offer: txn failed')
    })
  })

  describe('Falcon signer fees', () => {
    // Each transaction a Falcon signer signs pays 2000 microAlgo more, since
    // its signature costs three minimum fees rather than one

    /** Run an operation for an ed25519 signer, then for a Falcon one */
    async function feesBySignerType(
      run: (p: PurchasingModule) => Promise<unknown>,
    ) {
      const fees = () =>
        builtTxnFees({
          payment: mockAlgorand.createTransaction.payment,
          purchase: mockInstanceClient.newGroup().purchase,
          postOffer: mockInstanceClient.newGroup().postOffer,
        })

      client.setSigner(BUYER_ADDRESS, mockSigner.signer)
      await run(purchasing)
      const ed25519 = fees()

      vi.clearAllMocks()
      client.setSigner(BUYER_ADDRESS, mockSigner.signer, { falconSigner: true })
      await run(purchasing)
      return { ed25519, falcon: fees() }
    }

    it.each<[string, number, (p: PurchasingModule) => Promise<unknown>]>([
      ['claim', 2, (p) => p.claim('reserved.algo')],
      ['buy', 2, (p) => p.buy('forsale.algo')],
      ['makeOffer', 1, (p) => p.makeOffer('forsale.algo', 5_000_000n)],
    ])(
      '%s raises each of its %i transactions by 2000 microAlgo',
      async (_, groupSize, run) => {
        const { ed25519, falcon } = await feesBySignerType(run)

        expectFalconFees(ed25519, falcon, groupSize)
      },
    )

    it('pays 11000 for a Falcon purchase call, 9000 for ed25519', async () => {
      client.setSigner(BUYER_ADDRESS, mockSigner.signer, { falconSigner: true })

      await purchasing.buy('forsale.algo')

      expect(mockInstanceClient.newGroup().purchase).toHaveBeenCalledWith(
        expect.objectContaining({
          staticFee: expect.objectContaining({ microAlgo: 11000n }),
        }),
      )
    })
  })

  describe('address validation', () => {
    it('should throw error for invalid buyer address in getPurchaseQuote', async () => {
      await expect(
        purchasing.getPurchaseQuote('reserved.algo', 'invalid'),
      ).rejects.toThrow('Invalid buyer: invalid')
    })

    it('should throw error for invalid buyer address in buy', async () => {
      // Mock the signer to return an invalid address when toString() is called
      const mockInvalidSigner: MockSigner = {
        addr: { toString: () => 'invalid' },
        signer: vi.fn(),
      }

      // Create a new client with a valid signer first
      const clientWithValidSigner = new NfdClient()
      clientWithValidSigner.setSigner(BUYER_ADDRESS, mockSigner.signer)

      // Now override the signer property to use our invalid signer
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ;(clientWithValidSigner as any)._signer = mockInvalidSigner

      const purchasing2 = new PurchasingModule(clientWithValidSigner)

      // Ensure proper mocking for the new instance
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      vi.spyOn(purchasing2 as any, 'getInstanceClient').mockReturnValue(
        mockInstanceClient,
      )

      await expect(purchasing2.buy('forsale.algo')).rejects.toThrow(
        'Invalid buyer: invalid',
      )
    })
  })
})
