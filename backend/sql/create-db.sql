-- Egzekite yon fwa kòm root: sudo mariadb < sql/create-db.sql  (chanje modpas la anvan)
CREATE DATABASE IF NOT EXISTS usfah_kwiz CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'usfah'@'localhost' IDENTIFIED BY 'chanje-mwen';
CREATE USER IF NOT EXISTS 'usfah'@'127.0.0.1' IDENTIFIED BY 'chanje-mwen';
GRANT ALL PRIVILEGES ON usfah_kwiz.* TO 'usfah'@'localhost';
GRANT ALL PRIVILEGES ON usfah_kwiz.* TO 'usfah'@'127.0.0.1';
