import "dotenv/config";
import Groq from "groq-sdk";

const client = new Groq({
  apiKey: process.env.GROQ_API_KEY
});

async function main() {
  try {
    const response = await client.chat.completions.create({
      model: "openai/gpt-oss-120b",
      messages: [
        {
          role: "user",
          content: "سلام! خودت را معرفی کن و بگو اتصال برقرار است."
        }
      ],
      max_completion_tokens: 256
    });

    console.log("\nپاسخ هوش مصنوعی:\n");
    console.log(response.choices[0].message.content);

  } catch (error) {
    console.error("API Error:", error.status, error.message);
  }
}

main();