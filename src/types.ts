export type UserRole =
  | 'super_admin'
  | 'admin'
  | 'tresorier'
  | 'delegue_a'
  | 'delegue_b'
  | 'delegue_c'
  | 'controleur'
  | 'occupant';

export type DepartStatut =
  | 'a_saisir'
  | 'attente_admin2'
  | 'attente_occupant'
  | 'confirme'
  | 'conteste';

export type OccupationStatut = 'occupe' | 'non_occupe';

export interface AppUser {
  id: number;
  uid: string;
  username: string | null;
  phone: string;
  email: string;
  displayName: string;
  mustChangePassword: boolean;
  role: UserRole;
  apartmentId: number | null;
  blocReferent: 'A' | 'B' | 'C' | null;
  canViewDetailedBalances: boolean;
  isActive: boolean;
}

export type PermissionKey =
  | 'canCollectPayments'
  | 'canManageExpenses'
  | 'canViewDetailedBalances'
  | 'canEditApartments'
  | 'canManageOccupation'
  | 'canValidateIndex'
  | 'canViewJournal';

export interface ProfilePermissions {
  role: UserRole;
  canCollectPayments: boolean;
  canManageExpenses: boolean;
  canViewDetailedBalances: boolean;
  canEditApartments: boolean;
  canManageOccupation: boolean;
  canValidateIndex: boolean;
  canViewJournal: boolean;
}

export type RolePermissionsMap = Record<UserRole, ProfilePermissions>;

export interface Apartment {
  id: number;
  lotOrder: number;
  bloc: 'A' | 'B' | 'C';
  numero: string;
  etage: string;
  occupantNom: string;
  telephone: string;
  sousCompteurSerie: string;
  coefficient: string;
  indexDepart: string | null;
  indexCourant: string | null;
  departStatut: DepartStatut;
  departSaisiParUid: string | null;
  departValideParUid: string | null;
  departConfirmeParUid: string | null;
  departContestationMotif: string;
  statutOccupation: OccupationStatut;
  poids: 0 | 25 | 50 | 75 | 100;
  couleurListe: 'vert' | 'rouge';
  soldeDepartElectricite: string | null;
  soldeDepartAppelsFonds: string | null;
  soldeElectricite: string | null;
  soldeAppelsFonds: string | null;
  peutSaisirIndex: boolean;
  isOwnApartment: boolean;
  assignedUserRole?: UserRole | null;
  assignedUserDisplayName?: string | null;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: number;
  actorUid: string;
  actorEmail: string;
  action: string;
  apartmentId: number | null;
  details: string;
  createdAt: string;
}

export interface SourceMeter {
  id: number;
  slot: 1 | 2;
  numeroCompteur: string;
  libelle: string;
  indexDepart: string | null;
  soldeDepart: string;
  updatedAt: string;
}

export interface ResidenceTreasurySummary {
  caisseDepart: string;
  dateInitialisation: string;
  notes: string;
  totalEncaissements: string;
  totalFacturesSourcesPayees: string;
  totalFacturesSourcesNonPayees: string;
  caisseActuelle: string;
  totalSoldesDepartSources: string;
  totalCreancesLots: string;
  totalAvancesLots: string;
  lotsAvecIndexDepart: number;
  lotsAvecSoldeDepart: number;
  totalLots: number;
  updatedAt: string;
}

export interface SourceReading {
  id: number;
  meterId: number;
  slot: 1 | 2;
  numeroCompteur: string;
  libelle: string;
  annee: number;
  trimestre: 1 | 2 | 3 | 4;
  ancienIndex: string;
  nouveauIndex: string;
  consommationKwh: string;
  montantFacture: string;
  montantRecupere: string;
  resteARecuperer: string;
  dateReleve: string;
  prochainReleve: string;
  estPaye: boolean;
  datePaiement: string;
  photoFacture: string;
  photoQuittance: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface BillingSourceMeterBreakdown {
  slot: 1 | 2;
  libelle: string;
  numeroCompteur: string;
  ancienIndex: string;
  nouveauIndex: string;
  consoKwh: string;
  montantFacture: string;
  hasReading: boolean;
}

export interface BillingQuarterSummary {
  id: number;
  annee: number;
  trimestre: 1 | 2 | 3 | 4;
  statut: 'ouvert' | 'cloture';
  repartitionCommuns: 'occupes' | 'tous';
  tauxCommunsNonOccupe: 0 | 25 | 50 | 75 | 100;
  sources: BillingSourceMeterBreakdown[];
  totalSourceConsoKwh: string;
  totalSourceFactureDa: string;
  prixUnitaireDa: string;
  totalSousCompteursKwh: string;
  consoLieuxCommunsKwh: string;
  montantLieuxCommunsDa: string;
  totalLots: number;
  occupiedLots: number;
  vacantLots: number;
  nbLotsPartageCommuns: number;
  totalPartsCommuns: string;
  partCommunsParLotDa: string;
  partCommunsNonOccupeDa: string;
  readingsSaisisCount: number;
  totalMontantFactureLotsDa: string;
  finalizedAt: string | null;
}

export interface ApartmentQuarterReadingItem {
  id: number;
  quarterId: number;
  apartmentId: number;
  lotOrder: number;
  bloc: 'A' | 'B' | 'C';
  numero: string;
  occupantNom: string;
  coefficient: string;
  statutOccupation: OccupationStatut;
  partageCommuns: boolean;
  partCommunsPoids: 0 | 25 | 50 | 75 | 100;
  ancienIndex: string;
  nouveauIndex: string | null;
  consoKwh: string;
  montantConso: string;
  montantCommuns: string;
  montantTotal: string;
  factureGeneree: boolean;
  soldeActuelElectricite: string | null;
  isOwnApartment: boolean;
  peutSaisirIndex: boolean;
}

export interface BillingOverviewResponse {
  quarters: BillingQuarterSummary[];
  activeQuarter: BillingQuarterSummary | null;
  readings: ApartmentQuarterReadingItem[];
  ownReading: ApartmentQuarterReadingItem | null;
}
