# NFDomains SDK

This monorepo contains the NFDomains SDK for direct on-chain interaction with NFDomains (NFD) on the Algorand blockchain, as well as integration with the NFD API for some operations (e.g. batch lookups and searches). The repository also includes example projects demonstrating its usage.

## Versioning

This SDK is in early development (pre-1.0.0) and may introduce breaking changes despite our best efforts to avoid them. We recommend pinning the version in your package.json:

```json
{
  "dependencies": {
    "@txnlab/nfd-sdk": "0.1.2"
  }
}
```

Instead of using caret versioning:

```json
{
  "dependencies": {
    "@txnlab/nfd-sdk": "^0.1.2"
  }
}
```

Once we reach v1.0.0 with all planned features, breaking changes will only be introduced via major version bumps following semantic versioning.

## Installation

The SDK requires **`algosdk` v3.6.0 or later** as a peer dependency. Install both packages:

```bash
# npm
npm install @txnlab/nfd-sdk algosdk

# yarn
yarn add @txnlab/nfd-sdk algosdk

# pnpm
pnpm add @txnlab/nfd-sdk algosdk
```

> [!IMPORTANT]
> v3.6.0 is the minimum because the SDK reads an NFD's properties with the `include=values` box query parameter, added in algosdk v3.6.0. It reads every box in one request instead of one request per box.
>
> On an older algosdk this fails at runtime, not at install time. It also needs an algod node new enough to honour `include=values` — the public MainNet and TestNet nodes already do.

## Quick Start

```typescript
import { NfdClient } from '@txnlab/nfd-sdk'

// Create a client instance (MainNet by default)
const nfd = new NfdClient()

// Resolve an NFD by name
const nfdData = await nfd.resolve('alice.algo')
console.log(nfdData)
```

## Lookup-only entry (`@txnlab/nfd-sdk/lookup`)

If all you need is name/address resolution, import from the `@txnlab/nfd-sdk/lookup`
subpath instead of the full client. It exposes an `NfdResolver` that reads NFD
records directly from on-chain state and **does not bundle** the generated typed
contract clients or the NFD HTTP API client, so it ships in a fraction of the
bytes (roughly 13 KB vs. the full client's ~320 KB). Reach for it in
size-sensitive contexts — wallets, browser extensions, edge functions — where you
only need to resolve names and addresses and don't mint, purchase, or manage NFDs.

```typescript
import { NfdResolver } from '@txnlab/nfd-sdk/lookup'

// MainNet by default; use NfdResolver.testNet() for TestNet
const resolver = new NfdResolver()

// Forward lookup: name (or app ID) → full NFD record
const nfd = await resolver.resolve('alice.algo')

// Reverse lookup: address → primary NFD (or null), read on-chain
const primary = await resolver.resolveAddress(
  'ZZAF5ARA4MEC5PVDOP64JM5O5MQST63Q2KOY2FLYFLXXD3PFSNJJBYAFZM',
)

// Bulk reverse lookup: address → primary NFD
const records = await resolver.resolveAddresses([addr1, addr2])
```

You can pass your own `AlgorandClient` and/or a custom `registryId`:

```typescript
import { AlgorandClient } from '@algorandfoundation/algokit-utils'
import { NfdResolver, NfdRegistryId } from '@txnlab/nfd-sdk/lookup'

const resolver = new NfdResolver({
  algorand: AlgorandClient.mainNet(),
  registryId: NfdRegistryId.MAINNET,
})
```

> **Note:** Reverse lookups use the registry's on-chain reverse index, which only
> contains **verified** address links. The `allowUnverified` option (from the full
> client's API-backed reverse lookup) therefore has no effect here. If you need
> unverified matches or other API-only features, use the full `NfdClient`.

## Usage Examples

### Resolving an NFD

```typescript
import { NfdClient } from '@txnlab/nfd-sdk'

// Create a client instance for TestNet
const nfd = NfdClient.testNet()

// Resolve an NFD by name with 'brief' view
const nfdData = await nfd.resolve('alice.algo', { view: 'brief' })

// Resolve an NFD by application ID
const nfdDataById = await nfd.resolve('123456789')
```

### Getting NFD Images (Avatar & Banner)

```typescript
import { NfdClient } from '@txnlab/nfd-sdk'

const nfd = NfdClient.testNet()

// Get avatar image with automatic fallback
const avatarResult = await nfd.getAvatarImage('alice.algo')
console.log(avatarResult.url) // Always returns a URL (fallback if needed)
console.log(avatarResult.verified) // true if from verified NFT properties
console.log(avatarResult.asaId) // ASA ID if verified image

// Get banner image (may be null)
const bannerResult = await nfd.getBannerImage('alice.algo')
console.log(bannerResult.url) // May be null if no banner set

// Fast path: If you already have NFD data
const nfdData = await nfd.resolve('alice.algo', { view: 'full' })
const avatar = await nfd.getAvatarImage(nfdData) // No additional resolve needed
const banner = await nfd.getBannerImage(nfdData) // No additional resolve needed
```

### Searching for NFDs

```typescript
import { NfdClient } from '@txnlab/nfd-sdk'

const nfd = NfdClient.testNet()

// Search for NFDs containing 'foo' in their name
const searchResults = await nfd.api.search({ substring: 'foo', limit: 10 })

// Search with multiple filters
const filteredResults = await nfd.api.search({
  category: ['premium'],
  state: ['owned'],
  limit: 20,
  offset: 0,
})
```

### Minting an NFD

```typescript
import { NfdClient } from '@txnlab/nfd-sdk'

const nfd = NfdClient.testNet()

// Get a price quote for minting an NFD
const quote = await nfd.getMintQuote('example.algo', {
  buyer: 'ALGORAND_ADDRESS',
  years: 5,
})

// Mint the NFD using the quote
const mintedNfd = await nfd
  .setSigner(activeAddress, transactionSigner)
  .mint(quote.nfdName, {
    buyer: quote.buyer,
    years: quote.years,
  })
```

### Purchasing NFDs (Claiming & Buying)

```typescript
import { NfdClient } from '@txnlab/nfd-sdk'

const nfd = NfdClient.testNet()

// Get a purchase quote to check eligibility and pricing
const quote = await nfd
  .setSigner(activeAddress, transactionSigner)
  .getPurchaseQuote('reserved-nfd.algo')

if (quote.canClaim) {
  // Claim a reserved NFD (automatically uses signer's address)
  const claimedNfd = await nfd
    .setSigner(activeAddress, transactionSigner)
    .claim('reserved-nfd.algo')

  console.log('Successfully claimed:', claimedNfd.name)
}

if (quote.canBuy) {
  // Buy an NFD from the secondary market
  const purchasedNfd = await nfd
    .setSigner(activeAddress, transactionSigner)
    .buy('forsale-nfd.algo')

  console.log('Successfully purchased:', purchasedNfd.name)
}
```

### Managing an NFD

```typescript
import { NfdClient } from '@txnlab/nfd-sdk'

const nfd = NfdClient.testNet()

// Link an address to an NFD
const updatedNfd = await nfd
  .setSigner(activeAddress, transactionSigner)
  .manage('example.algo')
  .linkAddress('ALGORAND_ADDRESS_TO_LINK')

// Set metadata for an NFD
const updatedNfd2 = await nfd
  .setSigner(activeAddress, transactionSigner)
  .manage('example.algo')
  .setMetadata({
    website: 'https://example.com',
    twitter: '@example',
  })
```

### Renewing an NFD

```typescript
const manager = nfd
  .setSigner(activeAddress, transactionSigner)
  .manage('example.algo')

// Quote the renewal price per year, in microAlgos
const pricePerYear = await manager.getRenewalPrice()

// Renew for a whole number of years (default 1). The upper bound comes from
// the registry's maxYearsAllowed.
const renewed = await manager.renew(2)
```

### Listing an NFD for Sale

An NFD can only be sold once its properties are cleared — the contract refuses to
list one that still has user-defined or verified fields.

```typescript
const manager = nfd
  .setSigner(activeAddress, transactionSigner)
  .manage('example.algo')

// List for 100 ALGO, open to anyone
await manager.listForSale(100_000_000n)

// Or reserve the sale for one buyer
await manager.listForSale(100_000_000n, { reservedFor: 'BUYER_ADDRESS' })

// Take it off the market
await manager.cancelSale()
```

While an NFD is listed, the contract blocks the owner-driven writes that change
it — setting metadata, locking segments or the vault, and vault transfers. Call
`cancelSale()` before any of those. An expired NFD is blocked the same way until
it is renewed.

### Making an Offer

Offer to buy an NFD from its current owner. The owner is free to accept or ignore it.

```typescript
const result = await nfd
  .setSigner(activeAddress, transactionSigner)
  .makeOffer('example.algo', 50_000_000n, 'Would love to own this')
```

### Locking Segments and the Vault

```typescript
const manager = nfd
  .setSigner(activeAddress, transactionSigner)
  .manage('example.algo')

// Allow anyone to mint segments of this NFD at $3.00 (price is in USD cents).
// The price must be at least the registry's segmentPlatformCostInUsd.
await manager.lockSegment(false, 300)

// Stop segment minting entirely
await manager.lockSegment(true)

// Restrict vault opt-ins to the owner (unlocked lets anyone opt the vault in)
await manager.lockVault(true)
```

### Vault Operations

An NFD's vault holds assets on behalf of the NFD itself.

Opting the vault into an asset raises its minimum balance by 0.1 ALGO, and
`sendToVault` funds that in the same group. The contract charges it per asset
passed, whether or not the vault already holds that asset, so pass only assets it
still needs.

```typescript
const manager = nfd
  .setSigner(activeAddress, transactionSigner)
  .manage('example.algo')

// Opt the vault into assets without sending anything (costs 0.2 ALGO in MBR)
await manager.sendToVault([31566704, 312769], { optInOnly: true })

// Opt in and send in the same group. The amount applies to one asset, so call
// this once per asset to send several.
await manager.sendToVault([31566704], { amount: 1_000_000n, note: 'deposit' })

// ALGO (asset 0) needs no opt-in and owes no MBR, but can be sent the same way
await manager.sendToVault([0], { amount: 5_000_000n })

// Send one asset out of the vault by amount
await manager.sendFromVault([31566704], 'RECEIVER_ADDRESS', {
  amount: 500_000n,
})

// Omit the amount to send the full balance, closing the vault out of each
// asset listed. An amount cannot be combined with more than one asset.
await manager.sendFromVault([31566704, 312769], 'RECEIVER_ADDRESS')

// ALGO leaves the vault on its own, and always by amount
await manager.sendFromVault([0], 'RECEIVER_ADDRESS', { amount: 500_000n })

// The receiver can also be an NFD name, resolved to its deposit account…
await manager.sendFromVault([31566704], 'friend.algo', { amount: 500_000n })

// …or to that NFD's own vault
await manager.sendFromVault([31566704], 'friend.algo', {
  amount: 500_000n,
  receiverType: 'nfdVault',
})
```

### Verifying NFD Properties

Verification is a two-step exchange with the NFD API: request a challenge, satisfy it
out of band (a DNS record, a social post), then confirm.

```typescript
// Step 1 — request a challenge. The signer identifies the NFD owner.
const request = await nfd
  .setSigner(activeAddress, transactionSigner)
  .verifyRequest('example.algo', 'domain')

// Step 2 — confirm once the challenge has been satisfied
const result = await nfd.verifyConfirm(request.id, request.challenge)
```

Verifiable fields: `blueskydid`, `twitter`, `github`, `domain`, `email`, `avatar`, `banner`.

### Name Suggestions

```typescript
const suggestions = await nfd.suggest('patrick', {
  buyer: activeAddress,
  limit: 10,
})
```

### Signing with a Falcon Account

A Falcon (post-quantum) signature costs three minimum fees rather than one, so a Falcon account's transactions need a higher fee. The SDK can't tell what kind of key is behind a `TransactionSigner`, so say so when you set the signer:

```typescript
import { getSignatureType } from '@txnlab/use-wallet'

const falconSigner = getSignatureType(activeAccount.emptySignature) === 'pqsig'

await nfd
  .setSigner(activeAddress, transactionSigner, { falconSigner })
  .manage('example.algo')
  .linkAddress('ALGORAND_ADDRESS')
```

With `falconSigner: true`, every transaction the SDK builds for the signer pays 2000 microAlgo (`FALCON_SIGNER_EXTRA_FEE`) more. This includes a transaction the same signer signs for another address, such as the address being linked. An ed25519 account signing there overpays 2000 microAlgo, so set the flag whenever any account that signs is Falcon. Some wallets don't report the account type, and `getSignatureType` returns `undefined` for them.

Pass the same flag to `getMintQuote` so the quote includes the extra fees. They appear in `falconSignerFee` and are added to `totalPrice`:

```typescript
const quote = await nfd.getMintQuote('example.algo', {
  buyer: activeAddress,
  years: 1,
  falconSigner,
})
```

## Client Initialization Options

The NFD client can be instantiated in several ways:

```typescript
// Default constructor (MainNet)
const nfd = new NfdClient()

// Using static methods
const mainNetNfd = NfdClient.mainNet() // define MainNet explicitly
const testNetNfd = NfdClient.testNet() // define TestNet explicitly

// Using custom AlgorandClient and explicit NFD registry ID
import { NfdClient, NfdRegistryId } from '@txnlab/nfd-sdk'
import { AlgorandClient } from '@algorandfoundation/algokit-utils'

const algorand = AlgorandClient.mainNet()
const customNfd = new NfdClient({
  algorand,
  registryId: NfdRegistryId.MAINNET,
})
```

## Examples

Check out the [examples directory](./examples) for complete working examples of various SDK features:

- [Resolve](./examples/resolve/): Demonstrates how to resolve NFD names and application IDs
- [NFD Metadata](./examples/nfd-metadata/): Demonstrates how to resolve avatar and banner images with IPFS support
- [API Search](./examples/api-search/): Demonstrates how to use the API client to search for NFDs
- [Reverse Lookup](./examples/reverse-lookup/): Demonstrates how to look up NFDs by wallet address
- [Mint](./examples/mint/): Demonstrates how to mint NFDs
- [Link Address](./examples/link-address/): Demonstrates how to link addresses to NFDs
- [Set Metadata](./examples/set-metadata/): Demonstrates how to set metadata for NFDs

## Package

- [@txnlab/nfd-sdk](./packages/sdk) - Core SDK package for NFDomains

## Development

This project uses PNPM workspaces. To get started:

```bash
# Install dependencies
pnpm install

# Build all packages
pnpm build

# Run tests
pnpm test

# Lint code
pnpm lint

# Format code
pnpm format
```

## Contributing

Please see our [Contributing Guidelines](./CONTRIBUTING.md) for more details on how to get involved.

1. Fork the repository
2. Create your feature branch (`git checkout -b feat/amazing-feature`)
3. Commit your changes following our [commit message guidelines](./CONTRIBUTING.md#git-commit-guidelines)
4. Push to the branch (`git push origin feat/amazing-feature`)
5. Open a Pull Request

## License

MIT License
