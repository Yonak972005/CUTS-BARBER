ALTER TABLE citas
    ADD COLUMN id_empleado INT NULL AFTER id_usuario,
    ADD KEY fk_citas_empleados (id_empleado),
    ADD CONSTRAINT fk_citas_empleados
        FOREIGN KEY (id_empleado)
        REFERENCES empleados (id_empleado);
