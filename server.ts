import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import {
  requireAuth,
  resolveCookieSessionUser,
  verifySameOriginOrCustomHeader,
  AuthRequest,
} from './src/middleware/auth.ts';
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_REMEMBER_SECONDS,
} from './src/lib/auth-security.ts';
import {
  assignApartmentRole,
  bootstrapSuperAdmin,
  changeOwnPassword,
  claimInitialSuperAdminForGoogleUser,
  createStaffAccount,
  deleteApartmentLot,
  getAllUsersForAdmin,
  getApartmentsForUser,
  getCurrentBlocRanges,
  getEffectivePermissionsForUser,
  getRecentAuditLogs,
  getResidenceTreasury,
  getRolePermissionsMap,
  hasAnySuperAdmin,
  loginWithCredentials,
  reconfigureBlocsDistribution,
  recordApartmentCashPayment,
  resetAllRolePermissions,
  resetUserPassword,
  respondInitialIndexByOccupant,
  setApartmentStartingBalances,
  setInitialIndex,
  updateApartmentMetadata,
  updateOccupationStatus,
  updateProfilePermissions,
  updateResidenceStartingCash,
  updateUserAssignment,
  upsertApartmentByNumero,
  validateInitialIndexBySecondAdmin,
} from './src/db/apartments.ts';
import {
  deleteSourceReading,
  getSourceMetersOverview,
  upsertSourceMeterConfig,
  upsertSourceReading,
} from './src/db/sourceMeters.ts';
import {
  finalizeBillingQuarter,
  getBillingOverview,
  openOrEnsureBillingQuarter,
  saveApartmentQuarterReadings,
  updateBillingQuarterSettings,
} from './src/db/billing.ts';
import { analyzeSourceMeterPhoto } from './src/lib/geminiSourceReader.ts';
import type { BlocConfigInput } from './src/lib/residence.ts';
import { STAFF_CREATABLE_ROLES } from './src/lib/permissions.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Derrière le proxy de Render : récupérer la vraie IP du client (limitation des tentatives)
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '5mb' }));

  // Contrôle de vie pour UptimeRobot : ne touche PAS la base (Neon peut ainsi s'endormir)
  app.get('/healthz', (_req, res) => {
    res.status(200).send('ok');
  });

  // Limitation des tentatives de connexion : 8 essais / 15 min par IP + identifiant
  const loginAttempts = new Map<string, { count: number; resetAt: number }>();
  const LOGIN_MAX = 8;
  const LOGIN_WINDOW_MS = 15 * 60 * 1000;
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of loginAttempts) if (v.resetAt < now) loginAttempts.delete(k);
  }, 10 * 60 * 1000).unref();
  const loginKey = (req: express.Request) =>
    `${req.ip}|${String(req.body?.identifier ?? '').replace(/[\s.-]+/g, '').toLowerCase()}`;

  const isSecureRequest = (req: express.Request): boolean =>
    req.secure ||
    String(req.headers['x-forwarded-proto'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase() === 'https';

  const buildSessionCookieHeader = (
    req: express.Request,
    token: string,
    maxAgeSeconds: number
  ): string => {
    const attrs = [
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
      'Path=/',
      `Max-Age=${maxAgeSeconds}`,
      'HttpOnly',
    ];
    if (isSecureRequest(req)) {
      attrs.push('Secure', 'SameSite=None', 'Partitioned');
    } else {
      attrs.push('SameSite=Lax');
    }
    return attrs.join('; ');
  };

  const clearSessionCookieHeader = (req: express.Request): string => {
    const attrs = [
      `${SESSION_COOKIE_NAME}=`,
      'Path=/',
      'Max-Age=0',
      'HttpOnly',
    ];
    if (isSecureRequest(req)) {
      attrs.push('Secure', 'SameSite=None', 'Partitioned');
    } else {
      attrs.push('SameSite=Lax');
    }
    return attrs.join('; ');
  };

  // Statut d'installation public (aucune donnée sensible ni nom/solde)
  app.get('/api/auth/status', async (_req, res) => {
    try {
      const [superAdminExists, blocRanges] = await Promise.all([
        hasAnySuperAdmin(),
        getCurrentBlocRanges(),
      ]);
      res.json({
        superAdminExists,
        installCodeRequired: Boolean(process.env.INSTALL_CODE),
        blocRanges,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Erreur serveur.';
      res.status(500).json({ error: message });
    }
  });

  // Restauration de session persistante ("Rester connecté" via cookie HttpOnly)
  app.get('/api/auth/session', async (req, res) => {
    const { hasCookie, user, token } = await resolveCookieSessionUser(req);
    if (!user || !token) {
      if (hasCookie) {
        res.setHeader('Set-Cookie', clearSessionCookieHeader(req));
      }
      return res.json({ authenticated: false, user: null });
    }
    res.setHeader(
      'Set-Cookie',
      buildSessionCookieHeader(req, token, SESSION_TTL_REMEMBER_SECONDS)
    );
    return res.json({ authenticated: true, user, token });
  });

  // Déconnexion explicite : efface le cookie HttpOnly de session
  app.post('/api/auth/logout', (req, res) => {
    if (req.headers.cookie && !verifySameOriginOrCustomHeader(req)) {
      return res.status(403).json({ error: 'Requête cross-origin refusée.' });
    }
    res.setHeader('Set-Cookie', clearSessionCookieHeader(req));
    return res.json({ ok: true });
  });

  // Connexion par téléphone + mot de passe (superadmin / admin) OU n° appartement 29..64 (utilisateur)
  app.post('/api/auth/login', async (req, res) => {
    const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const rememberMe = req.body?.rememberMe === true;
    const key = loginKey(req);
    const entry = loginAttempts.get(key);
    if (entry && entry.resetAt > Date.now() && entry.count >= LOGIN_MAX) {
      res.status(429).json({
        error: 'Trop de tentatives. Réessayez dans quelques minutes.',
      });
      return;
    }
    try {
      const result = await loginWithCredentials(identifier, password, rememberMe);
      loginAttempts.delete(key);
      if (rememberMe) {
        res.setHeader(
          'Set-Cookie',
          buildSessionCookieHeader(req, result.token, SESSION_TTL_REMEMBER_SECONDS)
        );
      } else {
        res.setHeader('Set-Cookie', clearSessionCookieHeader(req));
      }
      res.json(result);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Identifiant ou mot de passe incorrect.';
      const cur = loginAttempts.get(key);
      if (cur && cur.resetAt > Date.now()) cur.count += 1;
      else loginAttempts.set(key, { count: 1, resetAt: Date.now() + LOGIN_WINDOW_MS });
      res.status(401).json({ error: message });
    }
  });

  // Création initiale unique du profil Super Admin (téléphone + mot de passe)
  app.post('/api/auth/bootstrap-superadmin', async (req, res) => {
    const phone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const displayName =
      typeof req.body?.displayName === 'string' ? req.body.displayName : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const installCode =
      typeof req.body?.installCode === 'string' ? req.body.installCode : undefined;
    const rememberMe = req.body?.rememberMe !== false;

    try {
      const result = await bootstrapSuperAdmin({
        phone,
        displayName,
        password,
        installCode,
        rememberMe,
      });
      if (rememberMe) {
        res.setHeader(
          'Set-Cookie',
          buildSessionCookieHeader(req, result.token, SESSION_TTL_REMEMBER_SECONDS)
        );
      } else {
        res.setHeader('Set-Cookie', clearSessionCookieHeader(req));
      }
      res.json(result);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Action impossible.';
      const status = message.includes('existe déjà') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const [superAdminExists, rolePermissions, myPermissions] = await Promise.all([
        hasAnySuperAdmin(),
        getRolePermissionsMap(),
        getEffectivePermissionsForUser(req.dbUser!),
      ]);
      res.json({
        user: req.dbUser,
        superAdminExists,
        installCodeRequired: Boolean(process.env.INSTALL_CODE),
        rolePermissions,
        myPermissions,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Erreur serveur.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/auth/claim-super-admin', requireAuth, async (req: AuthRequest, res) => {
    const phone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const installCode =
      typeof req.body?.installCode === 'string' ? req.body.installCode : undefined;
    try {
      const updated = await claimInitialSuperAdminForGoogleUser(
        req.dbUser!,
        phone,
        password,
        installCode
      );
      res.json({ user: updated });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Action impossible.';
      res.status(403).json({ error: message });
    }
  });

  app.post('/api/auth/change-password', requireAuth, async (req: AuthRequest, res) => {
    const currentPassword =
      typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword =
      typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    try {
      await changeOwnPassword(req.dbUser!, currentPassword, newPassword);
      res.json({ ok: true });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Action impossible.';
      res.status(400).json({ error: message });
    }
  });

  app.get('/api/apartments', requireAuth, async (req: AuthRequest, res) => {
    try {
      const list = await getApartmentsForUser(req.dbUser!);
      res.json({ apartments: list });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Erreur chargement appartements.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/apartments', requireAuth, async (req: AuthRequest, res) => {
    try {
      const saved = await upsertApartmentByNumero(req.dbUser!, req.body || {});
      res.json({ apartment: saved });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Enregistrement impossible.';
      const status =
        message.startsWith('Accès refusé') || message.startsWith('Règle anti-fraude')
          ? 403
          : 400;
      res.status(status).json({ error: message });
    }
  });

  app.patch('/api/apartments/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Identifiant invalide.' });
    }
    try {
      const updated = await updateApartmentMetadata(req.dbUser!, id, req.body || {});
      res.json({ apartment: updated });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Modification impossible.';
      const status = message.startsWith('Accès refusé') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.delete('/api/apartments/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Identifiant invalide.' });
    }
    try {
      await deleteApartmentLot(req.dbUser!, id);
      res.json({ ok: true });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Suppression impossible.';
      const status = message.startsWith('Seul') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/apartments/:id/occupation', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Identifiant invalide.' });
    }
    const { statutOccupation, poids } = req.body || {};
    if (statutOccupation !== 'occupe' && statutOccupation !== 'non_occupe') {
      return res.status(400).json({ error: "Statut d'occupation invalide." });
    }
    try {
      const updated = await updateOccupationStatus(
        req.dbUser!,
        id,
        statutOccupation,
        typeof poids === 'number' ? poids : undefined
      );
      res.json({ apartment: updated });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Mise à jour impossible.';
      const status =
        message.startsWith('Accès') || message.startsWith('Règle anti-fraude')
          ? 403
          : 400;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/apartments/:id/payment', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Identifiant invalide.' });
    }
    const compte =
      req.body?.compte === 'appels_fonds'
        ? 'appels_fonds'
        : req.body?.compte === 'electricite'
          ? 'electricite'
          : null;
    if (!compte) {
      return res.status(400).json({ error: 'Compte d’imputation invalide.' });
    }
    const montant = typeof req.body?.montant === 'string' ? req.body.montant : '';
    const referenceRecu =
      typeof req.body?.referenceRecu === 'string' ? req.body.referenceRecu : '';

    try {
      const updated = await recordApartmentCashPayment(req.dbUser!, id, {
        compte,
        montant,
        referenceRecu,
      });
      res.json({ apartment: updated });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Encaissement impossible.';
      const status =
        message.startsWith('Accès') || message.startsWith('Règle anti-fraude')
          ? 403
          : 400;
      res.status(status).json({ error: message });
    }
  });

  app.post(
    '/api/apartments/:id/starting-balances',
    requireAuth,
    async (req: AuthRequest, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Identifiant invalide.' });
      }
      const soldeDepartElectricite =
        typeof req.body?.soldeDepartElectricite === 'string'
          ? req.body.soldeDepartElectricite
          : '0';
      const soldeDepartAppelsFonds =
        typeof req.body?.soldeDepartAppelsFonds === 'string'
          ? req.body.soldeDepartAppelsFonds
          : '0';
      try {
        const updated = await setApartmentStartingBalances(req.dbUser!, id, {
          soldeDepartElectricite,
          soldeDepartAppelsFonds,
        });
        res.json({ apartment: updated });
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : 'Enregistrement impossible.';
        const status =
          message.startsWith('Accès') || message.startsWith('Règle anti-fraude')
            ? 403
            : 400;
        res.status(status).json({ error: message });
      }
    }
  );

  app.get('/api/treasury', requireAuth, async (req: AuthRequest, res) => {
    try {
      const treasury = await getResidenceTreasury(req.dbUser!);
      res.json({ treasury });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Synthèse indisponible.';
      const status = message.startsWith('Accès') ? 403 : 500;
      res.status(status).json({ error: message });
    }
  });

  app.put(
    '/api/treasury/starting-cash',
    requireAuth,
    async (req: AuthRequest, res) => {
      const caisseDepart =
        typeof req.body?.caisseDepart === 'string' ? req.body.caisseDepart : '0';
      const dateInitialisation =
        typeof req.body?.dateInitialisation === 'string'
          ? req.body.dateInitialisation
          : '';
      const notes = typeof req.body?.notes === 'string' ? req.body.notes : '';
      try {
        const treasury = await updateResidenceStartingCash(req.dbUser!, {
          caisseDepart,
          dateInitialisation,
          notes,
        });
        res.json({ treasury });
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : 'Enregistrement impossible.';
        const status = message.startsWith('Accès') ? 403 : 400;
        res.status(status).json({ error: message });
      }
    }
  );

  app.post('/api/apartments/:id/initial-index', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Identifiant invalide.' });
    }
    const rawIndex = typeof req.body?.indexDepart === 'string' ? req.body.indexDepart : '';
    try {
      const updated = await setInitialIndex(req.dbUser!, id, rawIndex);
      res.json({ apartment: updated });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Enregistrement impossible.';
      const status = message.startsWith('Seul le super_admin') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.post(
    '/api/apartments/:id/validate-initial-index',
    requireAuth,
    async (req: AuthRequest, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Identifiant invalide.' });
      }
      try {
        const updated = await validateInitialIndexBySecondAdmin(req.dbUser!, id);
        res.json({ apartment: updated });
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : 'Validation impossible.';
        res.status(403).json({ error: message });
      }
    }
  );

  app.post(
    '/api/apartments/:id/respond-initial-index',
    requireAuth,
    async (req: AuthRequest, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Identifiant invalide.' });
      }
      const { decision, motif } = req.body || {};
      if (decision !== 'confirme' && decision !== 'conteste') {
        return res.status(400).json({ error: 'Décision invalide.' });
      }
      try {
        const updated = await respondInitialIndexByOccupant(
          req.dbUser!,
          id,
          decision,
          typeof motif === 'string' ? motif : ''
        );
        res.json({ apartment: updated });
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : 'Enregistrement impossible.';
        res.status(403).json({ error: message });
      }
    }
  );

  app.post('/api/apartments/reconfigure-blocs', requireAuth, async (req: AuthRequest, res) => {
    const rawBlocs = Array.isArray(req.body?.blocs) ? req.body.blocs : null;
    if (!rawBlocs) {
      return res.status(400).json({
        error: 'Format attendu : liste des blocs (A, B, C) avec nombre et numéro de départ.',
      });
    }

    const blocs: BlocConfigInput[] = rawBlocs.map((item: Record<string, unknown>) => ({
      bloc: item?.bloc === 'A' || item?.bloc === 'B' || item?.bloc === 'C' ? item.bloc : 'A',
      count: Number(item?.count),
      startNumero: Number(item?.startNumero),
    }));

    try {
      await reconfigureBlocsDistribution(req.dbUser!, blocs);
      const list = await getApartmentsForUser(req.dbUser!);
      res.json({ apartments: list });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Réorganisation impossible.';
      const status = message.startsWith('Seul') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/users', requireAuth, async (req: AuthRequest, res) => {
    const role = req.dbUser!.role;
    if (role === 'occupant') {
      return res.status(403).json({ error: 'Accès réservé aux responsables.' });
    }
    try {
      const list = await getAllUsersForAdmin();
      res.json({ users: list });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Erreur chargement comptes.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/users/staff', requireAuth, async (req: AuthRequest, res) => {
    const phone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const displayName =
      typeof req.body?.displayName === 'string' ? req.body.displayName : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const rawRole = typeof req.body?.role === 'string' ? req.body.role : 'admin';
    const role = STAFF_CREATABLE_ROLES.includes(
      rawRole as (typeof STAFF_CREATABLE_ROLES)[number]
    )
      ? (rawRole as (typeof STAFF_CREATABLE_ROLES)[number])
      : 'admin';
    const blocReferent =
      req.body?.blocReferent === 'A' ||
      req.body?.blocReferent === 'B' ||
      req.body?.blocReferent === 'C'
        ? req.body.blocReferent
        : null;
    const apartmentId =
      typeof req.body?.apartmentId === 'number' ? req.body.apartmentId : null;

    try {
      const created = await createStaffAccount(req.dbUser!, {
        phone,
        displayName,
        password,
        role,
        blocReferent,
        apartmentId,
      });
      res.json({ user: created });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Création impossible.';
      const status = message.startsWith('Seul') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/users/assign-apartment', requireAuth, async (req: AuthRequest, res) => {
    const apartmentId = Number(req.body?.apartmentId);
    if (!Number.isInteger(apartmentId) || apartmentId <= 0) {
      return res.status(400).json({ error: 'Veuillez sélectionner un appartement.' });
    }
    const role = typeof req.body?.role === 'string' ? req.body.role : '';
    const blocReferent =
      req.body?.blocReferent === 'A' ||
      req.body?.blocReferent === 'B' ||
      req.body?.blocReferent === 'C'
        ? req.body.blocReferent
        : null;

    try {
      const updated = await assignApartmentRole(req.dbUser!, {
        apartmentId,
        role,
        blocReferent,
      });
      res.json({ user: updated });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Attribution impossible.';
      const status = message.startsWith('Seul') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/users/:id/reset-password', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Identifiant utilisateur invalide.' });
    }
    const newPassword =
      typeof req.body?.newPassword === 'string' ? req.body.newPassword : undefined;
    try {
      await resetUserPassword(req.dbUser!, id, newPassword);
      res.json({ ok: true });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Réinitialisation impossible.';
      const status = message.startsWith('Seul') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.patch('/api/users/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Identifiant utilisateur invalide.' });
    }
    try {
      const updated = await updateUserAssignment(req.dbUser!, id, req.body || {});
      res.json({ user: updated });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Mise à jour impossible.';
      res.status(403).json({ error: message });
    }
  });

  app.get('/api/role-permissions', requireAuth, async (_req: AuthRequest, res) => {
    try {
      const rolePermissions = await getRolePermissionsMap();
      res.json({ rolePermissions });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Erreur chargement droits des profils.';
      res.status(500).json({ error: message });
    }
  });

  app.put('/api/role-permissions/:role', requireAuth, async (req: AuthRequest, res) => {
    const targetRole = req.params.role;
    try {
      const rolePermissions = await updateProfilePermissions(
        req.dbUser!,
        targetRole,
        req.body || {}
      );
      res.json({ rolePermissions });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Mise à jour des droits impossible.';
      const status = message.startsWith('Seul') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/role-permissions/reset', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rolePermissions = await resetAllRolePermissions(req.dbUser!);
      res.json({ rolePermissions });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Réinitialisation impossible.';
      const status = message.startsWith('Seul') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/audit-logs', requireAuth, async (req: AuthRequest, res) => {
    try {
      const effectivePerms = await getEffectivePermissionsForUser(req.dbUser!);
      if (!effectivePerms.canViewJournal) {
        return res.status(403).json({
          error: 'Votre profil n’autorise pas la consultation du journal.',
        });
      }
      const logs = await getRecentAuditLogs();
      res.json({ logs });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Erreur chargement journal.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/source-meters', requireAuth, async (_req: AuthRequest, res) => {
    try {
      const overview = await getSourceMetersOverview();
      res.json(overview);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Erreur chargement compteurs sources.';
      res.status(500).json({ error: message });
    }
  });

  app.put('/api/source-meters/:slot', requireAuth, async (req: AuthRequest, res) => {
    const slotNum = Number(req.params.slot);
    if (slotNum !== 1 && slotNum !== 2) {
      return res.status(400).json({ error: 'Emplacement compteur invalide (1 ou 2).' });
    }
    const numeroCompteur =
      typeof req.body?.numeroCompteur === 'string' ? req.body.numeroCompteur : '';
    const libelle = typeof req.body?.libelle === 'string' ? req.body.libelle : '';
    const indexDepart =
      typeof req.body?.indexDepart === 'string' ? req.body.indexDepart : '';
    const soldeDepart =
      typeof req.body?.soldeDepart === 'string' ? req.body.soldeDepart : '0';
    try {
      const meter = await upsertSourceMeterConfig(req.dbUser!, slotNum, {
        numeroCompteur,
        libelle,
        indexDepart,
        soldeDepart,
      });
      res.json({ meter });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Configuration impossible.';
      const status = message.startsWith('Accès refusé') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/source-readings', requireAuth, async (req: AuthRequest, res) => {
    try {
      const reading = await upsertSourceReading(req.dbUser!, {
        id: typeof req.body?.id === 'number' ? req.body.id : undefined,
        meterId: Number(req.body?.meterId),
        annee: Number(req.body?.annee),
        trimestre: Number(req.body?.trimestre),
        ancienIndex: typeof req.body?.ancienIndex === 'string' ? req.body.ancienIndex : '0',
        nouveauIndex: typeof req.body?.nouveauIndex === 'string' ? req.body.nouveauIndex : '0',
        montantFacture:
          typeof req.body?.montantFacture === 'string' ? req.body.montantFacture : '0',
        montantRecupere:
          typeof req.body?.montantRecupere === 'string' ? req.body.montantRecupere : '0',
        dateReleve: typeof req.body?.dateReleve === 'string' ? req.body.dateReleve : '',
        prochainReleve:
          typeof req.body?.prochainReleve === 'string' ? req.body.prochainReleve : '',
        estPaye: Boolean(req.body?.estPaye),
        datePaiement:
          typeof req.body?.datePaiement === 'string' ? req.body.datePaiement : '',
        photoFacture:
          typeof req.body?.photoFacture === 'string' ? req.body.photoFacture : '',
        photoQuittance:
          typeof req.body?.photoQuittance === 'string' ? req.body.photoQuittance : '',
        notes: typeof req.body?.notes === 'string' ? req.body.notes : '',
      });
      res.json({ reading });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Enregistrement impossible.';
      const status = message.startsWith('Accès refusé') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.delete('/api/source-readings/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Identifiant invalide.' });
    }
    try {
      await deleteSourceReading(req.dbUser!, id);
      res.json({ ok: true });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Suppression impossible.';
      const status = message.startsWith('Seul') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/source-readings/analyze-photo', requireAuth, async (req: AuthRequest, res) => {
    if (req.dbUser!.role === 'occupant') {
      return res.status(403).json({ error: 'Accès réservé aux responsables.' });
    }
    const imageDataUrl =
      typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl : '';
    const docType = req.body?.docType === 'quittance' ? 'quittance' : 'facture';
    try {
      const extracted = await analyzeSourceMeterPhoto(imageDataUrl, docType);
      res.json({ extracted });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Lecture automatique impossible.';
      res.status(400).json({ error: message });
    }
  });

  // Facturation trimestrielle, report automatique d'index et répartition des lieux communs
  app.get('/api/billing/overview', requireAuth, async (req: AuthRequest, res) => {
    const rawQuarterId = req.query?.quarterId;
    const quarterId =
      typeof rawQuarterId === 'string' && /^\d+$/.test(rawQuarterId)
        ? Number(rawQuarterId)
        : undefined;
    try {
      const overview = await getBillingOverview(req.dbUser!, quarterId);
      res.json(overview);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Erreur chargement facturation.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/billing/quarters', requireAuth, async (req: AuthRequest, res) => {
    const annee = Number(req.body?.annee);
    const trimestre = Number(req.body?.trimestre);
    const repartitionCommuns =
      req.body?.repartitionCommuns === 'tous' ? 'tous' : 'occupes';
    const tauxCommunsNonOccupe =
      typeof req.body?.tauxCommunsNonOccupe === 'number'
        ? req.body.tauxCommunsNonOccupe
        : undefined;
    try {
      const overview = await openOrEnsureBillingQuarter(req.dbUser!, {
        annee,
        trimestre,
        repartitionCommuns,
        tauxCommunsNonOccupe,
      });
      res.json(overview);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Ouverture impossible.';
      const status = message.startsWith('Accès refusé') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.patch('/api/billing/quarters/:id/settings', requireAuth, async (req: AuthRequest, res) => {
    const quarterId = Number(req.params.id);
    if (!Number.isInteger(quarterId) || quarterId <= 0) {
      return res.status(400).json({ error: 'Identifiant trimestre invalide.' });
    }
    const repartitionCommuns =
      req.body?.repartitionCommuns === 'tous' ? 'tous' : 'occupes';
    const tauxCommunsNonOccupe =
      typeof req.body?.tauxCommunsNonOccupe === 'number'
        ? req.body.tauxCommunsNonOccupe
        : undefined;
    try {
      const overview = await updateBillingQuarterSettings(
        req.dbUser!,
        quarterId,
        {
          repartitionCommuns,
          tauxCommunsNonOccupe,
        }
      );
      res.json(overview);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Modification impossible.';
      const status = message.startsWith('Accès refusé') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/billing/quarters/:id/readings', requireAuth, async (req: AuthRequest, res) => {
    const quarterId = Number(req.params.id);
    if (!Number.isInteger(quarterId) || quarterId <= 0) {
      return res.status(400).json({ error: 'Identifiant trimestre invalide.' });
    }
    const rawEntries = Array.isArray(req.body?.entries)
      ? req.body.entries
      : [
          {
            apartmentId: req.body?.apartmentId,
            nouveauIndex: req.body?.nouveauIndex,
            ancienIndex: req.body?.ancienIndex,
          },
        ];
    const entries = rawEntries.map((item: Record<string, unknown>) => ({
      apartmentId: Number(item?.apartmentId),
      nouveauIndex:
        typeof item?.nouveauIndex === 'string' ? item.nouveauIndex : '',
      ancienIndex:
        typeof item?.ancienIndex === 'string' ? item.ancienIndex : undefined,
    }));

    try {
      const overview = await saveApartmentQuarterReadings(
        req.dbUser!,
        quarterId,
        entries
      );
      res.json(overview);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Enregistrement impossible.';
      const status = message.startsWith('Accès refusé') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/billing/quarters/:id/finalize', requireAuth, async (req: AuthRequest, res) => {
    const quarterId = Number(req.params.id);
    if (!Number.isInteger(quarterId) || quarterId <= 0) {
      return res.status(400).json({ error: 'Identifiant trimestre invalide.' });
    }
    try {
      const overview = await finalizeBillingQuarter(req.dbUser!, quarterId);
      res.json(overview);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Validation impossible.';
      const status = message.startsWith('Accès refusé') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
