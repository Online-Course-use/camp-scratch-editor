import {act, fireEvent, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import EventEmitter from 'events';
import React from 'react';

import ArduinoControls from '../../../src/containers/arduino-controls.jsx';
import {renderWithIntl} from '../../helpers/intl-helpers.jsx';

const idle = {phase: 'idle', portSelected: false, progress: null, status: '未連線'};

describe('ArduinoControls container', () => {
    let extension;
    let runtime;

    let state;

    const update = changes => act(() => {
        state = {...idle, ...changes};
        runtime.emit('CAMP_ARDUINO_UPDATE', state);
    });
    const trigger = () => screen.getByRole('button', {expanded: false});
    const openMenu = () => fireEvent.click(trigger());

    beforeEach(() => {
        jest.spyOn(console, 'error').mockImplementation(() => {}); // the VM stub fails the instanceOf prop type
        state = idle;
        extension = {
            getConnectionState: () => state,
            selectPort: jest.fn(),
            flashFirmware: jest.fn(),
            connect: jest.fn(),
            disconnect: jest.fn()
        };
        runtime = new EventEmitter();
        runtime.peripheralExtensions = {camparduino: extension};
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    test('shows nothing until the extension is loaded', () => {
        runtime.peripheralExtensions = {};
        const {container} = renderWithIntl(<ArduinoControls vm={{runtime}} />);
        expect(container).toBeEmptyDOMElement();
        runtime.peripheralExtensions = {camparduino: extension};
        update({});
        expect(trigger()).toHaveTextContent('Arduino 未連線');
    });

    test('goes away with the extension, even while the board is still disconnecting, and comes back with it', () => {
        const {container} = renderWithIntl(<ArduinoControls vm={{runtime}} />);
        update({phase: 'connected', portSelected: true});
        delete runtime.peripheralExtensions.camparduino;
        act(() => {
            runtime.emit('EXTENSION_REMOVED', 'camparduino');
        });
        expect(container).toBeEmptyDOMElement();
        update({phase: 'disconnecting', portSelected: true});
        expect(container).toBeEmptyDOMElement();
        runtime.peripheralExtensions.camparduino = extension;
        act(() => {
            runtime.emit('EXTENSION_ADDED', {id: 'camparduino'});
        });
        expect(trigger()).toBeInTheDocument();
    });

    test.each([
        ['選擇連接埠', 'selectPort'],
        ['燒錄韌體', 'flashFirmware'],
        ['連線', 'connect']
    ])('%s runs %s within the click and closes the menu', (name, method) => {
        renderWithIntl(<ArduinoControls vm={{runtime}} />);
        openMenu();
        fireEvent.click(screen.getByRole('button', {name}));
        expect(extension[method]).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole('button', {name})).toBeNull();
    });

    test('enables only the actions that make sense while connected', () => {
        renderWithIntl(<ArduinoControls vm={{runtime}} />);
        update({phase: 'connected', portSelected: true, status: '已連線（Firmata 2.5）'});
        openMenu();
        expect(screen.getByText('已連線（Firmata 2.5）')).toBeInTheDocument();
        expect(screen.getByRole('button', {name: '更換連接埠'})).toBeEnabled();
        expect(screen.getByRole('button', {name: '連線'})).toBeDisabled();
        fireEvent.click(screen.getByRole('button', {name: '中斷連線'}));
        expect(extension.disconnect).toHaveBeenCalledTimes(1);
    });

    test.each([
        [{phase: 'flashing', progress: 45}, '燒錄中… 45%'],
        [{phase: 'disconnecting'}, 'Arduino 中斷連線中…']
    ])('shows what is in progress and disables every action meanwhile: %j', (changes, label) => {
        renderWithIntl(<ArduinoControls vm={{runtime}} />);
        update({portSelected: true, ...changes});
        expect(trigger()).toHaveTextContent(label);
        openMenu();
        for (const name of ['更換連接埠', '燒錄韌體', '連線', '中斷連線']) {
            expect(screen.getByRole('button', {name})).toBeDisabled();
        }
    });

    test('closes the menu on Escape and on a press elsewhere', () => {
        renderWithIntl(<ArduinoControls vm={{runtime}} />);
        openMenu();
        fireEvent.keyDown(document, {key: 'Escape'});
        expect(screen.queryByText('燒錄韌體')).toBeNull();
        openMenu();
        fireEvent.pointerDown(document.body);
        expect(screen.queryByText('燒錄韌體')).toBeNull();
    });

    test('compact mode drops the text but keeps the accessible name', () => {
        renderWithIntl(<ArduinoControls
            isCompact
            vm={{runtime}}
        />);
        expect(trigger()).toHaveTextContent('');
        expect(trigger()).toHaveAccessibleName('Arduino 未連線');
    });
});
