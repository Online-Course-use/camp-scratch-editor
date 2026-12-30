import {act, fireEvent, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import React from 'react';
import {Provider} from 'react-redux';
import configureStore from 'redux-mock-store';

import ExtensionLibrary from '../../../src/containers/extension-library.jsx';
import campMessages from '../../../src/lib/camp-messages.js';
import {PLATFORM} from '../../../src/lib/platform.js';
import {renderWithIntl} from '../../helpers/intl-helpers.jsx';

const state = {scratchGui: {platform: {platform: PLATFORM.WEB}}, locales: {isRtl: false}};
const sprite = name => ({getName: () => name, isStage: false});
const stage = {getName: () => 'Stage', isStage: true};

describe('ExtensionLibrary container', () => {
    let blockers;
    let loaded;
    let onCategorySelected;
    let onRequestClose;
    let vm;

    const open = (locale = 'zh-tw') => {
        renderWithIntl(
            <Provider store={configureStore()(state)}>
                <ExtensionLibrary
                    vm={vm}
                    onCategorySelected={onCategorySelected}
                    onRequestClose={onRequestClose}
                />
            </Provider>,
            {locale, messages: locale === 'en' ? {} : {...campMessages[locale], 'gui.stageSelector.stage': '舞台'}}
        );
        act(() => jest.runAllTimers()); // the library shows a spinner first
    };
    // Queries by role are slow on a page with this many cards.
    const removeButtons = () => screen.queryAllByLabelText(/^移除「/);
    const removeArduino = () => fireEvent.click(screen.getByLabelText('移除「Arduino Uno」'));
    const alert = () => document.querySelector('[role=alert]');
    const status = () => document.querySelector('#extension-card-camparduino ~ [role=status]');

    beforeEach(() => {
        jest.useFakeTimers();
        jest.spyOn(console, 'error').mockImplementation(() => {}); // the VM stub fails the instanceOf prop type
        blockers = {isBusy: false, targets: []};
        loaded = new Set(['camparduino', 'music']);
        onCategorySelected = jest.fn();
        onRequestClose = jest.fn();
        vm = {extensionManager: {
            isExtensionLoaded: id => loaded.has(id),
            getRemovalBlockers: () => blockers,
            removeExtension: jest.fn(id => !blockers.isBusy && !blockers.targets.length && loaded.delete(id))
        }};
    });

    afterEach(() => {
        jest.restoreAllMocks();
        jest.useRealTimers();
    });

    test('only extensions that were added can be removed', () => {
        open();
        expect(removeButtons().map(button => button.getAttribute('aria-label')))
            .toEqual(['移除「Arduino Uno」', '移除「Music」']);
    });

    test('removing says so on the card and keeps the library open', () => {
        open();
        removeArduino();
        expect(vm.extensionManager.removeExtension).toHaveBeenCalledWith('camparduino');
        expect(status()).toHaveTextContent('已移除');
        expect(removeButtons()).toHaveLength(1);
        expect(document.getElementById('extension-card-camparduino')).toHaveFocus();
        loaded.add('camparduino'); // e.g. another project was loaded behind the library
        fireEvent.click(removeButtons()[0]);
        expect(removeButtons()).toHaveLength(1);
        expect(onCategorySelected).not.toHaveBeenCalled();
        expect(onRequestClose).not.toHaveBeenCalled();
    });

    test.each([
        [[sprite('角色1')], '請先刪掉「角色1」裡的「Arduino Uno」積木'],
        [[stage, sprite('貓')], '請先刪掉「舞台和貓」裡的「Arduino Uno」積木'],
        [['A', 'B', 'C', 'D'].map(sprite), '請先刪掉「A、B、C和D」裡的「Arduino Uno」積木']
    ])('an extension in use stays, with the sprites that use it (%#)', (targets, reason) => {
        blockers = {isBusy: false, targets};
        open();
        removeArduino();
        expect(alert()).toHaveTextContent(reason);
        expect(removeButtons()).toHaveLength(2);
    });

    test('an extension that is busy stays until it finishes', () => {
        blockers = {isBusy: true, targets: []};
        open();
        removeArduino();
        expect(alert()).toHaveTextContent('正在使用中，完成後再移除');
        blockers = {isBusy: false, targets: []};
        removeArduino();
        expect(alert()).toBeNull();
        expect(status()).toHaveTextContent('已移除');
    });

    test('is translated', () => {
        blockers = {isBusy: false, targets: [stage, sprite('Cat')]};
        open('en');
        const button = screen.getByLabelText('Remove Arduino Uno');
        expect(button).toHaveTextContent('Remove');
        fireEvent.click(button);
        expect(alert()).toHaveTextContent('First delete the Arduino Uno blocks in Stage and Cat');
    });
});
