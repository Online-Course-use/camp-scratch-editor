/* eslint-disable */
// 營隊自己撰寫的程式，格式與註解風格不套用上游的 lint 規則（上游的規則是為官方程式碼訂的）。
/**
 * 營隊擴展共用的訊息面板：在編輯器頁面上方正中間顯示一塊訊息，不用會卡住畫面的 alert()。
 * 沒有 DOM（單元測試）時什麼都不做。
 */
let panel = null;
let hideTimer = null;
let lastError = null; // 最近一次的訊息如果是錯誤：它的文字，以及最後一次發生的時間
let lastErrorAt = 0;

const ENTER_MS = 200;
const EXIT_MS = 140;
/** 同一個錯誤隔多久再發生，才算是新的一次（積木在迴圈裡會連續出同一個錯）。 */
const REPEAT_MS = 1000;

/** 錯誤訊息停留的時間：讓學生讀得完（每個字 0.2 秒），最少 6 秒、最多 15 秒。 */
const readingMs = text => Math.min(15000, Math.max(6000, text.length * 200));

const reducedMotion = () =>
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 從上方滑入、往上方收回。用 transition，所以收回到一半又有新訊息時會從目前的位置接著走。 */
function setVisible (visible) {
    Object.assign(panel.style, {
        transitionDuration: `${visible ? ENTER_MS : EXIT_MS}ms`,
        visibility: visible ? 'visible' : 'hidden',
        opacity: visible ? '1' : '0',
        transform: `translate(-50%, ${visible || reducedMotion() ? '0' : '-12px'})`
    });
}

function ensure () {
    if (typeof document === 'undefined') return null;
    if (!panel) {
        panel = document.createElement('div');
        panel.setAttribute('role', 'status');
        panel.setAttribute('aria-live', 'polite');
        Object.assign(panel.style, {
            position: 'fixed',
            // 工具列（scratch-gui 的 $stage-menu-height，2.75rem）的下面，不蓋住綠旗、停止鍵和 Arduino 按鈕
            top: 'calc(2.75rem + 12px)',
            left: '50%',
            zIndex: '99999',
            boxSizing: 'border-box',
            width: 'max-content',
            maxWidth: 'min(360px, calc(100vw - 32px))',
            padding: '12px 16px',
            border: '2px solid #000',
            borderRadius: '6px',
            background: '#fff',
            color: '#111',
            font: '14px/1.5 system-ui, "Noto Sans TC", sans-serif',
            boxShadow: '3px 3px 0 #000',
            whiteSpace: 'pre-line',
            transitionProperty: 'opacity, transform, visibility',
            transitionTimingFunction: 'cubic-bezier(0.23, 1, 0.32, 1)'
        });
        setVisible(false);
        document.body.appendChild(panel);
        void panel.offsetWidth; // 先套用隱藏的樣式，第一則訊息才會有滑入的動畫
    }
    return panel;
}

/** 這個錯誤是不是還在畫面上，或剛關掉又連續發生。是的話不重新倒數、不再跳出來，不然迴圈裡的錯誤永遠關不掉。 */
function isRepeatedError (text, kind) {
    const isError = kind === 'error';
    const now = Date.now();
    const repeated = isError && text === lastError &&
        (panel.style.visibility === 'visible' || now - lastErrorAt < REPEAT_MS);
    lastError = isError ? text : null;
    lastErrorAt = now;
    return repeated;
}

/**
 * 顯示一則訊息。會自動關閉的訊息，點一下可以提早關閉。
 * @param {string} text - 內容
 * @param {object} [options] - kind：'info'（預設）、'error' 或 'ok'；autoHideMs：幾毫秒後自動關閉。
 *   沒有指定時，錯誤依字數決定；其他訊息代表事情還在進行（例如燒錄進度），留到下一則訊息或 hide()
 * @returns {void}
 */
function show (text, {kind = 'info', autoHideMs = kind === 'error' ? readingMs(text) : 0} = {}) {
    const el = ensure();
    if (!el || isRepeatedError(text, kind)) return;
    clearTimeout(hideTimer);
    el.textContent = text;
    el.style.background = kind === 'error' ? '#fee2e2' : kind === 'ok' ? '#dcfce7' : '#fff';
    el.style.cursor = autoHideMs > 0 ? 'pointer' : 'default';
    el.onclick = autoHideMs > 0 ? hide : null;
    setVisible(true);
    if (autoHideMs > 0) hideTimer = setTimeout(hide, autoHideMs);
}

function hide () {
    clearTimeout(hideTimer);
    if (panel) setVisible(false);
}

module.exports = {show, hide};
