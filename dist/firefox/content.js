const ext = globalThis.browser ?? globalThis.chrome;

const ERROR_SELECTOR =
  '.jp-OutputArea-output[data-mime-type="application/vnd.jupyter.stderr"], .output_error';
const CELL_SELECTOR = '.jp-Cell, .cell';
const CODE_LINE_SELECTOR = '.view-line, .CodeMirror-line';
const FIX_BTN_CLASS = 'kaggle-ai-fix-btn';

/**
 * Extrai o código Python de uma célula específica do Jupyter/Kaggle.
 */
function extractCellCode(cellEl) {
  const lines = cellEl.querySelectorAll(CODE_LINE_SELECTOR);
  if (lines.length > 0) {
    return Array.from(lines)
      .map((line) => line.textContent.replace(/\u00a0/g, ' '))
      .join('\n')
      .trim();
  }

  const fallbackInput = cellEl.querySelector('.jp-InputArea-editor, .input_area');
  return fallbackInput ? fallbackInput.textContent.trim() : '';
}

/**
 * Injeta o botão "✨ Corrigir erro com IA" na área de output com erro.
 */
function injectFixButton(errorEl) {
  const cellEl = errorEl.closest(CELL_SELECTOR);
  if (!cellEl) return;

  // Evita duplicar o botão caso o MutationObserver dispare novamente na mesma célula
  if (cellEl.querySelector(`.${FIX_BTN_CLASS}`)) return;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = FIX_BTN_CLASS;
  btn.textContent = '✨ Corrigir erro com IA';

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const code = extractCellCode(cellEl);
    const error = errorEl.textContent.trim();

    ext.runtime.sendMessage({
      type: 'ANALYZE_ERROR',
      payload: { code, error }
    });
  });

  errorEl.parentElement?.insertBefore(btn, errorEl);
}

/**
 * Varre o DOM em busca de outputs de erro existentes.
 */
function scanForErrors(root = document) {
  const errorNodes = root.querySelectorAll(ERROR_SELECTOR);
  errorNodes.forEach((node) => injectFixButton(node));
}

// Observa mudanças dinâmicas no notebook para detectar novos erros de execução
const observer = new MutationObserver((mutations) => {
  for (const mutation of mutations) {
    for (const node of mutation.addedNodes) {
      if (!(node instanceof HTMLElement)) continue;

      if (node.matches(ERROR_SELECTOR)) {
        injectFixButton(node);
      } else {
        scanForErrors(node);
      }
    }
  }
});

observer.observe(document.body, {
  childList: true,
  subtree: true
});

// Varredura inicial caso já existam células com erro ao carregar
scanForErrors();

// Responde à solicitação de leitura completa do notebook vinda do Side Panel
ext.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type !== 'EXTRACT_NOTEBOOK') return;

  const cells = document.querySelectorAll(CELL_SELECTOR);
  // Em arquitetura all_frames: true, apenas o frame do editor possui células
  if (cells.length === 0) return;

  const codeBlocks = [];
  cells.forEach((cell, index) => {
    const code = extractCellCode(cell);
    if (code) {
      codeBlocks.push(`# --- Célula ${index + 1} ---\n${code}`);
    }
  });

  sendResponse({
    code: codeBlocks.join('\n\n'),
    cellCount: cells.length
  });
});

