const {test} = require('tap');
const makeTestStorage = require('../fixtures/make-test-storage');
const dispatch = require('../../src/dispatch/central-dispatch');
const FaceSensing = require('../../src/extensions/scratch3_face_sensing');
const VirtualMachine = require('../../src/virtual-machine');

const costume = {
    assetId: 'cd21514d0531fdffb22204e0ec5ed84a',
    name: 'costume',
    md5ext: 'cd21514d0531fdffb22204e0ec5ed84a.svg',
    dataFormat: 'svg',
    rotationCenterX: 240,
    rotationCenterY: 180
};

const penBlock = {
    opcode: 'pen_clear', next: null, parent: null, inputs: {}, fields: {}, shadow: false, topLevel: true, x: 0, y: 0
};

const target = (name, blocks = {}) => ({
    isStage: name === 'Stage',
    name,
    variables: {},
    lists: {},
    broadcasts: {},
    comments: {},
    blocks,
    currentCostume: 0,
    costumes: [costume],
    sounds: [],
    volume: 100,
    layerOrder: name === 'Stage' ? 0 : 1
});

/**
 * @param {object} t - the test, to stop the VM when it ends.
 * @param {object} [blocksByTarget] - the blocks of each target.
 * @returns {Promise<VirtualMachine>} a VM with a stage and two sprites.
 */
const makeVM = async (t, blocksByTarget = {}) => {
    const vm = new VirtualMachine();
    vm.attachStorage(makeTestStorage());
    t.teardown(() => vm.quit());
    await vm.loadProject(JSON.stringify({
        targets: ['Stage', 'Cat', 'Dog'].map(name => target(name, blocksByTarget[name])),
        monitors: [],
        extensions: [],
        meta: {semver: '3.0.0', vm: '0.2.0', agent: ''}
    }));
    return vm;
};

const paletteIds = vm => vm.runtime.getBlocksXML().map(category => category.id);

/**
 * Replace the camera with one that only counts.
 * @param {VirtualMachine} vm - the VM.
 * @returns {{isOn: boolean}} whether the camera is on.
 */
const fakeCamera = vm => {
    const camera = {isOn: false};
    vm.runtime.ioDevices.video.enableVideo = () => {
        camera.isOn = true;
        return Promise.resolve();
    };
    vm.runtime.ioDevices.video.disableVideo = () => {
        camera.isOn = false;
    };
    return camera;
};

test('a removed extension leaves the palette and comes back as the same instance', async t => {
    const vm = await makeVM(t);
    const manager = vm.extensionManager;
    const removed = [];
    vm.on('EXTENSION_REMOVED', id => removed.push(id));

    await manager.loadExtensionURL('camparduino');
    await manager.loadExtensionURL('pen');
    const arduino = vm.runtime.peripheralExtensions.camparduino;
    let disconnects = 0;
    arduino.disconnect = () => disconnects++;

    t.equal(manager.removeExtension('camparduino'), true);
    t.same(removed, ['camparduino']);
    t.same(paletteIds(vm), ['pen']);
    t.equal(manager.isExtensionLoaded('camparduino'), false);
    t.equal(disconnects, 1);
    t.notOk(vm.runtime.peripheralExtensions.camparduino);
    t.equal(manager.removeExtension('camparduino'), false, 'there is nothing left to remove');
    await manager.refreshBlocks();
    t.same(paletteIds(vm), ['pen'], 'changing the language does not bring it back');

    await manager.loadExtensionURL('camparduino');
    t.same(paletteIds(vm), ['pen', 'camparduino']);
    t.equal(vm.runtime.peripheralExtensions.camparduino, arduino);

    manager.removeExtension('camparduino');
    manager.loadExtensionIdSync('camparduino');
    t.same(paletteIds(vm), ['pen', 'camparduino']);
});

test('an extension that is in use stays', async t => {
    const vm = await makeVM(t, {Stage: {a: penBlock}, Dog: {b: penBlock}});
    const manager = vm.extensionManager;

    t.equal(manager.removeExtension('pen'), false);
    t.same(manager.getRemovalBlockers('pen').targets.map(({sprite}) => sprite.name), ['Stage', 'Dog']);
    t.same(paletteIds(vm), ['pen']);

    vm.runtime.targets.forEach(({blocks}) => Object.keys(blocks._blocks).forEach(id => blocks.deleteBlock(id)));
    t.equal(manager.removeExtension('pen'), true);
});

test('an extension that is busy stays', async t => {
    const vm = await makeVM(t);
    await vm.extensionManager.loadExtensionURL('camparduino');
    const arduino = vm.runtime.peripheralExtensions.camparduino;
    arduino.busy = true;
    t.equal(vm.extensionManager.removeExtension('camparduino'), false);
    t.equal(vm.extensionManager.getRemovalBlockers('camparduino').isBusy, true);
    arduino.busy = false;
    t.equal(vm.extensionManager.removeExtension('camparduino'), true);
});

test('monitors go with the extension, so that saving does not bring it back', async t => {
    const vm = await makeVM(t);
    await vm.extensionManager.loadExtensionURL('music');
    const {runtime} = vm;
    runtime.monitorBlocks.createBlock({
        id: 'music_getTempo', opcode: 'music_getTempo', inputs: {}, fields: {}, next: null, topLevel: true
    });
    const setChecked = value =>
        runtime.monitorBlocks.changeBlock({id: 'music_getTempo', element: 'checkbox', value}, runtime);
    setChecked(true);
    t.equal(JSON.parse(vm.toJSON()).monitors.length, 1);

    let changes = 0;
    vm.on('PROJECT_CHANGED', () => changes++);
    vm.extensionManager.removeExtension('music');
    t.same(JSON.parse(vm.toJSON()).monitors, []);
    t.equal(changes, 1);
    t.equal(runtime.monitorBlocks.getBlock('music_getTempo').isMonitored, false);

    await vm.extensionManager.loadExtensionURL('music');
    setChecked(true);
    t.equal(runtime.getMonitorState().size, 1, 'the checkbox works again after adding the extension back');
});

test('undoing the deletion of a block brings its extension back', async t => {
    const vm = await makeVM(t);
    await vm.extensionManager.loadExtensionURL('pen');
    vm.extensionManager.removeExtension('pen');

    const create = (id, opcode) => vm.blockListener({
        type: 'create',
        blockId: id,
        xml: {outerHTML: `<block type="${opcode}" id="${id}" x="0" y="0"></block>`}
    });
    create('a', 'motion_ifonedgebounce');
    t.same(paletteIds(vm), []);
    create('b', 'pen_clear');
    t.same(paletteIds(vm), ['pen']);
});

test('loading a project that uses a removed extension brings it back', async t => {
    const vm = await makeVM(t, {Cat: {a: penBlock}});
    const project = vm.toJSON();
    vm.runtime.targets.forEach(({blocks}) => blocks.deleteBlock('a'));
    vm.extensionManager.removeExtension('pen');
    t.same(paletteIds(vm), []);
    await vm.loadProject(project);
    t.same(paletteIds(vm), ['pen']);
});

test('the camera goes off with the last extension that uses it', async t => {
    const vm = await makeVM(t);
    const camera = fakeCamera(vm);
    const manager = vm.extensionManager;
    await manager.loadExtensionURL('videoSensing');
    const videoSensing = dispatch.services[manager._loadedExtensions.get('videoSensing')];
    await manager.loadExtensionURL('pen');
    t.equal(camera.isOn, true);

    const stand = {usesCamera: true};
    dispatch.setServiceSync('other_camera_extension', stand);
    manager._loadedExtensions.set('other', 'other_camera_extension');
    manager.removeExtension('videoSensing');
    t.equal(camera.isOn, true, 'another extension still needs it');
    await manager.loadExtensionURL('videoSensing');

    stand.usesCamera = false;
    manager.removeExtension('videoSensing');
    t.equal(camera.isOn, false, 'the other extension is there, but its video is off');
    manager._loadedExtensions.delete('other');
    vm.runtime.emit('PROJECT_LOADED');
    t.equal(camera.isOn, false, 'loading another project leaves it off');

    await manager.loadExtensionURL('videoSensing');
    t.equal(camera.isOn, true, 'adding the extension again turns it on, as it did the first time');
    videoSensing.videoToggle({VIDEO_STATE: 'off'});
    t.equal(videoSensing.usesCamera, false);
    manager.removeExtension('videoSensing');
});

test('video sensing and face sensing stop analyzing the camera', async t => {
    const vm = await makeVM(t);
    fakeCamera(vm);
    let frames = 0;
    vm.runtime.ioDevices.video.getFrame = () => {
        frames++;
        return null;
    };
    const wait = () => new Promise(resolve => setTimeout(resolve, 150));
    const countFrames = async () => {
        frames = 0;
        await wait();
        return frames;
    };

    await vm.extensionManager.loadExtensionURL('videoSensing');
    const once = await countFrames();
    t.ok(once > 0);
    vm.extensionManager.removeExtension('videoSensing');
    t.equal(await countFrames(), 0);
    await vm.extensionManager.loadExtensionURL('videoSensing');
    const again = await countFrames();
    t.ok(again > 0 && again < once * 1.7, 'one loop, not two');
    vm.extensionManager.removeExtension('videoSensing');

    const face = Object.create(FaceSensing.prototype);
    Object.assign(face, {runtime: vm.runtime, _isDetectedArray: [true], _smoothedIsDetected: true, _currentFace: {}});
    face._start({estimateFaces: () => Promise.resolve([])});
    t.ok(await countFrames() > 0);
    Object.assign(face, {_cachedSize: 40, _cachedTilt: 10});
    face.onRemoved();
    t.equal(await countFrames(), 0);
    t.equal(face._currentFace, null);
    t.same([face._cachedSize, face._cachedTilt], [100, 90]);
    t.equal(face._smoothedIsDetected, false);
    face.onRestored();
    t.ok(await countFrames() > 0);
    face.onRemoved();
    face._start({}); // the detector finishes loading after the removal
    t.equal(await countFrames(), 0);
});

test('turning the camera off while it is still starting leaves no preview running', async t => {
    const vm = await makeVM(t);
    const {video} = vm.runtime.ioDevices;
    let previews = 0;
    let allow;
    video._setupPreview = () => previews++;
    video.setProvider({
        enableVideo: () => new Promise(resolve => {
            allow = resolve;
        }),
        disableVideo: () => {}
    });
    let enabled = video.enableVideo();
    video.disableVideo();
    allow(video.provider);
    await enabled;
    t.equal(previews, 0);
    enabled = video.enableVideo();
    allow(); // the provider resolves with nothing when the user denies the camera
    await enabled;
    t.equal(previews, 0);
    enabled = video.enableVideo();
    allow(video.provider);
    await enabled;
    t.equal(previews, 1);
});

test('a project with only a monitor from a removed extension brings the extension back', async t => {
    const vm = await makeVM(t);
    await vm.extensionManager.loadExtensionURL('music');
    const {monitorBlocks} = vm.runtime;
    monitorBlocks.createBlock({
        id: 'music_getTempo', opcode: 'music_getTempo', inputs: {}, fields: {}, next: null, topLevel: true
    });
    monitorBlocks.changeBlock({id: 'music_getTempo', element: 'checkbox', value: true}, vm.runtime);
    const project = vm.toJSON();
    vm.extensionManager.removeExtension('music');

    await vm.loadProject(project);
    t.same(paletteIds(vm), ['music']);
    t.equal(monitorBlocks.getBlock('music_getTempo').isMonitored, true);
    t.equal(vm.runtime.getMonitorState().size, 1);
});

test('no sprite keeps drawing after the pen is removed', async t => {
    const vm = await makeVM(t);
    await vm.extensionManager.loadExtensionURL('pen');
    const cat = vm.runtime.getSpriteTargetByName('Cat');
    const pen = dispatch.services[vm.extensionManager._loadedExtensions.get('pen')];
    pen.penDown({}, {target: cat});
    t.equal(cat.listenerCount('TARGET_MOVED'), 1);
    vm.extensionManager.removeExtension('pen');
    t.equal(cat.listenerCount('TARGET_MOVED'), 0);
});
