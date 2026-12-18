import {
  BaseError,
  HttpRequestError,
  RpcRequestError,
  TimeoutError,
  erc20Abi,
  erc20Abi_bytes32,
  createPublicClient,
  http,
  isHex,
} from 'viem'
import type { Address, Chain, Transport } from 'viem'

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

function configuredRpc(url: string): Transport {
  const transport = http(url)
  const redacted = '<configured RPC>'

  return (config) => {
    const client = transport(config)
    const request: typeof client.request = async (...args) => {
      try {
        return await client.request(...args)
      } catch (error) {
        if (error instanceof HttpRequestError) {
          throw new HttpRequestError({ status: error.status, url: redacted })
        }
        if (error instanceof TimeoutError) {
          throw new TimeoutError({ body: {}, url: redacted })
        }
        const rpcError =
          error instanceof BaseError &&
          error.walk((cause) => cause instanceof RpcRequestError)
        if (
          rpcError instanceof RpcRequestError &&
          typeof rpcError.code === 'number'
        ) {
          const cause = rpcError.cause as { data?: unknown } | undefined
          const data = cause?.data
          const revertData = isHex(data)
            ? data
            : typeof data === 'object' &&
                data !== null &&
                'data' in data &&
                isHex(data.data)
              ? data.data
              : undefined
          const safeError = {
            code: rpcError.code,
            message: 'RPC request failed.',
            data: revertData,
          }
          throw new RpcRequestError({
            body: {},
            error: safeError,
            url: redacted,
          })
        }
        throw new BaseError('RPC request failed.')
      }
    }

    return { config: { ...client.config, request }, request }
  }
}

export const publicClients = chains.map((chain) => {
  const override = rpcUrls[chain.id]
  return createPublicClient({
    chain: chain as Chain,
    transport: override
      ? configuredRpc(override)
      : http(`https://rpc.inverter.network/main/evm/${chain.id}`),
    batch: { multicall: true },
    cacheTime: 60 * 1000, // 1 minute
  })
})

export const getPublicClient = (chainId: number) =>
  publicClients.find((client) => client.chain.id === chainId)
