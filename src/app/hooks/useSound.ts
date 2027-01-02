/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { useCallback, useEffect, useRef } from 'react';

export function useSound(sound: string, loop = false) {
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioBufferRef = useRef<AudioBuffer | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const pendingLoopRef = useRef(false);

  const start = useCallback(() => {
    const audioContext = audioContextRef.current;
    const audioBuffer = audioBufferRef.current;

    if (!audioContext || !audioBuffer) return;

    if (audioContext.state === 'suspended') {
      audioContext.resume();
    }

    if (loop) sourceRef.current?.stop();

    const source = audioContext.createBufferSource();
    source.buffer = audioBuffer;
    source.loop = loop;
    source.connect(audioContext.destination);
    source.start();
    sourceRef.current = source;
  }, [loop]);

  useEffect(() => {
    const audioContext = new AudioContext();
    audioContextRef.current = audioContext;

    let cancelled = false;

    fetch(sound)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Failed to load sound: ${sound}`);
        }

        return response.arrayBuffer();
      })
      .then((buffer) => audioContext.decodeAudioData(buffer))
      .then((decodedBuffer) => {
        if (cancelled) return;
        audioBufferRef.current = decodedBuffer;
        if (pendingLoopRef.current) start();
      })
      .catch((error) => {
        console.error('Failed to load sound:', error);
      });

    return () => {
      cancelled = true;
      pendingLoopRef.current = false;
      sourceRef.current?.stop();
      sourceRef.current = null;
      audioBufferRef.current = null;
      audioContextRef.current = null;
      audioContext.close();
    };
  }, [sound, start]);

  const play = useCallback(() => {
    pendingLoopRef.current = loop;
    start();
  }, [loop, start]);

  const stop = useCallback(() => {
    pendingLoopRef.current = false;
    sourceRef.current?.stop();
    sourceRef.current = null;
  }, []);

  return { play, stop };
}
