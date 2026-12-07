ALTER TABLE usuarios
    ADD COLUMN ultimo_corte_en DATETIME NULL AFTER created_at;

ALTER TABLE citas
    ADD COLUMN recordatorio_email_enviado_en DATETIME NULL,
    ADD COLUMN recordatorio_email_intentado_en DATETIME NULL,
    ADD KEY idx_citas_recordatorio (estado, fecha_hora, recordatorio_email_enviado_en);

CREATE TABLE IF NOT EXISTS resenas (
    id_resena INT NOT NULL AUTO_INCREMENT,
    id_cita_origen BIGINT NOT NULL,
    id_usuario INT NULL,
    id_empleado INT NULL,
    id_servicio INT NULL,
    cliente_nombre VARCHAR(100) NOT NULL,
    barbero_nombre VARCHAR(100) NOT NULL,
    servicio_nombre VARCHAR(100) NOT NULL,
    fecha_corte DATETIME NOT NULL,
    calificacion TINYINT UNSIGNED NULL,
    comentario VARCHAR(1000) NULL,
    omitida TINYINT(1) NOT NULL DEFAULT 0,
    creada_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id_resena),
    UNIQUE KEY uq_resenas_cita_origen (id_cita_origen),
    KEY idx_resenas_cliente (id_usuario, calificacion),
    KEY idx_resenas_barbero (id_empleado, calificacion),
    CONSTRAINT fk_resenas_usuarios
        FOREIGN KEY (id_usuario) REFERENCES usuarios (id_usuario)
        ON DELETE SET NULL,
    CONSTRAINT fk_resenas_empleados
        FOREIGN KEY (id_empleado) REFERENCES empleados (id_empleado)
        ON DELETE SET NULL,
    CONSTRAINT fk_resenas_servicios
        FOREIGN KEY (id_servicio) REFERENCES servicios (id_servicio)
        ON DELETE SET NULL
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;

UPDATE usuarios u
SET ultimo_corte_en = (
    SELECT MAX(c.fecha_hora)
    FROM citas c
    WHERE c.id_usuario = u.id_usuario
        AND c.estado = 'COMPLETADA'
);
