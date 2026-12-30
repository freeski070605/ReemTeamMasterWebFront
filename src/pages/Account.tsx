import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import { useAuthStore } from '../store/authStore';
import { AccountStats, createCheckout, DepositQuote, getAccountStats, getDepositQuote, INVALID_USD_DEPOSIT_MESSAGE, isValidUsdDeposit, MIN_USD_DEPOSIT, QUICK_DEPOSIT_AMOUNTS } from '../api/wallet';
import { createRtcCheckout, getRtcBundles, RtcPurchaseBundle, requestRtcRefill } from '../api/rtc';
import { cancelVipSubscription, createVipCheckout } from '../api/vip';
import { PlayerRecord } from '../components/cribs/PlayerRecord';
import TransactionHistory from '../components/wallet/TransactionHistory';
import PayoutForm from '../components/wallet/PayoutForm';
import PlayerAvatar from '../components/game/PlayerAvatar';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { DEFAULT_AVATAR_PATHS } from '../constants/avatars';
import { resolveAvatarUrl } from '../utils/avatar';
import { useWalletBalance } from '../hooks/useWalletBalance';
import { formatRTCCompactAmount } from '../utils/rtcCurrency';

const formatUsdBalance = (amount: number | null): string => {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(amount ?? 0);
};

const formatRtcBalance = (amount: number | null): string => {
  return formatRTCCompactAmount(amount);
};

const formatVipDate = (value?: string | null): string => {
  if (!value) {
    return '--';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '--';
  }
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
};

const Account: React.FC = () => {
  const { user, uploadAvatar, selectDefaultAvatar, refreshVipStatus } = useAuthStore();
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);
  const [searchParams, setSearchParams] = useSearchParams();
  const [file, setFile] = useState<File | null>(null);
  const [depositBusy, setDepositBusy] = useState(false);
  const [customDeposit, setCustomDeposit] = useState('');
  const [depositQuote, setDepositQuote] = useState<DepositQuote | null>(null);
  const customDepositValid = isValidUsdDeposit(Number(customDeposit));
  const [rtcBundles, setRtcBundles] = useState<RtcPurchaseBundle[]>([]);
  const [rtcBundlesLoading, setRtcBundlesLoading] = useState(true);
  const [rtcBundlesError, setRtcBundlesError] = useState<string | null>(null);
  const [purchasingBundleId, setPurchasingBundleId] = useState<string | null>(null);
  const [rtcRefillLoading, setRtcRefillLoading] = useState(false);
  const [rtcRefillNextEligibleAt, setRtcRefillNextEligibleAt] = useState<string | null>(null);
  const [vipCheckoutLoading, setVipCheckoutLoading] = useState(false);
  const [vipCancelOpen, setVipCancelOpen] = useState(false);
  const [vipCanceling, setVipCanceling] = useState(false);
  const [accountStats, setAccountStats] = useState<AccountStats | null>(null);
  const [accountStatsLoading, setAccountStatsLoading] = useState(true);
  const [accountStatsError, setAccountStatsError] = useState<string | null>(null);
  const {
    balance: usdBalance,
    loading: usdBalanceLoading,
    error: usdBalanceError,
    refresh: refreshUsdBalance,
  } = useWalletBalance({ currency: 'usd', refreshIntervalMs: 15000 });
  const {
    balance: rtcBalance,
    loading: rtcBalanceLoading,
    error: rtcBalanceError,
    refresh: refreshRtcBalance,
  } = useWalletBalance({ currency: 'rtc', refreshIntervalMs: 15000 });

  useEffect(() => {
    const paymentStatus = searchParams.get('paymentStatus');
    const paymentType = searchParams.get('paymentType');
    if (!paymentStatus) {
      return;
    }

    if (paymentStatus === 'success') {
      if (paymentType === 'rtc') {
        toast.success('RTC purchase complete. Your balance is refreshing.');
      } else if (paymentType === 'vip') {
        toast.success('VIP subscription active. Private tables unlocked.');
        void refreshVipStatus(true);
      } else {
        toast.success('Deposit complete. Your balance is refreshing.');
      }
      window.dispatchEvent(new Event('wallet-balance-refresh'));
      void Promise.all([refreshUsdBalance(), refreshRtcBalance()]);
    } else {
      toast.info(`Checkout status: ${paymentStatus}`);
    }

    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('paymentStatus');
    nextParams.delete('paymentType');
    nextParams.delete('bundleId');
    nextParams.delete('userId');
    nextParams.delete('amount');
    setSearchParams(nextParams, { replace: true });
  }, [refreshRtcBalance, refreshUsdBalance, refreshVipStatus, searchParams, setSearchParams]);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files?.[0]) {
      setFile(event.target.files[0]);
      return;
    }
    setFile(null);
  };

  const handleUpload = async () => {
    if (!file) return;
    await uploadAvatar(file);
    setFile(null);
  };

  const handleDeposit = async (amount: number) => {
    if (!isValidUsdDeposit(amount)) {
      toast.error(INVALID_USD_DEPOSIT_MESSAGE);
      return;
    }

    setDepositBusy(true);
    setDepositQuote(null);
    try {
      setDepositQuote(await getDepositQuote(amount));
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Unable to calculate deposit.');
    } finally {
      setDepositBusy(false);
    }
  };

  const confirmDeposit = async () => {
    if (!depositQuote || depositBusy) return;
    setDepositBusy(true);
    try {
      const checkoutUrl = await createCheckout(depositQuote.principalCents / 100, depositQuote);
      if (checkoutUrl) {
        window.location.href = checkoutUrl;
        return;
      }
      toast.error('Failed to start checkout.');
    } catch (error) {
      console.error('Deposit error:', error);
      const apiMessage =
        (error as any)?.response?.data?.errors?.[0]?.detail ||
        (error as any)?.response?.data?.message;
      toast.error(apiMessage || 'Failed to initiate deposit.');
      setDepositQuote(null);
    } finally {
      setDepositBusy(false);
    }
  };

  const handleCustomDeposit = () => {
    const amount = Number(customDeposit);
    void handleDeposit(amount);
  };

  const fetchRtcBundles = useCallback(async () => {
    try {
      setRtcBundlesLoading(true);
      setRtcBundlesError(null);
      const bundles = await getRtcBundles();
      setRtcBundles(bundles);
    } catch (error: any) {
      setRtcBundles([]);
      setRtcBundlesError(error?.response?.data?.message || 'Failed to load Reem Team Cash bundles.');
    } finally {
      setRtcBundlesLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchRtcBundles();
  }, [fetchRtcBundles]);

  useEffect(() => {
    void refreshVipStatus();
  }, [refreshVipStatus]);

  const fetchAccountStats = useCallback(async () => {
    try {
      setAccountStatsLoading(true);
      setAccountStatsError(null);
      const nextStats = await getAccountStats();
      setAccountStats(nextStats);
    } catch (error: any) {
      setAccountStats(null);
      setAccountStatsError(error?.response?.data?.message || 'Failed to load account stats.');
    } finally {
      setAccountStatsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAccountStats();
  }, [fetchAccountStats]);

  const handleRtcPurchase = async (bundleId: string) => {
    setPurchasingBundleId(bundleId);
    try {
      const checkoutUrl = await createRtcCheckout(bundleId);
      if (checkoutUrl) {
        window.location.href = checkoutUrl;
        return;
      }

      toast.error('Failed to start RTC checkout.');
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Could not start Reem Team Cash checkout.');
    } finally {
      setPurchasingBundleId(null);
    }
  };

  const handleRtcRefill = async () => {
    setRtcRefillLoading(true);
    try {
      const result = await requestRtcRefill();
      setRtcRefillNextEligibleAt(result.nextEligibleAt);
      if (result.refilled) {
        toast.success(`Daily RTC boost claimed: +${formatRTCCompactAmount(result.refillAmount)} RTC`);
      } else {
        toast.info('Daily RTC boost already claimed. Check back later.');
      }
      window.dispatchEvent(new Event('wallet-balance-refresh'));
      void refreshRtcBalance();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Could not claim daily RTC.');
    } finally {
      setRtcRefillLoading(false);
    }
  };

  const handleVipCheckout = async () => {
    if (isVipActive) {
      toast.info('VIP is already active on your account.');
      return;
    }
    setVipCheckoutLoading(true);
    try {
      const checkoutUrl = await createVipCheckout();
      if (checkoutUrl) {
        window.location.href = checkoutUrl;
        return;
      }
      toast.error('Failed to start VIP checkout.');
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Could not start VIP checkout.');
    } finally {
      setVipCheckoutLoading(false);
    }
  };

  const handleVipCancel = async () => {
    if (vipCanceling) {
      return;
    }
    setVipCanceling(true);
    try {
      await cancelVipSubscription();
      toast.success('VIP cancellation scheduled. Access remains until your billing period ends.');
      setVipCancelOpen(false);
      void refreshVipStatus();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Could not cancel VIP.');
    } finally {
      setVipCanceling(false);
    }
  };

  const handleVipSync = async () => {
    if (vipCheckoutLoading || vipCanceling) {
      return;
    }
    try {
      await refreshVipStatus(true);
      toast.success('VIP status synced.');
    } catch {
      toast.error('Could not sync VIP status.');
    }
  };

  const bestValueBundleId = useMemo(() => {
    return rtcBundles.reduce<{ id: string; ratio: number } | null>((best, bundle) => {
      const ratio = bundle.usdPrice > 0 ? bundle.rtcAmount / bundle.usdPrice : 0;
      if (!best || ratio > best.ratio) {
        return { id: bundle.id, ratio };
      }
      return best;
    }, null)?.id ?? null;
  }, [rtcBundles]);

  const resolvedCurrentAvatar = useMemo(() => {
    if (!user?.avatarUrl) {
      return '';
    }
    return resolveAvatarUrl(user.avatarUrl) || user.avatarUrl;
  }, [user?.avatarUrl]);

  const hasCustomAvatar = useMemo(() => {
    if (!user?.avatarUrl) {
      return false;
    }

    return !DEFAULT_AVATAR_PATHS.some((path) => {
      const resolvedDefaultPath = resolveAvatarUrl(path) || path;
      return user.avatarUrl === path || resolvedCurrentAvatar === resolvedDefaultPath;
    });
  }, [resolvedCurrentAvatar, user?.avatarUrl]);

  const walletSyncLabel = useMemo(() => {
    if (usdBalanceError || rtcBalanceError) {
      return 'Sync issue';
    }
    if (usdBalanceLoading || rtcBalanceLoading) {
      return 'Syncing';
    }
    return 'Live';
  }, [rtcBalanceError, rtcBalanceLoading, usdBalanceError, usdBalanceLoading]);

  const vipStatus = (user?.vipStatus || 'NONE').toUpperCase();
  const vipStatusLabel = useMemo(() => {
    switch (vipStatus) {
      case 'ACTIVE':
        return 'Active';
      case 'PENDING':
        return 'Pending Activation';
      case 'PAUSED':
        return 'Paused';
      case 'CANCELED':
        return 'Canceled';
      case 'DEACTIVATED':
        return 'Deactivated';
      case 'COMPLETED':
        return 'Completed';
      default:
        return 'Not Active';
    }
  }, [vipStatus]);
  const isVipActive = !!user?.isVip;
  const canCancelVip = vipStatus === 'ACTIVE' || vipStatus === 'PENDING' || vipStatus === 'PAUSED';
  const isVipCanceled = vipStatus === 'CANCELED';
  const vipRenewalLabel = useMemo(() => {
    if (!user?.vipExpiresAt) {
      return isVipActive ? 'Renewal date pending' : '--';
    }
    const formatted = formatVipDate(user.vipExpiresAt);
    if (isVipCanceled) {
      return `Access ends on ${formatted}`;
    }
    return `Renews on ${formatted}`;
  }, [isVipActive, isVipCanceled, user?.vipExpiresAt]);
  const vipSinceLabel = useMemo(() => formatVipDate(user?.vipSince ?? null), [user?.vipSince]);
  const vipBadgeClass = useMemo(() => {
    if (isVipActive || vipStatus === 'PENDING') {
      return 'border-amber-300/40 bg-amber-300/10 text-amber-200';
    }
    return 'border-white/15 bg-white/5 text-white/70';
  }, [isVipActive, vipStatus]);

  return (
    <div className="rt-account relative space-y-6">
      <div className="pointer-events-none absolute -top-20 left-1/2 -z-10 h-72 w-72 -translate-x-1/2 rounded-full bg-amber-300/10 blur-3xl account-aura" />

      <header className="account-reveal relative overflow-hidden rounded-[30px] border border-amber-300/25 bg-gradient-to-br from-emerald-950 via-neutral-950 to-neutral-900 p-5 sm:p-9">
        <div className="account-hero-pattern pointer-events-none absolute inset-0 opacity-40" />
        <div className="relative flex flex-wrap items-center justify-between gap-6">
          <div className="flex min-w-0 flex-wrap items-center gap-5">
            <PlayerAvatar player={{ name: user?.username || 'Player', avatarUrl: user?.avatarUrl }} size="lg" />
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-[0.22em] text-amber-200">Player career</p>
              <h1 className="mt-2 break-all text-3xl rt-page-title sm:text-5xl">{user?.username || 'Player'}</h1>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${vipBadgeClass}`}>
                  {isVipActive ? 'VIP member' : `VIP ? ${vipStatusLabel}`}
                </span>
                <a href="#identity" className="text-sm text-white/75 underline underline-offset-4">Edit profile</a>
              </div>
            </div>
          </div>
          <nav className="rt-play-nav" aria-label="Account sections">
            <a href="#stats">Career</a><a href="#wallet">Wallet</a><a href="#identity">Settings</a>
          </nav>
        </div>
      </header>

      <section id="stats" className="account-reveal scroll-mt-20 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl rt-page-title">Career overview</h2>
          <span role="status" className="text-sm text-white/65">
            {accountStatsLoading ? 'Loading career statistics?' : accountStatsError ? 'Statistics unavailable' : 'Lifetime record'}
          </span>
        </div>
        {accountStatsError && <div role="alert" className="rounded-xl border border-red-300/25 p-4 text-sm text-red-200">
          {accountStatsError} <button className="rt-check" onClick={() => void fetchAccountStats()}>Retry</button>
        </div>}
        <PlayerRecord stats={accountStats} loading={accountStatsLoading} playerId={user?._id} />
      </section>

      <section id="wallet" className="scroll-mt-20 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl rt-page-title">Wallet & activity</h2>
          <span className="text-sm text-white/65">{walletSyncLabel}</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="account-stat-tile rounded-2xl p-4">
            <p className="text-sm text-white/65">USD Wallet</p>
            <p className="mt-2 text-2xl rt-page-title">{usdBalanceLoading ? 'Loading?' : usdBalanceError || usdBalance === null ? 'Unavailable' : formatUsdBalance(usdBalance)}</p>
          </div>
          <div className="account-stat-tile rounded-2xl p-4">
            <p className="text-sm text-white/65">Reem Team Cash</p>
            <p className="mt-2 text-2xl rt-page-title">{rtcBalanceLoading ? 'Loading?' : rtcBalanceError || rtcBalance === null ? 'Unavailable' : formatRtcBalance(rtcBalance)}</p>
          </div>
        </div>
        <div className="grid min-w-0 gap-6 xl:grid-cols-2">
          <div className="min-w-0 space-y-6">
          <div className="account-reveal rt-landscape-compact-card rt-panel-strong rounded-2xl p-6" style={{ animationDelay: '80ms' }}>
            <div className="flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">
              <div>
                <div className="text-xs uppercase tracking-[0.2em] text-white/50">Deposit Wallet</div>
                <h2 className="mt-2 text-2xl rt-page-title">Top Up USD Balance</h2>
              </div>
              <span className="rounded-full border border-amber-300/30 bg-amber-300/10 px-3 py-1 text-[11px] uppercase tracking-[0.17em] text-amber-200">
                Square Checkout
              </span>
            </div>

            <p className="mt-3 text-sm text-white/65">
              Minimum deposit is ${MIN_USD_DEPOSIT} before processing fees. This aligns with admission to the lowest $5 private USD Crib.
            </p>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
              {QUICK_DEPOSIT_AMOUNTS.map((amount) => (
                <Button
                  key={amount}
                  variant="secondary"
                  disabled={depositBusy}
                  onClick={() => void handleDeposit(amount)}
                  className="h-11 rounded-xl border-white/20 bg-white/[0.06] hover:bg-white/[0.12]"
                >
                  ${amount}
                </Button>
              ))}
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]">
              <Input
                label="Custom Amount"
                type="number"
                min={MIN_USD_DEPOSIT}
                step="0.01"
                placeholder="e.g. 75"
                value={customDeposit}
                onChange={(event) => { setCustomDeposit(event.target.value); setDepositQuote(null); }}
                disabled={depositBusy}
                error={customDeposit.trim() && !customDepositValid ? INVALID_USD_DEPOSIT_MESSAGE : undefined}
              />
              <Button
                className="sm:mt-[1.55rem]"
                disabled={depositBusy || !customDepositValid}
                onClick={handleCustomDeposit}
              >
                Review Deposit
              </Button>
            </div>

            {depositQuote && (
              <div className="mt-4 space-y-3 rounded-xl border border-amber-300/25 bg-black/25 p-4">
                <dl className="grid grid-cols-[1fr_auto] gap-2 text-sm text-white/80">
                  <dt>Requested USD deposit</dt><dd>{formatUsdBalance(depositQuote.principalCents / 100)}</dd>
                  <dt>Processing fee</dt><dd>{formatUsdBalance(depositQuote.feeCents / 100)}</dd>
                  <dt className="font-semibold">Total payment</dt><dd className="font-semibold">{formatUsdBalance(depositQuote.totalCents / 100)}</dd>
                  <dt>Amount credited to USD wallet</dt><dd className="text-emerald-300">{formatUsdBalance(depositQuote.principalCents / 100)}</dd>
                </dl>
                <div className="flex flex-wrap gap-2">
                  <Button disabled={depositBusy} onClick={() => void confirmDeposit()}>Continue to Square</Button>
                  <Button disabled={depositBusy} variant="secondary" onClick={() => setDepositQuote(null)}>Cancel</Button>
                </div>
              </div>
            )}
            {usdBalanceError && <p className="mt-3 text-sm text-red-300">{usdBalanceError}</p>}
            <p className="mt-3 text-xs text-white/50">Payments redirect to a secure hosted checkout.</p>
          </div>

          <div className="account-reveal rt-landscape-compact-card rt-panel-strong rounded-2xl p-6" style={{ animationDelay: '140ms' }}>
            <div className="flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">
              <div>
                <div className="text-xs uppercase tracking-[0.2em] text-white/50">Reem Team Cash Wallet</div>
                <h2 className="mt-2 text-2xl rt-page-title">Load RTC for Crib Lanes</h2>
              </div>
              <span className="rounded-full border border-white/14 bg-white/5 px-3 py-1 text-[11px] uppercase tracking-[0.17em] text-white/70">
                {rtcBalanceLoading ? 'Syncing' : `${formatRtcBalance(rtcBalance)} RTC`}
              </span>
            </div>

            <p className="mt-3 text-sm text-white/65">
              Use RTC bundles for crib games.
            </p>

            <div className="mt-4 rounded-2xl border border-white/12 bg-black/25 p-4">
              <div className="text-xs uppercase tracking-[0.18em] text-white/55">Daily RTC Boost</div>
              <div className="mt-2 text-sm text-white/70">
                Keep your bankroll topped up with a once‑per‑day refill.
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <Button
                  variant="secondary"
                  disabled={rtcRefillLoading}
                  onClick={() => void handleRtcRefill()}
                >
                  {rtcRefillLoading ? 'Claiming...' : 'Claim Daily RTC'}
                </Button>
                {rtcRefillNextEligibleAt && (
                  <div className="text-xs text-white/55">
                    Next eligible: {new Date(rtcRefillNextEligibleAt).toLocaleString()}
                  </div>
                )}
              </div>
            </div>

            {rtcBalanceError && <p className="mt-3 text-sm text-red-300">{rtcBalanceError}</p>}
            {rtcBundlesError && <p className="mt-3 text-sm text-red-300">{rtcBundlesError}</p>}

            {rtcBundlesLoading ? (
              <p className="mt-4 text-sm text-white/60">Loading bundles...</p>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {rtcBundles.map((bundle) => {
                  const rtcPerDollar = bundle.usdPrice > 0 ? Math.floor(bundle.rtcAmount / bundle.usdPrice) : 0;
                  const isBestValue = bundle.id === bestValueBundleId;
                  const isPurchasing = purchasingBundleId === bundle.id;

                  return (
                    <button
                      key={bundle.id}
                      type="button"
                      onClick={() => void handleRtcPurchase(bundle.id)}
                      disabled={!!purchasingBundleId}
                      className="group relative rounded-2xl border border-white/14 bg-black/20 p-4 text-left transition hover:border-amber-300/40 hover:bg-black/35 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {isBestValue && (
                        <span className="mb-2 inline-block rounded-full lg:absolute lg:right-3 lg:top-3 lg:mb-0 border border-amber-200/50 bg-amber-200/18 px-2 py-0.5 text-[10px] uppercase tracking-[0.14em] text-amber-100">
                          Best Value
                        </span>
                      )}
                      <div className="text-[11px] uppercase tracking-[0.17em] text-white/55">${bundle.usdPrice.toFixed(2)} USD</div>
                      <div className="mt-1 break-words text-2xl rt-page-title text-white">{formatRTCCompactAmount(bundle.rtcAmount)} RTC</div>
                      <div className="mt-1 text-xs text-white/62">{formatRTCCompactAmount(rtcPerDollar)} RTC per $1</div>
                      <div className="mt-3 text-xs text-amber-100/90">
                        {isPurchasing ? 'Redirecting to checkout...' : 'Buy this bundle'}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <p className="mt-4 text-xs text-white/50">
              Cash Crown tournaments use USD buy-ins. RTC applies to crib and RTC lanes.
            </p>
          </div>

          </div>
          <div className="min-w-0 space-y-6">
            <div className="min-w-0 space-y-3">
              <section aria-labelledby="withdrawal-processing-heading" className="rounded-2xl border border-amber-300/25 bg-black/40 p-4">
                <h3 id="withdrawal-processing-heading" className="text-sm font-semibold text-amber-100">Withdrawal processing</h3>
                <p className="mt-2 text-sm font-medium text-emerald-300">Withdrawals are processed within 1 hour. Requested funds are reserved immediately and payments are manually processed by the ReemTeam team.</p>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-white/75 marker:text-amber-300">
                  <li>ReemTeam withdrawal fee: $0.</li>
                  <li>Supported methods: Cash App, Apple Pay and PayPal.</li>
                  <li>RTC cannot be withdrawn.</li>
                </ul>
              </section>
              <PayoutForm />
            </div>
            <div className="account-reveal rt-panel-strong min-w-0 rounded-2xl p-4 sm:p-6">
              <section id="activity"><TransactionHistory embedded pageSize={10} /></section>
            </div>
          </div>
        </div>
      </section>

      <section id="identity" className="scroll-mt-20 space-y-5">
        <h2 className="text-2xl rt-page-title">Account settings</h2>
        <div className="grid min-w-0 gap-6 xl:grid-cols-2">
          <div className="account-reveal rt-landscape-compact-card rt-panel-strong rounded-2xl p-6" style={{ animationDelay: '110ms' }}>
            <div className="flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">
              <div>
                <div className="text-xs uppercase tracking-[0.2em] text-white/50">Player Identity</div>
                <h2 className="mt-2 text-2xl rt-page-title">Table identity</h2>
              </div>
              <span className="rounded-full border border-white/14 bg-white/5 px-3 py-1 text-[11px] uppercase tracking-[0.17em] text-white/70">
                {hasCustomAvatar ? 'Custom Avatar' : 'Default Avatar'}
              </span>
            </div>

            <div className="mt-5 rounded-2xl border border-white/12 bg-gradient-to-r from-white/[0.05] to-amber-300/[0.04] p-4">
              <div className="flex flex-wrap items-center gap-4 sm:flex-nowrap">
                <PlayerAvatar
                  player={{ name: user?.username || 'Player', avatarUrl: user?.avatarUrl }}
                  size="lg"
                />
                <div>
                  <div className="text-xl rt-page-title text-white">{user?.username || 'Player'}</div>
                  <div className="text-sm text-white/65">{user?.email || 'No email loaded'}</div>
                  <div className="mt-1 text-xs uppercase tracking-[0.16em] text-white/45">
                    {hasCustomAvatar ? 'Custom profile art equipped' : 'Using team default avatar'}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6">
              <label
                htmlFor="avatar-upload"
                className="block cursor-pointer rounded-2xl border border-dashed border-white/25 bg-white/[0.02] px-4 py-4 transition hover:border-amber-300/45 hover:bg-white/[0.05]"
              >
                <div className="text-xs uppercase tracking-[0.18em] text-white/55">Upload Avatar</div>
                <div className="mt-2 break-all text-sm text-white/88">{file ? file.name : 'Choose an image file'}</div>
                <div className="mt-1 text-xs text-white/50">PNG, JPG, GIF, or WEBP</div>
              </label>
              <input
                id="avatar-upload"
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp"
                onChange={handleFileChange}
                className="sr-only"
              />
              <Button className="mt-3 w-full" onClick={() => void handleUpload()} disabled={!file}>
                Upload Selected File
              </Button>
            </div>

            <div className="mt-6 border-t border-white/10 pt-5">
              <div className="text-xs uppercase tracking-[0.2em] text-white/50">Default Avatar Set</div>
              <div className="mt-3 grid grid-cols-4 gap-3 sm:grid-cols-5">
                {DEFAULT_AVATAR_PATHS.map((avatarPath) => {
                  const avatarPreviewUrl = resolveAvatarUrl(avatarPath) || avatarPath;
                  const isSelected = user?.avatarUrl === avatarPath || resolvedCurrentAvatar === avatarPreviewUrl;

                  return (
                    <button
                      key={avatarPath}
                      aria-pressed={isSelected}
                      type="button"
                      onClick={() => void selectDefaultAvatar(avatarPath)}
                      className={`rt-avatar-choice relative rounded-2xl border p-1 transition ${
                        isSelected
                          ? 'border-amber-300/70 bg-amber-300/10'
                          : 'border-white/14 bg-black/15 hover:border-white/35'
                      }`}
                    >
                      <img src={avatarPreviewUrl} alt="Default Avatar" className="h-14 w-full rounded-xl object-cover" />
                      {isSelected && (
                        <span className="absolute -right-1 -top-1 rounded-full border border-amber-100/65 bg-amber-200/90 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em] text-black">
                          Active
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div id="vip" className="account-reveal rt-landscape-compact-card rt-panel-strong scroll-mt-20 rounded-2xl p-6" style={{ animationDelay: '150ms' }}>
            <div className="flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">
              <div>
                <div className="text-xs uppercase tracking-[0.2em] text-white/50">VIP Membership</div>
                <h2 className="mt-2 text-2xl rt-page-title">Private RTC + USD Tables</h2>
                <p className="mt-2 text-sm text-white/65">
                  Host your own private RTC or USD Crib with invite-only access and human-only gameplay.
                </p>
              </div>
              <span className={`rounded-full border px-3 py-1 text-[11px] uppercase tracking-[0.17em] ${vipBadgeClass}`}>
                {vipStatusLabel}
              </span>
            </div>

            <p className="mt-4 text-sm text-white/70"><strong className="text-amber-200">$4.99 USD per month</strong>, billed automatically each month until canceled.</p>
            <div className="mt-4 grid gap-2 text-sm text-white/70">
              <div>Status: <span className="text-white/90">{vipStatusLabel}</span></div>
              <div>Billing: {vipRenewalLabel}</div>
              <div>Member since: {vipSinceLabel}</div>
            </div>

            <ul className="mt-4 space-y-2 text-sm text-white/70 list-disc pl-5">
              <li>Private RTC stakes of 1,000, 5,000, 10,000, 25,000 or 50,000 RTC.</li>
              <li>Private USD stakes of $5, $10, $20, $50 or $100.</li>
              <li>Invite players to your private Crib using a shared invite link.</li>
              <li>Active members receive a VIP badge. Your current membership status appears above.</li>
            </ul>
            <p className="mt-4 text-sm text-white/65">Cancel to stop future renewals while keeping access for the remaining paid billing period. VIP membership does not improve your chances of winning or change payouts.</p>

            <div className="mt-5 flex flex-wrap gap-3">
              {isVipActive ? (
                <>
                  {canCancelVip && (
                    <Button
                      variant="danger"
                      onClick={() => setVipCancelOpen(true)}
                      disabled={vipCanceling}
                    >
                      {vipCanceling ? 'Canceling...' : 'Cancel VIP'}
                    </Button>
                  )}
                  <Link to="/tables">
                    <Button variant="secondary">Create Private Table</Button>
                  </Link>
                </>
              ) : (
                <>
                  <Button onClick={handleVipCheckout} disabled={vipCheckoutLoading}>
                    {vipCheckoutLoading ? 'Starting VIP...' : 'Start VIP ($4.99/mo)'}
                  </Button>
                  <Button variant="secondary" onClick={handleVipSync}>
                    Sync VIP Status
                  </Button>
                </>
              )}
            </div>

            {isVipCanceled && user?.vipExpiresAt && (
              <p className="mt-3 text-xs text-white/55">
                Cancellation scheduled. VIP access remains until {formatVipDate(user.vipExpiresAt)}.
              </p>
            )}
          </div>

          <div className="account-reveal rt-landscape-compact-card rt-panel-strong rounded-2xl p-6" style={{ animationDelay: '170ms' }}>
            <div className="text-xs uppercase tracking-[0.2em] text-white/50">Account Security</div>
            <h3 className="mt-2 text-xl rt-page-title">Credential-First Access</h3>
            <p className="mt-2 text-sm text-white/65">
              Use your email and password to access this account.
            </p>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-white/10 bg-black/20 p-3">
                <div className="text-[11px] uppercase tracking-[0.16em] text-white/50">Login Method</div>
                <div className="mt-1 text-sm text-white/88">Email + Password</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/20 p-3">
                <div className="text-[11px] uppercase tracking-[0.16em] text-white/50">Payout Protection</div>
                <div className="mt-1 text-sm text-white/88">Manual Review on Requests</div>
              </div>
            </div>
          </div>


        </div>
      </section>

      <Modal
        isOpen={vipCancelOpen}
        onClose={() => setVipCancelOpen(false)}
        onConfirm={handleVipCancel}
        title="Cancel VIP Membership?"
        confirmLabel={vipCanceling ? 'Canceling...' : 'Cancel VIP'}
      >
        <div className="space-y-2">
          <p>
            This will stop future VIP renewals. You keep VIP access until your current billing period ends.
          </p>
          <p className="text-xs text-white/60">
            Need help? Reach out to support before the renewal date.
          </p>
        </div>
      </Modal>
    </div>
  );
};

export default Account;
