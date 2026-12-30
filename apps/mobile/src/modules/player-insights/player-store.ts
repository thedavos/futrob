import { randomUUID } from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { z } from "zod";
import { FutrobApiError } from "@futrob/sdk";
import { subscriptionStores } from "@/modules/account/subscription-stores";
import { Linking, Platform } from "react-native";
import type PurchasesSDK from "react-native-purchases";
import type { CustomerInfo, PurchasesOffering } from "react-native-purchases";
import { readLanguage, type MobileLanguage } from "@/modules/identity/mobile-copy";
import { WEB_ORIGIN } from "@/config/env";
import { getFutrobClient } from "@/modules/api/futrob-client";
import {
  getSessionGeneration,
  subscribeSessionGeneration,
  type SessionGeneration,
} from "@/modules/identity/session-store";

const purchaseFailure = z.object({
  code: z.string().optional(),
  userCancelled: z.boolean().optional(),
});
const PLAYER_PLUS_ENTITLEMENT = "futrob_player_plus";
export interface StoreChoice {
  product: string;
  price: string;
  period: "MONTHLY" | "ANNUAL";
}
export type StoreAction = "subscribe" | "restore" | "manage" | StoreChoice;
export type StoreResult =
  | StoreChoice[]
  | "managed"
  | "active"
  | "cancelled"
  | "waiting"
  | "empty"
  | "external"
  | "unavailable";

export function storeKey() {
  if (__DEV__) {
    const testKey = process.env.EXPO_PUBLIC_REVENUECAT_TEST_API_KEY;
    if (
      testKey?.startsWith("test_") &&
      /^https?:\/\/(?:localhost|127\.0\.0\.1|staging\.futrob\.com)(?::\d+)?$/.test(WEB_ORIGIN)
    )
      return testKey;
  }
  const ios = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY;
  const android = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY;
  if (Platform.OS === "ios" && ios?.startsWith("appl_")) return ios;
  if (Platform.OS === "android" && android?.startsWith("goog_")) return android;
  return undefined;
}

// Guard against a second charge using RevenueCat's clock, even if the phone is ahead.
function hasUnexpiredPurchase(info: CustomerInfo, sandbox: boolean) {
  const entitlement = info.entitlements.active[PLAYER_PLUS_ENTITLEMENT];
  if (!entitlement?.isActive || entitlement.isSandbox !== sandbox || !entitlement.expirationDate)
    return false;
  const expires = Date.parse(entitlement.expirationDate);
  const requested = Date.parse(info.requestDate);
  // An unreadable timestamp cannot establish that a second purchase is safe.
  return !Number.isFinite(expires) || !Number.isFinite(requested) || expires > requested;
}

// The native paywall resolves an entire offering by ID, even if its JS object is filtered.
function subscriptions(offering: PurchasesOffering) {
  return offering.availablePackages.flatMap((item) => {
    const { packageType, product } = item;
    if (
      (packageType === "MONTHLY" && product.subscriptionPeriod === "P1M") ||
      (packageType === "ANNUAL" && product.subscriptionPeriod === "P1Y")
    ) {
      const choice: StoreChoice = {
        product: product.identifier,
        price: product.priceString,
        period: packageType,
      };
      return [{ item, choice }];
    }
    return [];
  });
}

// Purchases is a process-wide native singleton. Serialize identity changes and modal presentation.
let inFlight = false;
let configuredLanguage: MobileLanguage | undefined;
let disconnect: (() => void) | undefined;
let signOut: Promise<void> = Promise.resolve();

async function connectStore(
  key: string,
  appUserId: string,
  current: () => boolean,
  refresh: () => void,
) {
  const { default: Purchases, LOG_LEVEL } = await import("react-native-purchases");
  if (!current()) return undefined;
  const language = readLanguage();
  if (!(await Purchases.isConfigured())) {
    await Purchases.setLogLevel(LOG_LEVEL.ERROR);
    if (!current()) return undefined;
    Purchases.configure({
      apiKey: key,
      appUserID: appUserId,
      preferredUILocaleOverride: language,
      automaticDeviceIdentifierCollectionEnabled: false,
    });
    configuredLanguage = language;
  } else if ((await Purchases.getAppUserID()) !== appUserId) {
    if (!current()) return undefined;
    await Purchases.logIn(appUserId);
  }
  if (!current() || (await Purchases.getAppUserID()) !== appUserId) return undefined;
  if (configuredLanguage !== language) {
    await Purchases.overridePreferredLocale(language);
    configuredLanguage = language;
    if (!current()) return undefined;
  }
  disconnect?.();
  const changed = () => {
    if (current()) refresh();
  };
  Purchases.addCustomerInfoUpdateListener(changed);
  const unsubscribe = subscribeSessionGeneration(() => {
    if (current()) return;
    disconnect?.();
    signOut = Purchases.isAnonymous()
      .then(async (anonymous) => {
        if (!anonymous) await Purchases.logOut();
      })
      .then(
        () => undefined,
        () => undefined,
      );
  });
  disconnect = () => {
    unsubscribe();
    Purchases.removeCustomerInfoUpdateListener(changed);
    disconnect = undefined;
  };

  return Purchases;
}

type CheckoutOutcome = "paid" | "restored" | "cancelled" | "unavailable" | "external";

interface CheckoutAttempt {
  key: string;
  pending: string | null;
}

async function reservedCheckout<T extends CheckoutOutcome>(
  attempt: CheckoutAttempt,
  current: () => boolean,
  operation: "purchase" | "restore",
  run: (renew: () => Promise<boolean>) => Promise<T>,
): Promise<T | "external" | "unavailable" | "cancelled"> {
  const billing = getFutrobClient().billing;
  // Persist before sending. A timeout may mean the server committed without a reply.
  const attemptId = attempt.pending ?? randomUUID();
  if (!attempt.pending) await SecureStore.setItemAsync(attempt.key, attemptId);
  if (!current()) return "cancelled";
  let reservationId: string | null;
  try {
    ({ reservationId } = await billing.playerStoreCheckout({ action: "reserve", attemptId }));
  } catch (error) {
    if (!(error instanceof FutrobApiError && error.status === 409)) throw error;
    await SecureStore.deleteItemAsync(attempt.key);
    return "external";
  }
  if (!reservationId) return "unavailable";
  // Once native payment can start, a retry must never reopen this reservation.
  await SecureStore.deleteItemAsync(attempt.key);
  if (!current()) return "cancelled";
  const id = reservationId;
  const renew = async () => {
    if (!current()) return false;
    try {
      const result = await billing.playerStoreCheckout({ action: "renew", reservationId: id });
      return current() && result.reservationId === id;
    } catch {
      return false;
    }
  };
  const timer = setInterval(() => void renew(), 5 * 60_000);
  let release = false;
  try {
    const result = await run(renew);
    release = result === "cancelled" || result === "restored";
    return result;
  } catch (error) {
    // A standalone restore cannot initiate a charge.
    release =
      operation === "restore" || purchaseFailure.safeParse(error).data?.userCancelled === true;
    throw error;
  } finally {
    clearInterval(timer);
    // Never open a second checkout on an ambiguous receipt or before server verification.
    if (release && current()) {
      await billing
        .playerStoreCheckout({ action: "release", reservationId: id })
        .catch(() => undefined);
    }
  }
}

async function checkout(
  Purchases: typeof PurchasesSDK,
  action: StoreChoice | "subscribe",
  attempt: CheckoutAttempt,
  current: () => boolean,
): Promise<StoreResult | "paid" | "restored"> {
  const offering = (await Purchases.getOfferings()).all.player_plus;
  if (!offering) return "unavailable";
  const choices = subscriptions(offering);
  if (!choices.length) return "unavailable";
  if (!current()) return "cancelled";
  if (action !== "subscribe") {
    const selected = choices.find(
      ({ choice }) =>
        choice.product === action.product &&
        choice.period === action.period &&
        choice.price === action.price,
    );
    if (!selected) return "unavailable";
    return reservedCheckout(attempt, current, "purchase", async () => {
      await Purchases.purchasePackage(selected.item);
      return "paid";
    });
  } else if (
    offering.metadata.native_paywall !== true ||
    choices.length !== offering.availablePackages.length
  ) {
    // The SDK otherwise presents its own placeholder for an unpublished paywall.
    return choices
      .map(({ choice }) => choice)
      .sort((a, b) => Number(a.period === "ANNUAL") - Number(b.period === "ANNUAL"));
  } else {
    const { default: RevenueCatUI, PAYWALL_RESULT } = await import("react-native-purchases-ui");
    if (!current()) return "cancelled";
    return reservedCheckout(attempt, current, "purchase", async (renew) => {
      let pending = false;
      const result = await RevenueCatUI.presentPaywall({
        offering,
        displayCloseButton: true,
        callbacks: {
          // A suspended paywall may outlive its reservation. Revalidate at the purchase tap.
          onPurchasePackageInitiated: ({ resume }) => {
            if (pending) resume(false);
            else void renew().then(resume);
          },
          onPurchaseError: ({ error }) => {
            if (error.code === Purchases.PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) pending = true;
          },
        },
      });
      if (pending) return "paid";
      if (result === PAYWALL_RESULT.CANCELLED) return "cancelled";
      if (result === PAYWALL_RESULT.RESTORED) return "restored";
      return result === PAYWALL_RESULT.PURCHASED ? "paid" : "unavailable";
    });
  }
}

export async function runPlayerStore(
  action: StoreAction,
  generation: SessionGeneration,
  refresh: () => void,
): Promise<StoreResult> {
  const key = storeKey();
  const current = () => generation === getSessionGeneration();
  if (!key || !current() || inFlight) return "unavailable";
  inFlight = true;
  let pendingCode: string | undefined;
  let transaction: "paid" | "restored" | undefined;
  let restored: CustomerInfo | undefined;
  try {
    await signOut;
    if (!current()) return "cancelled";
    const billing = getFutrobClient().billing;
    const store = await billing.openPlayerStore();
    if (!current()) return "cancelled";
    if (key.startsWith("test_") && !store.sandbox) return "unavailable";
    const checkoutKey = "futrob.checkout." + store.appUserId;
    const buying = action !== "manage" && action !== "restore";
    if (buying && store.active) return "active";
    if (buying && store.pausedStore) return "external";
    const pending = action === "manage" ? null : await SecureStore.getItemAsync(checkoutKey);
    const attempt = { key: checkoutKey, pending };
    if (!current()) return "cancelled";
    if (buying && !store.canPurchase && !pending) return "external";
    if (action === "manage" && !store.active) {
      if (!store.pausedStore) return "external";
      if (store.pausedStore !== "customer_center") {
        await Linking.openURL(subscriptionStores[store.pausedStore].url);
        return "managed";
      }
    }
    const Purchases = await connectStore(key, store.appUserId, current, refresh);
    if (!Purchases || !current()) return "cancelled";
    pendingCode = Purchases.PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR;
    if (action === "manage") {
      const { default: RevenueCatUI } = await import("react-native-purchases-ui");
      if (!current()) return "cancelled";
      await RevenueCatUI.presentCustomerCenter();
    } else if (action === "restore") {
      // A direct restore can activate Plus just like a restore inside the paywall.
      // Keep restoration available when an existing plan already prevents purchases.
      const restore = async () => {
        restored = await Purchases.restorePurchases();
        return "restored" as const;
      };
      const result =
        store.canPurchase || (pending && !store.active && !store.pausedStore)
          ? await reservedCheckout(attempt, current, "restore", restore)
          : await restore();
      if (result !== "restored") return result;
      transaction = result;
    } else {
      await Purchases.invalidateCustomerInfoCache();
      if (!current()) return "cancelled";
      const info = await Purchases.getCustomerInfo();
      if (!current()) return "cancelled";
      if (hasUnexpiredPurchase(info, store.sandbox)) return "waiting";
      const result = await checkout(Purchases, action, attempt, current);
      if (result !== "paid" && result !== "restored") return result;
      transaction = result;
    }
    if (!current()) return "cancelled";
    const verified = await billing.openPlayerStore();
    if (!current() || verified.appUserId !== store.appUserId) return "cancelled";
    if (verified.active) return "active";
    if (action === "manage" && verified.pausedStore) return "managed";
    if (transaction === "paid") return "waiting";
    let info: CustomerInfo;
    try {
      await Purchases.invalidateCustomerInfoCache();
      if (!current()) return "cancelled";
      info = await Purchases.getCustomerInfo();
    } catch (error) {
      // Only fall back to the restore receipt after the API has confirmed Free.
      if (!restored) throw error;
      info = restored;
    }
    if (!current()) return "cancelled";
    return hasUnexpiredPurchase(info, store.sandbox) ? "waiting" : "empty";
  } catch (error) {
    if (!current()) return "cancelled";
    const failure = purchaseFailure.safeParse(error).data;
    if (transaction || (pendingCode && failure?.code === pendingCode)) return "waiting";
    return failure?.userCancelled ? "cancelled" : "unavailable";
  } finally {
    inFlight = false;
    if (current()) refresh();
  }
}
