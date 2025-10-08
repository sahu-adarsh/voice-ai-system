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

  useEffect(() => {
    // Connect WebSocket
    wsRef.current = new WebSocket('ws://localhost:8000/ws');

    wsRef.current.onmessage = async (event) => {
      if (event.data instanceof Blob) {
        // Audio response from TTS
        console.log('Received audio blob:', event.data.size, 'bytes');
        playAudio(await event.data.arrayBuffer());
      } else {
        const data = JSON.parse(event.data);

        if (data.type === 'transcript') {
          setTranscript(data.text);
          setError('');
        } else if (data.type === 'llm_chunk') {
          setResponse(prev => prev + data.text);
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

  const playAudio = async (audioBuffer: ArrayBuffer) => {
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
      source.start();

      console.log('Playing audio:', buffer.duration, 'seconds');
    } catch (err) {
      console.error('Audio playback error:', err);
      setError('Failed to play audio: ' + (err as Error).message);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen p-8">
      <h1 className="text-4xl font-bold mb-8">Voice AI System</h1>

      <button
        onClick={isRecording ? stopRecording : startRecording}
        className={`px-8 py-4 rounded-full text-black font-semibold ${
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