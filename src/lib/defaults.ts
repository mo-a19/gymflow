import type { GymSettings } from './types';

export const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });

export const browserTimezone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

/** What a gym starts with until the owner fills in Settings. */
export const emptySettings = (): GymSettings => ({
  gym_name: 'My Gym',
  logo_url: null,
  business_email: '',
  phone: '',
  address: '',
  currency: 'USD',
  admin_name: '',
  timezone: browserTimezone(),
  hours: {
    mon: { open: '06:00', close: '22:00', closed: false },
    tue: { open: '06:00', close: '22:00', closed: false },
    wed: { open: '06:00', close: '22:00', closed: false },
    thu: { open: '06:00', close: '22:00', closed: false },
    fri: { open: '06:00', close: '21:00', closed: false },
    sat: { open: '08:00', close: '18:00', closed: false },
    sun: { open: '09:00', close: '14:00', closed: false },
  },
});
