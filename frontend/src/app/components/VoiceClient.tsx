'use client';

import { useState, useRef, useEffect } from 'react';

type Message = {
  role: 'user' | 'assistant';
  content: string;
};

export default function VoiceClient() {
  const [isActive, setIsActive] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [currentResponse, setCurrentResponse] = useState('');
  const [error, setError] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioQueueRef = useRef<ArrayBuffer[]>([]);
  const isPlayingRef = useRef(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);

  useEffect(() => {
    wsRef.current = new WebSocket('ws://localhost:8000/ws');

    wsRef.current.onmessage = async (event) => {
      if (event.data instanceof Blob) {
        const audioBuffer = await event.data.arrayBuffer();
        audioQueueRef.current.push(audioBuffer);

        if (!isPlayingRef.current) {
          playNextAudioChunk();
        }
      } else {
        const data = JSON.parse(event.data);

        if (data.type === 'transcript' && data.role === 'user') {
          setMessages(prev => [...prev, { role: 'user', content: data.text }]);
          setCurrentResponse('');
          setError('');
        } else if (data.type === 'llm_chunk') {
          setCurrentResponse(prev => prev + data.text);
        } else if (data.type === 'assistant_complete') {
          setMessages(prev => [...prev, { role: 'assistant', content: data.text }]);
          setCurrentResponse('');
        } else if (data.type === 'error') {
          setError(data.message);
        }
      }
    };

    wsRef.current.onerror = () => {
      setError('Connection error');
    };

    return () => wsRef.current?.close();
  }, []);

  const toggleConversation = async () => {
    if (!isActive) {
      // Start continuous conversation
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            sampleRate: 16000,
            echoCancellation: true,
            noiseSuppression: true
          }
        });
        streamRef.current = stream;

        // Try to use audio/wav if supported, otherwise fall back to webm
        let mimeType = 'audio/webm';
        if (MediaRecorder.isTypeSupported('audio/wav')) {
          mimeType = 'audio/wav';
        }

        const mediaRecorder = new MediaRecorder(stream, { mimeType });
        mediaRecorderRef.current = mediaRecorder;

        const audioChunks: Blob[] = [];

        mediaRecorder.ondataavailable = (event) => {
          if (event.data.size > 0) {
            audioChunks.push(event.data);
          }
        };

        mediaRecorder.onstop = () => {
          if (audioChunks.length > 0 && wsRef.current?.readyState === WebSocket.OPEN) {
            const audioBlob = new Blob(audioChunks, { type: mimeType });
            wsRef.current.send(audioBlob);
          }
          audioChunks.length = 0;
        };

        // Record in 3-second segments
        mediaRecorder.start();

        // Stop and restart every 3 seconds to create complete audio files
        const intervalId = setInterval(() => {
          if (mediaRecorder.state === 'recording') {
            mediaRecorder.stop();
            mediaRecorder.start();
          }
        }, 3000);

        // Store interval ID for cleanup
        (mediaRecorder as any).intervalId = intervalId;

        setIsActive(true);
        setError('');
      } catch (err) {
        setError('Microphone access denied: ' + (err as Error).message);
      }
    } else {
      // Stop conversation
      if (mediaRecorderRef.current) {
        clearInterval((mediaRecorderRef.current as any).intervalId);
        if (mediaRecorderRef.current.state === 'recording') {
          mediaRecorderRef.current.stop();
        }
      }
      streamRef.current?.getTracks().forEach(track => track.stop());
      setIsActive(false);
    }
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

      if (context.state === 'suspended') {
        await context.resume();
      }

      const buffer = await context.decodeAudioData(audioBuffer);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);

      source.onended = () => {
        playNextAudioChunk();
      };

      source.start();
    } catch (err) {
      setError('Failed to play audio: ' + (err as Error).message);
      playNextAudioChunk();
    }
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, currentResponse]);

  return (
    <div className="flex h-screen">
      {/* Chat Panel */}
      <div className="w-1/2 flex flex-col border-r border-gray-300">
        <div className="p-4 bg-gray-100 border-b border-gray-300">
          <h2 className="text-xl font-bold text-gray-800">Conversation</h2>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`p-3 rounded-lg ${
                msg.role === 'user'
                  ? 'bg-blue-100 ml-8 text-gray-900'
                  : 'bg-gray-100 mr-8 text-gray-900'
              }`}
            >
              <p className="font-semibold text-sm mb-1">
                {msg.role === 'user' ? 'You' : 'Assistant'}
              </p>
              <p>{msg.content}</p>
            </div>
          ))}

          {currentResponse && (
            <div className="p-3 rounded-lg bg-gray-100 mr-8 text-gray-900">
              <p className="font-semibold text-sm mb-1">Assistant</p>
              <p>{currentResponse}</p>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Voice Control Panel */}
      <div className="w-1/2 flex flex-col items-center justify-center p-8 bg-gray-50">
        <h1 className="text-3xl font-bold mb-8 text-gray-900">Voice Mode</h1>

        <button
          onClick={toggleConversation}
          className={`w-40 h-40 rounded-full text-white font-semibold transition-all shadow-lg ${
            isActive
              ? 'bg-red-500 hover:bg-red-600 animate-pulse'
              : 'bg-blue-500 hover:bg-blue-600'
          }`}
        >
          <div className="text-5xl mb-2">{isActive ? '⏹' : '🎤'}</div>
          {/* <div className="text-sm">{isActive ? 'End' : 'Start'}</div> */}
        </button>

        {error && (
          <div className="mt-8 w-full max-w-md p-4 bg-red-100 border border-red-400 rounded">
            <p className="font-semibold text-red-700">Error:</p>
            <p className="text-red-600">{error}</p>
          </div>
        )}
      </div>
    </div>
  );
}