const ext = globalThis.browser ?? globalThis.chrome;

// Chrome: abre o Side Panel automaticamente ao clicar no ícone da barra
if (ext.sidePanel?.setPanelBehavior) {
  ext.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((err) => console.error('Erro ao configurar sidePanel:', err));
}

// Firefox: abre/alterna a Sidebar ao clicar no ícone da barra (requer user gesture)
if (!ext.sidePanel && ext.sidebarAction && ext.action?.onClicked) {
  ext.action.onClicked.addListener(() => {
    ext.sidebarAction.toggle().catch((err) => {
      console.error('Erro ao alternar sidebarAction:', err);
    });
  });
}

// Roteia mensagens entre content.js e sidepanel.js
ext.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'ANALYZE_ERROR' && message.payload) {
    handleAnalyzeError(message.payload, sender.tab?.id);
    sendResponse({ ok: true });
    return false;
  }
});

async function handleAnalyzeError(payload, tabId) {
  try {
    // Salva em storage antes de abrir o painel para evitar race condition
    await ext.storage.local.set({ pendingErrorContext: payload });

    if (ext.sidePanel?.open && tabId) {
      await ext.sidePanel.open({ tabId });
    } else if (ext.sidebarAction?.open) {
      try {
        await ext.sidebarAction.open();
      } catch {
        // Firefox exige gesto direto do usuário na toolbar para abrir a sidebar caso esteja fechada.
        // Sinaliza no ícone da extensão; ao abrir, o Side Panel lerá pendingErrorContext.
        if (ext.action?.setBadgeText && tabId) {
          await ext.action.setBadgeText({ text: '!', tabId });
          await ext.action.setBadgeBackgroundColor({ color: '#20beff', tabId });
        }
      }
    }

    // Se o painel já estiver aberto, entrega o contexto em tempo real
    ext.runtime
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
