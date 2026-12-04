ALTER TABLE servicios
    ADD COLUMN descripcion VARCHAR(500) NOT NULL DEFAULT '',
    ADD COLUMN activo TINYINT(1) NOT NULL DEFAULT 1;

ALTER TABLE empleados
    ADD COLUMN activo TINYINT(1) NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS contenido_sitio (
    clave VARCHAR(64) NOT NULL,
    valor TEXT NOT NULL,
    actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (clave)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;

INSERT IGNORE INTO contenido_sitio (clave, valor) VALUES
    ('mensaje_superior', 'Estar peludo está maluko'),
    ('hero_eyebrow', 'BARBERÍA · ESTILO PERSONAL'),
    ('hero_titulo', 'Corte limpio.'),
    ('hero_destacado', 'Estilo propio.'),
    ('hero_descripcion', 'Un buen corte cambia cómo te sientes. Encuentra tu estilo en Cuts Barber.'),
    ('servicios_eyebrow', 'CUIDADO Y ESTILO'),
    ('servicios_titulo', 'Servicios de barbería'),
    ('servicios_intro', 'Lo esencial para que tu estilo se vea y se sienta bien.'),
    ('equipo_eyebrow', 'EL EQUIPO'),
    ('equipo_titulo', 'Nuestros barberos'),
    ('equipo_intro', 'Conoce al equipo de Cuts Barber.'),
    ('barberia_eyebrow', 'CUTS BARBER'),
    ('barberia_titulo', 'Tu estilo, a tu manera.'),
    ('barberia_descripcion', 'Un espacio para renovar tu imagen, cuidar cada detalle y salir con un estilo que se sienta tuyo.');
