const ext = globalThis.browser ?? globalThis.chrome;

const DEFAULT_MODELS = {
  gemini: 'gemini-2.5-flash',
  deepseek: 'deepseek-chat',
  ollama: 'qwen2.5-coder:7b'
};

const SYSTEM_PROMPT = `Você é um Grandmaster do Kaggle e Engenheiro de Machine Learning Sênior.
Seu objetivo é ajudar o usuário a depurar erros e melhorar notebooks de Data Science no Kaggle.
Regras:
1. Seja direto e objetivo.
2. Ao corrigir um erro, explique a causa raiz em no máximo 2 frases curtas.
3. Forneça o código Python corrigido e pronto para rodar dentro de um bloco \`\`\`python.
4. Considere bibliotecas padrão do ambiente Kaggle (pandas, numpy, scikit-learn, lightgbm, xgboost, catboost, pytorch, timm).`;

let currentContext = null; // { type: 'error' | 'notebook', code: string, error?: string }
let chatHistory = [];

// Elementos DOM
const settingsPanel = document.getElementById('settings-panel');
const btnToggleSettings = document.getElementById('btn-toggle-settings');
const providerSelect = document.getElementById('provider-select');
const modelInput = document.getElementById('model-input');
const apiKeyInput = document.getElementById('api-key-input');
const apiKeyGroup = document.getElementById('api-key-group');
const btnSaveSettings = document.getElementById('btn-save-settings');
const btnReadNotebook = document.getElementById('btn-read-notebook');
const btnClear = document.getElementById('btn-clear');
const contextBadge = document.getElementById('context-badge');
const chatContainer = document.getElementById('chat-container');
const promptInput = document.getElementById('prompt-input');
const btnSend = document.getElementById('btn-send');

// Inicialização
document.addEventListener('DOMContentLoaded', async () => {
  await clearActionBadge();
  await loadSettings();
  await checkPendingErrorContext();
});

async function clearActionBadge() {
  try {
    const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
    if (tab?.id && ext.action?.setBadgeText) {
      await ext.action.setBadgeText({ text: '', tabId: tab.id });
    }
  } catch {
    // Ignora caso a API de badge não esteja disponível
  }
}

// Alternar painel de configurações
btnToggleSettings.addEventListener('click', () => {
  settingsPanel.classList.toggle('open');
});

providerSelect.addEventListener('change', () => {
  const provider = providerSelect.value;
  modelInput.value = DEFAULT_MODELS[provider];
  apiKeyGroup.style.display = provider === 'ollama' ? 'none' : 'flex';
});

btnSaveSettings.addEventListener('click', async () => {
  const config = {
    provider: providerSelect.value,
    model: modelInput.value.trim() || DEFAULT_MODELS[providerSelect.value],
    apiKey: apiKeyInput.value.trim()
  };

  await ext.storage.local.set({ copilotConfig: config });
  settingsPanel.classList.remove('open');
  appendSystemMessage(`Configuração salva: ${config.provider.toUpperCase()} (${config.model})`);
});

async function loadSettings() {
  const { copilotConfig } = await ext.storage.local.get('copilotConfig');
  if (copilotConfig) {
    providerSelect.value = copilotConfig.provider || 'gemini';
    modelInput.value = copilotConfig.model || DEFAULT_MODELS[providerSelect.value];
    apiKeyInput.value = copilotConfig.apiKey || '';
  } else {
    providerSelect.value = 'gemini';
    modelInput.value = DEFAULT_MODELS.gemini;
    settingsPanel.classList.add('open'); // Abre na primeira vez para configurar
  }
  apiKeyGroup.style.display = providerSelect.value === 'ollama' ? 'none' : 'flex';
}

// Receber contexto de erro em tempo real do background.js
ext.runtime.onMessage.addListener((message) => {
  if (message.type === 'RENDER_ERROR_CONTEXT' && message.payload) {
    clearActionBadge();
    handleIncomingError(message.payload);
  }
});

// Fallback contra race condition se o Side Panel acabou de ser aberto
async function checkPendingErrorContext() {
  const { pendingErrorContext } = await ext.storage.local.get('pendingErrorContext');
  if (pendingErrorContext) {
    await ext.storage.local.remove('pendingErrorContext');
    handleIncomingError(pendingErrorContext);
  }
}

function handleIncomingError(payload) {
  currentContext = {
    type: 'error',
    code: payload.code,
    error: payload.error
  };

  contextBadge.textContent = '🔴 Erro de célula capturado';
  contextBadge.classList.add('active');

  const autoPrompt = 'Analise o erro desta célula do Kaggle e me dê o código corrigido.';
  sendMessageToLLM(autoPrompt, true);
}

// Botão para ler todas as células do notebook ativo
btnReadNotebook.addEventListener('click', async () => {
  try {
    const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;

    // Envia mensagem para o content.js dentro do iframe do Kaggle
    const response = await ext.tabs.sendMessage(tab.id, { type: 'EXTRACT_NOTEBOOK' });
    if (!response?.code) {
      appendSystemMessage('Não foi possível ler as células. Certifique-se de estar com o editor do notebook aberto.');
      return;
    }

    currentContext = {
      type: 'notebook',
      code: response.code
    };

    contextBadge.textContent = `🟢 Notebook lido (${response.cellCount || '?'} células)`;
    contextBadge.classList.add('active');
    appendSystemMessage('Contexto do notebook carregado! Pode fazer perguntas sobre o código.');
  } catch (err) {
    appendSystemMessage(
      `Não foi possível ler as células (${err.message}). Certifique-se de estar com o editor do notebook aberto.`
    );
  }
});

// Limpar histórico
btnClear.addEventListener('click', () => {
  chatHistory = [];
  currentContext = null;
  contextBadge.textContent = 'Nenhum contexto de célula capturado';
  contextBadge.classList.remove('active');
  chatContainer.innerHTML = '<div class="message assistant">Conversa limpa. Pronto para o próximo problema.</div>';
});

// Envio de mensagem manual
btnSend.addEventListener('click', () => {
  const text = promptInput.value.trim();
  if (!text) return;
  promptInput.value = '';
  sendMessageToLLM(text, false);
});

promptInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    btnSend.click();
  }
});

// Fluxo principal de chamada ao LLM
async function sendMessageToLLM(userText, isAutoErrorFix = false) {
  const { copilotConfig } = await ext.storage.local.get('copilotConfig');
  const provider = copilotConfig?.provider || 'gemini';
  const model = copilotConfig?.model || DEFAULT_MODELS[provider];
  const apiKey = copilotConfig?.apiKey || '';

  if (provider !== 'ollama' && !apiKey) {
    settingsPanel.classList.add('open');
    appendSystemMessage(`Configure sua API Key para ${provider.toUpperCase()} antes de continuar.`);
    return;
  }

  // Monta o prompt enriquecido com o código/erro capturado
  let enrichedPrompt = userText;
  if (currentContext) {
    if (currentContext.type === 'error') {
      enrichedPrompt = `${userText}\n\n--- CÓDIGO DA CÉLULA ---\n\`\`\`python\n${currentContext.code}\n\`\`\`\n\n--- TRACEBACK DO ERRO ---\n\`\`\`text\n${currentContext.error}\n\`\`\``;
      // Limpa o erro específico após enviar para não repetir nas próximas perguntas
      currentContext = { type: 'notebook', code: currentContext.code };
    } else if (currentContext.type === 'notebook' && chatHistory.length === 0) {
      enrichedPrompt = `${userText}\n\n--- CÓDIGO DO NOTEBOOK ---\n\`\`\`python\n${currentContext.code.slice(0, 18000)}\n\`\`\``;
    }
  }

  appendMessage('user', isAutoErrorFix ? '✨ Corrigir erro da célula selecionada' : userText);
  chatHistory.push({ role: 'user', content: enrichedPrompt });

  const loadingEl = appendLoading();

  try {
    let replyText = '';
    if (provider === 'gemini') {
      replyText = await callGemini(model, apiKey, chatHistory);
    } else if (provider === 'deepseek') {
      replyText = await callDeepSeek(model, apiKey, chatHistory);
    } else if (provider === 'ollama') {
      replyText = await callOllama(model, chatHistory);
    }

    loadingEl.remove();
    chatHistory.push({ role: 'assistant', content: replyText });
    appendAssistantMessage(replyText);
  } catch (err) {
    loadingEl.remove();
    appendSystemMessage(`Falha na requisição (${provider}): ${err.message}`);
  }
}

// --- INTEGRAÇÕES DE API ---

async function callGemini(model, apiKey, messages) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const contents = messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }]
  }));

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents,
      generationConfig: { temperature: 0.2 }
    })
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error?.message || `HTTP ${response.status}`);
  }

  return data.candidates?.[0]?.content?.parts?.[0]?.text || 'Sem resposta do modelo.';
}

async function callDeepSeek(model, apiKey, messages) {
  const response = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...messages],
      temperature: 0.2
    })
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error?.message || `HTTP ${response.status}`);
  }

  return data.choices?.[0]?.message?.content || 'Sem resposta do modelo.';
}

async function callOllama(model, messages) {
  const response = await fetch('http://localhost:11434/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...messages],
      stream: false
    })
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `HTTP ${response.status}`);
  }

  return data.message?.content || 'Sem resposta do Ollama.';
}

// --- RENDERIZAÇÃO DE UI E CODE BLOCKS (CSP-SAFE) ---

function appendMessage(role, text) {
  const div = document.createElement('div');
  div.className = `message ${role}`;
  div.textContent = text;
  chatContainer.appendChild(div);
  chatContainer.scrollTop = chatContainer.scrollHeight;
  return div;
}

function appendSystemMessage(text) {
  const div = document.createElement('div');
  div.className = 'message system-alert';
  div.textContent = text;
  chatContainer.appendChild(div);
  chatContainer.scrollTop = chatContainer.scrollHeight;
}

function appendLoading() {
  const div = document.createElement('div');
  div.className = 'message assistant loading-dots';
  div.textContent = 'Analisando código e traceback...';
  chatContainer.appendChild(div);
  chatContainer.scrollTop = chatContainer.scrollHeight;
  return div;
}

function appendAssistantMessage(markdownText) {
  const container = document.createElement('div');
  container.className = 'message assistant';

  // Divide o texto entre trechos normais e blocos ```lang ... ```
  const parts = markdownText.split(/(```[\s\S]*?```)/g);

  parts.forEach((part) => {
    if (part.startsWith('```') && part.endsWith('```')) {
      const lines = part.slice(3, -3).split('\n');
      const lang = lines[0].trim() || 'python';
      const code = lines.slice(1).join('\n').trim();

      const wrapper = document.createElement('div');
      wrapper.className = 'code-wrapper';

      const header = document.createElement('div');
      header.className = 'code-header';

      const langSpan = document.createElement('span');
      langSpan.textContent = lang;

      const copyBtn = document.createElement('button');
      copyBtn.className = 'copy-btn';
      copyBtn.textContent = 'Copiar código';
      copyBtn.addEventListener('click', () => {
        navigator.clipboard.writeText(code);
        copyBtn.textContent = 'Copiado!';
        setTimeout(() => (copyBtn.textContent = 'Copiar código'), 1500);
      });

      header.appendChild(langSpan);
      header.appendChild(copyBtn);

      const pre = document.createElement('pre');
      pre.textContent = code;

      wrapper.appendChild(header);
      wrapper.appendChild(pre);
      container.appendChild(wrapper);
    } else if (part.trim()) {
      const p = document.createElement('div');
      p.style.whiteSpace = 'pre-wrap';
      p.style.marginBottom = '6px';
      // Formata inline code `trecho` com segurança via DOM
      const inlineSegments = part.trim().split(/(`[^`]+`)/g);
      inlineSegments.forEach((seg) => {
        if (seg.startsWith('`') && seg.endsWith('`')) {
          const codeEl = document.createElement('code');
          codeEl.className = 'inline-code';
          codeEl.textContent = seg.slice(1, -1);
          p.appendChild(codeEl);
        } else {
          p.appendChild(document.createTextNode(seg));
        }
      });
      container.appendChild(p);
    }
  });

  chatContainer.appendChild(container);
  chatContainer.scrollTop = chatContainer.scrollHeight;
}

