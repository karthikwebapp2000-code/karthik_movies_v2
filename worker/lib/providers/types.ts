export type ProviderConnectionStatus = "UNCONFIGURED" | "SANDBOX" | "LIVE";

export interface ProviderReservationRequest {
  showtimeId: string;
  seatCodes: string[];
  userUid: string;
  lockId: string;
}

export interface ProviderReservationResult {
  confirmed: boolean;
  providerName: string;
  providerReferenceId?: string;
  status: ProviderConnectionStatus;
  reason?: string;
}

export interface TicketingProviderAdapter {
  readonly name: string;
  getStatus(): ProviderConnectionStatus;
  confirmSeats(req: ProviderReservationRequest): Promise<ProviderReservationResult>;
}

export interface PaymentProviderAdapter {
  readonly name: string;
  getStatus(): ProviderConnectionStatus;
  verifyPayment(paymentIntentId: string, amountPaise: number): Promise<{ verified: boolean; reason?: string }>;
}

export class UnconfiguredTicketingProvider implements TicketingProviderAdapter {
  readonly name = "UNCONFIGURED";

  getStatus(): ProviderConnectionStatus {
    return "UNCONFIGURED";
  }

  async confirmSeats(_req: ProviderReservationRequest): Promise<ProviderReservationResult> {
    return {
      confirmed: false,
      providerName: this.name,
      status: "UNCONFIGURED",
      reason:
        "No authorized cinema or ticketing provider is configured. An internal seat lock does not reserve a real cinema seat.",
    };
  }
}

export class UnconfiguredPaymentProvider implements PaymentProviderAdapter {
  readonly name = "UNCONFIGURED";

  getStatus(): ProviderConnectionStatus {
    return "UNCONFIGURED";
  }

  async verifyPayment(
    _paymentIntentId: string,
    _amountPaise: number
  ): Promise<{ verified: boolean; reason?: string }> {
    return {
      verified: false,
      reason: "Payment gateway is not configured.",
    };
  }
}
