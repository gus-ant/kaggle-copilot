// Abre o Side Panel ao clicar no ícone da extensão na barra do Chrome
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((err) => console.error('Erro ao configurar sidePanel:', err));

// Roteia mensagens entre content.js e sidepanel.js
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'ANALYZE_ERROR' && message.payload) {
    handleAnalyzeError(message.payload, sender.tab?.id);
    sendResponse({ ok: true });
    return false;
  }
});

async function handleAnalyzeError(payload, tabId) {
  try {
    // Salva em storage antes de abrir o painel para evitar race condition
    await chrome.storage.local.set({ pendingErrorContext: payload });

    if (tabId) {
      await chrome.sidePanel.open({ tabId });
    }

    // Se o Side Panel já estiver aberto, entrega o contexto em tempo real
    chrome.runtime
      .sendMessage({
        type: 'RENDER_ERROR_CONTEXT',
        payload
      })
      .catch(() => {
        // Ignora erro caso o Side Panel ainda esteja inicializando;
        // ele lerá pendingErrorContext no DOMContentLoaded.
      });
  } catch (err) {
    console.error('Falha ao rotear ANALYZE_ERROR:', err);
  }
}

