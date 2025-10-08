# Troubleshooting Guide

## Audio Encoding Issues

### Error: `Runtime EncodingError: Unable to decode audio data`

**Root Cause**:
- MediaRecorder API produces WebM/Opus format by default, not WAV
- Whisper's `transcribe()` method struggles with BytesIO objects containing WebM data

**Solutions**:

1. **Use Temporary Files** (Recommended - already implemented)
   ```python
   # Save to temp file first
   with tempfile.NamedTemporaryFile(suffix='.webm', delete=False) as temp_audio:
       temp_audio.write(data)
       temp_path = temp_audio.name

   segments, _ = whisper_model.transcribe(temp_path)
   os.unlink(temp_path)  # Clean up
   ```

2. **Install FFmpeg** (Better format support)
   ```bash
   brew install ffmpeg
   ```
   Faster-Whisper uses FFmpeg internally for better audio decoding.

3. **Convert on Frontend** (More complex)
   Use Web Audio API to convert to WAV before sending

## Other Common Issues

### Whisper is Slow

**Solutions**:
- Use smaller model: `WhisperModel("tiny")` or `WhisperModel("base")`
- Enable GPU on Mac: `WhisperModel("base", device="auto", compute_type="int8")`
- Reduce beam size: `transcribe(audio, beam_size=1)`

### Ollama Connection Refused

**Check**:
```bash
# Verify Ollama is running
curl http://localhost:11434/api/generate -d '{
  "model": "mistral",
  "prompt": "test"
}'

# Start Ollama if not running
ollama serve
```

### No Audio Playback from TTS

**Possible Causes**:
1. Browser doesn't support raw PCM audio
2. AudioContext decoding failure

**Solution**: Add error handling
```typescript
context.decodeAudioData(audioBuffer,
  (buffer) => {
    // Success
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.start();
  },
  (error) => {
    console.error('Audio decode error:', error);
  }
);
```

### WebSocket Connection Fails

**Check**:
1. Backend is running: `curl http://localhost:8000/health`
2. CORS settings in backend allow `http://localhost:3000`
3. WebSocket URL is correct in frontend

### MediaRecorder Not Supported

**Error**: `MediaRecorder is not defined`

**Solution**: Check browser compatibility or use HTTPS
```typescript
if (!navigator.mediaDevices || !window.MediaRecorder) {
  alert('Your browser does not support audio recording');
  return;
}
```

### Empty Transcription

**Causes**:
- Audio too short
- Background noise only
- Microphone not working

**Debug**:
```python
# Check audio duration
segments, info = whisper_model.transcribe(temp_path)
print(f"Duration: {info.duration}s, Language: {info.language}")
```

### High Latency

**Optimization Checklist**:
- [ ] Use `whisper tiny` or `base` model
- [ ] Set `beam_size=1` for faster decoding
- [ ] Limit LLM max_tokens (e.g., 150)
- [ ] Use streaming TTS instead of full synthesis
- [ ] Check network latency between services

### Piper TTS Not Found

**Error**: `piper: command not found`

**Solutions**:
```bash
# Install piper-tts via pip
pip install piper-tts

# Or download binary
wget https://github.com/rhasspy/piper/releases/download/v1.2.0/piper_macos_arm64.tar.gz
tar -xzf piper_macos_arm64.tar.gz
sudo mv piper /usr/local/bin/
```

### Memory Issues

**Symptoms**: System freezing, OOM errors

**Solutions**:
- Close unused applications
- Use smaller Whisper model
- Limit concurrent WebSocket connections
- Add memory limits to Docker containers

## Debugging Tips

### Enable Verbose Logging

```python
import logging
logging.basicConfig(level=logging.DEBUG)

# In websocket handler
print(f"Received {len(data)} bytes")
print(f"Transcribed: {text}")
print(f"LLM response length: {len(response_text)}")
```

### Test Components Individually

**Test Whisper**:
```python
from faster_whisper import WhisperModel
model = WhisperModel("base")
segments, _ = model.transcribe("test.webm")
print([s.text for s in segments])
```

**Test Ollama**:
```python
import ollama
response = ollama.chat(model='mistral', messages=[{'role': 'user', 'content': 'Hello'}])
print(response['message']['content'])
```

**Test Piper**:
```bash
echo "Hello world" | piper --model models/piper/en_US-lessac-medium.onnx --output-raw > test.wav
```

### Check Audio Format

```bash
# Install ffprobe
brew install ffmpeg

# Check audio file details
ffprobe your_audio.webm
```

## Performance Benchmarks

Expected latencies on M4 MacBook Air:

| Component | Expected Time |
|-----------|---------------|
| Audio recording | ~2-5 seconds |
| Whisper (base) | 300-800ms |
| Ollama Mistral | 50-150ms/token |
| Piper TTS | 400-1000ms |
| **Total RTT** | **~2-4 seconds** |

If you're seeing much higher latencies, check the individual components.
