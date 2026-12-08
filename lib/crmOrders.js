/**
 * Saves checkout orders in the LogoOrbit CRM (Website orders page), so an
 * order is on record even when email is down. Server-to-server only: each
 * request is HMAC-signed with a secret both deployments share.
 */

import { createHmac } from 'crypto'
import { CRM_URL } from './crmPay'

function secret() {
  const value = process.env.ORDER_INTAKE_SECRET || process.env.PAY_PROXY_SECRET
  return value && value.length >= 32 ? value : null
}

/** Returns true when the CRM has stored (or updated) the order. Never throws. */
export async function saveOrderToCrm(order) {
  const key = secret()
  if (!key) {
    console.error(`[order] ${order.orderNumber} not saved to CRM: ORDER_INTAKE_SECRET / PAY_PROXY_SECRET not set`)
    return false
  }
  const body = JSON.stringify(order)
  const timestamp = String(Date.now())
  const signature = createHmac('sha256', key).update(`${timestamp}.${body}`).digest('hex')
  try {
    const res = await fetch(`${CRM_URL}/api/public/website-orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-LogoOrbit-Timestamp': timestamp,
        'X-LogoOrbit-Signature': signature,
      },
      body,
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) {
      const detail = await res.text().catch(() => '')
      console.error(`[order] ${order.orderNumber} CRM save failed: ${res.status} ${detail.slice(0, 200)}`)
      return false
    }
    return true
  } catch (err) {
    console.error(`[order] ${order.orderNumber} CRM save failed:`, err.message)
    return false
  }
}
