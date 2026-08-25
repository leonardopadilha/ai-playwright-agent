import "dotenv/config"
import { runAgent } from "./agent.js" 

await runAgent(
    "Vá até a Wikipédia em português, pesquise por 'Machine Learning', role a página e me diga quais são os 3 primeiros subtópicos do artigo",
    "https://pt.wikipedia.org"
)