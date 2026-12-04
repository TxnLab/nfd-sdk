import { expect, type Mock } from 'vitest'

import { FALCON_SIGNER_EXTRA_FEE } from '../../src/constants'

/** The fee params one built transaction was given */
export interface BuiltTxnFee {
  /** Which builder made it, and its call index there, e.g. `payment#1` */
  txn: string
  /** Its `staticFee`, if it was sent with one */
  staticFee?: bigint
  /** Its `extraFee` over the suggested fee, 0 when none was given */
  extraFee: bigint
}

interface FeeParams {
  staticFee?: { microAlgo: bigint }
  extraFee?: { microAlgo: bigint }
}

/**
 * The fee params of every transaction built through the given mocks
 *
 * Each mock is a transaction builder (`createTransaction.payment`, a typed
 * client's group method, ...) whose first argument carries `staticFee` and
 * `extraFee`.
 */
export function builtTxnFees(builders: Record<string, Mock>): BuiltTxnFee[] {
  return Object.entries(builders).flatMap(([name, builder]) =>
    builder.mock.calls.map((args, i) => {
      const params = args[0] as FeeParams
      return {
        txn: `${name}#${i}`,
        staticFee: params.staticFee?.microAlgo,
        extraFee: params.extraFee?.microAlgo ?? 0n,
      }
    }),
  )
}

/**
 * Assert a Falcon signer's group is the ed25519 signer's group with every
 * transaction paying exactly {@link FALCON_SIGNER_EXTRA_FEE} more
 *
 * The same transactions have to be built in both, so a builder missing from
 * one run, or a transaction left at its ed25519 fee, fails the comparison.
 * The extra fee lands on `staticFee` where the transaction has one (algokit
 * rejects `extraFee` alongside it), and on `extraFee` otherwise.
 *
 * @param ed25519 - The fees built for an ed25519 signer
 * @param falcon - The fees built for a Falcon signer
 * @param groupSize - How many transactions the group should contain
 */
export function expectFalconFees(
  ed25519: BuiltTxnFee[],
  falcon: BuiltTxnFee[],
  groupSize: number,
): void {
  expect(ed25519).toHaveLength(groupSize)
  expect(falcon).toEqual(
    ed25519.map((fee) =>
      fee.staticFee === undefined
        ? { ...fee, extraFee: fee.extraFee + FALCON_SIGNER_EXTRA_FEE }
        : { ...fee, staticFee: fee.staticFee + FALCON_SIGNER_EXTRA_FEE },
    ),
  )
}
