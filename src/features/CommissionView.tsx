/**
 * A property "à la commission": what the owner owes me, what I earned, and
 * every line behind it. Shown on the home page and on the property page.
 */
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, View } from 'react-native';

import { commissionLedger, type LedgerLine } from '@/core/commission';
import type { Property } from '@/core/types';
import { useData } from '@/data/store';
import { useMoney } from '@/features/hooks';
import { dayLabel, useLocale, useT } from '@/i18n';
import { Button, Row, SectionTitle } from '@/ui/controls';
import { Block } from '@/ui/layout';
import { T } from '@/ui/Text';
import { color, radius, space } from '@/ui/theme';

/** The big number: who owes whom, and what I earned this month and overall. */
export function CommissionSummary({ property, month }: { property: Property; month: string }) {
  const t = useT();
  const money = useMoney();
  const data = useData();
  const ownerName = data.parties.find((p) => p.property_id === property.id && !p.is_me)?.name || t('Le propriétaire', 'The owner');
  const all = useMemo(() => commissionLedger(data, property.id), [data, property.id]);
  const now = useMemo(() => commissionLedger(data, property.id, (m) => m === month), [data, property.id, month]);
  const owed = Math.round(all.owed);

  return (
    <View style={{ gap: space.lg }}>
      <View>
        <T variant="label" color={color.inkSoft}>{t('Gagné ce mois-ci', 'Earned this month')}</T>
        <T variant="hero" tabular color={now.earned ? color.positive : color.inkFaint} numberOfLines={1} adjustsFontSizeToFit>
          {money(now.earned)}
        </T>
        <T variant="small" color={color.inkSoft}>{t(`Depuis le début : ${money(all.earned)}`, `Since the start: ${money(all.earned)}`)}</T>
      </View>
      {owed === 0 ? (
        <T color={color.inkSoft}>{t(`${ownerName} et toi êtes quittes.`, `${ownerName} and you are square.`)}</T>
      ) : (
        <View style={{ backgroundColor: owed > 0 ? color.noticeSoft : color.negativeSoft, borderRadius: radius.lg, padding: space.md }}>
          <T variant="label" color={owed > 0 ? color.notice : color.negative}>
            {owed > 0 ? t(`${ownerName} te doit`, `${ownerName} owes you`) : t(`Tu dois à ${ownerName}`, `You owe ${ownerName}`)}
          </T>
          <T variant="title" tabular color={owed > 0 ? color.notice : color.negative}>{money(Math.abs(owed))}</T>
        </View>
      )}
    </View>
  );
}

/** The three things to record on such a property. */
export function CommissionActions({ property }: { property: Property }) {
  const t = useT();
  return (
    <View style={{ gap: space.sm }}>
      <Button icon="plus" label={t('Un séjour où j’interviens', 'A stay I take part in')} onPress={() => router.push({ pathname: '/entry', params: { type: 'booking' } })} />
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <Button tone="quiet" icon="minus" label={t('Une avance', 'An advance')} onPress={() => router.push({ pathname: '/entry', params: { type: 'expense' } })} />
        </View>
        <View style={{ flex: 1 }}>
          <Button tone="quiet" icon="check" label={t('Un paiement', 'A payment')} onPress={() => router.push({ pathname: '/transfer', params: { property: property.id } })} />
        </View>
      </View>
    </View>
  );
}

/** Every line, newest first, with its effect on what the owner owes me. */
export function CommissionLines({ property, limit }: { property: Property; limit?: number }) {
  const t = useT();
  const locale = useLocale();
  const money = useMoney();
  const data = useData();
  const ledger = useMemo(() => commissionLedger(data, property.id), [data, property.id]);
  const ownerName = data.parties.find((p) => p.property_id === property.id && !p.is_me)?.name || t('le propriétaire', 'the owner');
  const lines = limit ? ledger.lines.slice(0, limit) : ledger.lines;

  const roleText = (l: Extract<LedgerLine, { kind: 'booking' }>) =>
    l.row.role === 'brought' ? t('apporté', 'brought') : l.row.role === 'managed' ? t('géré', 'managed') : l.row.role === 'both' ? t('apporté et géré', 'brought and managed') : t('ancien fonctionnement', 'former arrangement');

  const describe = (l: LedgerLine): { title: string; subtitle: string; open: () => void } => {
    if (l.kind === 'booking') {
      const who = [l.row.platform, l.row.guest].filter(Boolean).join(', ');
      return {
        title: t(`Commission ${money(l.commission)}`, `Commission ${money(l.commission)}`),
        subtitle: [who, roleText(l), dayLabel(l.date, locale), l.mineHeld ? t('argent reçu par moi', 'money received by me') : t(`argent reçu par ${ownerName}`, `money received by ${ownerName}`)].join(', '),
        open: () => router.push({ pathname: '/entry', params: { type: 'booking', id: l.row.id } }),
      };
    }
    if (l.kind === 'advance') {
      return {
        title: l.row.description || l.row.vendor || t('Avance', 'Advance'),
        subtitle: [t('avancé par moi', 'advanced by me'), dayLabel(l.date, locale)].join(', '),
        open: () => router.push({ pathname: '/entry', params: { type: 'expense', id: l.row.id } }),
      };
    }
    return {
      title: l.effect < 0 ? t(`Payé par ${ownerName}`, `Paid by ${ownerName}`) : t(`Payé à ${ownerName}`, `Paid to ${ownerName}`),
      subtitle: [l.row.note, dayLabel(l.date, locale)].filter(Boolean).join(', '),
      open: () => router.push({ pathname: '/transfer', params: { property: property.id, id: l.row.id } }),
    };
  };

  if (!ledger.lines.length) {
    return <T color={color.inkSoft}>{t('Rien de noté pour l’instant.', 'Nothing recorded yet.')}</T>;
  }
  return (
    <View>
      <SectionTitle>{t('Ce qui fait le solde', 'What makes the balance')}</SectionTitle>
      <T variant="small" color={color.inkSoft} style={{ marginBottom: space.sm }}>
        {t(`En orange, ce que ${ownerName} te doit en plus ; en rouge, ce qui le réduit.`, `In orange, what ${ownerName} owes you on top; in red, what reduces it.`)}
      </T>
      <Block>
        {lines.map((l, i) => {
          const d = describe(l);
          return (
            <Row
              key={l.kind + l.row.id}
              title={d.title}
              subtitle={d.subtitle}
              value={money(l.effect, { sign: true })}
              valueColor={l.effect >= 0 ? color.notice : color.negative}
              onPress={d.open}
              last={i === lines.length - 1}
            />
          );
        })}
      </Block>
      {limit && ledger.lines.length > limit ? (
        <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/property', params: { id: property.id } })} style={{ paddingVertical: space.md }}>
          <T variant="bodyMedium" color={color.ink}>{t(`Tout voir (${ledger.lines.length})`, `See all (${ledger.lines.length})`)}</T>
        </Pressable>
      ) : null}
    </View>
  );
}
