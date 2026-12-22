-- Adaptacion para TiDB Cloud Starter a partir del dump original.
-- Incluye estructura y datos de las 12 tablas.
-- Ejecutar en barberia_db vacia; no usar para sobrescribir datos existentes.

CREATE DATABASE IF NOT EXISTS `barberia_db` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE `barberia_db`;
-- MySQL dump 10.13  Distrib 8.0.46, for Win64 (x86_64)
--
-- Host: localhost    Database: barberia_db
-- ------------------------------------------------------
-- Server version	26.7.0

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- GTID state at the beginning of the backup 
--


--

SET NAMES utf8mb4;
USE `barberia_db`;
SET FOREIGN_KEY_CHECKS = 0;

-- Table structure for table `roles`
--

DROP TABLE IF EXISTS `roles`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `roles` (
  `id_rol` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(50) NOT NULL,
  `description` varchar(150) DEFAULT NULL,
  PRIMARY KEY (`id_rol`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--

-- Table structure for table `usuarios`
--

DROP TABLE IF EXISTS `usuarios`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `usuarios` (
  `id_usuario` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `telefono` varchar(20) DEFAULT NULL,
  `email` varchar(150) DEFAULT NULL,
  `password_hash` varchar(255) NOT NULL,
  `estado` tinyint NOT NULL DEFAULT '1',
  `suspendido_por_admin` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `ultimo_corte_en` datetime DEFAULT NULL,
  `id_rol` int NOT NULL,
  PRIMARY KEY (`id_usuario`),
  UNIQUE KEY `telefono_UNIQUE` (`telefono`),
  UNIQUE KEY `email_UNIQUE` (`email`),
  KEY `fk_usuarios_roles_idx` (`id_rol`),
  CONSTRAINT `fk_usuarios_roles` FOREIGN KEY (`id_rol`) REFERENCES `roles` (`id_rol`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--

-- Table structure for table `servicios`
--

DROP TABLE IF EXISTS `servicios`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `servicios` (
  `id_servicio` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `precio` decimal(10,2) NOT NULL,
  `descripcion` varchar(500) NOT NULL DEFAULT '',
  `activo` tinyint(1) NOT NULL DEFAULT '1',
  `duracion_minutos` smallint unsigned NOT NULL DEFAULT '60',
  PRIMARY KEY (`id_servicio`)
) ENGINE=InnoDB AUTO_INCREMENT=13 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--

-- Table structure for table `empleados`
--

DROP TABLE IF EXISTS `empleados`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `empleados` (
  `id_empleado` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `descripcion` varchar(500) DEFAULT NULL,
  `activo` tinyint(1) NOT NULL DEFAULT '1',
  `id_usuario` int DEFAULT NULL,
  `foto_url` varchar(255) DEFAULT NULL,
  `foto_public_id` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id_empleado`),
  UNIQUE KEY `uq_empleados_id_usuario` (`id_usuario`),
  CONSTRAINT `fk_empleados_usuario` FOREIGN KEY (`id_usuario`) REFERENCES `usuarios` (`id_usuario`) ON DELETE SET NULL
) ENGINE=InnoDB AUTO_INCREMENT=13 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--

-- Table structure for table `citas`
--

DROP TABLE IF EXISTS `citas`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `citas` (
  `id_cita` int NOT NULL AUTO_INCREMENT,
  `id_usuario` int NOT NULL,
  `id_empleado` int DEFAULT NULL,
  `id_servicio` int NOT NULL,
  `fecha_hora` datetime NOT NULL,
  `estado` varchar(20) NOT NULL DEFAULT 'PENDIENTE',
  `duracion_minutos` smallint unsigned NOT NULL DEFAULT '60',
  `recordatorio_email_enviado_en` datetime DEFAULT NULL,
  `recordatorio_email_intentado_en` datetime DEFAULT NULL,
  `recordatorio_push_enviado_en` datetime DEFAULT NULL,
  `recordatorio_push_intentado_en` datetime DEFAULT NULL,
  PRIMARY KEY (`id_cita`),
  KEY `fk_citas_usuarios` (`id_usuario`),
  KEY `fk_citas_servicios` (`id_servicio`),
  KEY `fk_citas_empleados` (`id_empleado`),
  KEY `idx_citas_empleado_fecha_estado` (`id_empleado`,`fecha_hora`,`estado`),
  KEY `idx_citas_recordatorio` (`estado`,`fecha_hora`,`recordatorio_email_enviado_en`),
  KEY `idx_citas_push_recordatorio` (`estado`,`fecha_hora`,`recordatorio_push_enviado_en`),
  CONSTRAINT `fk_citas_empleados` FOREIGN KEY (`id_empleado`) REFERENCES `empleados` (`id_empleado`),
  CONSTRAINT `fk_citas_servicios` FOREIGN KEY (`id_servicio`) REFERENCES `servicios` (`id_servicio`),
  CONSTRAINT `fk_citas_usuarios` FOREIGN KEY (`id_usuario`) REFERENCES `usuarios` (`id_usuario`)
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--

-- Table structure for table `empleado_servicios`
--

DROP TABLE IF EXISTS `empleado_servicios`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `empleado_servicios` (
  `id_empleado` int NOT NULL,
  `id_servicio` int NOT NULL,
  PRIMARY KEY (`id_empleado`,`id_servicio`),
  KEY `fk_empleado_servicios_servicio` (`id_servicio`),
  CONSTRAINT `fk_empleado_servicios_empleado` FOREIGN KEY (`id_empleado`) REFERENCES `empleados` (`id_empleado`),
  CONSTRAINT `fk_empleado_servicios_servicio` FOREIGN KEY (`id_servicio`) REFERENCES `servicios` (`id_servicio`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--

-- Table structure for table `horarios_empleados`
--

DROP TABLE IF EXISTS `horarios_empleados`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `horarios_empleados` (
  `id_empleado` int NOT NULL,
  `dia_semana` tinyint unsigned NOT NULL,
  `hora_inicio` time NOT NULL,
  `hora_fin` time NOT NULL,
  PRIMARY KEY (`id_empleado`,`dia_semana`),
  CONSTRAINT `fk_horarios_empleados` FOREIGN KEY (`id_empleado`) REFERENCES `empleados` (`id_empleado`) ON DELETE CASCADE,
  CONSTRAINT `chk_horarios_dia_semana` CHECK ((`dia_semana` between 0 and 6))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--

-- Table structure for table `account_reactivation_tokens`
--

DROP TABLE IF EXISTS `account_reactivation_tokens`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `account_reactivation_tokens` (
  `id_usuario` int NOT NULL,
  `token_hash` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `expires_at` datetime NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_usuario`),
  UNIQUE KEY `uq_account_reactivation_tokens_hash` (`token_hash`),
  KEY `idx_account_reactivation_tokens_expires_at` (`expires_at`),
  CONSTRAINT `fk_account_reactivation_tokens_usuario` FOREIGN KEY (`id_usuario`) REFERENCES `usuarios` (`id_usuario`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--

-- Table structure for table `password_reset_tokens`
--

DROP TABLE IF EXISTS `password_reset_tokens`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `password_reset_tokens` (
  `id_usuario` int NOT NULL,
  `token_hash` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `expires_at` datetime NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_usuario`),
  UNIQUE KEY `uq_password_reset_tokens_hash` (`token_hash`),
  KEY `idx_password_reset_tokens_expires_at` (`expires_at`),
  CONSTRAINT `fk_password_reset_tokens_usuario` FOREIGN KEY (`id_usuario`) REFERENCES `usuarios` (`id_usuario`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--

-- Table structure for table `resenas`
--

DROP TABLE IF EXISTS `resenas`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `resenas` (
  `id_resena` int NOT NULL AUTO_INCREMENT,
  `id_cita_origen` bigint NOT NULL,
  `id_usuario` int DEFAULT NULL,
  `id_empleado` int DEFAULT NULL,
  `id_servicio` int DEFAULT NULL,
  `cliente_nombre` varchar(100) NOT NULL,
  `barbero_nombre` varchar(100) NOT NULL,
  `servicio_nombre` varchar(100) NOT NULL,
  `fecha_corte` datetime NOT NULL,
  `calificacion` tinyint unsigned DEFAULT NULL,
  `comentario` varchar(1000) DEFAULT NULL,
  `omitida` tinyint(1) NOT NULL DEFAULT '0',
  `creada_en` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_resena`),
  UNIQUE KEY `uq_resenas_cita_origen` (`id_cita_origen`),
  KEY `idx_resenas_cliente` (`id_usuario`,`calificacion`),
  KEY `idx_resenas_barbero` (`id_empleado`,`calificacion`),
  KEY `fk_resenas_servicios` (`id_servicio`),
  CONSTRAINT `fk_resenas_empleados` FOREIGN KEY (`id_empleado`) REFERENCES `empleados` (`id_empleado`) ON DELETE SET NULL,
  CONSTRAINT `fk_resenas_servicios` FOREIGN KEY (`id_servicio`) REFERENCES `servicios` (`id_servicio`) ON DELETE SET NULL,
  CONSTRAINT `fk_resenas_usuarios` FOREIGN KEY (`id_usuario`) REFERENCES `usuarios` (`id_usuario`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--

-- Table structure for table `suscripciones_push`
--

DROP TABLE IF EXISTS `suscripciones_push`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `suscripciones_push` (
  `id_suscripcion` int NOT NULL AUTO_INCREMENT,
  `id_usuario` int NOT NULL,
  `endpoint` text NOT NULL,
  `endpoint_hash` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `p256dh` varchar(255) NOT NULL,
  `auth_key` varchar(255) NOT NULL,
  `creada_en` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actualizada_en` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_suscripcion`),
  UNIQUE KEY `uq_suscripciones_push_endpoint` (`endpoint_hash`),
  KEY `idx_suscripciones_push_usuario` (`id_usuario`),
  CONSTRAINT `fk_suscripciones_push_usuario` FOREIGN KEY (`id_usuario`) REFERENCES `usuarios` (`id_usuario`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--

-- Table structure for table `contenido_sitio`
--

DROP TABLE IF EXISTS `contenido_sitio`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `contenido_sitio` (
  `clave` varchar(64) NOT NULL,
  `valor` text NOT NULL,
  `actualizado_en` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`clave`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--

-- Dumping data for table `roles`
--

INSERT INTO `roles` VALUES (1,'SUPERADMIN','Control total del sistema'),(2,'ADMIN','Administración de la barbería'),(3,'BARBERO','Encargado de prestar servicios y manejar su agenda'),(4,'CLIENTE','Usuario que consulta servicios y reserva citas');

--

-- Dumping data for table `usuarios`
--

INSERT INTO `usuarios` VALUES (1,'Andres riaño',NULL,'andres.admin.cutsbarber@gmail.com','$2b$10$ki.Jh3M2uwcdOE1FxHRj6eAg4tJqK.aIPZ3PGW3Vs2OVQhAOLYZqW',1,0,'2026-12-04 16:30:37',NULL,2),(2,'Angel Osma','3213808723','angelosma972@gmail.com','$2b$10$R.C7IdAGdFaMFrEBm70V0.Cv1jJOmEtIF2kaTYM6XL1pPXBmjh.xa',1,0,'2026-12-04 18:04:18',NULL,1),(3,'Yonak97',NULL,'angeldavidosmapanplona@gmail.com','$2b$10$WKDhsjAiKPWMUkTh6Wiyku4.9bLF.YDbPrASIJCJ.1ZEFBjM/qwje',1,0,'2026-12-04 21:48:29',NULL,3);
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-12-07 18:20:04

-- Dumping data for table `servicios`
--

INSERT INTO `servicios` VALUES (1,'Corte de cabello',25000.00,'',1,60),(7,'Corte de cabello 2',25.00,'',1,60);

--

-- Dumping data for table `empleados`
--

INSERT INTO `empleados` VALUES (8,'Yonak97',NULL,1,3,'/uploads/barberos/9c671ec2-d3f3-4e91-8706-1979c5165b52.jpg',NULL);

--

-- Dumping data for table `citas`
--


--

-- Dumping data for table `empleado_servicios`
--

INSERT INTO `empleado_servicios` VALUES (8,1),(8,7);

--

-- Dumping data for table `horarios_empleados`
--


--

-- Dumping data for table `account_reactivation_tokens`
--


--

-- Dumping data for table `password_reset_tokens`
--


--

-- Dumping data for table `resenas`
--


--

-- Dumping data for table `suscripciones_push`
--


--

-- Dumping data for table `contenido_sitio`
--

INSERT INTO `contenido_sitio` VALUES ('barberia_descripcion','Un espacio para renovar tu imagen, cuidar cada detalle y salir con un estilo que se sienta tuyo.','2026-12-04 16:21:40'),('barberia_eyebrow','CUTS BARBER','2026-12-04 16:21:40'),('barberia_titulo','Tu estilo, a tu manera.','2026-12-04 16:21:40'),('equipo_eyebrow','EL EQUIPO','2026-12-04 16:21:40'),('equipo_intro','Conoce al equipo de Cuts Barber.','2026-12-04 16:21:40'),('equipo_titulo','Nuestros barberos','2026-12-04 16:21:40'),('hero_descripcion','Un buen corte cambia cómo te sientes. Encuentra tu estilo en Cuts Barber.','2026-12-04 16:21:40'),('hero_destacado','Estilo propio.','2026-12-04 16:21:40'),('hero_eyebrow','BARBERÍA · ESTILO PERSONAL','2026-12-04 16:21:40'),('hero_titulo','Corte limpio.','2026-12-04 16:22:16'),('mensaje_superior','Estar peludo está maluko','2026-12-04 16:21:40'),('servicios_eyebrow','CUIDADO Y ESTILO','2026-12-04 16:21:40'),('servicios_intro','Lo esencial para que tu estilo se vea y se sienta bien.','2026-12-04 16:21:40'),('servicios_titulo','Servicios de barbería','2026-12-04 16:21:40');

--


-- Fin de la adaptacion para TiDB Cloud.