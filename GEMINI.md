# GEMINI.md — Kaggle AI Copilot (v1 Spec)

## 1. Visão Geral do Produto
Extensão de navegador (Chrome Manifest V3) **zero-backend** que adiciona um copiloto de Inteligência Artificial diretamente aos notebooks do Kaggle. O usuário traz sua própria chave de API (BYOK: Gemini ou DeepSeek) ou conecta a uma instância local do Ollama (`localhost:11434`).

## 2. Arquitetura e Fluxo de Dados
A extensão opera exclusivamente no lado do cliente, dividida em três contextos isolados do Chrome:

1. **Content Script (`content.js` + `styles.css`):**
   - Executa dentro do `<iframe>` do editor Jupyter/Kaggle (`https://*.jupyter-proxy.kaggle.net/*`) via `"all_frames": true`.
   - Usa `MutationObserver` para detectar outputs de erro (`.jp-OutputArea-output[data-mime-type="application/vnd.jupyter.stderr"]`, `.output_error`).
   - Injeta o botão `.kaggle-ai-fix-btn` na célula com erro.
   - Responde à mensagem `EXTRACT_NOTEBOOK` varrendo todas as células do DOM (`.jp-Cell, .cell`) e concatenando as linhas de código (`.view-line, .CodeMirror-line`).

2. **Background Service Worker (`background.js`):**
   - Atua como roteador entre o `content.js` e o Side Panel.
   - Ao receber `ANALYZE_ERROR`, salva o payload em `chrome.storage.local.set({ pendingErrorContext })` (prevenção de race condition), abre o painel via `chrome.sidePanel.open({ tabId })` e dispara `RENDER_ERROR_CONTEXT`.

3. **Side Panel UI (`sidepanel/sidepanel.html` + `sidepanel/sidepanel.js`):**
   - Gerencia configurações (`provider`, `model`, `apiKey`) em `chrome.storage.local`.
   - Executa requisições `fetch` diretamente da extensão (contornando restrições de CORS da página do Kaggle).
   - Renderiza respostas com parser próprio de blocos de código e botão de cópia rápida.

## 3. Restrições Técnicas Inegociáveis (Guardrails)
- **Zero Build Step na v1:** Manter JavaScript puro (Vanilla ES2022), HTML e CSS sem bundlers (`webpack`, `vite`) ou `node_modules` para facilitar carga direta via `chrome://extensions`.
- **Content Security Policy (CSP) Manifest V3:** É terminantemente proibido importar scripts externos via CDN (`<script src="https://...">`). Toda manipulação de DOM e formatação de Markdown deve ser feita localmente com `document.createElement` e `textContent` (nunca `innerHTML` com strings não sanitizadas de LLMs).
- **Suporte a Iframes:** O Kaggle renderiza o notebook dentro de um iframe cross-origin (`jupyter-proxy.kaggle.net`). Qualquer regra no `manifest.json` para `content_scripts` DEVE manter `"all_frames": true`.
- **Compatibilidade Ollama:** Ao testar com Ollama local no Linux/macOS/Windows, o daemon precisa permitir a origem da extensão (`OLLAMA_ORIGINS="chrome-extension://*"` ou `"*"`).

## 4. Contrato de Mensagens (`chrome.runtime` / `chrome.tabs`)
- `ANALYZE_ERROR` (`content.js` -> `background.js`):
  `{ type: "ANALYZE_ERROR", payload: { code: string, error: string } }`
- `RENDER_ERROR_CONTEXT` (`background.js` -> `sidepanel.js`):
  `{ type: "RENDER_ERROR_CONTEXT", payload: { code: string, error: string } }`
- `EXTRACT_NOTEBOOK` (`sidepanel.js` -> `content.js`):
  Request: `{ type: "EXTRACT_NOTEBOOK" }`
  Response: `{ code: string, cellCount: number }`

## 5. Roadmap de Evolução (Pós-v1)
- **v1.1 (Contexto de Dados):** Injetar automaticamente um snippet invisível ou ler outputs de `df.info()` / `df.head()` já presentes no DOM para dar visibilidade das colunas do dataset ao LLM.
- **v1.2 (RAG da Competição):** Capturar o slug da competição na URL (`kaggle.com/competitions/<slug>`) e buscar discussões/notebooks públicos via API pública do Kaggle para enriquecer o prompt.
- **v2.0 (Agente Autônomo):** Loop de execução automática (gera código -> injeta na célula -> dispara atalho `Shift+Enter` -> lê output/erro -> itera até melhorar a métrica de validação).

