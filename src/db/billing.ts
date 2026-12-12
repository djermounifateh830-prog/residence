import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  apartmentQuarterReadings,
  apartments,
  billingQuarters,
  sourceMeters,
  sourceReadings,
} from './schema.ts';
import type { DbUser } from '../middleware/auth.ts';
import {
  getEffectivePermissionsForUser,
  isValidDecimalInput,
  logAudit,
} from './apartments.ts';
import { getDelegateBlocForRole } from '../lib/permissions.ts';
import type {
  ApartmentQuarterReadingItem,
  BillingOverviewResponse,
  BillingQuarterSummary,
  BillingSourceMeterBreakdown,
} from '../types.ts';

function toMWh(raw: string | null | undefined): number {
  if (!raw) return 0;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.round(n * 1000) : 0;
}

function toCents(raw: string | null | undefined): number {
  if (!raw) return 0;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

function formatKwh(mWh: number): string {
  return (mWh / 1000).toFixed(3);
}

function formatDa(cents: number): string {
  return (cents / 100).toFixed(2);
}

interface ComputedQuarterData {
  summary: BillingQuarterSummary;
  items: Array<{
    readingId: number;
    quarterId: number;
    apartmentId: number;
    lotOrder: number;
    bloc: 'A' | 'B' | 'C';
    numero: string;
    occupantNom: string;
    coefficient: string;
    statutOccupation: 'occupe' | 'non_occupe';
    partageCommuns: boolean;
    partCommunsPoids: 0 | 25 | 50 | 75 | 100;
    ancienIndex: string;
    nouveauIndex: string | null;
    consoMWh: number;
    montantConsoCents: number;
    montantCommunsCents: number;
    montantTotalCents: number;
    factureGeneree: boolean;
    soldeElectricite: string | null;
    peutSaisirIndex: boolean;
  }>;
}

const VALID_NON_OCCUPE_TIERS = [0, 25, 50, 75, 100] as const;
type NonOccupeTier = (typeof VALID_NON_OCCUPE_TIERS)[number];

function normalizeLotWeight(rawTier: number | null | undefined): NonOccupeTier {
  if (
    typeof rawTier === 'number' &&
    (VALID_NON_OCCUPE_TIERS as readonly number[]).includes(rawTier)
  ) {
    return rawTier as NonOccupeTier;
  }
  return 0;
}

function normalizeNonOccupeTier(
  rawTier: number | null | undefined,
  repartitionCommuns?: string | null
): NonOccupeTier {
  if (
    typeof rawTier === 'number' &&
    (VALID_NON_OCCUPE_TIERS as readonly number[]).includes(rawTier)
  ) {
    if (rawTier === 0 && repartitionCommuns === 'tous') {
      return 100;
    }
    return rawTier as NonOccupeTier;
  }
  return repartitionCommuns === 'tous' ? 100 : 0;
}

async function computeQuarterLiveOrStored(
  quarterRow: typeof billingQuarters.$inferSelect,
  allApts: Array<typeof apartments.$inferSelect>,
  meters: Array<typeof sourceMeters.$inferSelect>,
  allSourceReadings: Array<typeof sourceReadings.$inferSelect>,
  quarterReadings: Array<typeof apartmentQuarterReadings.$inferSelect>
): Promise<ComputedQuarterData> {
  const readingByAptId = new Map(
    quarterReadings.map((r) => [r.apartmentId, r])
  );

  const periodSourceReadings = allSourceReadings.filter(
    (sr) =>
      sr.annee === quarterRow.annee && sr.trimestre === quarterRow.trimestre
  );
  const sourceByMeterId = new Map(
    periodSourceReadings.map((sr) => [sr.meterId, sr])
  );

  const sortedMeters = [...meters].sort((a, b) => a.slot - b.slot);
  let totalSourceConsoMWh = 0;
  let totalSourceFactureCents = 0;

  const sources: BillingSourceMeterBreakdown[] = sortedMeters.map((m) => {
    const sr = sourceByMeterId.get(m.id);
    if (!sr) {
      return {
        slot: m.slot === 2 ? 2 : 1,
        libelle: m.libelle || `Compteur Source ${m.slot}`,
        numeroCompteur: m.numeroCompteur,
        ancienIndex: m.indexDepart ?? '0',
        nouveauIndex: '0',
        consoKwh: '0.000',
        montantFacture: '0.00',
        hasReading: false,
      };
    }
    const consoMWh = Math.max(0, toMWh(sr.nouveauIndex) - toMWh(sr.ancienIndex));
    const factureCents = Math.max(0, toCents(sr.montantFacture));
    totalSourceConsoMWh += consoMWh;
    totalSourceFactureCents += factureCents;
    return {
      slot: m.slot === 2 ? 2 : 1,
      libelle: m.libelle || `Compteur Source ${m.slot}`,
      numeroCompteur: m.numeroCompteur,
      ancienIndex: sr.ancienIndex,
      nouveauIndex: sr.nouveauIndex,
      consoKwh: formatKwh(consoMWh),
      montantFacture: formatDa(factureCents),
      hasReading: true,
    };
  });

  const unitPrice =
    totalSourceConsoMWh > 0 && totalSourceFactureCents > 0
      ? (totalSourceFactureCents / 100) / (totalSourceConsoMWh / 1000)
      : 0;

  const totalLots = allApts.length;
  const occupiedLots = allApts.filter(
    (a) => a.statutOccupation === 'occupe'
  ).length;
  const vacantLots = totalLots - occupiedLots;
  const tauxCommunsNonOccupe = normalizeNonOccupeTier(
    quarterRow.tauxCommunsNonOccupe,
    quarterRow.repartitionCommuns
  );
  const repartition: 'occupes' | 'tous' =
    tauxCommunsNonOccupe === 100 ? 'tous' : 'occupes';

  const rawPartsHundredths = allApts.reduce((sum, a) => {
    const lotWeight =
      a.statutOccupation === 'occupe' ? 100 : normalizeLotWeight(a.poids);
    return sum + lotWeight;
  }, 0);
  const fallbackAllEqual = rawPartsHundredths === 0 && totalLots > 0;
  const totalPartsHundredths = fallbackAllEqual
    ? totalLots * 100
    : rawPartsHundredths;

  const nbLotsPartageCommuns = fallbackAllEqual
    ? totalLots
    : allApts.filter((a) => {
        const lotWeight =
          a.statutOccupation === 'occupe' ? 100 : normalizeLotWeight(a.poids);
        return lotWeight > 0;
      }).length;

  let totalSousCompteursMWh = 0;
  let readingsSaisisCount = 0;

  const tempItems = allApts.map((apt) => {
    const qr = readingByAptId.get(apt.id);
    const ancienStr = qr?.ancienIndex ?? apt.indexDepart ?? '0';
    const nouveauStr = qr?.nouveauIndex ?? null;
    if (nouveauStr !== null) {
      readingsSaisisCount += 1;
    }

    const rawDiffMWh =
      nouveauStr !== null
        ? Math.max(0, toMWh(nouveauStr) - toMWh(ancienStr))
        : 0;
    const coef10000 = Math.round(Number(apt.coefficient || '1') * 10000);
    const consoMWh =
      quarterRow.statut === 'cloture' && qr
        ? toMWh(qr.consoKwh)
        : Math.round((rawDiffMWh * (coef10000 > 0 ? coef10000 : 10000)) / 10000);

    totalSousCompteursMWh += consoMWh;

    const partCommunsPoids: NonOccupeTier = fallbackAllEqual
      ? 100
      : apt.statutOccupation === 'occupe'
        ? 100
        : normalizeLotWeight(apt.poids);
    const partageCommuns = partCommunsPoids > 0;

    return {
      readingId: qr?.id ?? 0,
      quarterId: quarterRow.id,
      apartmentId: apt.id,
      lotOrder: apt.lotOrder,
      bloc: (apt.bloc === 'B' || apt.bloc === 'C' ? apt.bloc : 'A') as
        | 'A'
        | 'B'
        | 'C',
      numero: apt.numero,
      occupantNom: apt.occupantNom,
      coefficient: apt.coefficient,
      statutOccupation: (apt.statutOccupation === 'non_occupe'
        ? 'non_occupe'
        : 'occupe') as 'occupe' | 'non_occupe',
      partageCommuns,
      partCommunsPoids,
      ancienIndex: ancienStr,
      nouveauIndex: nouveauStr,
      consoMWh,
      qr,
      soldeElectricite: apt.soldeElectricite ?? '0.00',
      peutSaisirIndex: apt.peutSaisirIndex,
    };
  });

  const consoLieuxCommunsMWh = Math.max(
    0,
    totalSourceConsoMWh - totalSousCompteursMWh
  );
  const montantLieuxCommunsCents = Math.round(
    (consoLieuxCommunsMWh / 1000) * unitPrice * 100
  );
  const partCommunsParLotCents =
    totalPartsHundredths > 0
      ? Math.round((montantLieuxCommunsCents * 100) / totalPartsHundredths)
      : 0;
  const partCommunsNonOccupeCents =
    totalPartsHundredths > 0 && tauxCommunsNonOccupe > 0
      ? Math.round(
          (montantLieuxCommunsCents * tauxCommunsNonOccupe) /
            totalPartsHundredths
        )
      : 0;

  let totalMontantFactureLotsCents = 0;

  const items = tempItems.map((it) => {
    const isClosedStored = quarterRow.statut === 'cloture' && it.qr;
    const montantConsoCents = isClosedStored
      ? toCents(it.qr!.montantConso)
      : Math.round((it.consoMWh / 1000) * unitPrice * 100);
    const montantCommunsCents = isClosedStored
      ? toCents(it.qr!.montantCommuns)
      : totalPartsHundredths > 0 && it.partCommunsPoids > 0
        ? Math.round(
            (montantLieuxCommunsCents * it.partCommunsPoids) /
              totalPartsHundredths
          )
        : 0;
    const montantTotalCents = isClosedStored
      ? toCents(it.qr!.montantTotal)
      : montantConsoCents + montantCommunsCents;

    totalMontantFactureLotsCents += montantTotalCents;

    return {
      readingId: it.readingId,
      quarterId: it.quarterId,
      apartmentId: it.apartmentId,
      lotOrder: it.lotOrder,
      bloc: it.bloc,
      numero: it.numero,
      occupantNom: it.occupantNom,
      coefficient: it.coefficient,
      statutOccupation: it.statutOccupation,
      partageCommuns: it.partageCommuns,
      partCommunsPoids: it.partCommunsPoids,
      ancienIndex: it.ancienIndex,
      nouveauIndex: it.nouveauIndex,
      consoMWh: it.consoMWh,
      montantConsoCents,
      montantCommunsCents,
      montantTotalCents,
      factureGeneree: Boolean(it.qr?.factureGeneree),
      soldeElectricite: it.soldeElectricite,
      peutSaisirIndex: it.peutSaisirIndex,
    };
  });

  const summary: BillingQuarterSummary = {
    id: quarterRow.id,
    annee: quarterRow.annee,
    trimestre: (quarterRow.trimestre >= 1 && quarterRow.trimestre <= 4
      ? quarterRow.trimestre
      : 1) as 1 | 2 | 3 | 4,
    statut: quarterRow.statut === 'cloture' ? 'cloture' : 'ouvert',
    repartitionCommuns: repartition,
    tauxCommunsNonOccupe,
    sources,
    totalSourceConsoKwh: formatKwh(totalSourceConsoMWh),
    totalSourceFactureDa: formatDa(totalSourceFactureCents),
    prixUnitaireDa: unitPrice.toFixed(4),
    totalSousCompteursKwh: formatKwh(totalSousCompteursMWh),
    consoLieuxCommunsKwh: formatKwh(consoLieuxCommunsMWh),
    montantLieuxCommunsDa: formatDa(montantLieuxCommunsCents),
    totalLots,
    occupiedLots,
    vacantLots,
    nbLotsPartageCommuns,
    totalPartsCommuns: (totalPartsHundredths / 100).toFixed(2).replace(/\.00$/, ''),
    partCommunsParLotDa: formatDa(partCommunsParLotCents),
    partCommunsNonOccupeDa: formatDa(partCommunsNonOccupeCents),
    readingsSaisisCount,
    totalMontantFactureLotsDa: formatDa(totalMontantFactureLotsCents),
    finalizedAt: quarterRow.finalizedAt
      ? quarterRow.finalizedAt.toISOString()
      : null,
  };

  return { summary, items };
}

async function syncQuarterReadingsInDb(quarterId: number) {
  const [quarterRow] = await db
    .select()
    .from(billingQuarters)
    .where(eq(billingQuarters.id, quarterId));
  if (!quarterRow || quarterRow.statut === 'cloture') return;

  const [allApts, meters, allSourceReads, quarterReads] = await Promise.all([
    db.select().from(apartments).orderBy(asc(apartments.lotOrder)),
    db.select().from(sourceMeters).orderBy(asc(sourceMeters.slot)),
    db.select().from(sourceReadings),
    db
      .select()
      .from(apartmentQuarterReadings)
      .where(eq(apartmentQuarterReadings.quarterId, quarterId)),
  ]);

  const computed = await computeQuarterLiveOrStored(
    quarterRow,
    allApts,
    meters,
    allSourceReads,
    quarterReads
  );

  for (const item of computed.items) {
    if (item.readingId > 0) {
      await db
        .update(apartmentQuarterReadings)
        .set({
          consoKwh: formatKwh(item.consoMWh),
          montantConso: formatDa(item.montantConsoCents),
          montantCommuns: formatDa(item.montantCommunsCents),
          montantTotal: formatDa(item.montantTotalCents),
          updatedAt: new Date(),
        })
        .where(eq(apartmentQuarterReadings.id, item.readingId));
    }
  }
}

async function findAutoAncienIndexesForPeriod(
  annee: number,
  trimestre: number,
  allApts: Array<typeof apartments.$inferSelect>
): Promise<Map<number, string>> {
  const targetKey = annee * 10 + trimestre;
  const allQuarters = await db
    .select()
    .from(billingQuarters)
    .orderBy(desc(billingQuarters.annee), desc(billingQuarters.trimestre));

  const priorQuarters = allQuarters.filter(
    (q) => q.annee * 10 + q.trimestre < targetKey
  );

  const priorReadingsByQuarter = new Map<
    number,
    Map<number, typeof apartmentQuarterReadings.$inferSelect>
  >();
  if (priorQuarters.length > 0) {
    const allReadings = await db.select().from(apartmentQuarterReadings);
    for (const r of allReadings) {
      let map = priorReadingsByQuarter.get(r.quarterId);
      if (!map) {
        map = new Map();
        priorReadingsByQuarter.set(r.quarterId, map);
      }
      map.set(r.apartmentId, r);
    }
  }

  const result = new Map<number, string>();
  for (const apt of allApts) {
    let foundPrior: string | null = null;
    for (const pq of priorQuarters) {
      const r = priorReadingsByQuarter.get(pq.id)?.get(apt.id);
      if (r && r.nouveauIndex !== null) {
        foundPrior = r.nouveauIndex;
        break;
      }
    }
    const autoVal = foundPrior ?? apt.indexCourant ?? apt.indexDepart ?? '0.000';
    result.set(apt.id, autoVal);
  }
  return result;
}

export async function getBillingOverview(
  actor: DbUser,
  requestedQuarterId?: number
): Promise<BillingOverviewResponse> {
  const perms = await getEffectivePermissionsForUser(actor);
  const canSeeAll =
    actor.role === 'super_admin' ||
    actor.canViewDetailedBalances ||
    perms.canViewDetailedBalances;

  const [quartersRows, allApts, meters, allSourceReads, allAptReadings] =
    await Promise.all([
      db
        .select()
        .from(billingQuarters)
        .orderBy(desc(billingQuarters.annee), desc(billingQuarters.trimestre)),
      db.select().from(apartments).orderBy(asc(apartments.lotOrder)),
      db.select().from(sourceMeters).orderBy(asc(sourceMeters.slot)),
      db.select().from(sourceReadings),
      db.select().from(apartmentQuarterReadings),
    ]);

  const readingsByQuarter = new Map<
    number,
    Array<typeof apartmentQuarterReadings.$inferSelect>
  >();
  for (const r of allAptReadings) {
    const arr = readingsByQuarter.get(r.quarterId) ?? [];
    arr.push(r);
    readingsByQuarter.set(r.quarterId, arr);
  }

  const computedList: ComputedQuarterData[] = [];
  for (const q of quartersRows) {
    const computed = await computeQuarterLiveOrStored(
      q,
      allApts,
      meters,
      allSourceReads,
      readingsByQuarter.get(q.id) ?? []
    );
    computedList.push(computed);
  }

  const activeComputed =
    (requestedQuarterId
      ? computedList.find((c) => c.summary.id === requestedQuarterId)
      : undefined) ??
    computedList.find((c) => c.summary.statut === 'ouvert') ??
    computedList[0] ??
    null;

  if (!activeComputed) {
    return {
      quarters: [],
      activeQuarter: null,
      readings: [],
      ownReading: null,
    };
  }

  const mappedReadings: ApartmentQuarterReadingItem[] = activeComputed.items.map(
    (it) => ({
      id: it.readingId,
      quarterId: it.quarterId,
      apartmentId: it.apartmentId,
      lotOrder: it.lotOrder,
      bloc: it.bloc,
      numero: it.numero,
      occupantNom: canSeeAll ? it.occupantNom : '',
      coefficient: it.coefficient,
      statutOccupation: it.statutOccupation,
      partageCommuns: it.partageCommuns,
      partCommunsPoids: it.partCommunsPoids,
      ancienIndex: it.ancienIndex,
      nouveauIndex: it.nouveauIndex,
      consoKwh: formatKwh(it.consoMWh),
      montantConso: formatDa(it.montantConsoCents),
      montantCommuns: formatDa(it.montantCommunsCents),
      montantTotal: formatDa(it.montantTotalCents),
      factureGeneree: it.factureGeneree,
      soldeActuelElectricite:
        canSeeAll || actor.apartmentId === it.apartmentId
          ? it.soldeElectricite
          : null,
      isOwnApartment: actor.apartmentId === it.apartmentId,
      peutSaisirIndex: it.peutSaisirIndex,
    })
  );

  const ownReading =
    mappedReadings.find((r) => r.apartmentId === actor.apartmentId) ?? null;

  const visibleReadings = canSeeAll
    ? mappedReadings
    : ownReading
      ? [ownReading]
      : [];

  return {
    quarters: computedList.map((c) => c.summary),
    activeQuarter: activeComputed.summary,
    readings: visibleReadings,
    ownReading,
  };
}

export async function openOrEnsureBillingQuarter(
  actor: DbUser,
  payload: {
    annee: number;
    trimestre: number;
    repartitionCommuns?: 'occupes' | 'tous';
    tauxCommunsNonOccupe?: number;
  }
): Promise<BillingOverviewResponse> {
  const perms = await getEffectivePermissionsForUser(actor);
  if (
    actor.role !== 'super_admin' &&
    !perms.canEditApartments &&
    !perms.canManageExpenses &&
    !perms.canCollectPayments
  ) {
    throw new Error(
      'Accès refusé : votre profil ne permet pas d’ouvrir un trimestre de relevés.'
    );
  }

  if (
    !Number.isInteger(payload.annee) ||
    payload.annee < 2020 ||
    payload.annee > 2100
  ) {
    throw new Error('Année invalide.');
  }
  if (
    !Number.isInteger(payload.trimestre) ||
    payload.trimestre < 1 ||
    payload.trimestre > 4
  ) {
    throw new Error('Trimestre invalide (T1 à T4).');
  }

  const tauxCommunsNonOccupe = normalizeNonOccupeTier(
    payload.tauxCommunsNonOccupe,
    payload.repartitionCommuns
  );
  const repartition: 'occupes' | 'tous' =
    tauxCommunsNonOccupe === 100 ? 'tous' : 'occupes';

  const [existing] = await db
    .select()
    .from(billingQuarters)
    .where(
      and(
        eq(billingQuarters.annee, payload.annee),
        eq(billingQuarters.trimestre, payload.trimestre)
      )
    );

  const allApts = await db
    .select()
    .from(apartments)
    .orderBy(asc(apartments.lotOrder));

  const autoAncienMap = await findAutoAncienIndexesForPeriod(
    payload.annee,
    payload.trimestre,
    allApts
  );

  let quarterId: number;
  if (existing) {
    quarterId = existing.id;
    const currentRows = await db
      .select()
      .from(apartmentQuarterReadings)
      .where(eq(apartmentQuarterReadings.quarterId, quarterId));
    const existingAptIds = new Set(currentRows.map((r) => r.apartmentId));

    const missingValues = allApts
      .filter((a) => !existingAptIds.has(a.id))
      .map((a) => ({
        quarterId,
        apartmentId: a.id,
        ancienIndex: autoAncienMap.get(a.id) ?? '0.000',
      }));

    if (missingValues.length > 0) {
      await db.insert(apartmentQuarterReadings).values(missingValues);
    }
  } else {
    const [created] = await db
      .insert(billingQuarters)
      .values({
        annee: payload.annee,
        trimestre: payload.trimestre,
        statut: 'ouvert',
        repartitionCommuns: repartition,
        tauxCommunsNonOccupe,
        createdByUid: actor.uid,
      })
      .returning();
    quarterId = created.id;

    if (allApts.length > 0) {
      await db.insert(apartmentQuarterReadings).values(
        allApts.map((a) => ({
          quarterId,
          apartmentId: a.id,
          ancienIndex: autoAncienMap.get(a.id) ?? '0.000',
        }))
      );
    }

    await logAudit(
      actor,
      'OPEN_BILLING_QUARTER',
      `Ouverture du trimestre T${payload.trimestre} ${payload.annee} (${allApts.length} lots pré-remplis automatiquement avec leur index précédent).`
    );
  }

  return getBillingOverview(actor, quarterId);
}

export async function updateBillingQuarterSettings(
  actor: DbUser,
  quarterId: number,
  options: {
    repartitionCommuns?: 'occupes' | 'tous';
    tauxCommunsNonOccupe?: number;
  }
): Promise<BillingOverviewResponse> {
  const perms = await getEffectivePermissionsForUser(actor);
  if (
    actor.role !== 'super_admin' &&
    !perms.canManageExpenses &&
    !perms.canEditApartments
  ) {
    throw new Error(
      'Accès refusé : votre profil ne permet pas de modifier la répartition des communs.'
    );
  }

  const [quarter] = await db
    .select()
    .from(billingQuarters)
    .where(eq(billingQuarters.id, quarterId));

  if (!quarter) {
    throw new Error('Trimestre introuvable.');
  }
  if (quarter.statut === 'cloture') {
    throw new Error('Ce trimestre est déjà clôturé et ne peut plus être modifié.');
  }

  const tauxCommunsNonOccupe = normalizeNonOccupeTier(
    options.tauxCommunsNonOccupe,
    options.repartitionCommuns
  );
  const repartitionCommuns: 'occupes' | 'tous' =
    tauxCommunsNonOccupe === 100 ? 'tous' : 'occupes';

  await db
    .update(billingQuarters)
    .set({
      repartitionCommuns,
      tauxCommunsNonOccupe,
      updatedAt: new Date(),
    })
    .where(eq(billingQuarters.id, quarterId));

  await db
    .update(apartments)
    .set({
      poids: tauxCommunsNonOccupe,
      updatedAt: new Date(),
    })
    .where(eq(apartments.statutOccupation, 'non_occupe'));

  await syncQuarterReadingsInDb(quarterId);
  return getBillingOverview(actor, quarterId);
}

export async function saveApartmentQuarterReadings(
  actor: DbUser,
  quarterId: number,
  entries: Array<{
    apartmentId: number;
    nouveauIndex: string;
    ancienIndex?: string;
  }>
): Promise<BillingOverviewResponse> {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new Error('Aucun relevé à enregistrer.');
  }

  const [quarter] = await db
    .select()
    .from(billingQuarters)
    .where(eq(billingQuarters.id, quarterId));

  if (!quarter) {
    throw new Error('Trimestre introuvable.');
  }
  if (quarter.statut === 'cloture') {
    throw new Error('Ce trimestre est clôturé : les relevés sont verrouillés.');
  }

  const perms = await getEffectivePermissionsForUser(actor);
  const delegateBloc = getDelegateBlocForRole(actor.role);
  const allQuarters = await db
    .select()
    .from(billingQuarters)
    .orderBy(desc(billingQuarters.annee), desc(billingQuarters.trimestre));
  const isLatestQuarter = allQuarters[0]?.id === quarterId;

  const allApts = await db.select().from(apartments);
  const aptMap = new Map(allApts.map((a) => [a.id, a]));
  const existingRows = await db
    .select()
    .from(apartmentQuarterReadings)
    .where(eq(apartmentQuarterReadings.quarterId, quarterId));
  const rowByApt = new Map(existingRows.map((r) => [r.apartmentId, r]));

  const autoAncienMap = await findAutoAncienIndexesForPeriod(
    quarter.annee,
    quarter.trimestre,
    allApts
  );

  let savedCount = 0;

  for (const entry of entries) {
    const apt = aptMap.get(Number(entry.apartmentId));
    if (!apt) {
      throw new Error('Appartement introuvable.');
    }

    const isOwnPermittedResident =
      actor.apartmentId === apt.id && apt.peutSaisirIndex;
    const isAuthorizedStaff =
      actor.role === 'super_admin' ||
      ((perms.canEditApartments || perms.canValidateIndex) &&
        (!delegateBloc || apt.bloc === delegateBloc));

    if (!isAuthorizedStaff && !isOwnPermittedResident) {
      throw new Error(
        `Accès refusé pour la saisie du relevé de l’appartement ${apt.numero}.`
      );
    }

    const rawNew = (entry.nouveauIndex ?? '').trim().replace(',', '.');
    if (!rawNew) continue;

    if (!isValidDecimalInput(rawNew, 3)) {
      throw new Error(
        `Format du nouvel index invalide pour l’appartement ${apt.numero}.`
      );
    }

    const existing = rowByApt.get(apt.id);
    let ancienStr = existing?.ancienIndex ?? autoAncienMap.get(apt.id) ?? '0.000';

    if (
      actor.role === 'super_admin' &&
      typeof entry.ancienIndex === 'string' &&
      entry.ancienIndex.trim() !== ''
    ) {
      const cleanOld = entry.ancienIndex.trim().replace(',', '.');
      if (!isValidDecimalInput(cleanOld, 3)) {
        throw new Error(
          `Format de l’ancien index invalide pour l’appartement ${apt.numero}.`
        );
      }
      ancienStr = cleanOld;
    }

    if (toMWh(rawNew) < toMWh(ancienStr)) {
      throw new Error(
        `Appt ${apt.numero} : le nouvel index (${rawNew}) doit être supérieur ou égal à l’index précédent (${ancienStr}).`
      );
    }

    if (existing) {
      await db
        .update(apartmentQuarterReadings)
        .set({
          ancienIndex: ancienStr,
          nouveauIndex: rawNew,
          saisiParUid: actor.uid,
          updatedAt: new Date(),
        })
        .where(eq(apartmentQuarterReadings.id, existing.id));
    } else {
      await db.insert(apartmentQuarterReadings).values({
        quarterId,
        apartmentId: apt.id,
        ancienIndex: ancienStr,
        nouveauIndex: rawNew,
        saisiParUid: actor.uid,
      });
    }

    if (isLatestQuarter) {
      await db
        .update(apartments)
        .set({
          indexCourant: rawNew,
          updatedAt: new Date(),
        })
        .where(eq(apartments.id, apt.id));
    }

    savedCount += 1;
  }

  if (savedCount === 0) {
    throw new Error('Veuillez saisir au moins un nouvel index.');
  }

  await syncQuarterReadingsInDb(quarterId);

  if (savedCount === 1) {
    const single = entries.find((e) => e.nouveauIndex.trim() !== '');
    const apt = single ? aptMap.get(Number(single.apartmentId)) : undefined;
    if (apt && single) {
      await logAudit(
        actor,
        'SAVE_QUARTER_READING',
        `Relevé T${quarter.trimestre} ${quarter.annee} · Appt ${apt.numero} : nouvel index ${single.nouveauIndex.trim()} kWh.`,
        apt.id
      );
    }
  } else {
    await logAudit(
      actor,
      'BATCH_SAVE_QUARTER_READINGS',
      `Saisie de ${savedCount} relevés d’appartements pour T${quarter.trimestre} ${quarter.annee}.`
    );
  }

  return getBillingOverview(actor, quarterId);
}

export async function finalizeBillingQuarter(
  actor: DbUser,
  quarterId: number
): Promise<BillingOverviewResponse> {
  const perms = await getEffectivePermissionsForUser(actor);
  if (
    actor.role !== 'super_admin' &&
    !perms.canManageExpenses &&
    !perms.canCollectPayments
  ) {
    throw new Error(
      'Accès refusé : seuls le Super Admin ou le Trésorier peuvent valider et facturer le trimestre.'
    );
  }

  const [quarterRow] = await db
    .select()
    .from(billingQuarters)
    .where(eq(billingQuarters.id, quarterId));

  if (!quarterRow) {
    throw new Error('Trimestre introuvable.');
  }
  if (quarterRow.statut === 'cloture') {
    throw new Error('Ce trimestre a déjà été clôturé et facturé.');
  }

  const [allApts, meters, allSourceReads, quarterReads] = await Promise.all([
    db.select().from(apartments).orderBy(asc(apartments.lotOrder)),
    db.select().from(sourceMeters).orderBy(asc(sourceMeters.slot)),
    db.select().from(sourceReadings),
    db
      .select()
      .from(apartmentQuarterReadings)
      .where(eq(apartmentQuarterReadings.quarterId, quarterId)),
  ]);

  const computed = await computeQuarterLiveOrStored(
    quarterRow,
    allApts,
    meters,
    allSourceReads,
    quarterReads
  );

  if (
    toMWh(computed.summary.totalSourceConsoKwh) <= 0 ||
    toCents(computed.summary.totalSourceFactureDa) <= 0
  ) {
    throw new Error(
      `Veuillez d’abord enregistrer les relevés et montants des compteurs sources pour T${quarterRow.trimestre} ${quarterRow.annee}.`
    );
  }

  const aptMap = new Map(allApts.map((a) => [a.id, a]));

  for (const item of computed.items) {
    const apt = aptMap.get(item.apartmentId);
    if (!apt) continue;

    if (item.readingId > 0) {
      await db
        .update(apartmentQuarterReadings)
        .set({
          consoKwh: formatKwh(item.consoMWh),
          montantConso: formatDa(item.montantConsoCents),
          montantCommuns: formatDa(item.montantCommunsCents),
          montantTotal: formatDa(item.montantTotalCents),
          factureGeneree: true,
          updatedAt: new Date(),
        })
        .where(eq(apartmentQuarterReadings.id, item.readingId));
    } else {
      await db.insert(apartmentQuarterReadings).values({
        quarterId,
        apartmentId: item.apartmentId,
        ancienIndex: item.ancienIndex,
        nouveauIndex: item.nouveauIndex,
        consoKwh: formatKwh(item.consoMWh),
        montantConso: formatDa(item.montantConsoCents),
        montantCommuns: formatDa(item.montantCommunsCents),
        montantTotal: formatDa(item.montantTotalCents),
        factureGeneree: true,
        saisiParUid: actor.uid,
      });
    }

    const currentBalanceCents = toCents(apt.soldeElectricite);
    const nextBalanceCents = currentBalanceCents - item.montantTotalCents;

    await db
      .update(apartments)
      .set({
        soldeElectricite: formatDa(nextBalanceCents),
        indexCourant: item.nouveauIndex ?? apt.indexCourant,
        updatedAt: new Date(),
      })
      .where(eq(apartments.id, apt.id));
  }

  await db
    .update(billingQuarters)
    .set({
      statut: 'cloture',
      finalizedByUid: actor.uid,
      finalizedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(billingQuarters.id, quarterId));

  await logAudit(
    actor,
    'FINALIZE_BILLING_QUARTER',
    `Clôture et facturation T${quarterRow.trimestre} ${quarterRow.annee} : PU ${computed.summary.prixUnitaireDa} DA/kWh, communs ${computed.summary.montantLieuxCommunsDa} DA (${computed.summary.partCommunsParLotDa} DA/lot), total imputé ${computed.summary.totalMontantFactureLotsDa} DA.`
  );

  return getBillingOverview(actor, quarterId);
}
