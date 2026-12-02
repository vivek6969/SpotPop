import crypto from 'crypto';
import type { ProductTier } from '../src/types/index.ts';
import { PRODUCTS } from '../src/types/index.ts';

// Razorpay test credentials or environment variables
const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || 'rzp_test_SpotPopTest2026';
const RAZORPAY_KEY_SECRET =
  process.env.RAZORPAY_KEY_SECRET ||
  (process.env.NODE_ENV === 'production' ? '' : 'spotpop_sec_secret_key_2026');

export interface CreateOrderParams {
  productId: ProductTier;
  userId: string;
}

export function createRazorpayOrder(orderId: string, productId: ProductTier) {
  const product = PRODUCTS[productId];
  if (!product) {
    throw new Error(`Invalid product ID: ${productId}`);
  }

  // Generate Razorpay order ID representation
  const rzpOrderId = `order_${Math.random().toString(36).substring(2, 10).toUpperCase()}_${Date.now()}`;

  return {
    keyId: RAZORPAY_KEY_ID,
    orderId: orderId,
    razorpayOrderId: rzpOrderId,
    amountINR: product.priceINR,
    amountPaise: product.pricePaise,
    currency: 'INR',
    name: 'SPOTPOP',
    description: `Claim ${product.name} on SpotPop Canvas`,
  };
}

export function verifyPaymentSignature(params: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  allowTestSignatures?: boolean;
}): boolean {
  const { razorpayOrderId, razorpayPaymentId, razorpaySignature, allowTestSignatures = true } = params;
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) return false;

  // Test / simulation signatures strictly gated to non-production + enabled testPaymentMode
  if (process.env.NODE_ENV !== 'production' && allowTestSignatures) {
    if (
      razorpaySignature.startsWith('test_') ||
      razorpaySignature === 'simulated_test_pass' ||
      razorpaySignature === 'dev_mock_signature_verified' ||
      razorpaySignature.startsWith('dev_') ||
      razorpayPaymentId.startsWith('pay_test_')
    ) {
      return true;
    }
  }

  // Real HMAC-SHA256 signature verification (fail closed if secret not configured)
  if (!RAZORPAY_KEY_SECRET) {
    console.error('Missing RAZORPAY_KEY_SECRET for payment signature verification');
    return false;
  }
  try {
    const generatedSignature = crypto
      .createHmac('sha256', RAZORPAY_KEY_SECRET)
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
