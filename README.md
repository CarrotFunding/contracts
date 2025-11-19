# Carrot Smart Contracts

A comprehensive repository containing all smart contracts for the Carrot ecosystem. This repository uses Hardhat for development and testing.

## Overview

This repository houses the complete suite of smart contracts powering the Carrot platform.

## Prerequisites

- Node.js (v16 or higher)
- npm or yarn
- Hardhat

## Installation

1. Clone the repository:

```bash
git clone <repository-url>
cd contracts
```

2. Install dependencies:

```bash
npm install
```

3. Create a `.env` file in the root directory with the following variables:

```env
RPC_ARBITRUM=your_arbitrum_rpc_url
DEPLOYER=your_deployer_private_key
ETHERSCAN_API_KEY=your_etherscan_api_key
```

## Development

### Compile Contracts

```bash
npx hardhat compile
```

### Run Tests

Run all tests:

```bash
npx hardhat test
```

Run tests for a specific contract:

```bash
npx hardhat test test/CarrotFBI.test.ts
```

### Verify Contract on Etherscan

```bash
npx hardhat verify --network arbitrum <CONTRACT_ADDRESS> <CONSTRUCTOR_ARGS>
```

## Network Configuration

Currently configured for:

- **Arbitrum**: Mainnet deployment ready

To add additional networks, update `hardhat.config.ts`.

## License

MIT

## Support

For questions or issues, please open an issue on the repository.
