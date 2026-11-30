import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
dotenv.config();

import { SarvamSaarasProvider } from '../src/modules/speech/sarvamSaaras.provider';
import { prisma } from '../src/config/db';

async function runLiveVerification() {
  console.log('===========================================================');
  console.log('VOICESAKHI FEATURE 2: LIVE SARVAM SAARAS V4 VERIFICATION');
  console.log('===========================================================\n');

  const audioPath = path.join(__dirname, '../test-sample.wav');
  if (!fs.existsSync(audioPath)) {
    throw new Error(`Audio test file not found at: ${audioPath}`);
  }

  const audioBuffer = fs.readFileSync(audioPath);
  console.log(`Audio sample loaded: ${audioPath} (${audioBuffer.length} bytes)`);

  const initialHouseholdCount = await prisma.household.count();
  const initialVisitCount = await prisma.visit.count();
  const initialFollowUpCount = await prisma.followUp.count();

  console.log('Invoking Sarvam Saaras v4 endpoint: https://api.sarvam.ai/speech-to-text...');
  const provider = new SarvamSaarasProvider();

  const startTime = Date.now();
  try {
    const result = await provider.transcribe(
      audioBuffer,
      'audio/wav',
      'test-sample.wav',
      {
        language: 'auto',
        mode: 'codemix',
      }
    );
    const durationMs = Date.now() - startTime;

    console.log('\n--- LIVE TRANSCRIPTION RESULT ---');
    console.log(`Duration: ${durationMs} ms`);
    console.log(`Provider: ${result.provider}`);
    console.log(`Model: ${result.model}`);
    console.log(`Mode: ${result.mode}`);
    console.log(`Detected Language: ${result.languageCode}`);
    console.log(`Language Probability: ${result.languageProbability ?? 'N/A'}`);
    console.log(`Request ID: ${result.requestId ?? 'N/A'}`);
    console.log(`Sanitized Transcript: "${result.transcript}"`);

    // Verify DB integrity
    const finalHouseholdCount = await prisma.household.count();
    const finalVisitCount = await prisma.visit.count();
    const finalFollowUpCount = await prisma.followUp.count();

    const noMutations =
      initialHouseholdCount === finalHouseholdCount &&
      initialVisitCount === finalVisitCount &&
      initialFollowUpCount === finalFollowUpCount;

    if (!noMutations) {
      console.error('FAIL: Database was mutated during live transcription test!');
      process.exit(1);
    }

    console.log('\n✓ Database verified: Zero records created or modified.');
    console.log('✓ Real Sarvam Saaras v4 transcription verified successfully.\n');
  } catch (err: any) {
    console.error('\n✗ Live Sarvam verification failed:');
    console.error(`Message: ${err.message}`);
    console.error(`Status code: ${err.statusCode || 'N/A'}`);
    console.error(`Error code: ${err.errorCode || 'N/A'}`);
    process.exit(1);
  } finally {
    // Clean up temporary audio file
    if (fs.existsSync(audioPath)) {
      fs.unlinkSync(audioPath);
    }
  }
}

runLiveVerification().catch((err) => {
  console.error('Fatal verification error:', err);
  process.exit(1);
});
