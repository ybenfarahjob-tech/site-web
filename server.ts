import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import multer from 'multer';
import mammoth from 'mammoth';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { createServer as createViteServer } from 'vite';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import { extractPhoneCandidatesFromText } from './src/lib/phone.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Initialize Firebase Admin strictly for verifyIdToken() (requires zero IAM)
const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentification requise pour analyser un document.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Jeton d’authentification manquant.' });
    return;
  }
  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
  } catch (err) {
    console.error('Échec de vérification du jeton Firebase:', err);
    res.status(401).json({ error: 'Session expirée ou invalide. Veuillez vous reconnecter.' });
  }
};

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 Mo max
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
});

function isPdfBuffer(buffer: Buffer): boolean {
  if (buffer.length < 5) return false;
  return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

function isZipDocxBuffer(buffer: Buffer): boolean {
  if (buffer.length < 4) return false;
  return (
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07) &&
    (buffer[3] === 0x04 || buffer[3] === 0x06 || buffer[3] === 0x08)
  );
}

async function extractTextFromPdf(buffer: Buffer): Promise<string> {
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
  });
  const pdf = await loadingTask.promise;
  const maxPages = Math.min(pdf.numPages, 100);
  const chunks: string[] = [];

  for (let pageNum = 1; pageNum <= maxPages; pageNum += 1) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item) => ('str' in item && typeof item.str === 'string' ? item.str : ''))
      .join(' ');
    chunks.push(pageText);
  }

  return chunks.join('\n');
}

async function extractTextFromDocx(buffer: Buffer): Promise<string> {
  const result = await mammoth.extractRawText({ buffer });
  return result.value || '';
}

function sanitizeDisplayFileName(originalName: string): string {
  const base = path.basename(originalName || 'document');
  return base.replace(/[\u0000-\u001F\u007F<>:"/\\|?*]/g, '_').trim().slice(0, 120) || 'document';
}

async function bootstrap() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.post(
    '/api/extract',
    requireAuth,
    (req, res, next) => {
      upload.single('file')(req, res, (err: unknown) => {
        if (err) {
          if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
            res.status(413).json({ error: 'Le fichier dépasse la taille maximale autorisée (10 Mo).' });
            return;
          }
          res.status(400).json({ error: 'Fichier invalide ou impossible à réceptionner.' });
          return;
        }
        next();
      });
    },
    async (req: AuthRequest, res: Response) => {
      const file = req.file;
      if (!file || !file.buffer || file.buffer.length === 0) {
        res.status(400).json({ error: 'Aucun fichier PDF ou Word (.docx) n’a été transmis.' });
        return;
      }

      const rawCountry = typeof req.body?.defaultCountry === 'string' ? req.body.defaultCountry.toUpperCase() : 'FR';
      const defaultCountry = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : 'FR';
      const safeFileName = sanitizeDisplayFileName(file.originalname);
      const ext = path.extname(safeFileName).toLowerCase();

      if (ext !== '.pdf' && ext !== '.docx') {
        res.status(415).json({ error: 'Format non pris en charge. Importez un fichier .pdf ou .docx.' });
        return;
      }

      try {
        let extractedText = '';
        let fileType: 'PDF' | 'Word';

        if (ext === '.pdf') {
          if (!isPdfBuffer(file.buffer)) {
            res.status(415).json({ error: 'Le contenu du fichier ne correspond pas à un document PDF valide.' });
            return;
          }
          fileType = 'PDF';
          extractedText = await extractTextFromPdf(file.buffer);
        } else {
          if (!isZipDocxBuffer(file.buffer)) {
            res.status(415).json({ error: 'Le contenu du fichier ne correspond pas à un document Word (.docx) valide.' });
            return;
          }
          fileType = 'Word';
          extractedText = await extractTextFromDocx(file.buffer);
        }

        const candidates = extractPhoneCandidatesFromText(extractedText, defaultCountry);

        res.json({
          fileName: safeFileName,
          fileType,
          extractedCount: candidates.length,
          candidates,
          privacyNotice:
            'Aucun genre n’a été inféré automatiquement à partir des numéros extraits. Le fichier n’a pas été conservé sur le serveur.',
        });
      } catch (err) {
        console.error('Erreur lors de l’extraction documentaire:', err);
        res.status(422).json({
          error:
            'Impossible de lire le texte de ce document. Vérifiez qu’il n’est pas protégé par mot de passe ou scanné sous forme d’image.',
        });
      }
    }
  );

  // Mount Vite middleware in development, static assets in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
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

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Serveur démarré sur http://0.0.0.0:${port}`);
  });
}

bootstrap().catch((err) => {
  console.error('Échec du démarrage du serveur:', err);
  process.exit(1);
});
