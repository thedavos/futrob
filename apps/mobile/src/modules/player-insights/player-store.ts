import { z } from "zod";
import { Platform } from "react-native";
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

async function checkout(
  Purchases: typeof PurchasesSDK,
  action: StoreChoice | "subscribe",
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
    await Purchases.purchasePackage(selected.item);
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
    const result = await RevenueCatUI.presentPaywall({ offering, displayCloseButton: true });
    if (result === PAYWALL_RESULT.CANCELLED) return "cancelled";
    if (result === PAYWALL_RESULT.RESTORED) return "restored";
    if (result !== PAYWALL_RESULT.PURCHASED) return "unavailable";
  }
  return "paid";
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
    if (action !== "manage" && action !== "restore" && !store.canPurchase)
      return store.active ? "active" : "external";
    if (action === "manage" && !store.active) return "external";
    const Purchases = await connectStore(key, store.appUserId, current, refresh);
    if (!Purchases || !current()) return "cancelled";
    pendingCode = Purchases.PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR;
    if (action === "manage") {
      const { default: RevenueCatUI } = await import("react-native-purchases-ui");
      if (!current()) return "cancelled";
      await RevenueCatUI.presentCustomerCenter();
    } else if (action === "restore") {
      // Restore can return cached access from before expiry. Reconcile below.
      restored = await Purchases.restorePurchases();
      transaction = "restored";
    } else {
      await Purchases.invalidateCustomerInfoCache();
      if (!current()) return "cancelled";
      const info = await Purchases.getCustomerInfo();
      if (!current()) return "cancelled";
      if (hasUnexpiredPurchase(info, store.sandbox)) return "waiting";
      const result = await checkout(Purchases, action, current);
      if (result !== "paid" && result !== "restored") return result;
      transaction = result;
    }
    if (!current()) return "cancelled";
    const verified = await billing.openPlayerStore();
    if (!current() || verified.appUserId !== store.appUserId) return "cancelled";
    if (verified.active) return "active";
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
