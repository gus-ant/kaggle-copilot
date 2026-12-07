# ⚡ Kaggle AI Copilot

Extensão Chrome (Manifest V3) **zero-backend** que adiciona um copiloto de IA diretamente aos notebooks do Kaggle usando **Google Gemini**, **DeepSeek** ou **Ollama local**.

## Estrutura do Projeto

```text
kaggle-copilot/
├── manifest.json           # Configuração Manifest V3 (Side Panel + all_frames)
├── background.js           # Service worker roteador entre content script e Side Panel
├── content.js              # Observer de erros e extrator de células no iframe do Kaggle
├── styles.css              # Estilo do botão injetado nas células com erro
├── GEMINI.md               # Especificação arquitetural e guardrails do projeto
├── README.md               # Guia de instalação e uso
└── sidepanel/
    ├── sidepanel.html      # Interface do Side Panel (dark mode, CSP-safe)
    └── sidepanel.js        # Integrações Gemini, DeepSeek e Ollama + renderizador Markdown
```

## Como Instalar no Chrome

1. Abra `chrome://extensions` no navegador.
2. Ative o **Modo do desenvolvedor** (canto superior direito).
3. Clique em **Carregar sem compactação** (*Load unpacked*) e selecione a pasta `e:\kaggle-copilot`.
4. Abra um notebook no Kaggle, clique no ícone da extensão (ou no botão **✨ Corrigir erro com IA** em uma célula com falha) e configure seu provedor em **⚙️ Config**.

## Como Instalar no Firefox

1. Caso tenha alterado arquivos-fonte, gere o pacote Firefox (ou use o `dist/firefox/` já incluído):
   ```powershell
   .\scripts\build-firefox.ps1
   ```
2. Abra `about:debugging#/runtime/this-firefox` no Firefox.
3. Clique em **Carregar extensão temporária...** (*Load Temporary Add-on...*) e selecione `dist/firefox/manifest.json`.
4. Abra um notebook no Kaggle e clique no ícone da extensão para abrir a barra lateral (ou use o botão **✨ Corrigir erro com IA** nas células com erro).

## Usando com Ollama Local

Para permitir requisições da extensão (Chrome e Firefox) para `http://localhost:11434`, inicie o Ollama com a variável de ambiente `OLLAMA_ORIGINS`:

```powershell
$env:OLLAMA_ORIGINS="chrome-extension://*,moz-extension://*"
ollama serve
```

