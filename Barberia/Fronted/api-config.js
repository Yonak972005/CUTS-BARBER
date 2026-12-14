(() => {
    const isLocal = ['localhost', '127.0.0.1'].includes(window.location.hostname);
    const defaultApiBaseUrl = isLocal
        ? 'http://127.0.0.1:3000/api'
        : 'https://cuts-barber.onrender.com/api';

    window.CUTS_BARBER_API_BASE_URL = (
        window.CUTS_BARBER_API_BASE_URL || defaultApiBaseUrl
    ).replace(/\/+$/, '');

    for (const key of ['cutsbarber.token', 'cutsbarber.user']) {
        const previousValue = sessionStorage.getItem(key);
        if (previousValue && !localStorage.getItem(key)) {
            localStorage.setItem(key, previousValue);
        }
        sessionStorage.removeItem(key);
    }
})();