ALTER TABLE usuarios
    ADD COLUMN suspendido_por_admin TINYINT(1) NOT NULL DEFAULT 0 AFTER estado;

UPDATE usuarios
SET suspendido_por_admin = 1
WHERE estado = 0;
