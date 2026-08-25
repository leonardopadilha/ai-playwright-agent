# AI Playwright Agent

Agente autônomo que navega em páginas web com base em instruções em linguagem natural. Ele opera em um ciclo de **ver → pensar → agir**: tira um screenshot da tela atual, envia essa imagem para um modelo de IA com visão (OpenAI `gpt-4o`), recebe de volta uma decisão em JSON (clicar, digitar, navegar, rolar ou concluir) e executa essa ação no navegador usando o Playwright — repetindo o processo até a tarefa ser concluída ou atingir o limite de passos.

## Funcionalidades

- Integração com a API de visão da OpenAI para decidir cada ação com base no que está na tela
- Automação real do navegador via Playwright (`click`, `type`, `navigate`, `scroll`)
- Fallbacks de seletor (CSS → texto visível → role) para maior robustez ao interagir com elementos
- Histórico de conversa mantido entre os passos, dando contexto à IA sobre o que já foi tentado
- Screenshot salvo a cada passo em `./screenshots/`
- Resposta final da tarefa exibida no console ao concluir

## Pré-requisitos

- [Node.js](https://nodejs.org/) 18 ou superior
- Uma chave de API da [OpenAI](https://platform.openai.com/api-keys)

## Instalação

```bash
npm install
npx playwright install chromium
```

O segundo comando baixa o binário do navegador que o Playwright controla (necessário apenas na primeira vez).

## Configuração

Crie um arquivo `.env` na raiz do projeto a partir do exemplo:

```bash
cp .env.example .env
```

E preencha com sua chave:

```
OPENAI_API_KEY=sk-...
```

> O `.env` está no `.gitignore` — nunca faça commit dele.

## Uso

A tarefa e a URL inicial são definidas em [`index.js`](./index.js):

```js
import "dotenv/config"
import { runAgent } from "./agent.js"

await runAgent(
  "Vá até a Wikipédia em português, pesquise por 'Machine Learning', role a página e me diga quais são os 3 primeiros subtópicos do artigo",
  "https://pt.wikipedia.org"
)
```

Edite a tarefa e/ou a URL conforme necessário e rode:

```bash
npm start
```

Ou em modo watch (reinicia automaticamente ao salvar alterações):

```bash
npm run dev
```

O navegador abre visível (não headless) para acompanhamento em tempo real, e é fechado automaticamente ao final da execução.

## Estrutura do projeto

```
.
├── agent.js         # Lógica do agente: screenshot, decisão da IA, execução da ação e loop principal
├── index.js         # Ponto de entrada — define a tarefa e a URL inicial
├── screenshots/      # Prints gerados a cada passo (ignorado pelo git)
├── .env.example      # Modelo de variáveis de ambiente
└── package.json
```

## Como funciona

1. **Ver** — `screenshot()` captura a tela atual do navegador e converte para base64.
2. **Pensar** — `askOpenAI()` envia essa imagem, a tarefa e o histórico para a OpenAI, que responde em JSON com a próxima ação.
3. **Agir** — `executeAction()` traduz essa decisão em uma ação real no navegador via Playwright.
4. O ciclo se repete (`runAgent()`) até a IA sinalizar `action: "done"` ou o número máximo de passos (`maxSteps`, padrão 12) ser atingido.

## Créditos

Este projeto foi desenvolvido com o auxílio do curso [QA do Futuro: Automação Inteligente com Playwright e IA](https://www.udemy.com/course/qa-do-futuro-automacao-inteligente-com-playwright-e-ia), na Udemy.

## Licença

ISC
