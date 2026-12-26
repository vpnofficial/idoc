import { createGroqClient, defaultModel, publicError } from './server.mjs';

// Keep automatic Node test discovery offline. Run with node test.mjs for a live reply.
if (!process.env.NODE_TEST_CONTEXT) {
  const client = createGroqClient();
  if (!client) {
    console.error('کلید GROQ_API_KEY در فایل .env تنظیم نشده است.');
    process.exitCode = 1;
  } else {
    try {
      const response = await client.chat.completions.create({
        model: defaultModel,
        messages: [{ role: 'user', content: 'سلام! فقط در یک جمله به فارسی سلام کن.' }],
        max_completion_tokens: 512,
      });
      const reply = response.choices[0]?.message?.content;
      if (!reply?.trim()) throw new Error();
      console.log(reply);
    } catch (error) {
      console.error(publicError(error).message);
      process.exitCode = 1;
    }
  }
}
