/* eslint-disable */
// 舊作品含有已經不顯示在積木區的「連接 Arduino」積木：打得開、存檔後還在，而且不會自己打開記住的連接埠。
const {test} = require('tap');
const makeTestStorage = require('../fixtures/make-test-storage');
const VirtualMachine = require('../../src/virtual-machine');

const block = (opcode, next, parent, inputs = {}) =>
    ({opcode, next, parent, inputs, fields: {}, shadow: false, topLevel: !parent, ...(parent ? {} : {x: 0, y: 0})});

const costume = {
    assetId: 'cd21514d0531fdffb22204e0ec5ed84a', name: 'b', md5ext: 'cd21514d0531fdffb22204e0ec5ed84a.svg',
    dataFormat: 'svg', rotationCenterX: 240, rotationCenterY: 180
};

const project = {
    targets: [{
        isStage: true, name: 'Stage', variables: {}, lists: {}, broadcasts: {}, comments: {},
        blocks: {
            flag: block('event_whenflagclicked', 'flagConnect', null),
            flagConnect: block('camparduino_connect', null, 'flag'),
            wait: block('control_wait', 'waitConnect', null, {DURATION: [1, [5, '0']]}),
            waitConnect: block('camparduino_connect', null, 'wait'),
            single: block('camparduino_connect', null, null)
        },
        currentCostume: 0, costumes: [costume], sounds: [], volume: 100, layerOrder: 0,
        tempo: 60, videoTransparency: 50, videoState: 'on', textToSpeechLanguage: null
    }],
    monitors: [], extensions: ['camparduino'], meta: {semver: '3.0.0', vm: '0.2.0', agent: ''}
};

test('舊作品的連接積木', async t => {
    let requests = 0;
    Object.defineProperty(globalThis, 'navigator', {configurable: true, value: {serial: {
        requestPort: async () => {
            requests++;
            throw Object.assign(new Error('cancelled'), {name: 'NotFoundError'});
        },
        addEventListener: () => {},
        removeEventListener: () => {}
    }}});
    const vm = new VirtualMachine();
    vm.attachStorage(makeTestStorage());
    vm.start();
    t.teardown(() => vm.quit());
    await vm.loadProject(JSON.stringify(project));

    const saved = JSON.parse(vm.toJSON()).targets[0].blocks;
    t.equal(Object.values(saved).filter(b => b.opcode === 'camparduino_connect').length, 3);

    const ext = vm.runtime.peripheralExtensions.camparduino;
    let opened = 0;
    const run = async start => {
        requests = 0;
        opened = 0;
        ext.port = {open: async () => {
            opened++;
            throw Object.assign(new Error('busy'), {name: 'NetworkError'});
        }, close: async () => {}};
        start();
        const deadline = Date.now() + 5000;
        while (!(requests || opened) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 20));
        await new Promise(resolve => setTimeout(resolve, 100));
        return {requests, opened};
    };
    const click = id => vm.runtime.toggleScript(id, {target: vm.runtime.getTargetForStage(), stackClick: true});

    t.same(await run(() => vm.greenFlag()), {requests: 1, opened: 0}, '綠旗：重新選擇，不打開記住的連接埠');
    t.same(await run(() => click('wait')), {requests: 1, opened: 0}, '點整串積木才輪到它：也要重新選擇');
    t.same(await run(() => click('single')), {requests: 0, opened: 1}, '直接點這個積木：沿用記住的連接埠');
});
