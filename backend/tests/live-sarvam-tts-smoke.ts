process.env.NODE_ENV = 'development';
process.env.SARVAM_AI_TESTING_MODE = 'false'; // Engage single controlled live call

import fs from 'fs';
import path from 'path';
import { env } from '../src/config/env';
import { SarvamBulbulProvider } from '../src/modules/speech/tts/sarvamBulbul.provider';
import { sarvamBudgetTracker } from '../src/modules/orchestrator/sarvamLlm/sarvamLlmAdapter';

async function runLiveSmokeTest() {
  console.log('===========================================================');
  console.log('VOICESAKHI: CONTROLLED LIVE SARVAM BULBUL TTS SMOKE TEST');
  console.log('===========================================================\n');

  const testText = 'నమస్కారం లక్ష్మి గారు. ఈ రోజు మీరు నమోదు చేసిన household visit వివరాలు విజయవంతంగా సేవ్ అయ్యాయి. Thank you.';
  const languageCode = 'te-IN';
  const speaker = 'shubh_enhi_ads';

  console.log('Target Configuration:');
  console.log(`- Model: bulbul:v4-flash`);
  console.log(`- Endpoint: https://api.sarvam.ai/text-to-speech/stream`);
  console.log(`- Language: ${languageCode}`);
  console.log(`- Speaker: ${speaker}`);
  console.log(`- Text (${testText.length} chars): "${testText}"\n`);

  const initialBudget = sarvamBudgetTracker.getState();
  console.log(`Initial Budget State: Spent: ₹${initialBudget.currentSpentINR.toFixed(4)} / ₹${initialBudget.maxBudgetINR.toFixed(2)} (Calls: ${initialBudget.totalCalls})\n`);

  if (!env.SARVAM_API_KEY || env.SARVAM_API_KEY.trim() === '') {
    throw new Error('SARVAM_API_KEY is not configured in backend/.env');
  }

  const provider = new SarvamBulbulProvider();

  console.log('Dispatching EXACTLY ONE live streaming request to Sarvam Bulbul API...');
  const startTime = Date.now();

  const stream = await provider.synthesize(testText, languageCode, {
    speaker,
    pace: 1.0,
  });

  // Collect raw stream chunks
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const totalAudioBuffer = Buffer.concat(chunks);
  const durationMs = Date.now() - startTime;

  console.log(`\nResponse received in ${durationMs}ms`);
  console.log(`Total MP3 Audio Size: ${totalAudioBuffer.length} bytes`);

  // Verify MP3 header (0xFF 0xFB or standard ID3/MPEG frame)
  const isMp3 = totalAudioBuffer.length > 4 && totalAudioBuffer[0] === 0xff;
  console.log(`MP3 Frame Signature Valid: ${isMp3 ? 'YES (0xFF sync frame)' : 'NO'}`);

  // Save sample to disk for audit
  const outDir = path.join(__dirname, '../../scratch');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  const samplePath = path.join(outDir, 'live-tts-sample.mp3');
  fs.writeFileSync(samplePath, totalAudioBuffer);
  console.log(`Saved audio sample to: ${samplePath}`);

  const finalBudget = sarvamBudgetTracker.getState();
  console.log(`\nFinal Budget State: Spent: ₹${finalBudget.currentSpentINR.toFixed(4)} / ₹${finalBudget.maxBudgetINR.toFixed(2)} (Total Calls: ${finalBudget.totalCalls})`);
  console.log('===========================================================');
  console.log('CONTROLLED LIVE SMOKE TEST COMPLETE');
  console.log('===========================================================');
}

if (process.argv.includes('--execute')) {
  runLiveSmokeTest().catch((err) => {
    console.error('Smoke test failed:', err);
    process.exit(1);
  });
} else {
  console.log('Prepared backend/tests/live-sarvam-tts-smoke.ts. Pass --execute to run.');
}
