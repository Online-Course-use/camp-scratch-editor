import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {defineMessages, FormattedMessage, useIntl} from 'react-intl';

import usbIcon from './icon--usb.svg';
import styles from './arduino-controls.css';

const phaseMessages = defineMessages({
    idle: {
        id: 'gui.arduinoControls.idle',
        defaultMessage: 'Arduino 未連線',
        description: 'Arduino button label when no board is connected'
    },
    selecting: {
        id: 'gui.arduinoControls.selecting',
        defaultMessage: '選擇連接埠…',
        description: 'Arduino button label while the browser asks for a serial port'
    },
    connecting: {
        id: 'gui.arduinoControls.connecting',
        defaultMessage: 'Arduino 連線中…',
        description: 'Arduino button label while connecting to the board'
    },
    disconnecting: {
        id: 'gui.arduinoControls.disconnecting',
        defaultMessage: 'Arduino 中斷連線中…',
        description: 'Arduino button label while the connection to the board is being closed'
    },
    flashing: {
        id: 'gui.arduinoControls.flashing',
        defaultMessage: '燒錄中… {progress}',
        description: 'Arduino button label while firmware is being written to the board'
    },
    connected: {
        id: 'gui.arduinoControls.connected',
        defaultMessage: 'Arduino 已連線',
        description: 'Arduino button label when a board is connected'
    }
});

const ArduinoControls = ({
    isCompact = false,
    isSmallStage = false,
    onConnect,
    onDisconnect,
    onFlash,
    onSelectPort,
    phase,
    portSelected,
    progress = null,
    status
}) => {
    const intl = useIntl();
    const containerRef = useRef(null);
    const triggerRef = useRef(null);
    const [isOpen, setIsOpen] = useState(false);

    const isConnected = phase === 'connected';
    const isBusy = !isConnected && phase !== 'idle';
    const label = intl.formatMessage(phaseMessages[phase], {
        progress: progress === null ? '' : `${progress}%`
    });

    const handleTriggerClick = useCallback(event => {
        setIsOpen(open => !open);
        // After a mouse click, give up focus so that the space key goes to the project instead of this button.
        if (event.detail > 0) event.currentTarget.blur();
    }, []);

    // The browser only shows its port chooser in response to a user gesture, so the action must run in this handler.
    const handleItemClick = action => () => {
        setIsOpen(false);
        action();
    };

    useEffect(() => {
        if (!isOpen) return;
        const handlePointerDown = event => {
            if (!containerRef.current.contains(event.target)) setIsOpen(false);
        };
        const handleKeyDown = event => {
            if (event.key !== 'Escape') return;
            event.stopPropagation(); // Escape would also leave full screen
            setIsOpen(false);
            triggerRef.current.focus();
        };
        // Capture: the blocks workspace and the stage stop these events from bubbling.
        document.addEventListener('pointerdown', handlePointerDown, true);
        document.addEventListener('keydown', handleKeyDown, true);
        return () => {
            document.removeEventListener('pointerdown', handlePointerDown, true);
            document.removeEventListener('keydown', handleKeyDown, true);
        };
    }, [isOpen]);

    return (
        <div
            className={styles.container}
            data-small-stage={isSmallStage}
            ref={containerRef}
        >
            <button
                aria-expanded={isOpen}
                aria-label={label}
                className={classNames(styles.trigger, {[styles.compact]: isCompact || isSmallStage})}
                ref={triggerRef}
                title={label}
                type="button"
                onClick={handleTriggerClick}
            >
                <img
                    alt=""
                    className={styles.icon}
                    draggable={false}
                    src={usbIcon}
                />
                <span
                    className={classNames(styles.indicator, {
                        [styles.busy]: isBusy,
                        [styles.connected]: isConnected
                    })}
                />
                {isCompact || isSmallStage ? null : <span>{label}</span>}
            </button>
            {isOpen ? (
                <div className={styles.menu}>
                    <div className={styles.status}>{status}</div>
                    <button
                        className={styles.menuItem}
                        disabled={isBusy}
                        type="button"
                        onClick={handleItemClick(onSelectPort)}
                    >
                        {portSelected ? (
                            <FormattedMessage
                                defaultMessage="更換連接埠"
                                description="Menu item to choose a different serial port for the Arduino"
                                id="gui.arduinoControls.changePort"
                            />
                        ) : (
                            <FormattedMessage
                                defaultMessage="選擇連接埠"
                                description="Menu item to choose the serial port of the Arduino"
                                id="gui.arduinoControls.selectPort"
                            />
                        )}
                    </button>
                    <button
                        className={styles.menuItem}
                        disabled={isBusy}
                        type="button"
                        onClick={handleItemClick(onFlash)}
                    >
                        <FormattedMessage
                            defaultMessage="燒錄韌體"
                            description="Menu item to write the camp firmware to the Arduino"
                            id="gui.arduinoControls.flash"
                        />
                    </button>
                    <button
                        className={styles.menuItem}
                        disabled={isBusy || isConnected}
                        type="button"
                        onClick={handleItemClick(onConnect)}
                    >
                        <FormattedMessage
                            defaultMessage="連線"
                            description="Menu item to connect to the Arduino"
                            id="gui.arduinoControls.connect"
                        />
                    </button>
                    <button
                        className={styles.menuItem}
                        disabled={!isConnected}
                        type="button"
                        onClick={handleItemClick(onDisconnect)}
                    >
                        <FormattedMessage
                            defaultMessage="中斷連線"
                            description="Menu item to disconnect from the Arduino"
                            id="gui.arduinoControls.disconnect"
                        />
                    </button>
                </div>
            ) : null}
        </div>
    );
};

ArduinoControls.propTypes = {
    isCompact: PropTypes.bool,
    isSmallStage: PropTypes.bool,
    onConnect: PropTypes.func.isRequired,
    onDisconnect: PropTypes.func.isRequired,
    onFlash: PropTypes.func.isRequired,
    onSelectPort: PropTypes.func.isRequired,
    phase: PropTypes.oneOf(Object.keys(phaseMessages)).isRequired,
    portSelected: PropTypes.bool.isRequired,
    progress: PropTypes.number,
    status: PropTypes.string.isRequired
};

export default ArduinoControls;
