import PropTypes from 'prop-types';
import React, {useCallback, useEffect, useState} from 'react';
import VM from '@scratch/scratch-vm';

import ArduinoControlsComponent from '../components/arduino-controls/arduino-controls.jsx';

const EXTENSION_ID = 'camparduino';
const UPDATE_EVENT = 'CAMP_ARDUINO_UPDATE';

/**
 * Connect and flash an Arduino from the stage header. Renders nothing until the Arduino extension is loaded.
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
        runtime.on(UPDATE_EVENT, setState);
        // The extension may have been loaded, or its state may have changed, since the first render.
        setState(getExtension()?.getConnectionState());
        return () => runtime.off(UPDATE_EVENT, setState);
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
