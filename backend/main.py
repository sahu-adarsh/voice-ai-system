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

            # Step 2: LLM - Generate response
            response_text = ""
            stream = ollama.chat(
                model='mistral',
                messages=[{'role': 'user', 'content': text}],
                stream=True,
            )

            for chunk in stream:
                content = chunk['message']['content']
                response_text += content
                await websocket.send_json({"type": "llm_chunk", "text": content})

            # Step 3: TTS - Convert response to speech using Python library
            print(f"Generating TTS for: {response_text[:50]}...")

            try:
                from piper import PiperVoice

                # Initialize Piper voice
                voice = PiperVoice.load("models/piper/en_US-lessac-medium.onnx")

                # Create temp WAV file
                with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as temp_wav:
                    temp_wav_path = temp_wav.name

                # Generate speech and save to WAV
                with wave.open(temp_wav_path, 'wb') as wav_file:
                    # Configure WAV file parameters for Piper output
                    wav_file.setnchannels(1)  # Mono audio
                    wav_file.setsampwidth(2)  # 16-bit audio
                    wav_file.setframerate(voice.config.sample_rate)

                    # Synthesize returns AudioChunk objects with audio_int16_bytes
                    for audio_chunk in voice.synthesize(response_text):
                        wav_file.writeframes(audio_chunk.audio_int16_bytes)

                # Read and send WAV file
                if os.path.exists(temp_wav_path) and os.path.getsize(temp_wav_path) > 44:  # More than just WAV header
                    with open(temp_wav_path, 'rb') as f:
                        audio_output = f.read()

                    print(f"Sending {len(audio_output)} bytes of audio")
                    await websocket.send_bytes(audio_output)

                    # Clean up
                    os.unlink(temp_wav_path)
                else:
                    print(f"TTS generated insufficient audio: {os.path.getsize(temp_wav_path) if os.path.exists(temp_wav_path) else 0} bytes")

            except ImportError:
                print("piper-tts not installed, using fallback")
                # Fallback: send empty audio or error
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