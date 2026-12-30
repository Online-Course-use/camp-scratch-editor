import PropTypes from 'prop-types';
import React from 'react';
import {defineMessages, FormattedMessage, useIntl} from 'react-intl';

import styles from './remove-extension.css';

const messages = defineMessages({
    label: {
        id: 'gui.removeExtension.label',
        defaultMessage: 'Remove {extension}',
        description: 'Accessible name of the button that removes an extension from the palette'
    },
    stage: {
        id: 'gui.stageSelector.stage',
        defaultMessage: 'Stage',
        description: 'Label for the stage in the stage selector'
    }
});

// The page's own key handler cancels the default action of keys released outside the stage, which for the space key is
// pressing the button.
const keepSpaceKey = event => event.stopPropagation();

/**
 * Sits on the card of a loaded extension in the extension library, to take the extension out of the palette.
 * @param {object} props - component props.
 * @param {{isBusy: boolean, targets: Array}} [props.blockers] - what kept the extension from being removed.
 * @param {string} props.extensionName - the name on the card.
 * @param {boolean} props.isRemoved - the extension was just removed.
 * @param {Function} props.onRemove - called when the button is clicked.
 * @returns {React.ReactElement} the button, and why the extension could not be removed if that is the case.
 */
const RemoveExtension = ({blockers, extensionName, isRemoved = false, onRemove}) => {
    const intl = useIntl();
    const names = (blockers?.targets ?? [])
        .map(target => (target.isStage ? intl.formatMessage(messages.stage) : target.getName()));
    return (
        <>
            {isRemoved ? null : (
                <button
                    aria-label={intl.formatMessage(messages.label, {extension: extensionName})}
                    className={styles.button}
                    type="button"
                    onClick={onRemove}
                    onKeyUp={keepSpaceKey}
                >
                    <FormattedMessage
                        defaultMessage="Remove"
                        description="Button that removes an extension from the palette"
                        id="gui.removeExtension.remove"
                    />
                </button>
            )}
            {/* Always there, because screen readers only announce changes inside an element that they already know. */}
            <div role="status">
                {isRemoved ? (
                    <div className={styles.removed}>
                        <FormattedMessage
                            defaultMessage="Removed"
                            description="Shown for a moment on the card of an extension that was just removed"
                            id="gui.removeExtension.removed"
                        />
                    </div>
                ) : null}
            </div>
            {blockers ? (
                <div
                    className={styles.reason}
                    role="alert"
                >
                    {blockers.isBusy ? (
                        <FormattedMessage
                            defaultMessage="In use right now. Remove it when it finishes"
                            description="Why an extension cannot be removed: it is e.g. writing to a board"
                            id="gui.removeExtension.busy"
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage="First delete the {extension} blocks in {names}"
                            description="Why an extension cannot be removed: these sprites have blocks from it"
                            id="gui.removeExtension.inUse"
                            values={{extension: extensionName, names: intl.formatList(names)}}
                        />
                    )}
                </div>
            ) : null}
        </>
    );
};

RemoveExtension.propTypes = {
    blockers: PropTypes.shape({
        isBusy: PropTypes.bool,
        targets: PropTypes.arrayOf(PropTypes.shape({
            getName: PropTypes.func,
            isStage: PropTypes.bool
        }))
    }),
    extensionName: PropTypes.string.isRequired,
    isRemoved: PropTypes.bool,
    onRemove: PropTypes.func.isRequired
};

export default RemoveExtension;
