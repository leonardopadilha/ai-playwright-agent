import OpenAI from "openai";
import { chromium } from "playwright";
import fs from "fs";
import path from "path";

const client = new OpenAI();

fs.mkdirSync("screenshots", { recursive: true });

async function screenshot(page, step) {
  const filePath = path.join("screenshots", `step-${String(step).padStart(2, "0")}.png`);
  await page.screenshot({ path: filePath, fullPage: false });
  const buffer = fs.readFileSync(filePath);
  return buffer.toString("base64");
}

async function askOpenAI(task, screenshotBase64, history) {
  const systemPrompt = `
Você é um agente de browser. Sua tarefa é: "${task}"

Você receberá screenshots da tela atual. Responda SEMPRE em JSON com este formato exato (sem markdown, sem texto fora do JSON):
{
  "thought": "o que você está observando e por que vai fazer isso",
  "action": "click | type | navigate | scroll | done",
  "selector": "seletor CSS ou texto visível (para click/type)",
  "value": "texto a digitar (só para action=type) ou URL completa (para navigate)",
  "answer": "resposta final completa à tarefa (só quando action=done; caso contrário null)",
  "done": false
}

Regras:
- Se a tarefa estiver concluída, use action=done e done=true
- Quando action=done, preencha "answer" com a resposta COMPLETA e detalhada que a tarefa pediu (ex: liste explicitamente os itens solicitados, com base no que está visível na tela). Nunca deixe "answer" vazio ou genérico quando done=true.
- Prefira seletores robustos: [name="q"], [aria-label="..."], role=button, texto visível exato
- Para campos de busca do Google use selector: [name="q"]
- Para o botão de busca do Google use selector: [name="btnK"] ou pressione Enter após digitar
- Seja objetivo no "thought" — máximo 2 frases
- Nunca repita a mesma ação duas vezes seguidas
`.trim();

  const messages = [
    { role: "system", content: systemPrompt },
    ...history,
    {
      role: "user",
      content: [
        {
          type: "text",
          text: "Esta é a tela atual. O que você vai fazer agora?",
        },
        {
          type: "image_url",
          image_url: {
            url: `data:image/png;base64,${screenshotBase64}`,
          },
        },
      ],
    },
  ];

  const response = await client.chat.completions.create({
    model: "gpt-4o",
    max_tokens: 512,
    response_format: { type: "json_object" },
    messages,
  });

  const text = response.choices[0].message.content;
  const clean = text.replace(/```json|```/g, "").trim();

  try {
    return JSON.parse(clean);
  } catch {
    // Tenta extrair JSON da resposta mesmo com texto ao redor
    const match = clean.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
    throw new Error(`Resposta inválida da IA: ${clean.slice(0, 200)}`);
  }
}

async function executeAction(page, decision) {
  const { action, selector, value } = decision;

  switch (action) {
    case "navigate":
      await page.goto(value, { waitUntil: "domcontentloaded", timeout: 15000 });
      await page.waitForTimeout(1500);
      break;

    case "click":
      try {
        await page.click(selector, { timeout: 5000 });
      } catch {
        try {
          await page.getByText(selector, { exact: false }).first().click({ timeout: 3000 });
        } catch {
          console.log(`   ⚠️  Não encontrou "${selector}" — tentando pela role...`);
          await page.getByRole("button", { name: selector }).first().click({ timeout: 3000 });
        }
      }
      await page.waitForTimeout(1200);
      break;

    case "type":
      try {
        await page.fill(selector, value);
      } catch {
        try {
          await page.getByLabel(selector, { exact: false }).fill(value);
        } catch {
          await page.keyboard.type(value);
        }
      }
      await page.waitForTimeout(800);
      // Pressiona Enter após digitar em campos de busca
      if (selector.includes("q") || selector.includes("search") || selector.includes("busca")) {
        await page.keyboard.press("Enter");
        await page.waitForLoadState("domcontentloaded").catch(() => {});
        await page.waitForTimeout(2000);
      }
      break;

    case "scroll":
      await page.evaluate(() => window.scrollBy(0, 500));
      await page.waitForTimeout(800);
      break;

    case "done":
      break;

    default:
      console.log(`   ⚠️  Ação desconhecida: ${action}`);
  }
}

function printStep(step, decision) {
  const icons = { click: "🖱 ", type: "⌨️ ", navigate: "🌐", scroll: "📜", done: "✅" };
  const icon = icons[decision.action] || "⚡";
  console.log(`\n${icon}  Step ${step}`);
  console.log(`💭 ${decision.thought}`);

  if (decision.action === "navigate") {
    console.log(`   → Navegar para: ${decision.value}`);
  } else if (decision.action === "type") {
    console.log(`   → Digitar "${decision.value}" em: ${decision.selector}`);
  } else if (decision.action === "click") {
    console.log(`   → Clicar em: ${decision.selector}`);
  } else if (decision.action === "scroll") {
    console.log(`   → Rolar a página`);
  } else if (decision.action === "done") {
    console.log(`   → Tarefa concluída`);
    if (decision.answer) {
      console.log(`\n📌 Resposta:\n${decision.answer}`);
    }
  }
}

export async function runAgent(task, startUrl, maxSteps = 12) {
  console.clear();
  console.log("╔══════════════════════════════════════════════╗");
  console.log("║         🤖  AI PLAYWRIGHT AGENT              ║");
  console.log("╚══════════════════════════════════════════════╝");
  console.log(`\n📋 Tarefa: ${task}`);
  console.log(`🌐 Início: ${startUrl}`);
  console.log(`🔢 Máx. steps: ${maxSteps}`);
  console.log("\n" + "─".repeat(48));

  const browser = await chromium.launch({
    headless: false,
    slowMo: 600,
    args: ["--start-maximized"],
  });

  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    locale: "pt-BR",
  });

  const page = await context.newPage();

  try {
    await page.goto(startUrl, { waitUntil: "domcontentloaded", timeout: 15000 });
    await page.waitForTimeout(1500);
  } catch (err) {
    console.error(`❌ Não foi possível abrir ${startUrl}: ${err.message}`);
    await browser.close();
    return;
  }

  const history = [];
  let step = 0;
  let done = false;
  let finalAnswer = null;

  while (step < maxSteps && !done) {
    step++;

    const imgBase64 = await screenshot(page, step);

    let decision;
    try {
      decision = await askOpenAI(task, imgBase64, history);
    } catch (err) {
      console.error(`\n❌ Erro na IA (step ${step}): ${err.message}`);
      break;
    }

    printStep(step, decision);

    // Adiciona ao histórico
    history.push({
      role: "user",
      content: [
        { type: "text", text: "Esta é a tela atual. O que você vai fazer agora?" },
        {
          type: "image_url",
          image_url: { url: `data:image/png;base64,${imgBase64}` },
        },
      ],
    });
    history.push({
      role: "assistant",
      content: JSON.stringify(decision),
    });

    if (decision.done || decision.action === "done") {
      done = true;
      finalAnswer = decision.answer || null;
      break;
    }

    try {
      await executeAction(page, decision);
    } catch (err) {
      console.log(`   ⚠️  Erro ao executar ação: ${err.message}`);
    }
  }

  console.log("\n" + "─".repeat(48));

  if (done) {
    console.log("✅ Agente finalizou a tarefa com sucesso!");
    if (finalAnswer) {
      console.log(`\n📌 Resposta final:\n${finalAnswer}`);
    }
  } else {
    console.log(`⏹  Agente parou após ${step} steps.`);
  }

  console.log(`📁 Screenshots salvas em ./screenshots/`);
  console.log("\nFechando o browser em 3 segundos...\n");

  await new Promise((resolve) => setTimeout(resolve, 3000));
  await browser.close();
}
