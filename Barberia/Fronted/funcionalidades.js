const AUTH_API_URL = 'http://127.0.0.1:3000/api/auth';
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
const accountView = document.querySelector('#account-view');
const accountName = document.querySelector('#account-name');
const accountEmail = document.querySelector('#account-email');
const accountPhone = document.querySelector('#account-phone');
const initialButtonContent = authButton.innerHTML;

let currentUser = null;
let passwordResetToken = null;

function setMessage(message, state) {
    authMessage.textContent = message;
    authMessage.dataset.state = state || '';
    authMessage.hidden = !message;
}

function showLoginForm() {
    currentUser = null;
    passwordResetToken = null;
    authTitle.textContent = 'Iniciar sesión';
    loginForm.hidden = false;
    registerForm.hidden = true;
    recoveryForm.hidden = true;
    resetForm.hidden = true;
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
    accountView.hidden = true;
    setMessage('', '');
}

function showAccount(user) {
    currentUser = user;
    authButton.textContent = 'Ver perfil';
    authButton.setAttribute('aria-label', `Ver perfil de ${user.nombre}`);
    authTitle.textContent = 'Mi perfil';
    loginForm.hidden = true;
    registerForm.hidden = true;
    recoveryForm.hidden = true;
    resetForm.hidden = true;
    accountView.hidden = false;
    accountName.textContent = user.nombre;
    accountEmail.textContent = user.email || 'No registrado';
    accountPhone.textContent = user.telefono || 'No registrado';
    setMessage('', '');
}

function restoreAuthButton() {
    authButton.innerHTML = initialButtonContent;
    authButton.setAttribute('aria-label', 'Iniciar sesión o registrarse');
}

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
        accountView.hidden = false;
        setMessage('', '');
    } else {
        showLoginForm();
    }

    if (!authDialog.open) {
        authDialog.showModal();
    }
});

document.querySelector('.auth-close').addEventListener('click', () => authDialog.close());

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
    currentUser = null;
    restoreAuthButton();
    showLoginForm();
    authDialog.close();
});

authDialog.addEventListener('click', (event) => {
    if (event.target === authDialog) {
        authDialog.close();
    }
});

restoreSession();

const resetUrl = new URL(window.location.href);
const resetToken = resetUrl.searchParams.get('restablecer');
if (resetToken) {
    resetUrl.searchParams.delete('restablecer');
    window.history.replaceState(null, '', resetUrl);
    sessionStorage.removeItem(AUTH_TOKEN_KEY);
    sessionStorage.removeItem(AUTH_USER_KEY);
    currentUser = null;
    restoreAuthButton();
    showResetForm(resetToken);
    authDialog.showModal();
}