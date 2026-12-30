/* eslint-disable */
// 綠旗右邊的 Arduino 按鈕用到的部分：選連接埠、連線、燒錄的狀態與錯誤處理（以模擬的 WebSerial 連接埠測試）。
const {EventEmitter} = require('events');
const {test} = require('tap');

const Scratch3CampArduinoBlocks = require('../../src/extensions/scratch3_camparduino');
const SerialLink = require('../../src/extensions/scratch3_camparduino/serial');
const stk500 = require('../../src/extensions/scratch3_camparduino/stk500');
const ui = require('../../src/extensions/scratch3_camparduino/ui');

const FIRMATA_VERSION = [0xF9, 2, 5];
/** 回報韌體名稱「CampFirmata 1.1」的 sysex。 */
const FIRMWARE_REPLY = [0xF0, 0x79, 1, 1, ...Array.from('CampFirmata').flatMap(c => [c.charCodeAt(0), 0]), 0xF7];

const domError = name => Object.assign(new Error(name), {name});

/** 模擬的連接埠：收到要求版本就回 Firmata 版本。 */
class FakePort {
    constructor ({firmata = true, openError = null, firmwareReply = FIRMWARE_REPLY} = {}) {
        this.firmata = firmata;
        this.firmwareReply = firmwareReply;
        this.openError = openError;
        this.opened = 0;
    }

    async open () {
        if (this.openError) throw this.openError;
        if (this.isOpen) throw domError('InvalidStateError');
        this.isOpen = true;
        this.opened++;
        const port = this;
        this.readable = new ReadableStream({
            start: c => { this.controller = c; },
            cancel: () => (this.hangs === 'cancel' ? new Promise(() => {}) : undefined)
        });
        if (this.brokenReadable) this.readable.getReader = () => { throw new TypeError('no reader'); };
        this.writable = new WritableStream({
            write (bytes) {
                if (port.writeError) throw port.writeError;
                if (port.onWrite) port.onWrite(bytes);
                if (port.hangs === 'write') return new Promise(() => {});
                if (!port.firmata) return;
                if (bytes[0] === 0xF9) port.controller.enqueue(Uint8Array.from(FIRMATA_VERSION));
                if (bytes[0] === 0xF0 && bytes[1] === 0x79) port.controller.enqueue(Uint8Array.from(port.firmwareReply));
            }
        });
    }

    /** 和瀏覽器一樣：讀寫鎖還沒釋放時不能關閉。 */
    async close () {
        if (this.closeDelay) await this.closeDelay;
        if (this.hangs === 'close') await new Promise(() => {});
        if (!this.isOpen || this.readable.locked || this.writable.locked) throw domError('InvalidStateError');
        this.isOpen = false;
    }
}

/** 裝上假的 navigator.serial；chosen 是使用者依序選的連接埠（null 代表按取消）。 */
const setup = (t, chosen) => {
    const listeners = new Set();
    const serial = {
        requests: 0,
        async requestPort () {
            this.requests++;
            const port = chosen.shift();
            if (!port) throw domError('NotFoundError');
            return port;
        },
        addEventListener: (type, fn) => listeners.add(fn),
        removeEventListener: (type, fn) => listeners.delete(fn),
        unplug: port => [...listeners].forEach(fn => fn({target: port}))
    };
    const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', {configurable: true, value: {serial}});
    t.teardown(() => {
        if (original) Object.defineProperty(globalThis, 'navigator', original);
        else delete globalThis.navigator;
    });

    const runtime = new EventEmitter();
    runtime.stopped = 0;
    runtime.stopAll = () => runtime.stopped++;
    runtime.registerPeripheralExtension = (id, ext) => { runtime.registered = {id, ext}; };
    const phases = [];
    runtime.on('CAMP_ARDUINO_UPDATE', s => {
        if (phases[phases.length - 1] !== s.phase) phases.push(s.phase);
    });
    const ext = new Scratch3CampArduinoBlocks(runtime);
    return {ext, runtime, serial, phases};
};

test('擴展載入時向 runtime 登記並送出初始狀態', t => {
    const {ext, runtime, phases} = setup(t, []);
    t.same(runtime.registered, {id: 'camparduino', ext});
    t.same(phases, ['idle']);
    t.same(ext.getConnectionState(), {phase: 'idle', portSelected: false, progress: null, status: '未連線'});
    t.end();
});

test('沒選過連接埠就按連線：同步跳出選擇視窗（保住使用者手勢），選完直接連上', async t => {
    const {ext, serial, phases} = setup(t, [new FakePort()]);
    const connecting = ext.connect();
    t.equal(serial.requests, 1, '在點擊的同一個呼叫裡就要求連接埠');
    await connecting;
    t.ok(ext.isConnected());
    t.equal(ext.firmware, 'CampFirmata 1.1');
    t.same(phases, ['idle', 'connecting', 'connected']);
    await ext.disconnect();
    t.equal(ext.getConnectionState().phase, 'idle');
});

test('先選連接埠再連線、斷線後再連線都不必重選', async t => {
    const {ext, serial, phases} = setup(t, [new FakePort()]);
    await ext.selectPort();
    t.same(phases, ['idle', 'selecting', 'idle']);
    t.ok(ext.getConnectionState().portSelected);
    await ext.connect();
    await ext.disconnect();
    await ext.connect();
    t.ok(ext.isConnected());
    t.equal(serial.requests, 1);
    await ext.disconnect();
});

test('更換連接埠：取消時維持連線；選了別的會先中斷', async t => {
    const second = new FakePort();
    const {ext} = setup(t, [new FakePort(), null, second]);
    await ext.connect();
    await ext.selectPort();
    t.ok(ext.isConnected(), '取消選擇不影響現有連線');
    await ext.selectPort();
    t.notOk(ext.isConnected());
    t.equal(ext.port, second);
    t.equal(ext.getConnectionState().phase, 'idle');
});

test('連線時取消選擇、連接埠被佔用：回到未連線，下次重新選', async t => {
    const {ext, serial} = setup(t, [null, new FakePort({openError: domError('NetworkError')}), new FakePort()]);
    await ext.connect();
    t.match(ext.getStatus(), '沒有選擇連接埠');
    await ext.connect();
    t.match(ext.getStatus(), '可能被其他程式佔用');
    t.same([ext.getConnectionState().phase, ext.getConnectionState().portSelected], ['idle', false]);
    await ext.connect();
    t.ok(ext.isConnected());
    t.equal(serial.requests, 3);
    await ext.disconnect();
});

test('連線中拔掉 USB：回報中斷、停止程式、忘記連接埠，不丟錯', async t => {
    const port = new FakePort();
    const {ext, runtime, serial} = setup(t, [port]);
    await ext.connect();
    serial.unplug(port);
    t.notOk(ext.isConnected());
    t.equal(runtime.stopped, 1);
    t.match(ext.getStatus(), '連線中斷');
    t.same([ext.getConnectionState().phase, ext.getConnectionState().portSelected], ['idle', false]);
});

test('選好連接埠但還沒連線就拔掉：忘記它', async t => {
    const port = new FakePort();
    const {ext, serial} = setup(t, [port]);
    await ext.selectPort();
    serial.unplug(new FakePort());
    t.ok(ext.getConnectionState().portSelected, '別的裝置拔掉不影響');
    serial.unplug(port);
    t.notOk(ext.getConnectionState().portSelected);
    t.match(ext.getStatus(), 'USB 被拔除');
});

test('燒錄失敗（讀不到韌體）：回到未連線並說明，可以再試', async t => {
    const {ext, phases} = setup(t, [new FakePort()]);
    ext._loadFirmware = async () => { throw new Error('讀不到韌體檔'); };
    await ext.flashFirmware();
    t.same(phases, ['idle', 'flashing', 'idle']);
    t.match(ext.getStatus(), '讀不到韌體檔');
    t.notOk(ext.busy);
});

test('進行中的動作還沒結束時，其他動作不會插進來', async t => {
    const {ext, serial} = setup(t, [new FakePort()]);
    const connecting = ext.connect();
    await Promise.all([ext.selectPort(), ext.flashFirmware(), ext.connect()]);
    t.equal(serial.requests, 1);
    await connecting;
    t.ok(ext.isConnected());
    await ext.disconnect();
});

test('不支援 WebSerial 的瀏覽器：說明原因，不丟錯', async t => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', {configurable: true, value: {}});
    t.teardown(() => original && Object.defineProperty(globalThis, 'navigator', original));
    const ext = new Scratch3CampArduinoBlocks(new EventEmitter());
    for (const action of ['selectPort', 'connect', 'flashFirmware']) {
        ext.status = '';
        await ext[action]();
        t.match(ext.getStatus(), '不支援序列埠');
        t.equal(ext.getConnectionState().phase, 'idle');
    }
});

test('連線成功的訊息 4 秒後自動關閉；韌體是舊版時，選單的狀態也留著提醒', async t => {
    const shown = [];
    const show = ui.show;
    ui.show = (text, options) => shown.push({text, ...options});
    t.teardown(() => { ui.show = show; });
    const old = FIRMWARE_REPLY.slice();
    old[3] = 0; // CampFirmata 1.0
    const {ext} = setup(t, [new FakePort(), new FakePort({firmwareReply: old})]);
    await ext.connect();
    t.match(shown.pop(), {text: '已連接 Arduino', kind: 'ok', autoHideMs: 4000});
    t.notMatch(ext.getStatus(), '舊版');
    await ext.selectPort();
    await ext.connect();
    t.match(shown.pop(), {text: '舊版', kind: 'error'});
    t.match(ext.getStatus(), /^已連線（Firmata 2\.5）.*舊版/);
    await ext.disconnect();
});

const isFirmwareQuery = bytes => bytes[0] === 0xF0 && bytes[1] === 0x79;
const byScript = {thread: {stackClick: false, atStackTop: () => true}};
const byClick = {thread: {stackClick: true, atStackTop: () => true}};

/** 收集顯示過的訊息。 */
const collectMessages = t => {
    const shown = [];
    const show = ui.show;
    ui.show = text => shown.push(text);
    t.teardown(() => { ui.show = show; });
    return shown;
};

test('收到版本之後、查詢韌體時斷線：不會顯示已連線', async t => {
    const shown = collectMessages(t);
    for (const breakLink of [(port, serial) => serial.unplug(port), port => { port.writeError = new Error('lost'); }]) {
        const port = new FakePort();
        const {ext, serial} = setup(t, [port]);
        port.onWrite = bytes => isFirmwareQuery(bytes) && breakLink(port, serial);
        await ext.connect();
        t.notOk(ext.isConnected());
        t.equal(ext.getConnectionState().phase, 'idle');
        t.match(ext.getStatus(), '連線中斷');
        t.notOk(ext.busy);
    }
    t.notOk(shown.some(text => /已連接/.test(text)));
});

test('等待板子回應時拔線：馬上結束，說明是斷線而不是沒有韌體', async t => {
    const port = new FakePort({firmata: false});
    const {ext, serial} = setup(t, [port]);
    const started = Date.now();
    const connecting = ext.connect();
    setTimeout(() => serial.unplug(port), 50);
    await connecting;
    t.ok(Date.now() - started < 2000, '不用等到 8 秒');
    t.match(ext.getStatus(), '連線中斷');
});

test('讀取或寫入失敗：釋放讀寫鎖並關閉連接埠，馬上就能用同一個連接埠重新連線', async t => {
    const failures = {
        讀取: port => port.controller.error(domError('NetworkError')),
        寫入: async (port, ext) => {
            port.writeError = new Error('lost');
            await ext.digitalWrite({PIN: '13', VALUE: '1'});
            port.writeError = null;
        }
    };
    for (const [name, fail] of Object.entries(failures)) {
        const port = new FakePort();
        const {ext} = setup(t, [port, port]);
        await ext.connect();
        await fail(port, ext);
        while (ext.isConnected()) await new Promise(resolve => setTimeout(resolve));
        await ext.connect();
        t.ok(ext.isConnected(), `${name}失敗後重新連線`);
        t.equal(port.opened, 2);
        await new Promise(resolve => setTimeout(resolve, 20));
        t.ok(ext.isConnected(), '舊的連線不會影響新的連線');
        await ext.disconnect();
        t.notOk(port.isOpen);
    }
});

test('舊作品的連接積木：由程式執行時不沿用記住的連接埠；直接點積木才沿用', async t => {
    const {ext, serial} = setup(t, [new FakePort(), new FakePort(), null]);
    await ext.selectPort();
    await ext.connect({}, byScript);
    t.equal(serial.requests, 2, '跳出選擇視窗');
    t.ok(ext.isConnected());
    await ext.disconnect();
    await ext.connect({}, byClick);
    t.equal(serial.requests, 2);
    t.ok(ext.isConnected());
    await ext.disconnect();
    await ext.connect({}, byScript);
    t.equal(serial.requests, 3);
    t.notOk(ext.isConnected(), '取消就不連線');
});

test('程式自己要求連線、瀏覽器不讓它跳出選擇視窗：提示改用按鈕，記住的連接埠還在', async t => {
    const shown = collectMessages(t);
    const {ext, serial} = setup(t, [new FakePort()]);
    await ext.selectPort();
    serial.requestPort = async () => { throw domError('SecurityError'); };
    await ext.connect({}, byScript);
    t.notOk(ext.isConnected());
    t.match(shown.pop(), /綠旗右邊的 Arduino 按鈕，選「連線」/);
    t.ok(ext.getConnectionState().portSelected);
});

test('舊作品的燒錄積木由程式執行：一定先選連接埠，取消時維持原本的連線', async t => {
    const {ext, serial} = setup(t, [new FakePort(), null]);
    ext._loadFirmware = async () => { throw new Error('不應該走到這裡'); };
    await ext.connect();
    const status = ext.getStatus();
    await ext.flashFirmware({}, byScript);
    t.equal(serial.requests, 2);
    t.ok(ext.isConnected());
    t.equal(ext.getStatus(), status);
    await ext.disconnect();
});

test('中斷連線和其他動作互斥', async t => {
    const port = new FakePort();
    const {ext, serial, phases} = setup(t, [port]);
    const connecting = ext.connect();
    await ext.disconnect();
    await connecting;
    t.ok(ext.isConnected(), '連線途中的中斷不會插進來');
    t.ok(ext.link);

    let finishClosing;
    port.closeDelay = new Promise(resolve => { finishClosing = resolve; });
    const disconnecting = ext.disconnect();
    t.equal(ext.getConnectionState().phase, 'disconnecting');
    await ext.connect();
    await ext.selectPort();
    await ext.flashFirmware();
    t.equal(serial.requests, 1);
    t.equal(port.opened, 1);
    finishClosing();
    await disconnecting;
    t.same(phases, ['idle', 'connecting', 'connected', 'disconnecting', 'idle']);
    t.equal(ext.getStatus(), '未連線');
    await ext.connect();
    t.ok(ext.isConnected());
    await ext.disconnect();
});

test('燒錄同步：前幾次逾時，之後板子有回應就成功', async t => {
    const port = new FakePort({firmata: false});
    setup(t, []);
    let requests = 0;
    port.onWrite = () => {
        if (++requests > 2) port.controller.enqueue(Uint8Array.from([stk500.RESP.INSYNC, stk500.RESP.OK]));
    };
    const link = new SerialLink(port);
    await link.open(115200);
    await stk500.sync(link, {attempts: 4, waitMs: 20});
    t.equal(requests, 3);
    await link.close();
});

test('連線關閉時，還在等的讀取馬上結束', async t => {
    const port = new FakePort({firmata: false});
    setup(t, []);
    const link = new SerialLink(port);
    await link.open(115200);
    const started = Date.now();
    const reading = t.rejects(link.read(2, 5000));
    await link.close();
    await reading;
    t.ok(Date.now() - started < 1000);
    await t.rejects(link.write([1]));
});

test('瀏覽器一直沒有回應（取消讀取、關閉、寫入）：不會卡住，還能連別的連接埠', async t => {
    const original = {...SerialLink.TIMEOUT_MS};
    Object.assign(SerialLink.TIMEOUT_MS, {close: 30, write: 30});
    t.teardown(() => Object.assign(SerialLink.TIMEOUT_MS, original));
    for (const step of ['cancel', 'close', 'write']) {
        const stuck = new FakePort();
        const {ext, serial} = setup(t, [stuck, new FakePort()]);
        if (step === 'write') stuck.hangs = step;
        await ext.connect();
        stuck.hangs = step;
        if (step === 'write') t.match(ext.getStatus(), '連線中斷');
        else if (step === 'cancel') serial.unplug(stuck);
        else await ext.disconnect();
        t.notOk(ext.busy, step);
        t.equal(ext.getConnectionState().phase, 'idle');
        ext.port = null; // 改選另一個
        await ext.connect();
        t.ok(ext.isConnected(), `${step} 沒有回應之後，還能連別的`);
        await ext.disconnect();
    }
});

test('打開後拿不到讀取鎖：關閉連接埠，回報錯誤', async t => {
    const port = new FakePort();
    port.brokenReadable = true;
    const {ext} = setup(t, [port]);
    await ext.connect();
    t.notOk(ext.isConnected());
    t.notOk(ext.busy);
    t.notOk(port.isOpen);
});

test('一打開就斷線：狀態說明斷線，不會停在連線中', async t => {
    const port = new FakePort();
    const {ext} = setup(t, [port]);
    const open = port.open;
    port.open = async function () {
        await open.call(this);
        this.controller.error(domError('NetworkError'));
    };
    await ext.connect();
    t.equal(ext.getConnectionState().phase, 'idle');
    t.match(ext.getStatus(), '連線中斷');
});
