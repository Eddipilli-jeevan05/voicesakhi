'use client';

import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { queryKeys } from '@/lib/queryKeys';
import {
  uploadAudioForTranscription,
  submitToOrchestrator,
  resetConversationSession,
  synthesizeSpeechAudio,
  TranscriptionData,
  OrchestratorProcessResponse,
} from '@/services/speech';
import { AudioReactiveVisualizer } from './AudioReactiveVisualizer';
import {
  MicIcon,
  StopCircleIcon,
  RotateCcwIcon,
  SendIcon,
  CheckCircleIcon,
  AlertCircleIcon,
  EditIcon,
  SparkleIcon,
  PlayIcon,
  PauseIcon,
  Volume2Icon,
} from '@/components/ui/icons';
import { fadeInUp } from '@/lib/motion';

type ConsoleState =
  | 'idle'
  | 'recording'
  | 'transcribing'
  | 'review'
  | 'orchestrating'
  | 'draft'
  | 'saving'
  | 'confirmed'
  | 'retrieved'
  | 'error';

export const VoiceConsole: React.FC = () => {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const token = session?.accessToken || null;

  const [state, setState] = useState<ConsoleState>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Multi-turn persistent conversation state
  const [conversationId, setConversationId] = useState<string | null>(null);

  // Recording audio state
  const [duration, setDuration] = useState<number>(0);
  const [audioStream, setAudioStream] = useState<MediaStream | null>(null);

  // References to preserve state across asynchronous event callbacks
  const streamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);

  // Transcription state
  const [transcription, setTranscription] = useState<TranscriptionData | null>(null);
  const [editedTranscript, setEditedTranscript] = useState<string>('');
  const [isEditing, setIsEditing] = useState<boolean>(false);

  // Orchestrator response state
  const [orchestratorResult, setOrchestratorResult] = useState<OrchestratorProcessResponse | null>(null);

  // ─── TTS Audio Playback state & refs (Prompt 3) ───
  const audioElementRef = useRef<HTMLAudioElement | null>(null);
  const [audioElement, setAudioElement] = useState<HTMLAudioElement | null>(null);
  const [isAudioLoading, setIsAudioLoading] = useState<boolean>(false);
  const [isAudioPlaying, setIsAudioPlaying] = useState<boolean>(false);
  const [isAudioPaused, setIsAudioPaused] = useState<boolean>(false);
  const [audioProgress, setAudioProgress] = useState<number>(0);
  const [audioCurrentTime, setAudioCurrentTime] = useState<number>(0);
  const [audioDuration, setAudioDuration] = useState<number>(0);
  const [autoplayBlocked, setAutoplayBlocked] = useState<boolean>(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const audioCacheRef = useRef<Map<string, string>>(new Map());
  const abortControllerRef = useRef<AbortController | null>(null);

  // Initialize Audio element and attach standard event listeners
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const audio = new Audio();
    audioElementRef.current = audio;
    setAudioElement(audio);

    const handleLoadedMetadata = () => {
      if (audio.duration && !isNaN(audio.duration) && audio.duration > 0) {
        setAudioDuration(audio.duration);
      }
    };

    const handleCanPlay = () => {
      if (audio.duration && !isNaN(audio.duration) && audio.duration > 0) {
        setAudioDuration(audio.duration);
      }
    };

    const handlePlay = () => {
      setIsAudioPlaying(true);
      setIsAudioPaused(false);
      setAutoplayBlocked(false);
      setAudioError(null);
    };

    const handlePause = () => {
      setIsAudioPlaying(false);
      setIsAudioPaused(true);
    };

    const handleEnded = () => {
      setIsAudioPlaying(false);
      setIsAudioPaused(false);
      setAudioProgress(100);
      setAudioCurrentTime(audio.duration || 0);
    };

    const handleTimeUpdate = () => {
      if (audio.duration && !isNaN(audio.duration) && audio.duration > 0) {
        setAudioCurrentTime(audio.currentTime);
        setAudioDuration(audio.duration);
        setAudioProgress((audio.currentTime / audio.duration) * 100);
      }
    };

    const handleError = () => {
      const mediaError = audio.error;
      let errDetail = 'Audio playback failed.';
      if (mediaError) {
        if (mediaError.code === 1) errDetail = 'Audio playback aborted.';
        else if (mediaError.code === 2) errDetail = 'Network error during audio playback.';
        else if (mediaError.code === 3) errDetail = `Audio decode error (${mediaError.message || 'corrupt or unplayable MP3 data'}).`;
        else if (mediaError.code === 4) errDetail = 'Audio format not supported by browser.';
      }
      setIsAudioPlaying(false);
      setIsAudioPaused(false);
      setIsAudioLoading(false);
      setAudioError(errDetail);
    };

    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('canplay', handleCanPlay);
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('error', handleError);

    return () => {
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('canplay', handleCanPlay);
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('error', handleError);
      audio.pause();
      // Revoke any cached blob object URLs to prevent memory leaks
      audioCacheRef.current.forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {}
      });
      audioCacheRef.current.clear();
    };
  }, []);

  // Safe audio playback terminator
  const stopAudioPlayback = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    if (audioElementRef.current) {
      audioElementRef.current.pause();
      audioElementRef.current.currentTime = 0;
    }
    setIsAudioPlaying(false);
    setIsAudioPaused(false);
    setIsAudioLoading(false);
    setAudioProgress(0);
    setAudioCurrentTime(0);
  };

  // Play spoken response through Sarvam Bulbul TTS
  const playSpokenResponse = async (textToSpeak: string, languageCode?: string) => {
    if (!textToSpeak || !textToSpeak.trim()) return;
    setAudioError(null);
    setAutoplayBlocked(false);

    const audio = audioElementRef.current;
    if (!audio) return;

    const resolvedLang =
      languageCode && languageCode !== 'unknown' && languageCode !== 'auto'
        ? languageCode
        : undefined;
    const cacheKey = `${resolvedLang || 'auto'}:::${textToSpeak.trim()}`;

    // Cache hit: replay instantly without network request
    const cachedUrl = audioCacheRef.current.get(cacheKey);
    if (cachedUrl) {
      audio.preload = 'auto';
      audio.src = cachedUrl;
      audio.currentTime = 0;
      audio.load();
      ensureAudioContext();
      try {
        await audio.play();
      } catch (err: any) {
        if (err.name === 'NotAllowedError') {
          setAutoplayBlocked(true);
        } else {
          setAudioError('Audio playback failed: ' + (err.message || 'Unknown error'));
        }
      }
      return;
    }

    // Abort any pending synthesis
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const abortController = new AbortController();
    abortControllerRef.current = abortController;
    setIsAudioLoading(true);

    try {
      const audioBlob = await synthesizeSpeechAudio(
        textToSpeak.trim(),
        resolvedLang,
        token,
        abortController.signal
      );

      const objectUrl = URL.createObjectURL(audioBlob);
      audioCacheRef.current.set(cacheKey, objectUrl);

      audio.preload = 'auto';
      audio.src = objectUrl;
      audio.currentTime = 0;
      audio.load();
      setIsAudioLoading(false);

      ensureAudioContext();

      try {
        await audio.play();
      } catch (playErr: any) {
        if (playErr.name === 'NotAllowedError') {
          setAutoplayBlocked(true);
        } else {
          setAudioError('Audio playback was blocked: ' + (playErr.message || 'Unknown error'));
        }
      }
    } catch (err: any) {
      if (err.name === 'AbortError') return;
      setIsAudioLoading(false);
      console.warn('TTS notice:', err);
      if (err.message?.includes('TTS_NOT_CONFIGURED')) {
        return;
      }
      setAudioError(err.message || 'Failed to synthesize speech.');
    }
  };

  // Cleanup tracks and timer on unmount
  useEffect(() => {
    return () => {
      stopTracks();
      stopAudioPlayback();
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  // Safe track terminator using streamRef to avoid stale closures
  const stopTracks = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
      streamRef.current = null;
    }
    setAudioStream(null);
  };

  // Synchronous AudioContext resume/creation during user gesture (click)
  const ensureAudioContext = (): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    try {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContextClass) return null;

      if (!audioContextRef.current || audioContextRef.current.state === 'closed') {
        audioContextRef.current = new AudioContextClass();
      }

      if (audioContextRef.current.state === 'suspended') {
        audioContextRef.current.resume().catch(() => {});
      }

      return audioContextRef.current;
    } catch {
      return null;
    }
  };

  // ─── 1. Start Microphone Recording ───
  const startRecording = async () => {
    // Stop any ongoing audio playback to prevent speaker/microphone collision
    stopAudioPlayback();
    setErrorMessage(null);
    setDuration(0);
    audioChunksRef.current = [];

    // 1. Resume AudioContext immediately within user click gesture
    ensureAudioContext();

    // 2. Check browser support for mediaDevices
    if (!navigator?.mediaDevices?.getUserMedia) {
      setState('error');
      setErrorMessage(
        window.isSecureContext === false
          ? 'Microphone recording requires a secure connection (HTTPS or localhost).'
          : 'Microphone access is not supported by this browser.'
      );
      return;
    }

    try {
      // 3. Request microphone stream with fallback for strict device constraints
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch (constraintErr: any) {
        if (
          constraintErr.name === 'OverconstrainedError' ||
          constraintErr.name === 'ConstraintNotSatisfiedError'
        ) {
          // Fallback to basic audio
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } else {
          throw constraintErr;
        }
      }

      // Store in ref and state
      streamRef.current = stream;
      setAudioStream(stream);

      // 4. Select supported recording MIME type
      const candidateMimes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/aac',
        'audio/wav',
      ];
      let selectedMime = '';
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported) {
        for (const mime of candidateMimes) {
          if (MediaRecorder.isTypeSupported(mime)) {
            selectedMime = mime;
            break;
          }
        }
      }

      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(
          stream,
          selectedMime ? { mimeType: selectedMime } : undefined
        );
      } catch {
        // Fallback without explicit mimeType if browser rejects constructor option
        recorder = new MediaRecorder(stream);
      }
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        stopTracks();
        const mimeType = recorder.mimeType || selectedMime || 'audio/webm';
        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });

        if (audioBlob.size === 0) {
          setState('error');
          setErrorMessage('No audio recorded. Please hold or tap the mic and speak.');
          return;
        }

        // Proceed to transcription
        await handleUpload(audioBlob);
      };

      // Slice recording chunks every 250ms
      recorder.start(250);
      setState('recording');

      // Start duration counter (capped at 30 seconds for Sarvam synchronous limit)
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = setInterval(() => {
        setDuration((prev) => {
          if (prev >= 29) {
            stopRecording();
            return 30;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err: any) {
      stopTracks();
      setState('error');
      console.error('Microphone recording error:', err);

      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setErrorMessage(
          'Microphone permission was denied. Please allow microphone access in your browser settings to speak.'
        );
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        setErrorMessage(
          'No microphone was detected on this device. Please connect a microphone and try again.'
        );
      } else if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
        setErrorMessage(
          'Your microphone is currently in use by another application. Please close other audio apps and try again.'
        );
      } else {
        setErrorMessage('Failed to start microphone: ' + (err.message || 'Unknown device error'));
      }
    }
  };

  // ─── 2. Stop Recording ───
  const stopRecording = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      setState('transcribing');
    }
  };

  // ─── 3. Cancel Recording ───
  const cancelRecording = () => {
    stopAudioPlayback();
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.onstop = null;
      mediaRecorderRef.current.stop();
    }
    stopTracks();
    audioChunksRef.current = [];
    setState('idle');
    setDuration(0);
  };

  // ─── 4. Upload Audio to Sarvam STT Backend ───
  const handleUpload = async (audioBlob: Blob) => {
    setState('transcribing');
    setErrorMessage(null);

    try {
      const response = await uploadAudioForTranscription(
        audioBlob,
        { language: 'auto', mode: 'codemix' },
        token
      );

      if (response?.success && response?.data) {
        setTranscription(response.data);
        setEditedTranscript(response.data.transcript);
        setState('review');
      } else {
        throw new Error('Transcription response format was invalid.');
      }
    } catch (err: any) {
      setState('error');
      setErrorMessage(
        err.message || 'Failed to transcribe audio. Please check internet connectivity and try again.'
      );
    }
  };

  // ─── 5. Submit Reviewed Transcript to Orchestrator ───
  const handleProcessOrchestrator = async (confirmed: boolean = false) => {
    if (!editedTranscript.trim()) return;

    if (confirmed) {
      setState('saving');
    } else {
      setState('orchestrating');
    }
    setErrorMessage(null);

    try {
      const overrideParams =
        confirmed && orchestratorResult?.data?.draft
          ? orchestratorResult.data.draft
          : undefined;

      const response = await submitToOrchestrator(
        editedTranscript.trim(),
        confirmed,
        overrideParams,
        token,
        conversationId
      );

      if (response?.data) {
        setOrchestratorResult(response.data);
        if (response.data.conversationId) {
          setConversationId(response.data.conversationId);
        }
        if (
          response.data.status === 'draft' ||
          response.data.status === 'confirmation_required' ||
          (response.data.actionPlan?.requiresConfirmation && !confirmed)
        ) {
          setState('draft');
        } else if (response.data.status === 'success') {
          const isRetrieval =
            response.data.intent?.startsWith('RETRIEVE_') ||
            response.data.intent === 'SEARCH_HOUSEHOLDS' ||
            response.data.actionPlan?.action === 'retrieve' ||
            response.data.actionPlan?.action === 'search';

          if (isRetrieval) {
            setState('retrieved');
          } else {
            setState('confirmed');
            // Invalidate queries so dashboard and domain lists refresh with committed data
            queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
            queryClient.invalidateQueries({ queryKey: queryKeys.visits.all });
            queryClient.invalidateQueries({ queryKey: queryKeys.followUps.all });
            queryClient.invalidateQueries({ queryKey: queryKeys.households.all });
          }
        } else if (response.data.status === 'clarification_needed') {
          setState('review');
        } else {
          setState('review');
        }

        // ─── Trigger Spoken Voice Response Playback (Prompt 3 Context-Aware Engine) ───
        const spokenText =
          response.data.spokenText ||
          response.data.voiceResponse?.te ||
          response.data.voiceResponse?.en ||
          response.data.message;
        if (spokenText) {
          playSpokenResponse(spokenText, transcription?.languageCode);
        }
      }
    } catch (err: any) {
      setState('error');
      setErrorMessage(
        err.message || 'Failed to process request with VoiceSakhi orchestrator.'
      );
    }
  };

  // ─── 6. Reset Console to Idle (Preserves conversation session) ───
  const handleReset = () => {
    stopAudioPlayback();
    cancelRecording();
    setTranscription(null);
    setEditedTranscript('');
    setIsEditing(false);
    setOrchestratorResult(null);
    setErrorMessage(null);
    setState('idle');
  };

  // ─── 7. Start New Conversation Session (Clears conversational context) ───
  const handleNewConversation = async () => {
    handleReset();
    setConversationId(null);
    try {
      if (token) {
        const res = await resetConversationSession(token);
        if (res?.data?.conversationId) {
          setConversationId(res.data.conversationId);
        }
      }
    } catch {
      setConversationId(null);
    }
  };

  // Format recording seconds to MM:SS
  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <motion.section
      variants={fadeInUp}
      initial="hidden"
      animate="visible"
      className="bg-canvas-card border border-canvas-border rounded-xl p-6 sm:p-10 flex flex-col items-center text-center shadow-xs relative overflow-hidden transition-all duration-200"
    >
      {/* ─── ACTIVE SESSION INDICATOR ─── */}
      {conversationId && (
        <div className="mb-4 inline-flex items-center gap-2 px-3 py-1 bg-forest-50 border border-forest-200 text-forest-800 rounded-full text-xs font-medium">
          <span className="w-2 h-2 rounded-full bg-forest-600 animate-pulse" />
          <span>Active Context Session</span>
          <button
            type="button"
            onClick={handleNewConversation}
            className="ml-1 text-forest-700 hover:text-forest-900 underline cursor-pointer text-xs font-semibold"
            title="Start a new conversation and clear active household context"
          >
            New Session
          </button>
        </div>
      )}

      {/* ─── A. VISUALIZER & MIC BUTTON ─── */}
      <div className="relative mb-6 w-36 h-36 mx-auto flex items-center justify-center">
        {/* Real-time Web Audio API Analyser Visualizer (Layer 0, non-blocking) */}
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-0">
          <AudioReactiveVisualizer
            audioStream={audioStream}
            audioContext={audioContextRef.current}
            audioElement={audioElement}
            isRecording={state === 'recording'}
            isPlaying={isAudioPlaying}
            size={144}
          />
        </div>

        {/* Central interactive mic button (Layer 10, clean pointer events) */}
        <div className="relative z-10 flex items-center justify-center">
          {isAudioPlaying ? (
            <motion.button
              type="button"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => audioElementRef.current?.pause()}
              aria-label="Pause voice playback"
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-sky-700 text-white flex items-center justify-center shadow-md animate-pulse focus:outline-hidden focus:ring-3 focus:ring-sky-400 cursor-pointer"
            >
              <PauseIcon size={30} />
            </motion.button>
          ) : (
            <>
              {state === 'idle' && (
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={startRecording}
                  aria-label="Start voice recording"
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-forest-800 text-white flex items-center justify-center shadow-md hover:bg-forest-900 transition-colors focus:outline-hidden focus:ring-3 focus:ring-forest-600 cursor-pointer"
                >
                  <MicIcon size={30} />
                </motion.button>
              )}

              {state === 'recording' && (
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={stopRecording}
                  aria-label="Stop recording"
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-earth-danger text-white flex items-center justify-center shadow-md animate-pulse focus:outline-hidden focus:ring-3 focus:ring-red-400 cursor-pointer"
                >
                  <StopCircleIcon size={32} />
                </motion.button>
              )}

              {(state === 'transcribing' || state === 'orchestrating' || state === 'saving') && (
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-forest-50 text-forest-800 flex items-center justify-center border-2 border-forest-600 border-t-transparent animate-spin" />
              )}

              {(state === 'review' || state === 'draft' || state === 'confirmed' || state === 'retrieved' || state === 'error') && (
                <button
                  type="button"
                  onClick={handleReset}
                  aria-label="Reset and record new speech"
                  className="w-14 h-14 rounded-full bg-forest-50 text-forest-800 flex items-center justify-center hover:bg-forest-100 transition-colors shadow-xs cursor-pointer"
                >
                  <RotateCcwIcon size={22} />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* ─── B. HEADINGS & STATUS TEXT ─── */}
      <AnimatePresence mode="wait">
        {state === 'idle' && (
          <motion.div
            key="idle-text"
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -5 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
          >
            <h2 className="text-xl sm:text-2xl font-medium tracking-tight text-earth-primary">
              How can I help?
            </h2>
            <p className="text-sm text-forest-700 mt-1">
              తెలుగు లేదా English లో మాట్లాడండి
            </p>
            <span className="inline-block mt-3 px-3 py-1 bg-forest-50 text-forest-800 text-xs font-medium rounded-full border border-forest-100">
              Tap mic to speak (up to 30s)
            </span>
          </motion.div>
        )}

        {state === 'recording' && (
          <motion.div
            key="recording-text"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="space-y-3"
          >
            <div className="flex items-center justify-center gap-2 text-earth-danger font-medium text-sm">
              <span className="w-2.5 h-2.5 rounded-full bg-earth-danger animate-ping" />
              <span>Recording: {formatTime(duration)} / 0:30</span>
            </div>
            <p className="text-xs text-earth-muted">
              Speak naturally. Tap the square button when finished.
            </p>
            <button
              type="button"
              onClick={cancelRecording}
              className="text-xs text-earth-muted hover:text-earth-primary underline transition-colors cursor-pointer"
            >
              Cancel recording
            </button>
          </motion.div>
        )}

        {state === 'transcribing' && (
          <motion.div
            key="transcribing-text"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="space-y-2"
          >
            <h3 className="text-base font-medium text-earth-primary flex items-center justify-center gap-2">
              <SparkleIcon size={16} className="text-forest-700 animate-spin" />
              Transcribing with Sarvam Saaras v4…
            </h3>
            <p className="text-xs text-earth-muted">
              Converting speech to text in real-time
            </p>
          </motion.div>
        )}

        {state === 'orchestrating' && (
          <motion.div
            key="orchestrating-text"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="space-y-2"
          >
            <h3 className="text-base font-medium text-earth-primary flex items-center justify-center gap-2">
              <SparkleIcon size={16} className="text-forest-700 animate-pulse" />
              Analyzing intent and routing…
            </h3>
            <p className="text-xs text-earth-muted">
              Matching household and validating fieldwork request
            </p>
          </motion.div>
        )}

        {state === 'saving' && (
          <motion.div
            key="saving-text"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="space-y-2"
          >
            <h3 className="text-base font-medium text-earth-primary">
              Saving confirmed record to Supabase…
            </h3>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── C. ERROR DISPLAY ─── */}
      {state === 'error' && errorMessage && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-6 w-full max-w-md bg-red-50 border border-red-200 rounded-lg p-4 text-left flex items-start gap-3"
        >
          <AlertCircleIcon size={20} className="text-red-700 shrink-0 mt-0.5" />
          <div className="flex-1">
            <h4 className="text-sm font-medium text-red-900">Request Error</h4>
            <p className="text-xs text-red-700 mt-0.5">{errorMessage}</p>
            <button
              type="button"
              onClick={handleReset}
              className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 bg-red-700 hover:bg-red-800 text-white text-xs font-medium rounded-md transition-colors cursor-pointer"
            >
              <RotateCcwIcon size={14} />
              Try again
            </button>
          </div>
        </motion.div>
      )}

      {/* ─── D. TRANSCRIPT REVIEW & EDITING ─── */}
      {(state === 'review' || state === 'draft' || state === 'confirmed' || state === 'retrieved') && transcription && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-6 w-full max-w-xl text-left bg-canvas border border-canvas-border rounded-xl p-5 space-y-4"
        >
          {/* Metadata badges */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-canvas-border pb-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-earth-muted uppercase tracking-wider">
                Transcript
              </span>
              <span className="px-2 py-0.5 bg-forest-50 text-forest-800 text-[11px] font-medium rounded-md border border-forest-200">
                {transcription.languageCode === 'te-IN'
                  ? 'తెలుగు (te-IN)'
                  : transcription.languageCode === 'en-IN'
                    ? 'English (en-IN)'
                    : 'Code-Mixed'}
              </span>
              {transcription.languageProbability && (
                <span className="text-[11px] text-earth-muted">
                  ({Math.round(transcription.languageProbability * 100)}% match)
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsEditing(!isEditing)}
              className="text-xs text-forest-700 hover:text-forest-900 font-medium flex items-center gap-1 transition-colors cursor-pointer"
            >
              <EditIcon size={13} />
              {isEditing ? 'Done editing' : 'Edit text'}
            </button>
          </div>

          {/* Transcript content / editable textarea */}
          {isEditing ? (
            <textarea
              value={editedTranscript}
              onChange={(e) => setEditedTranscript(e.target.value)}
              rows={3}
              className="w-full text-sm text-earth-primary bg-white border border-canvas-border rounded-lg p-2.5 focus:outline-hidden focus:ring-2 focus:ring-forest-600"
              placeholder="Edit speech transcript..."
            />
          ) : (
            <p className="text-sm font-medium text-earth-primary leading-relaxed bg-white/60 p-3 rounded-lg border border-canvas-border/50">
              "{editedTranscript}"
            </p>
          )}

          {/* ─── D2. VOICE RESPONSE AUDIO CONTROLLER (Prompt 3) ─── */}
          {orchestratorResult && (
            <div className="bg-canvas-subtle/80 border border-canvas-border rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Volume2Icon
                    size={16}
                    className={isAudioPlaying ? 'text-sky-600 animate-pulse' : 'text-forest-700'}
                  />
                  <span className="text-xs font-semibold text-earth-primary">
                    VoiceSakhi Spoken Audio
                  </span>
                  {isAudioLoading && (
                    <span className="text-[11px] text-forest-700 font-medium flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-forest-600 animate-ping" />
                      Synthesizing audio…
                    </span>
                  )}
                  {isAudioPlaying && (
                    <span className="px-1.5 py-0.5 bg-sky-100 text-sky-800 text-[10px] font-medium rounded animate-pulse">
                      Playing (Bulbul v4)
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {/* Play / Pause Toggle */}
                  <button
                    type="button"
                    onClick={() => {
                      ensureAudioContext();
                      if (isAudioPlaying) {
                        audioElementRef.current?.pause();
                      } else if (isAudioPaused) {
                        audioElementRef.current?.play().catch(() => setAutoplayBlocked(true));
                      } else {
                        const textToSpeak =
                          orchestratorResult.spokenText ||
                          orchestratorResult.displayText ||
                          orchestratorResult.voiceResponse?.te ||
                          orchestratorResult.voiceResponse?.en ||
                          orchestratorResult.message;
                        playSpokenResponse(textToSpeak, transcription?.languageCode);
                      }
                    }}
                    disabled={isAudioLoading}
                    aria-label={isAudioPlaying ? 'Pause voice playback' : 'Play voice playback'}
                    className="p-1.5 rounded-md bg-forest-800 text-white hover:bg-forest-900 transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
                    title={isAudioPlaying ? 'Pause' : 'Play'}
                  >
                    {isAudioPlaying ? <PauseIcon size={14} /> : <PlayIcon size={14} />}
                  </button>

                  {/* Replay Button */}
                  <button
                    type="button"
                    onClick={() => {
                      ensureAudioContext();
                      if (audioElementRef.current && audioDuration > 0) {
                        audioElementRef.current.currentTime = 0;
                        audioElementRef.current.play().catch(() => {
                          const textToSpeak =
                            orchestratorResult.spokenText ||
                            orchestratorResult.displayText ||
                            orchestratorResult.voiceResponse?.te ||
                            orchestratorResult.voiceResponse?.en ||
                            orchestratorResult.message;
                          playSpokenResponse(textToSpeak, transcription?.languageCode);
                        });
                      } else {
                        const textToSpeak =
                          orchestratorResult.spokenText ||
                          orchestratorResult.displayText ||
                          orchestratorResult.voiceResponse?.te ||
                          orchestratorResult.voiceResponse?.en ||
                          orchestratorResult.message;
                        playSpokenResponse(textToSpeak, transcription?.languageCode);
                      }
                    }}
                    disabled={isAudioLoading}
                    aria-label="Replay audio from beginning"
                    className="p-1.5 rounded-md text-earth-muted hover:text-earth-primary hover:bg-canvas rounded-md transition-colors cursor-pointer"
                    title="Replay from start"
                  >
                    <RotateCcwIcon size={14} />
                  </button>

                  {/* Stop Button */}
                  {(isAudioPlaying || isAudioPaused) && (
                    <button
                      type="button"
                      onClick={stopAudioPlayback}
                      aria-label="Stop playback"
                      className="p-1.5 rounded-md text-earth-muted hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                      title="Stop playback"
                    >
                      <StopCircleIcon size={14} />
                    </button>
                  )}
                </div>
              </div>

              {/* Progress Track & Duration */}
              <div className="flex items-center gap-2 text-[10px] text-earth-muted">
                <span className="font-mono">{formatTime(Math.floor(audioCurrentTime))}</span>
                <div
                  className="flex-1 h-1.5 bg-canvas border border-canvas-border rounded-full overflow-hidden cursor-pointer"
                  onClick={(e) => {
                    if (audioElementRef.current && audioDuration > 0) {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                      audioElementRef.current.currentTime = ratio * audioDuration;
                    }
                  }}
                  title="Seek audio position"
                >
                  <div
                    className="h-full bg-forest-600 rounded-full transition-all duration-75"
                    style={{ width: `${audioProgress}%` }}
                  />
                </div>
                <span className="font-mono">{formatTime(Math.floor(audioDuration || 0))}</span>
              </div>

              {/* Autoplay fallback button */}
              {autoplayBlocked && (
                <div className="mt-1 p-2 bg-amber-50 border border-amber-200 rounded text-xs text-amber-900 flex items-center justify-between">
                  <span>Browser blocked automatic audio playback.</span>
                  <button
                    type="button"
                    onClick={() => {
                      ensureAudioContext();
                      setAutoplayBlocked(false);
                      audioElementRef.current?.play().catch(() => {});
                    }}
                    className="px-2.5 py-1 bg-amber-800 text-white rounded text-[11px] font-semibold cursor-pointer shadow-xs hover:bg-amber-900"
                  >
                    Play Audio
                  </button>
                </div>
              )}

              {/* Non-fatal decoupled audio error banner with independent retry */}
              {audioError && (
                <div className="flex items-center justify-between gap-2 p-2 bg-amber-50 border border-amber-200 rounded-md text-xs">
                  <p className="text-amber-900 font-medium">
                    {state === 'confirmed'
                      ? 'Record saved successfully. Audio playback is unavailable.'
                      : `Audio playback unavailable: ${audioError}`}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      const textToSpeak =
                        orchestratorResult.spokenText ||
                        orchestratorResult.displayText ||
                        orchestratorResult.voiceResponse?.te ||
                        orchestratorResult.voiceResponse?.en ||
                        orchestratorResult.message;
                      playSpokenResponse(textToSpeak, transcription?.languageCode);
                    }}
                    className="px-2.5 py-1 bg-amber-800 hover:bg-amber-900 text-white rounded text-[11px] font-semibold transition-colors cursor-pointer shrink-0 shadow-xs"
                  >
                    Retry Audio
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ─── E. ORCHESTRATOR DRAFT REVIEW & CONFIRMATION POLICY ─── */}
          {state === 'draft' && orchestratorResult && (
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              className="bg-amber-50/80 border border-amber-200 rounded-lg p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-amber-900 uppercase tracking-wide">
                  Review & Confirm Action
                </span>
                <span className="px-2 py-0.5 bg-amber-100 text-amber-900 text-[10px] font-medium rounded-full">
                  Explicit Confirmation Required
                </span>
              </div>

              <p className="text-xs text-amber-950 font-medium">
                {orchestratorResult.message}
              </p>

              {orchestratorResult.data?.draft ? (
                <div className="bg-white/90 p-3 rounded-md text-xs space-y-2 text-earth-primary border border-amber-200/60">
                  {orchestratorResult.data.draft.householdCode && (
                    <div className="flex justify-between items-center pb-1 border-b border-amber-100">
                      <span className="text-earth-muted">Household Code:</span>
                      <span className="font-bold text-amber-950">
                        {orchestratorResult.data.draft.householdCode}
                      </span>
                    </div>
                  )}
                  {(orchestratorResult.data.draft.householdAddress || orchestratorResult.data.draft.currentAddress) && (
                    <div className="flex justify-between items-center">
                      <span className="text-earth-muted">Address / Location:</span>
                      <span className="font-medium text-right max-w-[60%]">
                        {orchestratorResult.data.draft.householdAddress || orchestratorResult.data.draft.currentAddress}
                      </span>
                    </div>
                  )}
                  {orchestratorResult.data.draft.visitDate && (
                    <div className="flex justify-between items-center">
                      <span className="text-earth-muted">Visit Date:</span>
                      <span className="font-medium">
                        {orchestratorResult.data.draft.visitDate.split('T')[0]}
                      </span>
                    </div>
                  )}
                  {orchestratorResult.data.draft.summary && (
                    <div className="flex justify-between items-center">
                      <span className="text-earth-muted">Summary:</span>
                      <span className="font-semibold text-earth-primary">
                        {orchestratorResult.data.draft.summary}
                      </span>
                    </div>
                  )}
                  {orchestratorResult.data.draft.beneficiaryName && (
                    <div className="flex justify-between items-center">
                      <span className="text-earth-muted">Beneficiary:</span>
                      <span className="font-semibold text-forest-900">
                        {orchestratorResult.data.draft.beneficiaryName}
                      </span>
                    </div>
                  )}
                  {orchestratorResult.data.draft.title && (
                    <div className="flex justify-between items-center">
                      <span className="text-earth-muted">Task Title:</span>
                      <span className="font-medium">
                        {orchestratorResult.data.draft.title}
                      </span>
                    </div>
                  )}
                  {orchestratorResult.data.draft.dueDate && (
                    <div className="flex justify-between items-center">
                      <span className="text-earth-muted">Due Date:</span>
                      <span className="font-medium">
                        {orchestratorResult.data.draft.dueDate.split('T')[0]}
                      </span>
                    </div>
                  )}
                  {orchestratorResult.data.draft.newAddress && (
                    <div className="flex justify-between items-center">
                      <span className="text-earth-muted">New Address:</span>
                      <span className="font-semibold text-forest-900">
                        {orchestratorResult.data.draft.newAddress}
                      </span>
                    </div>
                  )}
                  {orchestratorResult.data.draft.followUpDraft && (
                    <div className="mt-2 pt-2 border-t border-amber-100 bg-amber-50/50 p-2 rounded">
                      <span className="text-[11px] font-semibold text-amber-900 block mb-0.5">
                        Scheduled Follow-Up Checkup:
                      </span>
                      <p className="text-[11px] text-amber-800">
                        {orchestratorResult.data.draft.followUpDraft.title} on{' '}
                        {orchestratorResult.data.draft.followUpDraft.dueDate?.split('T')[0]}
                      </p>
                    </div>
                  )}
                </div>
              ) : orchestratorResult.data && (
                <div className="bg-white/80 p-3 rounded-md text-xs space-y-1 text-earth-primary border border-amber-200/60 font-mono">
                  {Object.entries(orchestratorResult.data).map(([k, v]) => (
                    <div key={k} className="flex justify-between">
                      <span className="text-earth-muted">{k}:</span>
                      <span className="font-semibold">{String(v)}</span>
                    </div>
                  ))}
                </div>
              )}

              {orchestratorResult.voiceResponse?.te && (
                <p className="text-xs text-forest-800 italic">
                  వాయిస్: "{orchestratorResult.voiceResponse.te}"
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-3 py-1.5 text-xs text-earth-muted hover:text-earth-primary font-medium transition-colors cursor-pointer"
                >
                  Discard
                </button>
                <button
                  type="button"
                  onClick={() => handleProcessOrchestrator(true)}
                  className="px-4 py-1.5 bg-forest-800 hover:bg-forest-900 text-white text-xs font-medium rounded-lg flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <CheckCircleIcon size={14} />
                  Confirm & Save
                </button>
              </div>
            </motion.div>
          )}

          {/* ─── F. CONFIRMED SAVED SUCCESS ─── */}
          {state === 'confirmed' && (
            <motion.div
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-green-50 border border-green-200 rounded-lg p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <CheckCircleIcon size={20} className="text-green-700 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-sm font-semibold text-green-950">
                      {orchestratorResult?.message || 'Visit saved successfully.'}
                    </h4>
                    <p className="text-xs text-green-700 mt-0.5">
                      Record persisted to worker village database.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-3 py-1 bg-green-700 hover:bg-green-800 text-white text-xs font-medium rounded-md transition-colors cursor-pointer shrink-0"
                >
                  New query
                </button>
              </div>

              {/* Record metadata identifiers */}
              {orchestratorResult?.data && (
                <div className="bg-white/80 rounded-md p-2.5 border border-green-200/60 text-xs flex flex-wrap gap-2 items-center">
                  {orchestratorResult.data.id && (
                    <span className="px-2 py-0.5 bg-green-100 text-green-900 rounded font-mono text-[11px]">
                      ID: {orchestratorResult.data.id.slice(0, 8)}...
                    </span>
                  )}
                  {(orchestratorResult.data.household?.householdCode || orchestratorResult.data.householdCode) && (
                    <span className="px-2 py-0.5 bg-forest-100 text-forest-900 rounded font-semibold text-[11px]">
                      Household: {orchestratorResult.data.household?.householdCode || orchestratorResult.data.householdCode}
                    </span>
                  )}
                  {orchestratorResult.data.createdFollowUp && (
                    <span className="px-2 py-0.5 bg-amber-100 text-amber-900 rounded text-[11px] font-medium">
                      Scheduled Follow-up: {orchestratorResult.data.createdFollowUp.title} ({orchestratorResult.data.createdFollowUp.dueDate ? new Date(orchestratorResult.data.createdFollowUp.dueDate).toLocaleDateString() : 'Pending'})
                    </span>
                  )}
                </div>
              )}
            </motion.div>
          )}

          {/* ─── G. RETRIEVED RECORDS DISPLAY (Read-Only) ─── */}
          {state === 'retrieved' && orchestratorResult && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-forest-50/70 border border-forest-200 rounded-xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-forest-600" />
                  <h4 className="text-xs font-semibold text-forest-950 uppercase tracking-wide">
                    {orchestratorResult.intent === 'RETRIEVE_HOUSEHOLD'
                      ? 'Household Details'
                      : orchestratorResult.intent?.includes('FOLLOW_UP')
                        ? 'Follow-up Records'
                        : 'Retrieved Records'}
                  </h4>
                </div>
                <span className="text-[11px] text-forest-700 font-medium bg-forest-100/80 px-2 py-0.5 rounded-md">
                  Read Only
                </span>
              </div>

              <p className="text-xs text-forest-900 font-medium">
                {orchestratorResult.message}
              </p>

              {/* Household details layout */}
              {orchestratorResult.intent === 'RETRIEVE_HOUSEHOLD' && orchestratorResult.data && (
                <div className="bg-white/90 rounded-lg p-3 border border-forest-200/60 text-xs space-y-2">
                  <div className="flex justify-between items-center pb-1.5 border-b border-canvas-border/50">
                    <span className="text-earth-muted">Household Code:</span>
                    <span className="font-bold text-forest-900">
                      {orchestratorResult.data.householdCode}
                    </span>
                  </div>
                  {orchestratorResult.data.address && (
                    <div className="flex justify-between items-start">
                      <span className="text-earth-muted">Address:</span>
                      <span className="font-medium text-right text-earth-primary max-w-[65%]">
                        {orchestratorResult.data.address}
                      </span>
                    </div>
                  )}
                  {Array.isArray(orchestratorResult.data.beneficiaries) && (
                    <div className="pt-1.5">
                      <span className="text-earth-muted block mb-1">
                        Registered Beneficiaries ({orchestratorResult.data.beneficiaries.length}):
                      </span>
                      {orchestratorResult.data.beneficiaries.length === 0 ? (
                        <p className="text-earth-muted italic text-[11px]">No beneficiaries registered.</p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5 mt-1">
                          {orchestratorResult.data.beneficiaries.map((b: any) => (
                            <span
                              key={b.id || b.fullName}
                              className="px-2 py-0.5 bg-forest-50 border border-forest-200 text-forest-900 text-[11px] rounded-md font-medium"
                            >
                              {b.fullName} {b.gender ? `(${b.gender})` : ''}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Voice response if present */}
              {orchestratorResult.voiceResponse?.te && (
                <p className="text-xs text-forest-800 italic">
                  వాయిస్: "{orchestratorResult.voiceResponse.te}"
                </p>
              )}

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-3 py-1.5 bg-forest-800 hover:bg-forest-900 text-white text-xs font-medium rounded-lg transition-colors cursor-pointer"
                >
                  Ask another question
                </button>
              </div>
            </motion.div>
          )}

          {/* ─── H. CLARIFICATION OR UNSUPPORTED MESSAGES ─── */}
          {orchestratorResult &&
            (orchestratorResult.status === 'clarification_needed' ||
              orchestratorResult.status === 'unsupported') && (
              <div
                className={`p-3.5 rounded-lg text-xs space-y-1.5 ${
                  orchestratorResult.status === 'unsupported'
                    ? 'bg-rose-50 border border-rose-200 text-rose-900'
                    : 'bg-blue-50 border border-blue-200 text-blue-900'
                }`}
              >
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertCircleIcon size={15} />
                  <span>
                    {orchestratorResult.status === 'unsupported'
                      ? 'Out-of-Scope Query'
                      : 'Clarification Needed'}
                  </span>
                </div>
                <p>{orchestratorResult.message}</p>
                {orchestratorResult.clarificationQuestion && (
                  <p className="font-medium italic">
                    "{orchestratorResult.clarificationQuestion}"
                  </p>
                )}
              </div>
            )}

          {/* Action buttons (Submit to orchestrator or retry recording) */}
          {state === 'review' && (
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={startRecording}
                className="px-3 py-1.5 text-xs text-forest-800 hover:bg-forest-50 border border-canvas-border rounded-lg flex items-center gap-1.5 font-medium transition-colors cursor-pointer"
              >
                <MicIcon size={14} />
                Record again
              </button>

              <button
                type="button"
                onClick={() => handleProcessOrchestrator(false)}
                disabled={!editedTranscript.trim()}
                className="px-4 py-2 bg-forest-800 hover:bg-forest-900 text-white text-xs font-medium rounded-lg flex items-center gap-2 shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
              >
                <SendIcon size={14} />
                Process with VoiceSakhi
              </button>
            </div>
          )}
        </motion.div>
      )}
    </motion.section>
  );
};
