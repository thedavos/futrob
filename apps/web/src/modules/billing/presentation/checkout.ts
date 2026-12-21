import type { PaymentStatus, PlayerPaymentStatus } from "@futrob/api-contracts";
import { MONTHLY_PRICE_USD } from "@futrob/billing";

interface CheckoutWindow extends Window {
  Paddle?: {
    Environment: { set(mode: "sandbox"): void };
    Initialize(options: { token: string }): void;
    Checkout: { open(options: { transactionId: string; settings: { successUrl: string } }): void };
  };
  Culqi?: {
    publicKey: string;
    token?: { id: string };
    settings(options: { title: string; currency: string; amount: number }): void;
    options(options: {
      paymentMethods: {
        tarjeta: boolean;
        yape: boolean;
        bancaMovil: boolean;
        agente: boolean;
        billetera: boolean;
        cuotealo: boolean;
      };
    }): void;
    open(): void;
    close(): void;
  };
  culqi?: () => void;
}

function script(src: string) {
  return new Promise<void>((resolve, reject) => {
    const tag = document.createElement("script");
    tag.src = src;
    tag.onload = () => resolve();
    tag.onerror = () => reject(new Error("Payment SDK unavailable"));
    document.head.append(tag);
  });
}
let initialized = false;
export async function openHostedPayment(status: PaymentStatus | PlayerPaymentStatus, url: string) {
  if (status.provider === "stripe") {
    window.location.assign(url);
    return;
  }
  if (status.provider !== "paddle" || !status.publicKey)
    throw new Error("Missing payment configuration");
  const transactionId = new URL(url).searchParams.get("_ptxn");
  if (!transactionId?.startsWith("txn_")) throw new Error("Missing transaction");
  const sdk: CheckoutWindow = window;
  if (!sdk.Paddle) await script("https://cdn.paddle.com/paddle/v2/paddle.js");
  const paddle = sdk?.Paddle;
  if (!paddle) throw new Error("Paddle unavailable");
  if (!initialized) {
    if (status.publicKey.startsWith("test_")) paddle.Environment.set("sandbox");
    paddle.Initialize({ token: status.publicKey });
    initialized = true;
  }
  paddle.Checkout.open({ transactionId, settings: { successUrl: window.location.href } });
}

export async function tokenize(
  publicKey: string,
  plan: "pro" | "league" | "player_premium",
  done: (token: string | null) => void,
) {
  const sdk: CheckoutWindow = window;
  if (!sdk.Culqi) await script("https://checkout.culqi.com/js/v4");
  const culqi = sdk?.Culqi;
  if (!culqi || !sdk) throw new Error("Culqi unavailable");
  culqi.publicKey = publicKey;
  culqi.settings({ title: "Futrob", currency: "USD", amount: MONTHLY_PRICE_USD[plan] * 100 });
  culqi.options({
    paymentMethods: {
      tarjeta: true,
      yape: false,
      bancaMovil: false,
      agente: false,
      billetera: false,
      cuotealo: false,
    },
  });
  sdk.culqi = () => {
    sdk.culqi = undefined;
    culqi.close();
    done(culqi.token?.id ?? null);
  };
  culqi.open();
}
