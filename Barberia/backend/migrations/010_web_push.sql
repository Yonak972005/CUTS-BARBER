ALTER TABLE citas
    ADD COLUMN recordatorio_push_enviado_en DATETIME NULL,
    ADD COLUMN recordatorio_push_intentado_en DATETIME NULL,
    ADD KEY idx_citas_push_recordatorio (estado, fecha_hora, recordatorio_push_enviado_en);

CREATE TABLE IF NOT EXISTS suscripciones_push (
    id_suscripcion INT NOT NULL AUTO_INCREMENT,
    id_usuario INT NOT NULL,
    endpoint TEXT NOT NULL,
    endpoint_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    p256dh VARCHAR(255) NOT NULL,
    auth_key VARCHAR(255) NOT NULL,
    creada_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizada_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id_suscripcion),
    UNIQUE KEY uq_suscripciones_push_endpoint (endpoint_hash),
    KEY idx_suscripciones_push_usuario (id_usuario),
    CONSTRAINT fk_suscripciones_push_usuario
        FOREIGN KEY (id_usuario) REFERENCES usuarios (id_usuario)
        ON DELETE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;
