CREATE TABLE IF NOT EXISTS bloqueos_horarios (
    id_bloqueo INT NOT NULL AUTO_INCREMENT,
    id_empleado INT NOT NULL,
    fecha DATE NOT NULL,
    hora_inicio TIME NOT NULL,
    hora_fin TIME NOT NULL,
    PRIMARY KEY (id_bloqueo),
    KEY idx_bloqueos_empleado_fecha (id_empleado, fecha),
    CONSTRAINT chk_bloqueos_horario CHECK (hora_inicio < hora_fin),
    CONSTRAINT fk_bloqueos_empleado
        FOREIGN KEY (id_empleado)
        REFERENCES empleados (id_empleado)
        ON DELETE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;
