/* eslint-disable */
// 營隊自己撰寫的程式，格式與註解風格不套用上游的 lint 規則（上游的規則是為官方程式碼訂的）。
/**
 * WebSerial 的薄封裝：一條連線、一個接收緩衝區。同時給 Firmata 與 STK500 燒錄用
 * （提供 stk500.js 要的 write／read／clear）。只在瀏覽器執行；Safari 沒有 WebSerial。
 */

/** 瀏覽器一直沒有回應時最多等多久（毫秒），不然之後的連線、燒錄會全部卡住。 */
const TIMEOUT_MS = {close: 1000, write: 5000};

const within = (promise, ms) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('連接埠沒有回應')), ms);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
});

class SerialLink {
    /** @param {SerialPort} [port] - 已經選過的連接埠；沒給的話要先呼叫 request() */
    constructor (port = null) {
        this.port = port;
        this.writer = null;
        this.reader = null;
        this._buffer = [];
        this._waiters = new Set(); // 還在等資料的 read()
        /** 收到資料時的回呼（Firmata 用）。燒錄時不設，資料留在緩衝區給 read() 取。 */
        this.onData = null;
        /** 連線意外結束時的回呼（拔掉 USB、讀寫失敗）。主動呼叫 close() 不會觸發。 */
        this.onLost = null;
        this._closing = false;
        this._closed = null; // close() 的結果；重複呼叫時共用
        this._onDisconnect = this._onDisconnect.bind(this);
    }

    static supported () {
        return typeof navigator !== 'undefined' && 'serial' in navigator;
    }

    /** 任何授權過的連接埠被拔掉時呼叫 callback(port)，不論有沒有開啟連線。 */
    static onUnplugged (callback) {
        if (SerialLink.supported()) navigator.serial.addEventListener('disconnect', event => callback(event.target));
    }

    /** 跳出連接埠選擇視窗。**必須在使用者手勢（點擊）之後呼叫**，否則瀏覽器會拒絕。 */
    async request () {
        this.port = await navigator.serial.requestPort();
    }

    async open (baudRate) {
        await this.port.open({baudRate, bufferSize: 4096});
        this._closing = false;
        this._closed = null;
        this._buffer = [];
        try {
            this.writer = this.port.writable.getWriter();
            this.reader = this.port.readable.getReader();
        } catch (e) {
            await this.close();
            throw e;
        }
        navigator.serial.addEventListener('disconnect', this._onDisconnect);
        this._pump();
    }

    async _pump () {
        const reader = this.reader;
        try {
            for (;;) {
                const {value, done} = await reader.read();
                if (done) break;
                if (value && value.length) {
                    if (this.onData) this.onData(value);
                    else this._buffer.push(...value);
                    this._wake();
                }
            }
        } catch (e) {
            // 讀取失敗：板子被拔掉或重置
        }
        if (this.reader === reader) this._lost();
    }

    _wake () {
        for (const check of [...this._waiters]) check();
    }

    _onDisconnect (event) {
        if (event.target === this.port && !this._closing) this._lost();
    }

    _lost () {
        if (this._closing) return;
        this.close(); // 讀寫鎖沒釋放的話，同一個連接埠之後都打不開
        if (this.onLost) this.onLost();
    }

    clear () {
        this._buffer = [];
    }

    async write (bytes) {
        if (!this.writer) throw new Error('連線已中斷');
        await within(this.writer.write(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)), TIMEOUT_MS.write);
    }

    /**
     * 讀取剛好 count 個位元組；逾時或連線關閉時丟錯。
     * @param {number} count - 要讀的位元組數
     * @param {number} timeoutMs - 逾時毫秒
     * @returns {Promise<Uint8Array>} 讀到的資料
     */
    read (count, timeoutMs) {
        return new Promise((resolve, reject) => {
            // 結束後一定要離開等待名單，不然會吃掉後來的回應
            const finish = (settle, value) => {
                clearTimeout(timer);
                this._waiters.delete(check);
                settle(value);
            };
            const check = () => {
                if (this._buffer.length >= count) finish(resolve, Uint8Array.from(this._buffer.splice(0, count)));
                else if (this._closing) finish(reject, new Error('連線已中斷'));
            };
            const timer = setTimeout(() => finish(reject, new Error('讀取逾時')), timeoutMs);
            this._waiters.add(check);
            check();
        });
    }

    /**
     * 控制 DTR／RTS 線（Uno 用 DTR 觸發重置）。
     * @param {{dataTerminalReady: boolean, requestToSend: boolean}} signals - 訊號狀態
     * @returns {Promise<void>} 設定完成時 resolve
     */
    setSignals (signals) {
        return this.port.setSignals(signals);
    }

    /**
     * 釋放讀寫鎖並關閉連接埠。可以重複呼叫，意外斷線時也會自動執行。
     * @returns {Promise<void>} 關好時 resolve，之後同一個連接埠才能再打開；不會丟錯，也不會一直等
     */
    close () {
        if (!this._closed) {
            this._closing = true;
            this._closed = this._release();
        }
        return this._closed;
    }

    async _release () {
        const {reader, writer} = this;
        this.reader = null;
        this.writer = null;
        this._buffer = [];
        this._wake();
        navigator.serial.removeEventListener('disconnect', this._onDisconnect);
        // 每一步各自進行：前一步失敗或沒有回應，後面的還是要做
        const steps = [
            () => reader && within(reader.cancel(), TIMEOUT_MS.close),
            () => reader && reader.releaseLock(),
            () => writer && writer.releaseLock(),
            () => this.port && within(this.port.close(), TIMEOUT_MS.close)
        ];
        for (const step of steps) {
            try {
                await step();
            } catch (e) {
                // 已經關了，或板子已經拔掉
            }
        }
    }
}

SerialLink.TIMEOUT_MS = TIMEOUT_MS;

module.exports = SerialLink;
