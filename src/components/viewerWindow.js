// Each popup gets its own port. Only the initial handshake uses window messages.
export function connectViewerWindow(popup, structure, { onReady, onClose }) {
    const origin = window.location.origin;
    const manager = structure.closest('nightingale-manager');
    let port;
    let state;
    let lastHighlight;

    function sendSnapshot() {
        if (!port || !state) return;
        lastHighlight = structure.getAttribute('highlight') || '';
        port.postMessage({ type: 'state', ...state, highlight: lastHighlight });
    }

    // Observe the highlight actually applied by Nightingale, including clears.
    const observer = new MutationObserver(() => {
        const value = structure.getAttribute('highlight') || '';
        if (!port || !state || value === lastHighlight) return;
        lastHighlight = value;
        port.postMessage({ type: 'highlight', proteinAccession: state.proteinAccession,
            structureId: state.structureId, value });
    });
    observer.observe(structure, { attributes: true, attributeFilter: ['highlight'] });

    function receive({ data }) {
        if (data?.type === 'viewer-connected') {
            onReady();
            return;
        }
        if (data?.type === 'closing') {
            onClose();
            return;
        }
        if (!state || data?.proteinAccession !== state.proteinAccession ||
            data?.structureId !== state.structureId) return;

        if (data.type === 'highlight' && typeof data.value === 'string') {
            lastHighlight = data.value; // Applying a popup selection must not echo it back.
            manager.dispatchEvent(new CustomEvent('change', { detail: { highlight: data.value } }));
        } else if (data.type === 'plddt-change' && Array.isArray(data.scores) &&
            data.scores.every(item => Number.isInteger(item?.position) && Number.isFinite(item.score))) {
            structure.dispatchEvent(new CustomEvent('plddt-change', { detail: data }));
        }
    }

    function connect(event) {
        if (event.origin !== origin || event.source !== popup || event.data?.type !== 'viewer-ready') return;
        const channel = new MessageChannel();
        port?.close();
        port = channel.port1;
        port.onmessage = receive;
        popup.postMessage({ type: 'viewer-connect' }, origin, [channel.port2]);
        sendSnapshot();
    }

    // Install the listener before loading the page so a fast popup cannot miss the handshake.
    window.addEventListener('message', connect);
    popup.location.replace('/viewer-window.html');
    return {
        sendState(nextState) {
            state = nextState;
            sendSnapshot();
        },
        disconnect() {
            observer.disconnect();
            window.removeEventListener('message', connect);
            port?.close();
        },
    };
}
