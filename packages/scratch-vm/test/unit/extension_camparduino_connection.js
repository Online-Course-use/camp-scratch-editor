/* eslint-disable */
// 綠旗右邊的 Arduino 按鈕用到的部分：選連接埠、連線、燒錄的狀態與錯誤處理（以模擬的 WebSerial 連接埠測試）。
const {EventEmitter} = require('events');
const {test} = require('tap');

const Scratch3CampArduinoBlocks = require('../../src/extensions/scratch3_camparduino');

const FIRMATA_VERSION = [0xF9, 2, 5];
/** 回報韌體名稱「CampFirmata 1.1」的 sysex。 */
const FIRMWARE_REPLY = [0xF0, 0x79, 1, 1, ...Array.from('CampFirmata').flatMap(c => [c.charCodeAt(0), 0]), 0xF7];

const domError = name => Object.assign(new Error(name), {name});

/** 模擬的連接埠：收到要求版本就回 Firmata 版本。 */
class FakePort {
    constructor ({firmata = true, openError = null} = {}) {
        this.firmata = firmata;
        this.openError = openError;
        this.opened = 0;
    }

    async open () {
        if (this.openError) throw this.openError;
        this.opened++;
        const port = this;
        this.readable = new ReadableStream({start: c => { this.controller = c; }});
        this.writable = new WritableStream({
            write (bytes) {
                if (port.writeError) throw port.writeError;
                if (!port.firmata) return;
                if (bytes[0] === 0xF9) port.controller.enqueue(Uint8Array.from(FIRMATA_VERSION));
                if (bytes[0] === 0xF0 && bytes[1] === 0x79) port.controller.enqueue(Uint8Array.from(FIRMWARE_REPLY));
            }
        });
    }

    async close () {}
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
