import PropTypes from 'prop-types';
import React, {useCallback, useEffect, useState} from 'react';
import VM from '@scratch/scratch-vm';

import ArduinoControlsComponent from '../components/arduino-controls/arduino-controls.jsx';

const EXTENSION_ID = 'camparduino';
const UPDATE_EVENTS = ['CAMP_ARDUINO_UPDATE', 'EXTENSION_ADDED', 'EXTENSION_REMOVED'];

/**
 * Connect and flash an Arduino from the stage header. Renders nothing while the Arduino extension is not loaded.
 * @param {object} props - component props.
 * @param {boolean} props.isCompact - show only the icon, for when space is tight.
 * @param {boolean} props.isSmallStage - the stage is small: as isCompact, and other controls must make room too.
 * @param {VM} props.vm - the VM that the extension is loaded in.
 * @returns {React.ReactElement|null} the controls.
 */
const ArduinoControls = ({isCompact, isSmallStage, vm}) => {
    const {runtime} = vm;
    const getExtension = useCallback(() => runtime.peripheralExtensions[EXTENSION_ID], [runtime]);
    const [state, setState] = useState(() => getExtension()?.getConnectionState());

    useEffect(() => {
        // Ask the runtime instead of using the event's data: a removed extension still reports that it disconnected.
        const update = () => setState(getExtension()?.getConnectionState());
        UPDATE_EVENTS.forEach(event => runtime.on(event, update));
        // The extension may have been loaded, or its state may have changed, since the first render.
        update();
        return () => UPDATE_EVENTS.forEach(event => runtime.off(event, update));
    }, [runtime, getExtension]);

    const handleSelectPort = useCallback(() => getExtension().selectPort(), [getExtension]);
    const handleFlash = useCallback(() => getExtension().flashFirmware(), [getExtension]);
    const handleConnect = useCallback(() => getExtension().connect(), [getExtension]);
    const handleDisconnect = useCallback(() => getExtension().disconnect(), [getExtension]);

    if (!state) return null;
    return (
        <ArduinoControlsComponent
            {...state}
            isCompact={isCompact}
            isSmallStage={isSmallStage}
            onConnect={handleConnect}
            onDisconnect={handleDisconnect}
            onFlash={handleFlash}
            onSelectPort={handleSelectPort}
        />
    );
};

ArduinoControls.propTypes = {
    isCompact: PropTypes.bool,
    isSmallStage: PropTypes.bool,
    vm: PropTypes.instanceOf(VM).isRequired
};

export default ArduinoControls;
