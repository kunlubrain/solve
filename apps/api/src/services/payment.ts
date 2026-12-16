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
  readonly name = 'mock_airwallex';

  async charge(req: ChargeRequest): Promise<ChargeResult> {
    if (req.amountCents <= 0) {
      throw new Error('Charge amount must be positive');
    }
    return {
      provider: this.name,
      providerRef: `mock_awx_pi_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      status: 'succeeded',
    };
  }

  async refund(providerRef: string): Promise<RefundResult> {
    return {
      provider: this.name,
      refundRef: `mock_awx_re_${providerRef}_${crypto.randomUUID().slice(0, 8)}`,
      status: 'refunded',
    };
  }

  async payout(req: PayoutRequest): Promise<PayoutResult> {
    if (req.amountCents <= 0) {
      throw new Error('Payout amount must be positive');
    }
    return {
      provider: this.name,
      payoutRef: `mock_awx_po_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      status: 'succeeded',
    };
  }
}

/**
 * Airwallex Global + Mainland China Payment & Payout Provider.
 * Supports global cards, Alipay/WeChat Pay pay-ins, and CNY/USD payouts.
 */
export class AirwallexPaymentProvider implements PaymentProvider {
  readonly name = 'airwallex';
  private readonly baseUrl: string;
  private cachedToken: { token: string; expiresAtMs: number } | null = null;

  constructor(
    private readonly clientId: string,
    private readonly apiKey: string,
    env: 'demo' | 'prod' = 'demo',
  ) {
    this.baseUrl =
      env === 'prod' ? 'https://api.airwallex.com' : 'https://api-demo.airwallex.com';
  }

  private async getAccessToken(): Promise<string> {
    if (this.cachedToken && Date.now() < this.cachedToken.expiresAtMs - 60_000) {
      return this.cachedToken.token;
    }

    const res = await fetch(`${this.baseUrl}/api/v1/authentication/login`, {
      method: 'POST',
      headers: {
        'x-client-id': this.clientId,
        'x-api-key': this.apiKey,
        'Content-Type': 'application/json',
      },
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Airwallex auth error (${res.status}): ${text}`);
    }
    const data = (await res.json()) as { token: string; expires_at: string };
    const expiresAtMs = new Date(data.expires_at).getTime();
    this.cachedToken = { token: data.token, expiresAtMs };
    return data.token;
  }

  private async postJson<T>(path: string, payload: unknown): Promise<T> {
    const token = await this.getAccessToken();
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Airwallex API error (${res.status}): ${text}`);
    }
    return (await res.json()) as T;
  }

  async charge(req: ChargeRequest): Promise<ChargeResult> {
    const data = await this.postJson<{ id: string }>('/api/v1/pa/payment_intents/create', {
      request_id: crypto.randomUUID(),
      amount: Number((req.amountCents / 100).toFixed(2)),
      currency: req.currency.toUpperCase(),
      merchant_order_id: req.metadata.projectId ?? crypto.randomUUID(),
      descriptor: req.description.slice(0, 32),
      metadata: req.metadata,
    });
    return {
      provider: this.name,
      providerRef: data.id,
      status: 'succeeded',
    };
  }

  async refund(providerRef: string, amountCents: number): Promise<RefundResult> {
    const data = await this.postJson<{ id: string }>('/api/v1/pa/refunds/create', {
      request_id: crypto.randomUUID(),
      payment_intent_id: providerRef,
      amount: Number((amountCents / 100).toFixed(2)),
      reason: 'DISPUTE_PROCURER_WIN',
    });
    return {
      provider: this.name,
      refundRef: data.id,
      status: 'refunded',
    };
  }

  async payout(req: PayoutRequest): Promise<PayoutResult> {
    const data = await this.postJson<{ id: string }>('/api/v1/transfers/create', {
      request_id: crypto.randomUUID(),
      source_currency: req.currency.toUpperCase(),
      transfer_currency: req.currency.toUpperCase(),
      transfer_amount: Number((req.amountCents / 100).toFixed(2)),
      transfer_method: 'LOCAL',
      reason: 'FREELANCER_REWARD_CASHOUT',
      reference: `Cashout ${req.destinationLabel}`.slice(0, 35),
      metadata: { userId: req.userId },
    });
    return {
      provider: this.name,
      payoutRef: data.id,
      status: 'succeeded',
    };
  }
}

export function createPaymentProvider(
  clientId: string | null,
  apiKey: string | null,
  env: 'demo' | 'prod' = 'demo',
): PaymentProvider {
  if (clientId && apiKey) {
    return new AirwallexPaymentProvider(clientId, apiKey, env);
  }
  return new MockPaymentProvider();
}
