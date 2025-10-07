'use client';

import { useState, useRef, useEffect } from 'react';

export default function VoiceClient() {
  const [isRecording, setIsRecording] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [response, setResponse] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    // Connect WebSocket
    wsRef.current = new WebSocket('ws://localhost:8000/ws');

    wsRef.current.onmessage = async (event) => {
      if (event.data instanceof Blob) {
        // Audio response from TTS
        playAudio(await event.data.arrayBuffer());
      } else {
        const data = JSON.parse(event.data);

        if (data.type === 'transcript') {
          setTranscript(data.text);
        } else if (data.type === 'llm_chunk') {
          setResponse(prev => prev + data.text);
        }
      }
    };

    return () => wsRef.current?.close();
  }, []);

  const startRecording = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mediaRecorder = new MediaRecorder(stream);
    mediaRecorderRef.current = mediaRecorder;

    const audioChunks: Blob[] = [];

    mediaRecorder.ondataavailable = (event) => {
      audioChunks.push(event.data);
    };

    mediaRecorder.onstop = () => {
      const audioBlob = new Blob(audioChunks, { type: 'audio/wav' });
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

  const playAudio = (audioBuffer: ArrayBuffer) => {
    if (!audioContextRef.current) {
      audioContextRef.current = new AudioContext();
    }

    const context = audioContextRef.current;

    context.decodeAudioData(audioBuffer, (buffer) => {
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      source.start();
    });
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

      <div className="mt-8 w-full max-w-2xl">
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