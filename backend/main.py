from fastapi import FastAPI, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from faster_whisper import WhisperModel
import ollama
import asyncio
import json
import io
import tempfile
import os
import wave
import struct

app = FastAPI()

# CORS for Next.js frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize models
# "mps" (Metal Performance Shaders) for Mac, "cuda" for NVIDIA GPUs, "cpu" for CPU
whisper_model = WhisperModel("base", device="cpu", compute_type="int8")

@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()

    try:
        while True:
            # Receive audio data from client
            data = await websocket.receive_bytes()

            # Save to temporary file (Whisper handles various formats better with files)
            with tempfile.NamedTemporaryFile(suffix='.webm', delete=False) as temp_audio:
                temp_audio.write(data)
                temp_path = temp_audio.name

            try:
                # Step 1: STT - Convert speech to text
                segments, _ = whisper_model.transcribe(temp_path, beam_size=5)
                text = " ".join([segment.text for segment in segments])
            finally:
                # Clean up temp file
                if os.path.exists(temp_path):
                    os.unlink(temp_path)

            if not text.strip():
                continue

            await websocket.send_json({"type": "transcript", "text": text})

            # Step 2 & 3: LLM + TTS - Stream response and convert to audio in real-time
            try:
                from piper import PiperVoice
                import re

                # Initialize Piper voice once
                voice = PiperVoice.load("models/piper/en_US-lessac-medium.onnx")

                response_text = ""
                text_buffer = ""
                sentence_endings = re.compile(r'[.!?]\s*')

                stream = ollama.chat(
                    model='mistral',
                    messages=[{'role': 'user', 'content': text}],
                    stream=True,
                )

                for chunk in stream:
                    content = chunk['message']['content']
                    response_text += content
                    text_buffer += content

                    # Send text chunk to frontend
                    await websocket.send_json({"type": "llm_chunk", "text": content})

                    # Check if we have a complete sentence
                    sentences = sentence_endings.split(text_buffer)

                    # Process complete sentences (all but the last fragment)
                    for i in range(len(sentences) - 1):
                        sentence = sentences[i].strip()
                        if sentence:
                            print(f"Generating TTS for sentence: {sentence[:50]}...")

                            # Generate audio for this sentence and stream it
                            audio_data = io.BytesIO()
                            with wave.open(audio_data, 'wb') as wav_file:
                                wav_file.setnchannels(1)
                                wav_file.setsampwidth(2)
                                wav_file.setframerate(voice.config.sample_rate)

                                for audio_chunk in voice.synthesize(sentence):
                                    wav_file.writeframes(audio_chunk.audio_int16_bytes)

                            # Send audio chunk to frontend
                            audio_bytes = audio_data.getvalue()
                            if len(audio_bytes) > 44:  # More than WAV header
                                await websocket.send_json({"type": "audio_chunk_start"})
                                await websocket.send_bytes(audio_bytes)

                    # Keep the last incomplete fragment in buffer
                    text_buffer = sentences[-1] if sentences else ""

                # Process any remaining text in buffer
                if text_buffer.strip():
                    print(f"Generating TTS for final fragment: {text_buffer[:50]}...")
                    audio_data = io.BytesIO()
                    with wave.open(audio_data, 'wb') as wav_file:
                        wav_file.setnchannels(1)
                        wav_file.setsampwidth(2)
                        wav_file.setframerate(voice.config.sample_rate)

                        for audio_chunk in voice.synthesize(text_buffer):
                            wav_file.writeframes(audio_chunk.audio_int16_bytes)

                    audio_bytes = audio_data.getvalue()
                    if len(audio_bytes) > 44:
                        await websocket.send_json({"type": "audio_chunk_start"})
                        await websocket.send_bytes(audio_bytes)

                # Signal end of audio stream
                await websocket.send_json({"type": "audio_complete"})

            except ImportError:
                print("piper-tts not installed, using fallback")
                await websocket.send_json({
                    "type": "error",
                    "message": "TTS not available. Install: pip install piper-tts"
                })
            except Exception as tts_error:
                print(f"TTS Error: {tts_error}")
                await websocket.send_json({"type": "error", "message": f"TTS failed: {str(tts_error)}"})

    except Exception as e:
        print(f"WebSocket Error: {e}")
        import traceback
        traceback.print_exc()
        try:
            await websocket.send_json({"type": "error", "message": str(e)})
        except:
            pass
    finally:
        await websocket.close()

@app.get("/health")
async def health():
    return {"status": "ok"}