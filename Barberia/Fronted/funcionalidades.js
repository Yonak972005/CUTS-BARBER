const API_BASE_URL = 'http://127.0.0.1:3000/api';
const AUTH_API_URL = `${API_BASE_URL}/auth`;
const AUTH_TOKEN_KEY = 'cutsbarber.token';
const AUTH_USER_KEY = 'cutsbarber.user';

const authButton = document.querySelector('.auth-button');
const authDialog = document.querySelector('#auth-dialog');
const authTitle = document.querySelector('#auth-title');
const authMessage = document.querySelector('#auth-message');
const loginForm = document.querySelector('#login-form');
const registerForm = document.querySelector('#register-form');
const recoveryForm = document.querySelector('#recovery-form');
const resetForm = document.querySelector('#reset-form');
const reactivationForm = document.querySelector('#reactivation-form');
const accountView = document.querySelector('#account-view');
const adminPanelButton = document.querySelector('#admin-panel-button');
const barberPanelButton = document.querySelector('#barber-panel-button');
const bookingForm = document.querySelector('#booking-form');
const bookingMessage = document.querySelector('#booking-message');
const reactivateAccountButton = document.querySelector('#reactivate-account-button');
const accountName = document.querySelector('#account-name');
const accountEmail = document.querySelector('#account-email');
const accountPhone = document.querySelector('#account-phone');
const deleteAccountPassword = document.querySelector('#delete-account-password');
const deleteAccountConfirmation = document.querySelector('#delete-account-confirmation');
const deleteAccountButton = document.querySelector('#delete-account-button');
const initialButtonContent = authButton.innerHTML;

let currentUser = null;
let publicEmployees = [];
let availabilityRequestId = 0;
let passwordResetToken = null;
let accountReactivationToken = null;

function setMessage(message, state) {
    authMessage.textContent = message;
    authMessage.dataset.state = state || '';
    authMessage.hidden = !message;
}

function clearPasswordInputs() {
    authDialog.querySelectorAll('input[type="password"]').forEach((input) => {
        input.value = '';
    });
}

function showLoginForm() {
    currentUser = null;
    updateBookingAccess();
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
    currentUser = user;
    accountReactivationToken = null;
    adminPanelButton.hidden = ![1, 2].includes(Number(user.id_rol));
    barberPanelButton.hidden = Number(user.id_rol) !== 3;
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
    updateBookingAccess();
}

function restoreAuthButton() {
    authButton.innerHTML = initialButtonContent;
    authButton.setAttribute('aria-label', 'Iniciar sesión o registrarse');
    adminPanelButton.hidden = true;
    barberPanelButton.hidden = true;
    updateBookingAccess();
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

        publicEmployees = employees;
        const section = document.querySelector('#barberos');
        const grid = document.querySelector('#staff-grid');
        const cards = employees.map((employee) => {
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
            card.append(name);
            if (employee.servicios && employee.servicios.length) {
                const services = document.createElement('p');
                services.textContent = `Servicios: ${employee.servicios.join(', ')}`;
                card.append(services);
            }
            return card;
        });
        grid.replaceChildren(...cards);
        section.hidden = employees.length === 0;
        populateBookingBarbers();
    } catch (error) {
        console.error('No se pudieron cargar los barberos publicados:', error);
    }
}

function setBookingMessage(message, state) {
    bookingMessage.textContent = message;
    bookingMessage.dataset.state = state || '';
    bookingMessage.hidden = !message;
}

function updateBookingAccess() {
    const isCustomer = Number(currentUser?.id_rol) === 4;
    const hint = document.querySelector('#booking-auth-hint');
    hint.textContent = isCustomer
        ? 'Elige un servicio, barbero y hora disponible para reservar. Los horarios se ofrecen cada 15 minutos.'
        : 'Consulta los horarios cada 15 minutos; inicia sesión con una cuenta de cliente para reservar.';
    const canSubmit = isCustomer &&
        Boolean(bookingForm.elements.id_servicio.value) &&
        Boolean(bookingForm.elements.id_empleado.value) &&
        Boolean(bookingForm.elements.fecha.value) &&
        Boolean(bookingForm.elements.hora.value);
    bookingForm.querySelector('.booking-submit').disabled = !canSubmit;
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
        select.options[0].textContent = 'No hay barberos asignados a este servicio';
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
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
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
    if (Number(currentUser?.id_rol) !== 4) {
        setBookingMessage('Inicia sesión con una cuenta de cliente para reservar.', 'error');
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
                Authorization: `Bearer ${sessionStorage.getItem(AUTH_TOKEN_KEY)}`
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
    const token = sessionStorage.getItem(AUTH_TOKEN_KEY);
    const storedUser = sessionStorage.getItem(AUTH_USER_KEY);

    if (!token || !storedUser) {
        sessionStorage.removeItem(AUTH_TOKEN_KEY);
        sessionStorage.removeItem(AUTH_USER_KEY);
        return;
    }

    try {
        const user = JSON.parse(storedUser);
        if (!user || typeof user.nombre !== 'string') {
            throw new Error('Los datos de sesión no tienen un formato válido.');
        }
        showAccount(user);
    } catch (error) {
        console.error('No se pudo restaurar la sesión guardada:', error);
        sessionStorage.removeItem(AUTH_TOKEN_KEY);
        sessionStorage.removeItem(AUTH_USER_KEY);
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
window.addEventListener('pagehide', clearPasswordInputs);

adminPanelButton.addEventListener('click', () => {
    window.location.href = 'admin.html';
});

barberPanelButton.addEventListener('click', () => {
    window.location.href = 'barbero.html';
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

        sessionStorage.setItem(AUTH_TOKEN_KEY, result.token);
        sessionStorage.setItem(AUTH_USER_KEY, JSON.stringify(result.usuario));
        showAccount(result.usuario);
        setMessage(result.mensaje || 'Inicio de sesión exitoso.', 'success');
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

    submitAuthForm(registerForm, 'registro', payload, (result) => {
        loginForm.elements.identificador.value = payload.email;
        registerForm.reset();
        showLoginForm();
        setMessage(result.mensaje || 'Cuenta creada. Ahora puedes iniciar sesión.', 'success');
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
    sessionStorage.removeItem(AUTH_TOKEN_KEY);
    sessionStorage.removeItem(AUTH_USER_KEY);
    deleteAccountPassword.value = '';
    deleteAccountConfirmation.value = '';
    currentUser = null;
    restoreAuthButton();
    showLoginForm();
    authDialog.close();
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

    const token = sessionStorage.getItem(AUTH_TOKEN_KEY);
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

        sessionStorage.removeItem(AUTH_TOKEN_KEY);
        sessionStorage.removeItem(AUTH_USER_KEY);
        deleteAccountPassword.value = '';
        deleteAccountConfirmation.value = '';
        currentUser = null;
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

restoreSession();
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
    sessionStorage.removeItem(AUTH_TOKEN_KEY);
    sessionStorage.removeItem(AUTH_USER_KEY);
    currentUser = null;
    restoreAuthButton();
    showResetForm(resetToken);
    authDialog.showModal();
} else if (reactivationToken) {
    sessionStorage.removeItem(AUTH_TOKEN_KEY);
    sessionStorage.removeItem(AUTH_USER_KEY);
    currentUser = null;
    restoreAuthButton();
    showLoginForm();
    showReactivationForm(reactivationToken);
    authDialog.showModal();
}