from fastapi import FastAPI, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from faster_whisper import WhisperModel
import ollama
import subprocess
import asyncio
import json
import io
import wave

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

            # Step 1: STT - Convert speech to text
            audio_file = io.BytesIO(data)
            segments, _ = whisper_model.transcribe(audio_file, beam_size=5)
            text = " ".join([segment.text for segment in segments])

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

            # Step 3: TTS - Convert response to speech
            tts_process = subprocess.Popen(
                [
                    "piper",
                    "--model", "models/piper/en_US-lessac-medium.onnx",
                    "--output-raw"
                ],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE
            )

            audio_output, _ = tts_process.communicate(input=response_text.encode())

            # Send audio back to client
            await websocket.send_bytes(audio_output)

    except Exception as e:
        print(f"Error: {e}")
    finally:
        await websocket.close()

@app.get("/health")
async def health():
    return {"status": "ok"}