import crypto from 'crypto';
import type { ProductTier } from '../src/types/index.ts';
import { PRODUCTS } from '../src/types/index.ts';

function getRazorpayCredentials(): { keyId: string; keySecret: string } {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) {
    throw new Error('Missing RAZORPAY_KEY_ID or RAZORPAY_KEY_SECRET environment variables');
  }
  return { keyId, keySecret };
}

export interface CreateOrderParams {
  productId: ProductTier;
  userId: string;
}

export async function createRazorpayOrder(orderId: string, productId: ProductTier) {
  const product = PRODUCTS[productId];
  if (!product) {
    throw new Error(`Invalid product ID: ${productId}`);
  }

  const { keyId, keySecret } = getRazorpayCredentials();
  const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');

  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${authHeader}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: product.pricePaise,
      currency: 'INR',
      receipt: orderId,
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Razorpay order creation failed (${response.status}): ${errText}`);
  }

  const data = (await response.json()) as { id?: string };
  if (!data?.id) {
    throw new Error('Razorpay order creation response missing order id');
  }

  return {
    keyId,
    orderId,
    razorpayOrderId: data.id,
    amountINR: product.priceINR,
    amountPaise: product.pricePaise,
    currency: 'INR' as const,
    name: 'SPOTPOP',
    description: `Claim ${product.name} on SpotPop Canvas`,
  };
}

export function verifyPaymentSignature(params: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): boolean {
  const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = params;
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) return false;

  const { keySecret } = getRazorpayCredentials();

  try {
    const generatedSignature = crypto
      .createHmac('sha256', keySecret)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');

    const bufA = Buffer.from(generatedSignature, 'utf8');
    const bufB = Buffer.from(razorpaySignature, 'utf8');

    if (bufA.length !== bufB.length) {
      return false;
    }

    return crypto.timingSafeEqual(bufA, bufB);
  } catch (e) {
    console.error('Error verifying Razorpay signature', e);
    return false;
  }
}

export function verifyWebhookSignature(
  rawBody: string | Buffer,
  signature: string,
  webhookSecret: string
): boolean {
  if (!rawBody || !signature || !webhookSecret) return false;

  try {
    const expected = crypto
      .createHmac('sha256', webhookSecret)
      .update(rawBody)
      .digest('hex');

    const bufA = Buffer.from(expected, 'utf8');
    const bufB = Buffer.from(signature, 'utf8');

    if (bufA.length !== bufB.length) {
      return false;
    }

    return crypto.timingSafeEqual(bufA, bufB);
  } catch (e) {
    console.error('Error verifying Razorpay webhook signature', e);
    return false;
  }
}
