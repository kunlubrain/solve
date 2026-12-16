export interface ChargeRequest {
  amountCents: number;
  currency: string;
  description: string;
  metadata: Record<string, string>;
}

export interface ChargeResult {
  provider: string;
  providerRef: string;
  status: 'succeeded';
}

export interface RefundResult {
  provider: string;
  refundRef: string;
  status: 'refunded';
}

export interface PayoutRequest {
  amountCents: number;
  currency: string;
  destinationLabel: string;
  userId: string;
}

export interface PayoutResult {
  provider: string;
  payoutRef: string;
  status: 'succeeded';
}

export interface PaymentProvider {
  readonly name: string;
  charge(req: ChargeRequest): Promise<ChargeResult>;
  refund(providerRef: string, amountCents: number): Promise<RefundResult>;
  payout(req: PayoutRequest): Promise<PayoutResult>;
}

export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock_stripe';

  async charge(req: ChargeRequest): Promise<ChargeResult> {
    if (req.amountCents <= 0) {
      throw new Error('Charge amount must be positive');
    }
    return {
      provider: this.name,
      providerRef: `mock_pi_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      status: 'succeeded',
    };
  }

  async refund(providerRef: string): Promise<RefundResult> {
    return {
      provider: this.name,
      refundRef: `mock_re_${providerRef}_${crypto.randomUUID().slice(0, 8)}`,
      status: 'refunded',
    };
  }

  async payout(req: PayoutRequest): Promise<PayoutResult> {
    if (req.amountCents <= 0) {
      throw new Error('Payout amount must be positive');
    }
    return {
      provider: this.name,
      payoutRef: `mock_po_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      status: 'succeeded',
    };
  }
}

export class StripePaymentProvider implements PaymentProvider {
  readonly name = 'stripe';
  private readonly secretKey: string;
  private readonly apiBase = 'https://api.stripe.com/v1';

  constructor(secretKey: string) {
    this.secretKey = secretKey;
  }

  private async postForm<T>(path: string, params: URLSearchParams): Promise<T> {
    const res = await fetch(`${this.apiBase}${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Stripe API error (${res.status}): ${text}`);
    }
    return (await res.json()) as T;
  }

  async charge(req: ChargeRequest): Promise<ChargeResult> {
    const params = new URLSearchParams({
      amount: String(req.amountCents),
      currency: req.currency.toLowerCase(),
      description: req.description,
      confirm: 'true',
      payment_method: 'pm_card_visa',
      automatic_payment_methods_enabled: 'false',
    });
    for (const [k, v] of Object.entries(req.metadata)) {
      params.set(`metadata[${k}]`, v);
    }
    const data = await this.postForm<{ id: string }>('/payment_intents', params);
    return {
      provider: this.name,
      providerRef: data.id,
      status: 'succeeded',
    };
  }

  async refund(providerRef: string, amountCents: number): Promise<RefundResult> {
    const params = new URLSearchParams({
      payment_intent: providerRef,
      amount: String(amountCents),
    });
    const data = await this.postForm<{ id: string }>('/refunds', params);
    return {
      provider: this.name,
      refundRef: data.id,
      status: 'refunded',
    };
  }

  async payout(req: PayoutRequest): Promise<PayoutResult> {
    const params = new URLSearchParams({
      amount: String(req.amountCents),
      currency: req.currency.toLowerCase(),
      description: `Cashout to ${req.destinationLabel}`,
      'metadata[userId]': req.userId,
    });
    const data = await this.postForm<{ id: string }>('/payouts', params);
    return {
      provider: this.name,
      payoutRef: data.id,
      status: 'succeeded',
    };
  }
}

export function createPaymentProvider(stripeSecretKey: string | null): PaymentProvider {
  if (stripeSecretKey) {
    return new StripePaymentProvider(stripeSecretKey);
  }
  return new MockPaymentProvider();
}
