// Pinned versions, models and tuning. Sizes in MB (10^6 bytes) as downloaded.
export const LIB = {
  transformers: 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js',
  ort: 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.0-dev.20260914-8d85527a0/dist/', // the exact build transformers 4.3.2 uses, so the wasm is downloaded once
  phonemizer: 'https://cdn.jsdelivr.net/npm/phonemizer@1.2.1/dist/phonemizer.js'
}
export const MODELS = {
  vad: { id: 'onnx-community/silero-vad', rev: 'e71cae966052b992a7eca6b17738916ce0eca4ec', file: 'onnx/model.onnx', mb: 2.2 },
  stt: { id: 'onnx-community/moonshine-base-ONNX', rev: 'b1e9b6aae3c3c7298f10c3798393fdf38e8fbbad', mb: 66.9, mbGpu: 86.9 },
  sttSmall: { id: 'onnx-community/moonshine-tiny-ONNX', rev: 'a6da1241cd305dcd64eab1edbd615f2bb9aabb95', mb: 32.1 },
  embed: { id: 'Xenova/all-MiniLM-L6-v2', rev: '751bff37182d3f1213fa05d7196b954e230abad9', mb: 23.7 },
  tts: { id: 'onnx-community/Kokoro-82M-v1.0-ONNX-timestamped', rev: 'dd4401a9add81ac692d20e240d22ec9dda82cc29', gpu: 'onnx/model_fp16.onnx', cpu: 'onnx/model_quantized.onnx', mbGpu: 163.8, mbCpu: 92.9 },
  llm: { id: 'onnx-community/LFM2.5-350M-ONNX', rev: '7dd4999565b0342c381ba90a3d8fc467d6df19c4', dtype: 'q4f16', mb: 258.4 }
}
export const RUNTIME_MB = 5.1 // library code and wasm, compressed
// Pip's voice: Kokoro "Heart", spoken a little slower and played back a little faster, which lifts pitch and formants
// together (about 1.5 semitones) so he sounds smaller without sounding processed.
export const VOICE = { name: 'af_heart', speed: 0.97, rate: 1.09, robot: 0.10 }
export const TURN = { // seconds
  speculate: 0.14,    // silence after which we already start transcribing and thinking
  commit: 0.42,       // silence that ends the turn when the request sounds complete
  commitSlow: 0.85,   // ... when it does not ("refund Maya and ...")
  maxUtterance: 14, preRoll: 0.4, minSpeech: 0.16,
  on: 0.5, off: 0.35, // Silero thresholds while Pip is quiet
  onTalking: 0.7, bargeFrames: 3, // stricter while Pip is talking (32 ms frames)
  fade: 0.09
}
