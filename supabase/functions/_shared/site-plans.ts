// The GymFlow plans a gym can buy. The website shows this list and the payment uses the same one,
// so the price on the page is always the price that is charged.
export interface SitePlan {
  id: 'starter' | 'studio' | 'club';
  name: string;
  /** US dollars a month */
  price: number;
  /** null = no limit */
  memberLimit: number | null;
  classes: boolean;
  blurb: string;
  features: string[];
  featured?: boolean;
}
export const SITE_PLANS: SitePlan[] = [
  { id: 'starter', name: 'Starter', price: 19, memberLimit: 75, classes: false, blurb: 'For personal trainers and small studios.', features: ['Up to 75 members', 'QR check-ins and attendance', 'Payments and membership plans', 'Logins for members and front desk'] },
  { id: 'studio', name: 'Studio', price: 49, memberLimit: 500, classes: true, blurb: 'For growing gyms with group classes.', features: ['Up to 500 members', 'Everything in Starter', 'Classes and bookings', 'Trainers with their own login'], featured: true },
  { id: 'club', name: 'Club', price: 99, memberLimit: null, classes: true, blurb: 'For busy multi-room facilities.', features: ['Unlimited members', 'Everything in Studio'] },
];
export const sitePlan = (id: unknown) => SITE_PLANS.find((p) => p.id === id);
