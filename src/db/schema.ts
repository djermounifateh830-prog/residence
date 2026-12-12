import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const apartments = pgTable(
  'apartments',
  {
    id: serial('id').primaryKey(),
    lotOrder: integer('lot_order').notNull().unique(),
    bloc: text('bloc').notNull(), // 'A' | 'B' | 'C'
    numero: text('numero').notNull(), // ex: '29' .. '64'
    etage: text('etage').notNull().default(''),
    occupantNom: text('occupant_nom').notNull().default(''),
    telephone: text('telephone').notNull().default(''),
    sousCompteurSerie: text('sous_compteur_serie').notNull().default(''),
    coefficient: numeric('coefficient', { precision: 10, scale: 4 })
      .notNull()
      .default('1.0000'),
    indexDepart: numeric('index_depart', { precision: 14, scale: 3 }),
    indexCourant: numeric('index_courant', { precision: 14, scale: 3 }),
    departStatut: text('depart_statut').notNull().default('a_saisir'), // 'a_saisir' | 'attente_admin2' | 'attente_occupant' | 'confirme' | 'conteste'
    departSaisiParUid: text('depart_saisi_par_uid'),
    departValideParUid: text('depart_valide_par_uid'),
    departConfirmeParUid: text('depart_confirme_par_uid'),
    departContestationMotif: text('depart_contestation_motif').notNull().default(''),
    statutOccupation: text('statut_occupation').notNull().default('occupe'), // 'occupe' | 'non_occupe'
    poids: integer('poids').notNull().default(100), // 100 | 50 | 25 | 0
    pvAgRef: text('pv_ag_ref').notNull().default(''),
    soldeDepartElectricite: numeric('solde_depart_electricite', {
      precision: 14,
      scale: 2,
    })
      .notNull()
      .default('0.00'),
    soldeDepartAppelsFonds: numeric('solde_depart_appels_fonds', {
      precision: 14,
      scale: 2,
    })
      .notNull()
      .default('0.00'),
    soldeElectricite: numeric('solde_electricite', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    soldeAppelsFonds: numeric('solde_appels_fonds', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    peutSaisirIndex: boolean('peut_saisir_index').notNull().default(false),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('apartments_bloc_numero_idx').on(table.bloc, table.numero)]
);

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    username: text('username'), // téléphone (admin/superadmin) ou n° apprt 29..64 (occupant)
    phone: text('phone').notNull().default(''),
    email: text('email').notNull().default(''),
    displayName: text('display_name').notNull().default(''),
    passwordHash: text('password_hash'),
    mustChangePassword: boolean('must_change_password').notNull().default(false),
    role: text('role').notNull().default('occupant'), // 'super_admin' | 'admin' | 'controleur' | 'occupant'
    apartmentId: integer('apartment_id').references(() => apartments.id),
    blocReferent: text('bloc_referent'), // 'A' | 'B' | 'C' | null
    canViewDetailedBalances: boolean('can_view_detailed_balances').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('users_username_idx').on(table.username)]
);

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorUid: text('actor_uid').notNull(),
  actorEmail: text('actor_email').notNull(),
  action: text('action').notNull(),
  apartmentId: integer('apartment_id').references(() => apartments.id),
  details: text('details').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const rolePermissions = pgTable('role_permissions', {
  role: text('role').primaryKey(), // 'super_admin' | 'admin' | 'tresorier' | 'delegue_a' | 'delegue_b' | 'delegue_c' | 'controleur' | 'occupant'
  canCollectPayments: boolean('can_collect_payments').notNull().default(false),
  canManageExpenses: boolean('can_manage_expenses').notNull().default(false),
  canEditApartments: boolean('can_edit_apartments').notNull().default(false),
  canManageOccupation: boolean('can_manage_occupation').notNull().default(false),
  canValidateIndex: boolean('can_validate_index').notNull().default(false),
  canViewDetailedBalances: boolean('can_view_detailed_balances').notNull().default(false),
  canManageTreasury: boolean('can_manage_treasury').notNull().default(false),
  canViewJournal: boolean('can_view_journal').notNull().default(false),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const sourceMeters = pgTable('source_meters', {
  id: serial('id').primaryKey(),
  slot: integer('slot').notNull().unique(), // 1 ou 2
  numeroCompteur: text('numero_compteur').notNull().default(''),
  libelle: text('libelle').notNull().default(''),
  indexDepart: numeric('index_depart', { precision: 14, scale: 3 }),
  soldeDepart: numeric('solde_depart', { precision: 14, scale: 2 })
    .notNull()
    .default('0.00'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const residenceSettings = pgTable('residence_settings', {
  id: serial('id').primaryKey(),
  caisseDepart: numeric('caisse_depart', { precision: 14, scale: 2 })
    .notNull()
    .default('0.00'),
  dateInitialisation: text('date_initialisation').notNull().default(''),
  notes: text('notes').notNull().default(''),
  updatedByUid: text('updated_by_uid').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const cashMovements = pgTable('cash_movements', {
  id: serial('id').primaryKey(),
  apartmentId: integer('apartment_id').references(() => apartments.id),
  compte: text('compte').notNull(), // 'electricite' | 'appels_fonds'
  montant: numeric('montant', { precision: 14, scale: 2 }).notNull(),
  referenceRecu: text('reference_recu').notNull().default(''),
  actorUid: text('actor_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const sourceReadings = pgTable(
  'source_readings',
  {
    id: serial('id').primaryKey(),
    meterId: integer('meter_id')
      .notNull()
      .references(() => sourceMeters.id),
    annee: integer('annee').notNull(),
    trimestre: integer('trimestre').notNull(), // 1 | 2 | 3 | 4
    ancienIndex: numeric('ancien_index', { precision: 14, scale: 3 })
      .notNull()
      .default('0'),
    nouveauIndex: numeric('nouveau_index', { precision: 14, scale: 3 })
      .notNull()
      .default('0'),
    montantFacture: numeric('montant_facture', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    montantRecupere: numeric('montant_recupere', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    dateReleve: text('date_releve').notNull().default(''),
    prochainReleve: text('prochain_releve').notNull().default(''),
    estPaye: boolean('est_paye').notNull().default(false),
    datePaiement: text('date_paiement').notNull().default(''),
    photoFacture: text('photo_facture').notNull().default(''),
    photoQuittance: text('photo_quittance').notNull().default(''),
    notes: text('notes').notNull().default(''),
    saisiParUid: text('saisi_par_uid').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('source_readings_meter_year_quarter_idx').on(
      table.meterId,
      table.annee,
      table.trimestre
    ),
  ]
);

export const billingQuarters = pgTable(
  'billing_quarters',
  {
    id: serial('id').primaryKey(),
    annee: integer('annee').notNull(),
    trimestre: integer('trimestre').notNull(), // 1 | 2 | 3 | 4
    statut: text('statut').notNull().default('ouvert'), // 'ouvert' | 'cloture'
    repartitionCommuns: text('repartition_communs').notNull().default('occupes'), // 'occupes' | 'tous'
    tauxCommunsNonOccupe: integer('taux_communs_non_occupe').notNull().default(0), // 0 | 25 | 50 | 75 | 100
    createdByUid: text('created_by_uid').notNull().default(''),
    finalizedByUid: text('finalized_by_uid').notNull().default(''),
    finalizedAt: timestamp('finalized_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('billing_quarters_year_quarter_idx').on(
      table.annee,
      table.trimestre
    ),
  ]
);

export const apartmentQuarterReadings = pgTable(
  'apartment_quarter_readings',
  {
    id: serial('id').primaryKey(),
    quarterId: integer('quarter_id')
      .notNull()
      .references(() => billingQuarters.id, { onDelete: 'cascade' }),
    apartmentId: integer('apartment_id')
      .notNull()
      .references(() => apartments.id, { onDelete: 'cascade' }),
    ancienIndex: numeric('ancien_index', { precision: 14, scale: 3 })
      .notNull()
      .default('0'),
    nouveauIndex: numeric('nouveau_index', { precision: 14, scale: 3 }),
    consoKwh: numeric('conso_kwh', { precision: 14, scale: 3 })
      .notNull()
      .default('0'),
    montantConso: numeric('montant_conso', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    montantCommuns: numeric('montant_communs', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    montantTotal: numeric('montant_total', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    factureGeneree: boolean('facture_generee').notNull().default(false),
    saisiParUid: text('saisi_par_uid').notNull().default(''),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('apt_quarter_readings_quarter_apt_idx').on(
      table.quarterId,
      table.apartmentId
    ),
  ]
);

export const apartmentsRelations = relations(apartments, ({ many }) => ({
  users: many(users),
  auditLogs: many(auditLogs),
  quarterReadings: many(apartmentQuarterReadings),
}));

export const usersRelations = relations(users, ({ one }) => ({
  apartment: one(apartments, {
    fields: [users.apartmentId],
    references: [apartments.id],
  }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  apartment: one(apartments, {
    fields: [auditLogs.apartmentId],
    references: [apartments.id],
  }),
}));

export const sourceMetersRelations = relations(sourceMeters, ({ many }) => ({
  readings: many(sourceReadings),
}));

export const sourceReadingsRelations = relations(sourceReadings, ({ one }) => ({
  meter: one(sourceMeters, {
    fields: [sourceReadings.meterId],
    references: [sourceMeters.id],
  }),
}));

export const billingQuartersRelations = relations(billingQuarters, ({ many }) => ({
  readings: many(apartmentQuarterReadings),
}));

export const apartmentQuarterReadingsRelations = relations(
  apartmentQuarterReadings,
  ({ one }) => ({
    quarter: one(billingQuarters, {
      fields: [apartmentQuarterReadings.quarterId],
      references: [billingQuarters.id],
    }),
    apartment: one(apartments, {
      fields: [apartmentQuarterReadings.apartmentId],
      references: [apartments.id],
    }),
  })
);
