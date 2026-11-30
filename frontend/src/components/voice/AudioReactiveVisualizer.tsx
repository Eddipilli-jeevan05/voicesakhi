'use client';

import React, { useEffect, useRef, useState } from 'react';

interface AudioReactiveVisualizerProps {
  /** Real-time microphone audio stream */
  audioStream?: MediaStream | null;
  /** Active AudioContext from user gesture */
  audioContext?: AudioContext | null;
  /** HTMLAudioElement for speaker output / TTS playback */
  audioElement?: HTMLAudioElement | null;
  /** Whether microphone recording is actively capturing */
  isRecording?: boolean;
  /** Whether speaker audio is currently playing */
  isPlaying?: boolean;
  /** Whether the speaker is muted */
  isMuted?: boolean;
  /** Diameter of the visualizer canvas/container in pixels */
  size?: number;
  /** Optional custom class name */
  className?: string;
}

export const AudioReactiveVisualizer: React.FC<AudioReactiveVisualizerProps> = ({
  audioStream,
  audioContext: externalAudioContext,
  audioElement,
  isRecording = false,
  isPlaying = false,
  isMuted = false,
  size = 140,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const internalAudioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const micSourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const silenceGainNodeRef = useRef<GainNode | null>(null);
  const speakerAnalyserNodeRef = useRef<AnalyserNode | null>(null);
  const animFrameIdRef = useRef<number | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  // Check reduced-motion media query
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mediaQuery.matches);

    const listener = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mediaQuery.addEventListener('change', listener);
    return () => mediaQuery.removeEventListener('change', listener);
  }, []);

  useEffect(() => {
    const isMicActive = isRecording && Boolean(audioStream);
    const isSpeakerActive = isPlaying && Boolean(audioElement) && !isMuted;

    // If neither microphone nor speaker is active, draw resting state and stop
    if (!isMicActive && !isSpeakerActive) {
      if (animFrameIdRef.current) {
        cancelAnimationFrame(animFrameIdRef.current);
        animFrameIdRef.current = null;
      }
      drawRestingState();
      return;
    }

    let isCancelled = false;

    try {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContextClass) return;

      // Prefer external user-gesture AudioContext, or create fallback
      let audioCtx = externalAudioContext;
      if (!audioCtx || audioCtx.state === 'closed') {
        if (!internalAudioContextRef.current || internalAudioContextRef.current.state === 'closed') {
          internalAudioContextRef.current = new AudioContextClass();
        }
        audioCtx = internalAudioContextRef.current;
      }

      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch((err) => {
          console.warn('AudioContext resume deferred:', err);
        });
      }

      // Configure high-fidelity AnalyserNode
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.7;
      analyser.minDecibels = -85;
      analyser.maxDecibels = -15;
      analyserRef.current = analyser;

      if (isMicActive && audioStream) {
        // ─── SIGNAL PATH A: MICROPHONE CAPTURE ───
        // Route mic through zero-gain GainNode to silence destination (prevents feedback/echo)
        const micSource = audioCtx.createMediaStreamSource(audioStream);
        const silenceGain = audioCtx.createGain();
        silenceGain.gain.value = 0;

        micSource.connect(analyser);
        analyser.connect(silenceGain);
        silenceGain.connect(audioCtx.destination);

        micSourceNodeRef.current = micSource;
        silenceGainNodeRef.current = silenceGain;
      } else if (isSpeakerActive && audioElement) {
        // ─── SIGNAL PATH B: SPEAKER AUDIO PLAYBACK ───
        try {
          // Disconnect any previously connected analyser to prevent node accumulation
          if (speakerAnalyserNodeRef.current) {
            try {
              speakerAnalyserNodeRef.current.disconnect();
            } catch {}
            speakerAnalyserNodeRef.current = null;
          }

          let mediaElementSource: MediaElementAudioSourceNode;
          if (
            (audioElement as any).__mediaElementSourceNode &&
            (audioElement as any).__mediaElementSourceContext === audioCtx
          ) {
            mediaElementSource = (audioElement as any).__mediaElementSourceNode;
          } else {
            mediaElementSource = audioCtx.createMediaElementSource(audioElement);
            (audioElement as any).__mediaElementSourceNode = mediaElementSource;
            (audioElement as any).__mediaElementSourceContext = audioCtx;
          }

          // Connect media element -> analyser -> destination (audible to user through speakers)
          mediaElementSource.connect(analyser);
          analyser.connect(audioCtx.destination);
          speakerAnalyserNodeRef.current = analyser;
        } catch (mediaErr) {
          console.warn('AudioReactiveVisualizer speaker routing notice:', mediaErr);
        }
      }

      const bufferLength = analyser.frequencyBinCount;
      const freqData = new Uint8Array(bufferLength);
      const timeData = new Uint8Array(analyser.fftSize);

      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      canvas.width = size * dpr;
      canvas.height = size * dpr;
      ctx.scale(dpr, dpr);

      let smoothedLevel = 0;

      const renderFrame = () => {
        if (isCancelled) return;

        analyser.getByteFrequencyData(freqData);
        analyser.getByteTimeDomainData(timeData);

        // Compute Root Mean Square (RMS) of instantaneous time-domain waveform
        let sumSquares = 0;
        for (let i = 0; i < timeData.length; i++) {
          const sample = (timeData[i] - 128) / 128;
          sumSquares += sample * sample;
        }
        const rms = Math.sqrt(sumSquares / timeData.length);

        // Dynamic voice intensity mapping
        const targetVoiceLevel = Math.min(1, Math.max(0, (rms - 0.015) * 5.0));
        const smoothingFactor = targetVoiceLevel > smoothedLevel ? 0.35 : 0.15;
        smoothedLevel += (targetVoiceLevel - smoothedLevel) * smoothingFactor;

        // Clear canvas
        ctx.clearRect(0, 0, size, size);

        const centerX = size / 2;
        const centerY = size / 2;
        const baseRadius = size * 0.33;

        if (prefersReducedMotion) {
          // Calm, subtle static ring for reduced motion accessibility
          ctx.beginPath();
          ctx.arc(centerX, centerY, baseRadius, 0, Math.PI * 2);
          ctx.strokeStyle = isSpeakerActive ? '#0284C7' : '#0F4C37'; // blue-600 vs forest-800
          ctx.lineWidth = 3;
          ctx.stroke();
          return;
        }

        // 1. Draw outer soft dynamic halo reacting to voice intensity
        const haloExpansion = smoothedLevel * (size * 0.15);
        const haloRadius = baseRadius + haloExpansion;
        const gradient = ctx.createRadialGradient(
          centerX,
          centerY,
          baseRadius * 0.8,
          centerX,
          centerY,
          haloRadius + 14
        );

        if (isSpeakerActive) {
          // Speaker Playback Theme: Glowing Teal/Blue AI Speaker Ring
          gradient.addColorStop(0, `rgba(14, 165, 233, ${0.18 + smoothedLevel * 0.3})`);
          gradient.addColorStop(1, 'rgba(14, 165, 233, 0.0)');
        } else {
          // Microphone Recording Theme: Forest Green Ring
          gradient.addColorStop(0, `rgba(15, 76, 55, ${0.15 + smoothedLevel * 0.25})`);
          gradient.addColorStop(1, 'rgba(15, 76, 55, 0.0)');
        }

        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(centerX, centerY, haloRadius + 14, 0, Math.PI * 2);
        ctx.fill();

        // 2. Draw 24 radial audio frequency bars driven by actual frequencyBinData
        const numBars = 24;
        const step = (Math.PI * 2) / numBars;

        for (let i = 0; i < numBars; i++) {
          const angle = i * step;
          const binIndex = Math.floor((i / numBars) * (bufferLength * 0.5));
          const freqVal = freqData[binIndex] || 0;
          const barHeight = Math.max(3, (freqVal / 255) * (size * 0.18) * (smoothedLevel + 0.3));

          const x1 = centerX + Math.cos(angle) * (baseRadius + 2);
          const y1 = centerY + Math.sin(angle) * (baseRadius + 2);
          const x2 = centerX + Math.cos(angle) * (baseRadius + 2 + barHeight);
          const y2 = centerY + Math.sin(angle) * (baseRadius + 2 + barHeight);

          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.lineWidth = 2.5;
          ctx.lineCap = 'round';

          if (isSpeakerActive) {
            // Gradient cyan/sky for speaker playback
            ctx.strokeStyle = `rgba(56, 189, 248, ${0.5 + (freqVal / 255) * 0.5})`;
          } else {
            // Emerald/forest for microphone
            ctx.strokeStyle = `rgba(15, 76, 55, ${0.4 + (freqVal / 255) * 0.6})`;
          }

          ctx.stroke();
        }

        // 3. Draw inner crisp ring
        ctx.beginPath();
        ctx.arc(centerX, centerY, baseRadius, 0, Math.PI * 2);
        ctx.strokeStyle = isSpeakerActive ? '#0EA5E9' : '#0F4C37';
        ctx.lineWidth = 2;
        ctx.stroke();

        animFrameIdRef.current = requestAnimationFrame(renderFrame);
      };

      animFrameIdRef.current = requestAnimationFrame(renderFrame);
    } catch (err) {
      console.warn('AudioReactiveVisualizer initialization error:', err);
    }

    return () => {
      isCancelled = true;
      if (animFrameIdRef.current) {
        cancelAnimationFrame(animFrameIdRef.current);
        animFrameIdRef.current = null;
      }
      if (micSourceNodeRef.current) {
        try {
          micSourceNodeRef.current.disconnect();
        } catch {}
        micSourceNodeRef.current = null;
      }
      if (silenceGainNodeRef.current) {
        try {
          silenceGainNodeRef.current.disconnect();
        } catch {}
        silenceGainNodeRef.current = null;
      }
      if (speakerAnalyserNodeRef.current) {
        try {
          speakerAnalyserNodeRef.current.disconnect();
        } catch {}
        speakerAnalyserNodeRef.current = null;
      }
    };
  }, [
    audioStream,
    externalAudioContext,
    audioElement,
    isRecording,
    isPlaying,
    isMuted,
    size,
    prefersReducedMotion,
  ]);

  // Clean resting state drawing
  const drawRestingState = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    ctx.clearRect(0, 0, size, size);

    const centerX = size / 2;
    const centerY = size / 2;
    const baseRadius = size * 0.33;

    // Soft ambient resting ring
    ctx.beginPath();
    ctx.arc(centerX, centerY, baseRadius, 0, Math.PI * 2);
    ctx.strokeStyle = '#D1DEC9'; // sage-200
    ctx.lineWidth = 2;
    ctx.stroke();
  };

  useEffect(() => {
    drawRestingState();
  }, [size]);

  return (
    <div
      className={`pointer-events-none relative flex items-center justify-center ${className}`}
      style={{ width: size, height: size }}
      aria-label={
        isRecording
          ? 'Microphone audio visualizer active'
          : isPlaying
            ? 'Speaker audio playback visualizer active'
            : 'Audio visualizer idle'
      }
    >
      <canvas
        ref={canvasRef}
        style={{ width: size, height: size }}
        className="pointer-events-none absolute inset-0 z-0"
      />
    </div>
  );
};
