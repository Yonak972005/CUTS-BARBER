const API_BASE_URL = (window.CUTS_BARBER_API_BASE_URL || 'https://cuts-barber.onrender.com').replace(/\/+$/, '');
const AUTH_API_URL = `${API_BASE_URL}/auth`;
const AUTH_TOKEN_KEY = 'cutsbarber.token';
const AUTH_USER_KEY = 'cutsbarber.user';
const BROWSER_NOTIFICATIONS_KEY = 'cutsbarber.browser-notifications-enabled';
const PUSH_NOTIFICATIONS_KEY = 'cutsbarber.push-notifications-enabled';
const PUSH_NOTIFICATIONS_USER_KEY = 'cutsbarber.push-notifications-user-id';

const authButton = document.querySelector('.auth-button');
const authDialog = document.querySelector('#auth-dialog');
const authTitle = document.querySelector('#auth-title');
const authMessage = document.querySelector('#auth-message');
const appToast = document.querySelector('#app-toast');
const loginForm = document.querySelector('#login-form');
const registerForm = document.querySelector('#register-form');
const recoveryForm = document.querySelector('#recovery-form');
const resetForm = document.querySelector('#reset-form');
const reactivationForm = document.querySelector('#reactivation-form');
const accountView = document.querySelector('#account-view');
const ownAppointmentsSection = document.querySelector('#own-appointments');
const ownAppointmentsMessage = document.querySelector('#own-appointments-message');
const ownAppointmentsList = document.querySelector('#own-appointments-list');
const adminPanelButton = document.querySelector('#admin-panel-button');
const barberPanelButton = document.querySelector('#barber-panel-button');
const enableNotificationsButton = document.querySelector('#enable-notifications-button');
const notificationSettingsMessage = document.querySelector('#notification-settings-message');
const notificationPrompt = document.querySelector('#notification-prompt');
const reviewDialog = document.querySelector('#review-dialog');
const reviewForm = document.querySelector('#review-form');
const reviewMessage = document.querySelector('#review-message');
const reviewServiceDetails = document.querySelector('#review-service-details');
const skipReviewButton = document.querySelector('#skip-review-button');
const bookingForm = document.querySelector('#booking-form');
const bookingMessage = document.querySelector('#booking-message');
const reactivateAccountButton = document.querySelector('#reactivate-account-button');
const accountName = document.querySelector('#account-name');
const accountEmail = document.querySelector('#account-email');
const accountPhone = document.querySelector('#account-phone');
const showContactSettingsButton = document.querySelector('#show-contact-settings');
const cancelContactSettingsButton = document.querySelector('#cancel-contact-settings');
const contactSettings = document.querySelector('#contact-settings');
const showPasswordSettingsButton = document.querySelector('#show-password-settings');
const cancelPasswordSettingsButton = document.querySelector('#cancel-password-settings');
const passwordSettings = document.querySelector('#password-settings');
const contactForm = document.querySelector('#contact-form');
const changePasswordForm = document.querySelector('#change-password-form');
const deleteAccountPassword = document.querySelector('#delete-account-password');
const deleteAccountConfirmation = document.querySelector('#delete-account-confirmation');
const deleteAccountButton = document.querySelector('#delete-account-button');
const showDeleteAccountButton = document.querySelector('#show-delete-account');
const cancelDeleteAccountButton = document.querySelector('#cancel-delete-account');
const accountDangerZone = document.querySelector('#account-danger-zone');
const initialButtonContent = authButton.innerHTML;

let currentUser = null;
let publicEmployees = [];
let publicStaffLoaded = false;
let availabilityRequestId = 0;
let passwordResetToken = null;
let accountReactivationToken = null;
let appToastTimeoutId;
let currentReview = null;
let reviewRequestInProgress = false;
let reminderRequestInProgress = false;

const passwordPolicyMessage =
    'La contraseña debe tener entre 8 y 72 caracteres e incluir mayúscula, minúscula, número y carácter especial.';

function isSecurePassword(password) {
    return typeof password === 'string' &&
        Array.from(password).length >= 8 &&
        new TextEncoder().encode(password).length <= 72 &&
        /\p{Ll}/u.test(password) &&
        /\p{Lu}/u.test(password) &&
        /\p{N}/u.test(password) &&
        /[^\p{L}\p{N}\s]/u.test(password);
}

function setMessage(message, state) {
    authMessage.textContent = message;
    authMessage.dataset.state = state || '';
    authMessage.hidden = !message;
}

function showToast(message) {
    window.clearTimeout(appToastTimeoutId);
    appToast.textContent = message;
    appToast.hidden = false;
    appToastTimeoutId = window.setTimeout(() => {
        appToast.hidden = true;
    }, 4500);
}

function hideVisiblePasswords(container) {
    container.querySelectorAll('[data-password-toggle]').forEach((button) => {
        const input = document.getElementById(button.dataset.passwordToggle);
        input.type = 'password';
        button.textContent = 'Mostrar contraseña';
        button.setAttribute('aria-pressed', 'false');
    });
}

function clearPasswordInputs() {
    hideVisiblePasswords(authDialog);
    authDialog.querySelectorAll('input[type="password"]').forEach((input) => {
        input.value = '';
    });
}

function rememberLoginEmail(email) {
    if (typeof email !== 'string' || !email.includes('@')) {
        return;
    }
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `cutsbarber.email=${encodeURIComponent(email)}; Max-Age=2592000; Path=/; SameSite=Lax${secure}`;
}

function offerNotifications(user) {
    notificationPrompt.hidden = !(
        [3, 4].includes(Number(user.id_rol)) &&
        window.isSecureContext &&
        'Notification' in window &&
        'serviceWorker' in navigator &&
        'PushManager' in window &&
        Notification.permission !== 'denied' &&
        !(localStorage.getItem(PUSH_NOTIFICATIONS_KEY) === 'true' &&
            localStorage.getItem(PUSH_NOTIFICATIONS_USER_KEY) === String(user.id_usuario))
    );
}

function hideDeleteAccountPanel() {
    accountDangerZone.hidden = true;
    showDeleteAccountButton.hidden = false;
    deleteAccountPassword.value = '';
    deleteAccountConfirmation.value = '';
}

function hideAccountSettings() {
    contactSettings.hidden = true;
    passwordSettings.hidden = true;
    hideVisiblePasswords(passwordSettings);
    contactForm.reset();
    changePasswordForm.reset();
}

function showLoginForm() {
    const wasBarber = Number(currentUser?.id_rol) === 3;
    currentUser = null;
    ownAppointmentsSection.hidden = true;
    ownAppointmentsList.replaceChildren();
    setOwnAppointmentsMessage('', '');
    updateBookingAccess();
    if (wasBarber && publicStaffLoaded) {
        loadPublicStaff();
    }
    passwordResetToken = null;
    authTitle.textContent = 'Iniciar sesión';
    loginForm.hidden = false;
    registerForm.hidden = true;
    recoveryForm.hidden = true;
    resetForm.hidden = true;
    reactivationForm.hidden = true;
    accountView.hidden = true;
    setMessage('', '');
}

function showRegisterForm() {
    passwordResetToken = null;
    authTitle.textContent = 'Crear cuenta';
    loginForm.hidden = true;
    registerForm.hidden = false;
    recoveryForm.hidden = true;
    resetForm.hidden = true;
    reactivationForm.hidden = true;
    accountView.hidden = true;
    setMessage('', '');
}

function showRecoveryForm() {
    passwordResetToken = null;
    authTitle.textContent = 'Recuperar contraseña';
    loginForm.hidden = true;
    registerForm.hidden = true;
    recoveryForm.hidden = false;
    resetForm.hidden = true;
    reactivationForm.hidden = true;
    accountView.hidden = true;
    setMessage('', '');
}

function showResetForm(token) {
    passwordResetToken = token;
    authTitle.textContent = 'Nueva contraseña';
    loginForm.hidden = true;
    registerForm.hidden = true;
    recoveryForm.hidden = true;
    resetForm.hidden = false;
    reactivationForm.hidden = true;
    accountView.hidden = true;
    setMessage('', '');
}

function showReactivationForm(token) {
    accountReactivationToken = token;
    authTitle.textContent = 'Reactivar cuenta';
    loginForm.hidden = true;
    registerForm.hidden = true;
    recoveryForm.hidden = true;
    resetForm.hidden = true;
    reactivationForm.hidden = false;
    accountView.hidden = true;
    setMessage('', '');
}

function showAccount(user) {
    clearPasswordInputs();
    hideAccountSettings();
    hideDeleteAccountPanel();
    currentUser = user;
    accountReactivationToken = null;
    adminPanelButton.hidden = ![1, 2].includes(Number(user.id_rol));
    barberPanelButton.hidden = Number(user.id_rol) !== 3;
    enableNotificationsButton.hidden = ![3, 4].includes(Number(user.id_rol));
    authButton.textContent = 'Ver perfil';
    authButton.setAttribute('aria-label', `Ver perfil de ${user.nombre}`);
    authTitle.textContent = 'Mi perfil';
    loginForm.hidden = true;
    registerForm.hidden = true;
    recoveryForm.hidden = true;
    resetForm.hidden = true;
    reactivationForm.hidden = true;
    accountView.hidden = false;
    accountName.textContent = user.nombre;
    accountEmail.textContent = user.email || 'No registrado';
    accountPhone.textContent = user.telefono || 'No registrado';
    setMessage('', '');
    ownAppointmentsSection.hidden = ![1, 3, 4].includes(Number(user.id_rol));
    if (!ownAppointmentsSection.hidden) {
        loadOwnAppointments().catch((error) => {
            setOwnAppointmentsMessage(error.message, 'error');
        });
    }
    updateBookingAccess();
    updateNotificationSettings();
    if (Number(user.id_rol) === 3 && publicStaffLoaded) {
        loadPublicStaff();
    }
    if (Number(user.id_rol) === 4) {
        loadPendingReviews();
        pollAppointmentNotifications();
    }
}

function restoreAuthButton() {
    authButton.innerHTML = initialButtonContent;
    authButton.setAttribute('aria-label', 'Iniciar sesión o registrarse');
    ownAppointmentsSection.hidden = true;
    ownAppointmentsList.replaceChildren();
    setOwnAppointmentsMessage('', '');
    adminPanelButton.hidden = true;
    barberPanelButton.hidden = true;
    enableNotificationsButton.hidden = true;
    updateBookingAccess();
}

function updateNotificationSettings(message) {
    const userRole = Number(currentUser?.id_rol);
    if (![3, 4].includes(userRole)) {
        notificationSettingsMessage.hidden = true;
        return;
    }
    const isBarber = userRole === 3;

    const pushSupported = window.isSecureContext &&
        'Notification' in window &&
        'serviceWorker' in navigator &&
        'PushManager' in window;
    if (!pushSupported) {
        enableNotificationsButton.disabled = true;
        enableNotificationsButton.textContent = 'Notificaciones push no disponibles';
        notificationSettingsMessage.textContent = isBarber
            ? 'Este navegador o conexión no admite avisos push. Prueba desde otro dispositivo o navegador.'
            : 'Este navegador o conexión no admite avisos push. Los recordatorios por correo seguirán activos.';
        notificationSettingsMessage.hidden = false;
        return;
    }

    enableNotificationsButton.disabled = false;
    const enabled = localStorage.getItem(PUSH_NOTIFICATIONS_KEY) === 'true' &&
        localStorage.getItem(PUSH_NOTIFICATIONS_USER_KEY) === String(currentUser.id_usuario);
    enableNotificationsButton.textContent = enabled
        ? 'Desactivar notificaciones push'
        : isBarber
            ? 'Avisarme cuando tenga una cita nueva'
            : 'Activar notificaciones aunque cierre la página';
    const enabledMessage = isBarber
        ? 'Avisos push activados; te notificaremos cuando te asignen una cita.'
        : 'Avisos push activados para este dispositivo; también recibirás recordatorios por correo.';
    const disabledMessage = isBarber
        ? 'Activa los avisos push para enterarte cuando reserven una cita contigo, incluso si cierras la página.'
        : 'Activa el permiso para recibir avisos push con la página cerrada. Se requiere conexión a internet.';
    notificationSettingsMessage.textContent = message ||
        (enabled
            ? enabledMessage
            : disabledMessage);
    notificationSettingsMessage.hidden = false;
}

function decodeVapidPublicKey(value) {
    const padding = '='.repeat((4 - value.length % 4) % 4);
    const base64 = `${value}${padding}`.replace(/-/g, '+').replace(/_/g, '/');
    const raw = window.atob(base64);
    return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

async function subscribeToPushNotifications() {
    const response = await fetch(`${API_BASE_URL}/notificaciones/vapid-public-key`);
    let result;
    try {
        result = await response.json();
    } catch {
        throw new Error('El servidor devolvió una respuesta inválida al configurar push.');
    }
    if (!response.ok || typeof result.publicKey !== 'string') {
        throw new Error(result.mensaje || 'El servidor no tiene las notificaciones push configuradas.');
    }

    const registration = await navigator.serviceWorker.register('./service-worker.js');
    await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
        subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: decodeVapidPublicKey(result.publicKey)
        });
    }

    await protectedApiRequest('/notificaciones/suscripciones', {
        method: 'POST',
        body: JSON.stringify(subscription.toJSON())
    });
    localStorage.setItem(PUSH_NOTIFICATIONS_KEY, 'true');
    localStorage.setItem(PUSH_NOTIFICATIONS_USER_KEY, String(currentUser.id_usuario));
    localStorage.setItem(BROWSER_NOTIFICATIONS_KEY, 'true');
}

async function unsubscribeFromPushNotifications() {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = registration
        ? await registration.pushManager.getSubscription()
        : null;
    if (subscription) {
        await protectedApiRequest('/notificaciones/suscripciones', {
            method: 'DELETE',
            body: JSON.stringify({ endpoint: subscription.endpoint })
        });
        await subscription.unsubscribe();
    }
    localStorage.removeItem(PUSH_NOTIFICATIONS_KEY);
    localStorage.removeItem(PUSH_NOTIFICATIONS_USER_KEY);
    localStorage.removeItem(BROWSER_NOTIFICATIONS_KEY);
}

async function protectedApiRequest(path, options) {
    let response;
    try {
        response = await fetch(`${API_BASE_URL}${path}`, {
            ...options,
            headers: {
                ...(options?.body ? { 'Content-Type': 'application/json' } : {}),
                Authorization: `Bearer ${localStorage.getItem(AUTH_TOKEN_KEY)}`,
                ...options?.headers
            }
        });
    } catch {
        throw new Error('No se pudo conectar con el servidor.');
    }

    let result;
    try {
        result = await response.json();
    } catch {
        throw new Error('El servidor devolvió una respuesta inválida.');
    }
    if (!response.ok) {
        throw new Error(result.mensaje || 'No se pudo completar la solicitud.');
    }
    return result;
}

function setOwnAppointmentsMessage(text, state) {
    ownAppointmentsMessage.textContent = text;
    ownAppointmentsMessage.dataset.state = state || '';
    ownAppointmentsMessage.hidden = !text;
}

function isEditableAppointment(appointment) {
    return ['PENDIENTE', 'CONFIRMADA'].includes(appointment.estado) &&
        new Date(appointment.fecha_hora).getTime() > Date.now();
}

function renderOwnAppointments(appointments) {
    ownAppointmentsList.replaceChildren();
    if (!appointments.length) {
        const emptyMessage = document.createElement('p');
        emptyMessage.className = 'auth-hint';
        emptyMessage.textContent = 'No tienes reservas registradas.';
        ownAppointmentsList.append(emptyMessage);
        return;
    }

    appointments.forEach((appointment) => {
        const card = document.createElement('article');
        card.className = 'customer-appointment';

        const title = document.createElement('h5');
        title.className = 'customer-appointment-title';
        title.textContent = appointment.servicio;

        const date = document.createElement('p');
        date.className = 'customer-appointment-detail';
        date.textContent = new Date(appointment.fecha_hora).toLocaleString('es-CO', {
            timeZone: 'America/Bogota',
            dateStyle: 'medium',
            timeStyle: 'short'
        });

        const barber = document.createElement('p');
        barber.className = 'customer-appointment-detail';
        barber.textContent = `Barbero: ${appointment.barbero}`;

        const status = document.createElement('p');
        status.className = `customer-appointment-status ${appointment.estado.toLowerCase()}`;
        const statusLabels = {
            PENDIENTE: 'Pendiente',
            CONFIRMADA: 'Confirmada',
            COMPLETADA: 'Completada',
            CANCELADA: 'Cancelada'
        };
        status.textContent = `Estado: ${statusLabels[appointment.estado] || appointment.estado}`;

        const details = document.createElement('div');
        details.append(date, barber, status);
        card.append(title, details);

        if (isEditableAppointment(appointment)) {
            const actions = document.createElement('div');
            actions.className = 'customer-appointment-actions';

            const rescheduleButton = document.createElement('button');
            rescheduleButton.type = 'button';
            rescheduleButton.className = 'appointment-action-button';
            rescheduleButton.textContent = 'Reagendar';
            rescheduleButton.addEventListener('click', () => {
                showRescheduleForm(appointment, card);
            });

            const cancelButton = document.createElement('button');
            cancelButton.type = 'button';
            cancelButton.className = 'appointment-action-button cancel';
            cancelButton.textContent = 'Cancelar';
            cancelButton.addEventListener('click', () => cancelOwnAppointment(appointment.id_cita));

            actions.append(rescheduleButton, cancelButton);
            card.append(actions);
        }

        ownAppointmentsList.append(card);
    });
}

async function loadOwnAppointments() {
    setOwnAppointmentsMessage('Cargando tus reservas…', 'info');
    const appointments = await protectedApiRequest('/citas/mis-reservas');
    if (!Array.isArray(appointments)) {
        throw new Error('El servidor devolvió una lista de reservas inválida.');
    }
    renderOwnAppointments(appointments);
    setOwnAppointmentsMessage('', '');
}

async function cancelOwnAppointment(id) {
    if (!window.confirm('¿Cancelar esta cita?')) {
        return;
    }
    try {
        const result = await protectedApiRequest(`/citas/${id}/cancelar`, {
            method: 'PATCH'
        });
        localStorage.removeItem(`cutsbarber.reminder.${id}`);
        await loadOwnAppointments();
        setOwnAppointmentsMessage(result.mensaje, 'success');
    } catch (error) {
        setOwnAppointmentsMessage(error.message, 'error');
    }
}

function showRescheduleForm(appointment, card) {
    ownAppointmentsList.querySelectorAll('.appointment-reschedule-form').forEach((form) => {
        form.remove();
    });

    const form = document.createElement('form');
    form.className = 'appointment-reschedule-form';

    const dateLabel = document.createElement('label');
    dateLabel.textContent = 'Nueva fecha';
    const dateInput = document.createElement('input');
    dateInput.type = 'date';
    dateInput.min = localDateString(new Date());
    dateInput.value = appointment.fecha_hora.slice(0, 10);
    dateInput.required = true;
    dateLabel.append(dateInput);

    const timeLabel = document.createElement('label');
    timeLabel.textContent = 'Nuevo horario';
    const timeSelect = document.createElement('select');
    timeSelect.required = true;
    timeSelect.disabled = true;
    timeSelect.add(new Option('Selecciona una fecha primero', ''));
    timeLabel.append(timeSelect);

    const actions = document.createElement('div');
    actions.className = 'appointment-reschedule-actions';
    const saveButton = document.createElement('button');
    saveButton.type = 'submit';
    saveButton.className = 'appointment-action-button';
    saveButton.textContent = 'Guardar cambio';
    saveButton.disabled = true;
    const closeButton = document.createElement('button');
    closeButton.type = 'button';
    closeButton.className = 'appointment-action-button cancel';
    closeButton.textContent = 'Cerrar';
    closeButton.addEventListener('click', () => form.remove());
    actions.append(saveButton, closeButton);
    form.append(dateLabel, timeLabel, actions);
    card.append(form);

    let requestId = 0;
    async function loadAvailableTimes() {
        const currentRequestId = ++requestId;
        const fecha = dateInput.value;
        saveButton.disabled = true;
        timeSelect.disabled = true;
        timeSelect.replaceChildren(new Option('Consultando horarios…', ''));
        if (!fecha) {
            timeSelect.replaceChildren(new Option('Selecciona una fecha primero', ''));
            return;
        }

        const query = new URLSearchParams({
            servicioId: appointment.id_servicio,
            barberoId: appointment.id_empleado,
            fecha
        });
        try {
            const result = await protectedApiRequest(`/citas/disponibilidad?${query}`);
            if (currentRequestId !== requestId) {
                return;
            }
            if (!Array.isArray(result.horarios)) {
                throw new Error('El servidor devolvió horarios inválidos.');
            }
            timeSelect.replaceChildren(new Option(
                result.horarios.length ? 'Selecciona una hora' : 'No hay horarios disponibles',
                ''
            ));
            result.horarios.forEach((time) => {
                timeSelect.add(new Option(
                    `${time} — ${result.duracion_minutos} min`,
                    `${fecha}T${time}`
                ));
            });
            timeSelect.disabled = result.horarios.length === 0;
        } catch (error) {
            if (currentRequestId !== requestId) {
                return;
            }
            timeSelect.replaceChildren(new Option('No se pudo consultar', ''));
            setOwnAppointmentsMessage(error.message, 'error');
        }
    }

    dateInput.addEventListener('change', loadAvailableTimes);
    timeSelect.addEventListener('change', () => {
        saveButton.disabled = !timeSelect.value;
    });
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!timeSelect.value) {
            return;
        }
        saveButton.disabled = true;
        try {
            const result = await protectedApiRequest(
                `/citas/${appointment.id_cita}/reagendar`,
                {
                    method: 'PATCH',
                    body: JSON.stringify({ fecha_hora: timeSelect.value })
                }
            );
            localStorage.removeItem(`cutsbarber.reminder.${appointment.id_cita}`);
            await loadOwnAppointments();
            setOwnAppointmentsMessage(result.mensaje, 'success');
        } catch (error) {
            setOwnAppointmentsMessage(error.message, 'error');
            saveButton.disabled = false;
        }
    });
    loadAvailableTimes();
}

async function loadPendingReviews() {
    if (
        reviewRequestInProgress ||
        !currentUser ||
        Number(currentUser.id_rol) !== 4 ||
        reviewDialog.open
    ) {
        return;
    }

    reviewRequestInProgress = true;
    try {
        const reviews = await protectedApiRequest('/resenas/pendientes');
        if (!Array.isArray(reviews) || reviews.length === 0 || !currentUser) {
            return;
        }
        currentReview = reviews[0];
        reviewForm.reset();
        reviewMessage.hidden = true;
        reviewMessage.textContent = '';
        reviewServiceDetails.textContent =
            `${currentReview.servicio_nombre} con ${currentReview.barbero_nombre}`;
        reviewDialog.showModal();
    } catch (error) {
        console.error('No se pudieron cargar las reseñas pendientes:', error);
    } finally {
        reviewRequestInProgress = false;
    }
}

async function pollAppointmentNotifications() {
    if (
        reminderRequestInProgress ||
        !currentUser ||
        Number(currentUser.id_rol) !== 4 ||
        (localStorage.getItem(PUSH_NOTIFICATIONS_KEY) === 'true' &&
            localStorage.getItem(PUSH_NOTIFICATIONS_USER_KEY) === String(currentUser.id_usuario)) ||
        localStorage.getItem(BROWSER_NOTIFICATIONS_KEY) !== 'true' ||
        !('Notification' in window) ||
        Notification.permission !== 'granted'
    ) {
        return;
    }

    reminderRequestInProgress = true;
    try {
        const now = Date.now();
        for (let index = localStorage.length - 1; index >= 0; index -= 1) {
            const key = localStorage.key(index);
            if (!key?.startsWith('cutsbarber.reminder.')) {
                continue;
            }
            const sentAt = Number(localStorage.getItem(key));
            if (!Number.isFinite(sentAt) || now - sentAt > 7 * 24 * 60 * 60 * 1000) {
                localStorage.removeItem(key);
            }
        }
        const appointments = await protectedApiRequest('/citas/recordatorios');
        for (const appointment of appointments) {
            const storageKey = `cutsbarber.reminder.${appointment.id_cita}`;
            if (localStorage.getItem(storageKey)) {
                continue;
            }
            const date = new Date(appointment.fecha_hora);
            const when = Number.isNaN(date.getTime())
                ? appointment.fecha_hora
                : date.toLocaleString('es-CO', {
                    timeZone: 'America/Bogota',
                    dateStyle: 'medium',
                    timeStyle: 'short'
                });
            const notification = new Notification('Tu cita es en aproximadamente 3 horas', {
                body: `${appointment.servicio} — ${when}`
            });
            notification.onclick = () => {
                window.focus();
                notification.close();
            };
            localStorage.setItem(storageKey, String(now));
        }
    } catch (error) {
        console.error('No se pudieron consultar los recordatorios del navegador:', error);
    } finally {
        reminderRequestInProgress = false;
    }
}

async function loadPublicSiteContent() {
    try {
        const response = await fetch(`${API_BASE_URL}/contenido`);
        if (!response.ok) {
            throw new Error('No se pudo cargar el contenido de la página.');
        }

        const content = await response.json();
        document.querySelectorAll('[data-content-key]').forEach((element) => {
            const value = content[element.dataset.contentKey];
            if (typeof value === 'string') {
                element.textContent = value;
            }
        });
    } catch (error) {
        console.error('No se pudo cargar el contenido editable:', error);
    }
}

async function loadPublicServices() {
    try {
        const response = await fetch(`${API_BASE_URL}/servicios`);
        if (!response.ok) {
            throw new Error('No se pudieron cargar los servicios.');
        }

        const services = await response.json();
        if (!Array.isArray(services)) {
            throw new Error('El servidor devolvió una lista de servicios inválida.');
        }

        const serviceGrid = document.querySelector('#service-grid');
        const currency = new Intl.NumberFormat('es-CO', {
            style: 'currency',
            currency: 'COP',
            maximumFractionDigits: 0
        });
        const cards = services.map((service, index) => {
            const card = document.createElement('article');
            card.className = 'service-card';
            card.id = `service-${service.id_servicio}`;

            const number = document.createElement('span');
            number.className = 'service-number';
            number.textContent = String(index + 1).padStart(2, '0');

            const title = document.createElement('h3');
            title.textContent = service.nombre;

            const description = document.createElement('p');
            description.textContent = service.descripcion || 'Servicio disponible en Cuts Barber.';

            const price = document.createElement('p');
            price.className = 'service-price';
            price.textContent = currency.format(Number(service.precio));

            const duration = document.createElement('p');
            duration.className = 'service-duration';
            duration.textContent = `Duración: ${service.duracion_minutos} minutos`;

            card.append(number, title, description, price, duration);
            return card;
        });

        serviceGrid.replaceChildren(...cards);
        const select = bookingForm.elements.id_servicio;
        select.replaceChildren(new Option('Selecciona un servicio', ''));
        services.forEach((service) => {
            select.add(new Option(
                `${service.nombre} — ${service.duracion_minutos} min`,
                service.id_servicio
            ));
        });
        updateBookingAccess();
    } catch (error) {
        console.error('No se pudieron cargar los servicios publicados:', error);
    }
}

async function loadPublicStaff() {
    try {
        const response = await fetch(`${API_BASE_URL}/empleados`);
        if (!response.ok) {
            throw new Error('No se pudieron cargar los barberos.');
        }

        const employees = await response.json();
        if (!Array.isArray(employees)) {
            throw new Error('El servidor devolvió una lista de barberos inválida.');
        }

        let visibleEmployees = employees;
        if (Number(currentUser?.id_rol) === 3) {
            try {
                const profile = await protectedApiRequest('/barberos/me');
                const ownEmployeeId = Number(profile.id_empleado);
                visibleEmployees = employees.filter(
                    (employee) => Number(employee.id_empleado) !== ownEmployeeId
                );
            } catch (error) {
                console.error('No se pudo identificar al barbero de la sesión:', error);
            }
        }

        publicEmployees = visibleEmployees;
        const section = document.querySelector('#barberos');
        const grid = document.querySelector('#staff-grid');
        const currency = new Intl.NumberFormat('es-CO', {
            style: 'currency',
            currency: 'COP',
            maximumFractionDigits: 0
        });
        const cards = visibleEmployees.map((employee) => {
            const card = document.createElement('article');
            card.className = 'staff-card';
            if (employee.foto_url) {
                const photo = document.createElement('img');
                photo.className = 'staff-photo';
                photo.src = new URL(employee.foto_url, API_BASE_URL).href;
                photo.alt = `Foto de ${employee.nombre}`;
                photo.loading = 'lazy';
                card.append(photo);
            }
            const name = document.createElement('h3');
            name.textContent = employee.nombre;
            const description = document.createElement('p');
            description.className = 'staff-description';
            description.textContent = employee.descripcion?.trim() ||
                'Conoce los servicios disponibles y agenda tu cita.';

            const servicesDropdown = document.createElement('details');
            servicesDropdown.className = 'staff-services';
            const summary = document.createElement('summary');
            summary.textContent = 'Servicios';
            servicesDropdown.append(summary);

            const serviceList = document.createElement('ul');
            serviceList.className = 'staff-service-list';
            const services = Array.isArray(employee.servicios) ? employee.servicios : [];
            if (!services.length) {
                const emptyMessage = document.createElement('li');
                emptyMessage.className = 'staff-service-empty';
                emptyMessage.textContent = 'No hay servicios disponibles.';
                serviceList.append(emptyMessage);
            }
            services.forEach((service) => {
                const row = document.createElement('li');
                row.className = 'staff-service-row';

                const serviceInfo = document.createElement('div');
                serviceInfo.className = 'staff-service-info';
                const serviceName = document.createElement('strong');
                serviceName.className = 'staff-service-name';
                serviceName.textContent = service.nombre;
                const serviceMeta = document.createElement('span');
                serviceMeta.className = 'staff-service-meta';
                serviceMeta.textContent =
                    `${currency.format(Number(service.precio))} · ${service.duracion_minutos} min`;
                serviceInfo.append(serviceName, serviceMeta);

                const bookButton = document.createElement('button');
                bookButton.className = 'staff-book-button';
                bookButton.type = 'button';
                bookButton.textContent = 'Agendar';
                bookButton.setAttribute(
                    'aria-label',
                    `Agendar ${service.nombre} con ${employee.nombre}`
                );
                bookButton.addEventListener('click', () => {
                    startBooking(employee, service);
                });

                row.append(serviceInfo, bookButton);
                serviceList.append(row);
            });
            servicesDropdown.append(serviceList);
            card.append(name, description, servicesDropdown);
            return card;
        });
        grid.replaceChildren(...cards);
        section.hidden = visibleEmployees.length === 0;
        populateBookingBarbers();
        publicStaffLoaded = true;
    } catch (error) {
        console.error('No se pudieron cargar los barberos publicados:', error);
    }
}

function startBooking(employee, service) {
    const serviceId = String(service.id_servicio);
    bookingForm.elements.id_servicio.value = serviceId;
    populateBookingBarbers();

    const employeeSelect = bookingForm.elements.id_empleado;
    employeeSelect.value = String(employee.id_empleado);
    if (!employeeSelect.value) {
        setBookingMessage('Este barbero no está disponible para ese servicio.', 'error');
        return;
    }

    refreshBookingAvailability();
    document.querySelector('#reservar').scrollIntoView({
        behavior: 'smooth',
        block: 'start'
    });
    bookingForm.elements.fecha.focus({ preventScroll: true });
}

function setBookingMessage(message, state) {
    bookingMessage.textContent = message;
    bookingMessage.dataset.state = state || '';
    bookingMessage.hidden = !message;
}

function updateBookingAccess() {
    const roleId = Number(currentUser?.id_rol);
    const canBookForSelf = [1, 3, 4].includes(roleId);
    const hint = document.querySelector('#booking-auth-hint');
    hint.textContent = canBookForSelf
        ? roleId === 3
            ? 'Elige un servicio, compañero y horario; no puedes reservar contigo mismo.'
            : 'Elige un servicio, barbero y hora disponible para reservar a nombre de tu cuenta.'
        : !currentUser
            ? 'Elige el servicio y horario; al reservar te pediremos iniciar sesión o crear una cuenta.'
            : 'Solo clientes, barberos y superadmin pueden reservar desde aquí.';
    const hasAppointmentDetails =
        Boolean(bookingForm.elements.id_servicio.value) &&
        Boolean(bookingForm.elements.id_empleado.value) &&
        Boolean(bookingForm.elements.fecha.value) &&
        Boolean(bookingForm.elements.hora.value);
    bookingForm.querySelector('.booking-submit').disabled =
        !hasAppointmentDetails || (Boolean(currentUser) && !canBookForSelf);
}

function populateBookingBarbers() {
    const serviceId = Number(bookingForm.elements.id_servicio.value);
    const select = bookingForm.elements.id_empleado;
    select.replaceChildren(new Option(
        serviceId ? 'Selecciona un barbero' : 'Primero selecciona un servicio',
        ''
    ));

    const eligibleEmployees = publicEmployees.filter((employee) =>
        employee.id_servicios?.some((id) => Number(id) === serviceId)
    );
    eligibleEmployees.forEach((employee) => {
        select.add(new Option(employee.nombre, employee.id_empleado));
    });
    select.disabled = !serviceId || eligibleEmployees.length === 0;
    if (serviceId && eligibleEmployees.length === 0) {
        select.options[0].textContent = Number(currentUser?.id_rol) === 3
            ? 'No hay compañeros asignados a este servicio'
            : 'No hay barberos asignados a este servicio';
    }

    bookingForm.elements.hora.replaceChildren(new Option(
        'Selecciona servicio, barbero y fecha',
        ''
    ));
    bookingForm.elements.hora.disabled = true;
    updateBookingAccess();
    refreshBookingAvailability();
}

async function refreshBookingAvailability() {
    const requestId = ++availabilityRequestId;
    const serviceId = bookingForm.elements.id_servicio.value;
    const employeeId = bookingForm.elements.id_empleado.value;
    const date = bookingForm.elements.fecha.value;
    const timeSelect = bookingForm.elements.hora;
    setBookingMessage('', '');
    if (!serviceId || !employeeId || !date) {
        timeSelect.replaceChildren(new Option('Selecciona servicio, barbero y fecha', ''));
        timeSelect.disabled = true;
        updateBookingAccess();
        return;
    }

    timeSelect.replaceChildren(new Option('Consultando horarios…', ''));
    timeSelect.disabled = true;
    updateBookingAccess();
    const query = new URLSearchParams({
        servicioId: serviceId,
        barberoId: employeeId,
        fecha: date
    });

    try {
        const response = await fetch(`${API_BASE_URL}/citas/disponibilidad?${query}`);
        const result = await response.json();
        if (requestId !== availabilityRequestId) {
            return;
        }
        if (!response.ok) {
            throw new Error(result.mensaje || 'No se pudo consultar la disponibilidad.');
        }

        timeSelect.replaceChildren(new Option(
            result.horarios.length ? 'Selecciona una hora' : 'No hay horarios disponibles',
            ''
        ));
        result.horarios.forEach((time) => {
            timeSelect.add(new Option(
                `${time} — ${result.duracion_minutos} min`,
                `${date}T${time}`
            ));
        });
        timeSelect.disabled = result.horarios.length === 0;
        if (!result.horarios.length) {
            setBookingMessage('No hay horarios disponibles para esta fecha.', '');
        }
    } catch (error) {
        if (requestId !== availabilityRequestId) {
            return;
        }
        timeSelect.replaceChildren(new Option('No se pudo consultar', ''));
        setBookingMessage(error.message, 'error');
    }
    updateBookingAccess();
}

function localDateString(date) {
    const parts = {};
    new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Bogota',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(date).forEach((part) => {
        parts[part.type] = part.value;
    });
    return `${parts.year}-${parts.month}-${parts.day}`;
}

bookingForm.elements.fecha.min = localDateString(new Date());
bookingForm.elements.fecha.value = localDateString(new Date());
bookingForm.addEventListener('change', (event) => {
    if (event.target === bookingForm.elements.id_servicio) {
        populateBookingBarbers();
    } else if (
        event.target === bookingForm.elements.id_empleado ||
        event.target === bookingForm.elements.fecha
    ) {
        refreshBookingAvailability();
    } else {
        updateBookingAccess();
    }
});

bookingForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!currentUser) {
        showLoginForm();
        setMessage('Inicia sesión o crea una cuenta para confirmar tu reserva.', 'info');
        authDialog.showModal();
        return;
    }

    if (![1, 3, 4].includes(Number(currentUser.id_rol))) {
        setBookingMessage('Solo clientes, barberos y superadmin pueden reservar desde aquí.', 'error');
        return;
    }

    const submitButton = bookingForm.querySelector('.booking-submit');
    submitButton.disabled = true;
    setBookingMessage('Reservando…', 'info');
    try {
        const response = await fetch(`${API_BASE_URL}/citas`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${localStorage.getItem(AUTH_TOKEN_KEY)}`
            },
            body: JSON.stringify({
                id_servicio: bookingForm.elements.id_servicio.value,
                id_empleado: bookingForm.elements.id_empleado.value,
                fecha_hora: bookingForm.elements.hora.value
            })
        });
        const result = await response.json();
        if (!response.ok) {
            throw new Error(result.mensaje || 'No se pudo reservar la cita.');
        }
        bookingForm.elements.hora.value = '';
        await refreshBookingAvailability();
        setBookingMessage(result.mensaje, 'success');
    } catch (error) {
        await refreshBookingAvailability();
        setBookingMessage(error.message, 'error');
    } finally {
        updateBookingAccess();
    }
});

function restoreSession() {
    const token = localStorage.getItem(AUTH_TOKEN_KEY);
    const storedUser = localStorage.getItem(AUTH_USER_KEY);

    if (!token || !storedUser) {
        localStorage.removeItem(AUTH_TOKEN_KEY);
        localStorage.removeItem(AUTH_USER_KEY);
        return;
    }

    try {
        const user = JSON.parse(storedUser);
        if (!user || typeof user.nombre !== 'string') {
            throw new Error('Los datos de sesión no tienen un formato válido.');
        }
        showAccount(user);
        validateStoredSession(token);
    } catch (error) {
        console.error('No se pudo restaurar la sesión guardada:', error);
        localStorage.removeItem(AUTH_TOKEN_KEY);
        localStorage.removeItem(AUTH_USER_KEY);
    }
}

async function validateStoredSession(token) {
    try {
        const response = await fetch(`${API_BASE_URL}/protegida`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        if ([401, 403].includes(response.status) && localStorage.getItem(AUTH_TOKEN_KEY) === token) {
            localStorage.removeItem(AUTH_TOKEN_KEY);
            localStorage.removeItem(AUTH_USER_KEY);
            currentUser = null;
            restoreAuthButton();
            showLoginForm();
            showToast('Tu sesión terminó. Inicia sesión de nuevo.');
        } else if (!response.ok && ![401, 403].includes(response.status)) {
            showToast('No se pudo comprobar tu sesión. Intenta de nuevo más tarde.');
        }
    } catch (error) {
        console.error('No se pudo comprobar la sesión:', error);
        showToast('No se pudo comprobar tu sesión. Revisa tu conexión.');
    }
}

async function sendAuthRequest(endpoint, payload) {
    let response;
    try {
        response = await fetch(`${AUTH_API_URL}/${endpoint}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
    } catch {
        throw new Error('No se pudo conectar con el servidor. Comprueba que el backend esté iniciado.');
    }

    let result;
    try {
        result = await response.json();
    } catch {
        throw new Error('El servidor devolvió una respuesta que no se pudo leer.');
    }

    if (!response.ok) {
        throw new Error(result.mensaje || 'No se pudo completar la solicitud.');
    }

    return result;
}

async function submitAccountForm(form, endpoint, payload, onSuccess) {
    const submitButton = form.querySelector('[type="submit"]');
    submitButton.disabled = true;
    setMessage('Guardando cambios…', 'info');

    try {
        const response = await fetch(`${AUTH_API_URL}/cuenta/${endpoint}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${localStorage.getItem(AUTH_TOKEN_KEY)}`
            },
            body: JSON.stringify(payload)
        });

        let result;
        try {
            result = await response.json();
        } catch {
            throw new Error('El servidor devolvió una respuesta que no se pudo leer.');
        }

        if (!response.ok) {
            throw new Error(result.mensaje || 'No se pudieron guardar los cambios.');
        }

        onSuccess(result);
    } catch (error) {
        setMessage(error instanceof Error ? error.message : 'No se pudieron guardar los cambios.', 'error');
    } finally {
        submitButton.disabled = false;
    }
}

async function submitAuthForm(form, endpoint, payload, onSuccess) {
    const submitButton = form.querySelector('[type="submit"]');
    submitButton.disabled = true;
    setMessage('Procesando…', 'info');

    try {
        const result = await sendAuthRequest(endpoint, payload);
        onSuccess(result);
    } catch (error) {
        setMessage(error instanceof Error ? error.message : 'Ocurrió un error inesperado.', 'error');
    } finally {
        submitButton.disabled = false;
    }
}

authButton.addEventListener('click', () => {
    if (currentUser) {
        authTitle.textContent = 'Mi perfil';
        loginForm.hidden = true;
        registerForm.hidden = true;
        recoveryForm.hidden = true;
        resetForm.hidden = true;
        reactivationForm.hidden = true;
        accountView.hidden = false;
        setMessage('', '');
    } else {
        if (accountReactivationToken) {
            showReactivationForm(accountReactivationToken);
        } else {
            showLoginForm();
        }
    }

    if (!authDialog.open) {
        authDialog.showModal();
    }
});

document.querySelector('.auth-close').addEventListener('click', () => authDialog.close());
authDialog.addEventListener('close', clearPasswordInputs);

document.querySelectorAll('[data-password-toggle]').forEach((button) => {
    button.addEventListener('click', () => {
        const input = document.getElementById(button.dataset.passwordToggle);
        const visible = input.type === 'password';
        input.type = visible ? 'text' : 'password';
        button.textContent = visible ? 'Ocultar contraseña' : 'Mostrar contraseña';
        button.setAttribute('aria-pressed', String(visible));
    });
});

document.querySelector('#notification-prompt-enable').addEventListener('click', () => {
    notificationPrompt.hidden = true;
    enableNotificationsButton.click();
});
document.querySelector('#notification-prompt-dismiss').addEventListener('click', () => {
    notificationPrompt.hidden = true;
});

adminPanelButton.addEventListener('click', () => {
    window.location.href = 'e9c41b7a4d2f.html';
});

barberPanelButton.addEventListener('click', () => {
    window.location.href = 'barbero.html';
});

enableNotificationsButton.addEventListener('click', async () => {
    enableNotificationsButton.disabled = true;
    const isBarber = Number(currentUser?.id_rol) === 3;
    try {
        if (
            localStorage.getItem(PUSH_NOTIFICATIONS_KEY) === 'true' &&
            localStorage.getItem(PUSH_NOTIFICATIONS_USER_KEY) === String(currentUser.id_usuario)
        ) {
            await unsubscribeFromPushNotifications();
            updateNotificationSettings('Avisos push desactivados en este dispositivo.');
        } else {
            const permission = Notification.permission === 'default'
                ? await Notification.requestPermission()
                : Notification.permission;
            if (permission !== 'granted') {
                updateNotificationSettings(
                    permission === 'denied'
                        ? isBarber
                            ? 'El permiso está bloqueado en el navegador. Habilítalo en la configuración del sitio.'
                            : 'El permiso está bloqueado en el navegador. El correo seguirá como respaldo.'
                        : 'No se activaron las notificaciones push.'
                );
                return;
            }

            localStorage.setItem(BROWSER_NOTIFICATIONS_KEY, 'true');
            try {
                await subscribeToPushNotifications();
                updateNotificationSettings(
                    isBarber
                        ? 'Avisos activados. Recibirás una notificación cuando se agende una cita contigo.'
                        : 'Avisos push activados para este dispositivo; también recibirás recordatorios por correo.'
                );
            } catch (error) {
                console.error('No se pudo registrar la suscripción push:', error);
                updateNotificationSettings(
                    isBarber
                        ? `No se pudieron activar los avisos push: ${error.message}`
                        : `No se pudo activar push: ${error.message} Los avisos del navegador solo llegarán mientras la página esté abierta; el correo seguirá como respaldo.`
                );
                if (!isBarber) {
                    pollAppointmentNotifications();
                }
            }
        }
    } catch (error) {
        console.error('No se pudieron cambiar las notificaciones push:', error);
        updateNotificationSettings(`No se pudo cambiar la suscripción push: ${error.message}`);
    } finally {
        updateNotificationSettings(
            notificationSettingsMessage.textContent
        );
        if (!authDialog.open) {
            showToast(notificationSettingsMessage.textContent);
        }
    }
});

reviewForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!currentReview) {
        return;
    }

    const formData = new FormData(reviewForm);
    const rating = Number(formData.get('calificacion'));
    const submitButton = reviewForm.querySelector('[type="submit"]');
    submitButton.disabled = true;
    reviewMessage.hidden = true;
    try {
        const result = await protectedApiRequest(
            `/resenas/${currentReview.id_resena}/calificar`,
            {
                method: 'POST',
                body: JSON.stringify({
                    calificacion: rating,
                    comentario: formData.get('comentario')
                })
            }
        );
        currentReview = null;
        reviewDialog.close();
        showToast(result.mensaje);
        loadPendingReviews();
    } catch (error) {
        reviewMessage.textContent = error.message;
        reviewMessage.dataset.state = 'error';
        reviewMessage.hidden = false;
    } finally {
        submitButton.disabled = false;
    }
});

skipReviewButton.addEventListener('click', async () => {
    if (!currentReview) {
        return;
    }

    skipReviewButton.disabled = true;
    reviewMessage.hidden = true;
    try {
        const result = await protectedApiRequest(
            `/resenas/${currentReview.id_resena}/omitir`,
            { method: 'PATCH' }
        );
        currentReview = null;
        reviewDialog.close();
        showToast(result.mensaje);
        loadPendingReviews();
    } catch (error) {
        reviewMessage.textContent = error.message;
        reviewMessage.dataset.state = 'error';
        reviewMessage.hidden = false;
    } finally {
        skipReviewButton.disabled = false;
    }
});

showContactSettingsButton.addEventListener('click', () => {
    hideDeleteAccountPanel();
    hideAccountSettings();
    contactForm.elements.email.value = currentUser.email || '';
    contactForm.elements.telefono.value = currentUser.telefono || '';
    contactSettings.hidden = false;
});

showPasswordSettingsButton.addEventListener('click', () => {
    hideDeleteAccountPanel();
    hideAccountSettings();
    passwordSettings.hidden = false;
});

cancelContactSettingsButton.addEventListener('click', () => {
    hideAccountSettings();
    setMessage('', '');
});

cancelPasswordSettingsButton.addEventListener('click', () => {
    hideAccountSettings();
    setMessage('', '');
});

contactForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const formData = new FormData(contactForm);
    const payload = {
        email: formData.get('email').trim(),
        telefono: formData.get('telefono').trim(),
        password_actual: formData.get('password_actual')
    };

    submitAccountForm(contactForm, 'contacto', payload, (result) => {
        currentUser = { ...currentUser, ...result.usuario };
        localStorage.setItem(AUTH_USER_KEY, JSON.stringify(currentUser));
        rememberLoginEmail(currentUser.email);
        accountEmail.textContent = currentUser.email;
        accountPhone.textContent = currentUser.telefono;
        contactForm.elements.email.value = currentUser.email;
        contactForm.elements.telefono.value = currentUser.telefono;
        contactForm.elements.password_actual.value = '';
        setMessage(result.mensaje, 'success');
    });
});

changePasswordForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const formData = new FormData(changePasswordForm);
    const passwordNueva = formData.get('password_nueva');

    if (!isSecurePassword(passwordNueva)) {
        setMessage(passwordPolicyMessage, 'error');
        return;
    }

    if (passwordNueva !== formData.get('confirm-password')) {
        setMessage('Las contraseñas nuevas no coinciden.', 'error');
        return;
    }

    submitAccountForm(changePasswordForm, 'contrasena', {
        password_actual: formData.get('password_actual'),
        password_nueva: passwordNueva
    }, (result) => {
        localStorage.setItem(AUTH_TOKEN_KEY, result.token);
        hideAccountSettings();
        authDialog.close();
        showToast('Contraseña cambiada correctamente.');
    });
});
document.querySelectorAll('[data-auth-mode]').forEach((button) => {
    button.addEventListener('click', () => {
        if (button.dataset.authMode === 'register') {
            showRegisterForm();
        } else if (button.dataset.authMode === 'recovery') {
            showRecoveryForm();
        } else {
            showLoginForm();
        }
    });
});

loginForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const formData = new FormData(loginForm);
    const payload = {
        identificador: formData.get('identificador').trim(),
        password: formData.get('password')
    };

    submitAuthForm(loginForm, 'login', payload, (result) => {
        if (!result.token || !result.usuario || !result.usuario.nombre) {
            throw new Error('El servidor no devolvió los datos de sesión esperados.');
        }

        localStorage.setItem(AUTH_TOKEN_KEY, result.token);
        localStorage.setItem(AUTH_USER_KEY, JSON.stringify(result.usuario));
        rememberLoginEmail(result.usuario.email);
        showAccount(result.usuario);
        authDialog.close();
        offerNotifications(result.usuario);
        showToast(result.mensaje || 'Inicio de sesión exitoso.');
    });
});

reactivateAccountButton.addEventListener('click', async () => {
    const identificador = loginForm.elements.identificador.value.trim();
    const password = loginForm.elements.password.value;

    if (!identificador || !password) {
        setMessage('Ingresa tu correo o teléfono y contraseña para solicitar la reactivación.', 'error');
        return;
    }

    reactivateAccountButton.disabled = true;
    setMessage('Solicitando reactivación…', 'info');

    try {
        const result = await sendAuthRequest('reactivacion/solicitar', {
            identificador,
            password
        });
        loginForm.elements.password.value = '';
        setMessage(result.mensaje, 'success');
    } catch (error) {
        setMessage(error instanceof Error ? error.message : 'No se pudo solicitar la reactivación.', 'error');
    } finally {
        reactivateAccountButton.disabled = false;
    }
});

reactivationForm.addEventListener('submit', (event) => {
    event.preventDefault();

    if (!accountReactivationToken) {
        setMessage('El enlace de reactivación no es válido o expiró.', 'error');
        return;
    }

    submitAuthForm(reactivationForm, 'reactivacion/confirmar', {
        token: accountReactivationToken
    }, (result) => {
        reactivationForm.reset();
        accountReactivationToken = null;
        showLoginForm();
        setMessage(result.mensaje, 'success');
    });
});

registerForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const formData = new FormData(registerForm);
    const payload = {
        nombre: formData.get('nombre').trim(),
        email: formData.get('email').trim(),
        telefono: formData.get('telefono').trim(),
        password: formData.get('password')
    };

    if (!payload.email || !payload.telefono) {
        setMessage('El correo y el teléfono son obligatorios.', 'error');
        return;
    }

    if (!isSecurePassword(payload.password)) {
        setMessage(passwordPolicyMessage, 'error');
        return;
    }

    submitAuthForm(registerForm, 'registro', payload, (result) => {
        if (!result.token || !result.usuario || !result.usuario.nombre) {
            throw new Error('El servidor no devolvió los datos de sesión esperados.');
        }

        localStorage.setItem(AUTH_TOKEN_KEY, result.token);
        localStorage.setItem(AUTH_USER_KEY, JSON.stringify(result.usuario));
        rememberLoginEmail(result.usuario.email);
        registerForm.reset();
        showAccount(result.usuario);
        authDialog.close();
        offerNotifications(result.usuario);
        showToast(result.mensaje || 'Cuenta creada. Ya puedes reservar tu cita.');
    });
});

recoveryForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const formData = new FormData(recoveryForm);
    const payload = {
        email: formData.get('email').trim()
    };

    submitAuthForm(recoveryForm, 'recuperar', payload, (result) => {
        recoveryForm.reset();
        setMessage(result.mensaje, 'success');
    });
});

resetForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const formData = new FormData(resetForm);
    const password = formData.get('password');
    const confirmPassword = formData.get('confirm-password');

    if (!passwordResetToken) {
        setMessage('El enlace de recuperación no es válido o expiró.', 'error');
        return;
    }

    if (!isSecurePassword(password)) {
        setMessage(passwordPolicyMessage, 'error');
        return;
    }

    if (password !== confirmPassword) {
        setMessage('Las contraseñas no coinciden.', 'error');
        return;
    }

    submitAuthForm(resetForm, 'restablecer', {
        token: passwordResetToken,
        password
    }, (result) => {
        resetForm.reset();
        showLoginForm();
        setMessage(result.mensaje, 'success');
    });
});

document.querySelector('#logout-button').addEventListener('click', () => {
    const wasBarber = Number(currentUser?.id_rol) === 3;
    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(AUTH_USER_KEY);
    notificationPrompt.hidden = true;
    hideAccountSettings();
    hideDeleteAccountPanel();
    currentUser = null;
    if (wasBarber && publicStaffLoaded) {
        loadPublicStaff();
    }
    if (reviewDialog.open) {
        reviewDialog.close();
    }
    currentReview = null;
    restoreAuthButton();
    showLoginForm();
    authDialog.close();
});

showDeleteAccountButton.addEventListener('click', () => {
    hideAccountSettings();
    accountDangerZone.hidden = false;
    showDeleteAccountButton.hidden = true;
    deleteAccountPassword.focus();
});

cancelDeleteAccountButton.addEventListener('click', () => {
    hideDeleteAccountPanel();
    setMessage('', '');
});

deleteAccountButton.addEventListener('click', async () => {
    const password = deleteAccountPassword.value;
    if (!password) {
        setMessage('Ingresa tu contraseña para confirmar la eliminación.', 'error');
        return;
    }

    if (deleteAccountConfirmation.value.trim().toUpperCase() !== 'ELIMINAR') {
        setMessage('Escribe ELIMINAR exactamente para confirmar.', 'error');
        deleteAccountConfirmation.focus();
        return;
    }

    if (!window.confirm('¿Seguro que deseas eliminar tu cuenta? Esta acción no se puede deshacer.')) {
        return;
    }

    const token = localStorage.getItem(AUTH_TOKEN_KEY);
    deleteAccountButton.disabled = true;
    setMessage('Eliminando la cuenta…', 'info');

    try {
        const response = await fetch(`${AUTH_API_URL}/cuenta`, {
            method: 'DELETE',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({ password })
        });

        const result = await response.json();
        if (!response.ok) {
            throw new Error(result.mensaje || 'No se pudo eliminar la cuenta.');
        }

        localStorage.removeItem(AUTH_TOKEN_KEY);
        localStorage.removeItem(AUTH_USER_KEY);
        notificationPrompt.hidden = true;
        hideDeleteAccountPanel();
        const wasBarber = Number(currentUser?.id_rol) === 3;
        currentUser = null;
        if (wasBarber && publicStaffLoaded) {
            loadPublicStaff();
        }
        restoreAuthButton();
        showLoginForm();
        setMessage(result.mensaje || 'Tu cuenta fue eliminada.', 'success');
    } catch (error) {
        setMessage(error instanceof Error ? error.message : 'No se pudo eliminar la cuenta.', 'error');
    } finally {
        deleteAccountButton.disabled = false;
    }
});

let backdropPointerDown = false;
authDialog.addEventListener('pointerdown', (event) => {
    backdropPointerDown = event.target === authDialog;
});
authDialog.addEventListener('pointercancel', () => {
    backdropPointerDown = false;
});
authDialog.addEventListener('click', (event) => {
    const clickedBackdrop = backdropPointerDown && event.target === authDialog;
    backdropPointerDown = false;
    if (clickedBackdrop) {
        authDialog.close();
    }
});

updateBookingAccess();
window.addEventListener('storage', (event) => {
    if (event.key !== AUTH_TOKEN_KEY) {
        return;
    }
    if (event.newValue) {
        window.location.reload();
    } else if (currentUser) {
        notificationPrompt.hidden = true;
        if (reviewDialog.open) {
            reviewDialog.close();
        }
        currentReview = null;
        restoreAuthButton();
        showLoginForm();
        showToast('La sesión se cerró en otra pestaña.');
    }
});
const rememberedEmailCookie = document.cookie.split('; ').find((cookie) =>
    cookie.startsWith('cutsbarber.email=')
);
if (rememberedEmailCookie) {
    try {
        loginForm.elements.identificador.value = decodeURIComponent(
            rememberedEmailCookie.slice('cutsbarber.email='.length)
        );
    } catch (error) {
        console.error('No se pudo leer el correo guardado:', error);
    }
}
restoreSession();
window.setInterval(() => {
    loadPendingReviews();
    pollAppointmentNotifications();
}, 60 * 1000);
loadPublicSiteContent();
loadPublicServices();
loadPublicStaff();

const resetUrl = new URL(window.location.href);
const resetToken = resetUrl.searchParams.get('restablecer');
const reactivationToken = resetUrl.searchParams.get('reactivar');
if (resetToken) {
    resetUrl.searchParams.delete('restablecer');
}
if (reactivationToken) {
    resetUrl.searchParams.delete('reactivar');
}
if (resetToken || reactivationToken) {
    window.history.replaceState(null, '', resetUrl);
}

if (resetToken) {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(AUTH_USER_KEY);
    currentUser = null;
    restoreAuthButton();
    showResetForm(resetToken);
    authDialog.showModal();
} else if (reactivationToken) {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(AUTH_USER_KEY);
    currentUser = null;
    restoreAuthButton();
    showLoginForm();
    showReactivationForm(reactivationToken);
    authDialog.showModal();
}