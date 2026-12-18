import { erc20Abi, erc20Abi_bytes32, createPublicClient, http } from 'viem'
import type { Chain, Address } from 'viem'

import {
  optimismSepolia,
  polygonAmoy,
  baseSepolia,
  gnosisChiado,
  polygonZkEvm,
  polygonZkEvmCardona,
  sepolia,
  polygon,
  optimism,
  mainnet,
  linea,
} from 'viem/chains'

export const getERC20Contract = (address: Address) => ({
  address: address as `0x${string}`,
  abi: erc20Abi,
})

export const getERC20BytesContract = (address: Address) => ({
  address: address as `0x${string}`,
  abi: erc20Abi_bytes32,
})
export const chains = [
  optimismSepolia,
  polygonAmoy,
  baseSepolia,
  gnosisChiado,
  polygonZkEvm,
  polygonZkEvmCardona,
  sepolia,
  polygon,
  mainnet,
  optimism,
  linea,
]

const rpcUrls: Partial<Record<number, string | undefined>> = {
  [mainnet.id]: process.env.ETHEREUM_MAINNET_RPC_URL,
  [optimism.id]: process.env.OPTIMISM_MAINNET_RPC_URL,
  [sepolia.id]: process.env.ETHEREUM_SEPOLIA_RPC_URL,
  [optimismSepolia.id]: process.env.OPTIMISM_SEPOLIA_RPC_URL,
  [polygonAmoy.id]: process.env.POLYGON_AMOY_RPC_URL,
}

export const publicClients = chains.map((chain) =>
  createPublicClient({
    chain: chain as Chain,
    transport: http(
      rpcUrls[chain.id] || `https://rpc.inverter.network/main/evm/${chain.id}`
    ),
    batch: { multicall: true },
    cacheTime: 60 * 1000, // 1 minute
  })
)

export const getPublicClient = (chainId: number) =>
  publicClients.find((client) => client.chain.id === chainId)
