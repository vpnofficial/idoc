import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

// Published GGUF for Qwen3-1.7B, Apache 2.0, quantized by bartowski.
const name = 'Qwen_Qwen3-1.7B-Q4_K_M.gguf';
const checksum = '72c5c3cb38fa32d5256e2fe30d03e7a64c6c79e668ad84057e3bd66e250b24fb';
const path = fileURLToPath(new URL('./models/' + name, import.meta.url));
await mkdir(new URL('./models/', import.meta.url), { recursive: true });
if (await stat(path).catch(() => null)) {
  console.log('Local model already installed.');
} else {
  const temp = path + '.' + process.pid + '.part';
  try {
    console.log('Downloading Qwen3 1.7B Q4_K_M (1.28 GB)…');
    const response = await fetch('https://huggingface.co/bartowski/Qwen_Qwen3-1.7B-GGUF/resolve/main/' + name);
    if (!response.ok) throw new Error('Download failed (HTTP ' + response.status + ')');
    const digest = createHash('sha256');
    await pipeline(response.body, async function* (chunks) {
      for await (const chunk of chunks) {
        digest.update(chunk);
        yield chunk;
      }
    }, createWriteStream(temp, { flags: 'wx' }));
    if (digest.digest('hex') !== checksum) throw new Error('Model checksum mismatch');
    await rename(temp, path);
    console.log('Local model installed. Restart the server to use it.');
  } finally {
    await rm(temp, { force: true });
  }
}
