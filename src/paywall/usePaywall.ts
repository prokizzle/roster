import { useCallback, useEffect, useRef, useState } from 'react';
import Purchases from 'react-native-purchases';
import type { Plan } from '../copy';
import { type EpisodePackages, isCancelled, isPending, pickPackages, restoreOutcome, trialApplies } from './packages';

/** `trial`: the annual plan's free week applies to this account (packages.ts `trialApplies`). */
export type OfferingsState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; packages: EpisodePackages; trial: boolean };
export type PaywallBusy = 'idle' | 'purchasing' | 'restoring';
export type PaywallNotice = 'restored' | 'nothingToRestore' | 'purchaseFailed' | 'purchasePending' | 'restoreFailed';

export interface PaywallController {
  offerings: OfferingsState;
  selected: Plan;
  busy: PaywallBusy;
  notice: PaywallNotice | null;
  select(plan: Plan): void;
  purchase(): void;
  restore(): void;
  retry(): void;
}

const LOADING: OfferingsState = { status: 'loading' };
const ERROR: OfferingsState = { status: 'error' };

/**
 * The paywall's state (goodparts-dsvh): the two packages from RevenueCat's current offering, the
 * selected plan (annual first), one purchase or restore at a time, and what to tell the person
 * afterwards. Unlocking is not decided here: a purchase or restore updates CustomerInfo, and
 * `useEpisodesEntitlement` follows that. With purchases off (no SDK key) nothing is called and the
 * offerings read as an error, so the paywall shows no prices and keeps Restore.
 */
export function usePaywall(configured: boolean): PaywallController {
  const [offerings, setOfferings] = useState<OfferingsState>(configured ? LOADING : ERROR);
  const [selected, setSelected] = useState<Plan>('annual');
  const [busy, setBusy] = useState<PaywallBusy>('idle');
  const [notice, setNotice] = useState<PaywallNotice | null>(null);
  const mounted = useRef(true);
  // The ref, not the state, guards against a second tap in the same tick.
  const inFlight = useRef(false);
  // Only the newest offerings read may set state; a retry or a config change outdates earlier ones.
  const generation = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(() => {
    const mine = ++generation.current;
    const current = () => mounted.current && generation.current === mine;
    if (!configured) {
      setOfferings(ERROR);
      return;
    }
    setOfferings(LOADING);
    Purchases.getOfferings()
      .then(async (result) => {
        const packages = pickPackages(result);
        if (!packages) return ERROR;
        // Eligibility that cannot be read counts as no trial: never promise a week we cannot give.
        const eligibility = await Purchases.checkTrialOrIntroductoryPriceEligibility([packages.annual.product.identifier]).catch(() => ({}));
        return { status: 'ready', packages, trial: trialApplies(packages.annual, eligibility) } as const;
      })
      .then(
        (next) => {
          if (current()) setOfferings(next);
        },
        () => {
          if (current()) setOfferings(ERROR);
        },
      );
  }, [configured]);

  useEffect(() => {
    load();
  }, [load]);

  const retry = load;
  const select = useCallback((plan: Plan) => setSelected(plan), []);

  const run = useCallback(async (kind: Exclude<PaywallBusy, 'idle'>, task: () => Promise<PaywallNotice | null>, onThrow: PaywallNotice) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(kind);
    setNotice(null);
    let result: PaywallNotice | null;
    try {
      result = await task();
    } catch {
      // `task` maps its own rejection; this is an SDK call that threw instead of rejecting.
      result = onThrow;
    }
    inFlight.current = false;
    if (!mounted.current) return;
    setBusy('idle');
    setNotice(result);
  }, []);

  const purchase = useCallback(() => {
    if (offerings.status !== 'ready') return;
    const pkg = offerings.packages[selected];
    void run(
      'purchasing',
      () =>
        Purchases.purchasePackage(pkg).then(
          () => null,
          (error: unknown) => (isCancelled(error) ? null : isPending(error) ? 'purchasePending' : 'purchaseFailed'),
        ),
      'purchaseFailed',
    );
  }, [offerings, selected, run]);

  const restore = useCallback(() => {
    // With no SDK key there is nothing to ask; say the store could not be reached rather than
    // hand an unconfigured SDK a call it rejects.
    void run('restoring', () => (configured ? Purchases.restorePurchases().then(restoreOutcome, () => 'restoreFailed') : Promise.resolve('restoreFailed')), 'restoreFailed');
  }, [configured, run]);

  return { offerings, selected, busy, notice, select, purchase, restore, retry };
}
