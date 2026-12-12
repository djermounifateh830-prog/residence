import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { sourceMeters, sourceReadings } from './schema.ts';
import type { DbUser } from '../middleware/auth.ts';
import {
  getEffectivePermissionsForUser,
  isValidDecimalInput,
  isValidSignedDecimalInput,
  logAudit,
} from './apartments.ts';
import type { SourceMeter, SourceReading } from '../types.ts';

const DATA_IMAGE_REGEX = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function assertValidPhotoDataUrl(raw: string, label: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (!DATA_IMAGE_REGEX.test(trimmed)) {
    throw new Error(`Format de photo invalide pour ${label} (JPEG, PNG ou WebP attendu).`);
  }
  if (trimmed.length > 2_800_000) {
    throw new Error(`La photo (${label}) est trop volumineuse après compression.`);
  }
  return trimmed;
}

function assertValidDateStr(raw: string, label: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (!DATE_REGEX.test(trimmed)) {
    throw new Error(`Date invalide pour ${label} (format AAAA-MM-JJ attendu).`);
  }
  return trimmed;
}

function formatMeterRow(row: typeof sourceMeters.$inferSelect): SourceMeter {
  return {
    id: row.id,
    slot: row.slot === 2 ? 2 : 1,
    numeroCompteur: row.numeroCompteur,
    libelle: row.libelle,
    indexDepart: row.indexDepart,
    soldeDepart: row.soldeDepart,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function formatReadingRow(
  row: typeof sourceReadings.$inferSelect,
  meter: SourceMeter
): SourceReading {
  const ancienMWh = Math.round(Number(row.ancienIndex) * 1000);
  const nouveauMWh = Math.round(Number(row.nouveauIndex) * 1000);
  const consoKwh = Math.max(0, (nouveauMWh - ancienMWh) / 1000).toFixed(3);

  const factureCents = Math.round(Number(row.montantFacture) * 100);
  const recupCents = Math.round(Number(row.montantRecupere) * 100);
  const resteCents = factureCents - recupCents;

  return {
    id: row.id,
    meterId: row.meterId,
    slot: meter.slot,
    numeroCompteur: meter.numeroCompteur,
    libelle: meter.libelle,
    annee: row.annee,
    trimestre: (row.trimestre >= 1 && row.trimestre <= 4 ? row.trimestre : 1) as
      | 1
      | 2
      | 3
      | 4,
    ancienIndex: row.ancienIndex,
    nouveauIndex: row.nouveauIndex,
    consommationKwh: consoKwh,
    montantFacture: row.montantFacture,
    montantRecupere: row.montantRecupere,
    resteARecuperer: (resteCents / 100).toFixed(2),
    dateReleve: row.dateReleve,
    prochainReleve: row.prochainReleve,
    estPaye: row.estPaye,
    datePaiement: row.datePaiement,
    photoFacture: row.photoFacture,
    photoQuittance: row.photoQuittance,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function ensureSourceMeters(): Promise<SourceMeter[]> {
  try {
    await db
      .insert(sourceMeters)
      .values([
        { slot: 1, numeroCompteur: '', libelle: 'Compteur Source 1' },
        { slot: 2, numeroCompteur: '', libelle: 'Compteur Source 2' },
      ])
      .onConflictDoNothing();

    const rows = await db
      .select()
      .from(sourceMeters)
      .orderBy(asc(sourceMeters.slot));

    return rows.map(formatMeterRow);
  } catch (error) {
    console.error('Database query failed in ensureSourceMeters:', error);
    throw new Error('Impossible de charger les compteurs sources.', { cause: error });
  }
}

export async function getSourceMetersOverview(): Promise<{
  meters: SourceMeter[];
  readings: SourceReading[];
}> {
  const meters = await ensureSourceMeters();
  const meterById = new Map(meters.map((m) => [m.id, m]));

  try {
    const rows = await db
      .select()
      .from(sourceReadings)
      .orderBy(
        desc(sourceReadings.annee),
        desc(sourceReadings.trimestre),
        asc(sourceReadings.meterId)
      );

    const readings: SourceReading[] = [];
    for (const row of rows) {
      const meter = meterById.get(row.meterId);
      if (meter) {
        readings.push(formatReadingRow(row, meter));
      }
    }

    return { meters, readings };
  } catch (error) {
    console.error('Database query failed in getSourceMetersOverview:', error);
    throw new Error('Impossible de charger les relevés des compteurs sources.', {
      cause: error,
    });
  }
}

export async function upsertSourceMeterConfig(
  actor: DbUser,
  slot: 1 | 2,
  payload: {
    numeroCompteur: string;
    libelle: string;
    indexDepart?: string | null;
    soldeDepart?: string;
  }
): Promise<SourceMeter> {
  const perms = await getEffectivePermissionsForUser(actor);
  if (
    actor.role !== 'super_admin' &&
    !perms.canEditApartments &&
    !perms.canManageExpenses
  ) {
    throw new Error(
      'Accès refusé : votre profil ne permet pas de configurer les compteurs sources.'
    );
  }

  const numeroCompteur = payload.numeroCompteur.trim().toUpperCase();
  const libelle = payload.libelle.trim() || `Compteur Source ${slot}`;

  if (!numeroCompteur) {
    throw new Error(`Veuillez renseigner le numéro du Compteur Source ${slot}.`);
  }

  const rawIndex =
    typeof payload.indexDepart === 'string'
      ? payload.indexDepart.trim().replace(',', '.')
      : '';
  if (rawIndex && !isValidDecimalInput(rawIndex, 3)) {
    throw new Error(`Index de départ invalide pour le Compteur Source ${slot}.`);
  }
  const finalIndexDepart = rawIndex || null;

  const rawSolde =
    typeof payload.soldeDepart === 'string'
      ? payload.soldeDepart.trim().replace(',', '.').replace(/^\+/, '') || '0'
      : '0';
  if (!isValidSignedDecimalInput(rawSolde, 2)) {
    throw new Error(`Solde de départ invalide pour le Compteur Source ${slot}.`);
  }
  const finalSoldeDepart = (Math.round(Number(rawSolde) * 100) / 100).toFixed(2);

  await ensureSourceMeters();

  try {
    const [updated] = await db
      .update(sourceMeters)
      .set({
        numeroCompteur,
        libelle,
        indexDepart: finalIndexDepart,
        soldeDepart: finalSoldeDepart,
        updatedAt: new Date(),
      })
      .where(eq(sourceMeters.slot, slot))
      .returning();

    await logAudit(
      actor,
      'CONFIGURE_SOURCE_METER',
      `Compteur Source ${slot} configuré : N° ${numeroCompteur} (${libelle})${finalIndexDepart ? `, index départ ${finalIndexDepart} kWh` : ''}, solde départ ${finalSoldeDepart} DA.`
    );

    return formatMeterRow(updated);
  } catch (error) {
    console.error('Database query failed in upsertSourceMeterConfig:', error);
    throw new Error('Impossible d’enregistrer le compteur source.', { cause: error });
  }
}

export interface SaveSourceReadingInput {
  id?: number;
  meterId: number;
  annee: number;
  trimestre: number;
  ancienIndex: string;
  nouveauIndex: string;
  montantFacture: string;
  montantRecupere?: string;
  dateReleve?: string;
  prochainReleve?: string;
  estPaye?: boolean;
  datePaiement?: string;
  photoFacture?: string;
  photoQuittance?: string;
  notes?: string;
}

export async function upsertSourceReading(
  actor: DbUser,
  payload: SaveSourceReadingInput
): Promise<SourceReading> {
  const perms = await getEffectivePermissionsForUser(actor);
  const canEditTechnical =
    actor.role === 'super_admin' || perms.canEditApartments || perms.canManageExpenses;
  const canEditFinance =
    actor.role === 'super_admin' || perms.canManageExpenses || perms.canCollectPayments;

  if (!canEditTechnical && !canEditFinance) {
    throw new Error(
      'Accès refusé : votre profil ne permet pas de saisir un relevé ou règlement source.'
    );
  }

  if (!Number.isInteger(payload.meterId) || payload.meterId <= 0) {
    throw new Error('Compteur source invalide.');
  }
  if (!Number.isInteger(payload.annee) || payload.annee < 2020 || payload.annee > 2100) {
    throw new Error('Année invalide.');
  }
  if (!Number.isInteger(payload.trimestre) || payload.trimestre < 1 || payload.trimestre > 4) {
    throw new Error('Trimestre invalide (T1 à T4).');
  }

  const cleanAncien = payload.ancienIndex.trim().replace(',', '.') || '0';
  const cleanNouveau = payload.nouveauIndex.trim().replace(',', '.') || '0';
  const cleanFacture = payload.montantFacture.trim().replace(',', '.') || '0.00';
  const cleanRecup = (payload.montantRecupere ?? '0.00').trim().replace(',', '.') || '0.00';

  if (!isValidDecimalInput(cleanAncien, 3)) {
    throw new Error("Format de l'ancien index invalide.");
  }
  if (!isValidDecimalInput(cleanNouveau, 3)) {
    throw new Error('Format du nouveau index invalide.');
  }
  if (Number(cleanNouveau) < Number(cleanAncien)) {
    throw new Error('Le nouveau index doit être supérieur ou égal à l’ancien index.');
  }
  if (!isValidDecimalInput(cleanFacture, 2)) {
    throw new Error('Format du montant facture invalide.');
  }
  if (!isValidDecimalInput(cleanRecup, 2)) {
    throw new Error('Format du montant récupéré invalide.');
  }

  const dateReleve = assertValidDateStr(payload.dateReleve || '', 'date de relevé');
  const prochainReleve = assertValidDateStr(payload.prochainReleve || '', 'prochain relevé');
  const datePaiement = assertValidDateStr(payload.datePaiement || '', 'date de paiement');
  const photoFacture = assertValidPhotoDataUrl(payload.photoFacture || '', 'la facture');
  const photoQuittance = assertValidPhotoDataUrl(payload.photoQuittance || '', 'la quittance');

  try {
    const [meterRow] = await db
      .select()
      .from(sourceMeters)
      .where(eq(sourceMeters.id, payload.meterId));

    if (!meterRow) {
      throw new Error('Compteur source introuvable.');
    }
    const meter = formatMeterRow(meterRow);

    const [existingByPeriod] = await db
      .select()
      .from(sourceReadings)
      .where(
        and(
          eq(sourceReadings.meterId, payload.meterId),
          eq(sourceReadings.annee, payload.annee),
          eq(sourceReadings.trimestre, payload.trimestre)
        )
      );

    let existingById: typeof sourceReadings.$inferSelect | undefined;
    if (payload.id) {
      const [found] = await db
        .select()
        .from(sourceReadings)
        .where(eq(sourceReadings.id, payload.id));
      existingById = found;
    }

    const existing = existingById || existingByPeriod;

    const finalAncien = canEditTechnical
      ? cleanAncien
      : existing?.ancienIndex ?? cleanAncien;
    const finalNouveau = canEditTechnical
      ? cleanNouveau
      : existing?.nouveauIndex ?? cleanNouveau;
    const finalFacture =
      canEditTechnical || canEditFinance
        ? cleanFacture
        : existing?.montantFacture ?? cleanFacture;
    const finalDateReleve = canEditTechnical
      ? dateReleve
      : existing?.dateReleve ?? dateReleve;
    const finalProchainReleve = canEditTechnical
      ? prochainReleve
      : existing?.prochainReleve ?? prochainReleve;
    const finalPhotoFacture =
      canEditTechnical || canEditFinance
        ? photoFacture
        : existing?.photoFacture ?? '';

    const finalRecup = canEditFinance
      ? cleanRecup
      : existing?.montantRecupere ?? '0.00';
    const finalEstPaye = canEditFinance
      ? Boolean(payload.estPaye)
      : existing?.estPaye ?? false;
    const finalDatePaiement = canEditFinance
      ? datePaiement
      : existing?.datePaiement ?? '';
    const finalPhotoQuittance = canEditFinance
      ? photoQuittance
      : existing?.photoQuittance ?? '';

    const finalNotes = (payload.notes ?? existing?.notes ?? '').trim().slice(0, 400);

    let saved: typeof sourceReadings.$inferSelect;
    if (existing) {
      if (
        existingByPeriod &&
        existingById &&
        existingByPeriod.id !== existingById.id
      ) {
        throw new Error(
          `Un relevé existe déjà pour ${meter.libelle} au T${payload.trimestre} ${payload.annee}.`
        );
      }
      const [row] = await db
        .update(sourceReadings)
        .set({
          meterId: payload.meterId,
          annee: payload.annee,
          trimestre: payload.trimestre,
          ancienIndex: finalAncien,
          nouveauIndex: finalNouveau,
          montantFacture: finalFacture,
          montantRecupere: finalRecup,
          dateReleve: finalDateReleve,
          prochainReleve: finalProchainReleve,
          estPaye: finalEstPaye,
          datePaiement: finalDatePaiement,
          photoFacture: finalPhotoFacture,
          photoQuittance: finalPhotoQuittance,
          notes: finalNotes,
          updatedAt: new Date(),
        })
        .where(eq(sourceReadings.id, existing.id))
        .returning();
      saved = row;
    } else {
      const [row] = await db
        .insert(sourceReadings)
        .values({
          meterId: payload.meterId,
          annee: payload.annee,
          trimestre: payload.trimestre,
          ancienIndex: finalAncien,
          nouveauIndex: finalNouveau,
          montantFacture: finalFacture,
          montantRecupere: finalRecup,
          dateReleve: finalDateReleve,
          prochainReleve: finalProchainReleve,
          estPaye: finalEstPaye,
          datePaiement: finalDatePaiement,
          photoFacture: finalPhotoFacture,
          photoQuittance: finalPhotoQuittance,
          notes: finalNotes,
          saisiParUid: actor.uid,
        })
        .returning();
      saved = row;
    }

    const formatted = formatReadingRow(saved, meter);
    await logAudit(
      actor,
      existing ? 'UPDATE_SOURCE_READING' : 'CREATE_SOURCE_READING',
      `${meter.libelle}${meter.numeroCompteur ? ` (${meter.numeroCompteur})` : ''} · T${formatted.trimestre} ${formatted.annee} : ${formatted.ancienIndex} → ${formatted.nouveauIndex} (${formatted.consommationKwh} kWh), facture ${formatted.montantFacture} DA, récupéré ${formatted.montantRecupere} DA, ${formatted.estPaye ? 'Payée' : 'Non payée'}.`
    );

    return formatted;
  } catch (error) {
    console.error('Database query failed in upsertSourceReading:', error);
    if (error instanceof Error && !error.message.startsWith('Database')) {
      throw error;
    }
    throw new Error("Impossible d'enregistrer le relevé du compteur source.", {
      cause: error,
    });
  }
}

export async function deleteSourceReading(actor: DbUser, readingId: number) {
  if (actor.role !== 'super_admin') {
    throw new Error('Seul le Super Admin peut supprimer un relevé source.');
  }
  try {
    const [existing] = await db
      .select()
      .from(sourceReadings)
      .where(eq(sourceReadings.id, readingId));

    if (!existing) {
      throw new Error('Relevé introuvable.');
    }

    await db.delete(sourceReadings).where(eq(sourceReadings.id, readingId));

    await logAudit(
      actor,
      'DELETE_SOURCE_READING',
      `Suppression relevé source T${existing.trimestre} ${existing.annee}.`
    );
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('Database')) {
      throw error;
    }
    console.error('Database query failed in deleteSourceReading:', error);
    throw new Error('Impossible de supprimer ce relevé.', { cause: error });
  }
}
