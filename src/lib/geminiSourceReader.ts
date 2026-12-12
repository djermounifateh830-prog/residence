import { GoogleGenAI, Type } from '@google/genai';

export interface ExtractedSourceDoc {
  numeroCompteur: string;
  ancienIndex: string;
  nouveauIndex: string;
  montantFacture: string;
  dateReleve: string;
  prochainReleve: string;
  annee: number | null;
  trimestre: number | null;
  estPaye: boolean;
  datePaiement: string;
}

const DATA_URL_PARTS = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i;

export async function analyzeSourceMeterPhoto(
  imageDataUrl: string,
  docType: 'facture' | 'quittance'
): Promise<ExtractedSourceDoc> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'Lecture automatique indisponible : configurez la clé Gemini dans Settings > Secrets.'
    );
  }

  const match = imageDataUrl.trim().match(DATA_URL_PARTS);
  if (!match) {
    throw new Error('Image invalide pour la lecture automatique.');
  }

  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const base64Data = match[2];

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const prompt =
    docType === 'quittance'
      ? `Analyse cette photo de quittance ou reçu de paiement d'électricité (Algérie / Sonelgaz). Extrais les informations visibles au format JSON. Si une valeur est absente ou illisible, laisse une chaîne vide "" (ou null pour annee/trimestre). Pour les dates, utilise AAAA-MM-JJ. Pour montantFacture, donne uniquement le montant total payé en dinars avec point décimal (ex: "18450.00").`
      : `Analyse cette photo de facture d'électricité (Algérie / Sonelgaz) ou de compteur électrique. Extrais les informations visibles au format JSON : numéro de compteur (numeroCompteur), ancien index, nouveau index, montant total TTC à payer (montantFacture en DA sans unité, point décimal), date de relevé (AAAA-MM-JJ), date du prochain relevé (AAAA-MM-JJ), année et trimestre (1 à 4). Si une information est absente ou illisible, laisse "" (ou null pour annee/trimestre).`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data: base64Data,
          },
        },
        { text: prompt },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          numeroCompteur: { type: Type.STRING },
          ancienIndex: { type: Type.STRING },
          nouveauIndex: { type: Type.STRING },
          montantFacture: { type: Type.STRING },
          dateReleve: { type: Type.STRING },
          prochainReleve: { type: Type.STRING },
          annee: { type: Type.INTEGER, nullable: true },
          trimestre: { type: Type.INTEGER, nullable: true },
          estPaye: { type: Type.BOOLEAN },
          datePaiement: { type: Type.STRING },
        },
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  const parsed = JSON.parse(text) as Partial<ExtractedSourceDoc>;

  const sanitizeNum = (val: unknown) =>
    typeof val === 'string'
      ? val.replace(/[^\d.,]/g, '').replace(',', '.')
      : '';

  return {
    numeroCompteur: typeof parsed.numeroCompteur === 'string' ? parsed.numeroCompteur.trim() : '',
    ancienIndex: sanitizeNum(parsed.ancienIndex),
    nouveauIndex: sanitizeNum(parsed.nouveauIndex),
    montantFacture: sanitizeNum(parsed.montantFacture),
    dateReleve:
      typeof parsed.dateReleve === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.dateReleve)
        ? parsed.dateReleve
        : '',
    prochainReleve:
      typeof parsed.prochainReleve === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.prochainReleve)
        ? parsed.prochainReleve
        : '',
    annee:
      typeof parsed.annee === 'number' && parsed.annee >= 2020 && parsed.annee <= 2100
        ? parsed.annee
        : null,
    trimestre:
      typeof parsed.trimestre === 'number' && parsed.trimestre >= 1 && parsed.trimestre <= 4
        ? parsed.trimestre
        : null,
    estPaye: Boolean(parsed.estPaye),
    datePaiement:
      typeof parsed.datePaiement === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.datePaiement)
        ? parsed.datePaiement
        : '',
  };
}
