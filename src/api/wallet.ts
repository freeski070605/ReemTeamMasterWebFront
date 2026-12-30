import { Transaction } from "../types/transaction";
import { readStoredToken } from "../utils/authSession";
import client from "./client";

export type WalletCurrency = "usd" | "rtc";
export interface AccountStats {
  matchesPlayed: number;
  totalWins: number;
  totalReems: number;
  winRate: number;
  usdEarned: number;
  rtcEarned: number;
  usdNet: number;
  rtcNet: number;
  biggestUsdPayout: number;
  biggestRtcPayout: number;
}

export const getTransactionHistory = async (currency?: WalletCurrency): Promise<Transaction[]> => {
  const { data } = await client.get<Transaction[]>("/wallet/transactions", {
    params: { currency },
  });
  return data;
};

const pendingBalances = new Map<string, Promise<number>>();
export const getWalletBalance = (currency: WalletCurrency = "usd"): Promise<number> => {
  const key = JSON.stringify([readStoredToken(), currency]);
  const pending = pendingBalances.get(key);
  if (pending) return pending;

  const request = client.get<{ balance: number }>("/wallet/balance", { params: { currency } })
    .then(({ data }) => data.balance)
    .finally(() => pendingBalances.delete(key));
  pendingBalances.set(key, request);
  return request;
};

export const getAccountStats = async (): Promise<AccountStats> => {
  const { data } = await client.get<AccountStats>("/wallet/account-stats");
  return data;
};

export const requestWithdrawal = async (params: {
  amount: number;
  payoutMethod: "Cash App" | "Apple Pay" | "PayPal";
  payoutAddress: string;
}) => {
  const { data } = await client.post("/wallet/request-withdrawal", params);
  return data;
};

export const MIN_USD_DEPOSIT = 20;
export const QUICK_DEPOSIT_AMOUNTS = [20, 50, 100, 200, 400];
export const INVALID_USD_DEPOSIT_MESSAGE = `Enter a USD deposit of at least $${MIN_USD_DEPOSIT} in dollars and cents.`;

export function isValidUsdDeposit(amount: number): boolean {
  const cents = Math.round(amount * 100);
  return Number.isSafeInteger(cents) && cents >= MIN_USD_DEPOSIT * 100 && cents / 100 === amount;
}

export interface DepositQuote {
  principalCents: number;
  feeCents: number;
  totalCents: number;
}

export async function getDepositQuote(amount: number): Promise<DepositQuote> {
  if (!isValidUsdDeposit(amount)) throw new Error(INVALID_USD_DEPOSIT_MESSAGE);
  const { data } = await client.post<DepositQuote>("/payment/deposit-quote", { amount });
  return data;
}

export async function createCheckout(amount: number, quote?: DepositQuote): Promise<string> {
  if (!isValidUsdDeposit(amount)) throw new Error(INVALID_USD_DEPOSIT_MESSAGE);
  const { data } = await client.post<{ checkoutUrl: string }>(
    "/payment/create-checkout",
    { amount, ...quote }
  );
  return data.checkoutUrl;
}
