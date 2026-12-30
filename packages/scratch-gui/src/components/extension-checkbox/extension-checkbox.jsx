import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import {defineMessages, FormattedMessage, useIntl} from 'react-intl';

import styles from './extension-checkbox.css';

const messages = defineMessages({
    stage: {
        id: 'gui.stageSelector.stage',
        defaultMessage: 'Stage',
        description: 'Label for the stage in the stage selector'
    }
});

// The page's own key handler cancels the default action of keys released outside the stage, which for the space key is
// toggling the checkbox. It has to see the other keys, or a sprite may take one as still pressed.
const keepSpaceKey = event => {
    if (event.key === ' ') event.stopPropagation();
};

/**
 * Sits on the card of an extension that is in the palette. Unchecking it takes the extension out, and it goes away.
 * @param {object} props - component props.
 * @param {{isBusy: boolean, targets: Array}} [props.blockers] - what kept the extension from being removed.
 * @param {string} props.extensionName - the name on the card.
 * @param {boolean} props.isChecked - the extension is in the palette, rather than just taken out.
 * @param {Function} props.onUncheck - called when the user unchecks it.
 * @returns {React.ReactElement} the checkbox, and why the extension could not be removed if that is the case.
 */
const ExtensionCheckbox = ({blockers, extensionName, isChecked, onUncheck}) => {
    const intl = useIntl();
    const names = (blockers?.targets ?? [])
        .map(target => (target.isStage ? intl.formatMessage(messages.stage) : target.getName()));
    return (
        <>
            <label className={classNames(styles.target, {[styles.leaving]: !isChecked})}>
                <input
                    aria-label={extensionName}
                    checked={isChecked}
                    className={styles.checkbox}
                    disabled={!isChecked}
                    type="checkbox"
                    onChange={onUncheck}
                    onKeyUp={keepSpaceKey}
                />
            </label>
            {/* Always there, because screen readers only announce changes inside an element that they already know. */}
            <div
                className={styles.announcement}
                role="status"
            >
                {isChecked ? null : (
                    <FormattedMessage
                        defaultMessage="{extension} unchecked"
                        description="Read out by screen readers after the user unchecks an extension"
                        id="gui.extensionCheckbox.unchecked"
                        values={{extension: extensionName}}
                    />
                )}
            </div>
            {blockers ? (
                <div
                    className={styles.reason}
                    role="alert"
                >
                    {blockers.isBusy ? (
                        <FormattedMessage
                            defaultMessage="In use right now. Wait until it finishes"
                            description="Why an extension cannot be removed: it is e.g. writing to a board"
                            id="gui.extensionCheckbox.busy"
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage="First delete the {extension} blocks in {names}"
                            description="Why an extension cannot be removed: these sprites have blocks from it"
                            id="gui.extensionCheckbox.inUse"
                            values={{extension: extensionName, names: intl.formatList(names)}}
                        />
                    )}
                </div>
            ) : null}
        </>
    );
};

ExtensionCheckbox.propTypes = {
    blockers: PropTypes.shape({
        isBusy: PropTypes.bool,
        targets: PropTypes.arrayOf(PropTypes.shape({
            getName: PropTypes.func,
            isStage: PropTypes.bool
        }))
    }),
    extensionName: PropTypes.string.isRequired,
    isChecked: PropTypes.bool.isRequired,
    onUncheck: PropTypes.func.isRequired
};

export default ExtensionCheckbox;
