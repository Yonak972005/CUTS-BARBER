const ADMIN_API_URL = window.CUTS_BARBER_API_BASE_URL;
const ADMIN_TOKEN_KEY = 'cutsbarber.token';
const ADMIN_USER_KEY = 'cutsbarber.user';
const adminToken = localStorage.getItem(ADMIN_TOKEN_KEY);
const adminMessage = document.querySelector('#admin-message');
const adminSidebar = document.querySelector('.admin-sidebar');
const adminMenuToggle = document.querySelector('#admin-menu-toggle');
const adminData = {
    servicios: [],
    empleados: [],
    usuarios: [],
    citas: []
};

function setAdminMessage(message, state) {
    adminMessage.textContent = message;
    adminMessage.dataset.state = state || '';
    adminMessage.hidden = !message;
}

async function adminRequest(path, options) {
    const requestOptions = options || {};
    const headers = {
        Authorization: `Bearer ${adminToken}`,
        ...(requestOptions.body ? { 'Content-Type': 'application/json' } : {}),
        ...requestOptions.headers
    };

    let response;
    try {
        response = await fetch(`${ADMIN_API_URL}${path}`, {
            ...requestOptions,
            headers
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
        throw new Error(result.mensaje || 'No se pudo completar la operación.');
    }
    return result;
}

function makeCell(row, value) {
    const cell = document.createElement('td');
    cell.textContent = value === null || value === undefined ? '—' : String(value);
    row.append(cell);
    return cell;
}

function makeAction(label, action, options) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `admin-action-button${options?.danger ? ' danger' : ''}`;
    button.textContent = label;
    button.disabled = Boolean(options?.disabled);
    if (options?.title) {
        button.title = options.title;
    }
    button.addEventListener('click', action);
    return button;
}

function makeActionsCell(row, actions) {
    const cell = document.createElement('td');
    const wrapper = document.createElement('div');
    wrapper.className = 'admin-actions';
    actions.forEach((action) => wrapper.append(action));
    cell.append(wrapper);
    row.append(cell);
}

function makeStatus(value, active) {
    const status = document.createElement('span');
    status.className = `admin-status${active ? '' : ' inactive'}`;
    status.textContent = value;
    return status;
}

function fillTable(body, rows, emptyText, renderRow) {
    body.replaceChildren();
    if (!rows.length) {
        const row = document.createElement('tr');
        const cell = document.createElement('td');
        cell.colSpan = body.closest('table').querySelectorAll('thead th').length;
        cell.textContent = emptyText;
        row.append(cell);
        body.append(row);
        return;
    }
    const headers = body.closest('table').querySelectorAll('thead th');
    rows.forEach((item) => {
        const row = document.createElement('tr');
        renderRow(row, item);
        Array.from(row.cells).forEach((cell, index) => {
            if (headers[index]) {
                cell.dataset.label = headers[index].textContent.trim();
            }
        });
        body.append(row);
    });
}

function formatPrice(value) {
    return new Intl.NumberFormat('es-CO', {
        style: 'currency',
        currency: 'COP',
        maximumFractionDigits: 0
    }).format(Number(value));
}

function formatServiceDuration(durationMinutes) {
    const hours = Number(durationMinutes) / 60;
    return `${new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 }).format(hours)} h`;
}

function formatDate(value, forInput) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return '';
    }
    const parts = {};
    new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Bogota',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
    }).formatToParts(date).forEach((part) => {
        parts[part.type] = part.value;
    });
    if (forInput) {
        return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
    }
    return date.toLocaleString('es-CO', {
        timeZone: 'America/Bogota',
        dateStyle: 'medium',
        timeStyle: 'short'
    });
}

function renderAppointments() {
    const appointments = [...adminData.citas].sort(
        (a, b) => new Date(a.fecha_hora) - new Date(b.fecha_hora)
    );

    fillTable(
        document.querySelector('#appointments-table'),
        appointments,
        'No hay citas registradas.',
        (row, appointment) => {
            makeCell(row, appointment.cliente);
            makeCell(row, appointment.servicio);
            makeCell(row, appointment.barbero || 'Sin asignar');
            makeCell(row, formatDate(appointment.fecha_hora));
            const state = document.createElement('td');
            state.append(makeStatus(appointment.estado, appointment.estado !== 'CANCELADA'));
            row.append(state);
            makeActionsCell(row, [
                makeAction('Editar', () => editAppointment(appointment)),
                makeAction('Eliminar', () => deleteAppointment(appointment), { danger: true })
            ]);
        }
    );

    const upcoming = appointments
        .filter((appointment) => appointment.estado !== 'CANCELADA')
        .slice(0, 5);
    fillTable(
        document.querySelector('#overview-appointments'),
        upcoming,
        'No hay citas próximas.',
        (row, appointment) => {
            makeCell(row, appointment.cliente);
            makeCell(row, appointment.servicio);
            makeCell(row, appointment.barbero || 'Sin asignar');
            makeCell(row, formatDate(appointment.fecha_hora));
            const state = document.createElement('td');
            state.append(makeStatus(appointment.estado, true));
            row.append(state);
        }
    );
}

function renderServices() {
    fillTable(
        document.querySelector('#services-table'),
        adminData.servicios,
        'No hay servicios registrados.',
        (row, service) => {
            makeCell(row, service.nombre);
            makeCell(row, formatPrice(service.precio));
            makeCell(row, formatServiceDuration(service.duracion_minutos));
            makeCell(row, service.descripcion || '—');
            const state = document.createElement('td');
            state.append(makeStatus(Number(service.activo) ? 'Activo' : 'Archivado', Number(service.activo) === 1));
            row.append(state);
            makeActionsCell(row, [
                makeAction('Editar', () => editService(service)),
                makeAction(
                    Number(service.activo) ? 'Archivar' : 'Activar',
                    () => setRecordState('servicios', service.id_servicio, 'activo', !Number(service.activo)),
                    { danger: Number(service.activo) === 1 }
                ),
                makeAction('Eliminar', () => deleteService(service), { danger: true })
            ]);
        }
    );
}

function renderEmployees() {
    fillTable(
        document.querySelector('#employees-table'),
        adminData.empleados,
        'No hay barberos registrados.',
        (row, employee) => {
            const photoCell = document.createElement('td');
            if (employee.foto_url) {
                const photo = document.createElement('img');
                photo.className = 'admin-employee-photo';
                photo.src = new URL(employee.foto_url, ADMIN_API_URL).href;
                photo.alt = `Foto de ${employee.nombre}`;
                photoCell.append(photo);
            } else {
                photoCell.textContent = 'Sin foto';
            }
            row.append(photoCell);
            makeCell(row, employee.nombre);
            makeCell(row, employee.correo_acceso || 'Sin cuenta');
            makeCell(row, employee.servicios.length ? employee.servicios.join(', ') : 'Sin servicios asignados');
            const state = document.createElement('td');
            const active = Number(employee.activo) === 1;
            const blocked = Number(employee.suspendido_por_admin) === 1;
            const accountDisabled = employee.id_usuario && Number(employee.estado_cuenta) !== 1;
            const stateLabel = blocked
                ? 'Bloqueado'
                : !active ? 'Desactivado' : accountDisabled ? 'Cuenta desactivada' : 'Activo';
            state.append(makeStatus(stateLabel, active && !blocked && !accountDisabled));
            row.append(state);
            makeActionsCell(row, [
                makeAction('Editar', () => editEmployee(employee)),
                makeAction(
                    active ? 'Desactivar' : 'Activar',
                    () => setRecordState('empleados', employee.id_empleado, 'activo', !active),
                    {
                        danger: active,
                        disabled: !active && blocked,
                        title: !active && blocked ? 'Primero desbloquea la cuenta del barbero.' : ''
                    }
                ),
                makeAction(
                    blocked ? 'Desbloquear' : 'Bloquear',
                    () => setEmployeeBlocked(employee, !blocked),
                    {
                        danger: !blocked,
                        disabled: !employee.id_usuario,
                        title: employee.id_usuario ? '' : 'Este barbero no tiene una cuenta de acceso.'
                    }
                ),
                makeAction('Eliminar', () => deleteEmployee(employee), { danger: true })
            ]);
        }
    );
}

function renderCustomers() {
    const customers = adminData.usuarios.filter((user) => user.rol === 'CLIENTE');
    fillTable(
        document.querySelector('#customers-table'),
        customers,
        'No hay clientes registrados.',
        (row, customer) => {
            makeCell(row, customer.nombre);
            makeCell(row, customer.email);
            makeCell(row, customer.telefono);
            makeCell(row, customer.ultimo_corte ? formatDate(customer.ultimo_corte) : 'Sin cortes registrados');
            const active = Number(customer.estado) === 1;
            const suspendedByAdmin = Number(customer.suspendido_por_admin) === 1;
            const state = document.createElement('td');
            const stateLabel = active
                ? 'Activo'
                : suspendedByAdmin ? 'Bloqueado' : 'Desactivado';
            state.append(makeStatus(stateLabel, active));
            row.append(state);
            makeActionsCell(row, [
                makeAction('Editar', () => editCustomer(customer)),
                makeAction(
                    active ? 'Desactivar' : 'Activar',
                    () => setCustomerStatus(customer, active ? 0 : 1, 0),
                    {
                        danger: active,
                        disabled: suspendedByAdmin,
                        title: suspendedByAdmin ? 'Primero desbloquea esta cuenta.' : ''
                    }
                ),
                makeAction(
                    suspendedByAdmin ? 'Desbloquear' : 'Bloquear',
                    () => setCustomerStatus(customer, 0, suspendedByAdmin ? 0 : 1),
                    { danger: !suspendedByAdmin }
                ),
                makeAction('Eliminar', () => deleteCustomer(customer), { danger: true })
            ]);
        }
    );
}

function renderDashboard() {
    document.querySelector('#stat-services').textContent =
        adminData.servicios.filter((service) => Number(service.activo) === 1).length;
    document.querySelector('#stat-employees').textContent =
        adminData.empleados.filter((employee) => Number(employee.activo) === 1).length;
    document.querySelector('#stat-customers').textContent =
        adminData.usuarios.filter((user) => user.rol === 'CLIENTE' && Number(user.estado) === 1).length;
    document.querySelector('#stat-appointments').textContent =
        adminData.citas.filter((appointment) => appointment.estado === 'PENDIENTE').length;
}

function renderReviews(data) {
    const averageValue = data.resumen?.promedio;
    const average = averageValue === null || averageValue === undefined
        ? Number.NaN
        : Number(averageValue);
    document.querySelector('#review-average').textContent =
        Number.isFinite(average) ? `${average.toFixed(2)} / 5` : '—';
    document.querySelector('#review-count').textContent =
        Number(data.resumen?.cantidad || 0);

    fillTable(
        document.querySelector('#reviews-table'),
        data.resenas,
        'Todavía no hay calificaciones.',
        (row, review) => {
            makeCell(row, review.cliente_nombre);
            makeCell(row, review.barbero_nombre);
            makeCell(row, review.servicio_nombre);
            makeCell(row, formatDate(review.fecha_corte));
            const stars = makeCell(
                row,
                `${'★'.repeat(Number(review.calificacion))}${'☆'.repeat(5 - Number(review.calificacion))} (${review.calificacion}/5)`
            );
            stars.className = 'review-stars';
            makeCell(row, review.comentario || 'Sin comentario');
            makeActionsCell(row, [
                makeAction('Eliminar', () => deleteReview(review), { danger: true })
            ]);
        }
    );
}

async function deleteReview(review) {
    if (!window.confirm(`¿Eliminar permanentemente la reseña de ${review.cliente_nombre}? Esta acción no se puede deshacer.`)) {
        return;
    }

    try {
        const result = await adminRequest(`/resenas/${review.id_resena}`, { method: 'DELETE' });
        setAdminMessage(result.mensaje, 'success');
        try {
            renderReviews(await adminRequest('/resenas/admin'));
        } catch (error) {
            setAdminMessage(`${result.mensaje} La lista no se pudo actualizar: ${error.message}`, 'error');
        }
    } catch (error) {
        setAdminMessage(error.message, 'error');
    }
}

function populateAppointmentOptions() {
    const form = document.querySelector('#appointment-form');
    const customerSelect = form.elements.id_usuario;
    const serviceSelect = form.elements.id_servicio;
    const employeeSelect = form.elements.id_empleado;
    customerSelect.replaceChildren();
    serviceSelect.replaceChildren();
    employeeSelect.replaceChildren();

    const emptyCustomer = document.createElement('option');
    emptyCustomer.value = '';
    emptyCustomer.textContent = 'Selecciona un cliente';
    customerSelect.append(emptyCustomer);
    adminData.usuarios
        .filter((user) => user.rol === 'CLIENTE' && Number(user.estado) === 1)
        .forEach((user) => {
            const option = document.createElement('option');
            option.value = user.id_usuario;
            option.textContent = user.nombre;
            customerSelect.append(option);
        });

    const emptyService = document.createElement('option');
    emptyService.value = '';
    emptyService.textContent = 'Selecciona un servicio';
    serviceSelect.append(emptyService);
    adminData.servicios
        .filter((service) => Number(service.activo) === 1)
        .forEach((service) => {
            const option = document.createElement('option');
            option.value = service.id_servicio;
            option.textContent = `${service.nombre} — ${formatPrice(service.precio)}`;
            serviceSelect.append(option);
        });

    populateAppointmentEmployeeOptions('', '');
}

function populateEmployeeServiceOptions() {
    const options = document.querySelector('#employee-services-options');
    options.replaceChildren();
    const services = adminData.servicios
        .filter((service) => Number(service.activo) === 1)
    if (services.length === 0) {
        const emptyMessage = document.createElement('span');
        emptyMessage.className = 'admin-help';
        emptyMessage.textContent = 'No hay servicios activos disponibles.';
        options.append(emptyMessage);
        return;
    }

    services.forEach((service) => {
        const label = document.createElement('label');
        label.className = 'admin-checkbox-option';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.name = 'id_servicios';
        checkbox.value = service.id_servicio;
        const name = document.createElement('span');
        name.textContent = service.nombre;
        label.append(checkbox, name);
        options.append(label);
    });
}

function populateAppointmentEmployeeOptions(serviceId, selectedEmployeeId) {
    const select = document.querySelector('#appointment-form').elements.id_empleado;
    select.replaceChildren();

    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = serviceId ? 'Selecciona un barbero' : 'Primero selecciona un servicio';
    select.append(placeholder);

    const eligibleEmployees = adminData.empleados.filter((employee) =>
        Number(employee.activo) === 1 &&
        employee.id_servicios.some((id) => Number(id) === Number(serviceId))
    );
    eligibleEmployees.forEach((employee) => {
        const option = document.createElement('option');
        option.value = employee.id_empleado;
        option.textContent = employee.nombre;
        select.append(option);
    });

    select.disabled = !serviceId || eligibleEmployees.length === 0;
    if (serviceId && eligibleEmployees.length === 0) {
        placeholder.textContent = 'No hay barberos asignados a este servicio';
    }
    if (selectedEmployeeId) {
        select.value = String(selectedEmployeeId);
    }
}

function renderAdminData() {
    renderDashboard();
    renderAppointments();
    renderServices();
    renderEmployees();
    renderCustomers();
    populateAppointmentOptions();
    populateEmployeeServiceOptions();
}

async function loadAdminData() {
    const data = await adminRequest('/admin');
    Object.assign(adminData, data);
    renderAdminData();
}

function showEditor(form, title, values) {
    form.reset();
    form.dataset.recordId = values?.id || '';
    form.querySelector('h3').textContent = title;
    if (values) {
        Object.entries(values).forEach(([key, value]) => {
            const control = form.elements[key];
            if (key === 'id_servicios' && Array.isArray(value)) {
                const selectedValues = new Set(value.map(String));
                form.querySelectorAll('input[name="id_servicios"]').forEach((checkbox) => {
                    checkbox.checked = selectedValues.has(checkbox.value);
                });
            } else if (control) {
                control.value = value;
            }
        });
    }
    form.hidden = false;
    form.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function hideEditor(form) {
    form.hidden = true;
    form.reset();
    form.dataset.recordId = '';
}

function editService(service) {
    showEditor(document.querySelector('#service-form'), 'Editar servicio', {
        id: service.id_servicio,
        nombre: service.nombre,
        precio: service.precio,
        duracion_horas: (Number(service.duracion_minutos) / 60).toFixed(2),
        descripcion: service.descripcion
    });
}

function editEmployee(employee) {
    showEditor(document.querySelector('#employee-form'), 'Editar barbero', {
        id: employee.id_empleado,
        nombre: employee.nombre,
        email: employee.correo_acceso || '',
        id_servicios: employee.id_servicios
    });
    const form = document.querySelector('#employee-form');
    form.elements.password.required = !employee.id_usuario;
    form.elements.password.value = '';
}

function editCustomer(customer) {
    const form = document.querySelector('#customer-form');
    showEditor(form, 'Editar cliente', {
        id: customer.id_usuario,
        nombre: customer.nombre,
        email: customer.email,
        telefono: customer.telefono
    });
    form.elements.password.required = false;
    form.elements.password.value = '';
    document.querySelector('#customer-password-label').hidden = true;
    document.querySelector('#customer-password-help').hidden = false;
}

function editAppointment(appointment) {
    populateAppointmentOptions();
    const form = document.querySelector('#appointment-form');
    showEditor(form, 'Editar cita', {
        id: appointment.id_cita,
        id_usuario: appointment.id_usuario,
        id_servicio: appointment.id_servicio,
        fecha_hora: formatDate(appointment.fecha_hora, true),
        estado: appointment.estado
    });
    populateAppointmentEmployeeOptions(appointment.id_servicio, appointment.id_empleado);
}

async function saveRecord(form, path, method, body) {
    const result = await adminRequest(path, {
        method,
        body: JSON.stringify(body)
    });
    hideEditor(form);
    await loadAdminData();
    setAdminMessage('Cambios guardados correctamente.', 'success');
    return result;
}

async function uploadEmployeePhoto(employeeId, image) {
    let response;
    try {
        response = await fetch(`${ADMIN_API_URL}/admin/empleados/${employeeId}/foto`, {
            method: 'PUT',
            headers: {
                Authorization: `Bearer ${adminToken}`,
                'Content-Type': image.type
            },
            body: image
        });
    } catch {
        throw new Error('No se pudo conectar para subir la foto del barbero.');
    }

    let result;
    try {
        result = await response.json();
    } catch {
        throw new Error('El servidor devolvió una respuesta inválida al subir la foto.');
    }
    if (!response.ok) {
        throw new Error(result.mensaje || 'No se pudo subir la foto del barbero.');
    }
    return result;
}

async function setRecordState(resource, id, field, value) {
    const label = resource === 'servicios' ? 'servicio' : 'barbero';
    const action = value ? 'activar' : resource === 'servicios' ? 'archivar' : 'desactivar';
    if (!window.confirm(`¿Confirmas ${action} este ${label}?`)) {
        return;
    }

    try {
        await adminRequest(`/admin/${resource}/${id}/estado`, {
            method: 'PATCH',
            body: JSON.stringify({ [field]: value })
        });
        await loadAdminData();
        setAdminMessage('Estado actualizado correctamente.', 'success');
    } catch (error) {
        setAdminMessage(error.message, 'error');
    }
}

async function deleteService(service) {
    if (!window.confirm(
        `¿Eliminar permanentemente el servicio ${service.nombre}? No se puede eliminar si tiene citas registradas; en ese caso, archívalo para conservar el historial.`
    )) {
        return;
    }

    try {
        const result = await adminRequest(`/admin/servicios/${service.id_servicio}`, {
            method: 'DELETE'
        });
        await loadAdminData();
        setAdminMessage(result.mensaje, 'success');
    } catch (error) {
        setAdminMessage(error.message, 'error');
    }
}

async function setCustomerStatus(customer, estado, suspendidoPorAdmin) {
    const action = suspendidoPorAdmin
        ? 'bloquear'
        : estado ? 'activar' : 'desactivar';
    if (!window.confirm(`¿Confirmas ${action} al cliente ${customer.nombre}?`)) {
        return;
    }
    const enteringInactiveState = !estado && (
        Number(customer.estado) === 1 ||
        (Number(suspendidoPorAdmin) === 1 &&
            Number(customer.suspendido_por_admin) !== 1)
    );
    const motivo = enteringInactiveState && window.confirm(
        '¿La medida es por inactividad? Si aceptas, se enviará un aviso al correo del cliente; si no, se aplicará sin enviar correo.'
    ) ? 'INACTIVIDAD' : 'OTRO';

    try {
        const result = await adminRequest(`/admin/usuarios/${customer.id_usuario}/estado`, {
            method: 'PATCH',
            body: JSON.stringify({
                estado,
                suspendido_por_admin: suspendidoPorAdmin,
                motivo
            })
        });
        await loadAdminData();
        setAdminMessage(result.mensaje, 'success');
    } catch (error) {
        setAdminMessage(error.message, 'error');
    }
}

async function setEmployeeBlocked(employee, bloqueado) {
    const action = bloqueado ? 'bloquear' : 'desbloquear';
    if (!window.confirm(`¿Confirmas ${action} la cuenta de ${employee.nombre}?`)) {
        return;
    }

    try {
        await adminRequest(`/admin/empleados/${employee.id_empleado}/bloqueo`, {
            method: 'PATCH',
            body: JSON.stringify({ bloqueado })
        });
        await loadAdminData();
        setAdminMessage('Estado de la cuenta del barbero actualizado correctamente.', 'success');
    } catch (error) {
        setAdminMessage(error.message, 'error');
    }
}

async function deleteCustomer(customer) {
    if (!window.confirm(`¿Eliminar permanentemente al cliente ${customer.nombre}? Solo se puede eliminar si no tiene citas registradas.`)) {
        return;
    }

    try {
        const result = await adminRequest(`/admin/usuarios/${customer.id_usuario}`, {
            method: 'DELETE'
        });
        await loadAdminData();
        setAdminMessage(result.mensaje, 'success');
    } catch (error) {
        setAdminMessage(error.message, 'error');
    }
}

async function deleteAppointment(appointment) {
    if (!window.confirm(`¿Eliminar permanentemente la cita de ${appointment.cliente}? Esta acción no se puede deshacer.`)) {
        return;
    }
    try {
        const result = await adminRequest(`/admin/citas/${appointment.id_cita}`, { method: 'DELETE' });
        await loadAdminData();
        setAdminMessage(result.mensaje, 'success');
    } catch (error) {
        setAdminMessage(error.message, 'error');
    }
}

async function deleteEmployee(employee) {
    if (!window.confirm(`¿Eliminar permanentemente a ${employee.nombre}? Esta acción no se puede deshacer.`)) {
        return;
    }

    try {
        const result = await adminRequest(`/admin/empleados/${employee.id_empleado}`, {
            method: 'DELETE'
        });
        await loadAdminData();
        setAdminMessage(result.mensaje, 'success');
    } catch (error) {
        setAdminMessage(error.message, 'error');
    }
}

adminMenuToggle.addEventListener('click', () => {
    const isOpen = adminSidebar.classList.toggle('is-menu-open');
    adminMenuToggle.setAttribute('aria-expanded', String(isOpen));
});

document.querySelectorAll('[data-admin-view]').forEach((button) => {
    button.addEventListener('click', async () => {
        adminSidebar.classList.remove('is-menu-open');
        adminMenuToggle.setAttribute('aria-expanded', 'false');
        document.querySelectorAll('[data-admin-view]').forEach((item) => item.classList.remove('active'));
        button.classList.add('active');
        const selectedView = button.dataset.adminView;
        document.querySelectorAll('[data-admin-panel]').forEach((panel) => {
            panel.hidden = panel.dataset.adminPanel !== selectedView;
        });
        document.querySelector('#admin-page-title').textContent = button.textContent;

        if (selectedView === 'contenido') {
            try {
                const content = await adminRequest('/contenido');
                const form = document.querySelector('#content-form');
                Object.entries(content).forEach(([key, value]) => {
                    if (form.elements[key]) {
                        form.elements[key].value = value;
                    }
                });
            } catch (error) {
                setAdminMessage(error.message, 'error');
            }
        } else if (selectedView === 'resenas') {
            try {
                renderReviews(await adminRequest('/resenas/admin'));
            } catch (error) {
                setAdminMessage(error.message, 'error');
            }
        }
    });
});

document.querySelectorAll('[data-new-record]').forEach((button) => {
    button.addEventListener('click', () => {
        const type = button.dataset.newRecord;
        if (type === 'servicios') {
            showEditor(document.querySelector('#service-form'), 'Nuevo servicio');
        } else if (type === 'empleados') {
            const form = document.querySelector('#employee-form');
            form.elements.email.required = true;
            form.elements.password.required = true;
            showEditor(form, 'Nuevo barbero');
        } else if (type === 'usuarios') {
            const form = document.querySelector('#customer-form');
            form.elements.password.required = true;
            document.querySelector('#customer-password-label').hidden = false;
            document.querySelector('#customer-password-help').hidden = true;
            showEditor(form, 'Nuevo cliente');
        } else {
            populateAppointmentOptions();
            showEditor(document.querySelector('#appointment-form'), 'Nueva cita', {
                estado: 'PENDIENTE'
            });
        }
    });
});

document.querySelectorAll('[data-cancel-editor]').forEach((button) => {
    button.addEventListener('click', () => {
        const form = document.getElementById(button.dataset.cancelEditor);
        hideEditor(form);
    });
});

document.querySelector('#service-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    values.duracion_minutos = Math.round(Number(values.duracion_horas) * 60);
    delete values.duracion_horas;
    const id = form.dataset.recordId;
    try {
        await saveRecord(form, `/admin/servicios${id ? `/${id}` : ''}`, id ? 'PUT' : 'POST', values);
    } catch (error) {
        setAdminMessage(error.message, 'error');
    }
});

document.querySelector('#employee-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const photo = formData.get('foto');
    const values = {
        nombre: formData.get('nombre'),
        email: formData.get('email'),
        password: formData.get('password'),
        id_servicios: formData.getAll('id_servicios')
    };
    const id = form.dataset.recordId;
    try {
        const result = await saveRecord(
            form,
            `/admin/empleados${id ? `/${id}` : ''}`,
            id ? 'PUT' : 'POST',
            values
        );
        if (photo instanceof File && photo.size > 0) {
            const employeeId = id || result.id;
            const uploaded = await uploadEmployeePhoto(employeeId, photo);
            await loadAdminData();
            setAdminMessage(uploaded.mensaje, 'success');
        }
    } catch (error) {
        setAdminMessage(error.message, 'error');
    }
});

document.querySelector('#customer-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    const id = form.dataset.recordId;
    if (id) {
        delete values.password;
    }
    try {
        await saveRecord(form, `/admin/usuarios${id ? `/${id}` : ''}`, id ? 'PUT' : 'POST', values);
        document.querySelector('#customer-password-label').hidden = false;
        document.querySelector('#customer-password-help').hidden = true;
        form.elements.password.required = true;
    } catch (error) {
        setAdminMessage(error.message, 'error');
    }
});

document.querySelector('#appointment-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    const id = form.dataset.recordId;
    try {
        await saveRecord(form, `/admin/citas${id ? `/${id}` : ''}`, id ? 'PUT' : 'POST', values);
    } catch (error) {
        setAdminMessage(error.message, 'error');
    }
});

document.querySelector('#appointment-form').elements.id_servicio.addEventListener('change', (event) => {
    populateAppointmentEmployeeOptions(event.currentTarget.value, '');
});

document.querySelector('#content-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
        const result = await adminRequest('/contenido', {
            method: 'PUT',
            body: JSON.stringify(values)
        });
        setAdminMessage(result.mensaje, 'success');
    } catch (error) {
        setAdminMessage(error.message, 'error');
    }
});

document.querySelector('#admin-logout').addEventListener('click', () => {
    localStorage.removeItem(ADMIN_TOKEN_KEY);
    localStorage.removeItem(ADMIN_USER_KEY);
    window.location.href = 'index.html';
});

window.addEventListener('storage', (event) => {
    if (event.key === ADMIN_TOKEN_KEY) {
        window.location.replace(event.newValue ? 'e9c41b7a4d2f.html' : 'index.html');
    }
});

if (!adminToken) {
    window.location.replace('index.html');
} else {
    try {
        const user = JSON.parse(localStorage.getItem(ADMIN_USER_KEY) || 'null');
        if (!user || ![1, 2].includes(Number(user.id_rol))) {
            window.location.replace('index.html');
        } else {
            document.querySelector('#admin-user-name').textContent = user.nombre;
            loadAdminData().catch((error) => setAdminMessage(error.message, 'error'));
        }
    } catch (error) {
        console.error('No se pudieron leer los datos del usuario administrador:', error);
        window.location.replace('index.html');
    }
}
