import { createGroqClient, defaultModel, publicError } from './server.mjs';

const client = createGroqClient();
if (!client) {
  console.error('کلید GROQ_API_KEY در فایل .env تنظیم نشده است.');
  process.exitCode = 1;
} else {
  try {
    const { data } = await client.models.list();
    const ids = data.map(({ id }) => id);
    console.log('مدل‌های در دسترس', ids.join('\n'));
    if (!ids.includes(defaultModel)) {
      console.error('مدل پیش‌فرض در فهرست نیست', defaultModel);
      process.exitCode = 1;
    }
  } catch (error) {
    console.error(publicError(error).message);
    process.exitCode = 1;
  }
}
