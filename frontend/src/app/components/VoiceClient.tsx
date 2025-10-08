'use client';

import { useState, useRef, useEffect } from 'react';

export default function VoiceClient() {
  const [isRecording, setIsRecording] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [response, setResponse] = useState('');
  const [error, setError] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioQueueRef = useRef<ArrayBuffer[]>([]);
  const isPlayingRef = useRef(false);

  useEffect(() => {
    // Connect WebSocket
    wsRef.current = new WebSocket('ws://localhost:8000/ws');

    wsRef.current.onmessage = async (event) => {
      if (event.data instanceof Blob) {
        // Audio chunk from streaming TTS
        console.log('Received audio blob:', event.data.size, 'bytes');
        const audioBuffer = await event.data.arrayBuffer();
        audioQueueRef.current.push(audioBuffer);

        // Start playing if not already playing
        if (!isPlayingRef.current) {
          playNextAudioChunk();
        }
      } else {
        const data = JSON.parse(event.data);

        if (data.type === 'transcript') {
          setTranscript(data.text);
          setError('');
        } else if (data.type === 'llm_chunk') {
          setResponse(prev => prev + data.text);
        } else if (data.type === 'audio_chunk_start') {
          // Marker that next binary message is an audio chunk
          console.log('Audio chunk incoming...');
        } else if (data.type === 'audio_complete') {
          console.log('Audio stream complete');
        } else if (data.type === 'error') {
          setError(data.message);
          console.error('Backend error:', data.message);
        }
      }
    };

    wsRef.current.onerror = (error) => {
      console.error('WebSocket error:', error);
      setError('Connection error');
    };

    return () => wsRef.current?.close();
  }, []);

  const startRecording = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

    // Use audio/webm for better browser compatibility
    const mediaRecorder = new MediaRecorder(stream, {
      mimeType: 'audio/webm'
    });
    mediaRecorderRef.current = mediaRecorder;

    const audioChunks: Blob[] = [];

    mediaRecorder.ondataavailable = (event) => {
      audioChunks.push(event.data);
    };

    mediaRecorder.onstop = () => {
      const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
      wsRef.current?.send(audioBlob);
      setResponse('');
    };

    mediaRecorder.start();
    setIsRecording(true);
  };

  const stopRecording = () => {
    mediaRecorderRef.current?.stop();
    setIsRecording(false);
  };

  const playNextAudioChunk = async () => {
    if (audioQueueRef.current.length === 0) {
      isPlayingRef.current = false;
      return;
    }

    isPlayingRef.current = true;
    const audioBuffer = audioQueueRef.current.shift()!;

    try {
      if (!audioContextRef.current) {
        audioContextRef.current = new AudioContext();
      }

      const context = audioContextRef.current;

      // Resume context if suspended (browser autoplay policy)
      if (context.state === 'suspended') {
        await context.resume();
      }

      const buffer = await context.decodeAudioData(audioBuffer);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);

      // Play next chunk when this one ends
      source.onended = () => {
        playNextAudioChunk();
      };

      source.start();
      console.log('Playing audio chunk:', buffer.duration, 'seconds');
    } catch (err) {
      console.error('Audio playback error:', err);
      setError('Failed to play audio: ' + (err as Error).message);
      // Try to play next chunk even if this one failed
      playNextAudioChunk();
    }
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen p-8">
      <h1 className="text-4xl font-bold mb-8">Voice AI System</h1>

      <button
        onClick={isRecording ? stopRecording : startRecording}
        className={`px-8 py-4 rounded-full text-white font-semibold ${
          isRecording ? 'bg-red-500 hover:bg-red-600' : 'bg-blue-500 hover:bg-blue-600'
        }`}
      >
        {isRecording ? '🔴 Stop Recording' : '🎤 Start Recording'}
      </button>

      <div className="mt-8 w-full max-w-2xl text-black">
        {error && (
          <div className="mb-4 p-4 bg-red-100 border border-red-400 rounded">
            <p className="font-semibold text-red-700">Error:</p>
            <p className="text-red-600">{error}</p>
          </div>
        )}

        {transcript && (
          <div className="mb-4 p-4 bg-gray-100 rounded">
            <p className="font-semibold">You said:</p>
            <p>{transcript}</p>
          </div>
        )}

        {response && (
          <div className="p-4 bg-blue-50 rounded">
            <p className="font-semibold">AI Response:</p>
            <p>{response}</p>
          </div>
        )}
      </div>
    </div>
  );
}