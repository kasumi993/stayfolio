/**
 * Create a property, or edit its basic settings with ?id=…
 * The arrangement picked here only pre-fills the rules; they stay editable.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { currentMonth } from '@/core/dates';
import { newId, now } from '@/core/id';
import { evalAmount } from '@/core/money';
import type { Party, Property, PropertyKind, Rule } from '@/core/types';
import { useData, useStore } from '@/data/store';
import { usePartiesOf } from '@/features/hooks';
import { kindLabel, useLocale, useT } from '@/i18n';
import { Button, Choice, ConfirmButton } from '@/ui/controls';
import { AmountField, Field, Label } from '@/ui/fields';
import { Icon } from '@/ui/Icon';
import { FormScreen } from '@/ui/layout';
import { T } from '@/ui/Text';
import { color, pigmentDot, pigmentKeys, space } from '@/ui/theme';

const KINDS: PropertyKind[] = ['owned', 'partnership', 'managed', 'commission'];

export default function PropertyForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const t = useT();
  const locale = useLocale();
  const data = useData();
  const { save, remove, setProperty } = useStore.getState();
  const existing = data.properties.find((p) => p.id === id);
  const parties = usePartiesOf(existing?.id);

  const [name, setName] = useState(existing?.name ?? '');
  const [location, setLocation] = useState(existing?.location ?? '');
  const [tint, setTint] = useState(existing?.color ?? pigmentKeys[data.properties.length % pigmentKeys.length]);
  const [kind, setKind] = useState<PropertyKind>(existing?.kind ?? 'owned');
  const [basis, setBasis] = useState(existing?.revenue_basis ?? 'checkin');
  const [payout, setPayout] = useState(existing?.payout_party_id ?? null);
  const [deposit, setDeposit] = useState(existing?.deposit ? String(existing.deposit) : '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [other, setOther] = useState('');
  const [mine, setMine] = useState('60');
  const [commission, setCommission] = useState('13');
  const [brought, setBrought] = useState(String(Math.round((existing?.rate_brought ?? 0.1) * 1000) / 10));
  const [managedRate, setManagedRate] = useState(String(Math.round((existing?.rate_managed ?? 0.05) * 1000) / 10));
  const pct = (v: string, d: number) => Math.min(Math.max((evalAmount(v) ?? d * 100) / 100, 0), 1);
  // A property run for an owner can switch between full management and commission.
  const switchable = existing && (existing.kind === 'managed' || existing.kind === 'commission');
  const [busy, setBusy] = useState(false);

  const needsOther = !existing && kind !== 'owned';
  const valid = name.trim() && (!needsOther || other.trim());

  async function submit() {
    setBusy(true);
    const property: Property = {
      id: existing?.id ?? newId(),
      name: name.trim(),
      location: location.trim(),
      kind,
      color: tint,
      revenue_basis: basis,
      // On commission, the owner collects the payouts unless told otherwise.
      payout_party_id: kind === 'commission' && payout === null && existing?.kind !== 'commission' ? (parties.find((p) => !p.is_me)?.id ?? null) : payout,
      rate_brought: pct(brought, 0.1),
      rate_managed: pct(managedRate, 0.05),
      deposit: Math.max(0, evalAmount(deposit) ?? 0),
      notes: notes.trim(),
      archived: existing?.archived ?? false,
      created_at: existing?.created_at ?? now(),
    };
    try {
      // Changing who collects by default must not change who collected before:
      // past bookings that followed the old default keep their holder.
      if (existing && existing.payout_party_id !== property.payout_party_id) {
        const holder = existing.payout_party_id ?? parties.find((p) => p.is_me)?.id ?? null;
        for (const b of data.bookings.filter((x) => x.property_id === existing.id && x.received_by === null)) {
          await save('bookings', { ...b, received_by: holder });
        }
      }
      await save('properties', property);
      if (!existing) {
        const me: Party = { id: newId(), property_id: property.id, name: data.profile.name || t('Moi', 'Me'), is_me: true };
        const partner: Party | null = kind === 'owned' ? null : { id: newId(), property_id: property.id, name: other.trim(), is_me: false };
        if (kind === 'commission' && partner) await save('properties', { ...property, payout_party_id: partner.id });
        const share = Math.min(Math.max((evalAmount(mine) ?? 50) / 100, 0), 1);
        const rule: Rule = {
          id: newId(),
          property_id: property.id,
          effective_from: currentMonth(),
          commission_rate: kind === 'managed' ? Math.min(Math.max((evalAmount(commission) ?? 0) / 100, 0), 1) : 0,
          shares:
            kind === 'owned' || !partner
              ? [{ party_id: me.id, revenue: 1, expense: 1 }]
              : kind === 'partnership'
                ? [
                    { party_id: me.id, revenue: share, expense: share },
                    { party_id: partner.id, revenue: 1 - share, expense: 1 - share },
                  ]
                : [
                    { party_id: me.id, revenue: 0, expense: 0 },
                    { party_id: partner.id, revenue: 1, expense: 1 },
                  ],
        };
        await save('parties', partner ? [me, partner] : [me]);
        await save('rules', rule);
        setProperty(property.id);
        router.replace({ pathname: '/property', params: { id: property.id } });
      } else router.back();
    } catch {
      setBusy(false);
    }
  }

  return (
    <FormScreen title={existing ? t('Réglages du bien', 'Property settings') : t('Nouveau bien', 'New property')} footer={<Button label={t('Enregistrer', 'Save')} onPress={submit} busy={busy} disabled={!valid} />}>
      <Field label={t('Nom', 'Name')} value={name} onChangeText={setName} placeholder="Studio Mermoz" autoFocus={!existing} />
      <Field label={t('Ville ou quartier', 'City or area')} value={location} onChangeText={setLocation} placeholder="Dakar" />
      <View style={{ gap: space.xs }}>
        <AmountField label={t('Caution versée au propriétaire', 'Deposit paid to the landlord')} value={deposit} onChangeText={setDeposit} currency={data.profile.currency} />
        <T variant="small" color={color.inkSoft}>
          {t('Le total, tous associés confondus. Remboursable, elle n’entre dans aucun calcul : c’est un aide-mémoire.', 'The total, all partners together. Refundable, it is not part of any calculation: it is a reminder.')}
        </T>
      </View>
      <Field label={t('Notes', 'Notes')} value={notes} onChangeText={setNotes} multiline placeholder={t('Ce qui a été convenu, durée du bail, contacts…', 'What was agreed, lease length, contacts…')} style={{ minHeight: 88, textAlignVertical: 'top', paddingTop: 12 }} />

      <View>
        <Label>{t('Couleur', 'Colour')}</Label>
        <View style={{ flexDirection: 'row', gap: space.md }}>
          {pigmentKeys.map((key) => (
            <Pressable key={key} accessibilityLabel={key} onPress={() => setTint(key)} style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: pigmentDot(key), alignItems: 'center', justifyContent: 'center' }}>
              {tint === key ? <Icon name="check" color={color.white} weight={3} /> : null}
            </Pressable>
          ))}
        </View>
      </View>

      {!existing ? (
        <>
          <View>
            <Label>{t('Ce bien est…', 'This place is…')}</Label>
            <Choice value={kind} onChange={setKind} options={KINDS.map((k) => ({ value: k, label: kindLabel(k, locale) }))} />
          </View>
          {kind === 'partnership' ? (
            <>
              <Field label={t('Nom de mon associé·e', 'My partner’s name')} value={other} onChangeText={setOther} />
              <Field label={t('Ma part du résultat (%)', 'My share of the result (%)')} value={mine} onChangeText={setMine} keyboardType="numbers-and-punctuation" />
            </>
          ) : null}
          {kind === 'commission' ? (
            <>
              <Field label={t('Nom du propriétaire', 'Owner’s name')} value={other} onChangeText={setOther} />
              <Field label={t('Client que j’apporte (%)', 'Guest I bring (%)')} value={brought} onChangeText={setBrought} keyboardType="numbers-and-punctuation" />
              <Field label={t('Séjour que je gère (%)', 'Stay I manage (%)')} value={managedRate} onChangeText={setManagedRate} keyboardType="numbers-and-punctuation" />
            </>
          ) : null}
          {kind === 'managed' ? (
            <>
              <Field label={t('Nom du propriétaire', 'Owner’s name')} value={other} onChangeText={setOther} />
              <Field label={t('Ma commission sur chaque réservation (%)', 'My commission on each booking (%)')} value={commission} onChangeText={setCommission} keyboardType="numbers-and-punctuation" />
            </>
          ) : null}
          <T variant="small" color={color.inkSoft}>{kindHint(kind, t)}</T>
          {kind === 'partnership' || kind === 'managed' ? (
            <T variant="small" color={color.inkSoft}>
              {t('Ce sont des valeurs de départ. Les parts de revenus et de dépenses se règlent ensuite séparément, et peuvent changer d’un mois à l’autre.', 'These are starting values. Income and expense shares can then be set separately, and can change from one month to the next.')}
            </T>
          ) : null}
        </>
      ) : (
        <>
          {switchable ? (
            <View style={{ gap: space.xs }}>
              <Label>{t('Fonctionnement', 'Arrangement')}</Label>
              <Choice value={kind} onChange={setKind} options={(['managed', 'commission'] as PropertyKind[]).map((k) => ({ value: k, label: kindLabel(k, locale) }))} />
              <T variant="small" color={color.inkSoft}>{kindHint(kind, t)}</T>
            </View>
          ) : null}
          {kind === 'commission' ? (
            <>
              <Field label={t('Client que j’apporte (%)', 'Guest I bring (%)')} value={brought} onChangeText={setBrought} keyboardType="numbers-and-punctuation" />
              <Field label={t('Séjour que je gère (%)', 'Stay I manage (%)')} value={managedRate} onChangeText={setManagedRate} keyboardType="numbers-and-punctuation" />
            </>
          ) : null}
          <View>
            <Label>{t('Un revenu compte dans le mois…', 'Income counts in the month…')}</Label>
            <Choice
              value={basis}
              onChange={setBasis}
              options={[
                { value: 'checkin', label: t('de l’arrivée du voyageur', 'the guest arrives') },
                { value: 'received', label: t('où le versement arrive', 'the payout arrives') },
              ]}
            />
          </View>
          {parties.length > 1 ? (
            <View>
              <Label>{t('Les versements des plateformes arrivent chez', 'Platform payouts go to')}</Label>
              <Choice value={payout} onChange={setPayout} options={parties.map((p) => ({ value: p.is_me ? null : p.id, label: p.is_me ? t('Moi', 'Me') : p.name }))} />
            </View>
          ) : null}
          <Button
            tone="quiet"
            label={existing.archived ? t('Sortir des archives', 'Unarchive') : t('Archiver ce bien', 'Archive this property')}
            onPress={() => void save('properties', { ...existing, archived: !existing.archived }).then(() => router.back())}
          />
          <ConfirmButton
            label={t('Supprimer ce bien et toutes ses écritures', 'Delete this property and all its entries')}
            confirmLabel={t('Tout supprimer définitivement', 'Delete everything for good')}
            onConfirm={() => {
              setBusy(true);
              setProperty(null);
              void remove('properties', existing.id).then(() => router.replace('/properties'));
            }}
          />
        </>
      )}
    </FormScreen>
  );
}

/** One line under the arrangement, saying what it means in practice. */
function kindHint(kind: PropertyKind, t: (fr: string, en: string) => string): string {
  return {
    owned: t('Il est à moi : je tiens tous ses comptes.', 'It is mine: I keep all its accounts.'),
    partnership: t('Je l’exploite avec un·e associé·e : apports, résultat et bénéfice à partager.', 'I run it with a partner: contributions, result and profit to share.'),
    managed: t('Je tiens toute la comptabilité du propriétaire, et il peut la consulter.', 'I keep all the owner’s accounts, and they can see them.'),
    commission: t('Le propriétaire gère son bien. Je note seulement les séjours où j’interviens, mes avances et ses paiements : je vois ce que je gagne et ce qu’il me doit. Il ne voit rien.', 'The owner runs the place. I record only the stays I take part in, my advances and their payments: I see what I earn and what they owe me. They see nothing.'),
  }[kind];
}
