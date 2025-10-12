# Voice AI System

A real-time voice-powered AI assistant with progressive transcription and streaming responses.

## Overview

This application enables natural voice conversations with an AI assistant using a complete streaming pipeline:

**Voice Input → Progressive Transcription → Incremental LLM Processing → Real-time TTS → Audio Output**

### Key Features

- **Progressive Streaming Transcription**: See your words transcribed in real-time as you speak, with partial transcripts updating every 2 seconds
- **Voice Activity Detection (VAD)**: Automatically detects when you start/stop speaking with 1-second silence detection
- **Incremental LLM Processing**: The AI assistant begins processing and responding immediately after your final transcript
- **Sentence-by-Sentence TTS Streaming**: Audio responses are generated and played back as soon as complete sentences are available
- **Conversation History**: Full context is maintained across the entire conversation
- **Split-Screen UI**: Live chat transcript on the left, voice controls on the right

## Architecture

### Backend (FastAPI + Python)
- **WebSocket Server**: Real-time bidirectional communication
- **Whisper (faster-whisper)**: Speech-to-text transcription with VAD filtering
- **Ollama (Mistral)**: Streaming LLM for conversational responses
- **Piper TTS**: High-quality text-to-speech synthesis
- **Progressive Processing**: Handles both partial and final transcription states

### Frontend (Next.js + React + TypeScript)
- **MediaRecorder API**: Captures audio in 500ms chunks for streaming
- **Web Audio API**: Real-time audio analysis and playback queue management
- **WebSocket Client**: Handles transcript updates, LLM chunks, and audio streams
- **Visual Feedback**: Shows recording status, progressive transcripts, and processing indicators

## How It Works

1. **Recording Phase**:
   - Audio level monitoring detects speech above threshold
   - MediaRecorder starts capturing 500ms audio chunks
   - Chunks stream to backend immediately
   - Progressive transcription requests sent every 2 seconds

2. **Transcription Phase**:
   - Backend accumulates audio chunks while streaming
   - Partial transcripts displayed with dashed blue border
   - 1 second of silence triggers final transcription
   - Final transcript added to conversation history

3. **Response Generation Phase**:
   - LLM begins streaming response immediately
   - Text chunks sent to frontend for display
   - Complete sentences trigger TTS generation
   - Audio chunks queued and played sequentially

4. **Audio Playback Phase**:
   - Web Audio API manages playback queue
   - Smooth transition between audio chunks
   - Continues until all response audio is played

## Setup & Running

### Start Ollama
```bash
cd backend
ollama serve
```

### Start Backend
```bash
cd backend
source venv/bin/activate
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

### Start Frontend
```bash
cd frontend
npm run dev
```

Access the application at `http://localhost:3000`

## Technical Highlights

- **Low Latency**: Progressive transcription and incremental processing minimize wait times
- **Streaming Architecture**: Data flows continuously through the entire pipeline
- **Smart Buffering**: Audio chunks accumulated during speech, transcribed on silence
- **State Management**: Clean separation of partial vs. final transcripts
- **Error Handling**: Graceful degradation with user-friendly error messages


