import "dotenv/config";

const key = process.env.GROQ_API_KEY?.trim();

if (!key) {
  console.log("API KEY NOT FOUND");
  process.exit(1);
}

const response = await fetch(
  "https://api.groq.com/openai/v1/models",
  {
    headers: {
      Authorization: `Bearer ${key}`
    }
  }
);

console.log("HTTP STATUS:", response.status);

const result = await response.json();

if (response.ok) {
  console.log("AVAILABLE MODELS:");
  console.log(result.data.map(model => model.id).join("\n"));
} else {
  console.log("ERROR:");
  console.log(result);
}