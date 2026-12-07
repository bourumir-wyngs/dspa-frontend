/**
 * Runs in the popup opened by the protein viewer's Undock button.
 */
(() => {
    const parentWindow = window.opener;
    if (!parentWindow) return;
    const origin = window.location.origin;
    const output = document.getElementById('message');
    let port;
    let state;

    function connect(event) {
        if (event.origin !== origin || event.source !== parentWindow ||
            event.data?.type !== 'viewer-connect' || !event.ports[0]) return;
        port = event.ports[0];
        window.removeEventListener('message', connect);
        port.onmessage = ({ data }) => {
            output.textContent = JSON.stringify(data, null, 2);
            if (data.type === 'state') {
                // Confirm the first snapshot arrived before the main page hides its viewer.
                if (!state) port.postMessage({ type: 'viewer-connected' });
                state = data;
            }
        };
    }

    // These are the bubbling events emitted by the structure component.
    // The text-only popup can receive them without mounting a 3D viewer.
    document.addEventListener('change', ({ detail }) => {
        if (state && typeof detail?.highlight === 'string') {
            port.postMessage({ type: 'highlight', proteinAccession: state.proteinAccession,
                structureId: state.structureId, value: detail.highlight });
        }
    });
    document.addEventListener('plddt-change', ({ detail }) => {
        if (state && Array.isArray(detail?.scores)) {
            port.postMessage({ type: 'plddt-change', proteinAccession: detail.proteinAccession,
                structureId: detail.structureId, scores: detail.scores });
        }
    });
    window.addEventListener('pagehide', () => {
        port?.postMessage({ type: 'closing' });
        port?.close();
    });
    window.addEventListener('message', connect);
    parentWindow.postMessage({ type: 'viewer-ready' }, origin);
})();
