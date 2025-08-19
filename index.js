import TelegramBot from "node-telegram-bot-api";
import fetch from "node-fetch";

const TOKEN = process.env.BOT_TOKEN;
const ADMIN_ID = process.env.ADMIN_ID; // your Telegram ID

const bot = new TelegramBot(TOKEN, { polling: false });
const BINANCE_BASE = "https://api.binance.com/api/v3";

// ----- Helpers -----
async function getTicker(symbol) {
  try {
    const res = await fetch(`${BINANCE_BASE}/ticker/24hr?symbol=${symbol}USDT`);
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

async function getUSDtoINR() {
  const forex = await fetch("https://api.exchangerate.host/convert?from=USD&to=INR");
  const { result } = await forex.json();
  return result;
}

async function getConversion(from, to, amount) {
  try {
    // if "to" is fiat
    if (to === "USD" || to === "INR") {
      const fromTicker = await fetch(`${BINANCE_BASE}/ticker/price?symbol=${from}USDT`).then(r => r.json());
      const usdPrice = parseFloat(fromTicker.price);
      let finalPrice = usdPrice;

      if (to === "INR") {
        const usdInr = await getUSDtoINR();
        finalPrice *= usdInr;
      }
      return amount * finalPrice;
    }

    // crypto → crypto
    const pair = `${from}${to}`;
    const ticker = await fetch(`${BINANCE_BASE}/ticker/price?symbol=${pair}`).then(r => r.json());
    return amount * parseFloat(ticker.price);
  } catch {
    return null;
  }
}

// ----- Commands -----

// /price
bot.onText(/\/price (.+)/, async (msg, match) => {
  const chatId = msg.chat.id;
  const symbol = match[1].toUpperCase();

  const data = await getTicker(symbol);
  if (!data) return bot.sendMessage(chatId, "⚠️ Could not fetch price.");

  const usdInr = await getUSDtoINR();
  const priceUSD = parseFloat(data.lastPrice).toFixed(2);
  const priceINR = (priceUSD * usdInr).toFixed(2);

  bot.sendMessage(
    chatId,
    `💰 ${symbol}/USDT\n\n` +
    `Price: $${priceUSD} | ₹${priceINR}\n` +
    `24h Change: ${data.priceChangePercent}%\n` +
    `High: ${data.highPrice} | Low: ${data.lowPrice}\n` +
    `Volume: ${data.volume}`
  );
});

// /convert
bot.onText(/\/convert (\d+\.?\d*) (\w+) (\w+)/, async (msg, match) => {
  const chatId = msg.chat.id;
  const amount = parseFloat(match[1]);
  const from = match[2].toUpperCase();
  const to = match[3].toUpperCase();

  const result = await getConversion(from, to, amount);
  if (!result) return bot.sendMessage(chatId, "⚠️ Conversion failed.");

  bot.sendMessage(chatId, `🔄 ${amount} ${from} = ${result.toFixed(4)} ${to}`);
});

// /broadcast (admin only)
bot.onText(/\/broadcast (.+)/, (msg, match) => {
  if (msg.from.id.toString() !== ADMIN_ID) return;
  const text = match[1];

  // WARNING: In real usage, you’d keep track of users in DB
  bot.sendMessage(ADMIN_ID, `📢 Broadcast sent: ${text}`);
});

// ----- Vercel handler -----
export default async function handler(req, res) {
  try {
    await bot.processUpdate(req.body);
  } catch (e) {
    console.error("Update error:", e);
  }
  res.status(200).send("ok");
}
