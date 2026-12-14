const API_BASE_URL = window.CUTS_BARBER_API_BASE_URL;
const BARBER_API_URL = `${API_BASE_URL}/barberos`;
const BARBER_TOKEN_KEY = 'cutsbarber.token';
const BARBER_USER_KEY = 'cutsbarber.user';
const barberToken = localStorage.getItem(BARBER_TOKEN_KEY);
const dayNames = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const scheduleHourSlots = Array.from({ length: 23 }, (_, hour) => ({
    hora_inicio: `${String(hour).padStart(2, '0')}:00`,
    hora_fin: `${String(hour + 1).padStart(2, '0')}:00`
})).concat({ hora_inicio: '23:00', hora_fin: '23:59' });
const scheduleForm = document.querySelector('#barber-schedule-form');
const scheduleList = document.querySelector('#barber-day-list');
const appointmentsBody = document.querySelector('#barber-appointments');
const blockForm = document.querySelector('#barber-block-form');
const blockList = document.querySelector('#barber-block-list');
const blockDateInput = blockForm.elements.fecha;
const blockHourList = document.querySelector('#barber-hour-list');
const blockHourHint = document.querySelector('#barber-hour-hint');
const blockSelectionCount = document.querySelector('#barber-block-selection-count');
const descriptionForm = document.querySelector('#barber-description-form');
const descriptionInput = document.querySelector('#barber-description');
const message = document.querySelector('#barber-message');
const menuToggle = document.querySelector('#barber-menu-toggle');
const sidebar = document.querySelector('.admin-sidebar');
let barberSchedules = [];
let barberAppointments = [];
let barberBlocks = [];
let barberBlocksLoaded = false;

function getStoredUser() {
    try {
        return JSON.parse(localStorage.getItem(BARBER_USER_KEY) || 'null');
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
    const firstSavedDay = schedules.length
        ? Number(schedules[0].dia_semana)
        : -1;
    scheduleList.replaceChildren();

    dayNames.forEach((dayName, day) => {
        const row = document.createElement('details');
        row.className = 'barber-day-row';
        row.dataset.day = String(day);
        row.open = day === firstSavedDay;

        const summary = document.createElement('summary');
        summary.className = 'barber-day-summary';
        const summaryDetails = document.createElement('span');
        summaryDetails.className = 'barber-day-summary-details';
        const dayText = document.createElement('strong');
        dayText.textContent = dayName;
        const rangeText = document.createElement('span');
        rangeText.className = 'barber-day-summary-range';
        summaryDetails.append(dayText, rangeText);
        summary.append(summaryDetails);

        const editor = document.createElement('div');
        editor.className = 'barber-day-editor';

        const toggleLabel = document.createElement('label');
        toggleLabel.className = 'barber-day-toggle';
        const toggle = document.createElement('input');
        toggle.type = 'checkbox';
        toggle.name = `day-${day}`;
        const toggleText = document.createElement('span');
        toggleText.textContent = 'Trabajo este día';
        toggleLabel.append(toggle, toggleText);

        const timeFields = document.createElement('div');
        timeFields.className = 'barber-day-times';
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
        timeFields.append(startLabel, endLabel);

        const hoursHeading = document.createElement('p');
        hoursHeading.className = 'admin-help barber-hours-help';
        hoursHeading.textContent =
            'Selecciona horas consecutivas. Para conservar minutos exactos, ajusta Desde y Hasta.';

        const hourList = document.createElement('div');
        hourList.className = 'barber-week-hour-list';
        hourList.setAttribute('role', 'group');
        hourList.setAttribute('aria-label', `Franjas horarias del ${dayName.toLowerCase()}`);

        const saved = savedByDay.get(day);
        toggle.checked = Boolean(saved);
        start.value = saved?.hora_inicio || '09:00';
        end.value = saved?.hora_fin || '18:00';
        scheduleHourSlots.forEach((slot) => {
            const option = document.createElement('label');
            option.className = 'barber-week-hour-option';
            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.name = `hours-${day}`;
            checkbox.value = slot.hora_inicio;
            const times = document.createElement('span');
            times.textContent = `${slot.hora_inicio} - ${slot.hora_fin}`;
            option.append(checkbox, times);
            hourList.append(option);

            checkbox.addEventListener('change', () => {
                changeScheduleHour(row, checkbox);
            });
        });

        toggle.addEventListener('change', () => updateScheduleDay(row));
        start.addEventListener('input', () => syncScheduleHours(row));
        end.addEventListener('input', () => syncScheduleHours(row));
        start.addEventListener('change', () => syncScheduleHours(row));
        end.addEventListener('change', () => syncScheduleHours(row));

        editor.append(toggleLabel, timeFields, hoursHeading, hourList);
        row.append(summary, editor);
        updateScheduleDay(row);
        scheduleList.append(row);
    });
}

function updateScheduleDay(row) {
    const day = Number(row.dataset.day);
    const toggle = row.querySelector(`[name="day-${day}"]`);
    const start = row.querySelector(`[name="start-${day}"]`);
    const end = row.querySelector(`[name="end-${day}"]`);
    start.disabled = !toggle.checked;
    end.disabled = !toggle.checked;
    start.required = toggle.checked;
    end.required = toggle.checked;
    syncScheduleHours(row);
}

function syncScheduleHours(row) {
    const day = Number(row.dataset.day);
    const toggle = row.querySelector(`[name="day-${day}"]`);
    const start = row.querySelector(`[name="start-${day}"]`);
    const end = row.querySelector(`[name="end-${day}"]`);
    const startMinute = timeToMinutes(start.value);
    const endMinute = timeToMinutes(end.value);
    const validRange = Number.isFinite(startMinute) &&
        Number.isFinite(endMinute) &&
        startMinute < endMinute;

    row.querySelectorAll(`input[name="hours-${day}"]`).forEach((checkbox, index) => {
        const slot = scheduleHourSlots[index];
        const slotStart = timeToMinutes(slot.hora_inicio);
        const slotEnd = timeToMinutes(slot.hora_fin);
        checkbox.disabled = !toggle.checked;
        checkbox.checked = toggle.checked &&
            validRange &&
            slotStart < endMinute &&
            slotEnd > startMinute;
        const option = checkbox.closest('.barber-week-hour-option');
        option.classList.toggle('is-selected', checkbox.checked);
        option.classList.toggle('is-disabled', checkbox.disabled);
    });

    const rangeText = row.querySelector('.barber-day-summary-range');
    rangeText.textContent = !toggle.checked
        ? 'Cerrado'
        : validRange
            ? `${start.value} - ${end.value}`
            : 'Revisa el horario';
    row.classList.toggle('is-closed', !toggle.checked);
}

function changeScheduleHour(row, changedCheckbox) {
    const day = Number(row.dataset.day);
    const toggle = row.querySelector(`[name="day-${day}"]`);
    const selected = Array.from(row.querySelectorAll(`input[name="hours-${day}"]`))
        .map((checkbox, index) => ({ checkbox, index }))
        .filter((item) => item.checkbox.checked);

    if (!selected.length) {
        toggle.checked = false;
        updateScheduleDay(row);
        setMessage('', '');
        return;
    }

    const hasGap = selected.some(
        (item, index) => index > 0 && item.index !== selected[index - 1].index + 1
    );
    if (hasGap) {
        changedCheckbox.checked = !changedCheckbox.checked;
        changedCheckbox.closest('.barber-week-hour-option')
            .classList.toggle('is-selected', changedCheckbox.checked);
        setMessage('El horario de cada día debe ser continuo. Selecciona horas consecutivas.', 'error');
        return;
    }

    const firstSlot = scheduleHourSlots[selected[0].index];
    const lastSlot = scheduleHourSlots[selected[selected.length - 1].index];
    row.querySelector(`[name="start-${day}"]`).value = firstSlot.hora_inicio;
    row.querySelector(`[name="end-${day}"]`).value = lastSlot.hora_fin;
    syncScheduleHours(row);
    setMessage('', '');
}

function timeToMinutes(value) {
    const [hours, minutes] = String(value).slice(0, 5).split(':').map(Number);
    return hours * 60 + minutes;
}

function formatTime(minutes) {
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

function weekdayForDate(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) {
        return null;
    }
    const [, year, month, day] = match.map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
        date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month - 1 ||
        date.getUTCDate() !== day
    ) {
        return null;
    }
    return date.getUTCDay();
}

function updateBlockSelection() {
    const selectedCount = blockHourList.querySelectorAll('input[name="horas"]:checked').length;
    blockSelectionCount.textContent =
        `${selectedCount} hora${selectedCount === 1 ? '' : 's'} seleccionada${selectedCount === 1 ? '' : 's'}`;
    blockForm.querySelector('[type="submit"]').disabled =
        selectedCount === 0 || !barberBlocksLoaded;
}

function renderHourlyOptions() {
    blockHourList.replaceChildren();
    const fecha = blockDateInput.value;
    const weekday = weekdayForDate(fecha);

    if (weekday === null) {
        blockHourHint.textContent = 'Selecciona una fecha válida.';
        updateBlockSelection();
        return;
    }
    if (!barberBlocksLoaded) {
        blockHourHint.textContent = 'No se pudieron consultar los bloqueos; vuelve a cargar el panel antes de seleccionar horas.';
        updateBlockSelection();
        return;
    }

    const schedule = barberSchedules.find((item) => Number(item.dia_semana) === weekday);
    if (!schedule) {
        blockHourHint.textContent = 'No tienes horario de trabajo configurado para este día.';
        updateBlockSelection();
        return;
    }

    const startOfShift = timeToMinutes(schedule.hora_inicio);
    const endOfShift = timeToMinutes(schedule.hora_fin);
    const slotLength = 60;
    let slotCount = 0;

    for (let start = startOfShift; start + slotLength <= endOfShift; start += slotLength) {
        slotCount += 1;
        const end = start + slotLength;
        const horaInicio = formatTime(start);
        const horaFin = formatTime(end);
        const slotStart = Date.parse(`${fecha}T${horaInicio}:00-05:00`);
        const slotEnd = Date.parse(`${fecha}T${horaFin}:00-05:00`);
        const isPast = slotStart <= Date.now();
        const hasBlock = barberBlocks.some((block) =>
            block.fecha === fecha &&
            timeToMinutes(block.hora_inicio) < end &&
            timeToMinutes(block.hora_fin) > start
        );
        const hasAppointment = barberAppointments.some((appointment) => {
            if (appointment.estado === 'CANCELADA' || !appointment.fecha_hora.startsWith(fecha)) {
                return false;
            }
            const appointmentStart = Date.parse(appointment.fecha_hora);
            const appointmentEnd = appointmentStart + Number(appointment.duracion_minutos) * 60000;
            return appointmentStart < slotEnd && appointmentEnd > slotStart;
        });

        const reason = isPast
            ? 'Hora pasada'
            : hasBlock
                ? 'Ya bloqueada'
                : hasAppointment
                    ? 'Cita agendada'
                    : '';
        const option = document.createElement('label');
        option.className = 'barber-hour-option';
        if (reason) {
            option.classList.add('is-unavailable');
        }

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.name = 'horas';
        checkbox.value = horaInicio;
        checkbox.disabled = Boolean(reason);
        checkbox.addEventListener('change', () => {
            option.classList.toggle('is-selected', checkbox.checked);
            updateBlockSelection();
        });

        const details = document.createElement('span');
        const range = document.createElement('strong');
        range.textContent = `${horaInicio} - ${horaFin}`;
        const status = document.createElement('small');
        status.textContent = reason || 'Disponible';
        details.append(range, status);
        option.append(checkbox, details);
        blockHourList.append(option);
    }

    blockHourHint.textContent = slotCount
        ? 'Selecciona una o más horas completas que quieras reservar para ti.'
        : 'No hay bloques completos de una hora dentro de tu horario para este día.';
    updateBlockSelection();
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
    barberSchedules = profile.horarios || [];
    barberAppointments = appointments;
    buildScheduleRows(barberSchedules);
    renderAppointments(barberAppointments);
    renderReviews(reviews);
    try {
        const blocks = await barberRequest('/bloqueos');
        if (!Array.isArray(blocks)) {
            throw new Error('El servidor devolvió una lista inválida.');
        }
        barberBlocks = blocks;
        barberBlocksLoaded = true;
        renderBlocks(blocks);
        renderHourlyOptions();
    } catch (error) {
        barberBlocksLoaded = false;
        renderBlockLoadError(error);
        renderHourlyOptions();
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

blockDateInput.min = currentDateInBogota();
blockDateInput.value = blockDateInput.min;
blockDateInput.addEventListener('change', renderHourlyOptions);
blockForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submitButton = blockForm.querySelector('[type="submit"]');
    const horas = Array.from(
        blockHourList.querySelectorAll('input[name="horas"]:checked')
    ).map((input) => input.value);
    if (!horas.length || !barberBlocksLoaded) {
        updateBlockSelection();
        return;
    }

    submitButton.disabled = true;
    try {
        const result = await barberRequest('/bloqueos', {
            method: 'POST',
            body: JSON.stringify({
                fecha: blockDateInput.value,
                horas
            })
        });
        await loadBarberData();
        setMessage(result.mensaje, 'success');
    } catch (error) {
        setMessage(error.message, 'error');
    } finally {
        updateBlockSelection();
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
        const start = row.querySelector(`[name="start-${day}"]`).value;
        const end = row.querySelector(`[name="end-${day}"]`).value;
        if (!start || !end || start >= end) {
            setMessage(`Revisa el horario del ${dayNames[day].toLowerCase()}: la hora Hasta debe ser posterior a Desde.`, 'error');
            row.open = true;
            return;
        }
        schedules.push({
            dia_semana: day,
            hora_inicio: start,
            hora_fin: end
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
    localStorage.removeItem(BARBER_TOKEN_KEY);
    localStorage.removeItem(BARBER_USER_KEY);
    window.location.href = 'index.html';
});

window.addEventListener('storage', (event) => {
    if (event.key === BARBER_TOKEN_KEY) {
        window.location.replace(event.newValue ? 'barbero.html' : 'index.html');
    }
});

const storedUser = getStoredUser();
if (!barberToken || Number(storedUser?.id_rol) !== 3) {
    window.location.replace('index.html');
} else {
    loadBarberData().catch((error) => setMessage(error.message, 'error'));
}
