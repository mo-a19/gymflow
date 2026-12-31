import { createContext, useContext } from 'react';
import { supabase } from './datasource';
import { dbCall } from './store';

export { SITE_PLANS, sitePlan, type SitePlan } from '../../supabase/functions/_shared/site-plans';

/** The GymFlow plan of the gym that is logged in. Everything after has_classes is only there for the owner. */
export interface MyPlan {
  /** The website owner's own gym: nothing to pay. */
  free: boolean;
  active: boolean;
  has_classes: boolean;
  plan?: string;
  plan_name?: string;
  price?: number;
  member_limit?: number | null;
  members?: number;
  status?: string;
  current_period_end?: string | null;
  cancel_at_period_end?: boolean;
  gym_name?: string;
  owner_name?: string;
}
export const loadMyPlan = () => dbCall<MyPlan>('my_gymflow_plan');

interface PlanState {
  plan: MyPlan;
  reload: () => Promise<MyPlan>;
}
export const PlanCtx = createContext<PlanState | null>(null);
export function useMyPlan() {
  const c = useContext(PlanCtx);
  if (!c) throw new Error('useMyPlan outside PlanCtx');
  return c;
}

type Action = 'plan_status' | 'plan_checkout' | 'plan_change' | 'plan_portal';
/** Asks our server, which talks to Stripe. */
export async function planBilling(action: Action, more: Record<string, string> = {}): Promise<{ enabled?: boolean; test?: boolean; url?: string }> {
  if (!supabase) throw new Error('This copy of GymFlow is not connected yet.');
  const { data, error } = await supabase.functions.invoke('stripe-billing', { body: { action, ...more } });
  if (error) {
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(body?.error ?? 'The payment service did not answer. Please try again.');
  }
  return data;
}
