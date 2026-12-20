import { describe, expect, it } from 'vitest';

import { commissionLedger, roleRate } from '../src/core/commission';
import { emptyData, type Booking, type Data } from '../src/core/types';

const P = 'p1', ME = 'me', OW = 'ow';
function data(): Data {
  const d: Data = { ...emptyData() };
  d.properties = [{ id: P, name: 'Appart', location: '', kind: 'commission', color: 'x', revenue_basis: 'checkin', payout_party_id: OW, deposit: 0, notes: '', rate_brought: 0.1, rate_managed: 0.05, archived: false, created_at: '' }];
  d.parties = [{ id: ME, property_id: P, name: 'Moi', is_me: true }, { id: OW, property_id: P, name: 'Ousmane', is_me: false }];
  d.rules = [{ id: 'r', property_id: P, effective_from: '2026-01', commission_rate: 0.13, shares: [{ party_id: ME, revenue: 0, expense: 0 }, { party_id: OW, revenue: 1, expense: 1 }] }];
  return d;
}
const booking = (id: string, amount: number, extra: Partial<Booking> = {}): Booking => ({
  id, property_id: P, platform: 'Airbnb', guest: '', check_in: '2026-12-05', check_out: '2026-12-08', received_on: null,
  currency: 'XOF', amount, fx_rate: 1, commission_rate: null, received_by: null, role: null, notes: '', created_at: '', ...extra,
});

describe('commission ledger', () => {
  it('rates add up for a guest brought and managed', () => {
    expect(roleRate({ rate_brought: 0.1, rate_managed: 0.05 }, 'both')).toBeCloseTo(0.15);
  });

  it('an old booking keeps the 13 % rule and is owed by the owner', () => {
    const d = data();
    d.bookings = [booking('b1', 100000, { check_in: '2026-10-02' })];
    const l = commissionLedger(d, P);
    expect(l.owed).toBeCloseTo(13000);
    expect(l.earned).toBeCloseTo(13000);
  });

  it('adds advances, takes off payments, and counts money I received', () => {
    const d = data();
    d.bookings = [
      booking('b1', 200000, { role: 'both', commission_rate: 0.15 }), // he holds it: +30 000
      booking('b2', 100000, { role: 'managed', commission_rate: 0.05, received_by: ME }), // I hold it: −95 000
    ];
    d.expenses = [{ id: 'x', property_id: P, date: '2026-12-06', month: '2026-12', category: 'cleaning', vendor: '', description: 'Ménage', currency: 'XOF', amount: 15000, fx_rate: 1, scope: 'property', charged_to: null, paid_by: null, recurring_id: null, excluded: false, created_at: '' }];
    d.transfers = [{ id: 't', property_id: P, date: '2026-12-10', from_party: OW, to_party: ME, amount: 10000, note: '', created_at: '' }];
    const l = commissionLedger(d, P, (m) => m === '2026-12');
    expect(l.owed).toBeCloseTo(30000 - 95000 + 15000 - 10000);
    expect(l.earned).toBeCloseTo(35000);
    expect(l.advanced).toBe(15000);
    expect(l.stays).toBe(2);
  });
});
