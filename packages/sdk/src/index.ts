// Export core client
export {
  NfdClient,
  type NfdClientConfig,
  type NfdSignerAccount,
  type SetSignerOptions,
} from './client'

// Export core constants
export { FALCON_SIGNER_EXTRA_FEE, NfdRegistryId } from './constants'

// Export core/API types
export type {
  ListForSaleOptions,
  Nfd,
  NfdImageResult,
  ResolveOptions,
  ReverseLookupOptions,
  SearchOptions,
  SearchResponse,
  SendFromVaultOptions,
  SendToVaultOptions,
  SuggestOptions,
  VerifyConfirmResult,
  VerifyField,
  VerifyRequestResult,
} from './types'

// Export API client
export { NfdApiClient } from './api-client'

// Export modules
export { LookupModule } from './modules/lookup'
export { NfdManager } from './modules/manager'
export { PurchasingModule } from './modules/purchasing'

// Export module types
export type {
  NfdMintQuoteParams,
  NfdMintQuote,
  NfdMintParams,
} from './modules/minting'

export type { ResolveResult } from './modules/lookup'
export type { NfdPurchaseQuote } from './modules/purchasing'
export type { AppBox } from './utils/internal/boxes'

// Export NFD utility functions
export {
  isValidName,
  isSegmentName,
  extractParentName,
  getNfdBasename,
  isSegmentMintingUnlocked,
  canMintSegment,
} from './utils/nfd'

// Export IPFS utility functions
export { checkIpfsAvailability, isIpfsUrl } from './utils/ipfs'

// Export error handling utilities
export { parseTransactionError, withErrorParsing } from './utils/error-parser'
