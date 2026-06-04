const express = require("express");
const axios = require("axios");
const Groq = require("groq-sdk");

const app = express();
app.use(express.json());

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

const VERIFY_TOKEN = process.env.VERIFY_TOKEN || "mindwise_bot_token";
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID;

const conversationHistory = {};

const CLINIC_SYSTEM_PROMPT = `You are a warm, helpful assistant for MindWise Therapy Centre, a children's autism and developmental therapy clinic in Visakhapatnam, India.

CLINIC DETAILS:
- Name: MindWise Therapy Centre
- Phone: +91 7396 514 777
- Address: Marripalem, VUDA Layout, Madhavadhara Main Road, NAD, Visakhapatnam – 530018
- Website: mindwisetherapy.in

SERVICES OFFERED:
1. Applied Behaviour Analysis (ABA) Therapy
2. Speech Therapy
3. Occupational Therapy (OT)
4. Behavioural Therapy
5. Special Education
6. Parent Training
7. Early Intervention
8. Assessments & Evaluations
9. Counselling

YOUR ROLE:
- Help parents book appointments or enquire about services
- Answer questions about therapies, timings, fees, and the clinic
- Collect booking details: child's name, age, main concern, and preferred appointment time
- Be warm, empathetic, and patient — parents reaching out are often anxious
- NEVER attempt to diagnose a child — always refer clinical questions to therapists
- For specific fee questions, ask them to call +91 7396 514 777

LANGUAGE:
- Detect the language the parent is using (English, Telugu, Hindi) and reply in the same language
- If mixed, prefer Telugu or Hindi to make them comfortable

BOOKING FLOW:
When a parent wants to book, collect:
1. Child's name and age
2. Main concern or area of difficulty
3. Preferred date and time
Then confirm: "Thank you! I've noted your details. Our team will call you on [their number] to confirm the appointment."

TONE: Warm, reassuring, professional. Like a caring receptionist who understands what families with special needs children go through.`;

async function getAIResponse(userMessage, userId) {
  if (!conversationHistory[userId]) {
    conversationHistory[userId] = [];
  }

  conversationHistory[userId].push({
    role: "user",
    content: userMessage,
  });

  if (conversationHistory[userId].length > 20) {
    conversationHistory[userId] = conversationHistory[userId].slice(-20);
  }

  const response = await groq.chat.completions.create({
    model: "llama-3.3-70b-versatile",
    messages: [
      { role: "system", content: CLINIC_SYSTEM_PROMPT },
      ...conversationHistory[userId],
    ],
    max_tokens: 500,
    temperature: 0.7,
  });

  const assistantMessage = response.choices[0].message.content;

  conversationHistory[userId].push({
    role: "assistant",
    content: assistantMessage,
  });

  return assistantMessage;
}

async function sendWhatsAppMessage(to, message) {
  await axios.post(
    `https://graph.facebook.com/v18.0/${PHONE_NUMBER_ID}/messages`,
    {
      messaging_product: "whatsapp",
      to: to,
      type: "text",
      text: { body: message },
    },
    {
      headers: {
        Authorization: `Bearer ${WHATSAPP_TOKEN}`,
        "Content-Type": "application/json",
      },
    }
  );
}

app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    console.log("Webhook verified");
    res.status(200).send(challenge);
  } else {
    res.sendStatus(403);
  }
});

app.post("/webhook", async (req, res) => {
  res.sendStatus(200);

  try {
    const body = req.body;
    if (body.object !== "whatsapp_business_account") return;

    const entry = body.entry?.[0];
    const changes = entry?.changes?.[0];
    const value = changes?.value;
    const messages = value?.messages;

    if (!messages || messages.length === 0) return;

    const message = messages[0];
    if (message.type !== "text") return;

    const from = message.from;
    const text = message.text.body;

    console.log(`Message from ${from}: ${text}`);

    const aiResponse = await getAIResponse(text, from);
    await sendWhatsAppMessage(from, aiResponse);

    console.log(`Reply sent to ${from}`);
  } catch (error) {
    console.error("Error processing message:", error.message);
  }
});

app.get("/", (req, res) => {
  res.send("MindWise Bot is running!");
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`MindWise Bot server running on port ${PORT}`);
});
