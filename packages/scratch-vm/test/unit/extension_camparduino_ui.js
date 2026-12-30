/* eslint-disable */
// 頁面上方的訊息面板：位置，以及什麼時候自動關閉（以最小的假 document 測試）。
const {mock} = require('node:test');
const {test} = require('tap');

const UI_PATH = require.resolve('../../src/extensions/scratch3_camparduino/ui');

/** 載入全新的面板；回傳 ui 與已經加到頁面上的元素。 */
const setup = t => {
    const added = [];
    const createElement = () => ({style: {}, attributes: {}, setAttribute (k, v) { this.attributes[k] = v; }});
    globalThis.document = {createElement, body: {appendChild: el => added.push(el)}};
    mock.timers.enable({apis: ['setTimeout', 'Date']});
    delete require.cache[UI_PATH];
    const ui = require(UI_PATH);
    t.teardown(() => {
        mock.timers.reset();
        delete globalThis.document;
        delete require.cache[UI_PATH];
    });
    return {ui, added, isShown: () => added[0].style.visibility === 'visible'};
};

test('訊息在頁面上方正中間，重複顯示時共用同一塊', t => {
    const {ui, added, isShown} = setup(t);
    ui.show('一');
    ui.show('二');
    t.equal(added.length, 1);
    t.equal(added[0].textContent, '二');
    t.equal(added[0].style.left, '50%');
    t.equal(added[0].style.transform, 'translate(-50%, 0)');
    t.equal(added[0].style.top, 'calc(2.75rem + 12px)', '在工具列下面');
    t.notOk(added[0].style.bottom);
    t.notOk(added[0].style.right);
    t.ok(isShown());
    t.end();
});

test('成功訊息時間到自動關閉', t => {
    const {ui, isShown} = setup(t);
    ui.show('已連接 Arduino', {kind: 'ok', autoHideMs: 4000});
    mock.timers.tick(3999);
    t.ok(isShown());
    mock.timers.tick(1);
    t.notOk(isShown());
    t.end();
});

test('錯誤訊息也會自動關閉：至少 6 秒，字越多停越久，最多 15 秒', t => {
    const {ui, added, isShown} = setup(t);
    for (const [length, ms] of [[5, 6000], [50, 10000], [200, 15000]]) {
        ui.show('字'.repeat(length), {kind: 'error'});
        t.equal(added[0].textContent.length, length, '不另外加上關閉的說明');
        mock.timers.tick(ms - 1);
        t.ok(isShown(), `${length} 字：${ms} 毫秒前還在`);
        mock.timers.tick(1);
        t.notOk(isShown(), `${length} 字：${ms} 毫秒後關閉`);
    }
    t.end();
});

test('點一下可以提早關閉錯誤訊息', t => {
    const {ui, added, isShown} = setup(t);
    ui.show('連接埠無法開啟', {kind: 'error'});
    added[0].onclick();
    t.notOk(isShown());
    t.end();
});

test('進行中的訊息（燒錄進度）不會自動關閉，也不會被前一則的計時或點擊關掉', t => {
    const {ui, added, isShown} = setup(t);
    ui.show('連接埠無法開啟', {kind: 'error'});
    ui.show('燒錄中… 10%');
    mock.timers.tick(60000);
    t.ok(isShown());
    t.equal(added[0].onclick, null);
    ui.hide();
    t.notOk(isShown());
    t.end();
});

test('迴圈裡一直出現同一個錯誤：照樣自動關閉，不會馬上又跳出來', t => {
    const {ui, isShown} = setup(t);
    const repeat = ms => {
        for (let i = 0; i < ms / 100; i++) {
            ui.show('請先設定 LCD', {kind: 'error'});
            mock.timers.tick(100);
        }
    };
    repeat(5900);
    t.ok(isShown());
    repeat(200);
    t.notOk(isShown());
    repeat(10000);
    t.notOk(isShown());
    mock.timers.tick(1000);
    ui.show('請先設定 LCD', {kind: 'error'});
    t.ok(isShown(), '停下來之後再發生，會再提示');
    t.end();
});

test('同一個錯誤還沒關又發生：不重新倒數；換成別的訊息就立刻顯示', t => {
    const {ui, added, isShown} = setup(t);
    ui.show('讀不到感測器', {kind: 'error'});
    mock.timers.tick(3000);
    ui.show('讀不到感測器', {kind: 'error'});
    mock.timers.tick(3000);
    t.notOk(isShown());
    ui.show('LCD 的位址不正確', {kind: 'error'});
    t.ok(isShown());
    t.equal(added[0].textContent, 'LCD 的位址不正確');
    t.end();
});
