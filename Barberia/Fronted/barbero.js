const API_BASE_URL = window.CUTS_BARBER_API_BASE_URL;
const BARBER_API_URL = `${API_BASE_URL}/barberos`;
const BARBER_TOKEN_KEY = 'cutsbarber.token';
const BARBER_USER_KEY = 'cutsbarber.user';
const barberToken = sessionStorage.getItem(BARBER_TOKEN_KEY);
const dayNames = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const scheduleForm = document.querySelector('#barber-schedule-form');
const scheduleList = document.querySelector('#barber-day-list');
const appointmentsBody = document.querySelector('#barber-appointments');
const blockForm = document.querySelector('#barber-block-form');
const blockList = document.querySelector('#barber-block-list');
const descriptionForm = document.querySelector('#barber-description-form');
const descriptionInput = document.querySelector('#barber-description');
const message = document.querySelector('#barber-message');
const menuToggle = document.querySelector('#barber-menu-toggle');
const sidebar = document.querySelector('.admin-sidebar');

function getStoredUser() {
    try {
        return JSON.parse(sessionStorage.getItem(BARBER_USER_KEY) || 'null');
    } catch {
        return null;
    }
}

function setMessage(text, state) {
    message.textContent = text;
    message.dataset.state = state || '';
    message.hidden = !text;
}

function currentDateInBogota() {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Bogota',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(new Date());
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return `${values.year}-${values.month}-${values.day}`;
}

async function barberRequest(path, options) {
    let response;
    try {
        const requestUrl = path.startsWith('/resenas')
            ? `${API_BASE_URL}${path}`
            : `${BARBER_API_URL}${path}`;
        response = await fetch(requestUrl, {
            ...options,
            headers: {
                Authorization: `Bearer ${barberToken}`,
                ...(options?.body ? { 'Content-Type': 'application/json' } : {}),
                ...options?.headers
            }
        });
    } catch {
        throw new Error('No se pudo conectar con el servidor. Comprueba que el backend esté iniciado.');
    }

    let result;
    try {
        result = await response.json();
    } catch {
        throw new Error('El servidor devolvió una respuesta inválida.');
    }
    if (!response.ok) {
        throw new Error(result.mensaje || 'No se pudo completar la operación.');
    }
    return result;
}

function buildScheduleRows(schedules) {
    const savedByDay = new Map(
        schedules.map((schedule) => [Number(schedule.dia_semana), schedule])
    );
    scheduleList.replaceChildren();

    dayNames.forEach((dayName, day) => {
        const row = document.createElement('div');
        row.className = 'barber-day-row';
        row.dataset.day = String(day);

        const toggleLabel = document.createElement('label');
        toggleLabel.className = 'barber-day-toggle';
        const toggle = document.createElement('input');
        toggle.type = 'checkbox';
        toggle.name = `day-${day}`;
        const dayText = document.createElement('span');
        dayText.textContent = dayName;
        toggleLabel.append(toggle, dayText);

        const startLabel = document.createElement('label');
        startLabel.textContent = 'Desde';
        const start = document.createElement('input');
        start.type = 'time';
        start.name = `start-${day}`;
        startLabel.append(start);

        const endLabel = document.createElement('label');
        endLabel.textContent = 'Hasta';
        const end = document.createElement('input');
        end.type = 'time';
        end.name = `end-${day}`;
        endLabel.append(end);

        const saved = savedByDay.get(day);
        toggle.checked = Boolean(saved);
        start.value = saved?.hora_inicio || '09:00';
        end.value = saved?.hora_fin || '18:00';
        start.disabled = !toggle.checked;
        end.disabled = !toggle.checked;
        start.required = toggle.checked;
        end.required = toggle.checked;
        toggle.addEventListener('change', () => {
            start.disabled = !toggle.checked;
            end.disabled = !toggle.checked;
            start.required = toggle.checked;
            end.required = toggle.checked;
        });

        row.append(toggleLabel, startLabel, endLabel);
        scheduleList.append(row);
    });
}

function formatAppointmentDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return String(value);
    }
    return date.toLocaleString('es-CO', {
        timeZone: 'America/Bogota',
        dateStyle: 'medium',
        timeStyle: 'short'
    });
}

function addCell(row, value) {
    const cell = document.createElement('td');
    cell.textContent = value === null || value === undefined ? '—' : String(value);
    row.append(cell);
    return cell;
}

function renderAppointments(appointments) {
    appointmentsBody.replaceChildren();
    if (!appointments.length) {
        const row = document.createElement('tr');
        const cell = document.createElement('td');
        cell.colSpan = 7;
        cell.textContent = 'No tienes citas registradas.';
        row.append(cell);
        appointmentsBody.append(row);
        return;
    }

    const headers = Array.from(
        appointmentsBody.closest('table').querySelectorAll('thead th')
    );
    appointments.forEach((appointment) => {
        const row = document.createElement('tr');
        addCell(row, formatAppointmentDate(appointment.fecha_hora));
        addCell(row, appointment.cliente);
        addCell(row, appointment.telefono_cliente || 'No registrado');
        addCell(row, appointment.servicio);
        addCell(row, `${appointment.duracion_minutos} min`);
        addCell(row, appointment.estado);

        const actions = document.createElement('td');
        const actionList = document.createElement('div');
        actionList.className = 'admin-actions';
        const nextStates = appointment.estado === 'PENDIENTE'
            ? [['Confirmar', 'CONFIRMADA'], ['Cancelar', 'CANCELADA']]
            : appointment.estado === 'CONFIRMADA'
                ? [['Completar', 'COMPLETADA'], ['Cancelar', 'CANCELADA']]
                : [];
        nextStates.forEach(([label, state]) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = `admin-action-button${state === 'CANCELADA' ? ' danger' : ''}`;
            button.textContent = label;
            button.addEventListener('click', () => changeAppointmentState(appointment.id_cita, state));
            actionList.append(button);
        });
        actions.append(actionList);
        row.append(actions);

        Array.from(row.cells).forEach((cell, index) => {
            if (headers[index]) {
                cell.dataset.label = headers[index].textContent.trim();
            }
        });
        appointmentsBody.append(row);
    });
}

function renderReviews(data) {
    const averageValue = data.resumen?.promedio;
    const average = averageValue === null || averageValue === undefined
        ? Number.NaN
        : Number(averageValue);
    document.querySelector('#barber-review-average').textContent =
        Number.isFinite(average) ? `${average.toFixed(2)} / 5` : '—';
    document.querySelector('#barber-review-count').textContent =
        Number(data.resumen?.cantidad || 0);

    renderBarberReviewsTable(document.querySelector('#barber-reviews'), data.resenas);
}

function renderBarberReviewsTable(body, reviews) {
    body.replaceChildren();
    if (!reviews.length) {
        const row = document.createElement('tr');
        const cell = document.createElement('td');
        cell.colSpan = 5;
        cell.textContent = 'Todavía no tienes calificaciones.';
        row.append(cell);
        body.append(row);
        return;
    }

    reviews.forEach((review) => {
        const row = document.createElement('tr');
        addCell(row, review.cliente_nombre);
        addCell(row, review.servicio_nombre);
        addCell(row, formatAppointmentDate(review.fecha_corte));
        const stars = addCell(
            row,
            `${'★'.repeat(Number(review.calificacion))}${'☆'.repeat(5 - Number(review.calificacion))} (${review.calificacion}/5)`
        );
        stars.className = 'review-stars';
        addCell(row, review.comentario || 'Sin comentario');
        body.append(row);
    });
}

function renderBlocks(blocks) {
    blockList.replaceChildren();
    if (!blocks.length) {
        const emptyMessage = document.createElement('p');
        emptyMessage.className = 'barber-block-empty';
        emptyMessage.textContent = 'No tienes pausas o bloqueos programados.';
        blockList.append(emptyMessage);
        return;
    }

    blocks.forEach((block) => {
        const item = document.createElement('article');
        item.className = 'barber-block-item';
        const details = document.createElement('div');
        const date = document.createElement('strong');
        date.textContent = new Date(`${block.fecha}T12:00:00-05:00`).toLocaleDateString(
            'es-CO',
            {
                timeZone: 'America/Bogota',
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric'
            }
        );
        const time = document.createElement('p');
        time.className = 'barber-block-time';
        time.textContent = `${block.hora_inicio} a ${block.hora_fin}`;
        details.append(date, time);

        const removeButton = document.createElement('button');
        removeButton.type = 'button';
        removeButton.className = 'admin-action-button danger';
        removeButton.textContent = 'Quitar bloqueo';
        removeButton.addEventListener('click', () => removeBlock(block.id_bloqueo));
        item.append(details, removeButton);
        blockList.append(item);
    });
}

function renderBlockLoadError(error) {
    const errorMessage = document.createElement('p');
    errorMessage.className = 'barber-block-error';
    errorMessage.textContent = `No se pudieron cargar los bloqueos: ${error.message}`;
    blockList.replaceChildren(errorMessage);
}

async function changeAppointmentState(id, state) {
    if (state === 'CANCELADA' && !window.confirm('¿Cancelar esta cita?')) {
        return;
    }
    try {
        const result = await barberRequest(`/citas/${id}/estado`, {
            method: 'PATCH',
            body: JSON.stringify({ estado: state })
        });
        await loadBarberData();
        setMessage(result.mensaje, 'success');
    } catch (error) {
        setMessage(error.message, 'error');
    }
}

async function loadBarberData() {
    const [profile, appointments, reviews] = await Promise.all([
        barberRequest('/me'),
        barberRequest('/citas'),
        barberRequest('/resenas/barbero')
    ]);
    document.querySelector('#barber-name').textContent = profile.nombre;
    document.querySelector('#barber-account-name').textContent = getStoredUser()?.nombre || '';
    descriptionInput.value = profile.descripcion || '';
    if (profile.foto_url) {
        const photo = document.querySelector('#barber-photo');
        photo.src = new URL(profile.foto_url, BARBER_API_URL).href;
        photo.alt = `Foto de ${profile.nombre}`;
        photo.hidden = false;
    }
    buildScheduleRows(profile.horarios || []);
    renderAppointments(appointments);
    renderReviews(reviews);
    try {
        const blocks = await barberRequest('/bloqueos');
        if (!Array.isArray(blocks)) {
            throw new Error('El servidor devolvió una lista inválida.');
        }
        renderBlocks(blocks);
    } catch (error) {
        renderBlockLoadError(error);
    }
}

async function removeBlock(id) {
    if (!window.confirm('¿Quitar este bloqueo? El horario volverá a estar disponible para reservas.')) {
        return;
    }
    try {
        const result = await barberRequest(`/bloqueos/${id}`, { method: 'DELETE' });
        await loadBarberData();
        setMessage(result.mensaje, 'success');
    } catch (error) {
        setMessage(error.message, 'error');
    }
}

descriptionForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submitButton = descriptionForm.querySelector('[type="submit"]');
    submitButton.disabled = true;
    try {
        const result = await barberRequest('/me/descripcion', {
            method: 'PATCH',
            body: JSON.stringify({ descripcion: descriptionInput.value.trim() })
        });
        descriptionInput.value = result.descripcion;
        setMessage(result.mensaje, 'success');
    } catch (error) {
        setMessage(error.message, 'error');
    } finally {
        submitButton.disabled = false;
    }
});

blockForm.elements.fecha.min = currentDateInBogota();
blockForm.elements.fecha.value = blockForm.elements.fecha.min;
blockForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submitButton = blockForm.querySelector('[type="submit"]');
    submitButton.disabled = true;
    try {
        const values = Object.fromEntries(new FormData(blockForm).entries());
        const result = await barberRequest('/bloqueos', {
            method: 'POST',
            body: JSON.stringify(values)
        });
        blockForm.elements.hora_inicio.value = '';
        blockForm.elements.hora_fin.value = '';
        await loadBarberData();
        setMessage(result.mensaje, 'success');
    } catch (error) {
        setMessage(error.message, 'error');
    } finally {
        submitButton.disabled = false;
    }
});

scheduleForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const schedules = [];
    for (const row of scheduleList.querySelectorAll('.barber-day-row')) {
        const day = Number(row.dataset.day);
        const toggle = row.querySelector(`[name="day-${day}"]`);
        if (!toggle.checked) {
            continue;
        }
        schedules.push({
            dia_semana: day,
            hora_inicio: row.querySelector(`[name="start-${day}"]`).value,
            hora_fin: row.querySelector(`[name="end-${day}"]`).value
        });
    }

    const submitButton = scheduleForm.querySelector('[type="submit"]');
    submitButton.disabled = true;
    try {
        const result = await barberRequest('/horario', {
            method: 'PUT',
            body: JSON.stringify({ horarios: schedules })
        });
        setMessage(result.mensaje, 'success');
        await loadBarberData();
    } catch (error) {
        setMessage(error.message, 'error');
    } finally {
        submitButton.disabled = false;
    }
});

menuToggle.addEventListener('click', () => {
    const isOpen = sidebar.classList.toggle('is-menu-open');
    menuToggle.setAttribute('aria-expanded', String(isOpen));
});

document.querySelectorAll('#barber-navigation a').forEach((link) => {
    link.addEventListener('click', () => {
        sidebar.classList.remove('is-menu-open');
        menuToggle.setAttribute('aria-expanded', 'false');
    });
});

document.querySelector('#barber-logout').addEventListener('click', () => {
    sessionStorage.removeItem(BARBER_TOKEN_KEY);
    sessionStorage.removeItem(BARBER_USER_KEY);
    window.location.href = 'index.html';
});

const storedUser = getStoredUser();
if (!barberToken || Number(storedUser?.id_rol) !== 3) {
    window.location.replace('index.html');
} else {
    loadBarberData().catch((error) => setMessage(error.message, 'error'));
}
