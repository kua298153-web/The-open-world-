import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/analyze', async (req, res) => {
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured in the server environment. Configure it in Settings > Secrets to enable AI telemetry critique.',
      });
      return;
    }

    const { experimentName, config, latestTelemetry, recentHistorySummary } = req.body ?? {};
    if (!experimentName || !latestTelemetry) {
      res.status(400).json({ error: 'Missing experiment telemetry payload.' });
      return;
    }

    try {
      const prompt = [
        `Analyze this live 3D scientific simulation run from Reality Engine.`,
        `Experiment: ${experimentName}`,
        `Config: ${JSON.stringify(config)}`,
        `Latest SI Telemetry: ${JSON.stringify(latestTelemetry)}`,
        `Recent History Summary: ${JSON.stringify(recentHistorySummary)}`,
        `Provide: (1) Numerical stability & energy conservation assessment, (2) Physical interpretation of observed state (momentum, temperature/pressure, orbital or rigid dynamics), and (3) One concrete parameter adjustment to test next.`,
      ].join('\n\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction:
          'You are a computational physicist reviewing real-time SI simulation telemetry. Be concise, quantitative, and clearly distinguish numerical discretization artifacts from true physical phenomena.',
        input: prompt,
        generation_config: { thinking_level: 'high' },
        store: false,
      });

      const thoughts: string[] = [];
      let fullText = '';
      for (const step of interaction.steps ?? []) {
        if (step.type === 'thought' && Array.isArray(step.summary)) {
          const text = step.summary
            .filter((c) => c.type === 'text')
            .map((c) => c.text)
            .join('');
          if (text) thoughts.push(text);
        } else if (step.type === 'model_output' && Array.isArray(step.content)) {
          const text = step.content
            .filter((c) => c.type === 'text')
            .map((c) => c.text)
            .join('');
          if (text) fullText += text;
        }
      }

      res.json({
        analysis: fullText || interaction.output_text || '',
        thoughts: thoughts.join('\n\n'),
        model: 'gemini-4-hydrogen',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(502).json({ error: `Gemini API request failed: ${message}` });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Reality Engine server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
