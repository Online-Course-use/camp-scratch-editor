import bindAll from 'lodash.bindall';
import PropTypes from 'prop-types';
import React from 'react';
import VM from '@scratch/scratch-vm';
import {defineMessages, injectIntl} from 'react-intl';
import intlShape from '../lib/intlShape.js';

import extensionLibraryContent from '../lib/libraries/extensions/index.jsx';
// 營隊應變：暫時隱藏的擴展只從清單拿掉，不影響已經用到它的作品（見 lib/camp-hidden-extensions.js）
import campHiddenExtensions from '../lib/camp-hidden-extensions.js';

import LibraryComponent from '../components/library/library.jsx';
import ExtensionCheckbox from '../components/extension-checkbox/extension-checkbox.jsx';
import extensionIcon from '../components/action-menu/icon--sprite.svg';

const messages = defineMessages({
    extensionTitle: {
        defaultMessage: 'Choose an Extension',
        description: 'Heading for the extension library',
        id: 'gui.extensionLibrary.chooseAnExtension'
    },
    extensionUrl: {
        defaultMessage: 'Enter the URL of the extension',
        description: 'Prompt for unoffical extension url',
        id: 'gui.extensionLibrary.extensionUrl'
    }
});

class ExtensionLibrary extends React.PureComponent {
    constructor (props) {
        super(props);
        bindAll(this, [
            'handleItemSelect',
            'renderItemAction'
        ]);
        this.state = {
            blockers: null, // why the last extension that the user tried to remove is still there
            blockedId: null,
            removedIds: []
        };
    }
    handleItemSelect (item) {
        const id = item.extensionId;
        let url = item.extensionURL ? item.extensionURL : id;
        if (!item.disabled && !id) {
            // eslint-disable-next-line no-alert
            url = prompt(this.props.intl.formatMessage(messages.extensionUrl));
        }
        if (id && !item.disabled) {
            if (this.props.vm.extensionManager.isExtensionLoaded(url)) {
                this.props.onCategorySelected(id);
            } else {
                this.props.vm.extensionManager.loadExtensionURL(url).then(() => {
                    this.props.onCategorySelected(id);
                });
            }
        }
    }
    handleUncheck (extensionId, event) {
        const {extensionManager} = this.props.vm;
        if (!extensionManager.removeExtension(extensionId)) {
            this.setState({blockedId: extensionId, blockers: extensionManager.getRemovalBlockers(extensionId)});
            return;
        }
        this.setState(({removedIds}) => ({
            blockedId: null,
            blockers: null,
            removedIds: [...removedIds, extensionId]
        }));
        // The checkbox is going away, so hand the keyboard focus to the card, which comes right before it.
        event.currentTarget.parentElement.previousElementSibling.focus({preventScroll: true});
    }
    renderItemAction ({extensionId, name}) {
        const isLoaded = this.props.vm.extensionManager.isExtensionLoaded(extensionId);
        if (!isLoaded && !this.state.removedIds.includes(extensionId)) return null;
        return (
            <ExtensionCheckbox
                blockers={this.state.blockedId === extensionId ? this.state.blockers : null}
                extensionName={typeof name === 'string' ? name : this.props.intl.formatMessage(name.props)}
                isChecked={isLoaded}
                // eslint-disable-next-line react/jsx-no-bind
                onUncheck={event => this.handleUncheck(extensionId, event)}
            />
        );
    }
    render () {
        const extensionLibraryThumbnailData = extensionLibraryContent
            .filter(extension => !campHiddenExtensions.includes(extension.extensionId))
            .map(extension => ({
                rawURL: extension.iconURL || extensionIcon,
                ...extension
            }));
        return (
            <LibraryComponent
                data={extensionLibraryThumbnailData}
                filterable={false}
                id="extensionLibrary"
                renderItemAction={this.renderItemAction}
                title={this.props.intl.formatMessage(messages.extensionTitle)}
                visible={this.props.visible}
                onItemSelected={this.handleItemSelect}
                onRequestClose={this.props.onRequestClose}
            />
        );
    }
}

ExtensionLibrary.propTypes = {
    intl: intlShape.isRequired,
    onCategorySelected: PropTypes.func,
    onRequestClose: PropTypes.func,
    visible: PropTypes.bool,
    vm: PropTypes.instanceOf(VM).isRequired
};

export default injectIntl(ExtensionLibrary);
