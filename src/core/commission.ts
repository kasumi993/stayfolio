/**
 * A property "à la commission": the owner runs the place and keeps the
 * accounts; I take a percentage on the bookings I take part in.
 *
 * What I earn: my commission on each of those bookings. Before this way of
 * working, the property may have been managed in full with a single rate:
 * those bookings keep that rate (from the rules), and still count.
 *
 * What the owner owes me, at any time:
 *   + my commission on the bookings whose money he received
 *   + the costs I advanced for the property (paid by me)
 *   − what is left to him on the bookings whose money I received
 *   − what he paid me, + what I paid him (transfers between us).
 * A negative balance means I owe him.
 */
import { base, bookingMonth, commissionOf, ruleFor } from './calc';
import type { Booking, BookingRole, Data, Expense, ID, Month, Property, Transfer } from './types';

/** My rate for a role on this property. */
export const roleRate = (p: Pick<Property, 'rate_brought' | 'rate_managed'>, role: BookingRole): number =>
  role === 'brought' ? p.rate_brought : role === 'managed' ? p.rate_managed : p.rate_brought + p.rate_managed;

export type LedgerLine =
  | { kind: 'booking'; date: string; month: Month; row: Booking; commission: number; mineHeld: boolean; effect: number }
  | { kind: 'advance'; date: string; month: Month; row: Expense; effect: number }
  | { kind: 'payment'; date: string; month: Month; row: Transfer; effect: number };

export interface CommissionLedger {
  /** Positive: the owner owes me. Negative: I owe the owner. */
  owed: number;
  /** My commissions over the period asked. */
  earned: number;
  /** Costs I advanced over the period asked. */
  advanced: number;
  /** Bookings I took part in over the period asked. */
  stays: number;
  /** Every line, newest first, with its effect on what the owner owes me. */
  lines: LedgerLine[];
}

export function commissionLedger(data: Data, propertyId: ID, inPeriod: (m: Month) => boolean = () => true): CommissionLedger {
  const property = data.properties.find((p) => p.id === propertyId);
  const me = data.parties.find((p) => p.property_id === propertyId && p.is_me)?.id ?? null;
  const isMe = (id: ID | null) => id === null || id === me;
  const out: CommissionLedger = { owed: 0, earned: 0, advanced: 0, stays: 0, lines: [] };
  if (!property) return out;

  for (const b of data.bookings) {
    if (b.property_id !== propertyId) continue;
    const month = bookingMonth(b, property);
    const commission = commissionOf(b, ruleFor(data.rules, propertyId, month));
    const mineHeld = isMe(b.received_by ?? property.payout_party_id);
    // He holds the money: he owes me my part. I hold it: I owe him the rest.
    const effect = mineHeld ? -(base(b) - commission) : commission;
    out.owed += effect;
    out.lines.push({ kind: 'booking', date: b.check_in, month, row: b, commission, mineHeld, effect });
    if (inPeriod(month)) {
      out.earned += commission;
      out.stays += 1;
    }
  }

  for (const x of data.expenses) {
    if (x.property_id !== propertyId || x.excluded || x.scope === 'private' || !isMe(x.paid_by)) continue;
    const amount = base(x);
    out.owed += amount;
    out.lines.push({ kind: 'advance', date: x.date, month: x.month, row: x, effect: amount });
    if (inPeriod(x.month)) out.advanced += amount;
  }

  for (const t of data.transfers) {
    if (t.property_id !== propertyId) continue;
    // He pays me: he owes less. I pay him: he owes more.
    const effect = isMe(t.to_party) && !isMe(t.from_party) ? -t.amount : isMe(t.from_party) && !isMe(t.to_party) ? t.amount : 0;
    if (!effect) continue;
    out.owed += effect;
    out.lines.push({ kind: 'payment', date: t.date, month: t.date.slice(0, 7), row: t, effect });
  }

  out.lines.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return out;
}
