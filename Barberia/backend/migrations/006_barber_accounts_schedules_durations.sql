ALTER TABLE empleados
    ADD COLUMN id_usuario INT NULL,
    ADD COLUMN foto_url VARCHAR(255) NULL,
    ADD UNIQUE KEY uq_empleados_id_usuario (id_usuario),
    ADD CONSTRAINT fk_empleados_usuario
        FOREIGN KEY (id_usuario)
        REFERENCES usuarios (id_usuario)
        ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS horarios_empleados (
    id_empleado INT NOT NULL,
    dia_semana TINYINT UNSIGNED NOT NULL,
    hora_inicio TIME NOT NULL,
    hora_fin TIME NOT NULL,
    PRIMARY KEY (id_empleado, dia_semana),
    CONSTRAINT chk_horarios_dia_semana CHECK (dia_semana BETWEEN 0 AND 6),
    CONSTRAINT fk_horarios_empleados
        FOREIGN KEY (id_empleado)
        REFERENCES empleados (id_empleado)
        ON DELETE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;

ALTER TABLE servicios
    ADD COLUMN duracion_minutos SMALLINT UNSIGNED NOT NULL DEFAULT 60;

ALTER TABLE citas
    ADD COLUMN duracion_minutos SMALLINT UNSIGNED NOT NULL DEFAULT 60,
    ADD KEY idx_citas_empleado_fecha_estado (id_empleado, fecha_hora, estado);

UPDATE citas c
INNER JOIN servicios s ON s.id_servicio = c.id_servicio
SET c.duracion_minutos = s.duracion_minutos;
