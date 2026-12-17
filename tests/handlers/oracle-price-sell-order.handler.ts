import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { BigDecimal, TestHelpers } from 'generated'
import { publicClients } from '../../src/utils/rpc'

const { MockDb, FM_PC_ExternalPrice_Redeeming_v1 } = TestHelpers

// Remove the RPC clients, so the handlers make no network calls in this test.
publicClients.splice(0)

// Values from mainnet order 174 of funding manager
// 0x7e0305B212dF3FB56366251C054c07748Bf9a797, transaction
// 0xf44c32b8036f13e55d127f89783f02ba26d22b605c57366f49c5b087147cb83e.
const chainId = 1
const fmAddress = '0x7e0305B212dF3FB56366251C054c07748Bf9a797'
const issuanceAddress = '0x098697bA3Fee4eA76294C5d6A466a4e3b3E95FE6'
const collateralAddress = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
const priceSetterAddress = '0x5A2D08B194e1764B0ff271c691b6a46fA10f6fD2'
const seller = '0xbe1cCdf093ff11cF1D83E011E9952BdFFb5aA0b9'

const fmId = `${chainId}-${fmAddress}`
const issuanceTokenId = `${chainId}-${issuanceAddress}`
const collateralTokenId = `${chainId}-${collateralAddress}`
const priceSetterId = `${chainId}-${priceSetterAddress}`
const workflowId = `${chainId}-workflow`

const toBytes32 = (value: bigint) => `0x${value.toString(16).padStart(64, '0')}`

const seedDb = () => {
  let mockDb = MockDb.createMockDb()

  mockDb = mockDb.entities.Token.set({
    id: issuanceTokenId,
    chainId,
    address: issuanceAddress,
    name: 'USP',
    symbol: 'USP',
    decimals: 18,
    priceUSD: BigDecimal('1.1'),
    totalSupply: BigDecimal('1000000'),
    marketCapUSD: BigDecimal('1100000'),
  })

  mockDb = mockDb.entities.Token.set({
    id: collateralTokenId,
    chainId,
    address: collateralAddress,
    name: 'USD Coin',
    symbol: 'USDC',
    decimals: 6,
    priceUSD: BigDecimal('1'),
    totalSupply: BigDecimal('1000000'),
    marketCapUSD: BigDecimal('1000000'),
  })

  mockDb = mockDb.entities.ExternalPriceSetter.set({
    id: priceSetterId,
    chainId,
    address: priceSetterAddress,
    lastUpdated: 0,
    workflow_id: workflowId,
    collateralToken_id: collateralTokenId,
    priceISS: BigDecimal('1.105566'),
    priceCOL: BigDecimal('1.105566'),
  })

  mockDb = mockDb.entities.OraclePriceFM.set({
    id: fmId,
    chainId,
    address: fmAddress,
    workflow_id: workflowId,
    treasury: '',
    issuanceToken_id: issuanceTokenId,
    collateralToken_id: collateralTokenId,
    externalPriceSetter_id: priceSetterId,
    maxBuyFee: 0n,
    maxSellFee: 0n,
    buyFee: 0n,
    sellFee: 20n,
    pendingRedemptionCOL: BigDecimal('0'),
    pendingRedemptionUSD: BigDecimal('0'),
    reserveCOL: BigDecimal('0'),
    reserveUSD: BigDecimal('0'),
  })

  return mockDb
}

type MockDbT = ReturnType<typeof seedDb>

// One sell emits PaymentOrderAdded and then TokensSold in the same transaction.
const processSell = async ({
  mockDb,
  orderId,
  amountISS,
  amountCOL,
  txHash,
  logIndex,
}: {
  mockDb: MockDbT
  orderId: bigint
  amountISS: bigint
  amountCOL: bigint
  txHash: string
  logIndex: number
}) => {
  const mockEventData = {
    chainId,
    srcAddress: fmAddress,
    block: { timestamp: 1782314723 },
    transaction: { hash: txHash },
  }

  const paymentOrderAdded =
    FM_PC_ExternalPrice_Redeeming_v1.PaymentOrderAdded.createMockEvent({
      recipient: seller,
      token: collateralAddress,
      amount: amountCOL,
      originChainId: 1n,
      targetChainId: 1n,
      flags: toBytes32(17n),
      data: [toBytes32(orderId), toBytes32(20n)],
      mockEventData: { ...mockEventData, logIndex },
    })

  const tokensSold =
    FM_PC_ExternalPrice_Redeeming_v1.TokensSold.createMockEvent({
      receiver: seller,
      depositAmount: amountISS,
      receivedAmount: amountCOL,
      seller,
      mockEventData: { ...mockEventData, logIndex: logIndex + 3 },
    })

  mockDb =
    await FM_PC_ExternalPrice_Redeeming_v1.PaymentOrderAdded.processEvent({
      event: paymentOrderAdded,
      mockDb,
    })

  return FM_PC_ExternalPrice_Redeeming_v1.TokensSold.processEvent({
    event: tokensSold,
    mockDb,
  })
}

describe('#ORACLE_PRICE_SELL_ORDER', () => {
  const txHash =
    '0xf44c32b8036f13e55d127f89783f02ba26d22b605c57366f49c5b087147cb83e'

  it('1. Should set amountISS to the issuance amount that the seller redeemed', async () => {
    const mockDb = await processSell({
      mockDb: seedDb(),
      orderId: 174n,
      amountISS: 1140970000000000000000n,
      amountCOL: 1258894804n,
      txHash,
      logIndex: 511,
    })

    const order = mockDb.entities.OraclePriceOrder.get(`${fmId}-174`)

    assert.ok(order)
    assert.equal(order.swapType, 'SELL')
    assert.equal(order.amountCOL.toString(), '1258.894804')
    assert.equal(order.amountISS.toString(), '1140.97')
  })

  it('2. Should give each sell order in one transaction its own amountISS', async () => {
    let mockDb = await processSell({
      mockDb: seedDb(),
      orderId: 174n,
      amountISS: 1140970000000000000000n,
      amountCOL: 1258894804n,
      txHash,
      logIndex: 511,
    })

    mockDb = await processSell({
      mockDb,
      orderId: 175n,
      amountISS: 10000000000000000000n,
      amountCOL: 11033549n,
      txHash,
      logIndex: 520,
    })

    const first = mockDb.entities.OraclePriceOrder.get(`${fmId}-174`)
    const second = mockDb.entities.OraclePriceOrder.get(`${fmId}-175`)

    assert.equal(first?.amountISS.toString(), '1140.97')
    assert.equal(second?.amountISS.toString(), '10')
  })

  it('3. Should not change the order again for a second TokensSold in the transaction', async () => {
    let mockDb = await processSell({
      mockDb: seedDb(),
      orderId: 174n,
      amountISS: 1140970000000000000000n,
      amountCOL: 1258894804n,
      txHash,
      logIndex: 511,
    })

    // A sell that adds no payment order.
    const tokensSold =
      FM_PC_ExternalPrice_Redeeming_v1.TokensSold.createMockEvent({
        receiver: seller,
        depositAmount: 10000000000000000000n,
        receivedAmount: 11033549n,
        seller,
        mockEventData: {
          chainId,
          srcAddress: fmAddress,
          block: { timestamp: 1782314723 },
          transaction: { hash: txHash },
          logIndex: 520,
        },
      })

    mockDb = await FM_PC_ExternalPrice_Redeeming_v1.TokensSold.processEvent({
      event: tokensSold,
      mockDb,
    })

    const order = mockDb.entities.OraclePriceOrder.get(`${fmId}-174`)

    assert.equal(order?.amountISS.toString(), '1140.97')
  })
})
