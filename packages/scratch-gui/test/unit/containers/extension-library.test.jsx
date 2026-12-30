import {act, fireEvent, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import React from 'react';
import {Provider} from 'react-redux';
import configureStore from 'redux-mock-store';

import ExtensionLibrary from '../../../src/containers/extension-library.jsx';
import {ModalFocusProvider} from '../../../src/contexts/modal-focus-context.jsx';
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
                <ModalFocusProvider>
                    <ExtensionLibrary
                        vm={vm}
                        onCategorySelected={onCategorySelected}
                        onRequestClose={onRequestClose}
                    />
                </ModalFocusProvider>
            </Provider>,
            {locale, messages: locale === 'en' ? {} : {...campMessages[locale], 'gui.stageSelector.stage': '舞台'}}
        );
        act(() => jest.runAllTimers()); // the library shows a spinner first
    };
    // Queries by role are slow on a page with this many cards.
    const checkboxes = () => [...document.querySelectorAll('[type=checkbox]')];
    const arduino = () => screen.getByLabelText('Arduino Uno');
    const alert = () => document.querySelector('[role=alert]');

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

    test('only extensions that were added have a checkbox', () => {
        open();
        expect(checkboxes().map(box => [box.getAttribute('aria-label'), box.checked]))
            .toEqual([['Arduino Uno', true], ['Music', true]]);
    });

    test('unchecking removes the extension and keeps the library open', () => {
        open();
        fireEvent.click(arduino());
        expect(vm.extensionManager.removeExtension).toHaveBeenCalledWith('camparduino');
        expect(arduino()).not.toBeChecked();
        expect(arduino()).toBeDisabled(); // it is on its way out
        expect(document.querySelector('#extension-card-camparduino ~ [role=status]'))
            .toHaveTextContent('「Arduino Uno」已取消勾選');
        expect(document.getElementById('extension-card-camparduino')).toHaveFocus();
        loaded.add('camparduino'); // e.g. another project was loaded behind the library
        fireEvent.click(screen.getByLabelText('Music'));
        expect(arduino()).toBeChecked();
        expect(arduino()).toBeEnabled();
        expect(onCategorySelected).not.toHaveBeenCalled();
        expect(onRequestClose).not.toHaveBeenCalled();
    });

    test('the area around the box works too, and the rest of the card still selects the extension', () => {
        open();
        fireEvent.click(arduino().closest('label'));
        expect(arduino()).not.toBeChecked();
        expect(onCategorySelected).not.toHaveBeenCalled();
        fireEvent.click(document.getElementById('extension-card-music'));
        expect(onCategorySelected).toHaveBeenCalledWith('music');
        expect(onRequestClose).toHaveBeenCalled();
    });

    test('only the space key is kept from the key handler of the page', () => {
        const onKeyUp = jest.fn(event => event.key);
        document.addEventListener('keyup', onKeyUp);
        open();
        fireEvent.keyUp(arduino(), {key: ' '});
        fireEvent.keyUp(arduino(), {key: 'a'});
        document.removeEventListener('keyup', onKeyUp);
        expect(onKeyUp.mock.results.map(({value}) => value)).toEqual(['a']);
    });

    test.each([
        [[sprite('角色1')], '請先刪掉「角色1」裡的「Arduino Uno」積木'],
        [[stage, sprite('貓')], '請先刪掉「舞台和貓」裡的「Arduino Uno」積木'],
        [['A', 'B', 'C', 'D'].map(sprite), '請先刪掉「A、B、C和D」裡的「Arduino Uno」積木']
    ])('an extension in use stays, with the sprites that use it (%#)', (targets, reason) => {
        blockers = {isBusy: false, targets};
        open();
        fireEvent.click(arduino());
        expect(alert()).toHaveTextContent(reason);
        expect(arduino()).toBeChecked();
    });

    test('an extension that is busy stays until it finishes', () => {
        blockers = {isBusy: true, targets: []};
        open();
        fireEvent.click(arduino());
        expect(alert()).toHaveTextContent('正在使用中，請等它完成');
        expect(arduino()).toBeChecked();
        blockers = {isBusy: false, targets: []};
        fireEvent.click(arduino());
        expect(alert()).toBeNull();
        expect(arduino()).not.toBeChecked();
    });

    test('is translated', () => {
        blockers = {isBusy: false, targets: [stage, sprite('Cat')]};
        open('en');
        fireEvent.click(arduino());
        expect(alert()).toHaveTextContent('First delete the Arduino Uno blocks in Stage and Cat');
    });
});
